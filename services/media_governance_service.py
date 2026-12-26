"""Service de gouvernance de la Médiathèque : corbeille, partage temporaire, déduplication, audit & quotas.

Responsabilité unique :
    Regrouper les opérations avancées de gouvernance et d'exploitation sur les médias
    sans alourdir ``MediaService`` (principe SOLID / budget de taille <= 450 lignes).
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Sequence
from urllib.parse import urlencode

from sqlalchemy import func, select

from modules.melodi_media.models.media_model import MediaModel

logger = logging.getLogger("melodi_media.governance")


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _signing_secret(app: Any) -> bytes:
    cand = (
        os.environ.get("MELODI_SECRET_KEY")
        or getattr(getattr(app, "config", None), "SECRET_KEY", None)
        or "melodi-media-share-ephemeral-key"
    )
    return str(cand).encode("utf-8")


class MediaGovernanceService:
    """Opérations avancées : corbeille, liens temporaires, déduplication, audit, quotas & lot."""

    def __init__(self, media_service: Any) -> None:
        self.media_service = media_service
        self.module = media_service.module
        self.repo = media_service.repo

    # --- 1. Corbeille (Soft-Delete, Restauration & Purge) ---

    async def soft_delete_media(self, media_id: str) -> dict[str, Any]:
        """Déplace un média dans la corbeille après contrôle du Filter Hook `media.before_delete`."""
        existing = await self.repo.get_media(media_id)
        if not existing:
            raise LookupError("Média introuvable.")
        if existing.deleted_at is not None:
            return {"deleted": True, "trashed": True, "id": media_id, "media": existing.to_dict()}

        if hasattr(self.media_service, "_check_before_delete_veto"):
            await self.media_service._check_before_delete_veto(existing)

        updated = await self.repo.update_media(media_id, {"deleted_at": _utcnow(), "is_active": False})
        payload = updated.to_dict() if updated else existing.to_dict()
        await self.media_service._emit_event("media.trashed", payload)
        return {"deleted": True, "trashed": True, "id": media_id, "media": payload}

    async def restore_media(self, media_id: str) -> dict[str, Any]:
        """Restaure un média depuis la corbeille."""
        existing = await self.repo.get_media(media_id)
        if not existing:
            raise LookupError("Média introuvable.")
        updated = await self.repo.update_media(media_id, {"deleted_at": None, "is_active": True})
        payload = updated.to_dict() if updated else existing.to_dict()
        await self.media_service._emit_event("media.restored", payload)
        return payload

    async def purge_trash(self, older_than_days: int | None = None, storage_backend: str | None = None) -> dict[str, Any]:
        """Supprime définitivement les médias en corbeille (tous si older_than_days=None, sinon > N jours)."""
        cutoff = _utcnow() - timedelta(days=int(older_than_days)) if older_than_days is not None else None
        async with self.module.app.db.get_session() as session:
            stmt = select(MediaModel).where(MediaModel.deleted_at.is_not(None))
            if cutoff is not None:
                stmt = stmt.where(MediaModel.deleted_at <= cutoff)
            if storage_backend and storage_backend.strip().lower() not in ("all", "*"):
                stmt = stmt.where(MediaModel.storage_backend == storage_backend.strip().lower())
            rows = list((await session.execute(stmt)).scalars().all())

        purged = 0
        errors: list[dict[str, str]] = []
        for row in rows:
            try:
                await self.media_service.delete_media(row.id, permanent=True)
                purged += 1
            except Exception as exc:
                errors.append({"id": row.id, "error": str(exc)})
        return {"purged": purged, "errors": errors, "older_than_days": older_than_days}

    # --- 2. Actions en lot (Bulk) ---

    async def execute_bulk_action(
        self,
        *,
        action: str,
        media_ids: Sequence[str],
        visibility: str | None = None,
        folder: str | None = None,
    ) -> dict[str, Any]:
        """Exécute une action en lot sur une liste d'identifiants médias."""
        ids = [str(i).strip() for i in (media_ids or []) if str(i).strip()]
        if not ids:
            raise ValueError("Aucun média sélectionné.")

        act = (action or "").strip().lower()
        succeeded: list[str] = []
        failed: list[dict[str, str]] = []

        for mid in ids:
            try:
                if act == "trash":
                    await self.soft_delete_media(mid)
                elif act == "delete" or act == "purge":
                    await self.media_service.delete_media(mid, permanent=(act == "purge"))
                elif act == "restore":
                    await self.restore_media(mid)
                elif act == "set_visibility":
                    if visibility not in ("public", "private"):
                        raise ValueError("Visibilité invalide ('public' ou 'private').")
                    await self.media_service.set_visibility(mid, visibility)
                elif act == "move_folder":
                    clean_folder = (folder or "").strip().strip("/")
                    if not clean_folder:
                        raise ValueError("Le dossier cible est requis.")
                    await self.media_service.update_media(mid, {"folder": clean_folder})
                else:
                    raise ValueError(f"Action en lot non supportée : '{act}'.")
                succeeded.append(mid)
            except Exception as exc:
                failed.append({"id": mid, "error": str(exc)})

        return {
            "action": act,
            "requested": len(ids),
            "succeeded": len(succeeded),
            "failed": len(failed),
            "succeeded_ids": succeeded,
            "errors": failed,
        }

    # --- 3. Liens de partage temporaires ---

    async def create_share_link(self, media_id: str, expires_in: int = 3600) -> dict[str, Any]:
        """Génère un lien de téléchargement temporaire (URL présignée S3 ou lien signé Core)."""
        media = await self.repo.get_media(media_id)
        if not media or media.deleted_at is not None:
            raise LookupError("Média introuvable.")

        ttl = max(60, min(7 * 86400, int(expires_in or 3600)))
        expires_at = int(time.time()) + ttl
        storage = getattr(self.module.app, "storage", None)
        backend_name = (media.storage_backend or "local").strip().lower()
        rel = (media.relative_path or "").strip("/")
        path_dir = rel.rsplit("/", 1)[0] if "/" in rel else ""
        filename = rel.rsplit("/", 1)[-1] if rel else media.filename

        if storage is not None and hasattr(storage, "get_download_target"):
            try:
                target = await storage.get_download_target(
                    filename, path_dir=path_dir, backend=backend_name, expires_in=ttl, as_attachment=False
                )
                if getattr(target, "mode", None) == "presigned_url" and getattr(target, "url", None):
                    return {
                        "media_id": media.id,
                        "url": target.url,
                        "mode": "presigned_url",
                        "expires_in": ttl,
                        "expires_at": datetime.fromtimestamp(expires_at, tz=timezone.utc).isoformat(),
                    }
            except Exception as exc:
                logger.debug("Fallback lien signé local pour %s: %s", media.id, exc)

        # Fallback lien signé HMAC pour stockage local / streaming
        msg = f"{media.id}:{backend_name}:{rel}:{expires_at}".encode("utf-8")
        sig = hmac.new(_signing_secret(self.module.app), msg, hashlib.sha256).hexdigest()[:32]
        query = urlencode({
            "filename": filename,
            "path_dir": path_dir,
            "backend": backend_name,
            "expires": str(expires_at),
            "sig": sig,
        })
        return {
            "media_id": media.id,
            "url": f"/api/base/storage/files/download?{query}",
            "mode": "signed_proxy",
            "expires_in": ttl,
            "expires_at": datetime.fromtimestamp(expires_at, tz=timezone.utc).isoformat(),
        }

    # --- 4. Déduplication SHA-256 ---

    async def find_duplicates(self, sha256: str, storage_backend: str | None = None) -> list[dict[str, Any]]:
        """Recherche les médias actifs ayant déjà le même empreinte SHA-256."""
        digest = (sha256 or "").strip().lower()
        if not digest:
            return []
        async with self.module.app.db.get_session() as session:
            stmt = select(MediaModel).where(MediaModel.sha256 == digest, MediaModel.deleted_at.is_(None))
            if storage_backend and storage_backend.strip().lower() not in ("all", "*"):
                stmt = stmt.where(MediaModel.storage_backend == storage_backend.strip().lower())
            rows = (await session.execute(stmt.order_by(MediaModel.created_at.desc()).limit(20))).scalars().all()
            return [r.to_dict() for r in rows]

    # --- 5. Répartition d'espace & Quotas ---

    async def get_storage_breakdown(self) -> dict[str, Any]:
        """Agrège la consommation par fournisseur et par module d'origine."""
        async with self.module.app.db.get_session() as session:
            by_backend_rows = (
                await session.execute(
                    select(
                        MediaModel.storage_backend,
                        func.count(MediaModel.id),
                        func.coalesce(func.sum(MediaModel.size_bytes), 0),
                    )
                    .where(MediaModel.deleted_at.is_(None))
                    .group_by(MediaModel.storage_backend)
                )
            ).all()
            by_module_rows = (
                await session.execute(
                    select(
                        MediaModel.source_module,
                        func.count(MediaModel.id),
                        func.coalesce(func.sum(MediaModel.size_bytes), 0),
                    )
                    .where(MediaModel.deleted_at.is_(None))
                    .group_by(MediaModel.source_module)
                )
            ).all()
            trash_row = (
                await session.execute(
                    select(
                        func.count(MediaModel.id),
                        func.coalesce(func.sum(MediaModel.size_bytes), 0),
                    ).where(MediaModel.deleted_at.is_not(None))
                )
            ).one()

        by_provider = [
            {"storage_backend": r[0] or "local", "file_count": int(r[1] or 0), "total_size_bytes": int(r[2] or 0)}
            for r in by_backend_rows
        ]
        by_module = [
            {"source_module": r[0] or "melodi_media", "file_count": int(r[1] or 0), "total_size_bytes": int(r[2] or 0)}
            for r in by_module_rows
        ]
        by_provider.sort(key=lambda x: x["total_size_bytes"], reverse=True)
        by_module.sort(key=lambda x: x["total_size_bytes"], reverse=True)

        return {
            "by_provider": by_provider,
            "by_module": by_module,
            "trash": {"file_count": int(trash_row[0] or 0), "total_size_bytes": int(trash_row[1] or 0)},
            "total_size_bytes": sum(x["total_size_bytes"] for x in by_provider),
            "total_files": sum(x["file_count"] for x in by_provider),
        }

    # --- 6. Audit d'intégrité & fichiers orphelins ---

    async def audit_provider_integrity(self, storage_backend: str | None = None, max_objects: int = 2000) -> dict[str, Any]:
        """Compare le catalogue `melodi_media` avec les objets réellement présents sur le provider."""
        storage = getattr(self.module.app, "storage", None)
        if storage is None:
            raise RuntimeError("Service app.storage indisponible.")

        backend_name = (storage_backend or storage.get_default_backend_name() or "local").strip().lower()
        provider_paths: dict[str, dict[str, Any]] = {}
        cursor: str | None = None
        scanned = 0

        while scanned < max_objects:
            res = await storage.list_objects(prefix="", cursor=cursor, limit=200, backend=backend_name)
            for item in getattr(res, "items", []) or []:
                if getattr(item, "is_dir", False):
                    continue
                rel = (getattr(item, "relative_path", "") or "").strip("/")
                if rel:
                    provider_paths[rel] = {
                        "relative_path": rel,
                        "filename": getattr(item, "filename", rel),
                        "file_size": int(getattr(item, "file_size", 0) or 0),
                    }
                    scanned += 1
                    if scanned >= max_objects:
                        break
            cursor = getattr(res, "next_cursor", None)
            if not cursor:
                break

        async with self.module.app.db.get_session() as session:
            db_rows = list(
                (
                    await session.execute(
                        select(MediaModel).where(
                            MediaModel.storage_backend == backend_name,
                            MediaModel.deleted_at.is_(None),
                        )
                    )
                )
                .scalars()
                .all()
            )

        db_by_path = {(r.relative_path or "").strip("/"): r for r in db_rows}
        missing_on_provider = [
            {
                "id": r.id,
                "filename": r.original_filename,
                "relative_path": r.relative_path,
                "size_bytes": int(r.size_bytes or 0),
                "source_module": r.source_module,
            }
            for path, r in db_by_path.items()
            if path not in provider_paths
        ]
        untracked_on_provider = [
            info for path, info in provider_paths.items() if path not in db_by_path
        ]

        return {
            "storage_backend": backend_name,
            "db_records_count": len(db_rows),
            "provider_objects_count": len(provider_paths),
            "missing_on_provider_count": len(missing_on_provider),
            "untracked_on_provider_count": len(untracked_on_provider),
            "missing_on_provider": missing_on_provider[:100],
            "untracked_on_provider": untracked_on_provider[:100],
            "healthy": len(missing_on_provider) == 0 and len(untracked_on_provider) == 0,
        }

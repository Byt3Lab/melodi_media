"""
modules/melodi_media/services/media_service.py
==============================================
Service métier asynchrone de la médiathèque MELODI.
- I/O disque non bloquantes (`asyncio.to_thread`).
- Protection anti-path-traversal stricte (`os.path.realpath`).
- Suppression atomique avec Filter Hook `media.before_delete` avant effacement physique.
- Résolution batch anti-N+1 (`resolve_batch` & `resolve_entities`).
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import mimetypes
import os
import re
import uuid
from datetime import datetime, timezone
from typing import Any

from modules.melodi_media.config import MediaConfig
from modules.melodi_media.repositories.media_repository import MediaRepository


class MediaError(Exception):
    status_code = 400
    code = "MEDIA_ERROR"

    def __init__(self, message: str, *, code: str | None = None, status_code: int | None = None, details: dict | None = None):
        super().__init__(message)
        self.message = message
        if code:
            self.code = code
        if status_code:
            self.status_code = status_code
        self.details = details or {}


class MediaValidationError(MediaError):
    status_code = 400
    code = "VALIDATION_FAILED"


class MediaNotFoundError(MediaError):
    status_code = 404
    code = "NOT_FOUND"


class MediaVetoError(MediaError):
    status_code = 409
    code = "DELETE_RESTRICTED"


def _detect_media_type(mime_type: str) -> str:
    m = (mime_type or "").lower()
    if m.startswith("image/"):
        return "image"
    if m.startswith("video/"):
        return "video"
    if m.startswith("audio/"):
        return "audio"
    if m in (
        "application/pdf",
        "text/plain",
        "text/csv",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.ms-excel",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ):
        return "document"
    return "other"


def _sanitize_segment(value: str, fallback: str = "general") -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", (value or "").strip()).strip("_")
    return cleaned[:64] or fallback


def _write_bytes_sync(path: str, data: bytes) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(data)


def _remove_file_sync(path: str) -> None:
    if os.path.isfile(path):
        os.remove(path)


class MediaService:
    def __init__(self, module: Any, *, storage_root: str | None = None) -> None:
        from modules.melodi_media.services.media_governance_service import MediaGovernanceService

        self.module = module
        self.repo = MediaRepository(module)
        self.storage_root = os.path.realpath(storage_root or MediaConfig.STORAGE_ROOT)
        self.governance = MediaGovernanceService(self)

    def resolve_safe_disk_path(self, relative_path: str) -> str:
        """Garantit que le chemin résolu reste strictement confiné dans `storage_root`."""
        clean_rel = (relative_path or "").lstrip("/\\")
        full = os.path.realpath(os.path.join(self.storage_root, clean_rel))
        if not (full == self.storage_root or full.startswith(self.storage_root + os.sep)):
            raise MediaValidationError("Chemin de fichier non autorisé (path traversal détecté).")
        return full

    async def _emit_event(self, event_name: str, payload: dict[str, Any]) -> None:
        try:
            await self.module.notify_event_listener(event_name, payload)
        except Exception:
            pass
        event_bus = getattr(getattr(self.module, "app", None), "event_bus", None)
        if event_bus and hasattr(event_bus, "publish"):
            try:
                await event_bus.publish(self.module.dirname, event_name, payload)
            except Exception:
                pass

    async def _run_before_delete(self, entity: Any, media_id: str, session: Any) -> None:
        payload = {
            "entity": entity,
            "entity_id": media_id,
            "session": session,
            "allowed": True,
            "reason": None,
        }
        result = await self.module.execute_filter("media.before_delete", payload)
        if isinstance(result, dict) and result.get("allowed", True) is False:
            raise MediaVetoError(
                result.get("reason")
                or "Suppression refusée : ce média est référencé par un autre module."
            )

    async def get_stats(self, storage_backend: str | None = None) -> dict[str, int]:
        return await self.repo.get_stats(storage_backend=storage_backend)

    async def list_media(self, **kwargs: Any) -> dict[str, Any]:
        import math

        limit = kwargs.get("limit")
        offset = kwargs.get("offset")
        items, total = await self.repo.list_media(**kwargs)
        eff_limit = MediaConfig.DEFAULT_LIMIT if limit is None else max(1, min(int(limit), MediaConfig.MAX_LIMIT))
        eff_offset = 0 if offset is None else max(0, int(offset))
        total_pages = max(1, math.ceil(total / eff_limit)) if total > 0 else 1
        page = (eff_offset // eff_limit) + 1
        return {
            "items": [m.to_dict() for m in items],
            "total": total,
            "limit": eff_limit,
            "offset": eff_offset,
            "page": page,
            "total_pages": total_pages,
            "has_prev": page > 1,
            "has_next": page < total_pages,
        }

    async def get_folder_tree(
        self,
        *,
        storage_backend: str | None = None,
        media_type: str | None = None,
        source_module: str | None = None,
        search: str | None = None,
        is_public: bool | None = None,
    ) -> dict[str, Any]:
        """Construit l'arborescence hiérarchique des dossiers avec compteurs de fichiers et tailles."""
        rows = await self.repo.get_folder_tree_rows(
            storage_backend=storage_backend,
            media_type=media_type,
            source_module=source_module,
            search=search,
            is_public=is_public,
        )

        root_children: dict[str, dict[str, Any]] = {}
        root_direct_files = 0
        total_files = 0
        total_size = 0

        for rel_path, fsize in rows:
            total_files += 1
            total_size += fsize
            clean = rel_path.replace("\\", "/").strip("/")
            parts = [p for p in clean.split("/") if p]
            if len(parts) <= 1:
                root_direct_files += 1
                continue

            dir_parts = parts[:-1]
            cur_map = root_children
            acc_path = ""
            for idx, seg in enumerate(dir_parts):
                acc_path = f"{acc_path}/{seg}" if acc_path else seg
                node = cur_map.get(seg)
                if node is None:
                    node = {
                        "name": seg,
                        "path": acc_path,
                        "file_count": 0,
                        "direct_file_count": 0,
                        "total_size_bytes": 0,
                        "_children": {},
                    }
                    cur_map[seg] = node
                node["file_count"] += 1
                node["total_size_bytes"] += fsize
                if idx == len(dir_parts) - 1:
                    node["direct_file_count"] += 1
                cur_map = node["_children"]

        def _finalize(node_map: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
            out = []
            for key in sorted(node_map.keys(), key=lambda s: s.lower()):
                n = node_map[key]
                out.append({
                    "name": n["name"],
                    "path": n["path"],
                    "file_count": n["file_count"],
                    "direct_file_count": n["direct_file_count"],
                    "total_size_bytes": n["total_size_bytes"],
                    "children": _finalize(n["_children"]),
                })
            return out

        return {
            "total_files": total_files,
            "root_direct_files": root_direct_files,
            "total_size_bytes": total_size,
            "tree": _finalize(root_children),
        }

    async def create_provider_folder(self, *, path_dir: str, backend: str | None = None) -> dict[str, Any]:
        """Crée un dossier physique (ou préfixe marqueur S3/GCS) sur le provider ciblé."""
        app = getattr(self.module, "app", None)
        if not app or not getattr(app, "storage", None):
            raise MediaError("Service app.storage indisponible.", status_code=503)
        target_backend = (backend or app.storage.get_default_backend_name() or "local").strip().lower()
        try:
            obj = await app.storage.create_folder(path_dir, backend=target_backend)
            return obj.to_dict() if hasattr(obj, "to_dict") else {"path_dir": path_dir, "storage_backend": target_backend}
        except ValueError as exc:
            raise MediaValidationError(str(exc)) from exc
        except NotImplementedError as exc:
            raise MediaValidationError(str(exc)) from exc

    async def get_media(self, media_id: str) -> dict[str, Any]:
        mid = str(media_id or "").strip()
        if not mid:
            raise MediaValidationError("media_id requis.")
        obj = await self.repo.get_media(mid)
        if not obj:
            raise MediaNotFoundError(f"Média introuvable : {mid}")
        return obj.to_dict()

    async def upload_bytes(
        self,
        *,
        filename: str,
        content: bytes,
        mime_type: str | None = None,
        folder: str = "general",
        title: str | None = None,
        alt_text: str | None = None,
        tags: list[str] | str | None = None,
        uploaded_by: str | None = None,
        is_public: bool = True,
        source_module: str | None = None,
        source_entity_type: str | None = None,
        source_entity_id: str | None = None,
        source_reference: str | None = None,
        source_url: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        orig_name = os.path.basename(str(filename or "").strip())
        if not orig_name:
            raise MediaValidationError("Nom de fichier requis.")
        if content is None or len(content) == 0:
            raise MediaValidationError("Le fichier est vide.")
        if len(content) > MediaConfig.MAX_FILE_SIZE_BYTES:
            raise MediaValidationError(f"Fichier trop volumineux (max {MediaConfig.MAX_FILE_SIZE_BYTES // (1024 * 1024)} Mo).")

        guessed_mime, _ = mimetypes.guess_type(orig_name)
        final_mime = (mime_type or guessed_mime or "application/octet-stream").strip()
        media_type = _detect_media_type(final_mime)
        sha256 = hashlib.sha256(content).hexdigest()

        media_id = f"med_{uuid.uuid4().hex[:12]}"
        _, ext = os.path.splitext(orig_name)
        safe_ext = re.sub(r"[^a-zA-Z0-9.]", "", ext.lower())[:12]
        safe_folder = _sanitize_segment(folder, "general")
        ym = datetime.now(timezone.utc).strftime("%Y/%m")
        stored_filename = f"{media_id}{safe_ext}"
        relative_path = f"{safe_folder}/{ym}/{stored_filename}"
        disk_path = self.resolve_safe_disk_path(relative_path)

        await asyncio.to_thread(_write_bytes_sync, disk_path, content)

        if isinstance(tags, str):
            tag_list = [t.strip() for t in tags.split(",") if t.strip()]
        elif isinstance(tags, list):
            tag_list = [str(t).strip() for t in tags if str(t).strip()]
        else:
            tag_list = []

        public_url = f"{MediaConfig.PUBLIC_URL_PREFIX}/{relative_path}"
        data = {
            "id": media_id,
            "filename": stored_filename,
            "original_filename": orig_name,
            "mime_type": final_mime,
            "media_type": media_type,
            "size_bytes": len(content),
            "storage_backend": "local",
            "relative_path": relative_path,
            "public_url": public_url,
            "sha256": sha256,
            "folder": safe_folder,
            "title": (title or orig_name).strip(),
            "alt_text": str(alt_text or "").strip() or None,
            "tags_json": json.dumps(list(dict.fromkeys(tag_list)), ensure_ascii=False),
            "uploaded_by": str(uploaded_by).strip() if uploaded_by else None,
            "is_public": bool(is_public),
            "is_active": True,
            "source_module": str(source_module or MediaConfig.DEFAULT_SOURCE_MODULE).strip(),
            "source_entity_type": str(source_entity_type or "").strip() or None,
            "source_entity_id": str(source_entity_id or "").strip() or None,
            "source_reference": str(source_reference or "").strip() or None,
            "source_url": str(source_url or "").strip() or None,
            "metadata_json": json.dumps(metadata, ensure_ascii=False) if isinstance(metadata, (dict, list)) else None,
        }

        created = await self.repo.create_media(data)
        result = created.to_dict()
        await self._emit_event("media.uploaded", result)
        return result

    async def register_from_storage_upload(
        self,
        *,
        filename: str,
        path_dir: str = "",
        file_size: int = 0,
        mime_type: str | None = None,
        storage_backend: str = "local",
        sha256: str | None = None,
        original_filename: str | None = None,
        folder: str = "general",
        title: str | None = None,
        alt_text: str | None = None,
        tags: list[str] | str | None = None,
        uploaded_by: str | None = None,
        is_public: bool = False,
        source_module: str | None = None,
        source_entity_type: str | None = None,
        source_entity_id: str | None = None,
        source_reference: str | None = None,
        source_url: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """
        Enregistre dans la médiathèque un fichier déjà transféré via `app.storage`
        (upload chunked / presigned) sans relire son contenu en RAM.
        """
        from urllib.parse import urlencode

        clean_name = os.path.basename(str(filename or "").strip())
        if not clean_name:
            raise MediaValidationError("Nom de fichier requis.")

        orig_name = os.path.basename(str(original_filename or clean_name).strip()) or clean_name
        guessed_mime, _ = mimetypes.guess_type(orig_name)
        final_mime = (mime_type or guessed_mime or "application/octet-stream").strip()
        media_type = _detect_media_type(final_mime)
        safe_folder = _sanitize_segment(folder or path_dir or "general", "general")
        clean_path_dir = str(path_dir or "").strip().strip("/")
        relative_path = f"{clean_path_dir}/{clean_name}" if clean_path_dir else clean_name
        backend_name = str(storage_backend or "local").strip().lower()

        # Idempotence : si ce fichier est déjà catalogué pour ce backend + chemin, mettre à jour et retourner la fiche existante
        existing_map = await self.repo.get_by_backend_and_paths(backend_name, [relative_path])
        if relative_path in existing_map:
            existing = existing_map[relative_path]
            updates: dict[str, Any] = {}
            new_size = max(0, int(file_size or 0))
            if new_size > 0 and existing.size_bytes != new_size:
                updates["size_bytes"] = new_size
            if sha256 and existing.sha256 != str(sha256).strip():
                updates["sha256"] = str(sha256).strip()
            if not existing.is_active:
                updates["is_active"] = True
            if updates:
                updated = await self.repo.update_media(existing.id, updates)
                if updated:
                    return updated.to_dict()
            return existing.to_dict()

        if isinstance(tags, str):
            tag_list = [t.strip() for t in tags.split(",") if t.strip()]
        elif isinstance(tags, list):
            tag_list = [str(t).strip() for t in tags if str(t).strip()]
        else:
            tag_list = []

        media_id = f"med_{uuid.uuid4().hex[:12]}"
        dl_query = urlencode({
            "filename": clean_name,
            "path_dir": clean_path_dir,
            "backend": backend_name,
        })
        public_url = f"/api/base/storage/files/download?{dl_query}"

        meta_payload = dict(metadata) if isinstance(metadata, dict) else {}
        meta_payload.setdefault("storage_path_dir", clean_path_dir)
        meta_payload.setdefault("storage_filename", clean_name)
        meta_payload.setdefault("managed_by_core_storage", True)

        data = {
            "id": media_id,
            "filename": clean_name,
            "original_filename": orig_name,
            "mime_type": final_mime,
            "media_type": media_type,
            "size_bytes": max(0, int(file_size or 0)),
            "storage_backend": backend_name,
            "relative_path": relative_path,
            "public_url": public_url,
            "sha256": str(sha256 or "").strip() or None,
            "folder": safe_folder,
            "title": (title or orig_name).strip(),
            "alt_text": str(alt_text or "").strip() or None,
            "tags_json": json.dumps(list(dict.fromkeys(tag_list)), ensure_ascii=False),
            "uploaded_by": str(uploaded_by).strip() if uploaded_by else None,
            "is_public": bool(is_public),
            "is_active": True,
            "source_module": str(source_module or MediaConfig.DEFAULT_SOURCE_MODULE).strip(),
            "source_entity_type": str(source_entity_type or "").strip() or None,
            "source_entity_id": str(source_entity_id or "").strip() or None,
            "source_reference": str(source_reference or "").strip() or None,
            "source_url": str(source_url or "").strip() or None,
            "metadata_json": json.dumps(meta_payload, ensure_ascii=False),
        }

        created = await self.repo.create_media(data)
        result = created.to_dict()
        await self._emit_event("media.uploaded", result)
        return result

    async def update_metadata(self, media_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        mid = str(media_id or "").strip()
        if not mid:
            raise MediaValidationError("media_id requis.")
        updates: dict[str, Any] = {}
        if "title" in payload:
            updates["title"] = str(payload["title"] or "").strip() or None
        if "alt_text" in payload:
            updates["alt_text"] = str(payload["alt_text"] or "").strip() or None
        if "folder" in payload:
            updates["folder"] = _sanitize_segment(str(payload["folder"]), "general")
        if "is_public" in payload:
            updates["is_public"] = bool(payload["is_public"])
        if "tags" in payload:
            raw = payload["tags"]
            tag_list = [t.strip() for t in raw.split(",") if t.strip()] if isinstance(raw, str) else list(raw or [])
            updates["tags_json"] = json.dumps(tag_list, ensure_ascii=False)

        updated = await self.repo.update_media(mid, updates)
        if not updated:
            raise MediaNotFoundError(f"Média introuvable : {mid}")
        if "is_public" in updates:
            await self._sync_provider_visibility(updated)
        result = updated.to_dict()
        await self._emit_event("media.updated", result)
        return result

    async def _sync_provider_visibility(self, entity: Any) -> None:
        """Propage le statut public/privé vers le provider de stockage (best-effort)."""
        app = getattr(self.module, "app", None)
        if not app or not getattr(app, "storage", None):
            return
        try:
            meta_obj = json.loads(entity.metadata_json or "{}") if entity.metadata_json else {}
        except Exception:
            meta_obj = {}
        if not isinstance(meta_obj, dict):
            meta_obj = {}
        fname = meta_obj.get("storage_filename") or entity.filename
        if "storage_path_dir" in meta_obj:
            pdir = str(meta_obj.get("storage_path_dir") or "")
        elif "/" in (entity.relative_path or ""):
            pdir = (entity.relative_path or "").rsplit("/", 1)[0]
        else:
            pdir = ""
        vis = "public" if bool(entity.is_public) else "private"
        try:
            await app.storage.set_visibility(fname, vis, path_dir=pdir, backend=entity.storage_backend or "local")
        except (NotImplementedError, FileNotFoundError):
            pass
        except Exception:
            pass

    async def set_visibility(self, media_id: str, is_public: bool) -> dict[str, Any]:
        """Bascule la visibilité d'un média (public/privé) en base et sur son provider."""
        return await self.update_metadata(media_id, {"is_public": bool(is_public)})

    async def _check_before_delete_veto(self, entity: Any) -> None:
        async with self.module.app.db.get_session() as session:
            await self._run_before_delete(entity, entity.id, session)

    async def delete_media(self, media_id: str, *, permanent: bool = True) -> dict[str, Any]:
        mid = str(media_id or "").strip()
        if not mid:
            raise MediaValidationError("media_id requis.")
        if not permanent:
            return await self.governance.soft_delete_media(mid)

        rel_path = None
        backend_name = "local"
        managed_by_core = False
        storage_filename = None
        storage_path_dir = ""

        async with self.module.app.db.get_session() as session:
            async with session.begin():
                entity = await self.repo.get_media(mid, session=session)
                if not entity:
                    raise MediaNotFoundError(f"Média introuvable : {mid}")
                rel_path = entity.relative_path
                backend_name = (entity.storage_backend or "local").strip().lower()
                storage_filename = entity.filename
                try:
                    meta_obj = json.loads(entity.metadata_json or "{}") if entity.metadata_json else {}
                except Exception:
                    meta_obj = {}
                if isinstance(meta_obj, dict):
                    managed_by_core = bool(meta_obj.get("managed_by_core_storage")) or backend_name != "local"
                    storage_filename = meta_obj.get("storage_filename") or entity.filename
                    storage_path_dir = str(meta_obj.get("storage_path_dir") or "")
                await self._run_before_delete(entity, mid, session)
                await self.repo.delete_media(mid, session=session)

        # Suppression physique uniquement APRÈS commit SQL réussi
        if managed_by_core and getattr(self.module, "app", None) and getattr(self.module.app, "storage", None):
            try:
                await asyncio.to_thread(
                    self.module.app.storage.delete,
                    storage_filename,
                    storage_path_dir,
                    backend_name,
                )
            except Exception:
                pass
        elif rel_path:
            try:
                disk_path = self.resolve_safe_disk_path(rel_path)
                await asyncio.to_thread(_remove_file_sync, disk_path)
            except Exception:
                pass

        await self._emit_event("media.deleted", {"id": mid})
        return {"id": mid, "deleted": True}

    async def list_storage_providers(self) -> dict[str, Any]:
        """Retourne les fournisseurs de stockage actifs (StorageServiceRegistry) et leurs capacités."""
        app = getattr(self.module, "app", None)
        if not app:
            return {"providers": [], "default_id": "local"}
        try:
            from base.services.storage_service_registry import StorageServiceRegistry
            from base.repositories.setting_repository import SettingRepository

            base_mod = app.module_manager.modules.get("base") if hasattr(app, "module_manager") else None
            repo = SettingRepository(base_mod) if base_mod else None
            registry = StorageServiceRegistry.get_instance(app)
            active = await registry.list_active_services(repo)
            default_id = await registry.get_default_service_id(repo)

            providers_out = []
            for svc in active:
                d = svc.to_dict()
                if not d.get("capabilities") and getattr(app, "storage", None):
                    try:
                        d["capabilities"] = app.storage.get_capabilities(svc.id).to_dict()
                    except Exception:
                        d["capabilities"] = {}
                providers_out.append(d)

            return {"providers": providers_out, "default_id": default_id}
        except Exception:
            caps = app.storage.get_capabilities("local").to_dict() if getattr(app, "storage", None) else {}
            return {
                "providers": [{"id": "local", "name": "Stockage Local", "enabled": True, "is_default": True, "capabilities": caps}],
                "default_id": "local",
            }

    async def browse_provider_objects(
        self,
        *,
        backend: str | None = None,
        prefix: str = "",
        cursor: str | None = None,
        limit: int = 50,
        delimiter: str | None = "/",
    ) -> dict[str, Any]:
        """
        Explore directement les fichiers présents sur un provider (Local, S3, MinIO, GCS...)
        et indique lesquels sont déjà catalogués dans la Médiathèque.
        """
        app = getattr(self.module, "app", None)
        if not app or not getattr(app, "storage", None):
            raise MediaError("Service app.storage indisponible.", status_code=503)

        target_backend = (backend or app.storage.get_default_backend_name() or "local").strip().lower()
        backend_obj = app.storage.get_backend(target_backend)
        caps = app.storage.get_capabilities(target_backend)
        if not caps.supports_list_objects and not hasattr(backend_obj, "list_objects"):
            return {
                "backend": target_backend,
                "supports_list_objects": False,
                "prefix": prefix or "",
                "items": [],
                "next_cursor": None,
            }

        try:
            list_res = await app.storage.list_objects(
                prefix=prefix or "",
                cursor=cursor,
                limit=max(1, min(int(limit or 50), 200)),
                delimiter=delimiter,
                backend=target_backend,
            )
        except NotImplementedError:
            return {
                "backend": target_backend,
                "supports_list_objects": False,
                "prefix": prefix or "",
                "items": [],
                "next_cursor": None,
            }

        rel_paths = [obj.relative_path for obj in list_res.items if not obj.is_dir]
        existing_map = await self.repo.get_by_backend_and_paths(target_backend, rel_paths)

        enriched_items = []
        for obj in list_res.items:
            item_dict = obj.to_dict()
            matched = existing_map.get(obj.relative_path)
            item_dict["already_in_media"] = matched is not None
            item_dict["media_id"] = matched.id if matched else None
            enriched_items.append(item_dict)

        return {
            "backend": target_backend,
            "supports_list_objects": True,
            "prefix": list_res.prefix,
            "items": enriched_items,
            "next_cursor": list_res.next_cursor,
        }

    async def import_provider_object(
        self,
        *,
        backend: str,
        filename: str,
        path_dir: str = "",
        folder: str | None = None,
        uploaded_by: str | None = None,
        source_module: str | None = None,
    ) -> dict[str, Any]:
        """
        Catalogue dans melodi_media un objet déjà présent sur un provider (bucket S3/MinIO ou disque local)
        sans le re-uploader ni charger son contenu en RAM. Idempotent si déjà catalogué.
        """
        app = getattr(self.module, "app", None)
        if not app or not getattr(app, "storage", None):
            raise MediaError("Service app.storage indisponible.", status_code=503)

        target_backend = (backend or app.storage.get_default_backend_name() or "local").strip().lower()
        clean_name = os.path.basename(str(filename or "").strip())
        if not clean_name:
            raise MediaValidationError("filename requis.")
        clean_dir = str(path_dir or "").strip().strip("/")
        rel_path = f"{clean_dir}/{clean_name}" if clean_dir else clean_name

        # Idempotence : si déjà catalogué, retourner l'entrée existante
        existing_map = await self.repo.get_by_backend_and_paths(target_backend, [rel_path])
        if rel_path in existing_map:
            return existing_map[rel_path].to_dict()

        try:
            meta = await asyncio.to_thread(app.storage.get_metadata, clean_name, clean_dir, target_backend)
        except FileNotFoundError as exc:
            raise MediaNotFoundError(f"Objet '{rel_path}' introuvable sur le provider '{target_backend}'.") from exc
        except Exception:
            meta = {}

        return await self.register_from_storage_upload(
            filename=clean_name,
            path_dir=clean_dir,
            file_size=int((meta or {}).get("size") or 0),
            mime_type=(meta or {}).get("mime_type") or None,
            storage_backend=target_backend,
            sha256=(meta or {}).get("sha256") or None,
            original_filename=clean_name,
            folder=folder or clean_dir or "imported",
            uploaded_by=uploaded_by,
            source_module=source_module or "melodi_media",
            metadata={"imported_from_provider": True, "etag": (meta or {}).get("etag")},
        )

    async def handle_storage_file_saved(self, payload: dict[str, Any] | None) -> dict[str, Any] | None:
        """
        Gestionnaire automatique appelé sur les hooks `storage.file.saved` et `storage.upload.completed`.
        Catalogue automatiquement dans `melodi_media` tout fichier enregistré dans `app.storage`
        (de façon idempotente, en ignorant les fichiers techniques temporaires).
        """
        if not isinstance(payload, dict):
            return None
        if payload.get("track_in_media") is False:
            return None

        file_info = payload.get("file") if isinstance(payload.get("file"), dict) else payload
        filename = str(file_info.get("filename") or "").strip()
        path_dir = str(file_info.get("path_dir") or "").strip().strip("/")
        if not filename:
            return None
        if filename.startswith(".") or filename.endswith((".meta.json", ".tmp", ".assembling")):
            return None
        if path_dir.startswith(".uploads") or "/.uploads" in f"/{path_dir}":
            return None

        backend_name = str(
            payload.get("backend")
            or file_info.get("storage_backend")
            or "local"
        ).strip().lower()
        meta_obj = file_info.get("metadata") if isinstance(file_info.get("metadata"), dict) else {}
        visibility = str(payload.get("visibility") or meta_obj.get("visibility") or "private").strip().lower()
        source_module = str(
            payload.get("module_slug")
            or payload.get("source_module")
            or meta_obj.get("source_module")
            or "core_storage"
        ).strip()
        user_id = payload.get("user_id") or meta_obj.get("owner_id")

        try:
            return await self.register_from_storage_upload(
                filename=filename,
                path_dir=path_dir,
                file_size=int(file_info.get("file_size") or meta_obj.get("size") or 0),
                mime_type=file_info.get("mime_type") or meta_obj.get("mime_type") or None,
                storage_backend=backend_name,
                sha256=meta_obj.get("sha256") or None,
                original_filename=filename,
                folder=path_dir.split("/")[0] if path_dir else "storage",
                uploaded_by=str(user_id) if user_id else None,
                is_public=(visibility == "public"),
                source_module=source_module,
                metadata={"auto_tracked": True, "etag": meta_obj.get("etag")},
            )
        except Exception:
            return None

    async def handle_storage_metadata_updated(self, payload: dict[str, Any] | None) -> bool:
        """Synchronise dans `melodi_media` les métadonnées modifiées via `app.storage.aset_metadata()`."""
        if not isinstance(payload, dict):
            return False
        filename = str(payload.get("filename") or "").strip()
        raw_dir = payload.get("path_dir") or ""
        path_dir = "/".join([str(p).strip("/") for p in raw_dir if p]) if isinstance(raw_dir, list) else str(raw_dir).strip("/")
        if not filename:
            return False
        rel_path = f"{path_dir}/{filename}" if path_dir else filename
        meta_obj = payload.get("metadata") if isinstance(payload.get("metadata"), dict) else {}
        try:
            async with self.get_session() as session:
                existing = await self.repository.get_by_file_path(session, rel_path)
                if not existing:
                    return False
                if "visibility" in meta_obj:
                    existing.is_public = str(meta_obj["visibility"]).strip().lower() == "public"
                if meta_obj.get("source_module"):
                    existing.source_module = str(meta_obj["source_module"]).strip()
                if meta_obj.get("owner_id") and not existing.uploaded_by:
                    existing.uploaded_by = str(meta_obj["owner_id"]).strip()
                await session.commit()
                return True
        except Exception:
            return False

    async def handle_storage_file_deleted(self, payload: dict[str, Any] | None) -> bool:
        """Supprime de l'index `melodi_media` un fichier supprimé via `app.storage.adelete()`."""
        if not isinstance(payload, dict):
            return False
        filename = str(payload.get("filename") or "").strip()
        raw_dir = payload.get("path_dir") or ""
        path_dir = "/".join([str(p).strip("/") for p in raw_dir if p]) if isinstance(raw_dir, list) else str(raw_dir).strip("/")
        if not filename:
            return False
        rel_path = f"{path_dir}/{filename}" if path_dir else filename
        try:
            async with self.get_session() as session:
                existing = await self.repository.get_by_file_path(session, rel_path)
                if not existing:
                    return False
                await session.delete(existing)
                await session.commit()
                return True
        except Exception:
            return False

    @staticmethod
    async def _fetch_provider_metadata(app: Any, filename: str, path_dir: str, backend: str) -> dict[str, Any]:
        """Lit les métadonnées stockées sur le provider (``x-amz-meta-*``, ``.meta.json``, etc.)."""
        try:
            meta = await asyncio.to_thread(app.storage.get_metadata, filename, path_dir, backend)
            return meta if isinstance(meta, dict) else {}
        except Exception:
            return {}

    async def sync_provider(
        self,
        *,
        backend: str | None = None,
        prefix: str = "",
        prune_missing: bool = False,
        uploaded_by: str | None = None,
    ) -> dict[str, Any]:
        """
        Parcourt tous les objets d'un fournisseur (disque local, S3, MinIO, GCS...)
        via `app.storage.list_objects()` et les synchronise dans `melodi_media`
        en restaurant les métadonnées métier (`source_module`, `visibility`, `sha256`, `owner_id`).
        """
        app = getattr(self.module, "app", None)
        if not app or not getattr(app, "storage", None):
            raise MediaError("Service app.storage indisponible.", status_code=503)

        target_backend = (backend or app.storage.get_default_backend_name() or "local").strip().lower()
        caps = app.storage.get_capabilities(target_backend)
        if not caps.supports_list_objects:
            raise MediaValidationError(f"Le fournisseur '{target_backend}' ne supporte pas list_objects().")

        clean_prefix = (prefix or "").strip().strip("/")
        cursor: str | None = None
        scanned = 0
        imported = 0
        already_tracked = 0
        updated_existing = 0
        seen_paths: set[str] = set()
        generic_sources = {"", "storage_sync", "storage_transfer", "core_storage"}

        while True:
            list_res = await app.storage.list_objects(
                prefix=clean_prefix,
                cursor=cursor,
                limit=100,
                backend=target_backend,
            )
            files = [o for o in list_res.items if not o.is_dir]
            if files:
                rel_paths = [o.relative_path for o in files]
                existing_map = await self.repo.get_by_backend_and_paths(target_backend, rel_paths)
                for obj in files:
                    scanned += 1
                    seen_paths.add(obj.relative_path)
                    if obj.relative_path in existing_map:
                        already_tracked += 1
                        existing = existing_map[obj.relative_path]
                        current_src = str(existing.source_module or "").strip()
                        if current_src in generic_sources or not existing.sha256:
                            meta = await self._fetch_provider_metadata(app, obj.filename, obj.path_dir, target_backend)
                            custom = meta.get("custom_metadata") if isinstance(meta.get("custom_metadata"), dict) else {}
                            resolved_src = str(
                                meta.get("source_module")
                                or custom.get("source_module")
                                or ""
                            ).strip()
                            patch_data: dict[str, Any] = {}
                            if resolved_src and resolved_src not in generic_sources and current_src in generic_sources:
                                patch_data["source_module"] = resolved_src
                            resolved_sha = meta.get("sha256") or custom.get("sha256")
                            if resolved_sha and not existing.sha256:
                                patch_data["sha256"] = str(resolved_sha).strip()
                            resolved_owner = meta.get("owner_id") or custom.get("owner_id")
                            if resolved_owner and not existing.uploaded_by:
                                patch_data["uploaded_by"] = str(resolved_owner).strip()
                            raw_vis = meta.get("visibility") or custom.get("visibility")
                            if raw_vis:
                                desired_pub = str(raw_vis).strip().lower() == "public"
                                if bool(existing.is_public) != desired_pub:
                                    patch_data["is_public"] = desired_pub
                            if patch_data:
                                await self.repo.update_media(existing.id, patch_data)
                                updated_existing += 1
                        continue

                    meta = await self._fetch_provider_metadata(app, obj.filename, obj.path_dir, target_backend)
                    custom = meta.get("custom_metadata") if isinstance(meta.get("custom_metadata"), dict) else {}
                    resolved_src = str(
                        meta.get("source_module")
                        or custom.get("source_module")
                        or "storage_sync"
                    ).strip() or "storage_sync"
                    raw_vis = str(meta.get("visibility") or custom.get("visibility") or "private").strip().lower()
                    resolved_owner = meta.get("owner_id") or custom.get("owner_id") or uploaded_by
                    resolved_sha = meta.get("sha256") or custom.get("sha256") or None

                    await self.register_from_storage_upload(
                        filename=obj.filename,
                        path_dir=obj.path_dir,
                        file_size=obj.file_size,
                        mime_type=obj.mime_type or meta.get("mime_type"),
                        storage_backend=target_backend,
                        sha256=str(resolved_sha).strip() if resolved_sha else None,
                        original_filename=obj.filename,
                        folder=obj.path_dir.split("/")[0] if obj.path_dir else "synced",
                        title=meta.get("title") or custom.get("title") or None,
                        alt_text=meta.get("alt_text") or custom.get("alt_text") or None,
                        tags=meta.get("tags") or custom.get("tags") or None,
                        uploaded_by=str(resolved_owner).strip() if resolved_owner else None,
                        is_public=(raw_vis == "public"),
                        source_module=resolved_src,
                        source_entity_type=meta.get("source_entity_type") or custom.get("source_entity_type") or None,
                        source_entity_id=meta.get("source_entity_id") or custom.get("source_entity_id") or None,
                        metadata={"synced_from_provider": True, "etag": obj.etag or meta.get("etag")},
                    )
                    imported += 1

            cursor = list_res.next_cursor
            if not cursor:
                break

        pruned = 0
        if prune_missing:
            rows, _ = await self.repo.list_media(storage_backend=target_backend, active_only=True, limit=10000)
            for row in rows:
                if clean_prefix and not (row.relative_path == clean_prefix or row.relative_path.startswith(clean_prefix + "/")):
                    continue
                if row.relative_path not in seen_paths:
                    await self.repo.update_media(row.id, {"is_active": False})
                    pruned += 1

        return {
            "backend": target_backend,
            "prefix": clean_prefix,
            "scanned": scanned,
            "imported": imported,
            "already_tracked": already_tracked,
            "updated": updated_existing,
            "pruned": pruned,
        }

    async def handle_storage_file_transferred(self, payload: dict[str, Any] | None) -> dict[str, Any] | None:
        """
        Gestionnaire du hook `storage.file.transferred` :
        - En mode `move` : met à jour la fiche `MediaModel` existante (`storage_backend`, `relative_path`,
          `public_url`, `metadata_json`) en conservant exactement le même `media_id` (zéro rupture VirtualFK).
        - En mode `copy` : catalogue la nouvelle copie sur le provider destination (idempotent).
        """
        if not isinstance(payload, dict):
            return None

        from urllib.parse import urlencode

        src_backend = str(payload.get("source_backend") or "").strip().lower()
        dst_backend = str(payload.get("target_backend") or "").strip().lower()
        mode = str(payload.get("mode") or "copy").strip().lower()
        filename = str(payload.get("filename") or "").strip()
        target_filename = str(payload.get("target_filename") or filename).strip()
        src_dir = str(payload.get("source_path_dir") or "").strip().strip("/")
        dst_dir = str(payload.get("target_path_dir") or src_dir).strip().strip("/")
        file_info = payload.get("file") if isinstance(payload.get("file"), dict) else {}
        sha256 = payload.get("sha256") or (file_info.get("metadata") or {}).get("sha256")

        if not dst_backend or not target_filename:
            return None

        src_rel = f"{src_dir}/{filename}" if src_dir else filename
        dst_rel = f"{dst_dir}/{target_filename}" if dst_dir else target_filename

        if mode == "move" and src_backend and filename:
            existing_map = await self.repo.get_by_backend_and_paths(src_backend, [src_rel])
            if src_rel in existing_map:
                existing = existing_map[src_rel]
                try:
                    meta_obj = json.loads(existing.metadata_json or "{}") if existing.metadata_json else {}
                except Exception:
                    meta_obj = {}
                if not isinstance(meta_obj, dict):
                    meta_obj = {}
                meta_obj["storage_filename"] = target_filename
                meta_obj["storage_path_dir"] = dst_dir
                meta_obj["managed_by_core_storage"] = True
                meta_obj["migrated_from_backend"] = src_backend

                dl_query = urlencode({
                    "filename": target_filename,
                    "path_dir": dst_dir,
                    "backend": dst_backend,
                })
                updates: dict[str, Any] = {
                    "storage_backend": dst_backend,
                    "filename": target_filename,
                    "relative_path": dst_rel,
                    "public_url": f"/api/base/storage/files/download?{dl_query}",
                    "metadata_json": json.dumps(meta_obj, ensure_ascii=False),
                }
                if sha256:
                    updates["sha256"] = str(sha256).strip()
                if payload.get("file_size"):
                    updates["size_bytes"] = int(payload["file_size"])

                updated = await self.repo.update_media(existing.id, updates)
                if updated:
                    # Synchroniser la visibilité sur le provider cible avec la fiche MediaModel conservée
                    try:
                        storage = getattr(self.module.app, "storage", None)
                        if storage is not None and hasattr(storage, "set_visibility"):
                            desired_vis = "public" if existing.is_public else "private"
                            await storage.set_visibility(target_filename, desired_vis, path_dir=dst_dir, backend=dst_backend)
                    except Exception:
                        pass
                    result = updated.to_dict()
                    await self._emit_event("media.updated", result)
                    return result

        # Mode copy (ou fichier source non encore catalogué) : cloner les métadonnées métier d'origine si présentes
        src_media = None
        if src_backend and filename:
            src_map = await self.repo.get_by_backend_and_paths(src_backend, [src_rel])
            src_media = src_map.get(src_rel)

        cloned_meta: dict[str, Any] = {"transferred_from": src_backend, "transfer_mode": mode}
        if src_media is not None:
            try:
                orig_meta = json.loads(src_media.metadata_json or "{}") if src_media.metadata_json else {}
                if isinstance(orig_meta, dict):
                    cloned_meta = {**orig_meta, **cloned_meta, "copied_from_media_id": src_media.id}
            except Exception:
                pass

        is_public_val = (
            bool(src_media.is_public)
            if src_media is not None
            else (str(payload.get("visibility") or "public").lower() == "public")
        )
        # Propager la visibilité réelle sur le provider destination
        try:
            storage = getattr(self.module.app, "storage", None)
            if storage is not None and hasattr(storage, "set_visibility"):
                await storage.set_visibility(
                    target_filename,
                    "public" if is_public_val else "private",
                    path_dir=dst_dir,
                    backend=dst_backend,
                )
        except Exception:
            pass

        src_meta = payload.get("source_metadata") if isinstance(payload.get("source_metadata"), dict) else {}
        file_meta = file_info.get("metadata") if isinstance(file_info.get("metadata"), dict) else {}
        generic_sources = {"", "storage_sync", "storage_transfer", "core_storage"}

        resolved_source_module = None
        if src_media and src_media.source_module and str(src_media.source_module).strip() not in generic_sources:
            resolved_source_module = str(src_media.source_module).strip()
        elif src_meta.get("source_module") and str(src_meta.get("source_module")).strip() not in generic_sources:
            resolved_source_module = str(src_meta.get("source_module")).strip()
        elif file_meta.get("source_module") and str(file_meta.get("source_module")).strip() not in generic_sources:
            resolved_source_module = str(file_meta.get("source_module")).strip()
        elif src_media and src_media.source_module:
            resolved_source_module = str(src_media.source_module).strip()
        else:
            resolved_source_module = "storage_transfer"

        resolved_owner = (
            (src_media.uploaded_by if src_media and src_media.uploaded_by else None)
            or src_meta.get("owner_id")
            or file_meta.get("owner_id")
        )

        return await self.register_from_storage_upload(
            filename=target_filename,
            path_dir=dst_dir,
            file_size=int(payload.get("file_size") or file_info.get("file_size") or (src_media.size_bytes if src_media else 0) or 0),
            mime_type=file_info.get("mime_type") or (src_media.mime_type if src_media else None),
            storage_backend=dst_backend,
            sha256=sha256 or (src_media.sha256 if src_media else None),
            original_filename=(src_media.original_filename if src_media else target_filename),
            folder=(src_media.folder if src_media and src_media.folder else (dst_dir.split("/")[0] if dst_dir else "transferred")),
            title=(src_media.title if src_media and src_media.title else (src_meta.get("title") or file_meta.get("title"))),
            alt_text=(src_media.alt_text if src_media and src_media.alt_text else (src_meta.get("alt_text") or file_meta.get("alt_text"))),
            tags=(src_media.tags if src_media and src_media.tags else (src_meta.get("tags") or file_meta.get("tags"))),
            uploaded_by=str(resolved_owner).strip() if resolved_owner else None,
            is_public=is_public_val,
            source_module=resolved_source_module,
            source_entity_type=(src_media.source_entity_type if src_media else src_meta.get("source_entity_type")),
            source_entity_id=(src_media.source_entity_id if src_media else src_meta.get("source_entity_id")),
            source_reference=(src_media.source_reference if src_media else None),
            source_url=(src_media.source_url if src_media else None),
            metadata=cloned_meta,
        )

    async def resolve_batch(self, media_ids: list[str]) -> dict[str, dict[str, Any]]:
        if not media_ids:
            return {}
        rows, _ = await self.repo.list_media(ids=media_ids, limit=len(media_ids) + 10)
        return {m.id: m.to_dict() for m in rows}

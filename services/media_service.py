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
        self.module = module
        self.repo = MediaRepository(module)
        self.storage_root = os.path.realpath(storage_root or MediaConfig.STORAGE_ROOT)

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

    async def get_stats(self) -> dict[str, int]:
        return await self.repo.get_stats()

    async def list_media(self, **kwargs: Any) -> dict[str, Any]:
        items, total = await self.repo.list_media(**kwargs)
        return {"items": [m.to_dict() for m in items], "total": total}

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
        result = updated.to_dict()
        await self._emit_event("media.updated", result)
        return result

    async def delete_media(self, media_id: str) -> dict[str, Any]:
        mid = str(media_id or "").strip()
        if not mid:
            raise MediaValidationError("media_id requis.")

        rel_path = None
        async with self.module.app.db.get_session() as session:
            async with session.begin():
                entity = await self.repo.get_media(mid, session=session)
                if not entity:
                    raise MediaNotFoundError(f"Média introuvable : {mid}")
                rel_path = entity.relative_path
                await self._run_before_delete(entity, mid, session)
                await self.repo.delete_media(mid, session=session)

        # Suppression physique uniquement APRÈS commit SQL réussi
        if rel_path:
            try:
                disk_path = self.resolve_safe_disk_path(rel_path)
                await asyncio.to_thread(_remove_file_sync, disk_path)
            except Exception:
                pass

        await self._emit_event("media.deleted", {"id": mid})
        return {"id": mid, "deleted": True}

    async def resolve_batch(self, media_ids: list[str]) -> dict[str, dict[str, Any]]:
        if not media_ids:
            return {}
        rows, _ = await self.repo.list_media(ids=media_ids, limit=len(media_ids) + 10)
        return {m.id: m.to_dict() for m in rows}

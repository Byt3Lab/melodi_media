from __future__ import annotations

from typing import Any

from core.routing import Request, Response
from core.routing.decorator import require_permission
from modules.melodi_media.config import MediaConfig
from modules.melodi_media.services import MediaError, MediaService


class MediaAPIController:
    """Contrôleur API REST JSON + Upload multipart autonome pour `melodi_media`."""

    @staticmethod
    def _get_service(request: Request) -> MediaService:
        module = getattr(request, "module", None) or request.app.module_manager.modules.get("melodi_media")
        if module and getattr(module, "media_service", None):
            return module.media_service
        return MediaService(module)

    @staticmethod
    async def _read_json(request: Request) -> dict[str, Any]:
        if hasattr(request, "get_json"):
            data = request.get_json()
            if hasattr(data, "__await__"):
                data = await data
            return data if isinstance(data, dict) else {}
        data = getattr(request, "json", None)
        return data if isinstance(data, dict) else {}

    @staticmethod
    def _query(request: Request) -> dict[str, Any]:
        return getattr(request, "args", None) or getattr(request, "query", None) or {}

    @staticmethod
    def _parse_pagination(q: dict[str, Any]) -> tuple[int, int]:
        try:
            limit = int(q.get("limit", MediaConfig.DEFAULT_LIMIT))
        except (TypeError, ValueError):
            limit = MediaConfig.DEFAULT_LIMIT
        try:
            offset = int(q.get("offset", 0))
        except (TypeError, ValueError):
            offset = 0
        return limit, offset

    @staticmethod
    def _error_response(response: Response, exc: Exception):
        if isinstance(exc, MediaError):
            return response.render_json(
                {"success": False, "error": {"code": exc.code, "message": exc.message, "details": exc.details}},
                status_code=exc.status_code,
            )
        return response.render_json(
            {"success": False, "error": {"code": "INTERNAL_ERROR", "message": str(exc)}},
            status_code=500,
        )

    @staticmethod
    @require_permission("melodi_media.media:read")
    async def stats(request: Request, response: Response):
        try:
            data = await MediaAPIController._get_service(request).get_stats()
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:read")
    async def list_media(request: Request, response: Response):
        try:
            q = MediaAPIController._query(request)
            limit, offset = MediaAPIController._parse_pagination(q)
            res = await MediaAPIController._get_service(request).list_media(
                search=q.get("search") or q.get("q") or None,
                media_type=q.get("media_type") or None,
                folder=q.get("folder") or None,
                source_module=q.get("source_module") or None,
                limit=limit,
                offset=offset,
            )
            return response.render_json(
                {"success": True, "data": res["items"], "meta": {"total": res["total"], "limit": limit, "offset": offset}}
            )
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:read")
    async def get_media(request: Request, response: Response):
        try:
            mid = request.params.get("media_id") or MediaAPIController._query(request).get("media_id")
            data = await MediaAPIController._get_service(request).get_media(str(mid or ""))
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:upload")
    async def upload_media(request: Request, response: Response):
        try:
            files = await request.files if hasattr(request, "files") and callable(getattr(request.files, "__await__", None)) else getattr(request, "files", {})
            form = await request.form if hasattr(request, "form") and callable(getattr(request.form, "__await__", None)) else getattr(request, "form", {})
            file_obj = files.get("file") if hasattr(files, "get") else None
            if file_obj is None:
                return response.render_json(
                    {"success": False, "error": {"code": "VALIDATION_FAILED", "message": "Champ multipart 'file' requis."}},
                    status_code=400,
                )

            raw_bytes = file_obj.read()
            if hasattr(raw_bytes, "__await__"):
                raw_bytes = await raw_bytes

            user = getattr(request, "user", None)
            uid = getattr(user, "id", None) if user is not None and not isinstance(user, dict) else (user or {}).get("id")
            fdict = form or {}

            data = await MediaAPIController._get_service(request).upload_bytes(
                filename=getattr(file_obj, "filename", "file.bin") or "file.bin",
                content=raw_bytes,
                mime_type=getattr(file_obj, "mimetype", None) or getattr(file_obj, "content_type", None),
                folder=fdict.get("folder") or "general",
                title=fdict.get("title") or None,
                alt_text=fdict.get("alt_text") or None,
                tags=fdict.get("tags") or None,
                uploaded_by=str(uid) if uid else None,
                source_module=fdict.get("source_module") or None,
                source_entity_type=fdict.get("source_entity_type") or None,
                source_entity_id=fdict.get("source_entity_id") or None,
                source_reference=fdict.get("source_reference") or None,
                source_url=fdict.get("source_url") or None,
            )
            return response.render_json({"success": True, "data": data}, status_code=201)
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:manage")
    async def update_media(request: Request, response: Response):
        try:
            mid = request.params.get("media_id")
            body = await MediaAPIController._read_json(request)
            data = await MediaAPIController._get_service(request).update_metadata(str(mid or ""), body)
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:delete")
    async def delete_media(request: Request, response: Response):
        try:
            q = MediaAPIController._query(request)
            mid = request.params.get("media_id") or q.get("media_id") or q.get("id")
            data = await MediaAPIController._get_service(request).delete_media(str(mid or ""))
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:read")
    async def resolve_batch(request: Request, response: Response):
        try:
            body = await MediaAPIController._read_json(request)
            data = await MediaAPIController._get_service(request).resolve_batch(body.get("media_ids") or [])
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

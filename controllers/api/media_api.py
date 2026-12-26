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
            q = MediaAPIController._query(request)
            storage_backend = q.get("storage_backend") or q.get("backend")
            data = await MediaAPIController._get_service(request).get_stats(storage_backend=storage_backend)
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:read")
    async def list_media(request: Request, response: Response):
        try:
            q = MediaAPIController._query(request)
            limit, offset = MediaAPIController._parse_pagination(q)
            if q.get("page") is not None and str(q.get("page")).strip() != "":
                try:
                    page_num = max(1, int(q.get("page")))
                    offset = (page_num - 1) * limit
                except (TypeError, ValueError):
                    pass
            direct_only = str(q.get("direct_only") or "0").strip().lower() in ("1", "true", "yes")
            only_deleted = str(q.get("only_deleted") or q.get("trash") or "0").strip().lower() in ("1", "true", "yes")
            path_prefix = q.get("path_prefix")
            is_public_filter = MediaAPIController._parse_visibility_filter(q)
            res = await MediaAPIController._get_service(request).list_media(
                search=q.get("search") or q.get("q") or None,
                media_type=q.get("media_type") or None,
                folder=q.get("folder") or None,
                source_module=q.get("source_module") or None,
                storage_backend=q.get("storage_backend") or q.get("backend") or None,
                path_prefix=str(path_prefix) if path_prefix is not None and str(path_prefix) != "" else None,
                direct_only=direct_only,
                is_public=is_public_filter,
                only_deleted=only_deleted,
                limit=limit,
                offset=offset,
            )
            return response.render_json(
                {
                    "success": True,
                    "data": res["items"],
                    "meta": {
                        "total": res["total"],
                        "limit": res["limit"],
                        "offset": res["offset"],
                        "page": res["page"],
                        "total_pages": res["total_pages"],
                        "has_prev": res["has_prev"],
                        "has_next": res["has_next"],
                    },
                }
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
    @require_permission("melodi_media.media:upload")
    async def register_storage_upload(request: Request, response: Response):
        """
        POST /api/melodi_media/media/register-upload
        Enregistre dans la médiathèque un fichier déjà uploadé via `app.storage`
        (upload chunked/presigned) sans relire son contenu en mémoire.
        """
        try:
            body = await MediaAPIController._read_json(request)
            user = getattr(request, "user", None)
            uid = getattr(user, "id", None) if user is not None and not isinstance(user, dict) else (user or {}).get("id")

            file_info = body.get("file") if isinstance(body.get("file"), dict) else body
            meta_obj = file_info.get("metadata") if isinstance(file_info.get("metadata"), dict) else {}

            data = await MediaAPIController._get_service(request).register_from_storage_upload(
                filename=str(file_info.get("filename") or ""),
                path_dir=str(file_info.get("path_dir") or ""),
                file_size=int(file_info.get("file_size") or file_info.get("size_bytes") or 0),
                mime_type=file_info.get("mime_type") or None,
                storage_backend=str(file_info.get("storage_backend") or "local"),
                sha256=body.get("sha256") or meta_obj.get("sha256") or None,
                original_filename=body.get("original_filename") or file_info.get("filename") or None,
                folder=str(body.get("folder") or file_info.get("path_dir") or "general"),
                title=body.get("title") or None,
                alt_text=body.get("alt_text") or None,
                tags=body.get("tags") or None,
                uploaded_by=str(uid) if uid else None,
                is_public=bool(body.get("is_public", False)),
                source_module=body.get("source_module") or body.get("module_slug") or None,
                source_entity_type=body.get("source_entity_type") or None,
                source_entity_id=body.get("source_entity_id") or None,
                source_reference=body.get("source_reference") or None,
                source_url=body.get("source_url") or None,
                metadata=meta_obj,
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
            raw_perm = q.get("permanent")
            permanent = True if raw_perm is None else str(raw_perm).strip().lower() in ("1", "true", "yes")
            data = await MediaAPIController._get_service(request).delete_media(str(mid or ""), permanent=permanent)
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

    @staticmethod
    @require_permission("melodi_media.media:read")
    async def list_storage_providers(request: Request, response: Response):
        """GET /api/melodi_media/storage/providers — Liste les fournisseurs de stockage actifs."""
        try:
            data = await MediaAPIController._get_service(request).list_storage_providers()
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:read")
    async def browse_provider_objects(request: Request, response: Response):
        """GET /api/melodi_media/storage/objects?backend=s3&prefix=...&cursor=...&limit=50"""
        try:
            q = MediaAPIController._query(request)
            limit = int(q.get("limit") or 50)
            raw_delim = q.get("delimiter")
            delimiter = "/" if raw_delim is None else (str(raw_delim) or None)
            data = await MediaAPIController._get_service(request).browse_provider_objects(
                backend=q.get("backend") or q.get("storage_backend") or None,
                prefix=str(q.get("prefix") or ""),
                cursor=q.get("cursor") or None,
                limit=limit,
                delimiter=delimiter,
            )
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    def _parse_visibility_filter(q: dict[str, Any]) -> bool | None:
        raw_vis = str(q.get("visibility") or "").strip().lower()
        if raw_vis == "public":
            return True
        if raw_vis == "private":
            return False
        raw_pub = q.get("is_public")
        if raw_pub is None or str(raw_pub).strip() == "":
            return None
        v = str(raw_pub).strip().lower()
        if v in ("1", "true", "yes", "public"):
            return True
        if v in ("0", "false", "no", "private"):
            return False
        return None

    @staticmethod
    @require_permission("melodi_media.media:read")
    async def get_folder_tree(request: Request, response: Response):
        """GET /api/melodi_media/folders/tree"""
        try:
            q = MediaAPIController._query(request)
            data = await MediaAPIController._get_service(request).get_folder_tree(
                storage_backend=q.get("storage_backend") or q.get("backend") or None,
                media_type=q.get("media_type") or None,
                source_module=q.get("source_module") or None,
                search=q.get("search") or q.get("q") or None,
                is_public=MediaAPIController._parse_visibility_filter(q),
            )
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:manage")
    async def set_visibility(request: Request, response: Response):
        """POST /api/melodi_media/media/<media_id>/visibility"""
        try:
            mid = str(request.params.get("media_id") or "")
            body = await MediaAPIController._read_json(request)
            if "visibility" in body:
                vis = str(body.get("visibility") or "").strip().lower()
                if vis not in ("public", "private"):
                    return response.render_json(
                        {"success": False, "error": {"code": "VALIDATION_FAILED", "message": "visibility doit être 'public' ou 'private'."}},
                        status_code=400,
                    )
                is_public = vis == "public"
            else:
                is_public = bool(body.get("is_public", False))
            data = await MediaAPIController._get_service(request).set_visibility(mid, is_public)
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:upload")
    async def create_provider_folder(request: Request, response: Response):
        """POST /api/melodi_media/storage/folders"""
        try:
            body = await MediaAPIController._read_json(request)
            data = await MediaAPIController._get_service(request).create_provider_folder(
                path_dir=str(body.get("path_dir") or body.get("path") or ""),
                backend=body.get("backend") or body.get("storage_backend") or None,
            )
            return response.render_json({"success": True, "data": data}, status_code=201)
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:upload")
    async def import_provider_object(request: Request, response: Response):
        """POST /api/melodi_media/storage/import-object — Catalogue un fichier existant du provider dans la Médiathèque."""
        try:
            body = await MediaAPIController._read_json(request)
            user = getattr(request, "user", None)
            uid = getattr(user, "id", None) if user is not None and not isinstance(user, dict) else (user or {}).get("id")
            data = await MediaAPIController._get_service(request).import_provider_object(
                backend=str(body.get("backend") or body.get("storage_backend") or "local"),
                filename=str(body.get("filename") or ""),
                path_dir=str(body.get("path_dir") or ""),
                folder=body.get("folder") or None,
                uploaded_by=str(uid) if uid else None,
                source_module=body.get("source_module") or None,
            )
            return response.render_json({"success": True, "data": data}, status_code=201)
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:manage")
    async def sync_provider(request: Request, response: Response):
        """
        POST /api/melodi_media/storage/sync
        Synchronise dans melodi_media tous les fichiers d'un fournisseur (local, S3, MinIO, GCS...).
        Si `background=true` et TaskManager disponible, délègue en tâche asynchrone (202 Accepted).
        """
        try:
            body = await MediaAPIController._read_json(request)
            user = getattr(request, "user", None)
            uid = getattr(user, "id", None) if user is not None and not isinstance(user, dict) else (user or {}).get("id")
            backend = body.get("backend") or body.get("storage_backend") or None
            prefix = str(body.get("prefix") or "")
            prune_missing = bool(body.get("prune_missing", False))
            run_bg = bool(body.get("background", False))

            if run_bg and getattr(request.app, "task_manager", None) is not None:
                task_id = await request.app.task_manager.dispatch(
                    "melodi_media.sync_provider",
                    backend=backend,
                    prefix=prefix,
                    prune_missing=prune_missing,
                    uploaded_by=str(uid) if uid else None,
                )
                return response.render_json(
                    {"success": True, "data": {"async": True, "task_id": str(task_id)}},
                    status_code=202,
                )

            data = await MediaAPIController._get_service(request).sync_provider(
                backend=backend,
                prefix=prefix,
                prune_missing=prune_missing,
                uploaded_by=str(uid) if uid else None,
            )
            return response.render_json({"success": True, "data": {**data, "async": False}})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

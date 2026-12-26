"""Contrôleur API REST pour la gouvernance Médiathèque (corbeille, lot, partage, déduplication, audit, quotas)."""
from __future__ import annotations

from typing import Any

from core.routing import Request, Response, require_permission
from modules.melodi_media.controllers.api.media_api import MediaAPIController


class MediaGovernanceAPIController:
    """Endpoints REST complémentaires de gouvernance pour `melodi_media`."""

    @staticmethod
    @require_permission("melodi_media.media:delete")
    async def restore_media(request: Request, response: Response):
        """POST /api/melodi_media/media/<media_id>/restore"""
        try:
            mid = str(request.params.get("media_id") or "")
            data = await MediaAPIController._get_service(request).governance.restore_media(mid)
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:delete")
    async def purge_trash(request: Request, response: Response):
        """POST /api/melodi_media/trash/purge"""
        try:
            body = await MediaAPIController._read_json(request)
            older = body.get("older_than_days")
            older_int = int(older) if older is not None and str(older).strip() != "" else None
            backend = body.get("storage_backend") or body.get("backend") or None
            data = await MediaAPIController._get_service(request).governance.purge_trash(
                older_than_days=older_int,
                storage_backend=backend,
            )
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:manage")
    async def bulk_action(request: Request, response: Response):
        """POST /api/melodi_media/media/bulk"""
        try:
            body = await MediaAPIController._read_json(request)
            data = await MediaAPIController._get_service(request).governance.execute_bulk_action(
                action=str(body.get("action") or ""),
                media_ids=body.get("media_ids") or [],
                visibility=body.get("visibility"),
                folder=body.get("folder"),
            )
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:read")
    async def create_share_link(request: Request, response: Response):
        """POST /api/melodi_media/media/<media_id>/share"""
        try:
            mid = str(request.params.get("media_id") or "")
            body = await MediaAPIController._read_json(request)
            expires_in = int(body.get("expires_in") or 3600)
            data = await MediaAPIController._get_service(request).governance.create_share_link(mid, expires_in=expires_in)
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:read")
    async def check_duplicate(request: Request, response: Response):
        """GET /api/melodi_media/media/check-duplicate?sha256=...&storage_backend=..."""
        try:
            q = MediaAPIController._query(request)
            sha256 = str(q.get("sha256") or "").strip()
            backend = q.get("storage_backend") or q.get("backend") or None
            items = await MediaAPIController._get_service(request).governance.find_duplicates(sha256, storage_backend=backend)
            return response.render_json({"success": True, "data": {"exists": len(items) > 0, "count": len(items), "items": items}})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:read")
    async def storage_breakdown(request: Request, response: Response):
        """GET /api/melodi_media/storage/breakdown"""
        try:
            data = await MediaAPIController._get_service(request).governance.get_storage_breakdown()
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

    @staticmethod
    @require_permission("melodi_media.media:manage")
    async def storage_audit(request: Request, response: Response):
        """GET /api/melodi_media/storage/audit?backend=..."""
        try:
            q = MediaAPIController._query(request)
            backend = q.get("backend") or q.get("storage_backend") or None
            data = await MediaAPIController._get_service(request).governance.audit_provider_integrity(storage_backend=backend)
            return response.render_json({"success": True, "data": data})
        except Exception as exc:
            return MediaAPIController._error_response(response, exc)

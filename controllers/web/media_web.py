from __future__ import annotations

import os
from quart import send_file

from core.page_builder import Component, Page
from core.routing import Request, Response
from core.routing.decorator import require_permission
from base.components import admin_layout
from modules.melodi_media.services import MediaService


class MediaWebController:
    """Contrôleur Web SPA + distribution sécurisée des fichiers pour MELODI Médiathèque."""

    @staticmethod
    @require_permission("melodi_media.media:read")
    async def index(request: Request, response: Response):
        content = Component(module_name="melodi_media", name="media_shell")
        content.add_template("spa/media_shell.html")
        page = Page("MELODI Médiathèque", admin_layout(content))
        return await response.render_page(page)

    @staticmethod
    async def serve_media(request: Request, response: Response):
        relative_path = request.params.get("relative_path") or ""
        module = getattr(request, "module", None) or request.app.module_manager.modules.get("melodi_media")
        service = getattr(module, "media_service", None) or MediaService(module)
        try:
            disk_path = service.resolve_safe_disk_path(str(relative_path))
        except Exception:
            return response.render_json({"success": False, "error": "Chemin invalide"}, status_code=400)

        if not os.path.isfile(disk_path):
            return response.render_json({"success": False, "error": "Fichier introuvable"}, status_code=404)
        return await send_file(disk_path)

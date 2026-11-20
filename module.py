from __future__ import annotations

from typing import Any
from core.module import ApplicationModule, Permission
from modules.melodi_media.controllers.api import MediaAPIController
from modules.melodi_media.controllers.web import MediaWebController
from modules.melodi_media.services.media_service import MediaService
from modules.melodi_media.services.media_resolver import MediaResolver


class MelodiMediaModule(ApplicationModule):
    def __init__(self):
        super().__init__(name="melodi_media", router_name="melodi_media")
        self.media_service: MediaService | None = None

    def _get_permissions(self):
        return [
            Permission(self, "media:read", description="Consulter la médiathèque"),
            Permission(self, "media:upload", description="Téléverser des médias"),
            Permission(self, "media:manage", description="Gérer et modifier les métadonnées des médias"),
            Permission(self, "media:download", description="Télécharger des médias"),
            Permission(self, "media:delete", description="Supprimer des médias")
        ]

    async def load(self):
        self.media_service = MediaService(self)

        # 1. Routes API
        self.api_router.add_route("/media", MediaAPIController.list_media_api, methods=["GET"])
        self.api_router.add_route("/media/storage-services", MediaAPIController.list_storage_services_api, methods=["GET"])
        self.api_router.add_route("/media/<media_id>", MediaAPIController.get_media_api, methods=["GET"])
        self.api_router.add_route("/media/upload", MediaAPIController.upload_media_api, methods=["POST"])
        self.api_router.add_route("/media/<media_id>/update", MediaAPIController.update_media_api, methods=["POST"])
        self.api_router.add_route("/media/<media_id>/delete", MediaAPIController.delete_media_api, methods=["POST", "DELETE"])

        self.api_admin_router.add_route("/media", MediaAPIController.list_media_api, methods=["GET"])
        self.api_admin_router.add_route("/media/storage-services", MediaAPIController.list_storage_services_api, methods=["GET"])
        self.api_admin_router.add_route("/media/<media_id>", MediaAPIController.get_media_api, methods=["GET"])
        self.api_admin_router.add_route("/media/upload", MediaAPIController.upload_media_api, methods=["POST"])
        self.api_admin_router.add_route("/media/<media_id>/update", MediaAPIController.update_media_api, methods=["POST"])
        self.api_admin_router.add_route("/media/<media_id>/delete", MediaAPIController.delete_media_api, methods=["POST", "DELETE"])

        # 2. Routes Web
        self.admin_router.add_route("/", MediaWebController.index, methods=["GET"])
        self.public_router.add_route("/media/<path:relative_path>", MediaWebController.serve_media, methods=["GET"])
        self.app.public_router.add_route("/media/<path:relative_path>", MediaWebController.serve_media, methods=["GET"])

        # 3. Actions Hooks
        self.add_action("get_media_info", self.action_get_media_info)
        self.add_action("get_media_url", self.action_get_media_url)
        self.add_action("resolve_media_batch", self.action_resolve_media_batch)
        self.add_action("upload_media", self.action_upload_media)
        self.add_action("delete_media", self.action_delete_media)

        # 4. Navigation
        self.add_navigation()

    def add_navigation(self):
        self.app.registry.add_nav_item(
            {
                "id": "nav_melodi_media",
                "label": "Médiathèque",
                "icon": "name=perm_media&fill=white",
                "url": "/admin/melodi_media/",
                "priority": 55,
                "required_permission": "melodi_media.media:read",
                "module_name": self.name
            },
            zone="admin_sidebar"
        )

    async def action_get_media_info(self, payload: dict | str):
        media_id = payload.get("media_id") if isinstance(payload, dict) else payload
        if not media_id:
            return None
        return await self.media_service.get_media_by_id(media_id)

    async def action_get_media_url(self, payload: dict | str):
        media_id = payload.get("media_id") if isinstance(payload, dict) else payload
        if not media_id:
            return None
        return await MediaResolver.get_url(self.app, media_id)

    async def action_resolve_media_batch(self, payload: dict):
        entities = payload.get("entities", [])
        fields = payload.get("fields", {})
        return await MediaResolver.resolve(self.app, entities, fields)

    async def action_upload_media(self, payload: dict):
        file_obj = payload.get("file")
        if file_obj is None:
            return None
        return await self.media_service.upload_media(
            file=file_obj,
            title=payload.get("title"),
            alt_text=payload.get("alt_text"),
            caption=payload.get("caption"),
            description=payload.get("description"),
            module_name=payload.get("module_name"),
            entity_type=payload.get("entity_type"),
            entity_id=payload.get("entity_id"),
            user_id=payload.get("user_id"),
            storage_backend=payload.get("storage_backend"),
        )

    async def action_delete_media(self, payload: dict | str):
        media_id = payload.get("media_id") if isinstance(payload, dict) else payload
        if not media_id:
            return False
        return await self.media_service.delete_media(media_id)


module = MelodiMediaModule()

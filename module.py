from __future__ import annotations

from typing import Any

from core.module import ApplicationModule, Permission
from core.utils.url import _url
from modules.melodi_media.components import media_picker_comp
from modules.melodi_media.config import MediaTables
from modules.melodi_media.controllers.api import MediaAPIController
from modules.melodi_media.controllers.api.media_governance_api import MediaGovernanceAPIController
from modules.melodi_media.controllers.web import MediaWebController
from modules.melodi_media.services import MediaService


class MelodiMediaModule(ApplicationModule):
    """Module d'infrastructure autonome de médiathèque unifiée."""

    def __init__(self) -> None:
        super().__init__(name="melodi_media", router_name="melodi_media")
        self.media_service: MediaService | None = None

    def _get_permissions(self) -> list[Permission]:
        return [
            Permission(self, "media:read", description="Consulter la médiathèque"),
            Permission(self, "media:upload", description="Téléverser des fichiers médias"),
            Permission(self, "media:manage", description="Modifier les métadonnées des médias"),
            Permission(self, "media:delete", description="Supprimer des fichiers médias"),
        ]

    async def run_dev_migrations(self) -> None:
        from sqlalchemy import text
        from modules.melodi_media.models import MediaModel

        await self.app.db.create_all([MediaModel])
        try:
            async with self.app.db.get_session() as session:
                await session.execute(
                    text(f"ALTER TABLE {MediaTables.MEDIA} ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP NULL")
                )
                await session.commit()
        except Exception:
            pass

    def _register_actions(self) -> None:
        self.add_action("media.list", self.action_list_media)
        self.add_action("media.get", self.action_get_media_info)
        self.add_action("media.upload", self.action_upload_media)
        self.add_action("media.delete", self.action_delete_media)
        self.add_action("media.resolve", self.action_resolve_batch)
        # Alias rétrocompatibles
        self.add_action("get_media_info", self.action_get_media_info)
        self.add_action("get_media_url", self.action_get_media_url)
        self.add_action("resolve_media_batch", self.action_resolve_batch)
        self.add_action("upload_media", self.action_upload_media)
        self.add_action("delete_media", self.action_delete_media)

    def _register_routes(self) -> None:
        for router in (self.api_router, self.api_admin_router):
            router.add_route("/stats", MediaAPIController.stats, methods=["GET"])
            router.add_route("/media", MediaAPIController.list_media, methods=["GET"])
            router.add_route("/media/upload", MediaAPIController.upload_media, methods=["POST"])
            router.add_route("/media/register-upload", MediaAPIController.register_storage_upload, methods=["POST"])
            router.add_route("/media/resolve", MediaAPIController.resolve_batch, methods=["POST"])
            router.add_route("/media/bulk", MediaGovernanceAPIController.bulk_action, methods=["POST"])
            router.add_route("/media/check-duplicate", MediaGovernanceAPIController.check_duplicate, methods=["GET"])
            router.add_route("/trash/purge", MediaGovernanceAPIController.purge_trash, methods=["POST"])
            router.add_route("/folders/tree", MediaAPIController.get_folder_tree, methods=["GET"])
            router.add_route("/storage/providers", MediaAPIController.list_storage_providers, methods=["GET"])
            router.add_route("/storage/objects", MediaAPIController.browse_provider_objects, methods=["GET"])
            router.add_route("/storage/folders", MediaAPIController.create_provider_folder, methods=["POST"])
            router.add_route("/storage/import-object", MediaAPIController.import_provider_object, methods=["POST"])
            router.add_route("/storage/sync", MediaAPIController.sync_provider, methods=["POST"])
            router.add_route("/storage/breakdown", MediaGovernanceAPIController.storage_breakdown, methods=["GET"])
            router.add_route("/storage/audit", MediaGovernanceAPIController.storage_audit, methods=["GET"])
            router.add_route("/media/<media_id>", MediaAPIController.get_media, methods=["GET"])
            router.add_route("/media/<media_id>", MediaAPIController.update_media, methods=["PUT"])
            router.add_route("/media/<media_id>/visibility", MediaAPIController.set_visibility, methods=["POST"])
            router.add_route("/media/<media_id>/restore", MediaGovernanceAPIController.restore_media, methods=["POST"])
            router.add_route("/media/<media_id>/share", MediaGovernanceAPIController.create_share_link, methods=["POST"])
            router.add_route("/media/<media_id>", MediaAPIController.delete_media, methods=["DELETE"])

        self.admin_router.add_route("", MediaWebController.index, methods=["GET"])
        self.admin_router.add_route("/", MediaWebController.index, methods=["GET"])
        if getattr(self, "router", None):
            self.router.add_route("/media/<path:relative_path>", MediaWebController.serve_media, methods=["GET"])
        if getattr(self.app, "public_router", None):
            self.app.public_router.add_route("/media/<path:relative_path>", MediaWebController.serve_media, methods=["GET"])

    def _register_navigation(self) -> None:
        perm_read = "melodi_media.media:read"
        self.register_navigation(
            id="melodi_media_root",
            label="Médiathèque",
            icon="name=perm_media&fill=white",
            url="/admin/melodi_media/#/all",
            priority=55,
            required_permission=perm_read,
            children=[
                {
                    "id": "melodi_media_all",
                    "label": "Tous les fichiers",
                    "icon": "name=folder_open&fill=white",
                    "url": "/admin/melodi_media/#/all",
                    "required_permission": perm_read,
                },
                {
                    "id": "melodi_media_images",
                    "label": "Images",
                    "icon": "name=image&fill=white",
                    "url": "/admin/melodi_media/#/image",
                    "required_permission": perm_read,
                },
                {
                    "id": "melodi_media_documents",
                    "label": "Documents",
                    "icon": "name=description&fill=white",
                    "url": "/admin/melodi_media/#/document",
                    "required_permission": perm_read,
                },
            ],
        )

    async def _integrate_with_base(self) -> None:
        await self.register_virtual_fk(
            target_module="base",
            hook_name="user.before_delete",
            source_table=MediaTables.MEDIA,
            source_column="uploaded_by",
            target_table="ml_base_users",
            target_column="id",
            on_delete="SET_NULL",
            description="Détache uploaded_by d'un média lorsqu'un utilisateur est supprimé.",
        )

    def _register_components(self) -> None:
        if getattr(self, "app", None) and getattr(self.app, "component_registry", None):
            self.register_many_components({
                "media_picker": media_picker_comp,
                "media_picker_comp": media_picker_comp,
            })

    def _register_assets(self) -> None:
        def _resolve_url(context: dict[str, Any]) -> str:
            opts: dict[str, Any] = {"module": "melodi_media", "path": ["components", "index.js"]}
            if context.get("app_version"):
                opts["v"] = context["app_version"]
            return _url("static", opts)

        self.enqueue_script(
            "melodi-media-components",
            _resolve_url,
            scope="all",
            priority=20,
            deps=("base-components-index",),
            location="body",
            type="module",
        )

    async def load(self) -> None:
        self.permissions = self._get_permissions()
        self.media_service = MediaService(self)

        if getattr(getattr(self.app, "server", None), "app", None) and self.app.server.app.debug:
            await self.run_dev_migrations()

        self._register_actions()
        self._register_storage_tracking_hooks()
        self._register_tasks()
        self._register_routes()
        self._register_navigation()
        self._register_components()
        self._register_assets()
        await self.integration_with_module("base", self._integrate_with_base)

    def _register_storage_tracking_hooks(self) -> None:
        """Abonne melodi_media aux hooks Core de stockage pour suivre automatiquement tous les fichiers."""
        hooks = getattr(getattr(self, "app", None), "hooks", None)
        if hooks is None or not hasattr(hooks, "add_action"):
            return

        async def _on_storage_saved(payload: dict[str, Any]):
            if getattr(self, "media_service", None):
                await self.media_service.handle_storage_file_saved(payload)

        async def _on_storage_meta_updated(payload: dict[str, Any]):
            if getattr(self, "media_service", None):
                await self.media_service.handle_storage_metadata_updated(payload)

        async def _on_storage_deleted(payload: dict[str, Any]):
            if getattr(self, "media_service", None):
                await self.media_service.handle_storage_file_deleted(payload)

        async def _on_storage_transferred(payload: dict[str, Any]):
            if getattr(self, "media_service", None):
                await self.media_service.handle_storage_file_transferred(payload)

        hooks.add_action("storage.file.saved", _on_storage_saved)
        hooks.add_action("storage.upload.completed", _on_storage_saved)
        hooks.add_action("storage.file.metadata_updated", _on_storage_meta_updated)
        hooks.add_action("storage.file.deleted", _on_storage_deleted)
        hooks.add_action("storage.file.transferred", _on_storage_transferred)

    def _register_tasks(self) -> None:
        """Enregistre la tâche asynchrone de synchronisation de fournisseur dans TaskManager."""
        try:
            from core.tasks.registry import task

            @task("melodi_media.sync_provider", module="melodi_media")
            async def sync_provider_task(
                backend: str | None = None,
                prefix: str = "",
                prune_missing: bool = False,
                uploaded_by: str | None = None,
            ) -> dict[str, Any]:
                return await self.media_service.sync_provider(
                    backend=backend,
                    prefix=prefix,
                    prune_missing=bool(prune_missing),
                    uploaded_by=uploaded_by,
                )

            @task("melodi_media.purge_trash", module="melodi_media")
            async def purge_trash_task(older_than_days: int = 30, storage_backend: str | None = None) -> dict[str, Any]:
                return await self.media_service.governance.purge_trash(
                    older_than_days=older_than_days,
                    storage_backend=storage_backend,
                )
        except Exception:
            pass

    # ─── Handlers d'Actions Inter-Modules ──────────────────────────────────────

    async def action_list_media(self, payload: dict[str, Any] | None = None) -> dict[str, Any]:
        p = payload or {}
        assert self.media_service is not None
        return await self.media_service.list_media(
            search=p.get("search"),
            media_type=p.get("media_type"),
            folder=p.get("folder"),
            source_module=p.get("source_module"),
            ids=p.get("ids"),
            limit=p.get("limit"),
            offset=p.get("offset"),
        )

    async def action_get_media_info(self, payload: dict[str, Any] | str | None = None) -> dict[str, Any] | None:
        media_id = payload.get("media_id") or payload.get("id") if isinstance(payload, dict) else payload
        if not media_id:
            return None
        assert self.media_service is not None
        try:
            return await self.media_service.get_media(str(media_id))
        except Exception:
            return None

    async def action_get_media_url(self, payload: dict[str, Any] | str | None = None) -> str | None:
        info = await self.action_get_media_info(payload)
        return info.get("public_url") if info else None

    async def action_upload_media(self, payload: dict[str, Any]) -> dict[str, Any]:
        p = payload or {}
        assert self.media_service is not None
        return await self.media_service.upload_bytes(
            filename=str(p.get("filename") or "file.bin"),
            content=p.get("content") or b"",
            mime_type=p.get("mime_type"),
            folder=str(p.get("folder") or "general"),
            title=p.get("title"),
            alt_text=p.get("alt_text"),
            tags=p.get("tags"),
            uploaded_by=p.get("uploaded_by"),
            is_public=bool(p.get("is_public", True)),
            source_module=p.get("source_module"),
            source_entity_type=p.get("source_entity_type"),
            source_entity_id=p.get("source_entity_id"),
            source_reference=p.get("source_reference"),
            source_url=p.get("source_url"),
            metadata=p.get("metadata"),
        )

    async def action_delete_media(self, payload: dict[str, Any] | str) -> dict[str, Any]:
        media_id = payload.get("media_id") or payload.get("id") if isinstance(payload, dict) else payload
        assert self.media_service is not None
        return await self.media_service.delete_media(str(media_id or ""))

    async def action_resolve_batch(self, payload: dict[str, Any] | None = None) -> dict[str, Any]:
        p = payload or {}
        assert self.media_service is not None
        return await self.media_service.resolve_batch(p.get("media_ids") or [])


module = MelodiMediaModule()

import json
import os
import tempfile
import unittest
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock, MagicMock

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from core.module.module_manager import ModuleManager
from modules.melodi_media.config import MODULE_NAME, MediaTables, PREFIX_TABLE
from modules.melodi_media.models import MediaModel
from modules.melodi_media.module import MelodiMediaModule
from modules.melodi_media.services import MediaService, MediaValidationError, MediaVetoError


class _InMemoryDB:
    def __init__(self) -> None:
        self.engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
        self.session_factory = async_sessionmaker(self.engine, class_=AsyncSession, expire_on_commit=False)

    async def create_tables(self) -> None:
        async with self.engine.begin() as conn:
            await conn.run_sync(lambda sc: MediaModel.metadata.create_all(sc, tables=[MediaModel.__table__]))

    @asynccontextmanager
    async def get_session(self):
        async with self.session_factory() as session:
            yield session

    async def close(self) -> None:
        await self.engine.dispose()


class TestMelodiMediaModule(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = _InMemoryDB()
        await self.db.create_tables()
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.filters: dict[str, list] = {}
        self.events: list[tuple[str, dict]] = []

        self.app = MagicMock()
        self.app.db = self.db
        self.app.server = MagicMock()
        self.app.server.app = MagicMock()
        self.app.server.app.debug = False
        self.app.event_bus = None

        self.mod = MelodiMediaModule()
        self.mod.app = self.app
        self.mod.dirname = MODULE_NAME
        self.mod.t = lambda key, default=None, context=None: default or key

        async def _exec_filter(hook_name, payload=None):
            current = payload
            for fn in self.filters.get(hook_name, []):
                current = await fn(current)
            return current

        async def _notify_event(event_name, data=None):
            self.events.append((event_name, data))

        self.mod.execute_filter = _exec_filter
        self.mod.notify_event_listener = _notify_event
        self.service = MediaService(self.mod, storage_root=self.tmp_dir.name)
        self.mod.media_service = self.service

    async def asyncTearDown(self):
        await self.db.close()
        self.tmp_dir.cleanup()

    def test_01_standalone_manifest_prefix_and_security(self):
        mm = ModuleManager.__new__(ModuleManager)
        self.assertTrue(mm.is_valid_module_name("melodi_media"))
        self.assertIn("melodi_media", PREFIX_TABLE)
        self.assertTrue(MediaTables.MEDIA.startswith(PREFIX_TABLE))

        with open("modules/melodi_media/infos.json", encoding="utf-8") as fh:
            info = json.load(fh)
        self.assertEqual(info["depends"], ["base"])

        with self.assertRaises(MediaValidationError):
            self.service.resolve_safe_disk_path("../../etc/passwd")

    async def test_02_module_load_rbac_nav_and_i18n(self):
        mod = MelodiMediaModule()
        mod.app = self.app
        mod.api_router = MagicMock()
        mod.api_admin_router = MagicMock()
        mod.admin_router = MagicMock()
        mod.public_router = MagicMock()
        mod.add_action = MagicMock()
        mod.register_navigation = MagicMock()
        mod.integration_with_module = AsyncMock()

        await mod.load()

        mod.integration_with_module.assert_awaited_once()
        nav_kwargs = mod.register_navigation.call_args.kwargs
        self.assertEqual(nav_kwargs["required_permission"], "melodi_media.media:read")
        for child in nav_kwargs["children"]:
            self.assertEqual(child["required_permission"], "melodi_media.media:read")

        for lang in ("fr", "en"):
            self.assertTrue(os.path.exists(f"modules/melodi_media/langs/{lang}/messages.json"))

    async def test_03_upload_traceability_resolve_and_before_delete_veto(self):
        uploaded = await self.service.upload_bytes(
            filename="statuts_asso.pdf",
            content=b"%PDF-1.4 fake pdf content",
            folder="documents",
            title="Statuts Association",
            source_module="byt3lab_asso",
            source_entity_type="document",
            source_entity_id="doc_1",
            source_reference="STATUTS-2026",
        )
        self.assertEqual(uploaded["media_type"], "document")
        self.assertEqual(uploaded["source_module"], "byt3lab_asso")
        disk_path = self.service.resolve_safe_disk_path(uploaded["relative_path"])
        self.assertTrue(os.path.isfile(disk_path))

        # Batch resolver
        resolved = await self.service.resolve_batch([uploaded["id"]])
        self.assertIn(uploaded["id"], resolved)

        # Veto avant suppression -> fichier conservé sur disque et en DB
        async def veto_media(payload):
            if payload["entity_id"] == uploaded["id"]:
                payload["allowed"] = False
                payload["reason"] = "Média attaché dans byt3lab_asso"
            return payload

        self.filters["media.before_delete"] = [veto_media]
        with self.assertRaises(MediaVetoError):
            await self.service.delete_media(uploaded["id"])
        self.assertTrue(os.path.isfile(disk_path))

        # Sans veto -> supprimé en DB ET sur disque
        self.filters.clear()
        deleted = await self.service.delete_media(uploaded["id"])
        self.assertTrue(deleted["deleted"])
        self.assertFalse(os.path.isfile(disk_path))


if __name__ == "__main__":
    unittest.main()

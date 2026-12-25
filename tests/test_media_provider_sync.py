from __future__ import annotations

import tempfile
import unittest
from contextlib import asynccontextmanager
from unittest.mock import MagicMock

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from core.file_management.local_storage import LocalStorage
from core.file_management.storage import Storage
from modules.melodi_media.config import MODULE_NAME
from modules.melodi_media.models import MediaModel
from modules.melodi_media.module import MelodiMediaModule
from modules.melodi_media.services import MediaService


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


class _SimpleHooks:
    def __init__(self) -> None:
        self._actions: dict[str, list] = {}

    def add_action(self, name: str, fn) -> None:
        self._actions.setdefault(name, []).append(fn)

    async def do_action(self, name: str, payload=None) -> None:
        for fn in self._actions.get(name, []):
            await fn(payload)


class TestMediaProviderAutoTrackingAndSync(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = _InMemoryDB()
        await self.db.create_tables()
        self.tmp_dir = tempfile.TemporaryDirectory()

        self.app = MagicMock()
        self.app.db = self.db
        self.app.config = {"PATH_DIR_STORAGE": self.tmp_dir.name, "DEFAULT_STORAGE_BACKEND": "local"}
        self.app.hooks = _SimpleHooks()
        self.app.event_bus = None
        self.app.storage = Storage(self.app)
        self.app.storage.register_backend("local", LocalStorage(self.tmp_dir.name))
        self.app.storage.backend = self.app.storage.get_backend("local")

        self.mod = MelodiMediaModule()
        self.mod.app = self.app
        self.mod.dirname = MODULE_NAME
        self.mod.media_service = MediaService(self.mod, storage_root=self.tmp_dir.name)
        self.mod.notify_event_listener = lambda *args, **kwargs: None

        async def _noop_event(*args, **kwargs):
            return None

        self.mod.notify_event_listener = _noop_event
        self.mod._register_storage_tracking_hooks()

    async def asyncTearDown(self):
        await self.db.close()
        self.tmp_dir.cleanup()

    async def test_auto_tracking_on_storage_save_and_idempotence(self):
        # 1) Un module quelconque sauvegarde un fichier via app.storage.save()
        saved = await self.app.storage.save(b"hello world", path_dir="invoices", custom_filename="inv_01.pdf")
        self.assertEqual(saved.filename, "inv_01.pdf")

        # 2) Il doit être automatiquement suivi dans melodi_media
        res = await self.mod.media_service.list_media(storage_backend="local")
        self.assertEqual(res["total"], 1)
        item = res["items"][0]
        self.assertEqual(item["filename"], "inv_01.pdf")
        self.assertEqual(item["storage_backend"], "local")
        self.assertEqual(item["relative_path"], "invoices/inv_01.pdf")

        # 3) Un second appel (ex: widget ou hook en double) ne crée aucun doublon
        again = await self.mod.media_service.handle_storage_file_saved({
            "backend": "local",
            "file": saved.to_dict(),
        })
        self.assertEqual(again["id"], item["id"])
        res_after = await self.mod.media_service.list_media(storage_backend="local")
        self.assertEqual(res_after["total"], 1)

    async def test_sync_provider_imports_existing_files_and_prunes_missing(self):
        # Déposer directement des fichiers dans LocalStorage (comme un bucket externe déjà rempli)
        local_backend = self.app.storage.get_backend("local")
        await local_backend.save(b"video bytes", "course1.mp4", path_dir="courses")
        await local_backend.save(b"pdf bytes", "syllabus.pdf", path_dir="courses")

        report = await self.mod.media_service.sync_provider(backend="local", prefix="courses")
        self.assertEqual(report["scanned"], 2)
        self.assertEqual(report["imported"], 2)
        self.assertEqual(report["already_tracked"], 0)

        # Une 2e synchro ne réimporte rien
        report2 = await self.mod.media_service.sync_provider(backend="local", prefix="courses")
        self.assertEqual(report2["imported"], 0)
        self.assertEqual(report2["already_tracked"], 2)

        # Supprimer un fichier physiquement hors MELODI et lancer sync avec prune_missing=True
        local_backend.delete("syllabus.pdf", path_dir="courses")
        report3 = await self.mod.media_service.sync_provider(backend="local", prefix="courses", prune_missing=True)
        self.assertEqual(report3["pruned"], 1)


if __name__ == "__main__":
    unittest.main()

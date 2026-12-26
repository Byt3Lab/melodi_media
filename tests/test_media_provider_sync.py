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

    async def test_move_between_providers_preserves_media_id_and_updates_backend(self):
        with tempfile.TemporaryDirectory() as s3_dir:
            s3_mock = LocalStorage(s3_dir)
            self.app.storage.register_backend("s3_mock", s3_mock)

            # 1) Upload sur local -> suivi auto dans melodi_media
            await self.app.storage.save(b"important video", path_dir="videos", custom_filename="lesson1.mp4")
            listed = await self.mod.media_service.list_media(storage_backend="local")
            self.assertEqual(listed["total"], 1)
            original_id = listed["items"][0]["id"]

            # 2) Déplacer (move) local -> s3_mock
            res = await self.app.storage.transfer_file(
                filename="lesson1.mp4",
                source_backend="local",
                target_backend="s3_mock",
                source_path_dir="videos",
                mode="move",
                conflict_policy="overwrite",
            )
            self.assertTrue(res.deleted_source)

            # 3) Le même media_id est conservé, mais pointe désormais sur s3_mock !
            updated = await self.mod.media_service.get_media(original_id)
            self.assertEqual(updated["id"], original_id)
            self.assertEqual(updated["storage_backend"], "s3_mock")
            self.assertIn("backend=s3_mock", updated["public_url"])
            self.assertFalse(self.app.storage.exists("lesson1.mp4", path_dir="videos", backend="local"))
            self.assertTrue(self.app.storage.exists("lesson1.mp4", path_dir="videos", backend="s3_mock"))

    async def test_folder_tree_and_path_pagination(self):
        await self.mod.media_service.register_from_storage_upload(filename="r.txt", path_dir="", file_size=10, storage_backend="local")
        await self.mod.media_service.register_from_storage_upload(filename="a1.txt", path_dir="docs", file_size=20, storage_backend="local")
        await self.mod.media_service.register_from_storage_upload(filename="b1.txt", path_dir="docs/sub", file_size=30, storage_backend="local")
        await self.mod.media_service.register_from_storage_upload(filename="b2.txt", path_dir="docs/sub", file_size=40, storage_backend="local")

        tree_data = await self.mod.media_service.get_folder_tree(storage_backend="local")
        self.assertEqual(tree_data["total_files"], 4)
        self.assertEqual(tree_data["root_direct_files"], 1)
        self.assertEqual(len(tree_data["tree"]), 1)
        docs_node = tree_data["tree"][0]
        self.assertEqual(docs_node["name"], "docs")
        self.assertEqual(docs_node["file_count"], 3)
        self.assertEqual(docs_node["direct_file_count"], 1)
        self.assertEqual(docs_node["children"][0]["path"], "docs/sub")
        self.assertEqual(docs_node["children"][0]["file_count"], 2)

        # Direct only vs recursive
        direct = await self.mod.media_service.list_media(storage_backend="local", path_prefix="docs", direct_only=True)
        self.assertEqual(direct["total"], 1)
        self.assertEqual(direct["items"][0]["filename"], "a1.txt")

        recursive = await self.mod.media_service.list_media(storage_backend="local", path_prefix="docs", direct_only=False, limit=2, offset=0)
        self.assertEqual(recursive["total"], 3)
        self.assertEqual(len(recursive["items"]), 2)
        self.assertEqual(recursive["total_pages"], 2)
        self.assertTrue(recursive["has_next"])

    async def test_visibility_filter_and_toggle_propagates_to_provider(self):
        await self.app.storage.save(b"pub", path_dir="vis", custom_filename="public.txt", visibility="public")
        await self.app.storage.save(b"priv", path_dir="vis", custom_filename="private.txt", visibility="private")

        pub_only = await self.mod.media_service.list_media(is_public=True)
        priv_only = await self.mod.media_service.list_media(is_public=False)
        self.assertEqual(pub_only["total"], 1)
        self.assertEqual(pub_only["items"][0]["filename"], "public.txt")
        self.assertEqual(priv_only["total"], 1)
        self.assertEqual(priv_only["items"][0]["filename"], "private.txt")

        # Basculer private.txt -> public et vérifier la propagation au LocalStorage
        priv_id = priv_only["items"][0]["id"]
        updated = await self.mod.media_service.set_visibility(priv_id, True)
        self.assertTrue(updated["is_public"])
        meta = self.app.storage.get_metadata("private.txt", path_dir="vis", backend="local")
        self.assertEqual(meta.get("visibility"), "public")

    async def test_governance_trash_bulk_share_dedup_audit_and_magic_bytes(self):
        # 1) Magic bytes security: un ELF déguisé en .jpg doit être rejeté
        with self.assertRaises(ValueError):
            await self.app.storage.save(b"\x7fELF\x02\x01\x01\x00", path_dir="sec", custom_filename="fake.jpg")

        # 2) Enregistrement + Déduplication SHA-256
        import hashlib
        content = b"invoice-pdf-content"
        digest = hashlib.sha256(content).hexdigest()
        await self.app.storage.save(
            content, path_dir="gov", custom_filename="inv1.txt", visibility="private", source_module="melodi_invoicing"
        )
        listed = await self.mod.media_service.list_media(storage_backend="local")
        self.assertEqual(listed["total"], 1)
        m1 = listed["items"][0]
        await self.mod.media_service.repo.update_media(m1["id"], {"sha256": digest})
        dups = await self.mod.media_service.governance.find_duplicates(digest, storage_backend="local")
        self.assertEqual(len(dups), 1)

        # 3) Lien de partage temporaire
        share = await self.mod.media_service.governance.create_share_link(m1["id"], expires_in=3600)
        self.assertIn("sig=", share["url"])

        # 4) Soft-delete (Corbeille) + Restauration
        from unittest.mock import AsyncMock
        self.app.hook_manager.filter.execute = AsyncMock(side_effect=lambda _mod, _hook, payload: payload)
        await self.mod.media_service.delete_media(m1["id"], permanent=False)
        active = await self.mod.media_service.list_media(storage_backend="local")
        trashed = await self.mod.media_service.list_media(storage_backend="local", only_deleted=True)
        self.assertEqual(active["total"], 0)
        self.assertEqual(trashed["total"], 1)

        await self.mod.media_service.governance.restore_media(m1["id"])
        restored = await self.mod.media_service.list_media(storage_backend="local")
        self.assertEqual(restored["total"], 1)

        # 5) Action en lot + Répartition + Audit d'intégrité
        bulk_res = await self.mod.media_service.governance.execute_bulk_action(
            action="set_visibility", media_ids=[m1["id"]], visibility="public"
        )
        self.assertEqual(bulk_res["succeeded"], 1)
        breakdown = await self.mod.media_service.governance.get_storage_breakdown()
        self.assertEqual(breakdown["total_files"], 1)
        audit = await self.mod.media_service.governance.audit_provider_integrity(storage_backend="local")
        self.assertTrue(audit["healthy"])


if __name__ == "__main__":
    unittest.main()

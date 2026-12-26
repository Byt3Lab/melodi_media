from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Sequence

from sqlalchemy import delete as sqla_delete, func, or_, select

from modules.melodi_media.config import MediaConfig
from modules.melodi_media.models.media_model import MediaModel


class MediaRepository:
    def __init__(self, module: Any) -> None:
        self.module = module

    def _clamp_pagination(self, limit: int | None, offset: int | None) -> tuple[int, int]:
        lim = MediaConfig.DEFAULT_LIMIT if limit is None else max(1, min(int(limit), MediaConfig.MAX_LIMIT))
        off = 0 if offset is None else max(0, int(offset))
        return lim, off

    async def get_stats(self, storage_backend: str | None = None) -> dict[str, int]:
        backend = (storage_backend or "").strip().lower()
        base_conds = [MediaModel.deleted_at.is_(None)]
        if backend and backend != "all":
            base_conds.append(MediaModel.storage_backend == backend)

        async with self.module.app.db.get_session() as session:
            q_total = select(func.count(MediaModel.id)).where(*base_conds)
            q_images = select(func.count(MediaModel.id)).where(*base_conds, MediaModel.media_type == "image")
            q_docs = select(func.count(MediaModel.id)).where(*base_conds, MediaModel.media_type == "document")
            q_size = select(func.coalesce(func.sum(MediaModel.size_bytes), 0)).where(*base_conds)
            trash_conds = [MediaModel.deleted_at.is_not(None)]
            if backend and backend != "all":
                trash_conds.append(MediaModel.storage_backend == backend)
            q_trash = select(func.count(MediaModel.id)).where(*trash_conds)

            total = int((await session.execute(q_total)).scalar() or 0)
            images = int((await session.execute(q_images)).scalar() or 0)
            documents = int((await session.execute(q_docs)).scalar() or 0)
            total_size = int((await session.execute(q_size)).scalar() or 0)
            trash_count = int((await session.execute(q_trash)).scalar() or 0)
            return {
                "total": total,
                "images": images,
                "documents": documents,
                "total_size_bytes": total_size,
                "trash_count": trash_count,
            }

    async def list_media(
        self,
        *,
        search: str | None = None,
        media_type: str | None = None,
        folder: str | None = None,
        source_module: str | None = None,
        storage_backend: str | None = None,
        path_prefix: str | None = None,
        direct_only: bool = False,
        is_public: bool | None = None,
        active_only: bool = False,
        include_deleted: bool = False,
        only_deleted: bool = False,
        ids: Sequence[str] | None = None,
        limit: int | None = None,
        offset: int | None = None,
    ) -> tuple[list[MediaModel], int]:
        lim, off = self._clamp_pagination(limit, offset)
        async with self.module.app.db.get_session() as session:
            stmt = select(MediaModel)
            if only_deleted:
                stmt = stmt.where(MediaModel.deleted_at.is_not(None))
            elif not include_deleted:
                stmt = stmt.where(MediaModel.deleted_at.is_(None))
            if active_only:
                stmt = stmt.where(MediaModel.is_active.is_(True))
            if is_public is not None:
                stmt = stmt.where(MediaModel.is_public.is_(bool(is_public)))
            if media_type and media_type in ("image", "video", "audio", "document", "other"):
                stmt = stmt.where(MediaModel.media_type == media_type)
            if folder:
                stmt = stmt.where(MediaModel.folder == folder.strip())
            if source_module:
                stmt = stmt.where(MediaModel.source_module == source_module.strip())
            if storage_backend and storage_backend.strip().lower() not in ("all", "*"):
                stmt = stmt.where(MediaModel.storage_backend == storage_backend.strip().lower())
            if path_prefix is not None and path_prefix.strip() != "":
                clean_p = path_prefix.strip().strip("/")
                if clean_p == "__root__":
                    if direct_only:
                        stmt = stmt.where(~MediaModel.relative_path.contains("/"))
                elif clean_p:
                    stmt = stmt.where(MediaModel.relative_path.like(f"{clean_p}/%"))
                    if direct_only:
                        stmt = stmt.where(~MediaModel.relative_path.like(f"{clean_p}/%/%"))
            elif direct_only:
                stmt = stmt.where(~MediaModel.relative_path.contains("/"))
            if ids:
                norm_ids = [str(i).strip() for i in ids if i]
                if norm_ids:
                    stmt = stmt.where(MediaModel.id.in_(norm_ids))
            if search:
                q = search.strip().lower()
                stmt = stmt.where(
                    or_(
                        func.lower(MediaModel.original_filename).contains(q),
                        func.lower(func.coalesce(MediaModel.title, "")).contains(q),
                        func.lower(func.coalesce(MediaModel.folder, "")).contains(q),
                        func.lower(func.coalesce(MediaModel.source_reference, "")).contains(q),
                    )
                )

            total = int((await session.execute(select(func.count()).select_from(stmt.subquery()))).scalar() or 0)
            rows = (
                await session.execute(
                    stmt.order_by(MediaModel.created_at.desc()).limit(lim).offset(off)
                )
            ).scalars().all()
            return list(rows), total

    async def get_media(self, media_id: str, session: Any = None) -> MediaModel | None:
        if session is not None:
            return (await session.execute(select(MediaModel).where(MediaModel.id == media_id))).scalar_one_or_none()
        async with self.module.app.db.get_session() as own:
            return (await own.execute(select(MediaModel).where(MediaModel.id == media_id))).scalar_one_or_none()

    async def get_by_backend_and_paths(self, storage_backend: str, relative_paths: Sequence[str]) -> dict[str, MediaModel]:
        paths = [str(p).strip().strip("/") for p in relative_paths if p]
        if not paths:
            return {}
        backend_norm = (storage_backend or "local").strip().lower()
        async with self.module.app.db.get_session() as own:
            stmt = select(MediaModel).where(
                MediaModel.storage_backend == backend_norm,
                MediaModel.relative_path.in_(paths),
            )
            rows = (await own.execute(stmt)).scalars().all()
            return {r.relative_path: r for r in rows}

    async def get_folder_tree_rows(
        self,
        *,
        storage_backend: str | None = None,
        media_type: str | None = None,
        source_module: str | None = None,
        search: str | None = None,
        is_public: bool | None = None,
        active_only: bool = True,
    ) -> list[tuple[str, int]]:
        """Retourne uniquement (relative_path, size_bytes) pour bâtir l'arborescence des dossiers."""
        async with self.module.app.db.get_session() as session:
            stmt = select(MediaModel.relative_path, MediaModel.size_bytes).where(MediaModel.deleted_at.is_(None))
            if active_only:
                stmt = stmt.where(MediaModel.is_active.is_(True))
            if is_public is not None:
                stmt = stmt.where(MediaModel.is_public.is_(bool(is_public)))
            if storage_backend and storage_backend.strip().lower() not in ("all", "*"):
                stmt = stmt.where(MediaModel.storage_backend == storage_backend.strip().lower())
            if media_type and media_type in ("image", "video", "audio", "document", "other"):
                stmt = stmt.where(MediaModel.media_type == media_type)
            if source_module:
                stmt = stmt.where(MediaModel.source_module == source_module.strip())
            if search:
                q = search.strip().lower()
                stmt = stmt.where(
                    or_(
                        func.lower(MediaModel.original_filename).contains(q),
                        func.lower(func.coalesce(MediaModel.title, "")).contains(q),
                        func.lower(func.coalesce(MediaModel.folder, "")).contains(q),
                    )
                )
            rows = (await session.execute(stmt)).all()
            return [(str(r[0] or ""), int(r[1] or 0)) for r in rows]

    async def create_media(self, data: dict[str, Any], session: Any = None) -> MediaModel:
        if session is not None:
            obj = MediaModel(**data)
            session.add(obj)
            await session.flush()
            await session.refresh(obj)
            return obj
        async with self.module.app.db.get_session() as own:
            obj = MediaModel(**data)
            own.add(obj)
            await own.commit()
            await own.refresh(obj)
            return obj

    async def update_media(self, media_id: str, data: dict[str, Any], session: Any = None) -> MediaModel | None:
        if session is not None:
            obj = await self.get_media(media_id, session=session)
            if not obj:
                return None
            for k, v in data.items():
                setattr(obj, k, v)
            await session.flush()
            await session.refresh(obj)
            return obj
        async with self.module.app.db.get_session() as own:
            obj = await self.get_media(media_id, session=own)
            if not obj:
                return None
            for k, v in data.items():
                setattr(obj, k, v)
            await own.commit()
            await own.refresh(obj)
            return obj

    async def delete_media(self, media_id: str, session: Any) -> None:
        await session.execute(sqla_delete(MediaModel).where(MediaModel.id == media_id))

"""
modules/melodi_media/models/media_model.py
==========================================
Modèle autonome de la médiathèque unifiée MELODI.
- Zéro FK SQL physique inter-modules (`uploaded_by` est un identifiant logique vers `base`).
- Traçabilité d'origine complète (`source_module`, `source_entity_type`, `source_entity_id`, `source_reference`, `source_url`, `metadata_json`).
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import BigInteger, Index
from core.orm.model import (
    BaseModel,
    Boolean,
    DateTime,
    Integer,
    Mapped,
    String,
    Text,
    mapped_column,
)
from modules.melodi_media.config import MediaConfig, MediaTables


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _loads_json(raw: str | None, fallback: Any) -> Any:
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except Exception:
        return fallback


class MediaModel(BaseModel):
    """Fichier média géré par `melodi_media`."""

    __tablename__ = MediaTables.MEDIA
    __table_args__ = (
        Index(f"ix_{MediaTables.MEDIA}_type_active", "media_type", "is_active"),
        Index(f"ix_{MediaTables.MEDIA}_folder", "folder"),
        Index(f"ix_{MediaTables.MEDIA}_sha256", "sha256"),
        Index(f"ix_{MediaTables.MEDIA}_source_module", "source_module"),
        Index(f"ix_{MediaTables.MEDIA}_source_entity", "source_module", "source_entity_type", "source_entity_id"),
        Index(f"ix_{MediaTables.MEDIA}_backend_path", "storage_backend", "relative_path"),
        Index(f"ix_{MediaTables.MEDIA}_backend_active_created", "storage_backend", "is_active", "created_at"),
        Index(f"ix_{MediaTables.MEDIA}_deleted_at", "deleted_at"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), default="application/octet-stream", nullable=False)
    media_type: Mapped[str] = mapped_column(String(24), default="other", nullable=False)  # image|video|audio|document|other
    size_bytes: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)

    storage_backend: Mapped[str] = mapped_column(String(32), default="local", nullable=False)
    relative_path: Mapped[str] = mapped_column(String(500), nullable=False)
    public_url: Mapped[str] = mapped_column(String(500), nullable=False)
    sha256: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)

    folder: Mapped[str] = mapped_column(String(120), default="general", nullable=False)
    title: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    alt_text: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    tags_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Identifiant logique vers base.users (zéro FK SQL physique)
    uploaded_by: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    is_public: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Traçabilité d'origine inter-modules
    source_module: Mapped[str] = mapped_column(
        String(80), default=MediaConfig.DEFAULT_SOURCE_MODULE, nullable=False
    )
    source_entity_type: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    source_entity_id: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    source_reference: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    source_url: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    metadata_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=_utcnow, onupdate=_utcnow, nullable=False
    )
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True, default=None)

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "filename": self.filename,
            "original_filename": self.original_filename,
            "mime_type": self.mime_type,
            "media_type": self.media_type,
            "size_bytes": int(self.size_bytes or 0),
            "storage_backend": self.storage_backend,
            "relative_path": self.relative_path,
            "public_url": self.public_url,
            "url": self.public_url,
            "sha256": self.sha256,
            "folder": self.folder,
            "title": self.title or self.original_filename,
            "alt_text": self.alt_text,
            "tags": _loads_json(self.tags_json, []),
            "uploaded_by": self.uploaded_by,
            "is_public": bool(self.is_public),
            "is_active": bool(self.is_active),
            "source_module": self.source_module,
            "source_entity_type": self.source_entity_type,
            "source_entity_id": self.source_entity_id,
            "source_reference": self.source_reference,
            "source_url": self.source_url,
            "metadata": _loads_json(self.metadata_json, {}),
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
            "deleted_at": self.deleted_at.isoformat() if self.deleted_at else None,
            "is_deleted": self.deleted_at is not None,
        }

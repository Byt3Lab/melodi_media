from __future__ import annotations

from typing import Any, List, Optional, TypedDict


class ListMediaPayload(TypedDict, total=False):
    search: str
    media_type: str
    folder: str
    source_module: str
    active_only: bool
    ids: List[str]
    limit: int
    offset: int


class UploadMediaPayload(TypedDict, total=False):
    filename: str
    content: bytes
    mime_type: str
    folder: str
    title: str
    alt_text: str
    uploaded_by: str
    is_public: bool
    source_module: str
    source_entity_type: str
    source_entity_id: str
    source_reference: str
    source_url: str
    metadata: dict[str, Any]


class BeforeDeleteFilterPayload(TypedDict, total=False):
    entity: Any
    entity_id: Any
    session: Any
    allowed: bool
    reason: Optional[str]

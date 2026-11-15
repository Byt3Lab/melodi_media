from __future__ import annotations

from core.db.base_module_tables import BaseModuleTables

MODULE_NAME = "melodi_media"
PREFIX_TABLE = "ml_base_"


class MediaTables(BaseModuleTables):
    MEDIA = f"{PREFIX_TABLE}media"

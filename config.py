from __future__ import annotations

import os
from core import PATH_DIR_RACINE, get_prefix_table
from core.db.base_module_tables import BaseModuleTables

MODULE_NAME = "melodi_media"
PREFIX_TABLE = get_prefix_table(MODULE_NAME)


class MediaTables(BaseModuleTables):
    """Tables SQL dynamiquement préfixées pour melodi_media."""

    MEDIA = f"{PREFIX_TABLE}files"


class MediaConfig:
    DEFAULT_LIMIT = 50
    MAX_LIMIT = 500
    DEFAULT_SOURCE_MODULE = "melodi_media"
    STORAGE_ROOT = os.path.join(str(PATH_DIR_RACINE), "storage", "media")
    MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024  # 25 Mo
    PUBLIC_URL_PREFIX = "/media"

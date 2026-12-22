"""Configuration. Everything that differs between local and Azure lives here.

Values come from environment variables, optionally loaded from apps/backend/.env.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent  # apps/backend/
load_dotenv(ROOT / ".env")


def _s(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def _path(name: str, default: str) -> Path:
    raw = Path(_s(name, default))
    return raw if raw.is_absolute() else (ROOT / raw).resolve()


@dataclass(frozen=True)
class Settings:
    app_name: str = "hrms-preboarding-backend"
    version: str = "0.1.0"

    # PostgreSQL
    pg_dsn: str = field(default_factory=lambda: _s("PG_DSN"))

    # Document storage: local | azure
    storage: str = field(default_factory=lambda: _s("STORAGE", "local").lower())
    local_store: Path = field(default_factory=lambda: _path("LOCAL_STORE", "data/store"))
    blob_conn: str = field(default_factory=lambda: _s("BLOB_CONN"))
    blob_container: str = field(default_factory=lambda: _s("BLOB_CONTAINER", "preboarding"))

    portal_url: str = field(default_factory=lambda: _s("PORTAL_URL", "http://localhost:3000"))

    def require_db(self) -> None:
        if not self.pg_dsn:
            raise RuntimeError("PG_DSN is not set - copy .env.example to .env")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()

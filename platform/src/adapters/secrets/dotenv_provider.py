"""Secrets from the environment. Replaced by Key Vault at cutover."""

from __future__ import annotations

import os

from src.config import Settings


class DotenvSecrets:
    def __init__(self, settings: Settings):
        self._s = settings

    def get(self, name: str, default: str | None = None) -> str | None:
        value = os.getenv(name)
        return value if value not in (None, "") else default

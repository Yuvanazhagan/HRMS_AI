"""Document storage port + shared helpers."""

from __future__ import annotations

import re
from typing import Protocol, runtime_checkable

_SAFE_CHARS = re.compile(r"[^A-Za-z0-9._-]+")


def safe_filename(name: str) -> str:
    """Reduce an uploaded filename to a safe basename (no path components)."""
    base = str(name or "file").replace("\\", "/").rsplit("/", 1)[-1]
    cleaned = _SAFE_CHARS.sub("_", base).strip("._")
    return cleaned or "file"


@runtime_checkable
class FileStore(Protocol):
    def put(self, name: str, data: bytes) -> str:
        """Store bytes under a generated key and return that key."""

    def get(self, key: str) -> bytes: ...

    def exists(self, key: str) -> bool: ...

    def check(self) -> bool:
        """Cheap health check: is the backing store reachable and writable?"""

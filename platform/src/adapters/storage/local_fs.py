"""Local filesystem document store. Mirrors the blob container layout."""

from __future__ import annotations

from pathlib import Path

from src.config import Settings


class LocalDocumentStore:
    def __init__(self, settings: Settings):
        self.root = Path(settings.local_store)
        self.root.mkdir(parents=True, exist_ok=True)

    def _path(self, name: str) -> Path:
        safe = name.replace("\\", "/").lstrip("/")
        p = (self.root / safe).resolve()
        if self.root.resolve() not in p.parents and p != self.root.resolve():
            raise ValueError(f"path escapes store: {name}")
        p.parent.mkdir(parents=True, exist_ok=True)
        return p

    def put(self, name: str, data: bytes) -> str:
        p = self._path(name)
        p.write_bytes(data)
        return f"local://{name}"

    def get(self, name: str) -> bytes:
        return self._path(name).read_bytes()

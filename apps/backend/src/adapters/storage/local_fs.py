"""Local filesystem document store (LOCAL_STORE, default apps/backend/data/store)."""

from __future__ import annotations

import uuid
from pathlib import Path

from src.adapters.storage.base import safe_filename


class LocalFileStore:
    def __init__(self, root: Path):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)

    def _resolve(self, key: str) -> Path:
        if not key or key.startswith(("/", "\\")):
            raise ValueError("invalid storage key")
        path = (self.root / key).resolve()
        if path != self.root.resolve() and self.root.resolve() not in path.parents:
            raise ValueError("invalid storage key")
        return path

    def put(self, name: str, data: bytes) -> str:
        key = f"{uuid.uuid4().hex[:12]}_{safe_filename(name)}"
        path = self._resolve(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return key

    def get(self, key: str) -> bytes:
        path = self._resolve(key)
        if not path.is_file():
            raise FileNotFoundError(key)
        return path.read_bytes()

    def exists(self, key: str) -> bool:
        return self._resolve(key).is_file()

    def check(self) -> bool:
        try:
            self.root.mkdir(parents=True, exist_ok=True)
            probe = self.root / f".write_test_{uuid.uuid4().hex[:8]}"
            probe.write_bytes(b"ok")
            probe.unlink()
            return True
        except OSError:
            return False

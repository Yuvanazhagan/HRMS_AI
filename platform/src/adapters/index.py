"""Content-hash index backing duplicate detection (sheet: "Duplicate detection").

file     -> data/doc_index.json   zero setup, fine for one worker
postgres -> documents table       used once the container is up
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile

from src.config import Settings


class FileDocumentIndex:
    def __init__(self, path: Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._data: dict[str, dict] = {}
        if self.path.exists():
            try:
                self._data = json.loads(self.path.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                self._data = {}

    def _flush(self) -> None:
        with NamedTemporaryFile("w", delete=False, dir=self.path.parent, encoding="utf-8") as fh:
            json.dump(self._data, fh, indent=2)
            tmp = fh.name
        os.replace(tmp, self.path)

    def seen(self, doc_hash: str) -> str | None:
        entry = self._data.get(doc_hash)
        return entry["doc_id"] if entry else None

    def remember(self, doc_hash: str, doc_id: str, filename: str) -> None:
        if doc_hash in self._data:
            return
        self._data[doc_hash] = {
            "doc_id": doc_id,
            "filename": filename,
            "first_seen": datetime.now(timezone.utc).isoformat(),
        }
        self._flush()


class PostgresDocumentIndex:
    def __init__(self, dsn: str):
        self.dsn = dsn
        self._ensure()

    def _connect(self):
        import psycopg

        return psycopg.connect(self.dsn, connect_timeout=5)

    def _ensure(self) -> None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                """
                create table if not exists documents (
                    doc_hash   text primary key,
                    doc_id     text        not null,
                    filename   text        not null,
                    first_seen timestamptz not null default now()
                )
                """
            )
            conn.commit()

    def seen(self, doc_hash: str) -> str | None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("select doc_id from documents where doc_hash = %s", (doc_hash,))
            row = cur.fetchone()
            return row[0] if row else None

    def remember(self, doc_hash: str, doc_id: str, filename: str) -> None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                "insert into documents (doc_hash, doc_id, filename) values (%s, %s, %s) "
                "on conflict (doc_hash) do nothing",
                (doc_hash, doc_id, filename),
            )
            conn.commit()


def build_index(settings: Settings, root: Path):
    if settings.index_provider == "postgres" and settings.pg_dsn:
        try:
            return PostgresDocumentIndex(settings.pg_dsn)
        except Exception as exc:  # noqa: BLE001
            print(f"[index] postgres unavailable ({exc.__class__.__name__}), falling back to file")
    return FileDocumentIndex(root / "data" / "doc_index.json")

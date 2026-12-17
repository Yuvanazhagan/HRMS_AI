"""Append-only event log. This is the replayability requirement from the design doc.

file     -> data/events.jsonl        zero setup, good for demos
postgres -> events table (jsonb)     used once the container is up
"""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path

from src.config import Settings


def _envelope(event_type: str, payload: dict) -> dict:
    return {
        "id": str(uuid.uuid4()),
        "ts": datetime.now(timezone.utc).isoformat(),
        "type": event_type,
        "payload": payload,
    }


class FileEventLog:
    def __init__(self, path: Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)

    def append(self, event_type: str, payload: dict) -> None:
        with self.path.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(_envelope(event_type, payload), default=str) + "\n")


class PostgresEventLog:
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
                create table if not exists events (
                    id          bigserial primary key,
                    ts          timestamptz not null default now(),
                    event_type  text        not null,
                    payload     jsonb       not null
                )
                """
            )
            conn.commit()

    def append(self, event_type: str, payload: dict) -> None:
        env = _envelope(event_type, payload)
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                "insert into events (ts, event_type, payload) values (%s, %s, %s)",
                (env["ts"], event_type, json.dumps(payload, default=str)),
            )
            conn.commit()


def build_event_log(settings: Settings, root: Path):
    if settings.eventlog == "postgres" and settings.pg_dsn:
        try:
            return PostgresEventLog(settings.pg_dsn)
        except Exception as exc:  # noqa: BLE001
            print(f"[events] postgres unavailable ({exc.__class__.__name__}), falling back to file")
    return FileEventLog(root / "data" / "events.jsonl")

"""PostgreSQL connection helper. Keeps SDK imports out of domain and services."""

from __future__ import annotations

from contextlib import contextmanager
from typing import Iterator

from src.config import get_settings


@contextmanager
def connect(dsn: str | None = None) -> Iterator:
    """Yield a psycopg connection with dict rows; commits on clean exit."""
    import psycopg
    from psycopg.rows import dict_row

    dsn = dsn or get_settings().pg_dsn
    if not dsn:
        raise RuntimeError("PG_DSN is not set - copy .env.example to .env")
    with psycopg.connect(dsn, connect_timeout=5, row_factory=dict_row) as conn:
        yield conn


def ping(dsn: str | None = None) -> bool:
    try:
        with connect(dsn) as conn, conn.cursor() as cur:
            cur.execute("select 1 as ok")
            return bool(cur.fetchone())
    except Exception:  # noqa: BLE001 - health check reports, never raises
        return False

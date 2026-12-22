"""Apply apps/backend/db/migrations/*.sql and apps/backend/db/seed/*.sql to PostgreSQL.

Usage (from apps/backend/):
    python scripts/db_init.py            # apply pending migrations + seed
    python scripts/db_init.py --status   # show applied versions
    python scripts/db_init.py --force    # re-run every SQL file (files are idempotent)

Reads PG_DSN from the environment or from apps/backend/.env.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]  # apps/backend/
DB_DIR = ROOT / "db"
load_dotenv(ROOT / ".env")


def _dsn() -> str:
    dsn = os.getenv("PG_DSN", "").strip()
    if not dsn:
        raise SystemExit("PG_DSN is not set (apps/backend/.env or environment)")
    return dsn


def _sql_files() -> list[Path]:
    files: list[Path] = []
    for sub in ("migrations", "seed"):
        folder = DB_DIR / sub
        if folder.exists():
            files.extend(sorted(folder.glob("*.sql")))
    return files


def _applied(cur) -> set[str]:
    cur.execute("select to_regclass('public.schema_migrations') is not null as has_table")
    if not cur.fetchone()["has_table"]:
        return set()
    cur.execute("select version from schema_migrations")
    return {row["version"] for row in cur.fetchall()}


def main() -> int:
    parser = argparse.ArgumentParser(description="Apply TechStar preboarding SQL migrations and seed")
    parser.add_argument("--status", action="store_true", help="print applied versions and exit")
    parser.add_argument("--force", action="store_true", help="re-run all SQL files")
    args = parser.parse_args()

    import psycopg
    from psycopg.rows import dict_row

    dsn = _dsn()
    with psycopg.connect(dsn, autocommit=True, connect_timeout=8, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            applied = _applied(cur)
            if args.status:
                print("applied:", sorted(applied) or "(none)")
                return 0
            for path in _sql_files():
                version = path.stem
                if version in applied and not args.force:
                    print(f"skip    {path.relative_to(ROOT)} (already applied)")
                    continue
                try:
                    cur.execute(path.read_text(encoding="utf-8"))
                except Exception as exc:  # noqa: BLE001
                    print(f"FAILED  {path.relative_to(ROOT)}: {exc}")
                    return 1
                applied.add(version)
                print(f"applied {path.relative_to(ROOT)}")
            cur.execute(
                "select count(*) as n from information_schema.tables "
                "where table_schema = 'public' and table_type = 'BASE TABLE'"
            )
            print("public tables:", cur.fetchone()["n"])
    print("database ready:", dsn.split("@")[-1])
    return 0


if __name__ == "__main__":
    sys.exit(main())

---
type: object
title: DB init script (db_init.py)
description: Applies apps/backend/db/migrations then apps/backend/db/seed, tracking applied versions in schema_migrations.
cluster: data
universe: live
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/backend/scripts/db_init.py
---

# DB init script (db_init.py)

`apps/backend/scripts/db_init.py` applies every `apps/backend/db/migrations/*.sql` then `apps/backend/db/seed/*.sql` in sorted order and records each applied file's stem in `schema_migrations`.

## Why this shape

No migration framework dependency; SQL files are individually idempotent and version-tracked by filename stem (`001_init`, `001_seed`). `--status` lists applied versions; `--force` re-runs all files.

## Shape

- `ROOT = apps/backend/`, `DB_DIR = ROOT / "db"`, `load_dotenv(ROOT / ".env")` (`apps/backend/scripts/db_init.py:20-22`).
- `_dsn()` reads `PG_DSN` or exits (`:25-29`); `_sql_files()` collects migrations then seed (`:32-38`); `_applied(cur)` returns versions, tolerating a missing `schema_migrations` (`:41-46`).
- `main()` (`:49-100`): argparse `--status` / `--force`; psycopg autocommit, dict rows; skips applied files unless `--force`; executes each SQL file; prints public table count; returns 1 on failure.
- Called by `start-dev.ps1:144` (`py -3.11 scripts\db_init.py` from `apps/backend/`) and documented in `apps/backend/README.md:9-22`.

Citations: `apps/backend/scripts/db_init.py:20-100`, `apps/backend/README.md:9-22`, `start-dev.ps1:140-146`

## Connected to

- **owns:** applying schema + seed
- **owned-by:** none
- **joins:** [database-schema](database-schema.md), [seed-data](seed-data.md), [local-startup](../../processes/local-startup.md), [runtime-config](../backend/runtime-config.md) (same `PG_DSN` env, read independently)
- **looks-like-but-is-not:** `apps/backend/src/db.py` (runtime connection helper; db_init does not import it)

## If you change this

- **Hits:** database state after `start-dev.ps1` runs; `schema_migrations`; anyone calling `python scripts/db_init.py`; new `*.sql` files dropped into `db/migrations` or `db/seed` are picked up automatically.
- **Does not hit:** runtime routes; [storage](../backend/storage.md); frontend.

## Surfaces

| Surface | Role |
|---|---|
| `start-dev.ps1:144` | invokes before starting backend |
| Developer terminal (`python scripts\db_init.py [--status|--force]`) | invokes |
| Postgres `:5433` | writes DDL + seed rows |

## See

- Source: [apps/backend/scripts/db_init.py](../../../apps/backend/scripts/db_init.py)
- Process: [database-init](../../processes/database-init.md)

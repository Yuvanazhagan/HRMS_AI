---
type: process
title: database-init
description: db_init.py applies pending SQL migrations then seed files and records their versions in schema_migrations.
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
consumes: [../objects/data/database-schema.md, ../objects/data/seed-data.md]
produces: [../objects/data/database-schema.md, ../objects/data/seed-data.md]
---

# database-init

`apps/backend/scripts/db_init.py` makes the configured PostgreSQL database match `apps/backend/db/migrations` + `apps/backend/db/seed`.

## Input → Movement → Output

- **Input:** `PG_DSN` (env or `apps/backend/.env`) + sorted `db/migrations/*.sql` + `db/seed/*.sql`.
- **Movement:** read applied versions → for each SQL file not yet applied (or all with `--force`), execute it in one transaction → add version to `schema_migrations`.
- **Output:** 20 tables, seeded rows, applied versions; exit code 1 on SQL failure.

## Why this shape

No migration library; each SQL file is idempotent and tracked by its filename stem (`001_init`, `001_seed`). Running it on every `start-dev.ps1` boot is safe because applied files are skipped.

## Steps

1. Resolve `ROOT = apps/backend/`, `DB_DIR = apps/backend/db`, load `apps/backend/.env` (`apps/backend/scripts/db_init.py:20-22`), read `PG_DSN` or exit (`:25-29`).
2. Collect SQL files: migrations first, then seed, sorted (`db_init.py:32-38`).
3. Read applied versions; tolerate missing `schema_migrations` on first run (`db_init.py:41-46`).
4. Parse `--status` / `--force`; connect with psycopg autocommit + dict rows (`db_init.py:49-60`).
5. Execute each pending file (`cur.execute(sql)`); skip if applied; print public table count; return 1 on error (`db_init.py:61-100`).
6. Invoked by `start-dev.ps1:144` (`py -3.11 scripts\db_init.py`) or manually from `apps/backend/`.

## If you change this

- **Hits:** [database-schema](../objects/data/database-schema.md) and [seed-data](../objects/data/seed-data.md) state; `schema_migrations`; anything assuming tables exist (repository `_ensure`, integration tests).
- **Does not hit:** runtime code paths, [storage](../objects/backend/storage.md), frontend, `http-api` responses directly.

## Surfaces

| Surface | Role |
|---|---|
| Developer terminal / `start-dev.ps1:144` | runs |
| Postgres `:5433` (`preboarding` database) | writes DDL + rows |

## See

- Objects: [database-schema](../objects/data/database-schema.md), [seed-data](../objects/data/seed-data.md), [db-init-script](../objects/data/db-init-script.md)
- Source: [apps/backend/scripts/db_init.py](../../apps/backend/scripts/db_init.py)

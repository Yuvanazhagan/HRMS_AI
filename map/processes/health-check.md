---
type: process
title: health-check
description: GET /api/health checks Postgres ping and storage.check(), returning 200 or 503 with provider status.
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
consumes: [../objects/backend/http-api.md, ../objects/backend/runtime-config.md, ../objects/backend/storage.md]
produces: [../objects/backend/http-api.md]
---

# health-check

`GET /api/health` answers whether the Functions host can reach PostgreSQL and its configured file storage.

## Input → Movement → Output

- **Input:** `GET /api/health` (no body).
- **Movement:** load settings → `ping(pg_dsn)` → `get_storage().check()` (exception captured as `error`) → `ok = db_ok and storage_ok`.
- **Output:** 200 `{ok: true, service, version, time, db:{provider:"postgres", ok}, storage:{provider, ok}}`; 503 with same body when either check fails.

## Why this shape

Single readiness endpoint used by `start-dev.ps1` and smoke checks; it touches the DB with `select 1` and storage with a write/delete probe (local) or container check (azure) without depending on the candidates table.

## Steps

1. `health` loads `Settings` (`apps/backend/src/functions/app.py:36-37`).
2. `db_ok = ping(s.pg_dsn)` — psycopg `select 1`, errors swallowed → `False` (`app.py:38`, `apps/backend/src/db.py:24-30`).
3. `storage_ok = get_storage().check()`; any exception kept as `storage_error` (`app.py:40-45`; `LocalFileStore.check` in `apps/backend/src/adapters/storage/local_fs.py:40-47`).
4. Build payload with `db`/`storage` blocks; status 200 when both ok else 503 (`app.py:47-60`).

## If you change this

- **Hits:** `start-dev.ps1:176` startup gate (expects 200), smoke checks, browser/ops health probes; fields `ok`, `db`, `storage`.
- **Does not hit:** candidates API, schema, seed, UI pages, auth.

## Surfaces

| Surface | Role |
|---|---|
| `start-dev.ps1` (`Wait-Http http://localhost:7071/api/health`) | polls |
| Operator / browser | reads |
| Postgres `:5433` + storage root | probed |

## See

- Objects: [http-api](../objects/backend/http-api.md), [runtime-config](../objects/backend/runtime-config.md), [storage](../objects/backend/storage.md)
- Source: [apps/backend/src/functions/app.py](../../apps/backend/src/functions/app.py)

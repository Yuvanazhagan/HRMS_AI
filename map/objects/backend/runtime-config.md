---
type: object
title: Runtime config, DB helper, provider registry
description: Settings from env (config.py), psycopg connect/ping (db.py), cached repo/storage factories (registry.py).
cluster: backend
universe: live
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/backend/src/config.py
---

# Runtime config, DB helper, provider registry

The shared wiring behind every route: `Settings` reads env / `apps/backend/.env` (`config.py`), `connect`/`ping` wrap psycopg (`db.py`), and `get_candidate_repo`/`get_storage` choose implementations (`registry.py`).

## Why this shape

One place per environment-dependent decision, so local vs Azure is an env change (`STORAGE`, `PG_DSN`, `BLOB_CONN`). `ROOT` anchors `.env` and relative `LOCAL_STORE` to `apps/backend/`, independent of current working directory.

## Shape

- `ROOT = apps/backend/`; `load_dotenv(ROOT / ".env")` (`apps/backend/src/config.py:15-16`).
- Frozen `Settings` (`:28-46`): `app_name`, `version`, `pg_dsn` (`PG_DSN`), `storage` (`STORAGE`, default `local`), `local_store` (`LOCAL_STORE`, default `data/store` resolved under `ROOT`), `blob_conn` (`BLOB_CONN`), `blob_container` (`BLOB_CONTAINER`, default `preboarding`), `portal_url` (`PORTAL_URL`, default `http://localhost:3000`); `require_db()` (`:44-46`); `get_settings()` is `lru_cache(1)` (`:49-51`).
- `connect(dsn=None)` → psycopg connection, dict rows, 5 s timeout (`apps/backend/src/db.py:12-21`); `ping()` returns bool and swallows errors (`:24-30`).
- `get_candidate_repo()` cached; raises if repo construction fails (`apps/backend/src/adapters/registry.py:10-14`). `get_storage()` cached: `STORAGE=azure` → `AzureBlobStore`, else `LocalFileStore` (`:17-26`).

Citations: `apps/backend/src/config.py:15-51`, `apps/backend/src/db.py:12-30`, `apps/backend/src/adapters/registry.py:10-26`

## Connected to

- **owns:** settings, DB connect helper, provider selection
- **owned-by:** none
- **joins:** [http-api](http-api.md), [candidate-repository](candidate-repository.md), [storage](storage.md), `apps/backend/.env.example`
- **looks-like-but-is-not:** `apps/backend/scripts/db_init.py` — it loads `apps/backend/.env` itself with dotenv and reads `PG_DSN` directly, not through `Settings`

## If you change this

- **Hits:** every DB/storage path; `GET /api/health`; default ports in `start-dev.ps1` (PG 5433, storage local); tests that call `get_settings()` (`test_candidates_repo.py:15`).
- **Does not hit:** `db_init.py` env handling; `apps/frontend` (has its own config); `database-schema` SQL.

## Surfaces

| Surface | Role |
|---|---|
| [http-api](http-api.md), [candidate-repository](candidate-repository.md), [storage](storage.md) | read |
| [backend-tests](backend-tests.md) | reads `pg_dsn` via `get_settings()` |

## See

- Source: [apps/backend/src/config.py](../../../apps/backend/src/config.py)
- DB helper: [apps/backend/src/db.py](../../../apps/backend/src/db.py)
- Registry: [apps/backend/src/adapters/registry.py](../../../apps/backend/src/adapters/registry.py)
- Env template: [apps/backend/.env.example](../../../apps/backend/.env.example)

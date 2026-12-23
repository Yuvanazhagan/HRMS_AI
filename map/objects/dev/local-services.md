---
type: object
title: Local services (docker-compose + dev.ps1)
description: Postgres 16 on :5433, Azurite :10000-10002, Mailpit :8025/:1025, plus the backend-only apps/backend/scripts/dev.ps1.
cluster: dev
universe: live
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/backend/docker-compose.yml
---

# Local services (docker-compose + dev.ps1)

The local backing services in `apps/backend/docker-compose.yml` — Postgres 16 (host port 5433), Azurite (10000-10002), Mailpit (8025/1025) — plus the backend-only helper `apps/backend/scripts/dev.ps1`.

## Why this shape

The Windows `postgresql-x64-18` service already owns port 5432, so compose maps Postgres to host **5433** and `PG_DSN` points there. Azurite is required by the Functions host (`AzureWebJobsStorage=UseDevelopmentStorage=true`). Mailpit is the local email catcher for the welcome email (`SMTP_HOST=localhost`, `SMTP_PORT=1025`; UI `http://localhost:8025`).

## Shape

- `postgres` service (`apps/backend/docker-compose.yml:2-15`): `postgres:16`, user/password/db `preboarding`, `5433:5432` (`:9`), healthcheck `pg_isready`, volume `pgdata` (`:32`).
- `azurite` (`:17-23`): `mcr.microsoft.com/azure-storage/azurite`, ports 10000 (blob), 10001 (queue), 10002 (table).
- `mailpit` (`:25-29`): UI `http://localhost:8025`, SMTP 1025 — receives welcome emails from [email-notifier](../backend/email-notifier.md). Does not deliver to real inboxes; real SMTP is configured via `SMTP_*` env.
- `apps/backend/.env.example:4-14`: `PG_DSN=postgresql://preboarding:preboarding@localhost:5433/preboarding`, `STORAGE=local`, `LOCAL_STORE=./data/store`, `BLOB_CONN=`, `BLOB_CONTAINER=preboarding`, `PORTAL_URL=http://localhost:3000`.
- `apps/backend/scripts/dev.ps1`: backend-only helper — requires `azurite` and `func` (`:6-9`), sets `PY_PYTHON=3.11` (`:12`), starts Azurite CLI on 10000–10002 only if port 10000 is free (`:15-23`), runs `func start --port 7071` (`:28`), stops the Azurite it started on exit (`:32`).
- `apps/backend/local.settings.json` (gitignored, created locally): `AzureWebJobsStorage=UseDevelopmentStorage=true`, `FUNCTIONS_WORKER_RUNTIME=python`.

Citations: `apps/backend/docker-compose.yml:2-32`, `apps/backend/.env.example:4-14`, `apps/backend/scripts/dev.ps1:6-32`

## Connected to

- **owns:** local service definitions and env defaults
- **owned-by:** none
- **joins:** [start-dev-trigger](start-dev-trigger.md) (starts these), [runtime-config](../backend/runtime-config.md) (`PG_DSN`, `STORAGE`, `SMTP_*`), [db-init-script](../data/db-init-script.md) (connects to `:5433`), [email-notifier](../backend/email-notifier.md) (sends via Mailpit `:1025`)
- **looks-like-but-is-not:** production infrastructure — no Azure bicep/terraform exists in the new backend (the old `infra/main.bicep` was removed from the working tree, leftover in git history)

## If you change this

- **Hits:** [start-dev-trigger](start-dev-trigger.md) port waits (`start-dev.ps1:137-138`), `PG_DSN` default in `apps/backend/.env.example` and existing `apps/backend/.env`, `apps/backend/README.md` ports section, db_init connection.
- **Does not hit:** API code, frontend pages, storage adapter code (local store writes to `apps/backend/data/store`, not through compose).

## Surfaces

| Surface | Role |
|---|---|
| `docker compose up -d` from `apps/backend/` (called by `start-dev.ps1:133`) | starts containers |
| Docker Desktop | daemon (auto-started if needed) |
| Functions host | uses Azurite on 10000 |
| Developer terminal (`apps/backend/scripts/dev.ps1`) | backend-only alternative to `start-dev.ps1` |

## See

- Source: [apps/backend/docker-compose.yml](../../../apps/backend/docker-compose.yml)
- Env template: [apps/backend/.env.example](../../../apps/backend/.env.example)
- Backend dev helper: [apps/backend/scripts/dev.ps1](../../../apps/backend/scripts/dev.ps1)

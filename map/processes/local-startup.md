---
type: process
title: local-startup
description: Root trigger boots Docker services, applies DB schema+seed, starts Functions :7071 and Next :3000, then cleans up.
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
consumes: [../objects/dev/start-dev-trigger.md, ../objects/dev/local-services.md, ../objects/data/db-init-script.md]
produces: [../objects/backend/http-api.md, ../objects/data/database-schema.md]
---

# local-startup

`start-dev.ps1` takes the repo from cold to backend `:7071` + frontend `:3000` running against local Postgres and Azurite.

## Input → Movement → Output

- **Input:** `start-dev.ps1` + `apps/backend/docker-compose.yml` + `apps/backend/.env` (or `.env.example`).
- **Movement:** preflight → ensure local config files → Docker up → `db_init.py` → optional `npm ci` → start `func` + `next dev` → wait for health.
- **Output:** Docker services running, schema seeded, Functions host on `:7071`, Next dev server on `:3000`, browser opened.

## Why this shape

One trigger avoids two terminals and port guessing; waiting on `/api/health` and `/` makes startup failures visible immediately instead of a blank page; cleanup frees 7071/3000 but leaves Postgres/Azurite running for the next run unless `-StopContainers`.

## Steps

1. Preflight: folders exist; `docker`, `func.cmd`, `npm.cmd`, `node.exe`, `py` on PATH; ports 7071/3000 free (`start-dev.ps1:69-88`).
2. Create `apps/backend/.env` from `.env.example` and `apps/backend/local.settings.json` if missing (`start-dev.ps1:90-106`).
3. Ensure Docker daemon (start Docker Desktop, wait ≤120 s) then `docker compose up -d` in `apps/backend/`; wait TCP 5433 and 10000 (`start-dev.ps1:108-138`).
4. Run `py -3.11 scripts\db_init.py` in `apps/backend/` — schema + seed (see [database-init](database-init.md)) (`start-dev.ps1:140-146`).
5. If `apps/frontend/node_modules` is missing, run `npm.cmd ci --no-audit --no-fund` (`start-dev.ps1:148-156`).
6. Set `PY_PYTHON=3.11`; start `func.cmd start --port 7071` in `apps/backend/` and `cmd /c npm run dev` in `apps/frontend/` (`start-dev.ps1:158-174`).
7. Wait for `GET http://localhost:7071/api/health` (150 s) and `http://localhost:3000/` (180 s); print banner; open browser unless `-NoBrowser` (`start-dev.ps1:176-193`).
8. Idle until Ctrl+C or `-TimeoutSec`; on exit `taskkill /T /F` process trees, free ports 3000/7071, optionally `docker compose stop` if `-StopContainers` (`start-dev.ps1:195-229`).

## If you change this

- **Hits:** ports/env filenames/db_init path/npm scripts referenced above; [start-dev-trigger](../objects/dev/start-dev-trigger.md); [local-services](../objects/dev/local-services.md); docs in `apps/backend/README.md`.
- **Does not hit:** application code, API shapes, UI pages, tests.

## Surfaces

| Surface | Role |
|---|---|
| Developer terminal / `start-dev.cmd` double-click | runs |
| Docker Desktop, Postgres `:5433`, Azurite `:10000`, Functions `:7071`, Next `:3000` | started / waited on / stopped |

## See

- Objects: [start-dev-trigger](../objects/dev/start-dev-trigger.md), [local-services](../objects/dev/local-services.md), [db-init-script](../objects/data/db-init-script.md)
- Source: [start-dev.ps1](../../start-dev.ps1)

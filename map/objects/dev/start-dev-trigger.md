---
type: object
title: start-dev trigger (root script)
description: start-dev.ps1/.cmd — one command that boots Docker services, DB init, Functions :7071 and Next :3000.
cluster: dev
universe: live
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: start-dev.ps1
---

# start-dev trigger (root script)

`start-dev.ps1` (with `start-dev.cmd` wrapper) is the single local trigger: it starts Docker services, applies DB migrations + seed, then starts the backend (`func start` on `:7071`) and frontend (`npm run dev` on `:3000`) and waits for both to answer.

## Why this shape

One command for a two-part repo. It is self-healing (creates missing `apps/backend/.env` and `apps/backend/local.settings.json`, starts Docker Desktop if the daemon is down, runs `npm ci` if `node_modules` is missing), fails loudly on busy ports 7071/3000, and kills child process trees on exit; Docker services stay running unless `-StopContainers` is passed.

## Shape

- Parameters: `-NoBrowser`, `-TimeoutSec`, `-StopContainers` (`start-dev.ps1:25-29`); helpers `Test-PortListening` (`:37`), `Wait-Tcp` (`:41`), `Wait-Http` (`:51`), `Stop-ListeningPort` (`:63`).
- Preflight (`:69-88`): checks `apps/backend/`, `apps/frontend/`, commands `docker`, `func.cmd`, `npm.cmd`, `node.exe`, `py`; rejects busy ports 7071/3000.
- Local config files created if missing (`:90-106`): `apps/backend/.env` from `.env.example`; `apps/backend/local.settings.json` (Azurite dev storage).
- Docker (`:108-138`): starts Docker Desktop if needed (wait up to 120 s); `docker compose up -d` in `apps/backend/` (`:133`); waits TCP 5433 and 10000 (`:137-138`).
- Database (`:140-146`): `py -3.11 scripts\db_init.py` (`:144`).
- Frontend deps (`:148-156`): `npm.cmd ci --no-audit --no-fund` if `node_modules` missing (`:153`).
- Start (`:158-205`): sets `PY_PYTHON=3.11`; `func.cmd start --port 7071` (`:166`); `cmd /c npm run dev` (`:172`); waits `GET http://localhost:7071/api/health` 150 s (`:176`) and `http://localhost:3000/` 180 s (`:179`); opens browser unless `-NoBrowser` (`:193`); idles until exit or `-TimeoutSec`.
- Cleanup (`:207-229`): `taskkill /T /F` process trees (`:216`), frees ports 3000/7071 (`:218`), optionally `docker compose stop` (`:221`), otherwise prints that containers remain.
- `start-dev.cmd:1-3` is the double-click wrapper calling `powershell -File start-dev.ps1 %*`.

Citations: `start-dev.ps1:25-229`, `start-dev.cmd:1-3`

## Connected to

- **owns:** local bootstrap orchestration
- **owned-by:** none
- **joins:** [local-services](local-services.md), [db-init-script](../data/db-init-script.md), [http-api](../backend/http-api.md) (`/api/health`), [ui-hr-screens](../frontend/ui-hr-screens.md) + [ui-candidate-screens](../frontend/ui-candidate-screens.md) (served on :3000)
- **looks-like-but-is-not:** `apps/backend/scripts/dev.ps1` (backend-only helper; starts Azurite CLI itself and only `func start`)

## If you change this

- **Hits:** the [local-startup](../../processes/local-startup.md) flow; the ports/URLs it waits on must match [local-services](local-services.md) and [http-api](../backend/http-api.md); `apps/backend/README.md` run section describes it indirectly.
- **Does not hit:** application code, Postgres data beyond running db_init, UI source, tests.

## Surfaces

| Surface | Role |
|---|---|
| Developer terminal (`.\start-dev.ps1`) or double-click `start-dev.cmd` | runs |
| Docker, Azurite, Functions host, Next dev server | starts / stops (process trees) |

## See

- Source: [start-dev.ps1](../../../start-dev.ps1)
- Wrapper: [start-dev.cmd](../../../start-dev.cmd)
- Process: [local-startup](../../processes/local-startup.md)

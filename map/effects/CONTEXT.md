# effects — change-impact index

Use this before editing: find the change you are about to make, open the listed cards, then the cited source. If this index and a card disagree, fix the card.

| If you are changing… | Open these cards | Then check |
|---|---|---|
| Candidate JSON fields, validation rules or TEMP ID format | [candidate-domain](../objects/backend/candidate-domain.md), [candidate-repository](../objects/backend/candidate-repository.md), [http-api](../objects/backend/http-api.md), [database-schema](../objects/data/database-schema.md), [backend-tests](../objects/backend/backend-tests.md) | `candidates` columns, `_row_to_dict`, seed `TS-DEMO2345`, test expectations |
| An HTTP route path, method or status code | [http-api](../objects/backend/http-api.md), [start-dev-trigger](../objects/dev/start-dev-trigger.md) (health URL at `start-dev.ps1:176`) | `apps/backend/README.md` endpoint table; future UI API client (none yet) |
| Adding or changing a wired table | [database-schema](../objects/data/database-schema.md), [seed-data](../objects/data/seed-data.md), [db-init-script](../objects/data/db-init-script.md), [candidate-repository](../objects/backend/candidate-repository.md) | `scripts/db_init.py` (`--force` after editing applied SQL), integration tests |
| Seed config (`checklist`, `approval_matrix`, `sla_stages`, `tier_rules`, `offer_template`) or policy rows | [seed-data](../objects/data/seed-data.md), [database-schema](../objects/data/database-schema.md) | no code reads `configs` / `policies` yet — ghost consumers |
| Env vars (`PG_DSN`, `STORAGE`, `LOCAL_STORE`, `BLOB_*`) or provider switches | [runtime-config](../objects/backend/runtime-config.md), [local-services](../objects/dev/local-services.md), [start-dev-trigger](../objects/dev/start-dev-trigger.md) | `apps/backend/.env.example`, `apps/backend/scripts/db_init.py` (reads `PG_DSN` itself) |
| Ports (`5433`, `7071`, `3000`, `10000-10002`, `8025`, `1025`) | [local-services](../objects/dev/local-services.md), [start-dev-trigger](../objects/dev/start-dev-trigger.md), [runtime-config](../objects/backend/runtime-config.md) | `docker-compose.yml`, `.env.example`, `start-dev.ps1` waits, `apps/backend/README.md`, `next.config.ts` (no backend URL yet) |
| File storage adapters or storage health | [storage](../objects/backend/storage.md), [runtime-config](../objects/backend/runtime-config.md) | `GET /api/health` payload, `test_storage.py`; Azure path is untested |
| `start-dev.ps1` flow or flags | [start-dev-trigger](../objects/dev/start-dev-trigger.md), [local-startup](../processes/local-startup.md), [local-services](../objects/dev/local-services.md) | `db_init.py` path, Python `PY_PYTHON=3.11`, cleanup block |
| HR or candidate UI screens / routes | [ui-hr-screens](../objects/frontend/ui-hr-screens.md), [ui-candidate-screens](../objects/frontend/ui-candidate-screens.md) | mock state/localStorage only; 6 ghost candidate routes; no `fetch` calls |
| Tests or coverage | [backend-tests](../objects/backend/backend-tests.md), [test-run](../processes/test-run.md) | `python -m pytest -q` from `apps/backend/` |

## What points in from outside

- Git remote `origin` = `https://github.com/Yuvanazhagan/HRMS_AI.git`; clones/CI on branches `HRMS_YUVAN` (this tree), `HRMS_sreenath` (UI), `main`, `backend-skeleton`.
- `apps/backend/docker-compose.yml` (project `name: hrms-ai`) creates Docker containers `hrms-ai-postgres-1`, `hrms-ai-azurite-1`, `hrms-ai-mailpit-1`, network `hrms-ai_default` and volume `hrms-ai_pgdata`.
- Owner to confirm: any other scripts, agent configs, scheduled jobs or docs outside this folder that hardcode a path into `C:\Users\Yuvanazhagan\Videos\HRMS_AI`. Only listed here once confirmed.

## Not mapped (gitignored runtime)

`apps/backend/.env`, `apps/backend/local.settings.json`, `apps/backend/data/store`, `apps/frontend/node_modules`, `apps/frontend/.next`, `apps/frontend/next-env.d.ts`, Python caches.

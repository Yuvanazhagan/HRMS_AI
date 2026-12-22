# HRMS_AI map — how to walk it

Start at [AGENTS.md](AGENTS.md), open the cluster index you need, then one card. Load one card at a time; do not slurp `objects/`.

## Layout

| Folder | Holds |
|---|---|
| `objects/backend/` | the live Functions API, candidate rules, Postgres repository, mock auth, runtime config, storage, tests |
| `objects/data/` | the 20-table schema (mostly ghost), seed data, migration runner |
| `objects/frontend/` | HR and candidate Next.js prototype screens, ghost routes, no-API status |
| `objects/dev/` | `start-dev.ps1` trigger and local Docker services |
| `processes/` | movements that run today (startup, DB init, candidate create, login, health, tests) |
| `effects/` | change-impact index — open before editing |
| `_meta/` | card schema; `_templates/`, `_tools/` |

## Name collisions (settle these first)

| Name | Means here | Is not |
|---|---|---|
| `apps/backend/` | the Python backend (Functions + DB + storage); was `platform/` before the Option B rename | the frontend, or the old `platform/` scaffold in git history |
| `apps/frontend/` | the Next.js frontend prototype (from `HRMS_sreenath`, merged in `dc74281`) | part of `apps/backend/`; it sits at repo root |
| `HRMS_YUVAN` | integration branch holding backend + UI; working tree has uncommitted Day 1 backend | `origin/backend-skeleton` (old skeleton branch) |
| `candidates` | the only table the API reads/writes | the 15 ghost tables beside it in the schema |
| `start-dev.ps1` (root) | starts Docker + DB init + backend + frontend | `apps/backend/scripts/dev.ps1` (backend-only helper) |
| `local-startup` | root trigger flow | the `welcome_email_flow`/durable flows of the old scaffold (removed) |

## Reading rules

- Every card carries `universe: live | ghost | leftover` and `status: verified | stale | stub`, with citations `path:line`.
- Working tree is truth right now: git `HEAD` (`dc74281`) still has the old scaffold under `platform/`; in the working tree that folder is replaced by the rewritten `apps/backend/` (`src/`, `db/`, `start-dev.*`) and `preboardingui/` is renamed `apps/frontend/` — all uncommitted on `HRMS_YUVAN`.
- Not mapped on purpose: `node_modules/`, `.next/`, `apps/backend/.env`, `local.settings.json`, `__pycache__/`, `.pytest_cache/`, `apps/backend/data/store` (local runtime, gitignored).
- External referrers: git remote `origin` (`Yuvanazhagan/HRMS_AI`, branch `HRMS_YUVAN`). Owner to confirm any other tool/config pointing into this folder.

## Check

From `map/`: `python -I _tools/links.py` must report 0 broken; regenerate indexes with `python -I _tools/index.py objects/backend objects/data objects/frontend objects/dev processes`.

# TechStar AI Preboarding — Backend

Python **Azure Functions v2** backend for the preboarding platform.

**Status:** PostgreSQL schema + seed, local file storage, mock HR/candidate login,
create/list/get candidates, dashboard stats, welcome email via SMTP on candidate
creation, plus persisted **Document Review**, **Approvals**, **Reports** and
**Settings** workflows.

## Run locally

Prerequisites: Python 3.11 (or a `.venv` under `apps/backend` created from
`requirements.txt`, e.g. Python 3.12), Docker Desktop, Azure Functions Core Tools v4, Azurite.

```powershell
cd apps\backend
docker compose up -d          # postgres (host port 5433), azurite, mailpit
copy .env.example .env
python scripts\db_init.py     # apply db/migrations + db/seed
python -m pytest -q
.\scripts\dev.ps1             # starts Azurite (if needed) + Functions host on :7071
```

Ports: Functions `7071`, Postgres `5433` (local Windows PostgreSQL service owns
5432), Azurite `10000-10002`, Mailpit UI `8025` / SMTP `1025`.

## Endpoints

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | service status + Postgres and storage checks |
| POST | `/api/auth/login` | mock login `{role: "hr"\|"candidate", id, password}` |
| GET | `/api/candidates` | list candidates (newest first) |
| POST | `/api/candidates` | create candidate → sends welcome email; returns `201` + candidate + `welcomeEmail` status |
| GET | `/api/candidates/{id}` | one candidate by TEMP ID (includes document/approval counters) |
| GET | `/api/dashboard/stats` | counts by status and stage |
| GET | `/api/documents` | document review queue + status summary (`?status=`, `?search=`) |
| PATCH | `/api/documents/{document_id}` | review action `{action, note?, actor?}` — `MARK_RECEIVED`, `VERIFY`, `REQUEST_CLARIFICATION`, `REJECT`, `REOPEN` |
| GET | `/api/approvals` | approval steps + summary (`?status=`, `?search=`) |
| PATCH | `/api/approvals/{approval_id}` | decision `{action, comment?, actor?}` — `APPROVE`, `REJECT`, `RETURN`, `REOPEN` |
| GET | `/api/settings` | persisted HR/TA workspace settings + defaults |
| PUT | `/api/settings` | validate + persist settings (partial updates allowed) |
| GET | `/api/reports/summary` | aggregate report (`?range=30d\|month\|all`) |
| GET | `/api/reports/export` | CSV export of candidate workflow data (`?range=`) |

### Workflow modules

- Creating a candidate seeds the required document checklist (all `STAGED`) and
  the first approval level (`Hiring Manager`, `PENDING`).
- Document or approval actions recompute the candidate's `status` + `stage`
  (`Draft / Candidate Created` → `In Progress / Document Review` →
  `In Progress / Approval Workflow` → `Completed / Ready to Join`), write an
  `audit_events` row, and are persisted in PostgreSQL.
- Approving level 1 (Hiring Manager) activates level 2 (Business Head); approving
  level 2 activates level 3 (Vice President); approving the final level completes
  the candidate once all required documents are verified. Existing candidates are
  migrated to the 3-level chain by `004_approval_chain.sql`; the seeded
  `TS-DEMO2345` candidate starts with mixed documents and level 1 approved.
- Settings are stored in the singleton `hr_settings` row and persist across users.
- Each document row has an optional `agent_confidence` (0–1) column for the planned
  AI validation agent; `GET /api/documents` exposes it as `agentConfidence`
  (`null` until the agent writes a score).

Create candidate body (required: `name`, `mobile` 10 digits, `email`, `client`,
`hiringType`, `position`; optional: `location`, `clientType`, `joiningDate`,
`offerDate`, `experienceLevel`, `urgentRequirement`, `criticalHiring`).

```powershell
curl.exe -X POST http://localhost:7071/api/auth/login -H "Content-Type: application/json" -d "{\"role\":\"hr\",\"id\":\"hr01\",\"password\":\"demo\"}"
curl.exe -X POST http://localhost:7071/api/candidates -H "Content-Type: application/json" -d "{\"name\":\"Priya Raghavan\",\"mobile\":\"9876543210\",\"email\":\"priya@example.com\",\"client\":\"Client A\",\"hiringType\":\"Client\",\"position\":\"Data Analyst\"}"
curl.exe http://localhost:7071/api/candidates
```

## Welcome email (SMTP)

Creating a candidate (`POST /api/candidates`) inserts the row, then sends a welcome
email (Candidate ID + candidate portal login link) through SMTP. Email failure never
blocks candidate creation — the response carries `welcomeEmail: {status, to, messageId|error}`.

- **Local default (Mailpit):** `SMTP_HOST=localhost`, `SMTP_PORT=1025`, no auth/TLS.
  Open <http://localhost:8025> to read captured mail. Mailpit does not deliver to real inboxes.
- **Real email without Azure:** set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`
  and `SMTP_TLS=true` (port 587, e.g. Gmail app password or SendGrid `apikey`) or
  `SMTP_SSL=true` (port 465). Azure Communication Services can be added later behind the
  same email service.

## Layout

```text
function_app.py          Functions entry point (exports `app`)
host.json                Functions host config
src/config.py            settings from environment / .env (DB, storage, SMTP, portal URL)
src/db.py                PostgreSQL connection helper
src/domain/              pure stdlib: candidates, workflows, welcome email template
src/adapters/            Postgres candidate + workflow repositories, file storage (local / Azure Blob)
src/services/            mock authentication, SMTP email sender
src/functions/app.py     HTTP routes
db/migrations/           001_init.sql (tables, indexes) + 002_workflows.sql (review/approval/settings)
db/seed/                 001_seed.sql (clients, config v1, policies, demo candidate + workflow rows)
scripts/db_init.py       applies migrations + seed (tracks schema_migrations)
scripts/dev.ps1          starts Azurite + Functions host (uses .venv if present, else PY_PYTHON=3.11)
tests/                   pytest suite
```

## Notes

- **Python selection:** the scripts use `apps/backend/.venv` when present; otherwise
  they fall back to **PY_PYTHON=3.11** (Core Tools would otherwise pick the 3.13 launcher default).
- **Postgres port 5433**: docker compose maps 5433:5432 because the Windows
  `postgresql-x64-18` service already listens on 5432.
- Reset database: `docker compose down -v && docker compose up -d` then
  `python scripts\db_init.py`.
- Storage switch: `STORAGE=local` writes under `LOCAL_STORE` (default
  `data/store`); `STORAGE=azure` uses `BLOB_CONN` + `BLOB_CONTAINER`.
- Login is a local/demo mock (any non-empty password). Real Entra ID auth comes later.

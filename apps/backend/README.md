# TechStar AI Preboarding — Backend

Python **Azure Functions v2** backend for the preboarding platform.

**Status:** PostgreSQL schema + seed, local/Azure file storage, mock HR/candidate
login, candidate portal APIs (workspace, profile, document upload), HR/TA
**Document Review** with a **local document validation agent** (confidence score +
checks), 3-level **Approvals**, **Reports** and **Settings**.

> New to the project? The repository root [README](../../README.md) has the
> full-stack quick start (`start-dev.cmd`), prerequisites, demo logins and
> troubleshooting. The steps below are for backend-only development.

## Run locally

Prerequisites: Python 3.11 (preferred; a `.venv` under `apps/backend` created from
`requirements.txt` is auto-detected, e.g. Python 3.11/3.12), Docker Desktop,
Azure Functions Core Tools v4 (`npm i -g azure-functions-core-tools@4`), and
`azurite` (`npm i -g azurite`) only if you start the backend with `scripts\dev.ps1`
(the root `start-dev.cmd` uses the Azurite container from Docker instead).

```powershell
cd apps\backend
py -3.11 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
docker compose up -d          # postgres (host port 5433), azurite, mailpit
copy .env.example .env
.venv\Scripts\python.exe scripts\db_init.py   # apply db/migrations + db/seed
.venv\Scripts\python.exe -m pytest -q
.\scripts\dev.ps1             # starts Azurite (if needed) + Functions host on :7071
```

Without a `.venv`, replace `.venv\Scripts\python.exe` with `py -3.11` (or `python`).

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
| GET | `/api/candidates/{id}/workspace` | candidate portal documents + approvals (HR-only AI fields stripped) |
| PUT / PATCH | `/api/candidates/{id}/profile` | save candidate profile into `candidates.personal_info` (Draft / Submitted validation) |
| GET | `/api/dashboard/stats` | counts by status and stage |
| GET | `/api/documents` | HR document review queue + status summary (`?status=`, `?search=`); includes `validation` and `agentConfidence` |
| PATCH | `/api/documents/{document_id}` | HR review action `{action, note?, actor?}` — `MARK_RECEIVED`, `VERIFY`, `REQUEST_CLARIFICATION`, `REJECT`, `REOPEN` |
| POST | `/api/documents/{document_id}/submit` | candidate upload: `multipart/form-data` (`file`, `note?`, `actor?`) or JSON (`filename`, `fileBase64?`, `contentType?`, `note?`, `actor?`); stores file, runs local validation agent, moves `STAGED\|CLARIFY\|REJECTED -> REVIEW`; response strips AI fields |
| GET | `/api/approvals` | approval steps + summary + 3-level plan (`?status=`, `?search=`) |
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
- Candidate self-service: `GET /api/candidates/{id}/workspace` and `PUT/PATCH
  /api/candidates/{id}/profile` power the candidate portal. Submitted documents
  are uploaded with their real file bytes to storage (`document_files`).
- **Local document validation agent** (`src/agents/document_validation/`): runs
  automatically on candidate document submit with no external AI service or API
  key. It checks file signature/format, readability, document-type content,
  candidate match and duplicate hash, returning a 0–100 score, band
  (High ≥ 85 / Medium 60–84 / Low < 60), per-check reasons and a suggested HR
  action (format failure caps to Low; duplicate caps to Medium). Runs are saved
  in `document_validation_runs` and summarised in `documents.validation_summary`.
  The score is also written to `documents.agent_confidence` (0–1) and exposed by
  HR endpoints as `agentConfidence` + `validation`; candidate-facing endpoints
  strip both fields. Low-confidence submissions stay in `REVIEW` for manual HR
  review — the agent never verifies documents; HR/TA makes the final decision.
  Files must be PDF/JPG/PNG up to 10 MB. `LocalDocumentValidationAgent` accepts
  an optional `analyzer` hook for a future LLM/Foundry backend.
- Existing databases need `python scripts\db_init.py` after pulling to apply
  migrations `003_branding` through `007_document_validation`.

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
src/domain/              pure stdlib: candidates, profile validation, workflows, welcome email template
src/adapters/            Postgres candidate + workflow repositories, file storage (local / Azure Blob)
src/agents/document_validation/  local Foundry-style validation agent (agent.py, tools.py, scoring.py)
src/services/            mock authentication, SMTP email sender
src/functions/app.py     HTTP routes
db/migrations/           001_init.sql, 002_workflows.sql, 003_branding.sql,
                         004_approval_chain.sql, 005_agent_confidence.sql,
                         006_approval_matrix_config.sql, 007_document_validation.sql
db/seed/                 001_seed.sql (clients, config v1, policies, demo candidate + workflow rows)
scripts/db_init.py       applies migrations + seed (tracks schema_migrations)
scripts/dev.ps1          starts Azurite + Functions host (uses .venv if present, else PY_PYTHON=3.11)
tests/                   pytest suite (domain, repos, candidate portal, validation agent, migrations)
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
- Login is a local/demo mock (any non-empty password; seeded demo candidate `TS-DEMO2345`). Real Entra ID auth comes later.

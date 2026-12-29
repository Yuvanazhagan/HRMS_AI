# TechStar AI Preboarding (HRMS_AI)

A full-stack preboarding platform for **HR/TA teams** and **new hires (candidates)**:

- **HR/TA portal** — candidate pipeline, candidate-first Document Review with AI confidence badges, a 3-level approval chain, reports/CSV export and workspace settings.
- **Candidate portal** — Candidate ID login, dashboard, profile, document upload, onboarding progress, support/FAQ and an AI Assistant preview.
- **AI document validation agent** — deterministic local rules by default (free, no external AI); optional **hybrid mode** (`VALIDATION_MODE=hybrid` + OpenCode API key) reads document images with **Mistral Large 4**, validates the text with **DeepSeek V4.1 Flash**, and blends the AI confidence into the HR score. Falls back to local rules on any AI error.

> **POC / demo note:** authentication is a local mock (any non-empty password works). It is not production auth yet.

---

## 1. Tech stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16.5 (App Router), React 19, TypeScript, Tailwind/plain CSS (`apps/frontend`) |
| Backend | Python 3.11, Azure Functions v2 HTTP API (`apps/backend`) |
| Database | PostgreSQL 16 (Docker, host port **5433**) |
| File storage | Local filesystem (`STORAGE=local`, default) or Azure Blob Storage (`STORAGE=azure`) |
| Email (dev) | Mailpit via Docker (SMTP `1025`, web UI `8025`) |
| Tests | `pytest` (backend), `tsc` / `eslint` / `next build` (frontend) |

---

## 2. Prerequisites

Install these before running the project:

1. **Git**
2. **Docker Desktop** (running) — provides Postgres, Azurite and Mailpit
3. **Node.js 20+** with npm
4. **Python 3.11** (Windows: `py -3.11` launcher; a `.venv` under `apps/backend` is also supported)
5. **Azure Functions Core Tools v4** (provides the `func` command):

   ```powershell
   npm i -g azure-functions-core-tools@4
   ```

> Windows PowerShell 5.1+ is assumed for the helper scripts. On macOS/Linux use the manual steps in section 4 (script files are `.ps1`/`.cmd`).

---

## 3. Quick start (Windows, one command)

From a fresh clone:

```powershell
git clone https://github.com/Yuvanazhagan/HRMS_AI.git
cd HRMS_AI

# 1) Install backend Python dependencies (recommended: local venv)
py -3.11 -m venv apps\backend\.venv
apps\backend\.venv\Scripts\python.exe -m pip install -r apps\backend\requirements.txt

# 2) Start everything (Docker services + DB init + backend + frontend)
.\start-dev.cmd
```

`start-dev.cmd` (or `powershell -ExecutionPolicy Bypass -File .\start-dev.ps1`) automatically:

1. Checks `docker`, `func`, `node`/`npm` and Python (prefers `apps\backend\.venv`)
2. Creates `apps\backend\.env` from `.env.example` if missing
3. Creates/updates `apps\backend\local.settings.json`
4. Starts Docker Desktop if needed and runs `docker compose up -d` (Postgres `5433`, Azurite `10000-10002`, Mailpit `8025`)
5. Applies database migrations + seed (`apps\backend\scripts\db_init.py`)
6. Installs frontend dependencies (`npm ci`) on first run if `node_modules` is missing
7. Starts the **backend** on <http://localhost:7071> and the **frontend** on <http://localhost:3000>, waits for health checks and opens the browser

Useful flags:

```powershell
.\start-dev.ps1 -NoBrowser          # do not open the browser
.\start-dev.ps1 -StopContainers     # also stop Docker services on exit
.\start-dev.ps1 -TimeoutSec 60      # auto-stop after 60 seconds
```

Press **Ctrl+C** to stop backend and frontend.

### URLs and ports

| Service | URL / Port |
|---|---|
| App (HR/TA + Candidate portal) | <http://localhost:3000> |
| Backend API health | <http://localhost:7071/api/health> |
| Mailpit (captured emails) | <http://localhost:8025> |
| PostgreSQL | `localhost:5433` (`preboarding` / `preboarding` / db `preboarding`) |
| Azurite (Azure Storage emulator) | `10000` (blob), `10001` (queue), `10002` (table) |
| Mailpit SMTP | `localhost:1025` |

---

## 4. Manual setup (any OS / step by step)

### 4.1 Start infrastructure (Docker)

```powershell
cd apps/backend
docker compose up -d
```

This starts Postgres (`5433`), Azurite and Mailpit. Check with `docker compose ps`.

### 4.2 Configure the backend

```powershell
cd apps/backend
copy .env.example .env      # macOS/Linux: cp .env.example .env
```

Defaults work with Docker out of the box (Postgres on `5433`, Mailpit SMTP on `1025`, local storage). See [Environment variables](#8-environment-variables).

> Port `5433` is used instead of `5432` because a local Windows PostgreSQL service commonly owns `5432`.

### 4.3 Install backend dependencies

```powershell
cd apps/backend
py -3.11 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
```

(macOS/Linux: `python3.11 -m venv .venv && .venv/bin/pip install -r requirements.txt`)

The dev scripts prefer `apps/backend/.venv` when present; otherwise they use Python 3.11 via the `py` launcher.

### 4.4 Initialize the database

With Postgres running:

```powershell
cd apps/backend
.venv\Scripts\python.exe scripts\db_init.py
```

(or `py -3.11 scripts\db_init.py` / `python scripts\db_init.py`)

This applies all `db/migrations/*.sql` in order and the seed file, and records versions in `schema_migrations`. It is **idempotent**.

```powershell
python scripts\db_init.py --status   # show applied migrations
python scripts\db_init.py --force    # re-run all SQL files (idempotent)
```

### 4.5 Start the backend (Azure Functions)

Backend-only helper (requires global `azurite` and `func`: `npm i -g azurite azure-functions-core-tools@4`):

```powershell
cd apps/backend
.\scripts\dev.ps1
```

Or run Functions directly (keep Docker services from step 4.1 running, including Azurite on port `10000`):

```powershell
cd apps/backend
func start --port 7071
```

Check <http://localhost:7071/api/health> → should return `"ok": true` with Postgres and storage status.

### 4.6 Start the frontend (Next.js)

In a second terminal:

```powershell
cd apps/frontend
npm install          # first time (or: npm ci)
npm run dev
```

Open <http://localhost:3000>. Next.js proxies `/api/*` to the backend at `http://localhost:7071` (set `BACKEND_URL` in the environment to override; see `apps/frontend/next.config.ts`).

---

## 5. Sign in and try it

### HR/TA portal — <http://localhost:3000/>

- **Employee ID:** any non-empty value (e.g. `HR001`)
- **Password:** any non-empty value (e.g. `demo`)

What to try:
1. **Candidates** — view the seeded candidate(s) or create a candidate.
2. **Document Review** — candidate-first list; click a candidate to open all their documents, click a document to review it. Each document shows the **Agent confidence** pill, an **uploaded document preview** (image/PDF with "Open in new tab") and the **AI Pre-Check** card (score, band, per-check results, suggested action). Use the **Low confidence** filter to triage.
3. **Approvals** — 3-level chain: Hiring Manager → Business Head → Vice President.
4. **Reports / Settings** — summary, CSV export and persisted workspace settings.

### Candidate portal — <http://localhost:3000/candidate/login>

- **Candidate ID:** `TS-DEMO2345` (seeded demo candidate: Priya Raghavan)
- **Password:** any non-empty value
- (Or use the Candidate ID emailed to a newly created candidate — see Mailpit at <http://localhost:8025>.)

What to try:
1. **My Dashboard** — progress ring, joining date, checklist, required documents, onboarding timeline.
2. **My Profile** — fill/edit personal, education, employment/PF, address and BGV consent; Save Draft or Submit Profile.
3. **Documents** — upload a PDF/JPG/PNG (max 10 MB); the selected file can be previewed before submitting. After upload, open **View** to see the uploaded document preview (image/PDF) and details. You can **Re-upload** a new version at any time (even while Under Review or Verified) — the version increments and the document returns to Under Review for HR. The local validation agent runs automatically on every upload.
4. **Onboarding Progress / Support** — journey timeline, approvals snapshot, FAQ search, HR contact and AI Assistant preview.

> **Privacy:** AI confidence scores and validation checks are **HR-only**. The candidate portal API strips `validation` and `agentConfidence` fields from candidate responses; candidates only see status such as “Under Review”.

### Creating a candidate

Creating a candidate from HR sends a welcome email with the generated Candidate ID and candidate portal link. With the default local setup this email is captured by **Mailpit** (<http://localhost:8025>) — it is not delivered to a real inbox. To send real email, configure real SMTP values in `apps/backend/.env` (see `.env.example`); email failure never blocks candidate creation.

---

## 6. Project structure

```text
HRMS_AI/
├─ start-dev.cmd / start-dev.ps1     One-command Windows launcher (Docker + DB + backend + frontend)
├─ apps/
│  ├─ backend/                       Azure Functions v2 Python API
│  │  ├─ function_app.py             Functions entry point
│  │  ├─ host.json, requirements.txt, docker-compose.yml, .env.example
│  │  ├─ db/
│  │  │  ├─ migrations/              001_init … 007_document_validation (SQL migrations)
│  │  │  └─ seed/001_seed.sql        Clients, config, policies, demo candidate + workflow data
│  │  ├─ scripts/db_init.py          Apply pending migrations + seed
│  │  ├─ scripts/dev.ps1             Backend-only dev helper (Azurite + Functions)
│  │  ├─ src/
│  │  │  ├─ config.py, db.py         Settings + PostgreSQL helper
│  │  │  ├─ domain/                  Pure rules: candidates, profile, workflows, welcome email
│  │  │  ├─ adapters/                Postgres repositories, storage (local / Azure Blob)
│  │  │  ├─ agents/document_validation/  Local validation agent (agent.py, tools.py, scoring.py)
│  │  │  ├─ services/                Mock auth, SMTP email sender
│  │  │  └─ functions/app.py         HTTP routes
│  │  └─ tests/                      pytest suite (domain, repository, API parsing, migrations)
│  └─ frontend/                      Next.js app
│     ├─ app/                        Routes, HR/TA dashboard components, candidate portal
│     ├─ public/brand/               Official TechStar branding assets
│     └─ package.json
└─ map/                              Repository ICM map (see map/AGENTS.md)
```

---

## 7. AI document validation agent

When a candidate submits a document, the backend runs a validation agent. Choose the mode with `VALIDATION_MODE` in `apps/backend/.env`:

- **`local` (default)** — deterministic local rules only: no external AI service or API key, no network call, no per-run cost.
- **`hybrid`** — adds AI via the **OpenCode API** (needs `OPENCODE_API_KEY`: an `oc_sk_...` Console key with *Models only* permission; a service-account key is best for a shared backend):
  1. **Image reading — Mistral Large 4** reads JPG/PNG uploads to text. PDFs with embedded text reuse the local extraction (no vision call); scanned PDFs without text need a JPG/PNG for AI reading.
  2. **Validation — DeepSeek V4.1 Flash** validates the text against the document type and candidate name and returns strict JSON (extracted fields, issues, overall confidence).
  3. **Scoring** — the AI checks refine local `warn`/`skipped` checks (for example an image the local parser cannot read) and add an **AI content validation** check (weight 25, credit = AI confidence). AI confidence below 85% caps the overall band at **Medium**, below 60% caps it at **Low**. Deterministic failures (duplicate file, candidate name mismatch, wrong file format) are **never** overridden. Any API error declines gracefully to local rules and the HR card shows `AI step not used: …`.

- **Code:** `apps/backend/src/agents/document_validation/` + `apps/backend/src/adapters/ai/opencode.py`
  - `agent.py` — versioned `AGENT_SPEC` (instructions, tools, response schema) and `LocalDocumentValidationAgent` (with the `analyzer` hook used by hybrid mode).
  - `hybrid.py` — `OpenCodeHybridAnalyzer`: orchestrates vision → validation → check refinement/normalisation and records `ai` metadata (models, fields, issues, cost).
  - `tools.py` — file signature/format detection, PDF text extraction, image dimensions/quality, document-type content checks (PAN format, Aadhaar digits, photo rules, keyword checks), candidate-name match, duplicate-file hash check.
  - `scoring.py` — weighted 0–100 confidence score; bands **High ≥ 85**, **Medium 60–84**, **Low < 60**; suggested HR action; guardrails: a **candidate name mismatch** or **duplicate file** forces confidence to **0% (Low → request clarification/re-upload)**, and a file-format failure caps to Low. Images without readable text are flagged for manual verification.
- **Checks:** file received, file format, readability & quality, document content, candidate match, duplicate check (weights total 100; skipped checks are re-normalised); hybrid mode adds **AI content validation** (weight 25).
- **What happens on upload:** file bytes are stored via storage adapter + `document_files`; the agent runs; results are saved in `document_validation_runs`, `documents.validation_summary` and `documents.agent_confidence` (0–1, matches the HR confidence pill); document moves to `REVIEW`. Re-uploading from `REVIEW`, `VALIDATING` or `VERIFIED` creates a new version (`version + 1`), keeps earlier upload history in `document_files`, and sends the document back to `REVIEW`.
- **Low confidence stays in `REVIEW`** and is flagged for manual HR review in the HR dashboard (Low confidence filter + AI Pre-Check card). The agent **never verifies** a document — HR/TA makes the final decision.
- **Upload limits:** PDF, JPG or PNG up to 10 MB. Stored under `apps/backend/data/store` when `STORAGE=local`.

> **Privacy:** hybrid mode sends candidate document content (images or extracted text, candidate name) to the OpenCode API (Mistral Large 4 / DeepSeek V4.1 Flash). AI confidence, extracted fields and checks are **HR-only** — candidate-facing endpoints strip `validation`, `ai` and `agentConfidence`. Enable hybrid mode only after your data-handling/DPDP sign-off.

---

## 8. Environment variables

All backend configuration lives in `apps/backend/.env` (see `.env.example`):

| Variable | Default / example | Purpose |
|---|---|---|
| `PG_DSN` | `postgresql://preboarding:preboarding@localhost:5433/preboarding` | PostgreSQL connection string |
| `STORAGE` | `local` | `local` filesystem or `azure` Blob Storage |
| `LOCAL_STORE` | `./data/store` | Local upload directory (`STORAGE=local`) |
| `BLOB_CONN` | _(empty)_ | Azure Storage connection string (`STORAGE=azure`) |
| `BLOB_CONTAINER` | `preboarding` | Azure Blob container (`STORAGE=azure`) |
| `PORTAL_URL` | `http://localhost:3000` | Candidate portal link used in welcome emails |
| `SMTP_HOST` | `localhost` | SMTP host (Mailpit in local Docker) |
| `SMTP_PORT` | `1025` | SMTP port (`587` / `465` for real providers) |
| `SMTP_USER` / `SMTP_PASSWORD` | _(empty)_ | SMTP credentials for real email |
| `SMTP_FROM` | `preboarding@local.test` | Sender address |
| `SMTP_TLS` / `SMTP_SSL` | `false` | `true` for STARTTLS (587) / implicit TLS (465) |
| `VALIDATION_MODE` | `local` | `local` rules only, or `hybrid` AI pre-check via the OpenCode API |
| `OPENCODE_API_KEY` | _(empty)_ | OpenCode Console API key (`oc_sk_...`, Models only); required for hybrid mode — keep in `.env`/Key Vault, never commit |
| `OPENCODE_BASE_URL` | `https://opencode.ai/inference/openai/v1` | OpenCode OpenAI-compatible inference base URL |
| `OPENCODE_VISION_MODEL` | `mistral-large-4` | Image-reading model (hybrid mode) |
| `OPENCODE_VALIDATION_MODEL` | `deepseek-v4.1-flash` | Text validation + confidence model (hybrid mode) |
| `OPENCODE_TIMEOUT_SECONDS` | `90` | Per-call timeout for OpenCode API requests |

Frontend: no `.env` is required. `BACKEND_URL` (optional) overrides the Next.js `/api/*` proxy target (default `http://localhost:7071`).

Other local files created for you and git-ignored:
- `apps/backend/.env`
- `apps/backend/local.settings.json`
- `apps/backend/data/store/` (uploaded files)
- `apps/frontend/node_modules/`, `apps/frontend/.next/`

---

## 9. Database & migrations

- Migrations live in `apps/backend/db/migrations/` and are applied in filename order:
  - `001_init.sql` — core tables (candidates, documents, approvals, audit, etc.)
  - `002_workflows.sql` — document review, approvals, settings workflow tables
  - `003_branding.sql` — TechStar Preboarding workspace name default
  - `004_approval_chain.sql` — 3-level approval chain (Hiring Manager → Business Head → Vice President)
  - `005_agent_confidence.sql` — `documents.agent_confidence` (0–1) column
  - `006_approval_matrix_config.sql` — aligns seeded approval matrix config with the 3-level chain
  - `007_document_validation.sql` — `document_validation_runs` table for the local validation agent
- Seed: `apps/backend/db/seed/001_seed.sql` (seeded demo candidate `TS-DEMO2345` Priya Raghavan, documents and approval chain; demo login works with any non-empty password).
- Apply new migrations: `python scripts\db_init.py` (idempotent).
- **Reset everything (destructive):**

  ```powershell
  cd apps/backend
  docker compose down -v
  docker compose up -d
  python scripts\db_init.py
  ```

---

## 10. API overview

Backend routes live in `apps/backend/src/functions/app.py` and are proxied by the frontend at `/api/*`. Full details: [apps/backend/README.md](apps/backend/README.md).

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | Service + Postgres + storage health |
| POST | `/api/auth/login` | Mock login `{role: "hr"\|"candidate", id, password}` |
| GET / POST | `/api/candidates` | List / create candidates (create sends welcome email) |
| GET | `/api/candidates/{id}` | Candidate detail with counters |
| GET | `/api/candidates/{id}/workspace` | Candidate portal data (documents + approvals; **no AI scores**) |
| PUT / PATCH | `/api/candidates/{id}/profile` | Save candidate profile (`personal_info`) |
| GET | `/api/documents` | HR Document Review queue (includes `validation`, `agentConfidence`) |
| PATCH | `/api/documents/{id}` | HR action: `MARK_RECEIVED`, `VERIFY`, `REQUEST_CLARIFICATION`, `REJECT`, `REOPEN` |
| POST | `/api/documents/{id}/submit` | Candidate upload (`multipart/form-data` file + `note` + `actor`, or JSON); stores file, runs local agent, moves to `REVIEW` |
| GET | `/api/documents/{id}/file` | HR preview: streams the latest uploaded PDF/JPG/PNG inline |
| GET | `/api/approvals` | Approval queue + 3-level plan |
| PATCH | `/api/approvals/{id}` | `APPROVE`, `REJECT`, `RETURN`, `REOPEN` |
| GET / PUT / PATCH | `/api/settings` | HR/TA workspace settings |
| GET | `/api/reports/summary` | Aggregate reports (`?range=30d\|month\|all`) |
| GET | `/api/reports/export` | CSV export of workflow data |

---

## 11. Tests & quality checks

**Backend** (run from `apps/backend`; Postgres should be running with migrations applied):

```powershell
cd apps\backend
.venv\Scripts\python.exe -m pytest -q
```

**Frontend** (run from `apps/frontend`):

```powershell
cd apps\frontend
npx tsc --noEmit
npm run lint
npm run build
```

---

## 12. Troubleshooting

| Problem | Fix |
|---|---|
| `docker` not found / Docker not running | Start Docker Desktop and retry; `start-dev.ps1` tries to launch it automatically |
| `func` not found | `npm i -g azure-functions-core-tools@4`, then open a new terminal |
| Port `3000`, `7071` or `5433` already in use | Stop the existing process (`start-dev.ps1` lists busy ports) or change the port |
| Python version mismatch / `py -3.11` missing | Create `apps/backend/.venv` with your Python 3.11+ and install `requirements.txt`; the scripts prefer `.venv` |
| `table missing` / `column missing` / migration errors | Run `python scripts\db_init.py` from `apps/backend` |
| Frontend shows API/network errors | Confirm backend is healthy at <http://localhost:7071/api/health> and running on `7071` |
| No welcome email in inbox | Local default uses Mailpit — open <http://localhost:8025>; configure real SMTP in `.env` for real delivery |
| PowerShell blocks the script | Run `powershell -ExecutionPolicy Bypass -File .\start-dev.ps1` or use `start-dev.cmd` |
| Want a clean database | `cd apps/backend; docker compose down -v; docker compose up -d; python scripts\db_init.py` |
| Forgot demo login | HR: any non-empty ID/password (e.g. `HR001`/`demo`); Candidate: `TS-DEMO2345` + any non-empty password |

---

## 13. Repo map & more docs

- Repository ICM map: [map/AGENTS.md](map/AGENTS.md)
- Backend details (endpoints, email, storage, layout): [apps/backend/README.md](apps/backend/README.md)
- Frontend notes: [apps/frontend/README.md](apps/frontend/README.md)

## 14. Current limitations / next steps

- Auth is a local demo mock (any non-empty password); replace with Entra ID / Entra External ID for production.
- Candidate AI Assistant is a **UI preview** using live preboarding data — a real AI backend is not connected yet.
- The HR document validation agent runs local rules by default; hybrid mode (Mistral Large 4 image reading + DeepSeek V4.1 Flash validation via the OpenCode API) is opt-in with `VALIDATION_MODE=hybrid`. Scanned PDFs without embedded text still need a JPG/PNG for AI reading (no PDF rasteriser yet).
- Local `.env`, `local.settings.json`, uploaded files and `node_modules` are git-ignored — never commit secrets.

# TechStar AI Preboarding - local build

Runs the whole POC on your machine and swaps to Azure by changing environment
variables. No Azure provisioning required to build or demo.

## Why this shape

The only things blocked today are provisioning and deployment. The AI models are
not blocked: `Cognitive Services Contributor` includes `listKeys`, so the
Foundry deployments are callable now with an API key.

| Layer | Local | Azure |
|---|---|---|
| AI | Foundry + api-key | Foundry + Entra ID |
| Documents | `data/store` (or Azurite) | Blob Storage |
| Workflow S1 | Durable Functions on Azurite | Function App |
| Notifications | Mailpit | ACS Email |
| Secrets | `.env` | Key Vault |
| State / events | JSONL or Postgres | Postgres |

## Prerequisites

- Node 20+ (already have 24)
- Python 3.11
- Docker Desktop running
- `npm i -g azure-functions-core-tools@4 azurite`

## First run

```powershell
cd platform
docker compose up -d          # postgres + azurite + mailpit
py -3.11 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt

copy .env.example .env
# put the real key in AI_KEY (see below)

.venv\Scripts\python scripts\smoke.py
```

Get a key while your PIM activation is live:

```powershell
az cognitiveservices account keys list -n ai-bank-poc-resource -g rg-aipoc-dev-chn --query key1 -o tsv
```

## Run the Functions host

```powershell
.\scripts\dev.ps1        # starts Azurite + func start on :7071
```

Azurite must be running, otherwise the host fails with
`No connection could be made ... 127.0.0.1:10000`. That is the storage emulator,
not your code.

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | shows which providers are wired |
| `POST /api/extract` | multipart file(s), or `{"paths":["front.png","back.png"]}` for one logical document |
| `POST /api/flows` | start a durable orchestration |
| `POST /api/flows/{id}/review` | raise `review_decision` to unblock the human gate |

```powershell
curl.exe -X POST http://localhost:7071/api/extract -H "Content-Type: application/json" -d "{\"path\":\"data/inbox/sample_offer_letter.txt\"}"
```

Mailpit UI: <http://localhost:8025>

## Layout

```
src/domain/      pure stdlib. no cloud SDK imports, ever.
src/adapters/    local + azure implementations of each port
src/services/    extraction pipeline (A2) and event log
src/functions/   HTTP + durable entry points
infra/           bicep, written now, deployed at cutover
```

## Validation rules

`src/domain/rules.py` is profile-driven, taken from
`Requirement Gathering.xlsx` → sheet **"AI Document Intelligence"**:

| Doc type | Checks |
|---|---|
| PAN | PAN format, readability, image quality, name extraction, duplicate |
| Aadhaar | both sides uploaded, OCR readable, name, DOB, gender, address |
| Resume | readable, contact details, experience mentioned |
| Education | certificate uploaded, legible |
| Experience letter | company, employee, joining date, relieving date (+ order) |
| PF / UAN | defers to the PF Process sheet |
| Offer letter | carried over: PAN, UAN, PF, DOJ |

A document is only judged against its own profile — a PAN card is never failed
for missing a UAN. Add or change a profile in `PROFILES`; nothing else moves.

Two checks are approximate and worth knowing:

- **Image quality** uses mean extraction confidence as a proxy. Real blur/glare
  detection would need image analysis, not a text heuristic.
- **Duplicate detection** is live: a SHA-256 of the bytes is checked against
  `INDEX` (`file` → `data/doc_index.json`, `postgres` → `documents` table)
  *before* OCR. A re-upload never reaches the model.

## Multi-file documents

Aadhaar is front + back, so the pipeline takes a *set* of files per logical
document:

```powershell
python scripts\smoke.py data\inbox\aadhaar_front.png data\inbox\aadhaar_back.png
```

Each file is extracted, fields are merged (highest confidence wins, a real value
beats a null), then validated once with `attachments=2` — which is what makes
"Aadhaar: back uploaded" a meaningful check rather than permanent noise.

Duplicate detection is off in `smoke.py` by default so repeated runs stay
idempotent. Add `--dedupe` to exercise the real index:

```powershell
python scripts\smoke.py --dedupe data\inbox\sample_offer_letter.txt
```

## Cutover switches

Change these in the Function App's configuration - no code changes:

```
AI_AUTH=entra          needs Foundry User
STORAGE=azure          needs Blob Data Contributor
NOTIFY=acs             needs Communication and Email Service Owner
SECRETS=keyvault       needs Key Vault Secrets Officer
EVENTLOG=postgres
INDEX=postgres         duplicate detection moves to the documents table
```

## Traps already paid for

- **Mistral OCR is not a chat model.** `POST /openai/v1/chat/completions` on
  `mistral-ocr-4-0` returns `404 api_not_supported`. Use
  `POST /providers/mistral/azure/ocr`, body
  `{"model":..., "document":{"type":"image_url"|"document_url","...":"data:..."}}`,
  and read `pages[].markdown`. PDFs use `document_url`; images use `image_url`.
  The adapter falls back to a vision chat model if OCR 429s.
- **`max_tokens` returns 400** on gpt-5-class models. Use `max_completion_tokens`.
- **Core Tools picks the `py` launcher default**, not PATH `python` and not the
  venv. This machine's default is 3.13, so the host imported from 3.13 and every
  Azure SDK looked missing. `PY_PYTHON=3.11` (set in `scripts/dev.ps1`) fixes it.
  Install deps with `py -3.11 -m pip install -r requirements.txt`.
- **Two endpoints.** `*.cognitiveservices.azure.com` accepts `api-key`;
  `*.services.ai.azure.com/api/projects/...` is Entra-only and 401s on a key.
  The agents API (A1/A4/A5) is therefore the one thing genuinely blocked.
- **Keys outlive PIM activation.** Rotate before any demo and never commit `.env`.
- **`Microsoft.Communication` is NotRegistered** on the subscription. Register it
  before ACS anything, or `az communication create` fails.

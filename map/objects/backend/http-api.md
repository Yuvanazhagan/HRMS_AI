---
type: object
title: HTTP API (Azure Functions routes)
description: Five anonymous Functions routes for health, mock login, candidates (create sends welcome email) and dashboard stats.
cluster: backend
universe: live
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/backend/src/functions/app.py
---

# HTTP API (Azure Functions routes)

The backend's HTTP surface: an Azure Functions v2 app exposing `/api/health`, `/api/auth/login`, `/api/candidates` (GET/POST), `/api/candidates/{candidate_id}` (GET) and `/api/dashboard/stats` (GET).

## Why this shape

Each endpoint is a plain Python function registered on one `FunctionApp` (`apps/backend/src/functions/app.py:28`); `apps/backend/function_app.py:8` only re-exports `app` because Core Tools needs a top-level `app`. Routes are anonymous (`AuthLevel.ANONYMOUS`) because login is a local mock. The HR dashboard now calls `/api/candidates` through the Next.js rewrite proxy (`apps/frontend/next.config.ts:6,23-30`); candidate-side pages still make no API calls.

## Shape

- `_json(payload, status_code=200)` — JSON response helper (`app.py:31-37`).
- `_send_welcome_email(candidate)` — SMTP send after insert; returns `{status:"sent", to, messageId}` or `{status:"failed", to, error}` (`app.py:40-49`, see [email-notifier](email-notifier.md)).
- `GET /api/health` (`app.py:52-77`) → `{ok, service, version, time, db:{provider,ok}, storage:{provider,ok,error?}}`; 200 when DB ping and storage check pass, else 503.
- `POST /api/auth/login` (`app.py:80-100`) → delegates to `authenticate`; 503 if the candidate repo cannot be built.
- `GET/POST /api/candidates` (`app.py:103-132`) → GET returns `repo.list()` (`:110-111`); POST validates (`:120-122`), 400 `{error, errors}` on failure; inserts (`:124-125`); sends welcome email (`:131`); returns **201 `{...candidate, welcomeEmail}`** (`:132`).
- `GET /api/candidates/{candidate_id}` (`app.py:135-146`) → 404 `{error: "Candidate not found"}` or candidate JSON.
- `GET /api/dashboard/stats` (`app.py:149-155`) → `repo.stats()`.
- Host: Functions v2, extension bundle `[4.*, 5.0.0)` (`apps/backend/host.json:1-18`); deps `azure-functions`, `psycopg`, `azure-storage-blob`, `python-dotenv`, `pytest` (`apps/backend/requirements.txt:1-5`).

Citations: `apps/backend/src/functions/app.py:28-155`, `apps/backend/function_app.py:8`, `apps/frontend/next.config.ts:6-30`

## Connected to

- **owns:** all five route handlers
- **owned-by:** none (root entry `function_app.py` re-exports `app`)
- **joins:** [candidate-domain](candidate-domain.md), [candidate-repository](candidate-repository.md), [auth-mock](auth-mock.md), [runtime-config](runtime-config.md), [storage](storage.md), [email-notifier](email-notifier.md), [ui-hr-screens](../frontend/ui-hr-screens.md) (via Next proxy)
- **looks-like-but-is-not:** `apps/backend/README.md` endpoint table (doc copy, not code); `apps/frontend/app/candidate/*` pages (still mock, no API calls)

## If you change this

- **Hits:** [candidate-create](../../processes/candidate-create.md), [mock-login](../../processes/mock-login.md), [health-check](../../processes/health-check.md); `apps/backend/README.md:25-34`; `start-dev.ps1:176` health URL; `apps/frontend/app/dashboard/page.tsx` (calls `GET/POST /api/candidates`); `apps/frontend/next.config.ts` rewrite.
- **Does not hit:** [database-schema](../data/database-schema.md) (unless a payload field changes); [ui-candidate-screens](../frontend/ui-candidate-screens.md) — still mock and calls nothing; [backend-tests](backend-tests.md) (no HTTP-level tests exist).

## Surfaces

| Surface | Role |
|---|---|
| HR dashboard (`apps/frontend/app/dashboard/page.tsx`) via Next.js `/api` rewrite | reads/writes candidates |
| `start-dev.ps1` (line 176) | reads `GET /api/health` while waiting for startup |
| Manual curl / smoke checks | reads and writes |
| Azure Functions host (`func start`) | hosts on `:7071` |

## See

- Source: [apps/backend/src/functions/app.py](../../../apps/backend/src/functions/app.py)
- Entry: [apps/backend/function_app.py](../../../apps/backend/function_app.py)
- Contract: [apps/backend/README.md](../../../apps/backend/README.md)

---
type: object
title: HTTP API (Azure Functions routes)
description: Five anonymous Functions routes for health, mock login, candidates and dashboard stats.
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

Each endpoint is a plain Python function registered on one `FunctionApp` (`apps/backend/src/functions/app.py:23`); `apps/backend/function_app.py:8` only re-exports `app` because Core Tools needs a top-level `app`. Routes are anonymous (`AuthLevel.ANONYMOUS`) because login is a local mock, and there is no CORS block — the frontend makes no API calls yet and `apps/frontend/next.config.ts` has no `/api` rewrite.

## Shape

- `_json(payload, status_code=200)` — JSON response helper (`app.py:26-32`).
- `GET /api/health` (`app.py:35-60`) → `{ok, service, version, time, db:{provider,ok}, storage:{provider,ok,error?}}`; 200 when DB ping and storage check pass, else 503.
- `POST /api/auth/login` (`app.py:63-83`) → delegates to `authenticate`; 503 if the candidate repo cannot be built (`app.py:72-75`).
- `GET/POST /api/candidates` (`app.py:86-113`) → GET returns `repo.list()` (`app.py:93-94`); POST validates (`app.py:103`), 400 `{error, errors}` on failure, 201 candidate on success (`app.py:113`).
- `GET /api/candidates/{candidate_id}` (`app.py:116-127`) → 404 `{error: "Candidate not found"}` or candidate JSON.
- `GET /api/dashboard/stats` (`app.py:130-136`) → `repo.stats()`.
- Host: Functions v2, extension bundle `[4.*, 5.0.0)` (`apps/backend/host.json:1-18`); deps `azure-functions`, `psycopg`, `azure-storage-blob`, `python-dotenv`, `pytest` (`apps/backend/requirements.txt:1-5`).

Citations: `apps/backend/src/functions/app.py:23-136`, `apps/backend/function_app.py:8`, `apps/backend/host.json:1-18`, `apps/backend/requirements.txt:1-5`

## Connected to

- **owns:** all five route handlers
- **owned-by:** none (root entry `function_app.py` re-exports `app`)
- **joins:** [candidate-domain](candidate-domain.md), [candidate-repository](candidate-repository.md), [auth-mock](auth-mock.md), [runtime-config](runtime-config.md), [storage](storage.md)
- **looks-like-but-is-not:** `apps/backend/README.md` endpoint table (doc copy, not code); the frontend pages (no `fetch` anywhere)

## If you change this

- **Hits:** [candidate-create](../../processes/candidate-create.md) and [mock-login](../../processes/mock-login.md) flows; `apps/backend/README.md:25-34`; `start-dev.ps1:176` health URL; any future frontend API client.
- **Does not hit:** [database-schema](../data/database-schema.md) (unless a payload field changes); [ui-hr-screens](../frontend/ui-hr-screens.md) / [ui-candidate-screens](../frontend/ui-candidate-screens.md) — they are mock and call nothing; [backend-tests](backend-tests.md) (no HTTP-level tests exist).

## Surfaces

| Surface | Role |
|---|---|
| `start-dev.ps1` (line 176) | reads `GET /api/health` while waiting for startup |
| HR / candidate browser UI | none today (zero `fetch` in `apps/frontend/`) |
| Manual curl / smoke checks | reads and writes |
| Azure Functions host (`func start`) | hosts on `:7071` |

## See

- Source: [apps/backend/src/functions/app.py](../../../apps/backend/src/functions/app.py)
- Entry: [apps/backend/function_app.py](../../../apps/backend/function_app.py)
- Contract: [apps/backend/README.md](../../../apps/backend/README.md)

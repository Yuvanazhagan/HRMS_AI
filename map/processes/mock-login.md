---
type: process
title: mock-login
description: POST /api/auth/login accepts HR or existing candidate IDs with any non-empty password.
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
consumes: [../objects/backend/http-api.md, ../objects/backend/auth-mock.md, ../objects/backend/candidate-repository.md]
produces: [../objects/backend/http-api.md]
---

# mock-login

The demo login endpoint: HR identity or an existing candidate TEMP ID, any non-empty password.

## Input → Movement → Output

- **Input:** `POST /api/auth/login` body `{role?: "hr"|"candidate", id, password}` (role defaults to `hr`).
- **Movement:** parse JSON → build repo → `authenticate(repo, role, id, password)` → HR shortcut or candidate lookup via `repo.get`.
- **Output:** 200 `{ok: true, role, id, name[, candidate]}` or 400/404/503 `{ok: false, error}`.

## Why this shape

Replaces Entra ID / Entra External ID for local demo; delegate lookup to the repository so no password store or token code is needed yet.

## Steps

1. `auth_login` parses JSON dict; invalid → 400 (`apps/backend/src/functions/app.py:63-70`).
2. Build candidate repo; failure → 503 (`app.py:72-75`).
3. `authenticate` trims role/id; empty id or password → 400 (`apps/backend/src/services/auth.py:10-17`).
4. Role `hr` → 200 identity (`auth.py:19-20`); role `candidate` → `repo.get(id)` → 404 if missing (`auth.py:22-25`) else 200 with candidate object (`auth.py:26-32`); other role → 400 (`auth.py:34`).
5. Route returns `(status, payload)` via `_json` (`app.py:77-83`).

## If you change this

- **Hits:** `/api/auth/login` responses; auth tests (`apps/backend/tests/test_auth.py:14-38`); future frontend login wiring.
- **Does not hit:** UI login pages (client-side only, no API call), `candidates` writes, storage.

## Surfaces

| Surface | Role |
|---|---|
| Browser login pages (future) / curl | invokes |
| [candidate-repository](../objects/backend/candidate-repository.md) | reads `candidates` for candidate role |

## See

- Objects: [http-api](../objects/backend/http-api.md), [auth-mock](../objects/backend/auth-mock.md), [candidate-repository](../objects/backend/candidate-repository.md)
- Source: [apps/backend/src/services/auth.py](../../apps/backend/src/services/auth.py)

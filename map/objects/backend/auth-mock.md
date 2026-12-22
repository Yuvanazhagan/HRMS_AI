---
type: object
title: Mock authentication
description: authenticate() — demo HR and candidate login that accepts any non-empty password.
cluster: backend
universe: live
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/backend/src/services/auth.py
---

# Mock authentication

`authenticate(repo, role, ident, password)` in `apps/backend/src/services/auth.py` — local/demo login for HR and candidates; any non-empty password is accepted.

## Why this shape

Unblocks UI and workflow demos before Entra ID / Entra External ID exists. It takes only a repo with `.get(candidate_id)`, so the auth unit test uses a 4-line `StubRepo` and never touches Postgres.

## Shape

- `authenticate(repo, *, role, ident, password) -> (status, body)` (`apps/backend/src/services/auth.py:10`); role defaults to `hr`; strips `ident`; missing id or password → 400 (`:12-17`).
- `role == "hr"` → 200 `{ok: True, role: "hr", id, name: "HR / Recruiter"}` (`:19-20`).
- `role == "candidate"` → `repo.get(ident)`; missing → 404 (`:22-25`); found → 200 with `{ok, role, id, name, candidate}` (`:26-32`).
- Any other role → 400 `{ok: False, error: "Unknown role: …"}` (`:34`).

Citations: `apps/backend/src/services/auth.py:10-34`

## Connected to

- **owns:** login decision table
- **owned-by:** none
- **joins:** [http-api](http-api.md) (`POST /api/auth/login`), [candidate-repository](candidate-repository.md) (candidate lookup), [backend-tests](backend-tests.md)
- **looks-like-but-is-not:** the UI login pages — `apps/frontend/app/page.tsx` and `candidate/login/page.tsx` validate only in the browser and never call this service

## If you change this

- **Hits:** [`/api/auth/login`](http-api.md) responses; [backend-tests](backend-tests.md) auth tests; any future frontend login wiring.
- **Does not hit:** [candidate-repository](candidate-repository.md) writes; [database-schema](../data/database-schema.md); the React login forms.

## Surfaces

| Surface | Role |
|---|---|
| [http-api](http-api.md) `auth_login` | reads |
| [backend-tests](backend-tests.md) | reads |

## See

- Source: [apps/backend/src/services/auth.py](../../../apps/backend/src/services/auth.py)

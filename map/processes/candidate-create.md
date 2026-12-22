---
type: process
title: candidate-create
description: POST /api/candidates validates the payload, inserts into candidates and returns 201 candidate JSON with a new TEMP ID.
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
consumes: [../objects/backend/http-api.md, ../objects/backend/candidate-domain.md, ../objects/backend/candidate-repository.md]
produces: [../objects/data/database-schema.md, ../objects/backend/http-api.md]
---

# candidate-create

An HR request creates one candidate row and returns it as JSON.

## Input → Movement → Output

- **Input:** `POST /api/candidates` JSON body (`name`, `mobile`, `email`, `client`, `hiringType`, `position`, optional extended fields).
- **Movement:** build cached repository → parse JSON → `validate_new_candidate` → `PostgresCandidateRepository.create` (TEMP ID, defaults, optional columns) → map row to API JSON.
- **Output:** HTTP 201 with candidate (`id`, `name`, …, `stage: "Candidate Created"`, `status: "Draft"`, timestamps), or 400 with `{error, errors}` / 503.

## Why this shape

Validation is pure and tested; allocation of the `TS-XXXXXXXX` ID and defaults happens inside the repository so the route stays thin; row mapping keeps snake_case columns out of the API.

## Steps

1. `candidates_collection` builds repo via registry; DB unavailable → 503 (`apps/backend/src/functions/app.py:86-91`).
2. POST body parsed as JSON dict; invalid → 400 (`app.py:96-101`).
3. `validate_new_candidate(body)`; errors → 400 `{error: "; ".join(errors), errors}` (`app.py:103-105`, rules in `apps/backend/src/domain/candidates.py:20-38`).
4. `repo.create(body)` (`app.py:108`) → `new_candidate_id()` (`candidates_repo.py:131-159`, ID from `candidates.py:41-43`), insert with defaults `Candidate Created` / `Draft`, optional extended columns, retry on PK collision; mapping in `_row_to_dict` (`candidates_repo.py:40-72`).
5. Return `_json(candidate, 201)` (`app.py:113`); unexpected errors → 500 (`app.py:107-112`).

## If you change this

- **Hits:** `candidates` rows and the response shape; future UI create-candidate call; [backend-tests](../objects/backend/backend-tests.md) domain/repo tests if field rules change.
- **Does not hit:** [auth-mock](../objects/backend/auth-mock.md), [storage](../objects/backend/storage.md), ghost tables, the mock UI form in `apps/frontend`.

## Surfaces

| Surface | Role |
|---|---|
| HR dashboard (future wiring) / curl | invokes |
| [candidate-repository](../objects/backend/candidate-repository.md) + `candidates` table | writes |
| Postgres `:5433` | stores row |

## See

- Objects: [http-api](../objects/backend/http-api.md), [candidate-domain](../objects/backend/candidate-domain.md), [candidate-repository](../objects/backend/candidate-repository.md)
- Source: [apps/backend/src/functions/app.py](../../apps/backend/src/functions/app.py)

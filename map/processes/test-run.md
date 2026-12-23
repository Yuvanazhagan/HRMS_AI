---
type: process
title: test-run
description: pytest suite in apps/backend runs 22 tests; Postgres integration tests auto-skip without a database.
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
consumes: [../objects/backend/backend-tests.md, ../objects/backend/candidate-domain.md, ../objects/backend/auth-mock.md, ../objects/backend/storage.md, ../objects/backend/candidate-repository.md, ../objects/backend/email-notifier.md]
produces: [../objects/backend/backend-tests.md]
---

# test-run

Run the backend pytest suite from `apps/backend/` to verify domain rules, storage, mock auth, welcome email, SMTP sender and the candidate repository.

## Input → Movement → Output

- **Input:** `apps/backend/tests/*` + `apps/backend/src/*` + `apps/backend/.env` (PG_DSN) + Postgres `:5433`.
- **Movement:** `python -m pytest -q` (or `py -3.11 -m pytest -q`) collects 22 tests; repository tests create and delete their own candidate and skip when Postgres is unreachable; email tests use a fake SMTP client (no network).
- **Output:** pass/fail summary (last verified run: 22 passed); exit code 0/1.

## Why this shape

Unit tests (domain, storage, auth, welcome template, SMTP sender) need no services; integration tests double as a live schema smoke check without leaving data behind.

## Steps

1. From `apps/backend/`, run `python -m pytest -q`.
2. Unit files: `test_candidates_domain.py` (5), `test_storage.py` (5), `test_auth.py` (4), `test_welcome.py` (3), `test_email.py` (3, fake SMTP) run offline.
3. `test_candidates_repo.py` builds `PostgresCandidateRepository(get_settings().pg_dsn)` and skips if DSN missing or DB down (`apps/backend/tests/test_candidates_repo.py:14-21`).
4. `test_create_get_list_and_stats` creates a candidate, checks dict fields/list/stats, deletes the row in `finally` (`:39-64`); `test_seed_candidate_exists` asserts `TS-DEMO2345` (`:67-70`).
5. No HTTP route tests and no frontend tests exist (route behaviour is covered by live smoke via the Next proxy / curl).

## If you change this

- **Hits:** confidence in the covered units; Postgres integration expectations (schema + seed); welcome template / SMTP sender expectations.
- **Does not hit:** HTTP handlers, `start-dev.ps1`, `apps/frontend`, `db_init.py`.

## Surfaces

| Surface | Role |
|---|---|
| Developer / agent terminal | runs |
| Postgres `:5433` (only integration tests) | read/write + cleanup |

## See

- Objects: [backend-tests](../objects/backend/backend-tests.md), [candidate-domain](../objects/backend/candidate-domain.md), [auth-mock](../objects/backend/auth-mock.md), [storage](../objects/backend/storage.md), [candidate-repository](../objects/backend/candidate-repository.md), [email-notifier](../objects/backend/email-notifier.md)
- Source: [apps/backend/tests/](../../apps/backend/tests)

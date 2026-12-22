---
type: object
title: Backend tests (pytest)
description: 16 pytest tests over domain validation, local storage, mock auth and the Postgres candidate repository.
cluster: backend
universe: live
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/backend/tests/
---

# Backend tests (pytest)

`apps/backend/tests/` holds 16 pytest tests in four files covering candidate domain rules, local storage, mock auth, and the Postgres candidate repository.

## Why this shape

Pure unit tests run with no cloud; the two repository tests are integration tests that `pytest.skip` when `PG_DSN` is missing or Postgres is unreachable, so `python -m pytest -q` still passes on a fresh machine, and they delete the row they create.

## Shape

- `test_candidates_domain.py` — 5 tests: valid payload, missing fields, bad email/mobile, optional enums, ID format/uniqueness (`apps/backend/tests/test_candidates_domain.py:15-49`).
- `test_storage.py` — 5 tests: put/get/exists, path sanitising, unique keys, traversal/missing rejection, `check()` (`test_storage.py:8-46`).
- `test_auth.py` — 4 tests with an in-file `StubRepo` (`test_auth.py:6-40`): HR login, missing creds, candidate lookup, unknown role.
- `test_candidates_repo.py` — 2 integration tests: create/get/list/stats then delete the row (`test_candidates_repo.py:14-64`); seed candidate `TS-DEMO2345` exists (`:67-70`). Skip guards at `:15-21`.

Citations: `apps/backend/tests/` (test file functions cited above)

## Connected to

- **owns:** automated verification of backend units
- **owned-by:** none
- **joins:** [candidate-domain](candidate-domain.md), [auth-mock](auth-mock.md), [storage](storage.md), [candidate-repository](candidate-repository.md), [seed-data](../data/seed-data.md)
- **looks-like-but-is-not:** no HTTP route tests exist (Functions handlers are not exercised by pytest); no frontend test runner exists.

## If you change this

- **Hits:** the module under test if its contract changes; CI/humans running `python -m pytest -q` from `apps/backend/`.
- **Does not hit:** `apps/frontend/`, `start-dev.ps1`, `db_init.py` (not covered), live Postgres rows (self-cleaning).

## Surfaces

| Surface | Role |
|---|---|
| Developer / agent terminal (`python -m pytest -q` in `apps/backend/`) | runs |
| Local Postgres | read/write only inside the integration tests |

## See

- Source: [apps/backend/tests/](../../../apps/backend/tests)

---
type: object
title: Candidate repository (Postgres)
description: PostgresCandidateRepository — the only code that reads and writes the candidates table.
cluster: backend
universe: live
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/backend/src/adapters/candidates_repo.py
---

# Candidate repository (Postgres)

`PostgresCandidateRepository` — the only code path that selects from, inserts into, and counts the `candidates` table.

## Why this shape

All SQL for candidates sits in one adapter behind four methods, so routes and auth depend on the repository, not psycopg. `_ensure()` fails fast with an actionable message if the schema has not been applied.

## Shape

- `class PostgresCandidateRepository(dsn=None)` (`apps/backend/src/adapters/candidates_repo.py:75-76`); `_ensure()` checks `to_regclass('public.candidates')` and raises `candidates table missing - run python scripts\db_init.py` (`:80-86`).
- Reads: `list()` newest first by `created_at desc, id desc` (`:88-91`); `get(id)` case-insensitive on `upper(id)` (`:93-102`); `stats()` returns `total`, `draft`, `inProgress`, `completed`, `byStage` (`:104-129`).
- Write: `create(payload)` inserts with stage `Candidate Created`, status `Draft`, optional extended columns; retries PK collision up to 5 times (`:131-159`).
- Row mapping: `_row_to_dict` (`:40-72`) returns camelCase JSON (`hiringType`, `createdAt` dd/mm/yyyy, `createdAtIso`, `updatedAt`, `personalInfo`; optional keys only when set); `COLUMN_MAP` (`:12-23`) lists optional API→column names; `_parse_date` (`:26-37`) accepts `YYYY-MM-DD`, `dd/mm/yyyy`, `dd-mm-yyyy`.
- Uses `src.db.connect` (dict rows, 5 s timeout) (`candidates_repo.py:7-8`, `apps/backend/src/db.py:12-21`).

Citations: `apps/backend/src/adapters/candidates_repo.py:12-159`, `apps/backend/src/db.py:12-21`

## Connected to

- **owns:** SQL against `candidates`
- **owned-by:** [runtime-config](runtime-config.md) (`registry.get_candidate_repo`)
- **joins:** [database-schema](../data/database-schema.md) (`candidates` table), [candidate-domain](candidate-domain.md), [http-api](http-api.md)
- **looks-like-but-is-not:** the other 15 tables in `001_init.sql` (no repository code exists for them)

## If you change this

- **Hits:** every candidate API response (`GET/POST /api/candidates`, `GET /api/candidates/{id}`, `GET /api/dashboard/stats`); candidate branch of `auth/login`; [backend-tests](backend-tests.md) integration tests; any future UI reading candidate JSON.
- **Does not hit:** [storage](storage.md); the frontend mock pages; seed SQL unless a column default changes.

## Surfaces

| Surface | Role |
|---|---|
| [http-api](http-api.md) | reads/writes |
| [auth-mock](auth-mock.md) | reads via `repo.get` |
| [backend-tests](backend-tests.md) | reads/writes (creates + deletes its own row) |
| `db_init.py` | writes schema/seed that this class reads |

## See

- Source: [apps/backend/src/adapters/candidates_repo.py](../../../apps/backend/src/adapters/candidates_repo.py)
- DB helper: [apps/backend/src/db.py](../../../apps/backend/src/db.py)

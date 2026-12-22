---
type: object
title: Candidate domain (validation + TEMP ID)
description: Pure-stdlib rules that validate a new candidate payload and mint TS-XXXXXXXX IDs.
cluster: backend
universe: live
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/backend/src/domain/candidates.py
---

# Candidate domain (validation + TEMP ID)

Pure standard-library module that validates a new-candidate payload (`validate_new_candidate`) and generates the candidate's TEMP ID (`new_candidate_id`).

## Why this shape

Validation has no DB or framework imports so it is testable in isolation; the TEMP ID alphabet drops look-alike characters (`0/O`, `1/I`) because HR reads these IDs to candidates.

## Shape

- Constants: `EMAIL_RE`, `MOBILE_RE` (10 digits) (`apps/backend/src/domain/candidates.py:11-12`); `ALPHABET` 32 chars without 0/O/1/I (`:13`); `REQUIRED_FIELDS = ("name","mobile","email","client","hiringType","position")` (`:15`); `EXPERIENCE_LEVELS` — 5 values (`:16`); `SLA_PROFILES` — `STANDARD`, `FAST_TRACK`, `EXPRESS` (`:17`).
- `validate_new_candidate(payload) -> list[str]` (`:20-38`): missing required fields, email format, 10-digit mobile, optional `experienceLevel` and `slaProfile` enums.
- `new_candidate_id()` (`:41-43`): `"TS-" + 8` random alphabet chars (length 11).

Citations: `apps/backend/src/domain/candidates.py:11-43`

## Connected to

- **owns:** validation rules and ID format
- **owned-by:** none
- **joins:** [http-api](http-api.md) (`app.py:20,103`), [candidate-repository](candidate-repository.md) (`candidates_repo.py:9`), [backend-tests](backend-tests.md)
- **looks-like-but-is-not:** the client-side form validation in `apps/frontend/app/dashboard/page.tsx` (separate copy)

## If you change this

- **Hits:** `POST /api/candidates` validation response (`http-api`); new IDs and any existing test expecting `TS-` + 8 chars; seed demo ID `TS-DEMO2345` stays 11 chars.
- **Does not hit:** [database-schema](../data/database-schema.md) columns; [storage](storage.md); the UI mock dashboard validation.

## Surfaces

| Surface | Role |
|---|---|
| `http-api` (`POST /api/candidates`) | reads |
| `candidate-repository.create` | reads `new_candidate_id`, `_parse_date` style inputs already validated |
| [backend-tests](backend-tests.md) | reads |

## See

- Source: [apps/backend/src/domain/candidates.py](../../../apps/backend/src/domain/candidates.py)

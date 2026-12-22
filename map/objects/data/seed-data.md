---
type: object
title: Seed data
description: 001_seed.sql — two clients, config v1 (checklist/approval/SLA/offer), five policies and demo candidate TS-DEMO2345.
cluster: data
universe: live + ghost
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/backend/db/seed/001_seed.sql
---

# Seed data

`apps/backend/db/seed/001_seed.sql` inserts two clients, a published configuration v1, five approved policies, and one demo candidate (`TS-DEMO2345`) so the local dashboard is not empty.

## Why this shape

Idempotent (`on conflict do nothing`) inserts that make a fresh database demo-ready after `db_init.py`. Only the candidate row is consumed by code today; the config and policy payloads are seeded for later plan days and are ghost consumers right now.

## Shape

- `clients` (`apps/backend/db/seed/001_seed.sql:9-11`): `client-a` (Client A, `customer`, Hyderabad) and `techstar` (TechStar Internal, `internal`, Hyderabad).
- `configs` v1 `PUBLISHED` (`:14-102`) for scope `default`, copied to `client-a` (`:104-107`) and `techstar` (`:109-112`). Payload keys: `business_calendar`, `experience_levels`, `checklist`, `document_rules`, `approval_matrix`, `sla_profiles`, `tier_rules`, `sla_stages` (15 stages), `thresholds`, `offer_template`. **No code reads `configs` yet.**
- `policies` (`:115-131`): 5 approved rows — `DOCUMENT_REQUIREMENTS`, `PF_UAN_POLICY`, `OFFER_ACCEPTANCE`, `PRIVACY_DATA_HANDLING`, `SLA_AND_REMINDERS`. **No code reads `policies` yet.**
- Demo candidate (`:134-136`): `TS-DEMO2345`, Priya Raghavan, `Client A` / `Client` / Data Analyst / Hyderabad, stage `Candidate Created`, status `Draft`, `sla_profile STANDARD`, `tier_rule AUTO_STANDARD`, `config_version 1`.
- Records `001_seed` in `schema_migrations` (`:138`).

Citations: `apps/backend/db/seed/001_seed.sql:9-138`

## Connected to

- **owns:** initial rows
- **owned-by:** applied by [db-init-script](db-init-script.md)
- **joins:** [database-schema](database-schema.md), [candidate-repository](../backend/candidate-repository.md) (reads the demo candidate), [backend-tests](../backend/backend-tests.md) (asserts `TS-DEMO2345`)
- **looks-like-but-is-not:** the frontend mock candidates in `apps/frontend/app/dashboard/page.tsx` (in-browser React state, not this row)

## If you change this

- **Hits:** initial `GET /api/candidates` / `GET /api/candidates/TS-DEMO2345` / stats (`total ≥ 1`); `test_seed_candidate_exists` (`test_candidates_repo.py:67-70`); future config/policy consumers (none yet).
- **Does not hit:** `POST /api/candidates` logic; the UI mock dashboard; [storage](../backend/storage.md).

## Surfaces

| Surface | Role |
|---|---|
| [db-init-script](db-init-script.md) | writes rows into Postgres once (`on conflict` makes reruns safe) |
| [candidate-repository](../backend/candidate-repository.md) | reads the demo candidate |
| [backend-tests](../backend/backend-tests.md) | reads |

## See

- Source: [apps/backend/db/seed/001_seed.sql](../../../apps/backend/db/seed/001_seed.sql)

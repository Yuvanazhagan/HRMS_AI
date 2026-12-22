---
type: object
title: Database schema (20 tables)
description: 001_init.sql — candidates is live; clients/configs/policies are seeded; 15 other tables are ghost/planned.
cluster: data
universe: live + ghost
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/backend/db/migrations/001_init.sql
---

# Database schema (20 tables)

`apps/backend/db/migrations/001_init.sql` defines the whole preboarding PostgreSQL schema in 20 tables — but only `candidates` is read or written by application code today.

## Why this shape

The full platform data model (candidate, document versions, extraction, validation, PF declarations, exceptions, fitment, approvals, offers, SLA tasks/events, policies, outbox, events, audit) is defined up front with `create table if not exists`, so later demo days only add code, not migrations. That also means most tables are currently **ghost**: they exist in Postgres with zero code paths.

## Shape

| Table | Line | Universe | Notes |
|---|---|---|---|
| `schema_migrations` | `:8` | live | version tracking by [db-init-script](db-init-script.md) |
| `clients` | `:14` | seeded | 2 rows; not read by code |
| `configs` | `:25` | seeded | versioned JSONB config (`scope`, `version`, `status`, `payload`); not read by code |
| `candidates` | `:41` | **live** | used by [candidate-repository](../backend/candidate-repository.md); indexes `:67-70` |
| `documents` | `:75` | ghost | versioned logical docs, `supersedes_id`, status enum (`:75-92`) |
| `document_files` | `:98` | ghost | blob objects + sha256 |
| `document_index` | `:114` | ghost | duplicate hash index |
| `extractions` | `:122` | ghost | field/value/confidence/provenance |
| `validations` | `:140` | ghost | per-check results |
| `pf_declarations` | `:153` | ghost | consultant/overseas/no-PF declarations |
| `exceptions` | `:164` | ghost | review queue items |
| `fitments` | `:184` | ghost | CTC / bill rate / margin |
| `approvals` | `:201` | ghost | per-level approval rows |
| `offers` | `:222` | ghost | draft → released → accepted/declined |
| `sla_tasks` | `:246` | ghost | per-stage SLA task |
| `sla_events` | `:266` | ghost | 50/75/90/100 reminders, dedupe key |
| `policies` | `:277` | seeded | 5 approved policy rows; not read by code |
| `outbox` | `:294` | ghost | email/sms/in_app queue |
| `events` | `:315` | ghost | append-only workflow log |
| `audit_events` | `:324` | ghost | actor/action/before/after |

Key live-table details: `candidates` columns include `id` (TEMP ID PK), `name`, `mobile`, `email`, `client`, `client_id`, `client_type`, `hiring_type`, `position`, `location`, `stage`, `status`, `experience_level`, `joining_date`, `offer_date`, `urgent_requirement`, `critical_hiring`, `sla_profile`, `tier_rule`, `config_version`, `personal_info jsonb`, timestamps (`apps/backend/db/migrations/001_init.sql:41-65`).

Citations: `apps/backend/db/migrations/001_init.sql:8-337`

## Connected to

- **owns:** every PostgreSQL table and index
- **owned-by:** git migration file; applied by [db-init-script](db-init-script.md)
- **joins:** [candidate-repository](../backend/candidate-repository.md) (`candidates` only), [seed-data](seed-data.md) (inserts clients/configs/policies/candidate), [runtime-config](../backend/runtime-config.md) (`PG_DSN`)
- **looks-like-but-is-not:** [storage](../backend/storage.md) — blob bytes live in `LocalFileStore`/`AzureBlobStore`, not in `document_files` yet

## If you change this

- **Hits:** [candidate-repository](../backend/candidate-repository.md) SQL and `_row_to_dict`; [seed-data](seed-data.md) inserts; [db-init-script](db-init-script.md) (`--force` re-run once applied files change); any future code for ghost tables; [backend-tests](../backend/backend-tests.md) integration tests.
- **Does not hit:** [http-api](../backend/http-api.md) route shapes (unless payload fields change); [storage](../backend/storage.md) adapters; any frontend screen.

## Surfaces

| Surface | Role |
|---|---|
| Postgres on host `:5433` (Docker `hrms-ai-postgres-1`) | storage engine |
| [candidate-repository](../backend/candidate-repository.md) | reads/writes `candidates` |
| [db-init-script](db-init-script.md) | writes DDL + seed |
| Future flows (documents, approvals, offers, SLA, outbox) | none today — ghost |

## See

- Source: [apps/backend/db/migrations/001_init.sql](../../../apps/backend/db/migrations/001_init.sql)

---
type: process
title: candidate-create
description: POST /api/candidates validates the payload, inserts the row, sends the welcome email via SMTP and returns 201 with welcomeEmail status.
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
consumes: [../objects/backend/http-api.md, ../objects/backend/candidate-domain.md, ../objects/backend/candidate-repository.md, ../objects/backend/email-notifier.md]
produces: [../objects/data/database-schema.md, ../objects/backend/http-api.md]
---

# candidate-create

An HR request creates one candidate row, sends the candidate a welcome email, and returns the candidate plus email status.

## Input → Movement → Output

- **Input:** `POST /api/candidates` JSON body (`name`, `mobile`, `email`, `client`, `hiringType`, `position`, optional extended fields) — called by the HR dashboard through the Next.js `/api` proxy.
- **Movement:** build cached repository → parse JSON → `validate_new_candidate` → `PostgresCandidateRepository.create` (TEMP ID + defaults) → `_send_welcome_email` (render template + SMTP send) → map row to API JSON.
- **Output:** HTTP 201 `{...candidate, welcomeEmail: {status: "sent", to, messageId} | {status: "failed", to, error}}`; or 400 `{error, errors}` / 503. The email is captured by Mailpit locally (`http://localhost:8025`) or delivered by a real SMTP relay when `SMTP_*` points to one.

## Why this shape

Validation is pure and tested; ID allocation and defaults live in the repository; the email sender is isolated behind its own service so Mailpit ↔ real SMTP is env-only. Email failure is recorded in `welcomeEmail` but never rolls back candidate creation.

## Steps

1. `candidates_collection` builds repo via registry; DB unavailable → 503 (`apps/backend/src/functions/app.py:103-108`).
2. POST body parsed as JSON dict; invalid → 400 (`app.py:113-118`).
3. `validate_new_candidate(body)`; errors → 400 `{error: "; ".join(errors), errors}` (`app.py:120-122`; rules in `apps/backend/src/domain/candidates.py:20-38`).
4. `repo.create(body)` (`app.py:124-129`) → `new_candidate_id()` + insert with defaults `Candidate Created` / `Draft` (`apps/backend/src/adapters/candidates_repo.py:131-159`, ID from `candidates.py:41-43`); mapping `_row_to_dict` (`candidates_repo.py:40-72`).
5. `_send_welcome_email(candidate)` (`app.py:40-49`) → `build_welcome_email(candidate, settings.portal_url)` (`apps/backend/src/domain/welcome.py:10-33`) → `get_email_sender().send(...)` (`apps/backend/src/services/email.py:36-64`, SMTP settings `apps/backend/src/config.py:48-55`). Failure → `{status:"failed", error}` (`app.py:45-48`).
6. Return `_json({**candidate, "welcomeEmail": welcome}, 201)` (`app.py:131-132`).

## If you change this

- **Hits:** `candidates` rows and the API response shape (`welcomeEmail` block); welcome email content; future UI callers (HR dashboard already calls it); domain/repo/email tests if rules change.
- **Does not hit:** [auth-mock](../objects/backend/auth-mock.md), [storage](../objects/backend/storage.md), ghost tables, the candidate-side mock pages.

## Surfaces

| Surface | Role |
|---|---|
| HR dashboard `apps/frontend/app/dashboard/page.tsx` (via Next `/api` rewrite) / curl | invokes |
| [candidate-repository](../objects/backend/candidate-repository.md) + `candidates` table | writes |
| [email-notifier](../objects/backend/email-notifier.md) + Mailpit/real SMTP | sends mail |
| Postgres `:5433` | stores row |

## See

- Objects: [http-api](../objects/backend/http-api.md), [candidate-domain](../objects/backend/candidate-domain.md), [candidate-repository](../objects/backend/candidate-repository.md), [email-notifier](../objects/backend/email-notifier.md)
- Source: [apps/backend/src/functions/app.py](../../apps/backend/src/functions/app.py)

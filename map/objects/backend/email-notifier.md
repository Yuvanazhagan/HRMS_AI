---
type: object
title: Welcome email (SMTP notifier)
description: SmtpEmailSender + welcome template; sends on POST /api/candidates via SMTP (Mailpit local or a real relay).
cluster: backend
universe: live
status: verified
verified: 2026-12-22
branch: HRMS_YUVAN
entity: apps/backend/src/services/email.py
---

# Welcome email (SMTP notifier)

Sends the candidate welcome email through plain SMTP: `SmtpEmailSender` (`src/services/email.py`), the welcome template (`src/domain/welcome.py`), and `_send_welcome_email` in the create route (`src/functions/app.py:40-49`).

## Why this shape

One Python-stdlib SMTP code path works unchanged for local Mailpit and for a real relay (Gmail/SendGrid) — switching is only env vars in `apps/backend/.env` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_TLS`, `SMTP_SSL`). Mail failure is returned as `welcomeEmail.status = "failed"` and never blocks candidate creation. Azure ACS can replace the sender later behind the same service.

## Shape

- Template: `portal_login_url(portal_url)` → `<portal_url>/candidate/login` (`apps/backend/src/domain/welcome.py:6-7`); `build_welcome_email(candidate, portal_url) -> (subject, body)` (`:10-33`) — subject carries the Candidate ID, body greets first name, shows ID + login link + next steps.
- Sender: `SmtpEmailSender(host, port, username, password, sender, use_tls, use_ssl).send(to, subject, body) -> Message-ID` (`apps/backend/src/services/email.py:16-64`); plain `smtplib.SMTP` by default (`:42-46`), `starttls` when `use_tls` (`SMTP_TLS=true`, e.g. port 587), `login()` only when username is set (`:53-54`), 15 s timeout, always `quit()`.
- Config: `SMTP_HOST` (default `localhost`), `SMTP_PORT` (default `1025`), `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` (default `preboarding@local.test`), `SMTP_TLS`, `SMTP_SSL`, `PORTAL_URL` (`apps/backend/src/config.py:46-55`); cached factory `get_email_sender()` (`apps/backend/src/adapters/registry.py:29-40`).
- Route wiring: `_send_welcome_email(candidate)` returns `{status:"sent", to, messageId}` or `{status:"failed", to, error}` (`apps/backend/src/functions/app.py:40-49`); `POST /api/candidates` returns `201 {...candidate, welcomeEmail}` (`app.py:131-132`).
- Local default is Mailpit from docker compose (`localhost:1025`, UI `http://localhost:8025`) — captures mail but does not deliver to real inboxes. Real SMTP examples (Gmail app password, SendGrid `apikey`) are documented in `apps/backend/.env.example`.
- Tests: `tests/test_welcome.py` (3) and `tests/test_email.py` (3, fake SMTP — no network).

Citations: `apps/backend/src/services/email.py:16-64`, `apps/backend/src/domain/welcome.py:6-33`, `apps/backend/src/functions/app.py:40-49,131-132`, `apps/backend/src/config.py:46-55`

## Connected to

- **owns:** composing and sending candidate welcome emails
- **owned-by:** [runtime-config](runtime-config.md) (`get_email_sender()` from `Settings`)
- **joins:** [http-api](http-api.md) (`POST /api/candidates`), [candidate-create](../../processes/candidate-create.md), [local-services](../dev/local-services.md) (Mailpit container), [backend-tests](backend-tests.md)
- **looks-like-but-is-not:** the `outbox` table in [database-schema](../data/database-schema.md) (schema only; sender does not write it); Azure ACS Email (not built; future option)

## If you change this

- **Hits:** `welcomeEmail` block in `POST /api/candidates` responses; email subject/body in Mailpit or real inbox; `apps/backend/.env.example`; `test_welcome.py` / `test_email.py`.
- **Does not hit:** `candidates` table or [candidate-repository](candidate-repository.md); [storage](storage.md); candidate-side UI pages; `GET /api/candidates`.

## Surfaces

| Surface | Role |
|---|---|
| `POST /api/candidates` (`http-api`) | invokes `_send_welcome_email` after insert |
| Mailpit UI `http://localhost:8025` (local) or real SMTP inbox | receives the message |
| Developer env (`apps/backend/.env` `SMTP_*`) | selects Mailpit vs real SMTP |

## See

- Sender: [apps/backend/src/services/email.py](../../../apps/backend/src/services/email.py)
- Template: [apps/backend/src/domain/welcome.py](../../../apps/backend/src/domain/welcome.py)
- Env template: [apps/backend/.env.example](../../../apps/backend/.env.example)

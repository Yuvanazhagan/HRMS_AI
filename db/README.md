# Database

PostgreSQL Flexible Server schema and migrations.

## First tables

```text
client
candidate
audit_event
```

## Next tables

```text
client_team_map
document
document_version
document_review
approval_matrix
approval_level
approval_instance
offer
notification_event
workflow_event
```

## Rules

- No direct user or UI login to PostgreSQL.
- Application roles: `app_rw`, `app_ro`, `migration`.
- Client/team scope is enforced with row-level security.
- Migrations are forward-only and reviewed before production.

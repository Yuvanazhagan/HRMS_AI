# API / BFF

Owns the HTTP APIs used by the HR Workspace, Recruiter Review, Admin Console and Candidate Portal.

## Planned endpoints

```text
GET  /health
POST /candidates
GET  /candidates/{id}
GET  /candidates/{id}/timeline
GET  /candidates/{id}/documents
POST /candidates/{id}/documents/upload-url
POST /candidates/{id}/submit
GET  /review/queue
GET  /review/{id}
POST /review/{id}/decision
GET  /approvals
POST /approvals/{id}/decision
POST /offers/{candidateId}/draft
POST /offers/{id}/review
POST /offers/{id}/release
POST /offers/{id}/accept
GET  /me
GET  /me/status
```

## Rules

- Validate the Entra token and app role on every request.
- Enforce client/team scope in the API, not in the UI.
- The UI never connects directly to PostgreSQL or to an agent.
- Document views use a short-lived read-only SAS minted by the API.
- Every state change writes an audit event.

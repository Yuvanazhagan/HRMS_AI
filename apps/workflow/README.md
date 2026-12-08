# Workflow and SLA Engine

Azure Durable Functions orchestration for the preboarding lifecycle.

## Responsibilities

- Own candidate state and stage transitions.
- Run validation on Submit.
- Manage review tasks and approval levels.
- Run per-level SLA timers and escalation.
- Publish status for the candidate and HR/AM dashboards.
- Write workflow events and audit rows.

## First orchestration

```text
Submit
  -> validate mandatory fields
  -> call mock ValidateDocument activity
  -> write status
  -> write audit_event
```

The mock activity is replaced by the real orchestrator and validation agent after the data, API and tool layers work end to end.

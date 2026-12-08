# Tool Layer

Typed Azure Functions exposed to the agents through OpenAPI.

This layer is **agent-only**. The UI calls the API/BFF, not the tools.

## Planned tools

```text
doc.classify
doc.quality
doc.extract
doc.match
doc.duplicate_check
doc.store_extraction
pf.normalize
pf.extract_uans
pf.compare
pf.record_declaration
wf.get_state
wf.get_checklist
wf.get_task
wf.request_clarification
wf.create_review_item
wf.escalate
policy.search
policy.get_source
```

## Rules

- Validate the caller identity and tool scope.
- Enforce ACLs before reading or writing data.
- Write only through the workflow/data services.
- Return typed, versioned responses.
- Do not approve, release an offer or write to GreytHR.

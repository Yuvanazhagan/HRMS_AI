# Agents

Azure AI Foundry Agent Service definitions for the preboarding platform.

## Agents

1. **Preboarding Agent Orchestrator** — routes to child agents, passes scope, enforces guardrails, records traces. It does not call tools.
2. **Candidate Assistant Agent** — candidate chat, checklist guidance, status and policy answers.
3. **Document and PF Validation Agent** — classification, quality, extraction, matching, duplicate checks, PF/UAN rules and declarations.

## Approach

- Define prompts, model settings, tool schemas and guardrails in code.
- Version agent definitions in Git.
- Test against a dev Foundry project.
- Publish separate versions for dev, test and production.
- Agents call the Tool Layer; they never access PostgreSQL directly.

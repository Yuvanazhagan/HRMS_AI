# HRMS_AI — TechStar AI Preboarding

Fully Azure AI preboarding platform for TechStar. This repository contains the backend, agent definitions, infrastructure and API contracts.

> **Status:** architecture and design complete; backend skeleton only. UI is deferred.

## Architecture at a glance

- **Two agents only:**
  - Candidate Assistant Agent
  - Document and PF Validation Agent
- **Preboarding Agent Orchestrator** routes to child agents. It does not call tools.
- **Separate Preboarding Tool Layer** — agents call typed tools; the orchestrator does not.
- **Preboarding Workflow and SLA Engine** owns candidate state, stages, timers and approvals.
- **Option A upload:** documents go to Blob Staging first. No agent runs at upload. Validation starts on Submit.
- **Blob Staging → Blob Validated Vault** only after validation passes. Documents are versioned and never overwritten.
- **One common document checklist** across clients. Client affects visibility and approval routing.
- **Approval Matrix** drives approval levels, owners and per-level SLA timers.
- **Offer Service → Offer Review & Release → Candidate Offer.** HR reviews the offer attachment before release.
- **GreytHR Integration Service** receives accepted candidates.
- **No Copilot Studio. No Power Apps. No SharePoint workflow.**

## Repository layout

```text
apps/
  api/          Staff, candidate and admin HTTP APIs
  workflow/     Durable Functions workflow and SLA engine
  tools/        Agent-only typed tool layer
agents/         Orchestrator and child agent definitions
contracts/      OpenAPI contracts
db/             PostgreSQL migrations and seed data
infra/          Bicep/Terraform infrastructure
```

## Target Azure stack

| Layer | Service |
|---|---|
| Frontend (later) | Next.js 15 on Azure Static Web Apps |
| API / BFF | Azure Functions |
| Workflow | Azure Durable Functions |
| Agents | Azure AI Foundry Agent Service |
| Models | Azure OpenAI |
| Document AI | Azure AI Document Intelligence |
| Search | Azure AI Search |
| Data | PostgreSQL Flexible Server |
| Files | Blob Storage — staging and validated vault |
| Messaging | Azure Service Bus |
| Notifications | Azure Communication Services + Azure SignalR |
| Identity | Microsoft Entra ID + Entra External ID |
| Secrets | Azure Key Vault |
| Observability | Application Insights + Log Analytics |

## First backend milestone

```text
POST /candidates
GET  /candidates/{id}
POST /candidates/{id}/documents/upload-url
POST /candidates/{id}/submit
GET  /candidates/{id}/status
```

The first slice uses a **mock validation** step. The real agent and tools are added after the workflow, database and API run end to end.

## Local development

Prerequisites:

- Node.js LTS
- Azure Functions Core Tools
- Docker Desktop
- PostgreSQL 16 container
- Azurite for Blob Storage
- Azure CLI
- Postman or VS Code REST Client

Do not commit `local.settings.json` or `.env`.

## Security rules

- Managed Identity for service-to-service access. No keys in code.
- The UI never connects directly to PostgreSQL or to agents.
- Agents call the Tool Layer; the Tool Layer and Workflow own data access.
- Every state change writes an audit event.
- Validated documents and offers are immutable.
- Dev, test and production use separate resource groups and identities.

## Design source

The architecture diagram and design notes are maintained in the design workspace and will be linked here once copied into the repository.

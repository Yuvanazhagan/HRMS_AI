# Infrastructure

Bicep or Terraform for the Azure environment.

## Dev resources

```text
Resource group: rg-preboarding-dev
PostgreSQL Flexible Server
Blob Storage
Key Vault
Azure Functions
Application Insights
Log Analytics
Service Bus (later)
Azure AI Foundry project (later)
Azure OpenAI (later)
Document Intelligence (later)
Azure AI Search (later)
```

## Rules

- Separate dev, test and production resource groups.
- Managed Identity for service-to-service access.
- Private endpoints for data services before production.
- No secrets in code or pipeline variables.
- Infrastructure changes go through the deployment pipeline.

# Azure feasibility and isolated demonstration

## Status

Bicep compilation is local validation only. No subscription, credentials, quota, resource provider registration, regional availability, deployment or cloud execution has been verified. No resources were provisioned. Public production remains NO-GO.

## Design

[main.bicep](../../deploy/ai-operations/main.bicep) defines one shared Windows Premium v3 App Service plan for agent, MCP and a dedicated Functions app. It includes system-assigned identities, Azure OpenAI, Basic Search, private endpoints and DNS, VNet integration, TLS 1.2, storage, Key Vault, Application Insights and optional monthly budget notifications. Public network access is disabled for the apps and data services. The Functions timer is disabled twice. The agent has OpenAI User, MCP has Search Index Data Reader, and the function has Storage Blob Data Owner for identity-based host storage. Vault access is intentionally unassigned because no application secret is required. OTel exports only explicitly registered sources and metrics.

The template defaults to no model deployment. The operator needs a separate, temporarily authorized indexing identity with Search Service Contributor and Search Index Data Contributor. Use index-scoped data permissions where supported after index creation. Review role propagation and remove temporary access. The private DNS zones assume Azure public cloud. Existing enterprise DNS, address ranges and private endpoint approvals may require changes.

## Prerequisites

An approved Azure subscription and resource group, permission to create resources and role assignments, registered resource providers, available Premium v3 capacity, Search Basic capacity, Azure OpenAI access and model/version quota in the chosen region are required. Confirm model availability and TPM quota before selecting a deployment. The private POS endpoint must be reachable from the integration subnet and present a trusted HTTPS certificate. A private operator access path and approved deployment identity are required. A private DNS resolver or VNet-connected client is needed for the endpoints.

The POS uses interactive session cookies with MFA. A reviewed same-origin private gateway and cookie/domain design are required for a browser demonstration. The current agent refuses non-development startup until durable data-protection and hosting are reviewed. This is a deliberate blocker for production. A private, single-instance development demonstration can be considered only after security approval and with ephemeral keys understood. The approved service identity for scheduled POS reads is still missing.

## Planning estimate

Illustrative USD monthly planning ranges for 730 hours, not a quote. Actual regional prices and usage must be checked before approval.

| Component | Assumption | Monthly USD |
|---|---|---:|
| App Service | One shared P1v3 Windows plan | 150–350 |
| Search | One Basic replica and partition | 70–150 |
| Private Link | Seven endpoints and modest traffic | 40–80 |
| Storage | Small LRS account | 1–10 |
| Key Vault and DNS | Low request volume | 2–20 |
| Insights | Low-volume telemetry | 5–50 |
| OpenAI | No provisioned throughput, light token use | 0–30 |
| Total | Excludes POS hosting, taxes, substantial egress and support | 268–690 |

The Functions app shares the plan and can add load. Budget alerts do not cap spending. The optional budget defaults to USD 700 and requires an email address. Prices and availability vary. Use the [Azure pricing calculator](https://azure.microsoft.com/pricing/calculator/), [App Service pricing](https://azure.microsoft.com/pricing/details/app-service/windows/), [Search pricing](https://azure.microsoft.com/pricing/details/search/), [OpenAI pricing](https://azure.microsoft.com/pricing/details/azure-openai/), and [Private Link pricing](https://azure.microsoft.com/pricing/details/private-link/). Check [model quota](https://learn.microsoft.com/azure/ai-services/openai/quotas-limits) and [Functions identity storage requirements](https://learn.microsoft.com/azure/azure-functions/functions-bindings-timer).

## Validation and approval

```powershell
bicep build deploy/ai-operations/main.bicep
```

Compilation has been verified with Bicep 0.50.24. Azure validation, what-if and deployment have not been performed. After explicit approval, an authorized operator can run resource-group deployment validation and what-if with the intended prefix, location, POS URL and budget email. Review estimated cost, policies, role assignments, network reachability and model quota before any deployment. Do not enable the timer. Publish the two web projects and Functions package through the approved private deployment path. Index the corpus with the temporary operator identity, then test Search citations and a limited Azure model evaluation using synthetic data. Enable cloud business-data processing only after review. Record actual tokens, latency, evidence and failures separately.

## Teardown

After an approved isolated demonstration, inventory the dedicated resource group and confirm it contains only demonstration resources. An authorized operator can delete that resource group using `az group delete --name <dedicated-demo-group>`. This is destructive. Confirm deletion and inspect Cost Management for lingering charges. Key Vault soft deletion and purge protection retain the vault for its configured retention period. Do not purge it or delete shared DNS or networking resources without separate approval.

## Minimal isolated verification

The full private App Service, Functions and POS stack is unnecessary for a Search and inference smoke test. An approved isolated Search service with a populated fictional index and an Azure OpenAI model deployment are sufficient for the [smoke utility](../../tests/azure-smoke/Program.cs). The operator needs Search Index Data Reader and Cognitive Services OpenAI User. Index creation additionally needs Search Service Contributor and Search Index Data Contributor. Use an approved private network path and a managed identity or explicitly authorized Azure CLI identity. The CLI identity verifies service access for that operator, not the application identity.

With explicit approval for billable queries, configure `Policy__Endpoint`, `Policy__Index`, `AzureOpenAI__Endpoint` and `AzureOpenAI__Deployment`. Set `Policy__UseAzureCliCredential=true` only for an approved CLI identity. Index the bundled fictional corpus using the indexing command in the [setup guide](README.md), then run:

```powershell
dotnet run --project tests/azure-smoke -- --approve-cloud-queries
```

This utility checks the returned policy against the bundled corpus before sending it to the model. It prints only verification status and provider-reported usage. It does not provision resources or test POS authorization, application managed identity, streaming or Functions.

For planning, a single Basic Search service may be the main fixed charge. At an illustrative USD 0.10 per hour, two hours would be USD 0.20 plus model tokens, networking and taxes. Private endpoints and DNS may add fixed hourly charges. Confirm actual regional rates in the calculator before approval. The larger private-stack estimate above remains applicable to the full template. No resources or queries were executed.

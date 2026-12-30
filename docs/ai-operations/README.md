# MerchantOS AI Operations Agent

A read-only Angular and ASP.NET Core operations workspace demonstrating Microsoft Agent Framework, MCP, policy retrieval and controlled monitoring. The POS remains authoritative for business data and identity. Public production remains **NO-GO**.

## Architecture

```mermaid
flowchart LR
  UI[Angular console] --> A[Agent API]
  A -->|MFA session verification| P[POS API]
  A -->|real MCP HTTP| M[Business MCP]
  M -->|independent authorization and GETs| P
  P --> DB[(PostgreSQL)]
  A --> F[Agent Framework]
  F -. opt-in managed identity .-> O[Azure OpenAI]
  M --> S[Policy search adapter]
  S --> L[Local corpus]
  S -. managed identity .-> Z[Azure AI Search]
  T[Functions timer, disabled] --> C[Monitor core]
  C --> I[Approved POS identity required]
  C --> B[Blob state and history]
```

The deterministic chat provider exercises the real framework tool loop. The Azure provider is compiled and opt-in. No live cloud inference or Search execution has been verified. The MCP server exposes eight bounded read tools. Every tool revalidates the native Administrator MFA session. The agent has no database access or business write tools. Session cookies are forwarded only to configured trusted services. The browser uses native POS authentication through an allowlisted relay and a separate antiforgery token for agent requests.

## Local setup

Install .NET 10, Node 24 and npm. Prepare a disposable POS database and an MFA-enrolled Administrator using the [authentication](../authentication.md) and [MFA](../mfa-recovery.md) runbooks. Start the existing POS on loopback port 5080 with its normal development configuration.

```powershell
dotnet build services/merchant-agent
dotnet build services/merchant-monitor
npm ci --prefix apps/operations-console
```

Start these in separate PowerShell terminals.

```powershell
$env:ASPNETCORE_ENVIRONMENT='Development'
$env:ASPNETCORE_URLS='http://127.0.0.1:5093'
$env:Pos__Url='http://127.0.0.1:5080/'
dotnet run --project services/merchant-business-mcp --no-launch-profile
```

```powershell
$env:ASPNETCORE_ENVIRONMENT='Development'
$env:ASPNETCORE_URLS='http://127.0.0.1:5092'
$env:Pos__Url='http://127.0.0.1:5080/'
$env:Mcp__Url='http://127.0.0.1:5093/mcp'
$env:Agent__Mode='deterministic'
dotnet run --project services/merchant-agent --no-launch-profile
```

```powershell
npm start --prefix apps/operations-console
```

Open http://127.0.0.1:4201 and complete native MFA. Choose Sales performance, Inventory exceptions or Order investigation. Policy review gathers current inventory, weekly sales and cited fictional policy sections. Review the facts, policy text and assumptions in Findings. Activity history is scoped to the verified operator and lives in process memory. Cancel request aborts the stream. The catalog is capped at 50 products, so results may be incomplete for larger stores.

## Retrieval

The embedded [fictional corpus](../../services/merchant-business-mcp/Policies/retail-v1.json) includes an obsolete version. Ingestion splits sections into bounded chunks with document ID, version, effective date, section ID and roles. Local keyword ranking is deterministic and development-only. Azure uses keyword search with a server-controlled current-version and role filter. Retrieved content is treated as untrusted data, with a conservative instruction-pattern quarantine and version-conflict check. Curate policy sources before indexing. Pattern checks cannot detect every malicious instruction, and a top-five result set cannot prove that no conflicting document exists elsewhere.

The Azure indexing command is explicit and never runs during startup. In an approved private environment with an Azure CLI login and index-management and data-contributor permissions, set `ASPNETCORE_ENVIRONMENT=Development`, `Policy__UseAzureCliCredential=true` and `Policy__Endpoint` to the HTTPS Search endpoint, then run `dotnet run --project services/merchant-business-mcp -- --index-policies`. The default runtime uses managed identity with Search Index Data Reader. Use a fresh versioned index name via `Policy__Index` when changing the corpus. Index uploads do not delete old documents. Set `Policy__Mode=azure` for retrieval. No Azure result has been recorded.

## Monitoring

[InventoryMonitor](../../services/merchant-monitor-core/InventoryMonitor.cs) evaluates a complete read-only stock snapshot, deduplicates active exceptions, records bounded history and uses conditional writes. Transient source failures retry at most three times. The [Functions timer](../../services/merchant-monitor/InventoryTimer.cs) runs every 15 minutes when enabled. Its deterministic Agent Framework summarizer produces review guidance. Alerts are durable state entries, with no external notification channel. The registered source rejects all protected reads until an approved read-only POS identity adapter exists. Both the timer and application switch are disabled in infrastructure. Do not substitute an Administrator cookie or shared credentials.

## Verification

```powershell
dotnet test tests/agent-unit
node --test tests/agent-integration/protocol.test.mjs
npm test --prefix apps/operations-console
npm run build --prefix apps/operations-console
npm ci
npx playwright install chromium
node tests/agent-e2e/run.mjs
bicep build deploy/ai-operations/main.bicep
```

The protocol suite uses real MCP hosts with fixture POS and deterministic model execution. The browser suite uses the same fixture. The live POS test requires a new absolute disposable directory, PostgreSQL binaries, and explicit `MERCHANTOS_ALLOW_DISPOSABLE_TESTS=true`. Build the POS in Release and the agent in Debug, set `PG_BIN` and `MERCHANTOS_TEST_DIR`, then run `node tests/agent-integration/live-pos.mjs`. It starts and stops a disposable loopback cluster and retains its data directory. Never use existing data.

See [evaluation results](evaluation-results.json), [requirement evidence](evidence-matrix.md), [Azure feasibility and deployment](azure.md), and [recruiter overview](overview.md). The versioned dataset is [cases.v1.json](../../tests/agent-evaluation/cases.v1.json). Set `EVAL_REPORT` to an absolute output path when running the protocol suite to record redacted tool traces and timing. The Azure adapter records provider-reported token usage when available. Token usage is unavailable for the deterministic provider.

## Screenshots

Actual Playwright captures use fictional fixture data.

- [Desktop policy review](screenshots/policy-desktop.png) and [mobile policy review](screenshots/policy-mobile.png)
- [Desktop sales](screenshots/sales-desktop.png) and [mobile sales](screenshots/sales-mobile.png)

## Limitations

The agent rejects non-development startup pending durable data-protection and hosting review. The cloud adapter projects canonical intent and aliases identifiers before model calls, which limits free-form questions. Cloud data processing requires explicit opt-in. Streaming revalidates the session before draft chunks and final results. Policy conflict detection covers retrieved versions only. Monitoring requires a complete stock snapshot and a reviewed service identity. No procurement, inventory mutation, public deployment or automatic merge is authorized.

Run the database-dependent POS regression tests during the disposable integration check by setting `MERCHANTOS_VERIFY_STOREFRONT_TESTS=true`. Build `services/merchant-api.Tests` in Release first. This flag uses only the fresh cluster created by the integration runner.

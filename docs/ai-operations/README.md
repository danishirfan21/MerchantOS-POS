# MerchantOS AI Operations Agent — first vertical slice

## Baseline and scope

Starting revision: `b3108ff3b5aef673faa88cfae3af02529e0753fa`.
Branch: `feature/merchantos-ai-operations`, created from fetched `origin/main`.
The original local `main` remains at `7e73c87`. Its working tree was clean before the branch switch.

GitHub reports POS PRs 1–11 and Admin PRs 1–11 merged. POS PR 9 merged M10, PR 10 added the customer-safe catalog, and PR 11 updated the runtime and dependency gate inputs. Historical candidate language in project status and readiness documents predates those merges. The public-production NO-GO remains in force.

The fetched POS main revision reported successful [integration](https://github.com/danishirfan21/MerchantOS-POS/actions/runs/43572001744), [container/dependency](https://github.com/danishirfan21/MerchantOS-POS/actions/runs/43572001658) and [security operations](https://github.com/danishirfan21/MerchantOS-POS/actions/runs/43572001761) workflows. Admin's `.github/workflows/verify.yml` pins POS `39e0c36f405e808f03ec14978da95c33cceddb7b`. Admin PR 11 head reported successful [verification](https://github.com/danishirfan21/MerchantOS-Admin/actions/runs/41381874571), [HTTPS recovery](https://github.com/danishirfan21/MerchantOS-Admin/actions/runs/41381874473) and [dependency evidence](https://github.com/danishirfan21/MerchantOS-Admin/actions/runs/41381874445). These results apply to their recorded revisions. Admin was not modified.

This slice covers milestones 1–4. Policy RAG, scheduled monitoring, Azure infrastructure and the full evaluation program remain future work. There are no agent write tools.

## Architecture

```mermaid
flowchart LR
  UI[Angular operations console] -->|same-origin session and CSRF| A[ASP.NET agent API]
  A -->|validate MFA session| P[POS API]
  A -->|MCP Streamable HTTP| M[Business MCP server]
  M -->|revalidate session, bounded GETs| P
  P --> DB[(PostgreSQL)]
  A --> F[Microsoft Agent Framework]
  F -. opt-in .-> Z[Azure OpenAI]
  F --> T[Typed tool wrappers]
  T --> M
```

The console lives in `apps/operations-console/`. The agent and MCP hosts live in `services/merchant-agent/` and `services/merchant-business-mcp/`. The agent discovers the seven expected tools over the real MCP HTTP protocol. Its deterministic fixture chat client selects tools through the same Agent Framework invocation loop used by the Azure adapter. Azure mode uses the framework's model-driven tool invocation and streaming path.

Sales use the POS reporting snapshot, including Asia/Riyadh periods and integer halalas. Inventory review uses current catalog stock and `Inventory:LowStockThreshold` (default 5). Recommendations are review suggestions only. Order investigation searches the historical report and retrieves a persisted receipt. The deterministic adapter searches the current month unless an order number is supplied. Catalog results are capped at 50; a larger deployment needs server-side paging and complete exception queries.

## Security boundary

- POS remains the authority for identity and permissions. Both hosts validate the forwarded POS session using `/api/auth/me` and require Administrator plus verified MFA. POS revalidates durable sessions on each request.
- The console's restricted authentication relay forwards only allowlisted native POS authentication routes. POS validates its own antiforgery token. The agent separately validates its antiforgery token for analysis requests.
- The agent forwards only the named POS cookies to configured trusted endpoints. Redirects and automatic cookie storage are disabled. No database credentials are available to either new service.
- MCP tools accept bounded arguments and fixed API paths. Requests have cancellation, timeouts, a six-call budget and correlation identifiers. No arbitrary SQL, URLs or mutations are available.
- Activity history is scoped by verified user ID and bounded to 50 entries per user and 100 users per process. It is in-memory and resets on restart. Conversation context carries prior tool categories only.
- Development uses ephemeral agent antiforgery keys and permits HTTP only for loopback requests. The agent refuses non-development startup pending a reviewed durable key, ingress, delegated identity and operations design. HTTPS is required outside the loopback exception. Public production remains NO-GO.
- Telemetry records run outcome, duration, tool names and correlation IDs without prompts or response bodies. The Azure path is disabled by default and requires explicit `AzureOpenAI:AllowBusinessData=true`. Model tool results use a restricted projection and aliases for identifiers and names. Cloud use still requires a privacy review of user-entered questions and aggregate business data.

## Local setup

Install .NET 10 SDK, Node 24 and npm. Prepare a disposable POS PostgreSQL database and an MFA-enrolled Administrator using the existing [authentication runbook](../authentication.md) and [MFA runbook](../mfa-recovery.md). Keep credentials outside the repository. Start the POS with its normal development-only loopback configuration on port 5080.

Build and install

```powershell
dotnet build services/merchant-agent
npm ci --prefix apps/operations-console
```

Start each service in a separate terminal. Use the existing POS configuration for its database connection.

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

Open http://127.0.0.1:4201. Sign in with the native Administrator account and complete MFA. Select Sales performance, run the analysis and inspect the period, chart and source. Repeat for Inventory exceptions and Order investigation. Open Activity history to inspect tool names and correlation identifiers. Cancel an in-flight request or start a new session as needed.

## Azure integration status

The code compiles against Microsoft Agent Framework `Microsoft.Agents.AI.OpenAI` 1.29.0, Azure.AI.OpenAI 2.1.0, Azure.Identity 1.17.1 and C# MCP 2.5.0. The Azure mode uses a managed identity, HTTPS endpoint and deployment name. No cloud inference, resource provisioning or deployment was performed. Azure mode requires `Agent__Mode=azure`, `AzureOpenAI__Endpoint`, `AzureOpenAI__Deployment` and explicit data-processing opt-in in a reviewed environment. No credentials are committed.

Cloud model quota, RBAC, endpoint availability, data handling, durable keys and production hosting remain unverified. The development-only startup guard deliberately prevents a production deployment. See [Microsoft's provider guidance](https://learn.microsoft.com/en-us/agent-framework/integrations/by-component/model-providers/azure-openai) and the [MCP SDK](https://github.com/modelcontextprotocol/csharp-sdk).

## Verification

```powershell
dotnet build services/merchant-agent
dotnet test tests/agent-unit
node --test tests/agent-integration/protocol.test.mjs
npm test --prefix apps/operations-console
npm run build --prefix apps/operations-console
npm ci
npx playwright install chromium
node tests/agent-e2e/run.mjs
```

The protocol and browser tests use an isolated POS fixture. The browser runner starts the real agent and MCP hosts and captures fixture-backed screens. For a real disposable PostgreSQL/POS check, first build `services/merchant-api` in Release and `services/merchant-agent` in Debug. Supply `PG_BIN`, a **new absolute** `MERCHANTOS_TEST_DIR` with an existing parent, and `MERCHANTOS_ALLOW_DISPOSABLE_TESTS=true`. Run `node tests/agent-integration/live-pos.mjs`. The script creates a fresh loopback-only cluster on port 15433, provisions disposable native accounts, completes MFA, performs one simulated cashier checkout, checks the three workflows, verifies cashier denial and replays a revoked session. It stops the cluster and removes its temporary secret files. The stopped database directory is retained for inspection. Never point the script at existing data.

### Executed locally

| Check | Result |
|---|---|
| POS .NET tests | 109 passed, 2 skipped |
| POS Angular build and Vitest | Build passed, 22 passed |
| Agent/MCP .NET builds | Passed, zero warnings |
| Agent .NET unit tests | 6 passed |
| MCP protocol integration | 6 passed |
| Console Angular build and tests | Build passed, 2 passed |
| Playwright desktop/mobile | 4 passed against fixture |
| Real POS/PostgreSQL 16 + MFA | Passed all three workflows, financial comparison, cashier denial and revoked-session replay |
| New console dependency audit | 0 vulnerabilities after Angular 22.3.2 update |
| Agent NuGet vulnerability check | No vulnerable packages reported |
| Azure inference | Not executed |
| New GitHub Actions workflow | Added, not yet run remotely |
| Existing full POS/Admin live CI | Baseline remote evidence inspected; full suites not rerun locally |

The initial Windows PostgreSQL seed attempt used the platform's non-UTF-8 client encoding. The successful live check initializes UTF-8 and sets `PGCLIENTENCODING=UTF8`.

### Screenshots

[Desktop sales analysis](screenshots/sales-desktop.png) and [mobile sales analysis](screenshots/sales-mobile.png) are actual Playwright captures using fictional fixture data and the deterministic adapter. They do not show Azure inference.

## Role requirement evidence

| Requirement | Source / evidence |
|---|---|
| Angular / TypeScript | `apps/operations-console/src/app/operations.component.ts`, template, `business-results.spec.ts` |
| ASP.NET Core / C# | `services/merchant-agent/Program.cs`, `Orchestrator.cs`, `tests/agent-unit/` |
| Microsoft Agent Framework | `Orchestrator.cs`, `FixtureChatClient.cs`; local framework execution and compiled Azure path |
| MCP and tool calling | `services/merchant-business-mcp/BusinessTools.cs`, `tests/agent-integration/protocol.test.mjs` |
| Multi-step orchestration | Historical order search followed by receipt retrieval; live POS integration check |
| Azure OpenAI | Compiled opt-in adapter in `Orchestrator.cs`; live inference pending |
| Security | `PosGateway.cs`, POS native MFA/session validation, CSRF tests and live replay check |
| Monitoring | `AgentTelemetry.cs`, scoped activity history and correlation identifiers |
| CI | `.github/workflows/ai-operations.yml`; remote execution pending |
| RAG / Azure AI Search | Deferred to milestone 5 |
| Functions / Azure hosting | Deferred to milestone 6 |
| Evaluation program | Deferred to milestone 7; current deterministic regression checks provide initial coverage |

## Remaining work

Review the first slice before continuing. The next proposed milestone is policy retrieval with approved documents, access filters, versioning, citations and adversarial tests. Cloud inference and streaming need authorized Azure verification. Production hosting, persistent audit storage, distributed conversation state and enterprise identity integration require separate review. No public deployment or inventory write capability is approved.

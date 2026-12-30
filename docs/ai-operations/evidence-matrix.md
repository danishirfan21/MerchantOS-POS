# Systems Limited requirement evidence

Results below describe local execution on the feature branch. The Systems Limited opportunity is the target role. These are project evidence mappings, not a claim of employer assessment.

| Requirement | Source paths | Verification |
|---|---|---|
| Angular and TypeScript | `apps/operations-console/src/app/operations.component.ts`, `operations.component.html`, `business-results.spec.ts` | 2 console tests, production build, 6 browser tests across desktop and mobile |
| ASP.NET Core and C# | `services/merchant-agent/Program.cs`, `Orchestrator.cs` | Compiled and exercised by protocol and live POS tests |
| Microsoft Agent Framework | `services/merchant-agent/FixtureChatClient.cs`, `Orchestrator.cs` | Deterministic provider invokes real framework tools. Azure adapter compiled only |
| MCP | `services/merchant-business-mcp/BusinessTools.cs`, `PosGateway.cs` | 20 protocol tests with actual MCP hosts and fixture POS |
| Multi-step investigations | `services/merchant-agent/FixtureChatClient.cs`, `tests/agent-integration/live-pos.mjs` | Live POS order search and receipt lookup, inventory, sales and policy workflow passed |
| RAG and Azure AI Search | `services/merchant-business-mcp/PolicySearch.cs`, `Policies/retail-v1.json` | Local retrieval, conflict, obsolete, unauthorized and injection checks passed. Azure execution unverified |
| Azure OpenAI | `services/merchant-agent/Orchestrator.cs` | Managed identity integration compiled. Live inference unverified |
| Functions and monitoring | `services/merchant-monitor/InventoryTimer.cs`, `services/merchant-monitor-core/InventoryMonitor.cs` | Functions build passed, deterministic retry, failure and deduplication unit tests passed. Host execution unverified |
| Identity and security | `services/merchant-business-mcp/PosGateway.cs`, `services/merchant-agent/Program.cs`, `tests/agent-integration/live-pos.mjs` | Live MFA, cashier denial and revoked-session replay passed. CSRF, timeout and isolation protocol tests passed |
| Observability | `services/merchant-agent/AgentTelemetry.cs`, `services/merchant-monitor-core/InventoryMonitor.cs` | Local correlation IDs, redacted traces and compiled OTel exporters. Azure ingestion unverified |
| Infrastructure | `deploy/ai-operations/main.bicep` | Bicep 0.50.24 compiled locally. No deployment or Azure validation |
| Evaluation and delivery | `tests/agent-evaluation/cases.v1.json`, `tests/agent-unit/PolicyMonitorTests.cs`, `.github/workflows/ai-operations.yml` | 15 .NET unit tests passed. CI definition extended, remote run absent |

## Evidence categories

1. Deterministic unit tests — 15 passed.
2. Real MCP protocol integration — 20 passed with fixture POS and deterministic model.
3. Live POS/PostgreSQL — four workflows passed with native MFA, cashier denial, financial comparison and revoked-session replay.
4. Browser end-to-end — six passed with fixture POS across desktop and mobile.
5. Live-model evaluations — not executed. No token usage measured.
6. Verified Azure service execution — none. Bicep compilation is local only.

Existing POS regression checks passed 109 .NET tests with two skipped and 22 Angular tests. The POS and operations console builds passed. Console npm audit reported zero vulnerabilities at the configured threshold.

## Evaluation metrics

[Results](evaluation-results.json) contain eight deterministic protocol cases, tool names, opaque correlation IDs and measured latency. Tool selection passed 8/8, the checked argument passed 1/1, grounded checks passed 6/6 and citation checks passed 3/3. These checks are fixture-based and do not measure live-model quality. The Azure adapter records provider-reported token usage when available. The deterministic provider does not report tokens. The dataset maps security and failure cases to the unit and protocol suites.

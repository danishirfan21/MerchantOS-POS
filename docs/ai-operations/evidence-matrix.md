# Systems Limited requirement evidence

The opportunity informs this mapping. The evidence demonstrates project capabilities and does not represent an employer assessment.

| Requirement | Source | Verification |
|---|---|---|
| Angular and TypeScript | [Component](../../apps/operations-console/src/app/operations.component.ts), [template](../../apps/operations-console/src/app/operations.component.html), [unit tests](../../apps/operations-console/src/app/business-results.spec.ts) | 2 console tests, production build, 6 browser tests |
| ASP.NET Core and C# | [API](../../services/merchant-agent/Program.cs), [orchestration](../../services/merchant-agent/Orchestrator.cs) | Compiled, MCP and live POS tests |
| Microsoft Agent Framework | [Fixture provider](../../services/merchant-agent/FixtureChatClient.cs), [contract probe](../../services/merchant-agent/ModelContractChatClient.cs) | Real framework loop and model-facing wrappers tested offline |
| MCP | [Tools](../../services/merchant-business-mcp/BusinessTools.cs), [protocol tests](../../tests/agent-integration/protocol.test.mjs) | Real HTTP discovery and invocation |
| Multi-step investigation | [Orchestration](../../services/merchant-agent/Orchestrator.cs), [live POS test](../../tests/agent-integration/live-pos.mjs) | Inventory, sales and policy workflow passed locally |
| RAG and Search | [Search adapter](../../services/merchant-business-mcp/PolicySearch.cs), [fictional corpus](../../services/merchant-business-mcp/Policies/retail-v1.json) | Local retrieval, version conflict, obsolete and injection checks passed. Azure unverified |
| Azure OpenAI | [Adapter](../../services/merchant-agent/Orchestrator.cs), [usage tracker](../../services/merchant-agent/UsageTrackingChatClient.cs), [smoke utility](../../tests/azure-smoke/Program.cs) | Compiled and offline contract tested. Live inference unverified |
| Functions | [Timer](../../services/merchant-monitor/InventoryTimer.cs), [monitor core](../../services/merchant-monitor-core/InventoryMonitor.cs) | Compiled, retry and deduplication unit tests passed. Host execution unverified |
| Identity and security | [POS gateway](../../services/merchant-business-mcp/PosGateway.cs), [API](../../services/merchant-agent/Program.cs), [live test](../../tests/agent-integration/live-pos.mjs) | Native MFA, cashier denial, revocation, CSRF and isolation tests |
| Observability | [Telemetry](../../services/merchant-agent/AgentTelemetry.cs), [redacted traces](evaluation-results.json) | Local correlation and latency recorded. Azure ingestion unverified |
| Infrastructure | [Bicep](../../deploy/ai-operations/main.bicep), [readiness](azure.md) | Local Bicep compilation. No cloud deployment |
| Evaluation and CI | [Cases](../../tests/agent-evaluation/cases.v1.json), [independent reference](../../tests/agent-evaluation/pos-reference.v1.json), [unit tests](../../tests/agent-unit/PolicyMonitorTests.cs), [workflow](../../.github/workflows/ai-operations.yml) | Results below |

## Evidence categories

1. Deterministic .NET unit tests — 15 passed.
2. Real MCP protocol integration — 21 passed with fixture POS and deterministic providers, including the model-wrapper contract probe.
3. Live POS/PostgreSQL — four workflows passed with native MFA, cashier denial, financial comparison and revoked-session replay.
4. Browser end-to-end — six passed with fixture POS across desktop and mobile.
5. Live-model evaluations — not executed. No live token usage measured.
6. Verified Azure service execution — none. Bicep compilation and SDK builds are local only.

Existing POS regressions passed 109 .NET tests with two database-dependent tests skipped in the default run. A second run against disposable PostgreSQL passed all 111 .NET tests with zero skipped. The POS Angular suite passed 22 tests. Both Angular builds passed. The [audit](audit.md) records the limits of these results.

## Evaluation metrics

[Results](evaluation-results.json) cover eight question scenarios. Tool selection passed 8/8, the observed POS argument passed 1/1, grounded checks passed 6/6 and citation checks passed 3/3. The report includes per-scenario latency and redacted tool sequences. The independent reference fixture supplies financial arithmetic, inventory expectations and citations. These are deterministic checks and cannot establish live-model quality. Token usage is unavailable for the deterministic provider. The versioned dataset also maps security and failure cases to the named unit and protocol tests.

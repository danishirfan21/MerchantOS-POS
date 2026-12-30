# Final engineering audit

## Findings and corrections

- The deterministic provider previously exercised a separate set of wrappers. The development-only model-contract probe now runs the same typed wrappers and projection used by Azure mode over real MCP. It checks identifier alias round-tripping and policy text and citation projection. This does not establish live model behavior.
- Financial expectations now come from an independently maintained [POS reference fixture](../../tests/agent-evaluation/pos-reference.v1.json), using integer halalas, discount and VAT arithmetic. The argument check observes the actual POS request. Scenario failures are recorded in metric denominators.
- The isolated [Azure smoke utility](../../tests/azure-smoke/Program.cs) compiles and requires explicit query-cost approval. It checks Search and model inference with bundled fictional policy content. It has not been run against Azure.
- Blob monitoring disables redirects for bearer-authenticated requests. Protected scheduled reads remain blocked by the unapproved identity adapter and disabled timer settings.
- The [verification checkpoint](verification.md) records the earlier tool-failure, session revalidation, audit-field and dependency corrections.

## Security review

Both services verify native Administrator MFA and recheck the POS session. The agent validates CSRF for analysis and the POS validates CSRF for authentication relay operations. Activity is keyed by verified user ID. MCP tools accept bounded arguments and fixed read paths. Session material stays in the trusted HTTP boundary. Cloud prompts use canonical intents and opaque identifiers. Policy text is curated and screened for common instruction patterns. This screening cannot detect all adversarial text.

Tool calls have a per-run budget and cancellation token. HTTP requests and the overall run have deadlines. The streaming path revalidates sessions before drafts and final results. Tool failures fail the request. The timer cannot access POS data until a reviewed service identity is implemented. No secrets are required in source or CI artifacts.

## Limits

The cloud model can still generate unsupported claims or choose unsuitable tools. The offline contract probe cannot validate model quality, provider behavior or Azure RBAC. Policy conflict detection covers returned versions only. The catalog limit is 50 items. Activity state is process-local. Production startup is blocked pending durable data protection and identity design. Public production remains NO-GO.

## Local verification notes

The existing POS suite reports two skipped tests, `RealDatabasePricesAndStockMatchAndNothingIsMutated` and `UnreachableDatabaseGivesSanitized503`, because `STOREFRONT_TEST_DB` was unset. The separate disposable POS/PostgreSQL run enabled STOREFRONT_TEST_DB and passed all 111 tests with zero skips.

The security-gate unit suite initially failed on Windows because the gate hashes the CRLF working-tree copy of Caddyfile. All nine tests passed against an isolated copy using the repository's LF bytes, matching the Linux CI checkout. The credential-audit suite passed six tests. The portfolio artifacts passed the repository credential scanner. The full CI-only POS security workflow is verified by GitHub Actions after publication.

## Remote CI setup correction

The first published run failed before steps executed because the pinned setup-node revision could not be resolved. The checkout pin was also invalid. All workflows now use verified immutable official checkout v6.0.2 and setup-node v6.1.0 revisions. Security workflow steps and gates remain in place.

The second AI workflow run selected the runner's preinstalled .NET 11 SDK despite installing .NET 10 and failed in static web assets compilation. The repository now selects the latest installed .NET 10 feature band through global.json. The separate existing container security workflow reported a failed staging gate for runtime image and npm advisories. Its policy and exceptions were left unchanged; public production remains blocked.

The third AI workflow run passed the service builds and MCP tests, then failed starting disposable PostgreSQL on Linux. The test runner now disables Unix sockets on Linux and uses its existing loopback TCP connection, avoiding the system socket directory permissions.

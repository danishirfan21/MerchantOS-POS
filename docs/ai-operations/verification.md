# Verification checkpoint

## Findings

- Agent Framework calls the actual MCP client through bounded wrappers. The deterministic provider is a separate `IChatClient`. The Azure provider uses the real Azure OpenAI client and managed identity.
- Both HTTP hosts verify the POS session and MFA. Each business tool rechecks authorization before reading. The POS API supplies all business facts. No agent database adapter exists.
- The framework could absorb a tool exception and produce a successful response with empty evidence. The independent failure flag now fails the request, including on tool timeout. The failure-injection protocol test verifies the fix.
- Audit responses included previous and new values. The MCP tool now returns only timestamp, action and entity identifier.
- Session verification now runs again before final results and before streaming draft chunks. The Angular client clears drafts on failure and cancellation.
- Cloud prompts now use canonical intent words and opaque references. Model tool outputs use a field allowlist and alias identifiers. Unknown free text is not sent as a model field. The user-facing evidence remains available to the authorized operator.
- Activity is keyed by verified operator ID and bounded in memory. Protocol tests exercise two separate operators, revocation, CSRF, cancellation and tool failure.
- Desktop and mobile screenshots were inspected. Mobile now retains the MFA indicator. Policy text has a stacked layout for readability.

## Boundaries

Local fixture tests do not establish Azure service behavior. The session checks cannot make revocation and network transmission atomic. The policy quarantine is a defense in depth check and requires trusted ingestion. The current catalog cap limits completeness. Durable activity storage, distributed data protection and approved service identities remain open.

No cashier or Admin application code was changed. Existing POS regression results are recorded in the [matrix](evidence-matrix.md).


The audited restore identified GHSA-g94r-2vxg-569j in OpenTelemetry.Api 1.12.0. The agent and Functions projects now pin OpenTelemetry.Api and Hosting 1.15.3. The [maintainer advisory](https://github.com/open-telemetry/opentelemetry-dotnet/security/advisories/GHSA-g94r-2vxg-569j) identifies 1.15.3 as the patched version.

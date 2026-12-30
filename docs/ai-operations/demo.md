# Guided demonstration

Follow the [local setup](README.md) with a disposable POS and native MFA.

1. Select Sales performance. Compare the period, revenue in SAR and completed orders with the POS report.
2. Select Inventory exceptions. Inspect on-hand quantities and the configured threshold.
3. Select Order investigation. Inspect the search results and the retrieved receipt.
4. Select Policy review. Inspect inventory and weekly sales, then the current fictional policy citations. The recommendation calls for operator review and identifies the supplier lead-time assumption.
5. Open Activity history. Compare the tool list and correlation ID. Start a new session or cancel a running request.

The [redacted execution results](evaluation-results.json) show tool sequences and timing from the fixture-backed protocol run. They omit prompts, cookies, business identifiers and credentials. [Desktop](screenshots/policy-desktop.png) and [mobile](screenshots/policy-mobile.png) screenshots were captured by Playwright.

The scheduled monitor is disabled for protected data. Demonstrate threshold evaluation, deduplication and bounded retries with `dotnet test tests/agent-unit`. Live timer execution requires a separately approved service identity and Azure environment.

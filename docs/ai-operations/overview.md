# MerchantOS AI Operations Agent

A read-only retail investigation workspace for the Systems Limited AI Agent Engineer opportunity. Operators need to connect stock exceptions with recent sales and applicable policy while retaining control over business decisions.

## Architecture

Angular calls an ASP.NET Core agent API. Microsoft Agent Framework orchestrates bounded tools over MCP Streamable HTTP. The MCP service independently verifies the POS Administrator MFA session before reading the authoritative POS API or retrieving policy sections. PostgreSQL remains behind the POS. Azure OpenAI and Azure AI Search adapters use managed identities. A Functions timer and Bicep definitions are included, with protected monitoring disabled.

## Demonstrated workflows

- Sales analysis with period, revenue and payment breakdown.
- Inventory exceptions and historical order investigation.
- Inventory and sales review with versioned fictional policy citations and operator assumptions.

The [desktop policy review](screenshots/policy-desktop.png) and [mobile policy review](screenshots/policy-mobile.png) are actual browser captures using fictional POS fixtures. [Redacted traces](evaluation-results.json) record MCP tool sequences, correlation IDs and latency.

## Stack and security

Angular, TypeScript, ASP.NET Core, C#, Microsoft Agent Framework, MCP, Azure OpenAI, Azure AI Search, Azure Functions, Bicep and OpenTelemetry. Native MFA, session revalidation, CSRF checks, server-side tool authorization, bounded requests and read-only POS calls protect the interactive path. The agent has no procurement or inventory mutation tools.

## Verification and demonstration

See the [local setup](README.md), [guided demonstration](demo.md), [Systems Limited evidence matrix](evidence-matrix.md) and [audit](audit.md). Local tests cover real MCP transport, deterministic orchestration, model-wrapper contracts, a disposable PostgreSQL/POS session and browser workflows. The [Azure readiness checklist](azure.md) describes the remaining work.

Live model inference and Azure service execution are unverified. Protected scheduled reads remain disabled pending an approved service identity. The agent rejects non-development startup pending durable hosting and identity review. Public production remains **NO-GO**. No commercial deployment is claimed.

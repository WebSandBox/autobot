# Multi-Project and AI Integrations

Status: Preview architecture proposal. No provider credentials are configured by this document.

## Scope

AutoBot keeps its existing Cloudflare Pages + Worker control plane. The integrations in `worker/lib/integration-registry.mjs` are a source catalog and capability map; a catalog entry is not an enabled connector and does not authorize execution.

The registry covers:

- AI SDK providers and templates: xAI, Groq, DeepInfra, reasoning, Braintrust, and the typed tool package template.
- Workflow and identity references: Workflow Builder and Workflow SDK magic-link/GitHub OAuth.
- Storage and developer tools: Vercel Blob AI SDK tools and `ai-cli`.
- Optional payments: x402.
- Deployment provider: Vercel Multi-Project Deployment API.

## Runtime boundaries

| Integration | Intended boundary | Current status |
| --- | --- | --- |
| AI SDK providers | Isolated provider adapters behind the AutoBot AI gateway interface | Adapter required |
| Reasoning starter | Template imported into a tenant sandbox, not Worker runtime code | Template only |
| Braintrust | Optional tracing/export adapter; never required for core requests | Adapter required |
| Tool package template | Source for independently versioned, typed tools | Template only |
| Workflow Builder | Separate Node.js/Postgres workflow service or generated tenant app | Reference template |
| Magic-link example | Identity design reference; keep AutoBot's existing auth authoritative | Design only |
| Vercel Blob tools | Storage adapter with tenant-scoped prefixes and private-by-default access | Adapter required |
| x402 | Payment adapter isolated behind explicit opt-in and spending limits | Disabled pending approval |
| AI CLI | External developer tool; do not execute arbitrary CLI commands inside the Worker | External tool |
| Vercel Multi-Project API | Optional external deployment provider | Preview-only design; disabled |

The starter repositories do not share one dependency graph. Their package manifests include different Next.js, AI SDK, Zod, and Workflow SDK generations. Do not install all starter dependencies into the AutoBot Worker package.

## Multi-project deployment lifecycle

The Vercel quickstart is treated as an external provider reference, not as a production deployment instruction.

1. Authenticate the user and resolve the tenant/workspace.
2. Create an immutable deployment proposal bound to repository, commit SHA, template version, and provider.
3. Validate ownership, resource limits, allowed runtime, and secret references.
4. Require explicit approval for provisioning or deployment.
5. Create a Preview deployment only; record provider deployment ID and URL.
6. Poll deployment state and run HTTP checks against the immutable deployment URL.
7. Publish the stable project URL only after the user separately approves a Production release.

Safety invariants:

- `target: "production"` is prohibited in the current scope.
- Do not set `ssoProtection: null`; tenant previews must retain the provider's access protection unless a separately reviewed public-preview policy exists.
- Do not add custom domains, wildcard domains, DNS records, or production aliases.
- Do not persist raw Vercel tokens in project data. Credentials belong in a server-side secret store and are referenced by name.
- Never forward a tenant's provider token to generated application code.
- A project is tenant-scoped. Project names, deployment IDs, storage prefixes, and logs must be checked against the authenticated workspace on every request.
- Deployment retries must be idempotent and tied to a deployment proposal ID and immutable commit SHA.

## Suggested adapter contract

Each provider adapter should expose a narrow contract:

- `validateConfig()`: verify named secret references and non-secret settings.
- `capabilities()`: return supported operations and runtime requirements.
- `plan()`: produce a read-only, hash-bound proposal.
- `executeApproved()`: execute only an approved proposal; no generic shell or arbitrary URL fetch.
- `getStatus()`: retrieve deployment/workflow/provider status.
- `revoke()`: disable the integration and revoke or detach credentials where supported.

All mutating operations must emit an audit event and use an approval gate. Destructive storage actions, payment actions, project provisioning, and deployment actions require explicit approval.

## AI provider strategy

Use one normalized request contract for model ID, messages, tools, output constraints, and usage metadata. Keep provider-specific model IDs and credentials inside adapters. Provider failures must not silently fall back to a paid provider. Do not send secrets, repository credentials, or private source code to Braintrust or any external provider unless the workspace explicitly enables that data flow.

AI SDK v5 and v6 examples are separate template generations. Normalize them at the adapter boundary rather than forcing a cross-major dependency upgrade.

## Identity and workflow strategy

AutoBot's existing session, CSRF, OAuth callback, and workspace authorization remain authoritative. The magic-link sample is a reference for durable waiting and email delivery, not permission to replace the current auth implementation. Workflow DevKit and the visual Workflow Builder require a separately hosted compatible runtime and database; they must not be imported into the Cloudflare Worker request handler without a verified compatibility plan.

## Storage strategy

The Blob tool package exposes upload, list, metadata, download, copy, and delete operations. A production adapter must scope every path to a tenant prefix, default to private access, enforce file size/content-type limits, and require approval for deletion. Cloudflare R2 may be implemented as a native storage adapter; Vercel Blob remains optional and is not enabled by default.

## Payment strategy

x402 is disabled by default. Before enabling it, define supported networks, asset allowlists, per-tenant spending caps, replay protection, settlement verification, refund/dispute handling, and an explicit approval policy. Never create or fund wallets automatically.

## Credentials

Only variable names are documented in the registry. Configure values through the approved secret-management UI or provider settings; never commit `.env` files or paste secrets into chat. No new secret has been requested or written as part of this integration catalog.

## Current implementation

- The catalog is available through `GET /api/v1/integrations` for authenticated AutoBot workspaces.
- Entries remain metadata-only until a provider adapter is implemented, tested, and explicitly enabled.
- No database migration, dependency installation, external account provisioning, DNS change, Production deployment, or PR merge is part of this change.

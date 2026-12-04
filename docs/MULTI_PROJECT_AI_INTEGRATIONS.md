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


## Integration Center and additional agent templates

The Dashboard exposes the authenticated `GET /api/v1/integrations` catalog. It returns:
- Integration metadata, source URL, category, runtime and capability list.
- Credential variable names and a boolean configured indicator only.
- Readiness state and explicit disabled status.
- No secret values, tokens, environment dumps or credential contents.

Additional references:
- [Personal Agent Template](https://github.com/vercel-labs/personal-agent-template): Nuxt 4, Eve, Better Auth, PostgreSQL, Vercel Connect, AI SDK 7 and optional Vercel Sandbox. Treat as a separate Node.js 24 service, not a Worker module.
- [Paseo Vercel Sandbox](https://github.com/vercel-labs/paseo-vercel-sandbox): a Paseo plugin for persistent Vercel Sandbox hosts. It requires a compatible Paseo controller/client and Vercel Sandbox account. It is not a generic AutoBot sandbox endpoint.
- [Coding Agent Template](https://github.com/vercel-labs/coding-agent-template): standalone Next.js 16, AI SDK 5, Neon/Postgres, Vercel Sandbox and multi-agent CLI orchestration. Keep its sandbox runner outside the Cloudflare Worker.
- [fx0](https://github.com/zskbot/fx0): a Next.js 16 design agent using libfx, Neon, Upstash Redis, Vercel Workflow World and Queues. Its durability and storage model is a separate app architecture, not a dependency to import into AutoBot.

### Current activation boundary

The Integration Center intentionally renders ENABLE and CONFIGURE controls as unavailable for now. Readiness is metadata only; it does not imply an adapter can execute. Persistent enable/disable requires workspace-scoped integration settings, authorization rules, audit events and a reviewed D1 schema migration. That migration is not included in this change, so the UI does not fake activation with browser-only state.

Credential status is computed from server-side Worker bindings by variable name. The API never serializes the secret value. For credentials stored in the existing encrypted runtime-secret store, the current catalog will continue to show them as missing until a dedicated, permission-checked status bridge is designed.

### Compatibility matrix

| Reference | Runtime / storage | AutoBot integration mode |
| --- | --- | --- |
| Personal Agent Template | Nuxt 4 / Eve / PostgreSQL / Node 24 | Separate service reference |
| Paseo Vercel Sandbox | Paseo plugin / Vercel Sandbox / Node 24 | External plugin reference |
| Coding Agent Template | Next.js 16 / Neon / Vercel Sandbox / AI SDK 5 | Coding runner reference |
| fx0 | Next.js 16 / libfx / Neon / Upstash / Workflow World | Design-agent reference |

Do not merge these projects' dependencies into the Cloudflare Worker package. Build narrow, separately tested adapters only after runtime, licensing, security and cost reviews.


## Vercel v0 Platform SDK

AutoBot adds the official [vercel/v0-sdk](https://github.com/vercel/v0-sdk) package as a server-side app-generation adapter.

- Package: `v0@3.0.10`, pinned to a release version.
- Secret binding: `V0_API_KEY`; configure it only in the Cloudflare Worker Preview secret settings.
- Endpoint: `POST /api/v1/v0/chats` with JSON `{"message":"..."}`.
- Authentication: signed-in browser session and the existing CSRF token are mandatory. Service bearer tokens cannot trigger billable v0 generation.
- Request limit: message length is capped at 8,000 characters.
- Response: chat identifier and preview URL when the v0 API has already produced one.
- Secret handling: API key is read only in the Worker; it is never sent to the Dashboard or returned by the catalog API.
- Persistence: chat IDs are returned to the caller but are not stored in D1; no schema migration is included.
- Runtime: the SDK is loaded server-side through the Worker adapter with explicit API-key auth. Vercel OIDC is not used because AutoBot runs on Cloudflare Workers.

The endpoint remains unavailable until `V0_API_KEY` is configured. The adapter does not enable Production deployments, provision Vercel projects, or change DNS.

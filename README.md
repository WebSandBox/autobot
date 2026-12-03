# WebSandBox AutoBot

AutoBot is a developer-automation workspace prototype with a static Ask AutoBot interface and a Cloudflare Worker API deployed to an isolated Preview target.

## Repository layout

- `index.html` — standalone Ask AutoBot Preview entry point (no CDN/runtime dependency).
- `ask/index.html` — alternate chat UI prototype.
- `site/index.html` and `site/autobot/index.html` — static dashboard preview pages.
- `worker/index.mjs` — Cloudflare Worker API for auth, OAuth, repository reads, approval decisions and allowlisted provider writes.
- `migrations/` — D1 schema migrations; `0002`–`0008` are recorded on the isolated Preview D1 database, not on the separate legacy staging database.
- `test/` — Node.js test suite.
- `docs/` — architecture and staging operations notes.

## Local checks

Requires Node.js 22 or newer.

```sh
npm ci
npm test
npm run check
```

## Preview deployment

The Cloudflare Pages project `autobot-staging-preview` serves the root `index.html` as a Preview deployment. Its API proxy targets the separately deployed Preview Worker `autobot-cloud-api-preview`; use `wrangler.preview.toml` for its explicit Worker/D1 target. The branch `feat/approval-gate-d1-0007` is included in the Pages Preview branch allowlist. The default `wrangler.toml` remains pointed at the separate `websandbox-autobot-staging` resources.

Do not deploy this branch to Production, change DNS, or configure OAuth secrets as part of a Preview-only review. Preview D1 migration `0008` is already applied to `autobot-cloud-api-preview`.

## Runtime boundaries

- The Worker API accepts the service bearer token or an authenticated browser session. Browser sessions are scoped to a user-specific workspace; the service token uses `AUTOBOT_WORKSPACE_ID` (or the `staging-default` fallback).
- Provider-connection OAuth requires provider credentials and `TOKEN_ENCRYPTION_KEY` in the runtime vault. Those values are not currently configured in Preview, so repository OAuth remains disabled until an administrator configures them.
- AI planning requires a Workers AI binding named `AI`; the current Preview does not have that binding, so `/api/v1/ai/plan` returns HTTP 503.
- The AI endpoint produces plans only. It never executes model-generated commands or writes repository content.
- The Pages Preview API proxy routes to the Preview Worker, which is bound to the isolated `autobot-cloud-api-preview` D1 database.
- Approval creation snapshots the exact canonical action payload and provider-verified base SHA. Decisions require a human browser session and CSRF validation.
- Approved provider actions are restricted to branch creation, file commits on an existing non-default branch, and draft PR/MR creation. Merge is disabled. GitLab writes require an OAuth connection with the `api` scope.
- Execution uses an immutable, one-run-per-approval ledger. A failed or interrupted run is not automatically replayed; reconcile the provider state and request a new approval when needed.
- These adapters call provider APIs directly; they are not a general-purpose shell runner. Isolated build/test execution remains a separate, unimplemented capability.
- Never commit credentials or paste secret values into issues, logs, or chat.
- Browser-authenticated state-changing API requests require the session CSRF token in `x-csrf-token`.
- Preview migrations `0002`–`0008` are recorded in the Preview database migration ledger. Do not apply them to the legacy staging D1 database.


See [staging runtime notes](docs/ops/oauth-ai-runtime-staging.md) and [architecture](docs/architecture/repository-oauth-and-ask-ai.md).

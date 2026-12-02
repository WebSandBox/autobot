# WebSandBox AutoBot

AutoBot is a developer-automation workspace prototype with a static Ask AutoBot interface and a Cloudflare Worker API deployed to an isolated Preview target.

## Repository layout

- `index.html` — standalone Ask AutoBot Preview entry point (no CDN/runtime dependency).
- `ask/index.html` — alternate chat UI prototype.
- `site/index.html` and `site/autobot/index.html` — static dashboard preview pages.
- `worker/index.mjs` — Cloudflare Worker API for health, OAuth, repository reads and plan-only AI.
- `migrations/` — D1 schema migrations; `0002`–`0006` are applied to the isolated Preview D1 database, not to the separate legacy staging database.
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

The Cloudflare Pages project `autobot-staging-preview` serves the root `index.html` as a Preview deployment. The API Preview Worker is `autobot-cloud-api-preview`; use `wrangler.preview.toml` for its explicit Worker/D1 target. The default `wrangler.toml` remains pointed at the separate `websandbox-autobot-staging` resources.

Do not deploy this branch to Production, change DNS, apply D1 migrations, or configure OAuth secrets as part of a Preview-only review.

## Runtime boundaries

- The Worker API accepts the service bearer token or an authenticated browser session. Browser sessions are scoped to a user-specific workspace; the service token uses `AUTOBOT_WORKSPACE_ID` (or the `staging-default` fallback).
- Provider-connection OAuth requires provider credentials and `TOKEN_ENCRYPTION_KEY` in the runtime vault. Those values are not currently configured in Preview, so repository OAuth remains disabled until an administrator configures them.
- AI planning requires a Workers AI binding named `AI`; the current Preview does not have that binding, so `/api/v1/ai/plan` returns HTTP 503.
- The current AI endpoint produces plans only. It does not edit repositories, create branches, open PRs, or merge changes.
- Never commit credentials or paste secret values into issues, logs, or chat.
- Browser-authenticated state-changing API requests require the session CSRF token in `x-csrf-token`.
- Preview migrations `0002`–`0006` are recorded in the Preview database migration ledger. Do not apply them to the legacy staging D1 database.


See [staging runtime notes](docs/ops/oauth-ai-runtime-staging.md) and [architecture](docs/architecture/repository-oauth-and-ask-ai.md).

# WebSandBox AutoBot

AutoBot is a developer-automation workspace prototype with a static Ask AutoBot interface and a Cloudflare Worker staging API.

## Repository layout

- `index.html` — standalone Ask AutoBot Preview entry point (no CDN/runtime dependency).
- `ask/index.html` — alternate chat UI prototype.
- `site/index.html` and `site/autobot/index.html` — static dashboard preview pages.
- `worker/index.mjs` — Cloudflare Worker API for health, OAuth, repository reads and plan-only AI.
- `migrations/` — proposed staging D1 schema; migrations are not applied automatically.
- `test/` — Node.js test suite.
- `docs/` — architecture and staging operations notes.

## Local checks

Requires Node.js 22 or newer.

```sh
npm test
npm run check
```

## Preview deployment

The Cloudflare Pages project `autobot-staging-preview` serves the root `index.html` from `feat/autobot-oauth-ai-runtime` as a Preview deployment. Production deployments are disabled for this project.

Do not deploy this branch to Production, change DNS, apply D1 migrations, or configure OAuth secrets as part of a Preview-only review.

## Runtime boundaries

- The Worker API requires the staging bearer token.
- OAuth requires provider credentials, `TOKEN_ENCRYPTION_KEY`, and the staging D1 migration.
- AI planning requires a Workers AI binding named `AI`; the endpoint returns HTTP 503 when it is absent.
- The current AI endpoint produces plans only. It does not edit repositories, create branches, open PRs, or merge changes.
- Never commit credentials or paste secret values into issues, logs, or chat.

See [staging runtime notes](docs/ops/oauth-ai-runtime-staging.md) and [architecture](docs/architecture/repository-oauth-and-ask-ai.md).

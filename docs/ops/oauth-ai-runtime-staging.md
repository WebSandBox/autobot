# OAuth and AI runtime — staging

## Implemented in this branch
- OAuth start/callback routes for GitHub and GitLab, with random state stored as SHA-256, PKCE S256, one-time state consumption and fixed HTTPS callbacks.
- AES-256-GCM encryption of PKCE verifier and provider access/refresh tokens. The encryption key must decode from base64 to exactly 32 bytes; a fresh 96-bit IV is generated per encryption.
- Workspace-scoped connection listing and disconnect; token material is cleared on disconnect.
- Repository listing/sync and read-only tree/file endpoints. File reads are capped at 512 KiB.
- Cloudflare Workers AI plan-only endpoint. It returns HTTP 503 when the AI binding is absent rather than fabricating a model response.
- CORS preflight is handled before authentication and restricted to the pinned Preview origin plus generated Pages Preview subdomains.

## Required Cloudflare secrets and bindings
Encrypted Worker secrets: `AUTOBOT_API_TOKEN` (existing), `TOKEN_ENCRYPTION_KEY`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET`.
D1 binding: `DB`. Optional AI binding: `AI`.

Fixed OAuth callbacks:
- `https://websandbox-autobot-staging.websandbox-autobot-staging.workers.dev/oauth/github/callback`
- `https://websandbox-autobot-staging.websandbox-autobot-staging.workers.dev/oauth/gitlab/callback`

## API
- `POST /api/v1/oauth/:provider/start`
- `GET /oauth/:provider/callback`
- `GET /api/v1/connections`
- `DELETE /api/v1/connections/:id`
- `GET /api/v1/connections/:id/repositories`
- `GET /api/v1/repositories/:id/tree?ref=&path=`
- `GET /api/v1/repositories/:id/file?ref=&path=`
- `POST /api/v1/ai/plan`

Private endpoints require the staging bearer token. The browser receives provider profile/connection metadata only, never provider tokens.

## Not yet implemented / release blockers
- Apply migration `0002_repository_oauth_vault.sql` to staging D1 before enabling OAuth. It has not been applied.
- OAuth app credentials and `TOKEN_ENCRYPTION_KEY` are not configured in Cloudflare. Never commit or send their values in chat.
- GitHub uses user OAuth with the `repo` scope for private read access. A GitHub App installation-token flow with repository selection should replace this broad scope before production.
- Existing auth is one shared staging bearer token, not multi-user identity. Workspace ID is a staging boundary only.
- The AI endpoint requires a Cloudflare Workers AI binding named `AI`; it is intentionally not enabled in config until free-tier availability/quota is verified.
- No patch generation, diff validation, isolated test execution, immutable approval decisions, branch creation, file writes, PR/MR creation or merge routes are enabled yet. These remain blocked until the approval subsystem and provider write permissions are implemented and tested.

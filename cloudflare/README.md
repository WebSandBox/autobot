# AutoBot Cloudflare staging

Isolated staging control plane for WebSandBox AutoBot.

## Resources
- Worker: `websandbox-autobot-staging`
- API: `https://websandbox-autobot-staging.websandbox-autobot-staging.workers.dev`
- D1: `websandbox-autobot-staging` (APAC), binding `DB`
- Tables: `tasks`, `task_events`, `runner_heartbeats`

## Worker secret
In Cloudflare Dashboard → Workers & Pages → `websandbox-autobot-staging` → Settings → Variables and Secrets, add:
- `AUTOBOT_API_TOKEN`: a long random token. Enter it in the dashboard's masked API token field. Never commit or paste it into chat.

The runner uses GitHub Actions OIDC, not a long-lived shared token. The Worker verifies issuer, audience, repository, branch, workflow path and event.

## GitHub Actions configuration
After this branch is reviewed and merged to the default branch, add repository variable:
- `AUTOBOT_STAGING_API_URL` = `https://websandbox-autobot-staging.websandbox-autobot-staging.workers.dev`

The scheduled workflow polls every five minutes (best effort; GitHub may delay scheduled workflows). It runs only on `main`, with `contents: read` and `id-token: write`.

## Execution boundary
The runner deliberately executes only fixed repository validation commands: `npm ci`, `npm run check`, and `npm test`. It never evaluates task prompt text as shell commands, writes to the repository, deploys, or merges. The prompt is a task description for a validation request, not arbitrary code execution. A separate sandbox executor and explicit approval gate are required before enabling generated-code execution.

## API
- `GET /health` — public health and API-secret configuration status.
- `GET /api/v1/tasks` — list tasks (Bearer API token).
- `POST /api/v1/tasks` — create task with JSON `{ "title": "...", "prompt": "..." }`.
- `GET /api/v1/tasks/:id` — task detail.
- `GET /api/v1/tasks/:id/events` — audit events.
- `POST /api/v1/tasks/:id/plan` — create fixed validation plan.
- `POST /api/v1/tasks/:id/run` — enqueue fixed validation.
- Internal runner routes require a valid GitHub Actions OIDC token.

No Production, DNS, custom domain, or other project resources are modified by this staging setup.
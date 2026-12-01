# AutoBot Cloudflare staging

This is an isolated staging control plane for WebSandBox AutoBot.

## Resources

- Worker: `websandbox-autobot-staging`
- workers.dev URL: `https://websandbox-autobot-staging.websandbox-autobot-staging.workers.dev`
- D1: `websandbox-autobot-staging` (APAC)
- D1 binding: `DB`

## Worker secrets

Set these in Cloudflare Dashboard → Workers & Pages → `websandbox-autobot-staging` → Settings → Variables and Secrets:

- `AUTOBOT_API_TOKEN`: long random token entered in the dashboard API token field.
- `AUTOBOT_RUNNER_TOKEN`: a different long random token shared only with the GitHub Actions repository secret of the same name.

Never commit or paste either value into source control or chat.

## GitHub Actions configuration

After this branch is reviewed and merged to the default branch, configure:

- Repository variable `AUTOBOT_STAGING_API_URL` = `https://websandbox-autobot-staging.websandbox-autobot-staging.workers.dev`
- Repository secret `AUTOBOT_RUNNER_TOKEN` = same value configured in the Worker.

The scheduled workflow polls every five minutes (best effort; GitHub may delay scheduled workflows). It runs only on `main`, with read-only repository permissions.

## Current execution boundary

The runner deliberately executes only fixed repository validation commands: `npm ci`, `npm run check`, and `npm test`. It never evaluates task prompt text as shell commands, writes to the repository, deploys, or merges. The prompt is currently a task description for a validation request, not arbitrary code execution. A separate sandbox executor and explicit approval gate are required before enabling generated-code execution.

## API

- `GET /health` — public health and secret-configuration status.
- `GET /api/v1/tasks` — list tasks (Bearer API token).
- `POST /api/v1/tasks` — create task with JSON `{ "title": "...", "prompt": "..." }`.
- `GET /api/v1/tasks/:id` — task detail.
- `GET /api/v1/tasks/:id/events` — audit events.
- `POST /api/v1/tasks/:id/plan` — create a fixed validation plan.
- `POST /api/v1/tasks/:id/run` — enqueue fixed validation.
- Internal runner routes require `AUTOBOT_RUNNER_TOKEN`.

No Production, DNS, custom domain, or other project resources are modified by this staging setup.
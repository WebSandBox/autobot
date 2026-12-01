# Agent Runtime (Preview)

This repository now includes a small Node.js Agent Runtime API and a Markdown-first browser client.

## Run locally

Requires Node.js 20+. No npm dependencies are required.

```sh
AGENT_API_TOKEN='replace-with-a-long-random-secret' \
AGENT_ALLOWED_ORIGIN='http://localhost:8080' \
npm start
```

Serve the repository root on port 8080 (or open the UI from an origin matching `AGENT_ALLOWED_ORIGIN`). Enter the API URL and bearer token in the connection panel. The browser keeps the token in memory only; it is not written to localStorage.

## API

- `GET /api/health` — public health and sandbox readiness metadata.
- `POST /api/tasks` — accept Markdown task with restricted YAML frontmatter.
- `GET /api/tasks/:id` — task state.
- `POST /api/tasks/:id/plan` — create a deterministic checklist plan without execution.
- `POST /api/tasks/:id/run` — request one command by fixed command ID.
- `POST /api/tasks/:id/approvals` — create or decide an approval.
- `GET /api/tasks/:id/logs` — structured task logs.
- `GET /api/tasks/:id/events` — Server-Sent Events stream.
- `GET /api/tasks/:id/artifacts` — generated Markdown run report.

All task routes require `Authorization: Bearer <AGENT_API_TOKEN>`. Set `AGENT_ALLOWED_ORIGIN` to the exact browser origin when using the API cross-origin.

## Execution safety

- The browser never invokes a shell.
- The server accepts command IDs only; arbitrary command strings and shell operators are not accepted.
- The initial catalog contains read-only runtime diagnostics only.
- Docker execution is disabled unless `AGENT_SANDBOX_ENABLED=true`.
- When enabled, commands run in a container with no network, read-only root filesystem, memory/CPU/PID limits, dropped Linux capabilities, non-root UID and a 10-second timeout.
- The current container has no repository mount and cannot write or delete project files.
- Manual mode pauses for an explicit approval record. Approval does not expand the fixed command catalog.
- Secrets, deployment, production access, arbitrary shell, repository writes and destructive operations are not implemented.

## Current scope / known limitations

This is a secure runtime foundation, not yet a general autonomous coding agent. Planner output is deterministic from Markdown checklists; no model provider is connected. The task store is in-memory and resets on restart. There is no persistent database, repository checkout, writable workspace, full unified diff, multi-user identity, rate limiting or production deployment. Add those only behind dedicated design and security reviews.

## Validation

`npm test` runs the dependency-free Node test suite. `npm run check` checks server module syntax.

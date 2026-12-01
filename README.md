# Agent Autorun

Markdown-first agent workspace for planning, code proposals, review, approvals, controlled execution and run logs.

## Documentation

The documentation site is built with MkDocs Material.

~~~sh
python -m pip install -r requirements-docs.txt
mkdocs serve
~~~

Strict build:

~~~sh
mkdocs build --strict
~~~

Documentation source lives in docs-site/. The existing docs/ directory is preserved separately because it contains imported GitHub Docs content.

## Runtime

Requires Node.js 20+.

~~~sh
AGENT_API_TOKEN='replace-with-a-long-random-token' \
AGENT_ALLOWED_ORIGIN='http://localhost:8080' \
npm start
~~~

- Health: GET /api/health
- Create Markdown task: POST /api/tasks
- Plan: POST /api/tasks/:id/plan
- Multi-agent pipeline: POST /api/tasks/:id/orchestrate
- Run allowlisted command: POST /api/tasks/:id/run
- Approvals: POST /api/tasks/:id/approvals
- Logs: GET /api/tasks/:id/logs
- SSE events: GET /api/tasks/:id/events
- Artifacts: GET /api/tasks/:id/artifacts

All task routes require Authorization: Bearer AGENT_API_TOKEN.

## LLM provider

The Planner → Coder → Reviewer pipeline uses a server-side OpenAI-compatible adapter. Configure these variables only in the backend environment:

- AGENT_LLM_API_KEY
- AGENT_LLM_MODEL
- AGENT_LLM_BASE_URL (optional; defaults to https://api.openai.com/v1)
- AGENT_DATA_DIR (optional; persistent volume for atomic JSON task, log, approval and artifact snapshots)

No LLM key is sent to the browser. The agents produce a plan, proposed unified diff and review report. A human approval is still required. The current preview does not apply generated patches to a repository.

## Safety boundary

- Fixed server-side command catalog; arbitrary shell strings are rejected.
- Docker runner is disabled unless AGENT_SANDBOX_ENABLED=true.
- Proposed patches are artifacts only and are not auto-applied.
- No deployment, production access, secret access or repository write is enabled.
- Set AGENT_DATA_DIR to persist task/log/approval/artifact snapshots on a mounted volume. Without it, storage is in memory. The JSON adapter is single-process and intended for low-volume staging, not multi-writer scale.
- This is a preview foundation, not a production multi-tenant autonomous coding service.

## Validation

~~~sh
npm test
npm run check
mkdocs build --strict
~~~

Pull requests build the MkDocs site as a CI artifact only. No Pages deployment, DNS change or Production release is configured by this workflow.

## Staging stack

The backend serves the responsive dashboard at `/` and the API at `/api/*`. A self-hosted staging stack is provided in `compose.staging.yml`; it includes a separate Docker-in-Docker sandbox daemon and persistent volumes for task data and temporary workspaces.

Before starting it, create a private `.env.staging` on the host with `AGENT_API_TOKEN`, `AGENT_ALLOWED_ORIGIN`, `AGENT_ALLOWED_REPOSITORIES`, and (optionally) `AGENT_LLM_API_KEY` / `AGENT_LLM_MODEL`. Then run:

```sh
docker compose --env-file .env.staging -f compose.staging.yml up -d --build
docker compose --env-file .env.staging -f compose.staging.yml ps
```

The API binds to localhost only. Put an HTTPS reverse proxy or Cloudflare Tunnel in front of it; do not expose port 8787 directly. The sandbox must be explicitly enabled and only runs approved patches for repositories in the allowlist. It has no network access, cannot push, and does not deploy.

This repository contains the staging implementation and build checks, not a provisioned public host. A live Safari preview URL becomes available only after a Docker-capable staging host and HTTPS origin are configured.

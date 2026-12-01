# Agent Autorun

**A Markdown-first workspace for planning, reviewing and safely executing developer tasks.**

Agent Autorun separates the documentation experience from the execution runtime:

- **MkDocs Material** — documentation, API reference, task templates and operator guides.
- **Agent Runtime API** — task lifecycle, agent orchestration, approvals and event logs.
- **Isolated Runner** — constrained command execution in a disposable workspace.
- **Artifacts** — Markdown reports and reviewed file diffs.

## Product modules

- Write versioned Markdown tasks with objectives and acceptance criteria.
- Delegate work through Planner → Coder → Reviewer handoffs.
- Gate file writes, deletes, network access and deployments behind approval.
- Inspect timestamped logs, command exit codes, diffs and reports.

## Runtime status

The current preview implements the initial task API, deterministic planning, approval records, structured in-memory logs and a fixed read-only command catalog. LLM-backed orchestration, durable storage and writable repository workspaces remain staged implementation work.

## Start here

1. [Quickstart](getting-started/quickstart.md)
2. [Markdown task format](getting-started/markdown-tasks.md)
3. [Architecture](platform/architecture.md)
4. [Security model](security.md)

# Agent Autorun

**A VPS-free preview dashboard with GitHub-hosted repository validation.**

- **Cloudflare Pages** — static dashboard Preview and a small health Function.
- **GitHub Actions** — fixed, read-only validation on GitHub-hosted runners.
- **Human control** — a workflow is started explicitly from GitHub Actions when available.
- **Legacy local runtime** — the Node/Docker orchestration code remains for local development and is not deployed to Pages.

## Current Preview boundary

The Pages dashboard is a static control surface. Task text remains in the browser; no durable task API, always-on backend, LLM orchestration, or remote patch application is exposed. The GitHub-hosted workflow runs repository checks only. It does not accept arbitrary shell commands, write repository files, or deploy Production.

## Start here

1. [Quickstart](getting-started/quickstart.md)
2. [Markdown task format](getting-started/markdown-tasks.md)
3. [Architecture](platform/architecture.md)
4. [Security model](security.md)
5. [Preview operations](operations.md)

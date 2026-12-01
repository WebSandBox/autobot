# Multi-agent orchestration

## Target handoff

1. **Planner** converts the Markdown objective into a bounded plan with file scope, tests and risk labels.
2. **Coder** receives the approved plan and scoped repository snapshot. It proposes a patch; it does not commit or deploy.
3. **Reviewer** receives the task, plan and proposed diff. It checks acceptance criteria, regression risk, security and test evidence.
4. **Approval Gate** presents the exact diff and requested operations.
5. **Runner** applies only the approved patch inside the isolated task workspace.

## Provider contract

A provider adapter should expose one interface regardless of vendor:

- complete with role, system prompt, input, output schema and abort signal.
- Return validated JSON, token usage, provider/model identifiers and latency.
- Enforce request timeout, output size and per-task token budget.
- Redact secrets from prompts and logs.
- Treat provider output as a proposal, never as authorization.

Provider configuration belongs in server environment variables or a secret manager. Never put provider keys in Markdown, browser JavaScript, MkDocs configuration or Git.

## Current status

The repository currently has role metadata and deterministic planning only. It does not yet call an LLM or perform real Planner → Coder → Reviewer handoffs. This is a separate implementation gate so credentials and model choice can be configured safely.

## Implemented provider pipeline

The server now exposes POST /api/tasks/:id/orchestrate. When AGENT_LLM_API_KEY and AGENT_LLM_MODEL are configured, the API calls a server-side OpenAI-compatible provider in sequence:

1. Planner returns a bounded JSON plan.
2. Coder returns proposed repository-relative unified diffs.
3. Reviewer returns a structured verdict and test plan.
4. The runtime stores plan, patch and review artifacts, then creates a human approval request bound to the patch SHA-256 digest.

No repository file is written or command executed by this pipeline. Provider output is validated for shape, size and unsafe paths. Reviewer approval is advisory; the human approval gate remains mandatory.

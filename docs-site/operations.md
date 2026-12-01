# Operations

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| PORT | No | HTTP port (default 8787) |
| AGENT_API_TOKEN | Yes | Bearer token for task API |
| AGENT_ALLOWED_ORIGIN | Cross-origin UI | Exact allowed browser origin |
| AGENT_SANDBOX_ENABLED | No | Must be true to enable Docker runner |
| AGENT_SANDBOX_IMAGE | No | Sandbox image (default node:22-alpine) |\n| AGENT_LLM_API_KEY | For multi-agent calls | Server-side provider credential |\n| AGENT_LLM_MODEL | For multi-agent calls | Provider model ID |\n| AGENT_LLM_BASE_URL | No | OpenAI-compatible API base URL |\n| AGENT_DATA_DIR | No | Persistent task/log/approval/artifact JSON store directory |

## Documentation CI

mkdocs build --strict validates navigation, Markdown and links during pull requests. The workflow builds an artifact only; it does not publish or change DNS.

## Staging release gate

- MkDocs strict build passes.
- Runtime unit and integration tests pass.
- Authentication and authorization tests pass.
- Sandbox escape and resource-limit tests pass.
- Approval replay and stale-diff invalidation tests pass.
- Restart recovery and persistent-store backup tests pass.
- iPhone Safari smoke test passes.

## Persistent task storage

Set AGENT_DATA_DIR to a writable persistent volume path to enable atomic JSON snapshots for tasks, logs, approval records and artifacts. The directory is created with owner-only permissions and should be backed by a persistent disk. Without this variable, the runtime deliberately falls back to in-memory storage.

This first persistent adapter is intended for a single runtime process and low-volume staging. It is not a multi-writer database; use a transactional database before horizontal scaling. Back up the volume and restrict filesystem access to the runtime user.

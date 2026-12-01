# Security model

## Non-negotiable controls

- No secrets in Markdown, source control or browser storage.
- Bearer token required for task routes; use TLS outside localhost.
- Exact CORS origin allowlist.
- Server-side command allowlist; no shell interpolation.
- Approval bound to exact action and patch digest.
- Isolated, disposable workspace per task.
- Resource and output limits, cancellation and audit logs.
- No production credentials in agent containers.

## Threat model

Prompt injection can arrive through task Markdown, repository documentation, issue text, package scripts, test output or model responses. Treat all of these as untrusted. Repository instructions cannot override server policy or user approval.

## Preview limitation

The current API uses a minimal token-based authentication boundary. Task data is in memory unless AGENT_DATA_DIR points to a persistent volume; the JSON adapter is single-process and not a transactional multi-writer database. The service is not multi-tenant or production hardened. Do not expose it publicly until rate limiting, identity, durable audit, TLS, secret management and isolation tests are complete.

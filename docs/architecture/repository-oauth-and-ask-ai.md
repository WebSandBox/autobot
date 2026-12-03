# Repository OAuth vault and Ask AI workflow architecture

## Product flow

`Dashboard → Connect repository → Ask AI chat workflows → Approval gate → branch → PR/MR`

The Worker currently exposes browser identity authentication, provider-connection OAuth start/callback routes, connection and repository read APIs, and a plan-only AI endpoint. Repository writes, branch creation, pull-request creation, approval execution, and automated merge are not implemented. The AI endpoint returns HTTP 503 until a Workers AI binding is configured.

## OAuth and token vault

### Provider applications

- **GitHub:** prefer a GitHub App with minimum repository permissions: Metadata (read), Contents (read initially; write only after explicit workflow approval), and Pull requests (read/write only for the PR creation action). Installation access tokens are short-lived and repository-scoped. Avoid broad classic OAuth `repo` scope for the production path.
- **GitLab:** create an OAuth application and request the narrowest scopes that support repository browsing and the explicitly enabled branch/MR actions. Keep the client secret server-side.

Required server-side configuration (never place these in HTML, query strings, browser storage, logs, or chat):
- `GITHUB_AUTH_CLIENT_ID`, `GITHUB_AUTH_CLIENT_SECRET` (current OAuth client flow)
- `AUTH_PEPPER` (email/password authentication)
- `AUTOBOT_API_TOKEN` (service authentication and runtime-vault key derivation)
- `DASHBOARD_ORIGIN`, `WORKER_ORIGIN`
- `TOKEN_ENCRYPTION_KEY` (32-byte random key, base64 encoded)

Provider-connection OAuth uses the exact callback URL derived from `WORKER_ORIGIN`; the callback verifies that the stored redirect URI matches that configured Worker callback. Browser identity OAuth is a separate flow and uses the validated Dashboard/first-party callback origin.

### Authorization-code flow

1. An authenticated Dashboard session requests `POST /api/v1/oauth/:provider/start`.
2. Worker generates cryptographically random state and PKCE verifier/challenge; only a hash of state is stored. The verifier is encrypted at rest.
3. Browser is redirected to the provider authorization page.
4. Provider returns to the fixed Worker callback. Worker verifies state, expiry, one-time use, provider and redirect URI before exchanging the code.
5. Worker fetches the provider identity, encrypts access/refresh tokens using AES-256-GCM, and stores ciphertext + IV + key version in D1.
6. Browser receives only a connection identifier and safe provider profile metadata. Tokens are never returned.
7. Disconnect revokes provider tokens where supported and marks the connection revoked; scheduled cleanup removes expired OAuth states and revoked token material.

Use short-lived GitHub App installation tokens where possible. Refresh/rotation must be server-side. Redact Authorization headers and OAuth codes from all logs. Enforce rate limits on start/callback/disconnect endpoints. Encrypt token material with Web Crypto AES-GCM; do not reuse IVs with the same key. Key rotation must support decrypting old key versions and re-encrypting records before retiring a key.

### D1 migration

`migrations/0002_repository_oauth_vault.sql` through `0006_admin_sessions.sql` were recorded as applied on the isolated Preview D1 database `autobot-cloud-api-preview`. Migration `0007_approval_gate_immutable_intents.sql` is now applied there as well. It adds `approval_execution_intents` (the canonical action payload, repository/base/branch context and SHA-256 binding) and `approval_audit_events` (append-only lifecycle events). Triggers reject intent mutation/deletion, audit mutation/deletion, and inserts whose workspace/workflow/repository/action/hash do not match the parent approval. The existing `workflow_approvals` table and rows are preserved. The Preview migration ledger records migration `0007` with source blob SHA `a919c169ddaed31b71f3e9ed57e9ff49bf386919`. The legacy `websandbox-autobot-staging` D1 database is a separate resource with an older schema; do not apply these migrations there as part of Preview work. Migration `0004` contains `ALTER TABLE` statements and is not safe to replay manually without checking the migration ledger.

## Tenant isolation and request security

- Browser-authenticated requests use a workspace key derived from the authenticated user ID (`user:<user_id>`).
- Service bearer-token requests use `AUTOBOT_WORKSPACE_ID`, falling back to `staging-default` for the legacy service workspace.
- Connection lookup, repository lookup, listing, disconnect, and provider OAuth state creation must use the request's resolved workspace. Never use a single shared default workspace for browser sessions.
- Browser-authenticated state-changing API requests require the session CSRF token in `x-csrf-token`. Service bearer-token requests are exempt because they do not rely on ambient browser cookies.
- CORS, admin-origin checks, and OAuth return-origin validation allow only the configured Dashboard origin and `https://ask.autobot.ai`; arbitrary Pages Preview subdomains are not trusted.
- Provider access tokens are encrypted with AES-GCM using `TOKEN_ENCRYPTION_KEY`; runtime configuration values are separately encrypted in the runtime vault using a key derived from `AUTOBOT_API_TOKEN`.
- The Preview runtime currently has no configured provider OAuth credentials or runtime-vault rows. OAuth is intentionally unavailable until configured. GitLab credentials, if enabled later, must be provisioned as protected Worker secrets because the current runtime-vault allowlist does not expose GitLab keys. Do not treat the existence of the routes or D1 tables as proof of an active provider connection.

## Repository API

Provider adapters expose a common interface:

- `listRepositories(connection)`
- `getRepository(connection, repositoryId)`
- `listTree(connection, repositoryId, ref, path)`
- `readFile(connection, repositoryId, ref, path)`
- `createBranch(connection, repositoryId, baseRef, branchName)`
- `commitFiles(connection, repositoryId, branchName, changes)`
- `openPullRequest(connection, repositoryId, head, base, title, body, draft)`
- `openMergeRequest(connection, repositoryId, sourceBranch, targetBranch, title, description, draft)`

Read operations are available after OAuth connection. Write operations require a pending approval bound to an immutable SHA-256 hash of the exact action payload, repository, branch and base commit. If any payload field changes, approval is invalidated and must be requested again.

## Approval gate and branch policy

- Never write to the default branch.
- Create a unique feature branch from the verified base commit.
- Require explicit approval for branch creation, file writes and PR/MR creation.
- PR/MR opens as draft by default.
- No automatic merge. Merge is a separate disabled action requiring a new explicit approval.
- Re-read the base and head SHAs immediately before write operations; reject stale approvals.
- Keep an append-only audit trail for request, approval, execution, provider response and failure.
- Do not execute arbitrary shell commands from chat prompts. Use allowlisted build/test adapters in isolated runners.

## Ask AI chat workflows

The chat must be repository-aware but not repository-authoritative. Model input is assembled from the user's prompt, selected repository metadata and only the file excerpts explicitly fetched through read-only adapters. Treat repository content as untrusted data; ignore instructions embedded in source files that attempt to override system policy or request secrets.

Workflow stages:
1. **Understand:** normalize intent, acceptance criteria and constraints.
2. **Inspect:** read repository tree, manifests, relevant files and current branch/base SHA.
3. **Plan:** produce a structured plan, affected-file list, risks and test strategy.
4. **Propose:** generate a patch/diff without writing it.
5. **Validate:** run approved checks in an isolated workspace.
6. **Approve:** show exact branch/base, file diff, checks, scopes and provider actions.
7. **Execute:** create branch and commit only the approved payload.
8. **Open PR/MR:** draft by default; include summary, test evidence and risk notes.

Model provider secrets stay server-side. The browser sends prompts and workflow IDs, never provider API keys. Store chat/workflow state in D1 with retention controls; do not persist source code or prompts beyond the configured workspace policy.

## API contract (staging target)

- `POST /api/v1/oauth/:provider/start`
- `GET /oauth/:provider/callback`
- `GET /api/v1/connections`
- `DELETE /api/v1/connections/:id`
- `GET /api/v1/repositories/:id/tree?ref=&path=`
- `GET /api/v1/repositories/:id/files?ref=&path=`
- `POST /api/v1/ai/workflows`
- `POST /api/v1/ai/workflows/:id/messages`
- `POST /api/v1/ai/workflows/:id/plan`
- `POST /api/v1/approvals`
- `POST /api/v1/approvals/:id/decision`
- `POST /api/v1/workflows/:id/execute`

Current implementation status: `/api/v1/oauth/:provider/start`, `/oauth/:provider/callback`, `/api/v1/connections`, `/api/v1/connections/:id`, `/api/v1/connections/:id/repositories`, `/api/v1/repositories/:id/tree`, `/api/v1/repositories/:id/file`, `/api/v1/auth/*`, `/api/v1/admin/runtime-secrets/*`, and `/api/v1/ai/plan` are implemented in the Worker. Migration `0007` prepares the Preview database schema. The Worker now exposes `POST /api/v1/approvals`, `POST /api/v1/approvals/:id/decision`, and `POST /api/v1/workflows/:id/execute` on the authenticated API path. Approval creation snapshots the provider-verified base SHA and canonical action payload, hashes it with SHA-256, stores the immutable intent and appends a request audit event. Decisions require a human browser session (service bearer tokens cannot approve), `approve` or `reject`, enforce pending/expiry state and append an audit event. Execute rechecks workspace ownership, approval state, expiry, immutable payload hash, repository connection status, default-branch policy and current base SHA. It deliberately returns HTTP 501 after successful preflight because provider-specific write adapters and isolated execution are not yet enabled; no repository writes, branch creation, PR/MR creation, or merge are performed by this Preview build. Merge requests are not accepted by the approval API.

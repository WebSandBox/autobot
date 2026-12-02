# Repository OAuth vault and Ask AI workflow architecture

## Product flow

`Dashboard → Connect repository → Ask AI chat workflows → Approval gate → branch → PR/MR`

The UI currently includes a draft-only Ask AI workspace. It does not call a model or mutate a repository. The repository connector currently checks public metadata (and, in the legacy form, accepts a temporary personal token in tab memory); it is not the OAuth vault described here.

## OAuth and token vault

### Provider applications

- **GitHub:** prefer a GitHub App with minimum repository permissions: Metadata (read), Contents (read initially; write only after explicit workflow approval), and Pull requests (read/write only for the PR creation action). Installation access tokens are short-lived and repository-scoped. Avoid broad classic OAuth `repo` scope for the production path.
- **GitLab:** create an OAuth application and request the narrowest scopes that support repository browsing and the explicitly enabled branch/MR actions. Keep the client secret server-side.

Required server-side configuration (never place these in HTML, query strings, browser storage, logs, or chat):
- `GITHUB_APP_ID`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_PRIVATE_KEY` (GitHub App flow)
- `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET`
- `TOKEN_ENCRYPTION_KEY` (32-byte random key, base64 encoded)
- `OAUTH_STATE_HMAC_KEY` (independent random secret)

Callback URLs must be fixed HTTPS URLs on the staging Worker. The Worker must validate an exact redirect URI allowlist.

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

`migrations/0002_repository_oauth_vault.sql` defines OAuth state, encrypted provider connections, repository metadata, approval records and AI workflow records. It is a staged migration proposal and has **not** been applied to D1. Apply it only after the Worker handlers are ready and all required secrets have been configured.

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

These routes are a design contract, not yet deployed endpoints. The currently deployed Worker exposes task/runner routes only.

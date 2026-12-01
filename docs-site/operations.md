# Isolated workspace and staging

## Workspace execution contract

A Coder patch is only a proposal until a human approves the approval record whose action includes the SHA-256 digest. The execution endpoint is:

`POST /api/tasks/:id/execute-approved`

Body: `{"approvalId":"<approved-id>"}`

The server verifies the approval state and digest before it starts a disposable repository workspace. The repository must be listed in `AGENT_ALLOWED_REPOSITORIES`; the task frontmatter supplies `repository: owner/name` and an optional `ref:`.

The service clones the allowlisted GitHub repository on the host without running project code, then starts a dedicated sandbox image with:
- no network, read-only container root filesystem, non-root UID, dropped Linux capabilities and no-new-privileges;
- memory, CPU, PID and file-descriptor limits;
- only the temporary repository mounted writable and the approved patch mounted read-only;
- a fixed `git apply` operation and fixed `npm test` command, never arbitrary shell supplied by the browser or model.

After execution, the runtime collects the actual post-execution Git diff and test output, then sends the resulting diff and test result to the Reviewer. The workspace is deleted after artifacts are captured. No commit, push, deployment or production mutation is performed.

The sandbox requires a real Docker daemon and an image built from `Dockerfile.sandbox`. It remains disabled unless `AGENT_SANDBOX_ENABLED=true`.

## Staging deployment

The repository includes `Dockerfile`, `Dockerfile.sandbox` and `compose.staging.yml` as a self-hosted staging stack. The compose stack isolates the Docker daemon in a dedicated Docker-in-Docker service with TLS client certificates; it does not mount the host Docker socket into the API container. The API port binds to localhost and should sit behind a separately configured HTTPS reverse proxy or Cloudflare Tunnel.

Create a private `.env.staging` on the host (never commit it) with:
- `AGENT_API_TOKEN`: a long random bearer token;
- `AGENT_ALLOWED_ORIGIN`: exact HTTPS origin of the preview UI;
- `AGENT_ALLOWED_REPOSITORIES`: comma-separated allowlist such as `WebSandBox/autobot`;
- `AGENT_LLM_API_KEY` and `AGENT_LLM_MODEL`: optional server-side provider credentials.

Start with `docker compose --env-file .env.staging -f compose.staging.yml up -d --build`. Verify `GET /api/health` and authenticated task creation before exposing the preview URL. The current repository does not provision a VM, DNS, TLS hostname, provider credentials or a public Staging URL; those remain host-side deployment requirements.

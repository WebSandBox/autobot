# VPS-free Preview and GitHub-hosted runner

## Architecture

- **Cloudflare Pages** serves the static dashboard from `public/`.
- **Pages Functions** exposes a non-sensitive health endpoint at `GET /api/health`.
- **GitHub Actions** runs fixed repository validation on GitHub-hosted Ubuntu runners.
- **Human gate** is the explicit manual `workflow_dispatch` action in GitHub Actions.
- **No VPS, Docker daemon, public Node API, task database, or Production deployment is required for this Preview.**

The Pages Function is intentionally stateless. It reports Preview capability only; it does not claim that an always-on Agent Runtime API exists.

## Configure a Cloudflare Pages Preview

Create or connect a Pages project in the intended Cloudflare account using:
- Framework preset: None
- Root directory: repository root
- Build command: leave empty
- Build output directory: `public`

Enable Git integration and use a non-production branch / pull request to obtain a Preview deployment. Do not attach a custom domain or change DNS for this setup. A live URL exists only after Cloudflare successfully creates the Pages project and completes a deployment.

## GitHub-hosted runner

Run `.github/workflows/agent-runner.yml` manually from the Actions tab. The workflow:
1. Checks out the selected ref with persisted credentials disabled.
2. Runs `npm run check` and `npm test`.
3. Builds the MkDocs documentation.
4. Uploads the documentation output as a short-lived artifact.

The workflow has `contents: read`, accepts only a ref input, and contains no user-supplied shell command, Docker-in-Docker service, repository write, package publish, or deployment step. Starting the workflow is an explicit human action.

## Current limitations

- Dashboard task text is browser-local and is not sent to a task API.
- There is no durable task store, always-on backend, LLM orchestration endpoint, or remote patch-application endpoint in the Pages Preview.
- The GitHub runner validates repository revisions; it does not yet execute AI-generated patches.
- The previous Node/Docker runtime is retained for local development and is not deployed on Cloudflare Workers.

## Verification

- Confirm the Pages deployment reports a successful Preview URL.
- Open `/api/health`; expected fields include `ok: true`, `runner: GitHub-hosted Actions`, and `persistentTasks: false`.
- Start the workflow manually and verify the check jobs and artifact.
- Keep Production, DNS, custom domains, repository secrets, and PR merge unchanged.

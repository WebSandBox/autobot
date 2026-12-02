# Cloudflare Preview Worker

AutoBot has two distinct Cloudflare Worker targets:

| Target | Worker | D1 |
| --- | --- | --- |
| Staging (existing default) | `websandbox-autobot-staging` | `websandbox-autobot-staging` |
| Isolated Preview | `autobot-cloud-api-preview` | `autobot-cloud-api-preview` |

## Configuration files

- `wrangler.toml` remains the configuration for the existing staging Worker.
- `wrangler.preview.toml` is the explicit configuration for the isolated Preview Worker.

Do not replace the staging IDs with Preview IDs in `wrangler.toml`. Deploy Preview only by explicitly passing `--config wrangler.preview.toml`.

## Preview deployment

Before deployment, confirm the target in the Cloudflare dashboard and confirm the required secrets are already configured on `autobot-cloud-api-preview`. Never place secret values in either TOML file.

From a trusted CI or development environment with the approved Cloudflare account connected:

```sh
npx wrangler deploy --config wrangler.preview.toml
```

This command is intentionally not run by this documentation change. Do not run D1 migrations as part of a Worker code deployment.

## Verification

After an approved Preview deployment, verify:

- Worker script name is `autobot-cloud-api-preview`.
- D1 binding `DB` references database ID `c987798c-834d-456d-b25b-691f490ed68d`.
- `GET /api/health` returns HTTP 200.
- `GET /health` returns HTTP 200.
- Auth and protected API smoke tests pass against the Preview URL.

The AI binding is intentionally absent. The `/api/v1/ai/plan` endpoint must remain unavailable (HTTP 503) until Workers AI availability, quota, and cost are explicitly approved.

## Safety boundaries

- Never deploy this configuration to Production.
- Never change DNS or custom-domain routes as part of Preview verification.
- Never apply migrations to either existing database without a separately approved migration plan.
- Keep credentials in Cloudflare secret bindings or the approved CI secret store.

# Staging OAuth provider setup

## AutoBot Login / Register (browser identity)

Browser sign-in exposes only GitHub. Email/password accounts are handled separately by the AutoBot auth API.

- GitHub sign-in callback: `https://feat-autobot-login-register.autobot-staging-preview.pages.dev/auth/github/callback`
- Required Worker secrets: `GITHUB_AUTH_CLIENT_ID`, `GITHUB_AUTH_CLIENT_SECRET`, and `TOKEN_ENCRYPTION_KEY`.

The Pages Functions at `/api/*` and `/auth/*` proxy requests to the staging Worker on the same origin. This keeps browser sessions first-party on iOS Safari. The browser flow uses Authorization Code + PKCE (S256), one-time hashed state, encrypted PKCE verifier, and a random opaque server-side session. Session cookies are `HttpOnly; Secure; SameSite=Lax`; provider access tokens are never returned to the browser.

The Pages Preview alias above is the stable callback for this feature branch. Update the GitHub OAuth application's callback if the staging alias changes. Do not configure GitLab as a browser identity provider.

This setup is required before enabling private repository OAuth. Do not paste credentials into chat or commit them to Git.

## Fixed callback URLs

- GitHub App user authorization callback: `https://websandbox-autobot-staging.websandbox-autobot-staging.workers.dev/oauth/github/callback`
- GitLab OAuth redirect URI: `https://websandbox-autobot-staging.websandbox-autobot-staging.workers.dev/oauth/gitlab/callback`

The Worker must use these exact callback values. Do not use a Pages Preview URL as the OAuth callback; Preview URLs change between deployments.

## GitHub

Create a GitHub App from **GitHub → Settings → Developer settings → GitHub Apps → New GitHub App**.

Configure the callback URL above and enable user authorization. Prefer installation-based, repository-scoped access rather than a broad classic PAT. Start with Metadata: read, Contents: read, Pull requests: read. Enable Contents: write and Pull requests: write only when the user intends to create a branch/commit/open a PR and the approval gate is active.

Store the App ID, Client ID, Client Secret and private key as Cloudflare Worker secrets. Do not expose the private key to the browser.

## GitLab

Create an OAuth application from **GitLab → Preferences → Applications** (or the corresponding group application settings). Add the exact redirect URI above. Select only scopes needed for the enabled features: user identity and repository read access initially; add repository write / API permissions only when branch and Merge Request operations are ready.

Store the Application ID and Secret as Cloudflare Worker secrets.

## Cloudflare Worker secrets

Open **Cloudflare Dashboard → Workers & Pages → websandbox-autobot-staging → Settings → Variables and Secrets**. Add these as encrypted secrets, not plain text variables:

- `GITHUB_APP_ID`
- `GITHUB_CLIENT_ID`
- `GITHUB_CLIENT_SECRET`
- `GITHUB_PRIVATE_KEY`
- `GITLAB_CLIENT_ID`
- `GITLAB_CLIENT_SECRET`
- `TOKEN_ENCRYPTION_KEY` — 32 cryptographically random bytes, base64 encoded
- `OAUTH_STATE_HMAC_KEY` — independent cryptographically random secret

Use a password manager or a local secure generator to create the two independent cryptographic keys. Never reuse the same key for encryption and state signing. Do not send any secret value in this conversation.

## Release gate

The OAuth implementation is not enabled until:
1. Dedicated sign-in OAuth apps and callback URLs are configured, separately from repository OAuth apps.
2. All required Worker secrets are set.
3. The D1 migration is reviewed and applied to the staging database.
4. OAuth state replay, expiry, PKCE, token encryption/decryption, session expiry/revocation, CSRF and scope tests pass.
5. A private repository can be read without exposing tokens in browser storage, URLs, responses or logs.

The browser identity and email/password migrations are committed to the feature branch and the email/password schema is applied to staging D1. GitHub OAuth and transactional email credentials still require staging configuration.

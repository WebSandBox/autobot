# AutoBot browser OAuth — staging setup

## Supported browser identity

- GitHub OAuth is the only external browser identity provider currently enabled.
- Email/password registration and login are separate AutoBot auth flows.
- Repository-provider OAuth and browser identity OAuth remain separate flows.

## Callback URLs

The callback is selected from the hostname where sign-in starts:

| Sign-in origin | Exact GitHub OAuth callback |
| --- | --- |
| Feature Preview | `https://feat-autobot-login-register.autobot-staging-preview.pages.dev/auth/github/callback` |
| Custom Ask domain | `https://oauth.autobot.ai/oauth/callback/github` |

For the Preview origin, Pages `/auth/*` proxies the callback to the staging Worker. For `ask.autobot.ai`, the login page starts OAuth directly on `oauth.autobot.ai`; the Worker callback sets a secure session cookie scoped to `.autobot.ai` and redirects back to Ask.

**GitHub OAuth Apps accept one Authorization callback URL per app.** Set the callback to the exact URL for the environment being tested. To keep Preview and the custom domain working concurrently, create separate GitHub OAuth Apps and configure separate credentials; the current Worker configuration uses one `GITHUB_AUTH_CLIENT_ID` / `GITHUB_AUTH_CLIENT_SECRET` pair.

Do not use the bare domain, the `workers.dev` origin, or the repository-provider `/oauth/github/callback` route for browser identity.

## Required Worker configuration

Configure these as encrypted Worker secrets or the existing encrypted runtime-secrets vault:

- `GITHUB_AUTH_CLIENT_ID`
- `GITHUB_AUTH_CLIENT_SECRET`
- `TOKEN_ENCRYPTION_KEY` — base64 encoding of exactly 32 cryptographically random bytes
- `AUTOBOT_API_TOKEN` — Worker secret used as the runtime vault root key

Never paste secret values into chat or commit them to Git.

## Current staging topology

- Ask Pages project: `autobot-staging-preview`
- Ask custom hostname: `ask.autobot.ai` (attached; awaiting DNS verification)
- OAuth Worker: `websandbox-autobot-staging`
- OAuth custom hostname: `oauth.autobot.ai` (attached to the staging Worker)
- D1: `websandbox-autobot-staging`

The Cloudflare Zone remains Pending while Namecheap delegates the domain to `marge.ns.cloudflare.com` and `yoxall.ns.cloudflare.com`. Until that delegation is complete, the custom hostnames cannot be treated as publicly reachable.

## Security properties

The browser flow uses Authorization Code + PKCE (S256), one-time hashed state, an encrypted PKCE verifier, and a random opaque server-side session. Cookies are HttpOnly, Secure and SameSite=Lax. On the custom domain, the session cookie uses `Domain=.autobot.ai` so the Ask subdomain can read the session cookie; the OAuth state cookie remains scoped to the callback path.

Provider access tokens are never returned to the browser. Do not enable repository writes without the existing Approval Gate.

## Verification

GitHub Actions on the current feature branch passed Worker Tests and Proof HTML. The custom-domain callback, callback route, admin-origin allowlist, and email verification return-origin behavior are covered by tests.

End-to-end GitHub authorization still requires the GitHub OAuth App callback to match the selected environment and the custom domain's DNS delegation to become active.

# AutoBot browser authentication staging checklist

This branch adds the AutoBot-branded /login/ route and gates the root workspace on a server-side session.

## Before enabling provider sign-in

- Configure GITHUB_AUTH_CLIENT_ID and GITHUB_AUTH_CLIENT_SECRET for the dedicated GitHub identity OAuth app.
- Configure GITLAB_AUTH_CLIENT_ID and GITLAB_AUTH_CLIENT_SECRET for the dedicated GitLab identity OAuth app.
- Configure TOKEN_ENCRYPTION_KEY as a base64-encoded 32-byte key.
- Keep the repository-authorization OAuth apps and their credentials separate.
- Apply migrations/0003_browser_auth_sessions.sql to the staging D1 database only.

## Provider callback URLs

- GitHub browser sign-in: https://feat-autobot-login-register.autobot-staging-preview.pages.dev/auth/github/callback
- This callback is served by the Pages `/auth/*` proxy and must be the exact GitHub OAuth App Authorization callback URL. Do not use the bare Pages origin or the Worker `workers.dev` origin.

## Expected behavior

1. An unauthenticated visit to / is redirected to /login/.
2. Login and Register both use GitHub or GitLab Authorization Code + PKCE (S256). Register provisions an AutoBot identity on first successful provider authentication.
3. OAuth state is single-use, expires after ten minutes, and is bound to the initiating browser with a short-lived HttpOnly cookie.
4. Provider tokens are used only server-side. The browser receives an opaque HttpOnly session cookie and a CSRF token only from the authenticated session endpoint.
5. /api/v1/auth/session returns the current account or HTTP 401.
6. All repository writes continue to require the existing Approval Gate. Authentication alone never authorizes a write.

## Verification gate

- [ ] Cloudflare secrets configured (names above; values never committed).
- [ ] Staging D1 migration applied.
- [ ] Worker staging deployment updated.
- [ ] GitHub and GitLab login tested end-to-end on iPhone Safari and desktop.
- [ ] Session expiry, logout/revocation, CSRF, state replay and invalid-state tests passed.
- [ ] Unauthenticated dashboard redirect verified.
- [ ] Approval Gate regression tests passed.

Do not describe OAuth as live until every applicable check above has passed.

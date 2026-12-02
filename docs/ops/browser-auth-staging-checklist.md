# AutoBot browser authentication — staging checklist

This branch gates the root Ask workspace on a server-side AutoBot session.

## Callback selection

Choose the exact callback that matches the host used to start GitHub sign-in:

- Feature Preview: `https://feat-autobot-login-register.autobot-staging-preview.pages.dev/auth/github/callback`
- Custom Ask domain: `https://oauth.autobot.ai/oauth/callback/github`

A GitHub OAuth App has one Authorization callback URL. If Preview and the custom domain must both work at the same time, use separate GitHub OAuth Apps and separate Worker credentials. Do not set the callback to a bare domain or to the `workers.dev` origin.

## Expected behavior

1. An unauthenticated visit to Ask redirects to `/login/`.
2. Email/password login establishes a server-side session; email registration requires verification.
3. GitHub sign-in uses Authorization Code + PKCE (S256), one-time state, and a short-lived HttpOnly state cookie.
4. The custom-domain callback runs on `oauth.autobot.ai`, then returns to `ask.autobot.ai` with a shared-domain HttpOnly session cookie.
5. `/api/v1/auth/session` returns the current account or HTTP 401.
6. Logout revokes the server-side session and checks CSRF.
7. Repository writes continue to require the existing Approval Gate.

## Current verified state

- [x] Worker JavaScript syntax check.
- [x] Worker test suite passed on the feature branch.
- [x] Proof HTML passed.
- [x] Cloudflare Pages Preview deployed from the feature branch.
- [x] OAuth Worker staging deployed with the custom callback route.
- [x] Existing `AUTOBOT_API_TOKEN` secret binding and D1 binding preserved.
- [x] `oauth.autobot.ai` attached to the staging Worker.
- [x] `ask.autobot.ai` attached to the staging Pages project.
- [ ] Namecheap nameservers changed to Cloudflare and Zone becomes Active.
- [ ] Pages custom hostname verification and certificate issuance complete.
- [ ] GitHub OAuth App callback set to the custom-domain callback when testing `ask.autobot.ai`.
- [ ] End-to-end GitHub sign-in verified on iPhone Safari and desktop.
- [ ] Session expiry, logout/revocation, CSRF, replay and invalid-state behavior verified end-to-end.

Do not describe custom-domain OAuth as live until DNS, certificate validation, the GitHub callback setting, and the end-to-end login test all pass.

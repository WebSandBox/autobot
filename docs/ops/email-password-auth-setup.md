# AutoBot email/password authentication (staging)

The browser login page supports two identity methods only:
- AutoBot email/password accounts, verified by email.
- GitHub OAuth.

GitLab browser sign-in routes are disabled. GitLab repository-provider support is separate from account sign-in.

## D1 migration

Apply `migrations/0004_email_password_auth.sql` to the staging D1 database only. It adds password hash/salt and email verification state to `auth_users`, plus one-time verification and password-reset token tables.

Passwords are hashed with PBKDF2-HMAC-SHA-256 (310,000 iterations, unique random salt). The raw password is never stored. Session IDs are random opaque values; only their SHA-256 hashes are persisted, and the browser receives an HttpOnly, Secure cookie.

## Required Worker secrets / variables

Set these on the staging Worker `websandbox-autobot-staging`:

| Name | Type | Purpose |
| --- | --- | --- |
| `RESEND_API_KEY` | Secret | Resend API credential for transactional mail |
| `AUTH_EMAIL_FROM` | Variable | Verified sender, e.g. `AutoBot <auth@your-verified-domain>` |
| `DASHBOARD_ORIGIN` | Variable | AutoBot Pages Preview origin |
| `WORKER_ORIGIN` | Variable | Worker origin used by GitHub OAuth callback |

Keep existing `DB` and `TOKEN_ENCRYPTION_KEY`. The Pages Functions proxy `/api/*` and `/auth/*` to the Worker on the same origin, so browser session cookies remain first-party. GitHub's browser OAuth callback is `https://feat-autobot-login-register.autobot-staging-preview.pages.dev/auth/github/callback`; register that exact URL in the dedicated GitHub OAuth app. Do not put secret values in source control or chat.

Resend must have a verified sending domain before arbitrary users can receive verification and reset messages. If mail delivery is not configured, registration fails closed with a clear setup error; it does not create a usable account. The resend-verification endpoint can be used after mail is configured.

## Variables & Secrets administration page

Open the staging-only page manually at `/settings/variables-secrets/`. It is intentionally not linked from the main dashboard navigation.

- Unlock with the existing staging `AUTOBOT_API_TOKEN`; it is held in page memory only and is cleared after saving or locking.
- Enter one or more values and choose **Confirm & Save**. The form clears and collapses; the overview displays configured names only, never values.
- **Open Editor** requires the administrator token again. The page never uses localStorage/sessionStorage and never returns secret values from the API.
- The API accepts only the allowlisted configuration names and requires the bearer token plus a staging Pages origin.
- Values are encrypted with AES-GCM before being written to D1. The vault key is derived with HKDF from the existing `AUTOBOT_API_TOKEN`, which remains a Cloudflare Worker secret. Rotating that token without re-encrypting the vault makes stored values unreadable.
- This is AutoBot's encrypted runtime configuration vault, not Cloudflare's native Worker Variables and Secrets panel. The Worker reads the encrypted values at runtime; they are not written into Cloudflare's environment bindings.

Apply `migrations/0005_runtime_secrets_vault.sql` to staging D1 before using the page. Configure the GitHub OAuth client ID/secret, base64 32-byte `TOKEN_ENCRYPTION_KEY`, Resend API key and verified sender, and staging origins. The token encryption key must decode to exactly 32 bytes.

## Endpoints

- `POST /api/v1/auth/register` — { email, password }; creates a pending account and sends a verification link.
- `POST /api/v1/auth/verify-email` — { token }; consumes a one-time email-verification token.
- `POST /api/v1/auth/resend-verification` — { email }; generic response to avoid account enumeration.
- `POST /api/v1/auth/login` — { email, password }; creates an HttpOnly session after email verification.
- `POST /api/v1/auth/request-password-reset` — { email }; generic response.
- `POST /api/v1/auth/reset-password` — { token, password }; consumes a one-time reset token and revokes existing sessions.
- `GET /api/v1/auth/session` — returns the current session.
- `POST /api/v1/auth/logout` — requires the session CSRF token.

## Release gates

1. Configure the Resend sender domain and Worker secrets on staging.
2. Deploy the Worker and Pages Preview.
3. Exercise registration, delivery, verification, login, session persistence, logout, reset, and GitHub OAuth on mobile Safari.
4. Do not promote to production or merge this branch until those checks pass.

# Password authentication without email delivery

AutoBot password authentication is self-contained and does not use a transactional email provider.

## Runtime configuration

The Worker requires:
- `AUTH_PEPPER` — secret used by the password-hashing implementation.
- `AUTOBOT_API_TOKEN` — API and runtime-vault root secret.
- `DB` — the staging D1 database binding.
- `DASHBOARD_ORIGIN` and `WORKER_ORIGIN` — HTTPS origins used by the application.

No email API key, sender identity, SMTP account, or email-verification domain is required.

## Authentication endpoints

- `POST /api/v1/auth/register` — `{ email, password }`; creates an account immediately.
- `POST /api/v1/auth/login` — `{ email, password }`; creates a secure HttpOnly session.
- `GET /api/v1/auth/session` — returns the current browser session.
- `POST /api/v1/auth/logout` — revokes the current session after CSRF validation.

Passwords must be 12–128 characters. Email is used as the account identifier; the service does not send mail or claim that the address has been verified.

## Password recovery

Email-based password reset has been removed together with outbound email delivery. Users who lose their password must use an administrator-managed recovery process; do not expose password hashes or reset credentials.

## Staging verification

1. Confirm the Preview Worker has `AUTH_PEPPER`, `AUTOBOT_API_TOKEN`, and the D1 binding.
2. Register a test account.
3. Sign in with the same credentials and confirm the session cookie.
4. Verify `GET /api/v1/auth/session` returns the authenticated account.
5. Verify invalid credentials are rejected.

Existing email-verification and password-reset tables are retained as legacy schema for compatibility; the application no longer reads or writes them.

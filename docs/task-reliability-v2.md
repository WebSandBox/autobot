# Task Reliability v2 — staging

- Lease: 30 seconds; heartbeat target: every 10 seconds.
- Reaper: every minute, plus a synchronous expiry sweep before every claim.
- Default maximum: 4 total attempts (initial + 3 retries).
- Retry backoff: 5s, 15s, 45s with ±20% jitter. After the fourth failed/expired attempt the Task becomes terminal `failed`. Permanent error codes (`AUTH_INVALID`, `CONFIG_INVALID`, `INVALID_INPUT`, `PERMISSION_DENIED`, `UNSUPPORTED_OPERATION`, `POLICY_VIOLATION`) bypass retry.
- Fencing: every claim issues an opaque lease token and records `lease_owner`; heartbeat and completion require both to match and reject expired leases with HTTP 409.
- Expired leases are conditionally reclaimed using the exact prior lease token; active renewed leases cannot be reclaimed by a stale reaper snapshot.
- Prompt remains inert data. The staging runner must never execute arbitrary Task prompt text.

## D1
Apply `migrations/0002_task_reliability_v2.sql` exactly once to the isolated staging D1 database, after backup. This migration is additive and does not delete Task or event rows. Never apply to Production.

## Internal API
- `POST /internal/runner/claim` returns `job`, `leaseToken`, `leaseSeconds`.
- `POST /internal/runner/heartbeat` body: `{ id, leaseToken }`; matching `x-runner-id` required.
- `POST /internal/runner/complete` body includes `id`, `leaseToken`, `status`, optional output/error/errorCode.
- Scheduled Worker handler runs the lease reaper once per minute.

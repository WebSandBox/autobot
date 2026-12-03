# AutoBot Diagnostics and Code Mode Plan Contract

## Status

This is an isolated, Preview-first implementation on `feat/callscript-diagnostics-0001`. It adds a stable API diagnostic envelope and a **plan-only** Code Mode endpoint. It does not add a script runtime, provider executor, shell runner, database migration, or new dependency.

## Diagnostics contract

API errors retain the existing `error` string for compatibility and add:

```json
{
  "error": "Unauthorized",
  "diagnostic": {
    "code": "AUTOBOT_AUTH_1001",
    "title": "Authentication required",
    "status": 401,
    "retryable": false
  }
}
```

Initial stable code families:

| Code | Meaning |
|---|---|
| `AUTOBOT_AUTH_1001` | Authentication required |
| `AUTOBOT_AUTH_1002` | CSRF validation failed |
| `AUTOBOT_AUTH_1003` | Human approval required |
| `AUTOBOT_INPUT_1001` | Invalid JSON |
| `AUTOBOT_INPUT_1002` | Invalid request |
| `AUTOBOT_INPUT_1003` | Unsupported action |
| `AUTOBOT_INPUT_1004` | Payload too large |
| `AUTOBOT_RESOURCE_1001` | Resource not found |
| `AUTOBOT_STATE_1001` | State conflict, expiry or integrity failure |
| `AUTOBOT_PROVIDER_1001` | Provider/upstream failure |
| `AUTOBOT_SERVICE_1001` | Service unavailable |
| `AUTOBOT_SERVICE_1002` | Internal service error |

Codes are intended to be stable across message wording changes. New codes must be documented and covered by tests. Do not include secrets, raw provider responses, SQL errors or exception messages in public diagnostics.

## Callscript relationship and implementation boundary

The upstream [Callscript project](https://github.com/zskbot/callscript) is Apache-2.0 and demonstrates compiling model-authored JavaScript into an inert plan. Its full engine also includes an execution engine and dispatches mounted tools. AutoBot deliberately does **not** import or run that engine in this phase.

The AutoBot implementation is a smaller, strict JSON plan contract inspired by that architecture:
- JavaScript source is rejected. No `eval`, `Function`, VM, dynamic import or shell.
- Only four read-only tool names are accepted: `repository.inspect`, `repository.list_tree`, `repository.read_file`, and `plan.summarize`.
- The endpoint validates and returns data; it does not invoke any tool.
- Plans are limited to 12 steps, 16 KiB source and 32 KiB compiled JSON.
- Dependency references must exist and form an acyclic graph.
- Inputs must be plain JSON values; prototype keys, unsafe paths, excessive nesting and oversized values are rejected.
- A proposed repository change can be carried as `intent`, but the response marks the approval as `not_requested`. This endpoint does not create a D1 approval record.
- Any future execution adapter must revalidate the plan and route all writes through the existing immutable Approval Gate. The Approval Gate remains the only authorization path for provider writes.

## API

`POST /api/v1/code/plan`

Authentication:
- Service callers use the existing bearer token.
- Browser sessions use the existing session cookie and CSRF header.
- The endpoint is behind the same workspace-authentication boundary as other `/api/v1` APIs.

Request:

```json
{
  "source": "{\"version\":1,\"steps\":[{\"id\":\"inspect\",\"tool\":\"repository.inspect\",\"input\":{\"repository_id\":\"repo-123\"}}]}"
}
```

The `source` value is a JSON string containing:
- `version: 1`
- `steps`: 1–12 declarative steps, each with a unique id, allowlisted tool, JSON input and optional `depends_on`
- optional `intent`: a proposal description; it is not submitted for approval
- optional `output`: bounded JSON output metadata

Success response:
- `status: "plan_only"`
- `plan_sha256`: SHA-256 of the canonical plan representation
- `plan.execution.executable: false`
- `plan.execution.tools_invoked: 0`
- `plan.approval_gate.status: "not_requested"` when an intent is present

## Security invariants

1. Parsing is data-only. JavaScript text is not accepted.
2. The allowlist is read-only. No tool dispatch function is present in this module.
3. No external provider API is called from the plan endpoint.
4. No D1 table is read or written by the plan endpoint.
5. No approval is auto-created or auto-approved.
6. No branch, commit, PR/MR or merge operation is executed.
7. Existing auth, workspace isolation, CSRF and Approval Gate logic remain unchanged.

## Verification

Run:
- `npm ci`
- `npm test`
- `npm run check`

Worker Preview deployment and browser verification are separate gates. No Production deployment, DNS change, secret update, D1 migration or PR merge is included in this change.

# Approval Gate

## Actions requiring approval

- Creating, modifying, moving or deleting repository files.
- Running a command that changes workspace state.
- Installing dependencies or accessing external networks.
- Changing Git branches, committing, pushing or opening a pull request.
- Accessing deployment environments, secrets or production resources.

## Approval record

Every request should contain task ID, requesting agent, operation type, exact command or patch digest, target repository and paths, risk classification, expiry, decision, approver identity and timestamp.

Approval must bind to an immutable action digest. If the command, patch or target changes after approval, the approval is invalidated.

## Current API

The preview API can create and decide approval records through POST /api/tasks/:id/approvals. The browser UI and durable audit trail are not yet complete. Current in-memory approval records are not production-grade authorization.

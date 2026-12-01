# Logs and artifacts

## Log event schema

Each event should include task ID, event ID, timestamp, level, agent, message, command ID, exit code, duration and correlation ID.

## Artifact types

- plan.md — planner output and acceptance checklist.
- review.md — reviewer findings and test evidence.
- run-report.md — command execution summary.
- patch.diff — unified diff proposed by Coder.
- test-results.xml — machine-readable test output.

Artifacts must be immutable after approval. A new patch or rerun creates a new artifact version and invalidates approvals bound to older content.

The current API exposes in-memory logs and Markdown run reports. Durable artifact storage, retention controls and unified diff generation are pending.

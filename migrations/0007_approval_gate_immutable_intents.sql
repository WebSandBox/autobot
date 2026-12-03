-- 0007_approval_gate_immutable_intents.sql
-- Preview-only additive migration. Apply only to autobot-cloud-api-preview.
-- Existing workflow_approvals rows and migration history are preserved.

PRAGMA foreign_keys = ON;

-- Stores the exact, canonical action payload reviewed by the user. The payload
-- hash must match workflow_approvals.payload_sha256 and is never mutable.
CREATE TABLE IF NOT EXISTS approval_execution_intents (
  approval_id TEXT PRIMARY KEY
    REFERENCES workflow_approvals(id) ON DELETE RESTRICT,
  workspace_id TEXT NOT NULL,
  workflow_id TEXT NOT NULL,
  repository_id TEXT NOT NULL
    REFERENCES connected_repositories(id) ON DELETE RESTRICT,
  provider TEXT NOT NULL CHECK (provider IN ('github', 'gitlab')),
  repository_full_name TEXT NOT NULL,
  action TEXT NOT NULL CHECK (
    action IN ('create_branch', 'write_files', 'open_pull_request', 'open_merge_request', 'merge')
  ),
  base_ref TEXT NOT NULL,
  base_sha TEXT NOT NULL,
  target_branch TEXT,
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  payload_sha256 TEXT NOT NULL CHECK (
    length(payload_sha256) = 64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_approval_execution_intents_workspace
  ON approval_execution_intents(workspace_id, created_at DESC);

CREATE TRIGGER IF NOT EXISTS trg_approval_intent_matches_request
BEFORE INSERT ON approval_execution_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM workflow_approvals a
  WHERE a.id = NEW.approval_id
    AND a.workspace_id = NEW.workspace_id
    AND a.workflow_id = NEW.workflow_id
    AND a.repository_id = NEW.repository_id
    AND a.action = NEW.action
    AND a.payload_sha256 = NEW.payload_sha256
)
BEGIN
  SELECT RAISE(ABORT, 'approval intent does not match the approval request');
END;

CREATE TRIGGER IF NOT EXISTS trg_approval_intents_no_update
BEFORE UPDATE ON approval_execution_intents
BEGIN
  SELECT RAISE(ABORT, 'approval execution intents are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_approval_intents_no_delete
BEFORE DELETE ON approval_execution_intents
BEGIN
  SELECT RAISE(ABORT, 'approval execution intents are immutable');
END;

-- Append-only audit events. Each event is tied to the same immutable payload
-- hash so a later decision cannot silently authorize a different action.
CREATE TABLE IF NOT EXISTS approval_audit_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  approval_id TEXT NOT NULL
    REFERENCES workflow_approvals(id) ON DELETE RESTRICT,
  workflow_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'requested',
      'approved',
      'rejected',
      'expired',
      'invalidated',
      'execution_started',
      'execution_succeeded',
      'execution_failed'
    )
  ),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'system', 'service')),
  actor_id TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL CHECK (
    length(payload_sha256) = 64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  details_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details_json)),
  occurred_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_approval_audit_workspace_time
  ON approval_audit_events(workspace_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_approval_audit_approval_time
  ON approval_audit_events(approval_id, occurred_at ASC);

CREATE TRIGGER IF NOT EXISTS trg_approval_audit_matches_intent
BEFORE INSERT ON approval_audit_events
WHEN NOT EXISTS (
  SELECT 1
  FROM approval_execution_intents i
  JOIN workflow_approvals a ON a.id = i.approval_id
  WHERE i.approval_id = NEW.approval_id
    AND i.workspace_id = NEW.workspace_id
    AND i.workflow_id = NEW.workflow_id
    AND i.payload_sha256 = NEW.payload_sha256
    AND a.workspace_id = NEW.workspace_id
)
BEGIN
  SELECT RAISE(ABORT, 'audit event does not match an immutable approval intent');
END;

CREATE TRIGGER IF NOT EXISTS trg_approval_audit_no_update
BEFORE UPDATE ON approval_audit_events
BEGIN
  SELECT RAISE(ABORT, 'approval audit events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_approval_audit_no_delete
BEFORE DELETE ON approval_audit_events
BEGIN
  SELECT RAISE(ABORT, 'approval audit events are append-only');
END;

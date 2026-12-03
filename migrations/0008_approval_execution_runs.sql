-- 0008_approval_execution_runs.sql
-- Preview-only execution ledger. A unique approval row prevents duplicate provider writes.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS approval_execution_runs (
  id TEXT PRIMARY KEY,
  approval_id TEXT NOT NULL UNIQUE
    REFERENCES workflow_approvals(id) ON DELETE RESTRICT,
  workspace_id TEXT NOT NULL,
  workflow_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('github', 'gitlab')),
  state TEXT NOT NULL CHECK (state IN ('running', 'succeeded', 'failed')),
  operation_url TEXT,
  result_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(result_json)),
  error_code TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  UNIQUE(workspace_id, approval_id)
);

CREATE INDEX IF NOT EXISTS idx_approval_execution_runs_workspace
  ON approval_execution_runs(workspace_id, started_at DESC);

CREATE TRIGGER IF NOT EXISTS trg_approval_execution_run_matches_intent
BEFORE INSERT ON approval_execution_runs
WHEN NOT EXISTS (
  SELECT 1 FROM approval_execution_intents i
  WHERE i.approval_id = NEW.approval_id
    AND i.workspace_id = NEW.workspace_id
    AND i.workflow_id = NEW.workflow_id
    AND i.provider = NEW.provider
)
BEGIN
  SELECT RAISE(ABORT, 'execution run does not match approved intent');
END;

CREATE TRIGGER IF NOT EXISTS trg_approval_execution_run_identity_immutable
BEFORE UPDATE ON approval_execution_runs
WHEN NEW.id <> OLD.id
  OR NEW.approval_id <> OLD.approval_id
  OR NEW.workspace_id <> OLD.workspace_id
  OR NEW.workflow_id <> OLD.workflow_id
  OR NEW.provider <> OLD.provider
  OR NEW.started_at <> OLD.started_at
BEGIN
  SELECT RAISE(ABORT, 'execution run identity is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_approval_execution_run_state_transition
BEFORE UPDATE ON approval_execution_runs
WHEN NOT (
  OLD.state = 'running'
  AND NEW.state IN ('succeeded', 'failed')
)
BEGIN
  SELECT RAISE(ABORT, 'invalid execution run state transition');
END;

CREATE TRIGGER IF NOT EXISTS trg_approval_execution_runs_no_delete
BEFORE DELETE ON approval_execution_runs
BEGIN
  SELECT RAISE(ABORT, 'execution run ledger is immutable');
END;

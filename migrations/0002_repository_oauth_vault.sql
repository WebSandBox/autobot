-- 0002_repository_oauth_vault.sql
-- Staging-only schema proposal. Apply only after Worker OAuth handlers and
-- TOKEN_ENCRYPTION_KEY / OAuth application credentials are configured.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS oauth_sessions (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('github', 'gitlab')),
  workspace_id TEXT NOT NULL,
  state_hash TEXT NOT NULL UNIQUE,
  pkce_verifier_ciphertext TEXT NOT NULL,
  pkce_verifier_iv TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_oauth_sessions_expiry
  ON oauth_sessions(expires_at);

CREATE TABLE IF NOT EXISTS provider_connections (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('github', 'gitlab')),
  provider_user_id TEXT NOT NULL,
  provider_username TEXT NOT NULL,
  scopes TEXT NOT NULL DEFAULT '',
  access_token_ciphertext TEXT NOT NULL,
  access_token_iv TEXT NOT NULL,
  refresh_token_ciphertext TEXT,
  refresh_token_iv TEXT,
  token_expires_at TEXT,
  encryption_key_version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revoked_at TEXT,
  UNIQUE(workspace_id, provider, provider_user_id)
);

CREATE INDEX IF NOT EXISTS idx_provider_connections_workspace
  ON provider_connections(workspace_id, provider, revoked_at);

CREATE TABLE IF NOT EXISTS connected_repositories (
  id TEXT PRIMARY KEY,
  connection_id TEXT NOT NULL REFERENCES provider_connections(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('github', 'gitlab')),
  provider_repo_id TEXT NOT NULL,
  full_name TEXT NOT NULL,
  html_url TEXT NOT NULL,
  default_branch TEXT NOT NULL,
  visibility TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(connection_id, provider_repo_id)
);

CREATE INDEX IF NOT EXISTS idx_connected_repositories_connection
  ON connected_repositories(connection_id, full_name);

CREATE TABLE IF NOT EXISTS workflow_approvals (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  repository_id TEXT NOT NULL REFERENCES connected_repositories(id) ON DELETE CASCADE,
  workflow_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('create_branch', 'write_files', 'open_pull_request', 'open_merge_request', 'merge')),
  payload_sha256 TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'executed')),
  requested_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  decided_at TEXT,
  executed_at TEXT,
  decision_note TEXT
);

CREATE INDEX IF NOT EXISTS idx_workflow_approvals_pending
  ON workflow_approvals(workspace_id, status, expires_at);

CREATE TABLE IF NOT EXISTS ai_workflows (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  repository_id TEXT REFERENCES connected_repositories(id) ON DELETE SET NULL,
  provider TEXT,
  model TEXT,
  title TEXT NOT NULL,
  prompt TEXT NOT NULL,
  plan_json TEXT,
  status TEXT NOT NULL CHECK (status IN ('draft', 'planning', 'planned', 'awaiting_approval', 'running', 'completed', 'failed', 'cancelled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_workflows_workspace
  ON ai_workflows(workspace_id, created_at DESC);

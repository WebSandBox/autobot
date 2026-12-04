-- Persistent, revocable administrator sessions for the staging runtime vault.
CREATE TABLE IF NOT EXISTS autobot_admin_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_autobot_admin_sessions_expiry ON autobot_admin_sessions(expires_at);

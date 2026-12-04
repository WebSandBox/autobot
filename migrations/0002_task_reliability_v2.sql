-- Task Reliability v2 — apply once to isolated staging D1.
ALTER TABLE tasks ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0);
ALTER TABLE tasks ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 4 CHECK (max_attempts >= 1);
ALTER TABLE tasks ADD COLUMN lease_owner TEXT;
ALTER TABLE tasks ADD COLUMN lease_token TEXT;
ALTER TABLE tasks ADD COLUMN lease_expires_at TEXT;
ALTER TABLE tasks ADD COLUMN last_heartbeat_at TEXT;
ALTER TABLE tasks ADD COLUMN next_retry_at TEXT;
ALTER TABLE tasks ADD COLUMN last_error_code TEXT;
CREATE INDEX idx_tasks_retry_due ON tasks(status, next_retry_at, created_at);
CREATE INDEX idx_tasks_lease_expiry ON tasks(status, lease_expires_at);

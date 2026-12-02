-- Encrypted AutoBot runtime variables and secrets vault (staging).
-- Values are encrypted by the Worker using a key derived from AUTOBOT_API_TOKEN.
CREATE TABLE IF NOT EXISTS autobot_runtime_secrets (
  name TEXT PRIMARY KEY,
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

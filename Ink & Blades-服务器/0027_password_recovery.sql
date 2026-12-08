CREATE TABLE IF NOT EXISTS platform_recovery_code (
  user_id TEXT PRIMARY KEY REFERENCES platform_user(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  code_hint TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  rotated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS platform_password_reset_token (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  code_hint TEXT NOT NULL,
  issued_by TEXT NOT NULL REFERENCES platform_user(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_password_reset_token_user
  ON platform_password_reset_token(user_id, expires_at);

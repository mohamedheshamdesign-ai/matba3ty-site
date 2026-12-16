-- 005_remembered_sessions.sql — Print Calc Pro v2.0.3
-- Remembered-device sessions ("remember me on this phone"): long-lived
-- (30-day) login tokens that survive a PC restart, stored ONLY as a
-- SHA-256 hash of the token — the raw token is never written to disk.
-- Revoked by logout, by password change, by account disable/delete,
-- or one device at a time from the owner's devices list.
CREATE TABLE IF NOT EXISTS remembered_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL,
  device_label TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_remembered_sessions_username ON remembered_sessions(username);
CREATE INDEX IF NOT EXISTS idx_remembered_sessions_expires ON remembered_sessions(expires_at);

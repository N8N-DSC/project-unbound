-- Expand-only migration: passwordless magic-link login tokens (<1ms Web Crypto SHA-256 on Workers).
-- Never reuses auth_tokens PASSWORD_RESET/EMAIL_VERIFY purposes to prevent cross-purpose token replay.
CREATE TABLE IF NOT EXISTS magic_link_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_magic_link_user_used ON magic_link_tokens(user_id, used_at);

-- PROJECT: UNBOUND — Migration 0003: Post-Hardening Remediation (PH-01 & PH-03)
-- Expand-and-contract compliant on Node.js 24 + SQLite (ADR-0001).

-- PH-01: DB-backed cross-process provisioning lease & stale worker fencing
ALTER TABLE repository_integrations ADD COLUMN lease_owner TEXT;
ALTER TABLE repository_integrations ADD COLUMN lease_expires_at TEXT;

-- PH-03: Shared atomic SQLite-backed rate-limit buckets (cross-process & restart persistent)
CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_reset ON rate_limit_buckets(reset_at_ms);

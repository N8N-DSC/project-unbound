-- PROJECT: UNBOUND — Migration 0002: Hardening & Integrity
-- Decision: Standardized on Node.js 24 + SQLite (node:sqlite) for immediate hardening stage.
-- Expand-and-contract compliant: additive columns + append-only triggers + scoped unique index.

-- 1. Token revocation version on users (allows instant logout / suspension token invalidation)
ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1;

-- 2. Support non-exclusive issues cleanly (exclusive_claim = 0)
ALTER TABLE issue_claims ADD COLUMN is_exclusive INTEGER NOT NULL DEFAULT 1 CHECK (is_exclusive IN (0,1));
DROP INDEX IF EXISTS idx_issue_single_active_claim;
CREATE UNIQUE INDEX IF NOT EXISTS idx_issue_single_active_exclusive_claim
  ON issue_claims(issue_id) WHERE state = 'ACTIVE' AND is_exclusive = 1;

-- 3. Make audit_events truly append-only at the database layer
CREATE TRIGGER IF NOT EXISTS trg_audit_events_no_update
BEFORE UPDATE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit_events is append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_events_no_delete
BEFORE DELETE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit_events is append-only');
END;

-- 4. Index outbox_events for efficient consumer polling
CREATE INDEX IF NOT EXISTS idx_outbox_unpublished ON outbox_events(published, created_at);
CREATE INDEX IF NOT EXISTS idx_jobs_poll ON automation_jobs(state, next_run_at, lease_expires_at);

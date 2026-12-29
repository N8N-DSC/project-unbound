-- PROJECT: UNBOUND — Migration 0004: Phase 9 Operational Readiness & Community Governance
-- Expand-and-contract compliant on Node.js 24 + SQLite (ADR-0001).

-- 1. One-time auth tokens (ONLY SHA-256 hash stored, never raw tokens)
CREATE TABLE IF NOT EXISTS auth_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  purpose TEXT NOT NULL CHECK (purpose IN ('EMAIL_VERIFY','PASSWORD_RESET')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_purpose ON auth_tokens(user_id, purpose, used_at);

-- 2. Persistent idempotent scheduled job executions (restart-safe, never timer-only)
CREATE TABLE IF NOT EXISTS scheduled_runs (
  id TEXT PRIMARY KEY,
  job_name TEXT NOT NULL,
  window_key TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('RUNNING','SUCCEEDED','FAILED')),
  result_json TEXT,
  last_error TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  UNIQUE (job_name, window_key)
);

-- 3. Notification delivery retry columns
ALTER TABLE notification_deliveries ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 3;
ALTER TABLE notification_deliveries ADD COLUMN next_retry_at TEXT;

-- 4. Community Project Showcase (separate from canonical 17 registry projects)
CREATE TABLE IF NOT EXISTS project_showcase (
  id TEXT PRIMARY KEY,
  submitted_by TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  category TEXT NOT NULL,
  repo_url TEXT NOT NULL,
  demo_url TEXT,
  tech_stack_json TEXT NOT NULL DEFAULT '[]',
  safety_notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','UNDER_REVIEW','FEATURED','CHANGES_REQUESTED','ARCHIVED')),
  reviewer_id TEXT REFERENCES users(id),
  review_note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- 5. Idea Pitching & Roadmap Proposals (with mandatory improvement window for archive/removal)
CREATE TABLE IF NOT EXISTS community_proposals (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES users(id),
  proposal_type TEXT NOT NULL CHECK (proposal_type IN ('NEW_PROJECT','FEATURE','RESEARCH_TRACK','IMPROVEMENT','RETAIN','PAUSE','ARCHIVE','REMOVAL_REVIEW')),
  target_project_id TEXT REFERENCES projects(id),
  title TEXT NOT NULL,
  problem_statement TEXT NOT NULL,
  proposed_solution TEXT NOT NULL,
  technical_value_rationale TEXT NOT NULL,
  risk_notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IMPROVEMENT_WINDOW','UNDER_REVIEW','APPROVED','DEFERRED','ARCHIVED','REJECTED')),
  improvement_window_ends_at TEXT,
  decided_by TEXT REFERENCES users(id),
  decision_note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- 6. Community Governance Voting (verified members only; popularity != sole measure of technical value)
CREATE TABLE IF NOT EXISTS proposal_votes (
  id TEXT PRIMARY KEY,
  proposal_id TEXT NOT NULL REFERENCES community_proposals(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  vote TEXT NOT NULL CHECK (vote IN ('SUPPORT','IMPROVE','CONCERN','ABSTAIN')),
  rationale TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (proposal_id, user_id)
);

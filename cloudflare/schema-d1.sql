-- 0001_initial_schema.sql
-- PROJECT: UNBOUND — Initial D1/SQLite Compatible Schema (v1)
-- Covers all 39 core tables from Section 19.
-- Migration policy: expand-and-contract. Never drop/alter breaking columns in one release.
-- All timestamps stored in UTC ISO-8601 format.


-- 1. Schema migrations ledger
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  checksum TEXT NOT NULL,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- 2. Users & Identity
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0,1)),
  password_hash TEXT,
  account_state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (account_state IN ('PENDING','ACTIVE','SUSPENDED','LEFT','REVOKED','DELETED')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS external_identities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  provider TEXT NOT NULL,
  external_id TEXT NOT NULL,
  username TEXT,
  verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0,1)),
  last_synced_version TEXT,
  last_synced_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'SYNCED',
  last_error TEXT,
  reconciliation_status TEXT NOT NULL DEFAULT 'OK',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (provider, external_id)
);

CREATE TABLE IF NOT EXISTS contributor_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  display_name TEXT NOT NULL,
  bio TEXT DEFAULT '',
  interests_json TEXT NOT NULL DEFAULT '[]',
  skills_json TEXT NOT NULL DEFAULT '[]',
  timezone TEXT NOT NULL DEFAULT 'UTC',
  public_profile INTEGER NOT NULL DEFAULT 1 CHECK (public_profile IN (0,1)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- 3. Projects & Specs
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  project_number INTEGER NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  problem TEXT NOT NULL,
  category TEXT NOT NULL,
  spec_version TEXT NOT NULL,
  spec_path TEXT NOT NULL,
  governance_status TEXT NOT NULL CHECK (governance_status IN ('PROPOSED','UNDER_REVIEW','APPROVED','PAUSED','ARCHIVED')),
  development_status TEXT NOT NULL CHECK (development_status IN ('PLANNING','ACTIVE','BLOCKED','TESTING','MAINTENANCE')),
  release_status TEXT NOT NULL CHECK (release_status IN ('DRAFT','VALIDATING','APPROVED','PUBLISHED','DEPLOYED','ROLLED_BACK')),
  deployment_status TEXT NOT NULL CHECK (deployment_status IN ('NOT_DEPLOYED','DEPLOYING','HEALTHY','DEGRADED','FAILED','ROLLED_BACK')),
  maintenance_status TEXT NOT NULL CHECK (maintenance_status IN ('ACTIVE_MAINTENANCE','NEEDS_MAINTENANCE','PAUSED')),
  participation_status TEXT NOT NULL CHECK (participation_status IN ('OPEN','PILOT_READY','SPEC_REQUIRED','PAUSED')),
  risk_class TEXT NOT NULL CHECK (risk_class IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  safety_notice TEXT NOT NULL,
  github_repo TEXT,
  demo_url TEXT,
  latest_release TEXT,
  registry_version TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS project_spec_versions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  spec_version TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  spec_path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','UNDER_REVIEW','APPROVED','SUPERSEDED')),
  approved_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (project_id, spec_version)
);

-- 4. Memberships & Scoped Role Grants
CREATE TABLE IF NOT EXISTS project_memberships (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (state IN ('REQUESTED','VERIFIED','ACTIVE','SUSPENDED','LEFT','REVOKED')),
  interests_json TEXT NOT NULL DEFAULT '[]',
  joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  version INTEGER NOT NULL DEFAULT 1,
  UNIQUE (project_id, user_id)
);

CREATE TABLE IF NOT EXISTS project_role_grants (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  scope_type TEXT NOT NULL CHECK (scope_type IN ('project','org')),
  project_id TEXT REFERENCES projects(id),
  role TEXT NOT NULL CHECK (role IN ('VISITOR','CONTRIBUTOR','TRUSTED_CONTRIBUTOR','MODULE_COORDINATOR','REVIEWER','PROJECT_LEAD','MAINTAINER','ORG_ADMIN')),
  granted_by TEXT REFERENCES users(id),
  reason TEXT NOT NULL DEFAULT '',
  is_temporary INTEGER NOT NULL DEFAULT 0 CHECK (is_temporary IN (0,1)),
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((scope_type = 'org' AND project_id IS NULL) OR (scope_type = 'project' AND project_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_role_grants_user ON project_role_grants(user_id, scope_type, project_id, revoked_at);

-- 5. Modules
CREATE TABLE IF NOT EXISTS project_modules (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  UNIQUE (project_id, slug)
);

CREATE TABLE IF NOT EXISTS module_ownership (
  id TEXT PRIMARY KEY,
  module_id TEXT NOT NULL REFERENCES project_modules(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  ownership_type TEXT NOT NULL DEFAULT 'COORDINATOR' CHECK (ownership_type IN ('COORDINATOR','BACKUP','REVIEWER')),
  assigned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (module_id, user_id, ownership_type)
);

-- 6. Issues, Atomic Claims, Collaboration Groups, Dependencies
CREATE TABLE IF NOT EXISTS issues (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  external_id TEXT,
  provider TEXT NOT NULL DEFAULT 'platform',
  title TEXT NOT NULL,
  problem_statement TEXT NOT NULL,
  outcome TEXT NOT NULL DEFAULT '',
  acceptance_criteria TEXT NOT NULL DEFAULT '',
  module_slug TEXT,
  priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLAIMED','IN_REVIEW','BLOCKED','DONE','CLOSED')),
  exclusive_claim INTEGER NOT NULL DEFAULT 1 CHECK (exclusive_claim IN (0,1)),
  related_adr_id TEXT,
  testing_requirements TEXT DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  last_synced_version TEXT,
  last_synced_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'LOCAL_ONLY',
  last_error TEXT,
  reconciliation_status TEXT NOT NULL DEFAULT 'OK',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_issues_project_status ON issues(project_id, status);

CREATE TABLE IF NOT EXISTS issue_claims (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issues(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (state IN ('ACTIVE','RELEASED','REASSIGNED','HANDOVER_PENDING','COMPLETED')),
  reason TEXT DEFAULT '',
  claimed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_activity_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  released_at TEXT
);

-- Enforces atomic exclusivity at the database level: at most ONE ACTIVE claim per issue.
CREATE UNIQUE INDEX IF NOT EXISTS idx_issue_single_active_claim
  ON issue_claims(issue_id) WHERE state = 'ACTIVE';

CREATE TABLE IF NOT EXISTS issue_collaborators (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issues(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL DEFAULT 'COLLABORATOR',
  joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (issue_id, user_id)
);

CREATE TABLE IF NOT EXISTS issue_dependencies (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issues(id),
  depends_on_issue_id TEXT NOT NULL REFERENCES issues(id),
  relation TEXT NOT NULL DEFAULT 'BLOCKS' CHECK (relation IN ('BLOCKS','RELATED','DUPLICATE_CANDIDATE')),
  UNIQUE (issue_id, depends_on_issue_id, relation),
  CHECK (issue_id != depends_on_issue_id)
);

-- 7. Architecture Decision Records
CREATE TABLE IF NOT EXISTS architecture_decisions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  adr_code TEXT NOT NULL,
  title TEXT NOT NULL,
  context TEXT NOT NULL,
  problem TEXT NOT NULL,
  alternatives TEXT NOT NULL DEFAULT '',
  tradeoffs TEXT NOT NULL DEFAULT '',
  decision TEXT NOT NULL,
  rationale TEXT NOT NULL DEFAULT '',
  consequences TEXT NOT NULL DEFAULT '',
  author_id TEXT REFERENCES users(id),
  approver_id TEXT REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'PROPOSED' CHECK (status IN ('PROPOSED','UNDER_REVIEW','APPROVED','SUPERSEDED','REJECTED')),
  superseded_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  approved_at TEXT,
  UNIQUE (project_id, adr_code)
);

-- 8. Pull Requests & Reviews
CREATE TABLE IF NOT EXISTS pull_requests (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  issue_id TEXT REFERENCES issues(id),
  external_id TEXT,
  provider TEXT NOT NULL DEFAULT 'github',
  pr_number INTEGER,
  title TEXT NOT NULL,
  branch TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('DRAFT','READY_FOR_REVIEW','CHECKS_RUNNING','REVIEW_REQUIRED','CHANGES_REQUESTED','APPROVED','MERGE_QUEUED','MERGED','BLOCKED','CONFLICTING','CLOSED','SUPERSEDED')),
  changed_files_json TEXT NOT NULL DEFAULT '[]',
  head_sha TEXT,
  last_synced_version TEXT,
  last_synced_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'SYNCED',
  last_error TEXT,
  reconciliation_status TEXT NOT NULL DEFAULT 'OK',
  author_id TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (project_id, provider, external_id)
);

CREATE TABLE IF NOT EXISTS pull_request_reviews (
  id TEXT PRIMARY KEY,
  pull_request_id TEXT NOT NULL REFERENCES pull_requests(id),
  reviewer_id TEXT REFERENCES users(id),
  verdict TEXT NOT NULL CHECK (verdict IN ('COMMENT','APPROVE','CHANGES_REQUESTED','AI_ADVISORY')),
  summary TEXT NOT NULL DEFAULT '',
  commit_sha TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS pull_request_dependencies (
  id TEXT PRIMARY KEY,
  pull_request_id TEXT NOT NULL REFERENCES pull_requests(id),
  depends_on_pr_id TEXT NOT NULL REFERENCES pull_requests(id),
  relation TEXT NOT NULL DEFAULT 'DEPENDS_ON' CHECK (relation IN ('DEPENDS_ON','OVERLAPS_FILE','SHARED_MODULE','SCHEMA_CONFLICT','API_CONFLICT')),
  UNIQUE (pull_request_id, depends_on_pr_id, relation)
);

-- 9. Contributions, Outcomes & Disputes
CREATE TABLE IF NOT EXISTS contributions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('CODE','RESEARCH','DESIGN','DOCUMENTATION','TESTING','REVIEW','MENTORING','MAINTENANCE','BUG_REPORT','INCIDENT_RESPONSE','ARCHITECTURE','DATA_PREP')),
  reference_type TEXT,
  reference_id TEXT,
  co_authors_json TEXT NOT NULL DEFAULT '[]',
  summary TEXT NOT NULL,
  evidence_url TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS contribution_outcomes (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('MERGED','CHANGES_REQUESTED','SUPERSEDED','DUPLICATE','DEFERRED','REJECTED','CONVERTED_TO_ANOTHER_ISSUE')),
  reason TEXT NOT NULL DEFAULT '',
  recorded_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS contribution_disputes (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  contribution_id TEXT REFERENCES contributions(id),
  raised_by TEXT NOT NULL REFERENCES users(id),
  against_user_id TEXT REFERENCES users(id),
  reason TEXT NOT NULL,
  evidence TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','UNDER_REVIEW','RESOLVED','DISMISSED')),
  resolver_id TEXT REFERENCES users(id),
  resolution TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  resolved_at TEXT
);

-- 10. GitHub Integration & Webhooks
CREATE TABLE IF NOT EXISTS repository_integrations (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL UNIQUE REFERENCES projects(id),
  provider TEXT NOT NULL DEFAULT 'github',
  external_id TEXT,
  repo_full_name TEXT NOT NULL UNIQUE,
  default_branch TEXT NOT NULL DEFAULT 'main',
  provisioning_state TEXT NOT NULL DEFAULT 'PENDING' CHECK (provisioning_state IN ('PENDING','VALIDATED','CREATED','RULES_APPLIED','VERIFIED','NEEDS_APPROVAL','FAILED')),
  last_completed_step TEXT,
  last_synced_version TEXT,
  last_synced_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'PENDING',
  last_error TEXT,
  reconciliation_status TEXT NOT NULL DEFAULT 'OK',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS repository_permissions (
  id TEXT PRIMARY KEY,
  integration_id TEXT NOT NULL REFERENCES repository_integrations(id),
  subject TEXT NOT NULL,
  expected_permission TEXT NOT NULL,
  actual_permission TEXT,
  last_synced_at TEXT,
  reconciliation_status TEXT NOT NULL DEFAULT 'OK',
  UNIQUE (integration_id, subject)
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'github',
  delivery_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  signature_valid INTEGER NOT NULL CHECK (signature_valid IN (0,1)),
  payload_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED','PROCESSED','DUPLICATE','REJECTED','FAILED')),
  error TEXT,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (provider, delivery_id)
);

-- 11. Orchestration, Jobs, Outbox/Inbox
CREATE TABLE IF NOT EXISTS automation_jobs (
  id TEXT PRIMARY KEY,
  command TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload_json TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING','QUEUED','LEASED','RUNNING','SUCCEEDED','RETRY_WAIT','NEEDS_APPROVAL','DEAD_LETTER','CANCELLED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  lease_owner TEXT,
  lease_expires_at TEXT,
  next_run_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS automation_job_attempts (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES automation_jobs(id),
  attempt_number INTEGER NOT NULL,
  worker_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('STARTED','SUCCEEDED','FAILED')),
  error TEXT,
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  finished_at TEXT
);

CREATE TABLE IF NOT EXISTS outbox_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  aggregate_type TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS inbox_events (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  processed INTEGER NOT NULL DEFAULT 0 CHECK (processed IN (0,1)),
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- 12. Notifications
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  event_id TEXT,
  channel TEXT NOT NULL DEFAULT 'IN_APP' CHECK (channel IN ('IN_APP','EMAIL','GITHUB')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (user_id, event_id, channel)
);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id TEXT PRIMARY KEY,
  notification_id TEXT NOT NULL REFERENCES notifications(id),
  provider TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('PENDING','SENT','DEFERRED','FAILED')),
  attempt INTEGER NOT NULL DEFAULT 1,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- 13. Incidents & Governance Decisions
CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects(id),
  severity TEXT NOT NULL CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  incident_type TEXT NOT NULL,
  title TEXT NOT NULL,
  affected_resources TEXT DEFAULT '',
  detection_source TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'DETECTED' CHECK (state IN ('DETECTED','TRIAGED','CONTAINED','INVESTIGATING','RESOLVING','VERIFYING','RESOLVED','REOPENED','FALSE_POSITIVE')),
  containment TEXT DEFAULT '',
  owner_id TEXT REFERENCES users(id),
  evidence_json TEXT NOT NULL DEFAULT '[]',
  resolution TEXT,
  verified_by TEXT REFERENCES users(id),
  preventive_action TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS incident_events (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id),
  actor_id TEXT REFERENCES users(id),
  event_note TEXT NOT NULL,
  new_state TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS governance_decisions (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects(id),
  decision_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  rationale TEXT NOT NULL,
  decided_by TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PROPOSED','APPROVED','REJECTED','REVOKED')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- 14. Releases & Deployments
CREATE TABLE IF NOT EXISTS releases (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  version_tag TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'DRAFT' CHECK (state IN ('DRAFT','VALIDATING','APPROVED','PUBLISHED','DEPLOYED','ROLLED_BACK')),
  external_id TEXT,
  provider TEXT NOT NULL DEFAULT 'github',
  artifact_sha256 TEXT,
  approved_by TEXT REFERENCES users(id),
  last_synced_version TEXT,
  last_synced_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'LOCAL_ONLY',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (project_id, version_tag)
);

CREATE TABLE IF NOT EXISTS deployments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  release_id TEXT REFERENCES releases(id),
  environment TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('NOT_DEPLOYED','DEPLOYING','HEALTHY','DEGRADED','FAILED','ROLLED_BACK')),
  health_url TEXT,
  last_checked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- 15. Datasets, Model Evaluations & Context Exports
CREATE TABLE IF NOT EXISTS dataset_records (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  name TEXT NOT NULL,
  provenance TEXT NOT NULL,
  license TEXT NOT NULL,
  consent_verified INTEGER NOT NULL DEFAULT 0 CHECK (consent_verified IN (0,1)),
  classification TEXT NOT NULL DEFAULT 'SYNTHETIC' CHECK (classification IN ('PUBLIC','SYNTHETIC','INTERNAL','CONFIDENTIAL','RESTRICTED')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS model_evaluations (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  model_name TEXT NOT NULL,
  dataset_id TEXT REFERENCES dataset_records(id),
  metrics_json TEXT NOT NULL,
  baseline_notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS context_exports (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  format TEXT NOT NULL CHECK (format IN ('MARKDOWN','JSON','STARTER_PROMPT')),
  scope TEXT NOT NULL DEFAULT 'FULL',
  spec_version TEXT NOT NULL,
  spec_hash TEXT NOT NULL,
  registry_version TEXT NOT NULL,
  is_stale INTEGER NOT NULL DEFAULT 0 CHECK (is_stale IN (0,1)),
  warnings_json TEXT NOT NULL DEFAULT '[]',
  content_hash TEXT NOT NULL,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- 16. Append-Only Audit Events & Quota Usage Records
CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  authorization_context TEXT DEFAULT '',
  previous_state_json TEXT,
  new_state_json TEXT,
  result TEXT NOT NULL CHECK (result IN ('SUCCEEDED','DENIED','FAILED')),
  correlation_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_resource ON audit_events(resource_type, resource_id, created_at);

CREATE TABLE IF NOT EXISTS usage_records (
  id TEXT PRIMARY KEY,
  service TEXT NOT NULL,
  metric TEXT NOT NULL,
  amount REAL NOT NULL,
  quota_limit REAL,
  period TEXT NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- 17. Upload metadata (private by default, isolated per project)
CREATE TABLE IF NOT EXISTS file_uploads (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  uploader_id TEXT NOT NULL REFERENCES users(id),
  original_name TEXT NOT NULL,
  stored_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'PRIVATE' CHECK (visibility IN ('PRIVATE','PROJECT_MEMBERS')),
  scan_status TEXT NOT NULL DEFAULT 'BASIC_CHECKED' CHECK (scan_status IN ('BASIC_CHECKED','CLEAN','QUARANTINED')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);


-- 0002_hardening.sql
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


-- 0003_remediation.sql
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


-- 0004_phase9_ops_and_community.sql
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

-- 0005_magic_links.sql
CREATE TABLE IF NOT EXISTS magic_link_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_magic_link_user_used ON magic_link_tokens(user_id, used_at);

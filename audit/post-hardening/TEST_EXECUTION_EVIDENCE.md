# TEST EXECUTION EVIDENCE — POST-HARDENING AUDIT

All commands executed read-only against isolated temp databases on 2026-12-29 (Windows, Node.js `v24.12.0`, SQLite `3.50.4`).

## 1. Baseline Checks
- `node -v` → `v24.12.0`
- `sqlite_version()` → `3.50.4`
- `git log -n 5 --oneline` → `fatal: your current branch 'main' does not have any commits yet`
- `git status -s` → all project files untracked (`??`)

## 2. Existing Regression Suite (Unmodified)
Command: `node --test tests/unbound.test.js`
Result: **10/10 passed, 0 failed, 883.25 ms**

### Regression Test Quality Assessment
- **Strong:**
  - `registry validates schema strictly...` actually tests lifecycle update propagation (would have failed pre-hardening) and `spec_path` traversal.
  - `migrations are idempotent...` actually verifies DB-level `BEFORE UPDATE`/`BEFORE DELETE` triggers and email redaction.
  - `multi-connection concurrent claims...` uses **2 real independent `openSqliteDb(dbPath)` handles** against a file-backed DB (genuine contention test).
  - `webhook rejects forged deliveries...` directly reproduces the replay-poisoning attack.
  - `HTTP API regressions...` hits the real router for expired force-release, attribution spoof, anon export DB writes, and upload cross-project isolation.
- **Weak / Missing Coverage (Hidden Gaps):**
  - No multi-**process** test for `provisionRepositorySaga` (hid **PH-01**).
  - No assertion that `runJobBatch` actually executes work or marks `inbox_events.processed = 1` (hid **PH-02**).
  - No rate-limit test with rotating `X-Forwarded-For` (hid **PH-03**).
  - No upload test with `<script>` after byte 4096, symlinks, or EXIF JPEG (hid **PH-04**).
  - No free-text secret test in `recordAudit` (hid **PH-05**).
  - No AWS/Slack/URL secret test in `buildContextExport` (hid **PH-06**).
  - No org-incident/cross-project-dispute/re-resolve/password-length/`evidenceUrl` tests (hid **PH-07**).
  - Provisioning, reconciliation, and AI tests use **mocks only** (no live GitHub/AI integration exercised).

## 3. Audit Script Outputs
Scripts preserved in `audit/post-hardening/`:
- `run_security_audit.mjs` (exit code `0`) — key outputs:
  - `A_webhooks`: `forgedErr: 401`, `rowsInsertedOnForged: 0`, `validAcceptedAfterForged: true`, `missingSecretErr: 503`, `oversizedErr: 413`, `duplicateDetected: true`, `nonJsonGarbageAccepted: true`, `hugeHeadersAccepted: true`
  - `B_authorization`: `suspendedIssueStatus: 403`, `revokedIssueStatus: 403`, `revokedRejoinStatus: 403`, `expiredForceReleaseStatus: 403`, `crossProjectIssueStatus: 403`, `crossOrgAdminStatus: 403`, `spoofByContribStatus: 403`, `orgIncidentByRandomUserStatus: 201`, `crossProjectDisputeContributionRefStatus: 201`, `disputeReResolveOverwritesStatus: { first: 200, second: 200 }`, `jsUrlAndBadCoAuthorsStatus: 201`
  - `C_exports`: `issueTitlePatBlocked: true`, `adrDecisionGroqBlocked: true`, `awsLeaked: true`, `slackLeaked: true`, `basicAuthUrlLeaked: true`, `anonWritesDbRows: 0`, `anonExposesProposedInternalAdr: true`, `specPathTraversalBlocked: true`
  - `D_uploads`: `projectIdTraversal: INVALID_SLUG`, `invalidJson: 415`, `fakePdf: 415`, `oversized: 413`, `lateScriptAfter4KB: { ok: true }`, `symlinkTested: false`, `fkFailureOrphanExists: false`, `exifMetadataPreservedOnDisk: true`
  - `E_audit`: `updateBlockedByTrigger: true`, `deleteBlockedByTrigger: true`, `triggerBypassableByDbOwner: true`, `freeTextTokenLeakedInAuditNewState: true`, `freeTextEmailLeakedInAuditNewState: true`, `authCtxLeakedInAudit: true`
  - `F_orchestration_auth_backup_schema`: `silentNoOpJobMarkedSucceeded: true`, `inboxEventsProcessedAfterJobRun: 0`, `rateLimitBypassedBySpoofedXff: true`, `rateLimitStatuses: [401,401,401,401]`, `backupRestoredVerified: true`, `corruptBackupRejected: true`, `secretRotationInvalidatesToken: true`, `totalTables: 41`, `unusedTablesCount: 10`
- `run_multiprocess_audit.mjs` + `worker_child.mjs` (exit code `0`) — key outputs:
  - `mp_issue_claims`: `processes: 4, winners: 1, conflicts: 3, activeClaimsInDb: 1`
  - `mp_provisioning_race`: `processes: 2, createRepoCalledCount: 2, crossProcessDuplicateRepoCreationPossible: true`
  - `mp_job_leasing`: `processes: 4, workersThatGotJob: 1`
  - `mp_stale_worker_fencing`: `staleComplete.fencedOut: true`, `freshComplete.completed: true`
  - `mp_duplicate_webhooks`: `deliveryRows: 1, jobRows: 1`
  - `mp_pr_sync`: `finalVersion: "10", state: "MERGED"`
  - `wal_check`: `journal_mode: "wal", integrity_check: "ok", walExists: true`
- Password-length check (isolated inline script, `AUTH_RATE_LIMIT: 1000`):
  - `huge50kPasswordStatus: 201, ms: 47`

# POST-HARDENING SECURITY AUDIT — PROJECT: UNBOUND

**Audit Type:** Independent adversarial post-hardening audit (AUDIT-ONLY; zero app files modified)
**Audit Date:** 2026-12-29 (IST)
**Baseline:** Node.js `v24.12.0` | SQLite `3.50.4` (`node:sqlite`, `ExperimentalWarning`) | Git branch `main` (**0 commits yet — all files untracked**)
**Isolated Testing:** Every check ran against fresh temporary SQLite databases (`os.tmpdir()`); `data/unbound.db` was never modified.

---

## Final Verdict

**`READY FOR INTERNAL TESTING`**

*(NOT ready for Controlled Pilot or Public Launch. All original P0 authorization/webhook/upload-traversal/claim-race bugs are verified fixed, **but five P1 reliability/security defects** remain open — cross-process provisioning race, silent no-op job consumer, spoofable rate limiter, upload >4 KB script/EXIF/symlink gaps, and free-text secret leakage in audit records — alongside missing external Gate 0 approvals, DPDP legal review, and live GitHub/OAuth integration.)*

---

## 1. Architecture Honesty Verification

| Component | Actual Status | Evidence |
|---|---|---|
| Node.js 24 + SQLite (`node:sqlite`) | `IMPLEMENTED` | `src/core/db.js`, WAL mode verified (`journal_mode: "wal"`, `integrity_check: "ok"`). Single authoritative DB model matches ADR-0001. |
| Cloudflare D1 deferral | `DEFERRED` | `wrapD1` removed; `src/worker.js` returns `501`; `wrangler.toml` marked deferred. |
| Background worker execution (`outbox_events`, `automation_jobs`, `inbox_events`) | `PARTIALLY_IMPLEMENTED` | `drainOutbox` and `runJobBatch` run every 5s in `src/server.js`, **but no handlers are registered**, so jobs are silently marked `SUCCEEDED` as no-ops and `inbox_events.processed` stays `0` forever. |
| GitHub repository provisioning & reconciliation | `MOCKED` | Saga & `reconcileRepository` exist and pass mock tests; **no live GitHub App HTTP client exists**; cross-process race reproduced. |
| AI provider integrations | `MOCKED` | `src/modules/ai.js` enforces policy guards via mock `providerFn` only; **no Gemini/Groq/Workers AI HTTP calls exist**. |
| Upload security | `PARTIALLY_IMPLEMENTED` | Mounted with auth + slug/MIME/magic-byte/JSON checks + DB-first write. Missing full-file text scan, symlink `realpathSync`, EXIF stripping, and malware AV (`GAP-009`). |
| Database schema consumers | `PARTIALLY_IMPLEMENTED` | **41 tables** exist; **10 tables have zero `src/` references** (`dataset_records`, `deployments`, `governance_decisions`, `issue_dependencies`, `model_evaluations`, `module_ownership`, `pull_request_dependencies`, `pull_request_reviews`, `releases`, `repository_permissions`). |
| API & frontend integration | `PARTIALLY_IMPLEMENTED` | Core public catalogue, auth/logout, issue create/claim/release/collaborate, ADR propose, contribution log, and admin job trigger work. Still missing UI for ADR approval, dispute/incident flows, uploads, PR overlaps, and audit log viewing. |
| Backup & restoration | `IMPLEMENTED` | Streaming SHA-256 + staging-file `integrity_check` before atomic rename verified. Off-host encrypted storage is `NOT_IMPLEMENTED`. |
| Rate limiting | `PARTIALLY_IMPLEMENTED` | In-process `Map` only; **100% bypassed via spoofed `X-Forwarded-For` header**. |
| Monitoring & incident management | `PARTIALLY_IMPLEMENTED` | DB records + state machine + `/api/admin/overview` exist; no external alerting, metrics sink, or runbook automation. |
| Live GitHub Actions CI & SHA pinning | `NOT_IMPLEMENTED` | `templates/project-repo/.github/workflows/ci.yml` still pins `actions/checkout@v4` (mutable tag — `GAP-008`). |

---

## 2. Newly Discovered Post-Hardening Findings

### PH-01 — Cross-Process Race Condition in `provisionRepositorySaga`
- **Severity:** `P1`
- **Affected Files & Lines:** `src/modules/github.js:103-140`
- **Root Cause:** `const activeProvisions = new Set();` only locks within a single Node.js event loop. Separate OS processes do not share memory, and no DB-level atomic provisioning lease exists.
- **Reproduction:** Spawned 2 OS processes via `audit/post-hardening/run_multiprocess_audit.mjs` calling `provisionRepositorySaga` concurrently on approved `fine-print-assassin` with 250 ms simulated GitHub latency.
- **Actual Result:** `createRepoCalledCount: 2`; **both** `proc-A` and `proc-B` called `createRepoFromTemplate`, and `proc-A` returned `proc-B`'s `external_id`.
- **Expected Behaviour:** Exactly 1 process acquires a persistent DB lease (`provisioning_state = 'CREATING'` or `lease_expires_at` via `BEGIN IMMEDIATE` `UPDATE ... WHERE`); the second receives `409 PROVISION_IN_PROGRESS`.
- **Impact:** Duplicate repository creation or orphaned repos on GitHub if multiple workers/processes run.
- **Remediation:** Replace `activeProvisions` `Set` with a DB-backed atomic lease column on `repository_integrations` acquired inside `db.transaction()`.
- **Verification Status:** `STILL_VULNERABLE`

### PH-02 — Silent No-Op Job Execution & Unprocessed `inbox_events`
- **Severity:** `P1`
- **Affected Files & Lines:** `src/modules/orchestration.js:138-156`, `src/server.js:48-58`, `src/api/router.js:353-358`
- **Root Cause:** `runJobBatch` skips missing handlers (`if (handler) await handler(...)`) and unconditionally calls `completeJob()`. Both `server.js` and `POST /api/admin/jobs/run` pass **no `handlers` object**.
- **Reproduction:** Enqueue `SyncGithub:pull_request` and ingest a signed webhook, then call `runJobBatch(db, { workerId: 'no-handler-worker' })`.
- **Actual Result:** `silentNoOpJobMarkedSucceeded: true` (`state: 'SUCCEEDED'`), `inboxEventsProcessedAfterJobRun: 0`.
- **Expected Behaviour:** Unknown/unhandled commands must move to `NEEDS_APPROVAL` or `RETRY_WAIT` (never silently `SUCCEEDED`), and handled webhook jobs must mark `inbox_events.processed = 1`.
- **Impact:** Real events appear processed while zero side effects actually run (silent data loss).
- **Remediation:** Fail/defer jobs with missing handlers instead of completing them, wire real handlers in `server.js`/`router.js`, and update `inbox_events.processed = 1` inside handler completion.
- **Verification Status:** `STILL_VULNERABLE`

### PH-03 — Rate Limiter Bypassed by Spoofed `X-Forwarded-For` & Single-Process Only
- **Severity:** `P1`
- **Affected Files & Lines:** `src/api/router.js:76-97`
- **Root Cause:** `clientKey()` unconditionally trusts the attacker-controlled `X-Forwarded-For` HTTP header, and buckets live in an in-process `Map`.
- **Reproduction:** Sent 4 failed logins with `AUTH_RATE_LIMIT: 2` and rotating `X-Forwarded-For: 10.0.0.1..4`.
- **Actual Result:** HTTP statuses `[401, 401, 401, 401]` — zero `429` responses.
- **Expected Behaviour:** Ignore `X-Forwarded-For` unless behind a configured trusted proxy; otherwise key on actual socket IP (or account email + socket IP).
- **Impact:** Complete bypass of brute-force, registration-spam, and export-flood rate limits.
- **Remediation:** Trust `X-Forwarded-For` only when `TRUST_PROXY=true`; pass socket remote address from `server.js`; optionally add per-email login throttling.
- **Verification Status:** `STILL_VULNERABLE`

### PH-04 — Upload `<script>` Bypass After 4 KB, Preserved EXIF Metadata & Unchecked Symlinks
- **Severity:** `P1`
- **Affected Files & Lines:** `src/modules/uploads.js:12,50-55`, `src/core/registry.js:23-29`, `src/server.js:107`
- **Root Cause:**
  1. `SCRIPT_IN_TEXT_RE` only inspects `b.subarray(0, 4096)`.
  2. `path.resolve()` is used without `fs.realpathSync()` on `uploads/`, `specs/`, and `public/` (symlink escape risk; symlink/junction creation blocked in Windows sandbox so symlink attack marked `NOT_TESTABLE`).
  3. JPEG APP1/EXIF bytes (`GPSDATA!`) are written verbatim to disk.
- **Reproduction:** Uploaded 5 KB `.txt` with `<script>alert(1)</script>` at byte 5000, and synthetic JPEG containing `GPSDATA!` in APP1 marker.
- **Actual Result:** `lateScriptAfter4KB: { ok: true }`, `exifMetadataPreservedOnDisk: true`.
- **Expected Behaviour:** Scan entire text buffer (or reject inline script/HTML consistently), verify `fs.realpathSync()` on existing path prefixes, and strip EXIF metadata before storing images.
- **Impact:** Potential GPS/device metadata exposure for civic imagery projects (e.g., `SADAK EYE`, `Silent Infrastructure Detector`) and unsafe stored text payloads.
- **Remediation:** Full-buffer scan on text uploads, `realpathSync` containment checks, EXIF stripper before disk write, and antivirus hook (`GAP-009`) prior to public uploads.
- **Verification Status:** `STILL_VULNERABLE` (symlink runtime test: `NOT_TESTABLE` in sandbox)

### PH-05 — Free-Text Secrets & Emails Leak Into `audit_events`
- **Severity:** `P1`
- **Affected Files & Lines:** `src/core/audit.js:3-21,23-45`
- **Root Cause:** `redactValue()` matches **object key names only** (`SENSITIVE_KEY_RE`). It does not scan string values, and does not redact `authorization_context`.
- **Reproduction:** Called `recordAudit` with `authorizationContext: 'Bearer ghp_...'` and `newState: { reason: 'leaked ghp_... and alice@example.edu' }`.
- **Actual Result:** `freeTextTokenLeakedInAuditNewState: true`, `freeTextEmailLeakedInAuditNewState: true`, `authCtxLeakedInAudit: true`.
- **Expected Behaviour:** Run `findSecrets()`/redaction regexes and email masking on string values and `authorization_context` prior to insertion.
- **Impact:** Append-only `audit_events` permanently captures secrets or emails submitted inside free-text fields.
- **Remediation:** Apply value-level secret/email redaction in `redactValue()` and `authorization_context`.
- **Verification Status:** `STILL_VULNERABLE`

### PH-06 — Incomplete Secret Patterns in Context Export & Exposed Proposed ADRs
- **Severity:** `P2`
- **Affected Files & Lines:** `src/core/validation.js:7-14`, `src/modules/context-export.js:19-79`
- **Actual Result:** AWS `AKIAIOSFODNN7EXAMPLE`, Slack `xoxb-...`, and `https://admin:supersecret@db.local` bypassed `SECRET_PATTERNS` (`awsLeaked: true`, `slackLeaked: true`, `basicAuthUrlLeaked: true`). Anonymous `GET /api/projects/:id/export` also exposed `PROPOSED` ADR `ADR-C1`.
- **Remediation:** Broaden secret patterns (AWS, Slack, OpenAI/generic `sk-`, basic-auth URLs) and filter anonymous exports to `status = 'APPROVED'` ADRs only.
- **Verification Status:** `PARTIALLY_FIXED`

### PH-07 — Endpoint Authorization & Validation Gaps
- **Severity:** `P2`
- **Affected Files & Lines:** `src/api/router.js:215-345`, `src/modules/participation.js`, `src/modules/governance.js`, `src/core/auth.js:21-35`, `src/modules/github.js:21-70`
- **Observed Results (all reproduced):**
  - Any authenticated user can file **org-level `CRITICAL` incidents** by omitting `projectId` (`orgIncidentByRandomUserStatus: 201`).
  - `POST /api/disputes` accepts a `contributionId` from a **different project** (`crossProjectDisputeContributionRefStatus: 201`).
  - `POST /api/disputes/:id/resolve` allows **overwriting an already-`RESOLVED` dispute** (`first: 200, second: 200`).
  - `POST /api/projects/:id/contributions` accepts `evidenceUrl: "javascript:alert(1)"` and non-string `coAuthors: [{ nested: true }]` (`status: 201`).
  - `POST /api/auth/register` accepts a **50,000-char password** (`status: 201`, 47 ms CPU per call) and returns `409 DUPLICATE_EMAIL` (account enumeration).
  - `ingestGithubWebhook` accepts signed **non-JSON garbage** (`nonJsonGarbageAccepted: true`) and **500-char** `deliveryId`/`eventType` (`hugeHeadersAccepted: true`).
- **Verification Status:** `STILL_VULNERABLE`

### PH-08 — Git History Uncommitted & Overclaimed Table Count
- **Severity:** `P3`
- **Evidence:** `git log` returns `fatal: your current branch 'main' does not have any commits yet`. `IMPLEMENTATION_STATUS.md` reports `9` unused tables; actual count is **`10/41`** (missed `deployments`).
- **Verification Status:** `STILL_VULNERABLE` (doc/repo hygiene)

---

## 3. Baseline & Existing Test Suite

- `node --test tests/unbound.test.js` (unmodified): **10/10 passed** (`883 ms`).
- See [TEST_EXECUTION_EVIDENCE.md](TEST_EXECUTION_EVIDENCE.md) for raw outputs and [REMAINING_RISK_REGISTER.md](REMAINING_RISK_REGISTER.md) for full remediation tracking.

# ORIGINAL FINDINGS VERIFICATION — PROJECT: UNBOUND

Re-tested against the post-hardening codebase on 2026-12-29 using `audit/post-hardening/run_security_audit.mjs` and `audit/post-hardening/run_multiprocess_audit.mjs`.

Statuses: `VERIFIED_FIXED` | `PARTIALLY_FIXED` | `STILL_VULNERABLE` | `NOT_TESTABLE`

| Area / Finding | Severity | Affected File(s) | Observed Post-Hardening Result | Status |
|---|---|---|---|---|
| **A1** Forged webhook deliveryId replay poisoning | P0 | `src/modules/github.js:21-40` | Returns `401 INVALID_WEBHOOK_SIGNATURE`, `rowsInsertedOnForged: 0`, genuine signed delivery accepted afterwards | `VERIFIED_FIXED` |
| **A2** Invalid signature DB insertion | P0 | `src/modules/github.js:30-40` | Zero rows inserted on invalid signature | `VERIFIED_FIXED` |
| **A3** Missing webhook secret behaviour | P0 | `src/modules/github.js:22-24` | Fails closed with `503 WEBHOOK_NOT_CONFIGURED` | `VERIFIED_FIXED` |
| **A4** Oversized webhook bodies (>2 MB) | P1 | `src/modules/github.js:28-30`, `src/api/router.js:322` | Rejected with `413 WEBHOOK_TOO_LARGE` (note: `server.js` still buffers up to 14 MB before router sees 2 MB cap) | `PARTIALLY_FIXED` |
| **A5** Duplicate valid webhook processing (incl. 2 OS procs) | P1 | `src/modules/github.js:42-70` | `deliveryRows: 1`, `jobRows: 1` across 2 concurrent OS processes | `VERIFIED_FIXED` |
| **A6** Non-JSON signed webhook body & unbounded headers | P2 | `src/modules/github.js:21-70` | `nonJsonGarbageAccepted: true`, `hugeHeadersAccepted: true` | `STILL_VULNERABLE` |
| **B1** Suspended member retaining contributor perms | P0 | `src/modules/participation.js:187-194`, `src/core/auth.js:169-185` | `suspendedIssueStatus: 403`, `suspendedHasRole: false` | `VERIFIED_FIXED` |
| **B2** Revoked member retaining access / self-rejoin | P0 | `src/modules/participation.js:138-140,187-194` | `revokedIssueStatus: 403`, `revokedRejoinStatus: 403` | `VERIFIED_FIXED` |
| **B3** Expired temporary role grant force-release | P0 | `src/api/router.js:244-252` | `expiredForceReleaseStatus: 403` | `VERIFIED_FIXED` |
| **B4** Cross-project privilege escalation | P0 | `src/core/auth.js:169-185` | `crossProjectIssueStatus: 403`, `crossOrgAdminStatus: 403` | `VERIFIED_FIXED` |
| **B5** Contribution attribution spoofing | P0 | `src/api/router.js:288-302` | `spoofByContribStatus: 403`, `creditByLeadStatus: 201` | `VERIFIED_FIXED` |
| **B6** Unauthorized collaborator addition | P1 | `src/modules/collaboration.js:158-166` | `nonMemberCollabStatus: 403` | `VERIFIED_FIXED` |
| **B7** Unauthorized project dispute & incident creation | P1 | `src/api/router.js:318-347` | Project-scoped blocked (`403`), **but** org-level incident (no `projectId`) allowed (`201`) & cross-project `contributionId` allowed (`201`) | `PARTIALLY_FIXED` |
| **C1** Secrets in issue titles / ADR decisions (PAT, Groq) | P0 | `src/modules/context-export.js:75-78` | `issueTitlePatBlocked: true`, `adrDecisionGroqBlocked: true` | `VERIFIED_FIXED` |
| **C2** Secrets of other types (AWS, Slack, basic-auth URL) | P2 | `src/core/validation.js:7-14` | `awsLeaked: true`, `slackLeaked: true`, `basicAuthUrlLeaked: true` | `STILL_VULNERABLE` |
| **C3** Anonymous export DB-write exhaustion | P1 | `src/modules/context-export.js:103`, `src/api/router.js:187` | `anonWritesDbRows: 0` | `VERIFIED_FIXED` |
| **C4** Anonymous export exposing proposed ADRs | P2 | `src/modules/context-export.js:19-22` | `anonExposesProposedInternalAdr: true` | `STILL_VULNERABLE` |
| **C5** Spec path traversal via DB | P1 | `src/core/registry.js:23-29` | `specPathTraversalBlocked: true` (`INVALID_SPEC_PATH`) | `VERIFIED_FIXED` |
| **D1** Upload path traversal (`projectId`) & orphan files | P0 | `src/modules/uploads.js:35-79` | `projectIdTraversal: INVALID_SLUG (400)`, `fkFailureOrphanExists: false` | `VERIFIED_FIXED` |
| **D2** Invalid JSON / fake PDF / oversized upload | P1 | `src/modules/uploads.js:10-50` | All rejected (`415`/`413`) | `VERIFIED_FIXED` |
| **D3** `<script>` payload after byte 4096 | P1 | `src/modules/uploads.js:12` | `lateScriptAfter4KB: { ok: true }` | `STILL_VULNERABLE` |
| **D4** Symlink attack inside `uploadsDir` | P1 | `src/modules/uploads.js:51-55` | Sandbox denied junction creation (`symlinkTested: false`); statically vulnerable (`path.resolve` without `realpathSync`) | `NOT_TESTABLE` |
| **D5** EXIF / GPS metadata stripping | P1 | `src/modules/uploads.js` | `exifMetadataPreservedOnDisk: true` | `STILL_VULNERABLE` |
| **E1** Audit UPDATE/DELETE triggers | P0 | `db/migrations/0002_hardening.sql:16-26` | `updateBlockedByTrigger: true`, `deleteBlockedByTrigger: true` | `VERIFIED_FIXED` |
| **E2** Trigger bypass by DB owner | P2 | `0002_hardening.sql` | `DROP TRIGGER` deletes rows (inherent to local SQLite; requires off-host immutable copy for prod) | `PARTIALLY_FIXED` |
| **E3** Free-text secrets/emails in `audit_events` | P1 | `src/core/audit.js:3-21` | `freeTextTokenLeakedInAuditNewState: true`, `freeTextEmailLeakedInAuditNewState: true`, `authCtxLeakedInAudit: true` | `STILL_VULNERABLE` |
| **F1** Queue lease fencing & `max_attempts` enforcement | P1 | `src/modules/orchestration.js:24-92` | Exhausted expired leases dead-letter; stale OS process fenced out (`fencedOut: true`) | `VERIFIED_FIXED` |
| **F2** Stale PR projection updates (numeric & TZ) | P1 | `src/modules/github.js:76-88` | `v10` wins over `v9` across 2 OS processes | `VERIFIED_FIXED` |
| **F3** Provisioning approval bypass (`0.2.0` draft) | P1 | `src/modules/github.js:111-118` | Requires `project_spec_versions.status === 'APPROVED'` | `VERIFIED_FIXED` |
| **F4** Provisioning retry after ruleset drift | P1 | `src/modules/github.js:141-148` | Re-applies ruleset when `reconciliation_status === 'DRIFT'` | `VERIFIED_FIXED` |
| **F5** Concurrent provisioning across OS processes | P1 | `src/modules/github.js:103-140` | `createRepoCalledCount: 2` across 2 OS processes (`activeProvisions` is in-process `Set`) | `STILL_VULNERABLE` |
| **F6** Registry lifecycle sync | P1 | `src/core/registry.js:87-105` | All 6 lifecycle columns update on `updated_at >=` | `VERIFIED_FIXED` |
| **F7** ADR self-approval & duplicate ADR `500` | P1 | `src/modules/collaboration.js:230-265` | Self-approval blocked (`403`), duplicate ADR returns `409` | `VERIFIED_FIXED` |
| **F8** Exclusive & non-exclusive issue claiming | P1 | `src/modules/collaboration.js:102-156`, `0002_hardening.sql` | 4 OS processes: 1 winner / 3 conflicts on exclusive; 2 simultaneous claims allowed on `exclusive_claim = 0` | `VERIFIED_FIXED` |
| **F9** Cross-project module / ADR references on issues | P1 | `src/modules/collaboration.js:68-75` | Rejected with `INVALID_MODULE` / `INVALID_ADR_REF` (`400`) | `VERIFIED_FIXED` |
| **F10** Invalid incident transitions & self-verification | P1 | `src/modules/governance.js:18-29,115-124` | State map enforced (`409`), owner self-verification blocked (`403`) | `VERIFIED_FIXED` |
| **F11** Unbounded HTTP streaming bodies | P1 | `src/server.js:64-78` | Capped at 14 MB (still oversized for `/api/auth/*` and `/api/webhooks/github` pre-router) | `PARTIALLY_FIXED` |
| **F12** Rate limiting spoofable via `X-Forwarded-For` | P1 | `src/api/router.js:76-97` | `[401, 401, 401, 401]` with `AUTH_RATE_LIMIT: 2` | `STILL_VULNERABLE` |
| **F13** Session revocation (`logout`) & expiry & secret rotation | P0 | `src/core/auth.js:68-86,188-205` | `token_version` invalidates on logout (`401`), secret rotation invalidates immediately | `VERIFIED_FIXED` |
| **F14** Static response security headers (CSP, Referrer-Policy) | P2 | `src/server.js:116-119`, `src/api/router.js:35-40` | All verified on `/` (`csp: true`, `ref: strict-origin-when-cross-origin`, `xfo: DENY`) | `VERIFIED_FIXED` |
| **F15** Silent no-op background job completion | P1 | `src/modules/orchestration.js:138-156`, `src/server.js:48-58` | `SyncGithub:*` marked `SUCCEEDED` with no handler; `inbox_events.processed` stays `0` | `STILL_VULNERABLE` |
| **F16** Dispute re-resolution overwrite | P2 | `src/modules/governance.js:72-86` | `first: 200, second: 200` overwrites resolved dispute | `STILL_VULNERABLE` |
| **F17** Max password length DoS | P2 | `src/core/auth.js:21-35` | 50,000-char password accepted (`201`, 47 ms) | `STILL_VULNERABLE` |

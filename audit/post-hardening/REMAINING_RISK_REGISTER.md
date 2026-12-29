# REMAINING RISK REGISTER — PROJECT: UNBOUND

Open risks remaining after the Phase 0–8 hardening pass and independent post-hardening audit.

| ID | Severity | Finding | Status After Remediation | Owner | Notes / Remaining Work |
|---|---|---|---|---|---|
| PH-01 | `P1` | Cross-process provisioning race (`activeProvisions = new Set()` in-process only) | `VERIFIED_FIXED` (local mock) | Platform Lead | Replaced with DB-backed atomic lease (`0003_remediation.sql`); 4-OS-process test verified. Live GitHub App test pending Gate 0. |
| PH-02 | `P1` | Silent no-op job completion & unprocessed `inbox_events` | `VERIFIED_FIXED` | Platform Lead | Missing handlers move to `NEEDS_APPROVAL`; shared `createDefaultJobHandlers(db)` wired in `server.js` & `/api/admin/jobs/run`. |
| PH-03 | `P1` | Rate limiter bypassed via spoofed `X-Forwarded-For` + in-process `Map` | `VERIFIED_FIXED` | Security Maintainer | Replaced with atomic SQLite `rate_limit_buckets`; uses socket IP unless `TRUST_PROXY=true`; 4-OS-process & restart tests pass. |
| PH-04 | `P1` | Upload `<script>` bypass >4 KB, EXIF preserved, no `realpathSync` symlink check, no AV (`GAP-009`) | `PARTIALLY_FIXED` | Security Maintainer | Full-buffer scan, `realpathSync` checks, and JPEG/PNG metadata stripping verified. AV/malware scanner (`GAP-009`) & sandbox symlink test remain open. |
| PH-05 | `P1` | Free-text secrets/emails leak into `audit_events` (`new_state_json` & `authorization_context`) | `VERIFIED_FIXED` | Security Maintainer | Value-level `redactText()` applied to nested objects/arrays/`resource_id`/`authorization_context`; regression test verifies DB rows. |
| PH-06 | `P2` | Incomplete secret scan (AWS, Slack, basic-auth URLs) & anonymous export exposing `PROPOSED` ADRs | `VERIFIED_FIXED` | Privacy / Security | Patterns expanded; anonymous exports restricted to `APPROVED` ADRs. |
| PH-07 | `P2` | Org-incident auth, cross-project dispute `contributionId`, dispute re-resolution, `javascript:` `evidenceUrl`, non-string `coAuthors`, 50 KB password DoS, email enum, non-JSON/huge-header webhooks | `PARTIALLY_FIXED` | Platform Lead | All code checks fixed & regression-tested; email enumeration (`409` on `/api/auth/register`) deferred until OAuth/email verification flow. |
| PH-08 | `P2` | 10 unused schema tables + missing cancellation/DLQ-replay endpoints + UI missing ADR approve/disputes/incidents/uploads/audit | `OPEN` | Platform Lead | Deferred by scope control (no unrelated features added). |
| PH-09 | `P2` | External Gate 0 blockers (`GAP-001`–`GAP-006`, `GAP-008`): GitHub org/App/OAuth, named owners, DPDP legal review, DCO/CLA, SHA-pinned Actions, 0 Git commits | `BLOCKED_EXTERNAL` | N8N-DSC Leadership | Resolve external approvals & commit initial audited baseline after confirming GitHub email verification. |
| PH-10 | `P3` | `node:sqlite` `ExperimentalWarning`, ephemeral dev `SESSION_SECRET`, no off-host encrypted backups, no browser a11y/visual test, no live AI HTTP adapters | `OPEN` | Platform Lead | Document runtime limits, enforce persistent `SESSION_SECRET`, run browser a11y audit. |

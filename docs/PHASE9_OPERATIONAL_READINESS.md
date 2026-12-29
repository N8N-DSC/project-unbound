# PHASE 9 — OPERATIONAL READINESS & COMMUNITY GOVERNANCE

**Date:** 2026-12-29 | **Migration:** `0004_phase9_ops_and_community.sql` | **Tests:** 22/22 passed

## Implemented Systems
1. **Automated Email Verification & Password Recovery (`src/modules/phase9-ops.js`):**
   - `auth_tokens` stores **only SHA-256 hashes** of one-time CSPRNG tokens (`EMAIL_VERIFY`, `PASSWORD_RESET`).
   - Password reset returns a generic message for unknown emails (anti-enumeration) and **bumps `users.token_version`** (revokes all old sessions).
   - Endpoints: `POST /api/auth/request-verification`, `/verify-email`, `/request-password-reset`, `/reset-password`.
2. **Reliable Notification Retries:** `retryNotificationDeliveries` retries `PENDING`/`FAILED` rows with bounded exponential backoff up to `max_attempts`.
3. **GitHub OAuth Identity Linking Contract:** `linkGithubIdentityViaOAuth` (`GET /api/auth/github/status`, `POST /api/me/github-link`) fails closed (`503 OAUTH_NOT_CONFIGURED`) without credentials and links strictly by verified GitHub `external_id`.
4. **Idempotent, Restart-Recoverable Scheduled Automation (`scheduled_runs`):**
   - `runScheduledTask` keys executions on `UNIQUE(job_name, window_key)` so restarts or overlapping runs never double-execute a window.
   - Callable via **both** `src/server.js` AND standalone **`node scripts/run-maintenance.js`** (Windows Task Scheduler / cron / CI).
   - Admin endpoints: `POST /api/admin/maintenance/run`, `GET /api/admin/scheduled-runs`.
5. **Community Project Showcase (`project_showcase`):** `GET/POST /api/showcase`, `POST /api/showcase/:id/review` (non-self-review, `https://` URL validation, separate from canonical 17 registry projects).
6. **Idea Pitching & Roadmap Proposals (`community_proposals`):** `GET/POST /api/proposals`, `POST /api/proposals/:id/decide`. `ARCHIVE` / `REMOVAL_REVIEW` proposals **automatically open a mandatory improvement window (min 7d, default 30d)** — cannot be archived early without documented emergency security justification.
7. **Community Governance & Voting (`proposal_votes`):** `POST /api/proposals/:id/vote` (`SUPPORT`, `IMPROVE`, `CONCERN`, `ABSTAIN` + rationale). **Enforces `email_verified = 1`** (`403 EMAIL_VERIFICATION_REQUIRED`). Explicit rule surfaced in API & UI: *"Community votes guide roadmap review, but popularity is never the sole measure of technical value."*

## Still Requiring External Setup / Human Sign-Off
- Free transactional email provider (`GAP-010`) — currently persists cleanly in-app as `DEFERRED`.
- GitHub OAuth App credentials & public HTTPS webhook host/tunnel.
- Full NVDA/VoiceOver screen-reader accessibility pass.
- Gate 0 human sign-off (`GAP-004`, `GAP-005`, `GAP-006`, `GAP-009`) before activating `Fine Print Assassin` or creating any of the 17 project repositories.

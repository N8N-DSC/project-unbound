# API Reference — PROJECT: UNBOUND

**Base URL (Cloud Production — Cloudflare Workers + D1):** `https://project-unbound.project-unbound.workers.dev`
**Local Compatibility Server (Node.js 24 + SQLite):** `http://127.0.0.1:8787`

All responses are JSON with strict security headers (`nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, CSP). Authenticated routes accept `Authorization: Bearer <session-token>` (HMAC-SHA-256 signed with `token_version` revocation).

## 1. Public Discovery (Unauthenticated)

| Method & Path | Purpose | Notes |
| --- | --- | --- |
| `GET /api/health` | Runtime health & non-sensitive counts | Zero secrets; monitored every 6h |
| `GET /api/projects` | List/filter/search all 17 projects | Query params: `q`, `category`, `risk`, `status` |
| `GET /api/projects/:id` | Project detail, modules, issues, approved ADRs, contributions | Shows draft ADRs only when authenticated |
| `GET /api/projects/:id/spec` | Project specification view & metadata | Serves `spec_version`, `spec_path` |
| `GET /api/projects/:id/export?format=MARKDOWN\|JSON` | Allowlisted agent context export + SHA-256 | Rate- & quota-limited |
| `GET /api/opportunities` | Open `OPEN` issues across projects | For contributor discovery |
| `GET /api/public/catalogue.json` | Canonical public 17-project JSON feed | CORS-enabled for public site (`n8n-dsc-netlify.app`), `Cache-Control: 300s` |
| `GET /api/public/roadmap.json` | Independent lifecycle & milestones across 17 projects | Zero fabricated dates or progress |
| `GET /api/public/activity.json` | Real recent non-sensitive public events | Projects, featured showcase, approved ADRs, merged/open PRs (no emails/PII) |
| `GET /api/public/showcase.json` | Featured independent community projects | Public allowlisted fields only |

## 2. Authentication & Identity

| Method & Path | Auth | Purpose |
| --- | --- | --- |
| `POST /api/auth/register` | Public | Register account (`PBKDF2-SHA-256` 100k on Workers, `scrypt` on Node) |
| `POST /api/auth/login` | Public | Issue HMAC Bearer session token (`409 PASSWORD_REHASH_REQUIRED` for legacy scrypt on Workers) |
| `POST /api/auth/logout` | Bearer | Increments `token_version` to revoke all active sessions immediately |
| `POST /api/auth/request-verification` | Bearer | Sends one-time email verification token via Brevo (never leaked in response) |
| `POST /api/auth/verify-email` | Public | Consumes one-time SHA-256-hashed token atomically |
| `POST /api/auth/request-password-reset` | Public | Non-enumerating reset request via Brevo |
| `POST /api/auth/reset-password` | Public | Consumes reset token, rotates password hash & `token_version` |
| `POST /api/auth/request-magic-link` | Public | **Passwordless login** via Brevo (`< 1 ms` SHA-256 token; non-enumerating; rate-limited) |
| `POST /api/auth/magic-link` | Public | Atomically consumes one-time magic-link token, marks `email_verified=1`, issues Bearer session |
| `GET /api/auth/github/status` | Public | Reports `{ configured: boolean }` |
| `GET /api/auth/github/start` | Bearer | Generates HMAC-signed CSRF `state` & GitHub OAuth authorize URL |
| `GET /api/auth/github/callback` | Public | Receives OAuth `code`+`state` for authenticated linking |
| `POST /api/me/github-link` | Bearer | Verifies CSRF `state`, exchanges code, links `external_identities` (`409` on duplicate) |

## 3. Contributor Portal & Collaboration

| Method & Path | Auth / Scope | Purpose |
| --- | --- | --- |
| `GET /api/me` | Bearer | Profile, memberships, scoped roles, claims, collaborations, contributions, notifications |
| `PUT /api/me/profile` | Bearer | Update `displayName`, `bio`, `timezone`, `publicProfile` |
| `POST /api/projects/:id/join` | Bearer | Open self-service join (`CONTRIBUTOR` scoped to project) |
| `POST /api/projects/:id/leave` | Bearer | Marks membership `LEFT`, revokes roles, **preserves contribution history** |
| `GET /api/projects/:id/issues` | Public | List project issues |
| `POST /api/projects/:id/issues` | Active Member | Create issue; returns `possibleOverlaps` |
| `GET /api/projects/:id/issues/overlaps?title=` | Public | Suggest overlapping active issues (never auto-rejects) |
| `POST /api/issues/:id/claim` | Bearer | Atomic exclusive claim (`409 CLAIM_CONFLICT` on race) |
| `POST /api/issues/:id/release` | Bearer | Release own claim; reopens issue if no active claim remains |
| `POST /api/issues/:id/collaborators` | Active Member | Add collaborator to shared task |
| `GET /api/issues/:id/dependencies` | Public | List issue dependencies |
| `POST /api/issues/:id/dependencies` | Active Member | Add `BLOCKS` or `RELATES_TO` dependency (rejects self-dep) |
| `GET /api/projects/:id/prs` | Public | List PRs, reviews, and **same-file overlap detection** |
| `GET /api/projects/:id/prs/:prId/merge-eligibility` | Public | Evaluates merge readiness (`issueLinked`, `humanApproved`, `changesRequested`, `openBlockers` for `DEPENDS_ON`/`SCHEMA_CONFLICT`/`API_CONFLICT`, `fileOverlaps`). **`AI_ADVISORY` never counts as approval.** |
| `POST /api/projects/:id/prs/:prId/reviews` | `REVIEWER` | Submit `COMMENT`, `APPROVE`, `CHANGES_REQUESTED`, or `AI_ADVISORY` |
| `POST /api/projects/:id/prs/:prId/link` | `CONTRIBUTOR` | Link PR to issue ID |
| `POST /api/projects/:id/outcomes` | `REVIEWER` | Record outcome (`MERGED`, `SUPERSEDED`, `DUPLICATE`, etc.) |
| `POST /api/projects/:id/adrs` | `CONTRIBUTOR` | Propose ADR |
| `POST /api/adrs/:id/approve` | `PROJECT_LEAD` | Approve ADR (`403 SELF_APPROVAL_FORBIDDEN` for author) |
| `GET /api/projects/:id/contributions` | Public | Multi-kind ledger & breakdown |
| `POST /api/projects/:id/contributions` | `CONTRIBUTOR` | Record own contribution (recording for another requires `PROJECT_LEAD`) |
| `POST /api/notifications/:id/read` | Bearer | Mark own notification read |
| `GET /api/projects/:id/uploads` | Active Member | List uploads (`uploadsEnabled: false` enforced) |
| `POST /api/projects/:id/uploads` | Active Member | Returns `503 UPLOADS_DISABLED` while `UPLOADS_ENABLED=false` (`GAP-009`) |

## 4. Community Showcase, Proposals & Governance

| Method & Path | Auth / Scope | Purpose |
| --- | --- | --- |
| `GET /api/showcase` | Public / Maintainer | Featured only for public; all submissions for `MAINTAINER` |
| `POST /api/showcase` | Bearer | Submit independent project |
| `POST /api/showcase/:id/review` | `MAINTAINER` | Review submission (`403 SELF_REVIEW_FORBIDDEN` for submitter) |
| `GET /api/proposals` | Public | List proposals with non-binding vote tallies & quorum status |
| `POST /api/proposals` | Bearer | Pitch proposal (`ARCHIVE`/`REMOVAL_REVIEW` opens 30-day `IMPROVEMENT_WINDOW`) |
| `POST /api/proposals/:id/vote` | Verified Email | Cast/update `SUPPORT`/`IMPROVE`/`CONCERN`/`ABSTAIN` (1 vote per user via `UNIQUE`) |
| `POST /api/proposals/:id/decide` | `ORG_ADMIN` | Record decision (`403` self-decision; `409` while improvement window active) |
| `GET /api/projects/:id/disputes` | Active Member | Own disputes (all for `PROJECT_LEAD`) |
| `POST /api/disputes` | Active Member | Open attribution dispute |
| `POST /api/disputes/:id/resolve` | `ORG_ADMIN` | Independent resolution (`403 SELF_ADJUDICATION_FORBIDDEN`) |

## 5. Operations, Webhooks & Optional AI

| Method & Path | Auth / Scope | Purpose |
| --- | --- | --- |
| `POST /api/webhooks/github` | HMAC-SHA-256 | Verifies `X-Hub-Signature-256`, deduplicates `delivery_id`, enqueues job (`202` / `401`) |
| `POST /api/ai/advise` | Bearer | Deterministic fallback when `AI_ENABLED=false`; `advisoryOnly: true, canApproveOrMerge: false` |
| `GET /api/projects/:id/maintainer` | `PROJECT_LEAD` | Project health summary |
| `GET /api/projects/:id/incidents` | Active Member | Project incidents |
| `POST /api/incidents` | Member / Maintainer | Open incident with audit event |
| `POST /api/incidents/:id/transition` | `MAINTAINER` | State machine transition (`RESOLVED` requires independent `verifiedBy`) |
| `GET /api/admin/monitoring` | `ORG_ADMIN` | Runtime, migrations, integration status, daily quota usage |
| `GET /api/admin/overview` | `ORG_ADMIN` | All 17 projects, open incidents/disputes, dead-letter jobs |
| `GET /api/admin/audit` | `ORG_ADMIN` | Append-only audit trail |
| `GET /api/admin/scheduled-runs` | `ORG_ADMIN` | Durable cron execution history |
| `POST /api/admin/maintenance/run` | `ORG_ADMIN` | Manually trigger idempotent maintenance sweep |
| `POST /api/admin/jobs/run` | `ORG_ADMIN` | Trigger outbox/stale-claim/role-expiry sweep |
| `POST /api/admin/notifications/retry` | `ORG_ADMIN` | Retry failed non-auth email deliveries via Brevo |
| `POST /api/internal/bench-crypto` | `x-bench-secret` | Secret-guarded Workers crypto timing probe |

## Error Codes

Standard envelope: `{ "error": "CODE", "message": "...", "details": null }`. Common codes: `400 INVALID_JSON/INVALID_TEXT/INVALID_EMAIL`, `401 UNAUTHENTICATED/INVALID_CREDENTIALS/INVALID_WEBHOOK_SIGNATURE`, `403 FORBIDDEN/EMAIL_VERIFICATION_REQUIRED/SELF_APPROVAL_FORBIDDEN/SELF_ADJUDICATION_FORBIDDEN`, `404 *_NOT_FOUND`, `409 CLAIM_CONFLICT/IMPROVEMENT_WINDOW_ACTIVE/EMAIL_EXISTS/PASSWORD_REHASH_REQUIRED`, `413 PAYLOAD_TOO_LARGE`, `429 RATE_LIMITED`, `503 UPLOADS_DISABLED/QUOTA_EXHAUSTED`.

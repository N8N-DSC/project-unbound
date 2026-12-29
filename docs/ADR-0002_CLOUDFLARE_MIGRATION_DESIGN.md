# ADR-0002 (PROPOSED): Independent Always-On Hosting — Cloudflare Workers + D1 + Cron Triggers

**Status:** `LIVE IN ORG CLOUD — CUTOVER COMPLETE (2026-12-29)`
**Independent Org Cloud URL:** `https://project-unbound.project-unbound.workers.dev` (account: `n8ndatasciencecommunityevents@gmail.com`, ID `e2a90f88cf30d17ad90bc964791f9f3d`)
**Remote D1 DB:** `project-unbound-db` (`APAC/SIN`, ID `570573b0-4a2e-445e-9e9d-55a8f856bf80`, `0.59 MB` / `500 MB`)
**Personal PC / Tailscale Funnel:** **DECOMMISSIONED** (local daemon stopped, `tailscale funnel --https=443 off`, `No serve config`).
**Goal:** Zero personal-PC dependency, ₹0/month, no credit card, no idle sleep, durable storage, independent encrypted backups, controlled quota shedding, uploads disabled.

### Live Verification Evidence (Executed 2026-12-29 against `project-unbound.project-unbound.workers.dev`)
- **Health & Assets:** `GET /api/health` → `200` (`runtime: "cloudflare-workers-d1"`, `projects: 17`, `uploadsEnabled: false`); `/` & `/verify-email?token=abc` → `200` with CSP & `nosniff`.
- **D1 Schema & Data:** `47` tables, `17` projects, `88` modules, `1` verified GitHub webhook (`0.59 MB` / `500 MB` limit = `0.1%`).
- **Live Signed GitHub Webhook Cutover:** `PATCH /app/hook/config` → `200` (`https://project-unbound.project-unbound.workers.dev/api/webhooks/github`); forged probe → `401`; redelivered signed `ping` → **`202 OK`**.
- **Real `workerd` PBKDF2-SHA-256 (`100,000` iter):** verified on Workers edge (`register` → `201`, `login` → `200`, `join` → `201`, `logout` → `200`, `/api/me` post-logout → `401`). *(Note: `performance.now()` is frozen at `0` in `workerd` to prevent Spectre timing attacks.)*
- **Uploads Gate:** `401` unauthenticated, `503 UPLOADS_DISABLED` authenticated.
- **GitHub OAuth:** `configured: true` *(update Callback URL in GitHub OAuth App UI to `https://project-unbound.project-unbound.workers.dev/api/auth/github/callback`)*.
- **D1 Atomic Concurrency:** 5 simultaneous `POST /api/issues/:id/claim` requests → **`[201, 409, 409, 409, 409]`** (`1` winner, `4` conflicts).
- **Append-only Audit Trigger:** remote D1 blocked `DELETE FROM audit_events` (`SQLITE_CONSTRAINT_TRIGGER`).
- **Independent Encrypted Backup & Restore (no Time Travel):** verified both locally (`wrangler d1 export --remote` → `AES-256-GCM` encrypt `65,492` B → decrypt → fresh SQLite `PRAGMA integrity_check = ok`, `projects: 17`, `modules: 88`, `webhooks: 1`) **AND** live in GitHub Actions (`.github/workflows/d1-backup-and-health.yml` — user confirmed **both `health-check` and `encrypted-d1-backup` green** with zero PC dependency; runs every 6h / daily).
- **Cleanup note:** Old temporary deploy on an obsolete personal account (`<redacted-personal-worker>` / D1 `<redacted-d1-id>`) is no longer receiving webhooks and should be removed from that dashboard during pre-launch cleanup.

---

## 1. Password Hashing: Measured Benchmarks & Versioned Migration Strategy

Measured on Node.js 24 (`v24.12.0`, local Windows host, 2026-12-29):

| Algorithm | Measured Time | Workers `workerd` Support | Workers Free 10 ms CPU Fit? |
|---|---|---|---|
| `crypto.scrypt` (`N=16384, r=8, p=1`) | **57.87 ms** | **Not natively supported** in Web Crypto | **NO** |
| Web Crypto `PBKDF2-SHA-256` (`100,000` iter) | **29.01 ms** | Hard runtime cap: **100,000 iterations** (`NotSupportedError` above) | **LIKELY EXCEEDS 10 ms** |
| Web Crypto `PBKDF2-SHA-256` (`50,000` iter) | **13.00 ms** | Supported | **Borderline / weaker** |
| **Passwordless Magic-Link (Brevo) + GitHub OAuth** | **< 1 ms** (SHA-256/HMAC) | Native Web Crypto | **YES (comfortably)** |

**Strategy implemented in `src/core/auth.js`:**
- **Do NOT blindly replace `scrypt`.** Keep `scrypt` as default on Node 24.
- Support **versioned dual-verify hashes**: `scrypt:<salt>:<hex>` (v1) **and** `pbkdf2-sha256:v2:<iter>:<salt>:<hex>` (v2), plus `needsPasswordRehash()`.
- **Pre-cutover requirement:** benchmark real deployed `workerd` CPU ms (never rely solely on `wrangler dev`). For Workers Free, prefer **Brevo Magic-Link + GitHub OAuth** as primary auth so password-hashing CPU stays `< 1 ms` and weak-password risk drops to zero.

---

## 2. D1 Transaction & Concurrency Semantics (`29` `db.transaction` Sites Audited)

Cloudflare D1 `env.DB.batch([...])` executes statements in a single atomic SQLite transaction, **but does NOT support interactive `BEGIN`/`SAVEPOINT` or JS conditional branching mid-batch.** Every transaction site in `src/` must map cleanly before cutover:

| Category | Modules / Functions | Required D1 Pattern |
|---|---|---|
| **Uniqueness / atomic claim** | `collaboration.js` (`claimIssue`), `github.js` (`ingestGithubWebhook`, `acquireProvisioningLease`), `phase9-ops.js` (`runScheduledTask`), `router.js` (`checkSqlRateLimit`), `quota.js` (`consumeQuota`) | Single atomic guarded SQL (`INSERT ... SELECT ... WHERE ...` / `UPDATE ... WHERE state = ... AND (lease_expires_at IS NULL OR lease_expires_at <= ?)`) + partial `UNIQUE` index + check `meta.changes === 1` |
| **Multi-row atomic write** | `migrate.js`, `registry.js`, `notifications.js`, `governance.js` (`createIncident`, `transitionIncident`, `expireStaleRoleGrants`), `participation.js` (`transitionMembership`), `phase9-ops.js` (`createAuthTokenRecord`, `verifyEmailWithToken`, `resetPasswordWithToken`) | `env.DB.batch([...])` with conditional `WHERE` predicates verifying row state before commit |
| **Nested `SAVEPOINT` calls** | `src/core/db.js` (`savepoint` nesting used by `orchestration.js`, `participation.js`) | Flatten nested helper calls so callers compose statement arrays passed to one top-level `env.DB.batch([...])` |

**Cutover gate:** port all 29 sites and re-run **every race/concurrency test** (simultaneous claims, webhook replay, lease expiry, double provisioning) against Miniflare/D1 before switching traffic.

---

## 3. Independent Encrypted Backups (NOT Relying on 7-Day Time Travel)

- **Time Travel (7 days free)** is only a quick operational safety net — **NOT** our backup strategy.
- **Independent encrypted backup architecture (zero PC dependency):**
  1. Scheduled **GitHub Actions** workflow (daily cron on GitHub's cloud runners) using a least-privilege Cloudflare D1-read token secret.
  2. Runs `npx wrangler d1 export <db> --remote --output=snapshot.sql`.
  3. Encrypts `snapshot.sql` with `scripts/encrypt-backup.js` (`AES-256-GCM` + `BACKUP_PASSPHRASE` GitHub Actions secret) + writes SHA-256 manifest.
  4. Stores encrypted `.enc` + manifest off-DB (separate backup branch/release artifact/drive).
  5. **Automated restore-verification job** decrypts, loads into a fresh local SQLite DB, runs `PRAGMA integrity_check;`, checks `COUNT(*) FROM projects = 17`, and fails loud if corrupt or missing.

---

## 4. Free-Tier Quota Monitoring, Alerts & Controlled Failure Responses

Implemented in **`src/modules/quota.js`** (backed by existing `usage_records` table):
- Tracks daily UTC budgets (`brevo/emails`: 300/day, `ai/calls`: 100/day, `exports/count`: 500/day; extensible for Workers req/day and D1 reads/writes on cutover).
- **70% (`WARN`)** — surfaced in `GET /api/admin/monitoring` (alert hook ready).
- **85% (`SHED`)** — pauses **non-essential** traffic (`exports`, `AI`) with `503 QUOTA_SHED` + `retryAfterSeconds` so core auth/webhooks retain headroom.
- **100% (`EXHAUSTED`)** — fails closed with `503 QUOTA_EXHAUSTED` + `retryAfterSeconds` until `00:00 UTC`. Never triggers paid fallback or auto-billing.

---

## 5. Background Processing & Webhook Recovery

- **Bug found & fixed pre-migration:** `runScheduledTask` in `src/modules/phase9-ops.js` previously skipped `state === 'RUNNING'` rows forever after a crash or CPU abort. Added `staleMs = 5 * 60_000` recovery reclaiming abandoned `RUNNING` rows and recording `RECOVERED_FROM_STALE_RUNNING`.
- **Job & webhook recovery invariants:** `webhook_deliveries` + `inbox_events` deduplicate retries; `automation_jobs` enforce `lease_owner`/`lease_expires_at` fencing and `max_attempts` → `DEAD_LETTER`; missing handlers move to `NEEDS_APPROVAL` (never silent success).
- **Workers Cron Trigger:** 1 unified trigger every 15 min (96/day out of 100k limit; Cron has no built-in retries so `scheduled_runs` handles recovery).

---

## 6. Uploads Policy on Card-Free Hosting

- **Cloudflare R2 requires a credit/debit card with no hard stop** → **disqualified**.
- Added **`UPLOADS_ENABLED=false`** gate in `src/api/router.js` returning clean **`503 UPLOADS_DISABLED`**.
- Arbitrary uploads stay **disabled** in `.env.pilot.example` and `.env.pilot` until a genuinely secure, card-free storage solution is approved (`GAP-009`).

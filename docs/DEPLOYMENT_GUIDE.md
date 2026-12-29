# DEPLOYMENT GUIDE — PROJECT: UNBOUND (Node.js 24 + SQLite)

**Authoritative Runtime:** Node.js `>=24.0.0` + built-in `node:sqlite` (WAL mode) per [ADR-0001](ARCHITECTURE_DECISIONS.md). Target cost: **₹0/month** (zero runtime npm dependencies).

## 1. Prerequisites
- Node.js 24+
- TLS-terminating reverse proxy (e.g. Caddy/Nginx/Cloudflare Tunnel) if exposed beyond `127.0.0.1`
- Private directory outside Git for `.env.pilot`, SQLite DB, backups, and GitHub App `.pem` key

## 2. Production-Equivalent Setup
1. Copy `.env.pilot.example` to a private file (e.g. `.env.pilot`, **never committed**).
2. Set `NODE_ENV=production`, a unique 64-hex `SESSION_SECRET`, `GITHUB_WEBHOOK_SECRET`, and `TRUST_PROXY=true` **only** behind a trusted reverse proxy.
3. Configure Brevo (`EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, verified `EMAIL_FROM`). Leave blank only when operating offline/in-app only.
4. Validate before starting:
   ```bash
   node scripts/pilot-preflight.js .env.pilot
   npm run quality
   npm test
   ```
5. Start the server:
   ```bash
   node --env-file=.env.pilot src/server.js
   ```
6. Probe `GET /api/health` (`status: "ok"`) and `POST /api/auth/request-password-reset` (verify **no `devToken`** key is returned).

## 3. Scheduled Maintenance & Backups
Schedule externally so critical sweeps never rely solely on the in-process 60s timer:
- **Every 5–15 min:** `node --env-file=.env.pilot scripts/run-maintenance.js` (idempotent via `scheduled_runs`).
- **Daily backup:** `node --env-file=.env.pilot scripts/backup-db.js /path/to/off-repo-backups` (uses `VACUUM INTO` + SHA-256 manifest).
- **Verified restore drill:** `node scripts/restore-db.js <backup.db> <target-path.db>` (checks SHA-256 + staging `PRAGMA integrity_check` before atomic rename).

## 4. Rollback & Recovery
- Code rollback: stop server, check out previous tagged commit, restart. Do **not** auto-delete GitHub repositories or overwrite DB files with unverified backups.
- Database recovery: stop server, restore latest verified snapshot via `scripts/restore-db.js`, verify `/api/admin/monitoring` (`db.integrity: "ok"`).
- Note: Cloudflare Workers/D1 is deferred (ADR-0001); `src/worker.js` intentionally returns `501`.

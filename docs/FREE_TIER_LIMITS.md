# FREE TIER LIMITS & BILLING POLICY

> **Warning:** Free-tier limits change over time and are NOT guaranteed unlimited capacity or uptime. Re-verify exact quotas on each provider's official pricing page before provisioning.

## Tracked Quotas (Verify Before Provisioning)
- **Authoritative runtime (ADR-0001):** Node.js 24 + SQLite (WAL) with persistent `automation_jobs`, `outbox_events`, and `scheduled_runs` tables — requires ₹0/month in managed database or queue plans.
- **Cloudflare Workers / D1 / Queues (DEFERRED):** Not used in the active runtime; re-verify pricing/quotas before ever adopting via a future ADR.
- **GitHub API / Actions:** Authenticated API rate limits apply; use conditional requests/ETags, webhook-driven sync instead of polling, and dedup deliveries.
- **AI Free Tiers:** Rate-limited and may carry data-usage terms; never route private user PII or confidential repos to unapproved tiers. **NVIDIA NIM is restricted to `dev_only` evaluation.**

## Non-Negotiable Billing Controls
1. No paid dependency or upgrade without written N8N-DSC leadership approval.
2. When quota >= 80%: alert Platform Lead; pause non-essential AI/analytics jobs.
3. When quota hit: preserve all queued jobs in outbox/DB (`RETRY_WAIT`), fail closed for non-essential features, keep read-only registry accessible.
4. No automatic fallback to paid API keys.

## Infrastructure Migration Portability
- Domain logic (`src/core/`, `src/modules/`, `src/api/router.js`) uses standard Web Fetch API + ANSI SQLite SQL.
- Migrating between Node hosts/VPS/containers requires copying the repo, running `npm start` with `.env.pilot`, exporting `registry/projects.json`, and restoring a verified SQLite snapshot via `scripts/restore-db.js`.

# FREE TIER LIMITS & BILLING POLICY

> **Warning:** Free-tier limits change over time and are NOT guaranteed unlimited capacity or uptime. Re-verify exact quotas on each provider's official pricing page before provisioning.

## Tracked Quotas (Verify Before Provisioning)
- **Cloudflare Workers Free:** Daily request limit and per-request CPU limit apply; enforce concise handlers and caching on public GET endpoints.
- **Cloudflare D1 Free:** Daily rows read/written and total DB storage limits apply; always paginate queries and index lookup columns.
- **Cloudflare Queues:** Check current plan requirement before binding; default architecture uses the portable SQLite/D1 `automation_jobs` + `outbox_events` tables so no paid plan is required.
- **GitHub API / Actions:** Authenticated API rate limits apply; use conditional requests/ETags, webhook-driven sync instead of polling, and dedup deliveries.
- **AI Free Tiers:** Rate-limited and may carry data-usage terms; never route private user PII or confidential repos to unapproved tiers. **NVIDIA NIM is restricted to `dev_only` evaluation.**

## Non-Negotiable Billing Controls
1. No paid dependency or upgrade without written N8N-DSC leadership approval.
2. When quota >= 80%: alert Platform Lead; pause non-essential AI/analytics jobs.
3. When quota hit: preserve all queued jobs in outbox/DB (`RETRY_WAIT`), fail closed for non-essential features, keep read-only registry accessible.
4. No automatic fallback to paid API keys.

## Infrastructure Migration Portability
- Domain logic (`src/core/`, `src/modules/`, `src/api/router.js`) uses standard Web Fetch API + ANSI SQLite SQL.
- Migrating off Cloudflare Workers to Node/VPS/Fly/Deno requires only swapping `src/worker.js` for `src/server.js`, exporting `registry/projects.json`, and restoring the verified SQLite snapshot.

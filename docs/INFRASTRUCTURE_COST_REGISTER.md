# INFRASTRUCTURE COST REGISTER & ZERO-MONTHLY-COST POLICY

Target operating cost: **₹0/month**. No paid dependencies, no auto-upgrades, no overages, no automatic paid fallbacks, and no payment cards entered merely to start trials.

| Component | Planned Provider | Tier | Estimated Cost | Paid Fallback Allowed? | Notes / Unverified Conditions |
|---|---|---|---|---|---|
| Source & CI | GitHub (Org/Repos/Actions) | Free | ₹0 | No | Public repos get generous Actions minutes; private repos capped |
| Static Public Site | Self-hosted Node 24 (`public/`) or GitHub Pages | Free | ₹0 | No | Existing `n8n-dsc-netlify.app` remains untouched |
| API Backend | Node.js 24 (`src/server.js`, zero npm deps) | Self-host / Free | ₹0 | No | Cloudflare Workers deferred per ADR-0001 |
| Database | SQLite (`node:sqlite`, WAL mode, 47 tables) | Built-in | ₹0 | No | Cloudflare D1 deferred per ADR-0001 |
| Job Queue | SQLite Outbox + `scheduled_runs` + Cron/Task Scheduler | Built-in | ₹0 | No | Zero paid queue service needed |
| Optional AI | Gemini / Groq / CF Workers AI | Free Dev Tiers | ₹0 | No | Strictly optional; core works with `AI_ENABLED=false`. NIM = `dev_only` |
| Email Notifications | **Brevo** (HTTP v3 API, selected provider) | Free Tier | ₹0 | No | Adapter implemented & mock-tested; live key/domain pending (`GAP-010`) |

See also `FREE_TIER_LIMITS.md`, `BILLING_AND_USAGE_POLICY.md`, and `INFRASTRUCTURE_MIGRATION.md`.

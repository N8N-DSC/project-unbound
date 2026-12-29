# INFRASTRUCTURE COST REGISTER & ZERO-MONTHLY-COST POLICY

Target operating cost: **₹0/month**. No paid dependencies, no auto-upgrades, no overages, no automatic paid fallbacks, and no payment cards entered merely to start trials.

| Component | Planned Provider | Tier | Estimated Cost | Paid Fallback Allowed? | Notes / Unverified Conditions |
|---|---|---|---|---|---|
| Source & CI | GitHub (Org/Repos/Actions) | Free | ₹0 | No | Public repos get generous Actions minutes; private repos capped |
| Static Public Site | Cloudflare Pages / GitHub Pages | Free | ₹0 | No | Bandwidth/build limits apply |
| API Backend | Cloudflare Workers (or Node self-host) | Free | ₹0 | No | CPU time & daily request caps apply |
| Database | Cloudflare D1 (or SQLite local) | Free | ₹0 | No | Read/write row & storage caps apply |
| Job Queue | D1/SQLite Outbox + Cron (default) / Cloudflare Queues | Free / Check | ₹0 | No | **Verify Cloudflare Queues free-tier availability before enabling (GAP-003)** |
| Optional AI | Gemini / Groq / CF Workers AI | Free Dev Tiers | ₹0 | No | Strictly optional; core works with `AI_ENABLED=false`. NIM = `dev_only` |
| Email Notifications | None (in-app default) | N/A | ₹0 | No | Deferred until free provider verified (GAP-010) |

See also `FREE_TIER_LIMITS.md`, `BILLING_AND_USAGE_POLICY.md`, and `INFRASTRUCTURE_MIGRATION.md`.

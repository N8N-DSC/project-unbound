# PROJECT: UNBOUND

**Organisation:** N8N-DSC | **Tagline:** Build beyond the obvious.
**Community Email:** `n8ndatasciencecommunityevents@gmail.com`
**Existing Community Website (Untouched):** https://n8n-dsc-netlify.app/

PROJECT: UNBOUND is an open, automation-first, zero-monthly-cost multi-project engineering ecosystem built with **zero runtime npm dependencies** on **Node.js 24 + SQLite** (`node:sqlite`, `node:crypto`, `node:http`, `node:test`). Cloudflare Workers/D1 is explicitly **deferred** per [docs/ARCHITECTURE_DECISIONS.md](docs/ARCHITECTURE_DECISIONS.md) (ADR-0001).

## Quick Start (Local)

```powershell
npm run validate:registry
npm test
npm run seed
npm start
# Open http://127.0.0.1:8787
```

## Key Directories

- `registry/` — Canonical 17-project JSON registry & schema (zero fabricated metrics)
- `specs/` — Versioned project specifications (`fine-print-assassin.md` v1.0.0 drafted; template for remaining 16)
- `db/migrations/` — SQLite schema (47 tables across 4 migrations, FKs, unique claim constraint, append-only audit triggers, optimistic concurrency)
- `src/core/` — DB adapter, migrations, auth (`scrypt` + HMAC sessions), scoped RBAC, audit, registry validator
- `src/modules/` — Participation, collaboration (atomic claiming & overlap detection), GitHub webhook/provisioning saga, orchestration/DLQ, governance/disputes/incidents, optional AI adapters, allowlisted context exports, uploads, backup/restore, notifications
- `src/api/router.js` — Standard Fetch `Request -> Response` router
- `public/` — Monochrome, keyboard-accessible public catalogue & contributor portal
- `templates/project-repo/` — Standard GitHub repository template + least-privilege CI template
- `docs/` — Environment audit, master architecture, honest implementation status, gap register, failure register, STRIDE threat model, cost/free-tier/billing policies, governance & launch gates

## Honest Status & Blockers

Read [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md) and [docs/ARCHITECTURE_GAP_ANALYSIS.md](docs/ARCHITECTURE_GAP_ANALYSIS.md) before treating any cloud/production capability as live.
Public launch is prohibited until Launch Gates A–G pass.

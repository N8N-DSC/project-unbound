# MASTER ARCHITECTURE — PROJECT: UNBOUND

**Organisation:** N8N-DSC | **Tagline:** Build beyond the obvious.
**Philosophy:** One shared vision. Many contributors. Parallel development. Controlled integration. Transparent governance. Automated operations. Recoverable systems.

---

## 1. Architectural Strategy

PROJECT: UNBOUND is a separate application from `https://n8n-dsc-netlify.app/` (which remains untouched).
- **Architecture (ADR-0001):** **Node.js 24 + SQLite** (`node:sqlite`, WAL mode) is the sole active runtime and database model. Cloudflare Workers/D1 is **deferred** — revisiting edge-serverless deployment requires a separate async/batch migration ADR.

## 2. Modular Boundaries

| Module | File | Responsibility |
|---|---|---|
| Core DB Adapter | `src/core/db.js` | Node.js 24 `node:sqlite` (WAL mode, `BEGIN IMMEDIATE`, nested `SAVEPOINT`s) per ADR-0001 |
| Migration Runner | `src/core/migrate.js` | Versioned SQL migrations, SHA-256 checksums, expand-and-contract discipline |
| Auth & Scoped RBAC | `src/core/auth.js` | `scrypt` password hashing, HMAC-SHA256 stateless session tokens, scoped project/org roles, least privilege, temporary elevation |
| Audit Trail | `src/core/audit.js` | Append-only audit events recording actor, action, resource, authz, prev/new state, result, correlation ID |
| Canonical Registry | `src/core/registry.js` | Loads `registry/projects.json`, validates schema & 5 independent lifecycle dimensions, detects spec drift |
| Validation & Errors | `src/core/validation.js`, `src/core/errors.js` | Input/output validation, safe slugs/paths, XSS escaping, typed domain errors |
| Open Participation | `src/modules/participation.js` | Open registration, verification states, profiles, multi-project joining, membership lifecycle |
| Collaboration Engine | `src/modules/collaboration.js` | Modules, issues, **atomic transactional claiming**, overlap/duplicate detection, collaboration groups, handover, ADRs |
| GitHub Integration | `src/modules/github.js` | HMAC-SHA256 webhook verification, replay deduplication, idempotent repo provisioning saga (read-back verified, no auto-delete), PR/issue sync & reconciliation |
| Event & Job Orchestration | `src/modules/orchestration.js` | Outbox/inbox events, leased jobs, retries with exponential backoff + jitter, DLQ, saga recovery |
| Governance & Ledger | `src/modules/governance.js` | Multi-type contribution ledger (never commit-only), outcomes, disputes, incidents, governance decisions |
| Email Adapter | `src/modules/email.js` | Brevo v3 HTTP adapter (zero-dep, direct auth-token send, API-key redaction, no paid fallback) |
| Optional AI Adapters | `src/modules/ai.js` | Gemini / Groq / Cloudflare Workers AI / NIM (dev-only guard) HTTP adapters, strict output validation, deterministic fallback, zero paid fallback |
| Context Export | `src/modules/context-export.js` | Explicit allowlist Markdown/JSON/starter-prompt/role/issue bundles with hashes & staleness warnings |
| File Upload Guard | `src/modules/uploads.js` | Size limits, MIME + magic-byte checks, extension mismatch rejection, private-by-default isolation |
| Backup & Recovery | `src/modules/backup.js` | Consistent SQLite snapshot, SHA-256 manifest, real restore + integrity verification |
| Notifications | `src/modules/notifications.js` | In-app notifications, dedup, delivery attempt tracking (graceful deferral when email unconfigured) |
| HTTP API Router | `src/api/router.js` | Standard Fetch `Request -> Response` API gateway with security headers & CORS policy |
| Public Platform + Portal | `public/` | Black/white monochrome, thin borders, keyboard-accessible UI driven by canonical registry + API |

## 3. Data Flow Diagram

```mermaid
flowchart LR
  Public["Public Web Platform (static + registry)"] --> API["Fetch API Router"]
  Portal["Contributor / Maintainer Portal"] --> API
  GH["GitHub App & Webhooks"] -->|"HMAC-SHA256 + Dedup"| API
  API --> Auth["Scoped RBAC & Auth"]
  Auth --> Modules["Domain Modules (Participation, Collab, Governance, Exports, Uploads)"]
  Modules --> DB[("SQLite WAL (47 tables, 4 migrations)")]
  Modules --> Outbox["Outbox / Leased Job Queue"]
  Outbox --> Worker["Async Runner / DLQ / Reconciler"]
  Worker --> GH
  Worker --> Notif["In-App / Optional Email"]
  Modules -.->|"Optional, Never Blocking"| AI["AI Adapters (No Paid Fallback)"]
```

## 4. Source-of-Truth Separation

GitHub is authoritative for code, branches, commits, PRs, reviews, CI results, releases, and actual repository permissions.
Platform DB (SQLite per ADR-0001) is authoritative for contributor accounts, profiles, internal memberships, scoped role grants, governance decisions, job/audit/incident history.
Version-controlled `registry/projects.json` is authoritative for the public project catalogue; versioned `specs/*.md` is authoritative for approved project specifications.
See `docs/SOURCE_OF_TRUTH_MATRIX.md` for full reconciliation metadata requirements.

## 5. Independent Lifecycle Dimensions

Every project tracks 5 orthogonal dimensions (never collapsed into one status):
- **Governance:** `PROPOSED | UNDER_REVIEW | APPROVED | PAUSED | ARCHIVED`
- **Development:** `PLANNING | ACTIVE | BLOCKED | TESTING | MAINTENANCE`
- **Release:** `DRAFT | VALIDATING | APPROVED | PUBLISHED | DEPLOYED | ROLLED_BACK`
- **Deployment:** `NOT_DEPLOYED | DEPLOYING | HEALTHY | DEGRADED | FAILED | ROLLED_BACK`
- **Maintenance:** `ACTIVE_MAINTENANCE | NEEDS_MAINTENANCE | PAUSED`

## 6. Key Non-Functional Guarantees (and Honest Limits)

- **Zero paid fallback:** When AI or external providers fail/unset, core workflows continue deterministically.
- **No silent overwrites:** Optimistic concurrency (`version` columns) and atomic transactions protect claims, memberships, and synced projections.
- **No destructive auto-rollback:** Failed repository provisioning moves to `NEEDS_APPROVAL`/`DEAD_LETTER` and never deletes a repository automatically.
- **Local vs. Cloud gap:** Node.js 24 + SQLite + Brevo/AI HTTP adapters (mock-tested) are verified; live Brevo credentials, optional GitHub OAuth callback host, webhook HTTPS tunnel/host, and multi-region scaling require external provisioning. Cloudflare Workers/D1 is deferred (ADR-0001).

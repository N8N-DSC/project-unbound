# PROJECT: UNBOUND

**Organisation:** `N8N-DSC` | **Tagline:** *Build beyond the obvious.*
**Community Email:** `n8ndatasciencecommunityevents@gmail.com`
**Existing Community Website (Untouched):** https://n8n-ds-community.netlify.app/
**Live Control Plane (Cloudflare Workers + D1):** https://project-unbound.project-unbound.workers.dev

> **ONE SHARED VISION. MANY CONTRIBUTORS. PARALLEL DEVELOPMENT. CONTROLLED INTEGRATION. TRANSPARENT GOVERNANCE. AUTOMATED OPERATIONS. RECOVERABLE SYSTEMS.**

PROJECT: UNBOUND is an open, automation-first, **₹0/month** multi-project engineering lifecycle and collaboration ecosystem. It is not a portfolio site or static catalogue — it coordinates project specifications, open contributor participation, scoped RBAC, atomic issue claiming, PR merge safeguards, contribution attribution, community innovation/governance, durable orchestration, signed GitHub webhooks, encrypted backups, and incident recovery.

---

## Status at a Glance

- **Runtime Target (ADR-0002, Active Cloud Deployment):** Cloudflare Workers + D1 (`APAC/SIN`, `project-unbound-db`, 48 tables) + Workers Static Assets + Cron Triggers (`*/15 * * * *`) — **zero personal-PC dependency**.
- **Local / Historical Compatibility (ADR-0001):** Node.js 24 + SQLite (`node:sqlite`, zero runtime npm dependencies). Both ADRs are preserved intact.
- **Repository Visibility:** **`PUBLIC` (Student Community Public Beta — launched `2026-12-30` by explicit admin authorisation)**
- **Launch Gate Status:** **Gate 0 `CLOSED` (`2026-12-30`) · Public Beta `LIVE` (14-day pilot waived by admin — not completed prior to beta launch).** See [GATE0_FINAL_CLOSURE_REPORT.md](GATE0_FINAL_CLOSURE_REPORT.md) and [docs/LAUNCH_GATE_STATUS.md](docs/LAUNCH_GATE_STATUS.md).
- **Project Repositories Created:** **0 of 17** (none created prematurely; `fine-print-assassin` is **not** activated).
- **Uploads:** `UPLOADS_ENABLED=false` enforced until a secure, card-free storage backend is approved (`GAP-009`).
- **AI:** `AI_ENABLED=false` on Workers Free; optional HTTP adapters (`Gemini`, `Groq`, `Cloudflare Workers AI`, dev-only `NVIDIA NIM`) never gate core workflows and never approve/merge PRs.

### Honest Component Readiness Summary

| Area | Status | Notes |
| --- | --- | --- |
| Registry, 17 `v1.0.0` specs & catalogue | **Implemented & Verified** | `npm run validate:registry`, `catalogue/`, `public/data/projects-detail.json` |
| API, auth, RBAC, claims, merge safeguards | **Implemented & Verified** | Tested locally (`npm test`) and synthetic live rehearsal on `workers.dev` |
| `MIT` licence, `DCO v1.1` & secret-history scanner | **Implemented & Verified** | `LICENSE`, `DCO`, `scripts/{check-license,verify-dco,scan-secrets}.js` |
| GitHub Actions CI & DCO PR workflows | **Implemented (Not Yet Verified Remotely)** | `.github/workflows/{ci,dco}.yml` SHA-pinned; awaits first remote PR run |
| GitHub D1 backup & 6h health workflow | **Implemented & Verified** | `.github/workflows/d1-backup-and-health.yml` (move backups private before public flip) |
| Branch rulesets on `main` | **Active (Free on Public)** | Requires PR, 1 human approval, `ci` & `dco` checks, blocks force-push/deletion |
| External DCO App | **Not Installed (Optional)** | Repo-owned `.github/workflows/dco.yml` enforces DCO v1.1 at ₹0/month |
| Automated D1 backup artifacts | **Guarded (Private-Repo Only)** | Backup upload auto-blocks on public repos; route daily backups to a separate private ops repo |
| 17 individual project repos | **Not Created (`0 of 17`)** | Provisioned only as projects graduate individually |

---

## Four-Layer Platform Architecture

```mermaid
flowchart TB
  subgraph L1["Layer 1 — Public Discovery"]
    CAT["Public Catalogue (catalogue/ — GitHub Pages ready)"]
    FEED["Public Feeds (/api/public/*.json)"]
    EXP["Agent Context Exports (MD + JSON + manifest)"]
  end

  subgraph L2["Layer 2 — Contributor & Collaboration"]
    AUTH["Auth (PBKDF2 / scrypt + Magic Link + GitHub OAuth)"]
    COLLAB["Atomic Claims, Dependencies & PR Safeguards"]
    COMM["Showcase, Idea Pitching & Non-Binding Voting"]
    LEDGER["Multi-Kind Contribution Ledger & Disputes"]
  end

  subgraph L3["Layer 3 — Control Plane & Orchestration"]
    REG["Canonical Registry (registry/projects.json + 17 specs)"]
    CRON["Durable Cron & Outbox / Retry / DLQ"]
    SEC["RBAC, Rate Limits, Quota Shedding & Audit Trigger"]
    AI["Optional Advisory-Only AI Adapters"]
  end

  subgraph L4["Layer 4 — GitHub & Project Execution"]
    APP["GitHub App (n8n-dsc-unbound-bot, signed webhooks)"]
    PROV["Gated Repo Provisioning Saga (templates/project-repo)"]
    BACKUP["GitHub Actions: 6h Health + Daily Encrypted D1 Backup"]
  end

  L1 --> L3
  L2 --> L3
  L3 --> L4
  APP -->|"X-Hub-Signature-256"| CRON
  REG --> CAT
  REG --> EXP
```

### Event, Webhook & Orchestration Data Flow

```mermaid
sequenceDiagram
  participant GH as GitHub (App / Webhooks)
  participant W as Cloudflare Worker
  participant D1 as Cloudflare D1 (48 tables)
  participant BR as Brevo Email API
  participant GHA as GitHub Actions (Backup)

  GH->>W: POST /api/webhooks/github (HMAC-SHA-256)
  W->>W: Verify signature & payload size limit
  W->>D1: Atomic batch (webhook_deliveries + inbox_events + automation_jobs)
  D1-->>W: Deduplicated (UNIQUE delivery_id)
  W-->>GH: 202 Accepted

  loop Every 15 min (Cron Trigger)
    W->>D1: stale_claims_sweep, role_expiry_sweep, outbox_drain
  end

  W->>BR: Verification / Reset / Magic-Link email (quota-checked)
  GHA->>D1: Daily d1 export -> AES-256-GCM encrypt -> decrypt & integrity_check
```

See [docs/FOUR_LAYER_ARCHITECTURE.md](docs/FOUR_LAYER_ARCHITECTURE.md) for the full Mermaid ER diagram, source-of-truth matrix, and GitHub organisation team hierarchy.

---

## Complete 17-Project Catalogue

All 17 original concepts remain distinct with `v1.0.0` draft specifications in [`specs/`](specs/). Zero metrics are fabricated; every project stays `PROPOSED` / `UNDER_REVIEW` until formal governance approval.

| # | Project | Category | Risk | Spec (`v1.0.0`) | Governance |
| ---: | --- | --- | --- | --- | --- |
| 1 | **Fine Print Assassin** | Document & Consumer Intelligence | `HIGH` | [fine-print-assassin.md](specs/fine-print-assassin.md) | `UNDER_REVIEW` |
| 2 | **RealityCheck** | Computer Vision | `HIGH` | [reality-check.md](specs/reality-check.md) | `PROPOSED` |
| 3 | **Bureaucracy Autopilot** | Civic & Document Intelligence | `HIGH` | [bureaucracy-autopilot.md](specs/bureaucracy-autopilot.md) | `PROPOSED` |
| 4 | **DeadStock** | Forecasting & Retail ML | `MEDIUM` | [dead-stock.md](specs/dead-stock.md) | `PROPOSED` |
| 5 | **Invisible Queue** | Forecasting & Civic Systems | `MEDIUM` | [invisible-queue.md](specs/invisible-queue.md) | `PROPOSED` |
| 6 | **GhostWriter for Reality** | Productivity & NLP | `MEDIUM` | [ghostwriter-for-reality.md](specs/ghostwriter-for-reality.md) | `PROPOSED` |
| 7 | **RepairGPT** | Multimodal Diagnostics | `HIGH` | [repair-gpt.md](specs/repair-gpt.md) | `PROPOSED` |
| 8 | **Lost Opportunity Radar** | Opportunity & Information Retrieval | `MEDIUM` | [lost-opportunity-radar.md](specs/lost-opportunity-radar.md) | `PROPOSED` |
| 9 | **Digital Archaeologist** | Search & Local-First Systems | `HIGH` | [digital-archaeologist.md](specs/digital-archaeologist.md) | `PROPOSED` |
| 10 | **Silent Infrastructure Detector** | Geospatial & Computer Vision | `HIGH` | [silent-infrastructure-detector.md](specs/silent-infrastructure-detector.md) | `PROPOSED` |
| 11 | **Reverse Insurance** | Document & Consumer Intelligence | `HIGH` | [reverse-insurance.md](specs/reverse-insurance.md) | `PROPOSED` |
| 12 | **Process Intelligence AI** | Process Mining & Analytics | `HIGH` | [process-intelligence-ai.md](specs/process-intelligence-ai.md) | `PROPOSED` |
| 13 | **KAAGAZ OS** | Civic & Document Intelligence | `HIGH` | [kaagaz-os.md](specs/kaagaz-os.md) | `PROPOSED` |
| 14 | **SADAK EYE** | Geospatial & Computer Vision | `HIGH` | [sadak-eye.md](specs/sadak-eye.md) | `PROPOSED` |
| 15 | **BOLI BRIDGE** | Speech & Indic NLP | `HIGH` | [boli-bridge.md](specs/boli-bridge.md) | `PROPOSED` |
| 16 | **NYAY TRACE** | Legal & Document Intelligence | `CRITICAL` | [nyay-trace.md](specs/nyay-trace.md) | `PROPOSED` |
| 17 | **JUGAAD LAB** | Hardware & Embedded Engineering | `CRITICAL` | [jugaad-lab.md](specs/jugaad-lab.md) | `PROPOSED` |

*Note: `Silent Infrastructure Detector` (event detection + privacy masking) and `SADAK EYE` (longitudinal temporal visual memory + repair verification) are kept strictly distinct.*

---

## Technology Stack & Zero-Cost Controls

| Layer | Technology | Cost | Notes |
| --- | --- | --- | --- |
| Edge Runtime & API | Cloudflare Workers | ₹0/mo | 100k req/day, 10 ms CPU/req, hard cap, no card |
| Persistent Database | Cloudflare D1 (SQLite-compatible) | ₹0/mo | 500 MB/DB, 48 tables, append-only `audit_events` trigger |
| Local / Test Runtime | Node.js 24 (`node:sqlite`, `node:crypto`, `node:test`) | ₹0/mo | Zero runtime npm dependencies |
| Static Catalogue | `catalogue/` (generated from `registry/projects.json`) | ₹0/mo | GitHub Pages ready, zero external JS deps |
| Email | Brevo Transactional v3 API | ₹0/mo | Free tier (300/day), quota-tracked |
| Backups & Health | GitHub Actions (`d1-backup-and-health.yml`) | ₹0/mo | Daily AES-256-GCM encrypted export + integrity verify |
| AI (Optional) | Disabled by default; pluggable HTTP adapters | ₹0/mo | Zero paid fallbacks; advisory-only |

---

## Security, Participation & Governance Highlights

- **Open participation:** Self-service registration and project joining; privileged roles are strictly scoped (`project` vs `org`) and time-bounded.
- **No self-approval / self-adjudication:** Authors cannot approve their own ADRs, review their own showcase submissions, decide their own proposals, or adjudicate their own disputes.
- **Merge safeguards:** `/api/projects/:id/prs/:prId/merge-eligibility` verifies issue linkage, human `APPROVE` verdict, zero unresolved `CHANGES_REQUESTED`, zero open `DEPENDS_ON`/`SCHEMA_CONFLICT`/`API_CONFLICT` dependencies, and flags overlapping changed files — **`AI_ADVISORY` never satisfies approval**.
- **Community voting:** `SUPPORT`, `IMPROVE`, `CONCERN`, `ABSTAIN` are non-binding signals; archival/removal proposals enforce a 30-day `IMPROVEMENT_WINDOW`.
- **Append-only audit:** SQLite/D1 trigger rejects `UPDATE`/`DELETE` on `audit_events`.
- **Auth & Sessions:** Versioned password hashes (`scrypt` on Node, `PBKDF2-SHA-256` 100k on Workers), passwordless Brevo magic-link (`< 1 ms` SHA-256 one-time token), HMAC sessions with `token_version` revocation.

---

## Quick Start (Local Development)

```powershell
npm run validate:registry     # Validate canonical 17-project registry
npm run build:catalogue       # Generate public GitHub Pages catalogue/
npm run build:project-data    # Generate public/data/projects-detail.json
npm run quality               # Syntax + registry + spec_path + secret scan
npm run check:license         # Verify MIT text, DCO v1.1 & metadata consistency
npm run scan:secrets          # Scan tracked files for secrets / forbidden files
npm run scan:secrets:history  # Scan full Git history for secrets / forbidden files
npm test                      # Run all automated Node tests
npm run seed                  # Seed local SQLite database
npm start                     # Serve locally on http://127.0.0.1:8787
```

Environment configuration templates: [`.env.example`](.env.example), [`.env.pilot.example`](.env.pilot.example). **Never commit `.env`, `.env.pilot`, `*.pem`, `*.enc`, or `data/*.db`.**

---

## Key Documentation & Repository Structure

- **Architecture & Contracts:** [docs/FOUR_LAYER_ARCHITECTURE.md](docs/FOUR_LAYER_ARCHITECTURE.md) · [docs/API_REFERENCE.md](docs/API_REFERENCE.md) · [docs/GITHUB_ORG_AND_REPO_STANDARDS.md](docs/GITHUB_ORG_AND_REPO_STANDARDS.md) · [docs/SOURCE_OF_TRUTH_MATRIX.md](docs/SOURCE_OF_TRUTH_MATRIX.md)
- **Decisions & Reports:** [docs/ARCHITECTURE_DECISIONS.md](docs/ARCHITECTURE_DECISIONS.md) (ADR-0001) · [docs/ADR-0002_CLOUDFLARE_MIGRATION_DESIGN.md](docs/ADR-0002_CLOUDFLARE_MIGRATION_DESIGN.md) · [docs/FINAL_UNBOUND_IMPLEMENTATION_REPORT.md](docs/FINAL_UNBOUND_IMPLEMENTATION_REPORT.md)
- **Security, Privacy & Cost:** [SECURITY.md](SECURITY.md) · [docs/SYSTEM_THREAT_MODEL.md](docs/SYSTEM_THREAT_MODEL.md) · [docs/PRIVACY_AND_DPDP_REVIEW.md](docs/PRIVACY_AND_DPDP_REVIEW.md) · [docs/INFRASTRUCTURE_COST_REGISTER.md](docs/INFRASTRUCTURE_COST_REGISTER.md) · [docs/FREE_TIER_LIMITS.md](docs/FREE_TIER_LIMITS.md)
- **Licensing, DCO & Public Release:** [LICENSE](LICENSE) (`MIT`) · [DCO](DCO) (`v1.1`) · [docs/LICENSING_AND_COPYRIGHT.md](docs/LICENSING_AND_COPYRIGHT.md) · [docs/DCO_CONTRIBUTION_PROCESS.md](docs/DCO_CONTRIBUTION_PROCESS.md) · [docs/INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md](docs/INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md) · [docs/PUBLIC_RELEASE_SECURITY_AUDIT.md](docs/PUBLIC_RELEASE_SECURITY_AUDIT.md) · [docs/PUBLIC_RELEASE_READINESS.md](docs/PUBLIC_RELEASE_READINESS.md)
- **Contributing & Governance:** [CONTRIBUTING.md](CONTRIBUTING.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · [docs/GOVERNANCE_AND_POLICIES.md](docs/GOVERNANCE_AND_POLICIES.md) · [docs/LAUNCH_GATE_STATUS.md](docs/LAUNCH_GATE_STATUS.md)

| Directory | Purpose |
| --- | --- |
| `registry/` | Canonical 17-project JSON registry & schema |
| `specs/` | All 17 `v1.0.0` draft specifications + `TEMPLATE.md` |
| `catalogue/` | Generated static GitHub Pages catalogue & 34 agent context exports |
| `cloudflare/` | Cloudflare Workers runtime (`index.js`, `parity-routes.js`, `db-d1.js`, `crypto.js`, `schema-d1.sql`, `wrangler.toml`) |
| `src/` | Local Node.js 24 + SQLite API server & modular domain engine |
| `public/` | Monochrome contributor portal & maintainer console |
| `db/migrations/` | Expand-and-contract SQLite schema migrations (48 tables) |
| `templates/project-repo/` | Standard repository template for future gated project provisioning |
| `org-profile/profile/` | Ready-to-copy `N8N-DSC/.github` organisation profile README |
| `scripts/` | Registry validator, catalogue builder, quality/secret scan, backup/encrypt/restore, preflight |
| `tests/` | Automated unit, integration, security, concurrency, email, GitHub App & architecture tests |

---

## License & Attribution

Licensed under the **MIT License** ([LICENSE](LICENSE), `SPDX-License-Identifier: MIT`) with contributor certification via **Developer Certificate of Origin Version 1.1** ([DCO](DCO), `git commit -s` — see [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/DCO_CONTRIBUTION_PROCESS.md](docs/DCO_CONTRIBUTION_PROCESS.md)). Contributors retain copyright in their original work unless a separate valid written agreement states otherwise; see [docs/INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md](docs/INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md). Rights-holder confirmation of existing ownership and Gate 0 final human sign-off (`G0-H4`) remain pending before public release.

Contributions are credited across engineering, research, data preparation, design, testing, documentation, reviews, mentoring, maintenance, bug reporting, architecture, and community support — never commit count alone.

<p align="center">
  <img src="./.github/assets/unbound-hero.svg" alt="PROJECT: UNBOUND — Build beyond the obvious. N8N-DSC Public Beta." width="100%" />
</p>

<p align="center">
  <a href="https://project-unbound.project-unbound.workers.dev">
    <img src="./.github/assets/cta-launch-platform.svg" alt="Open Live Platform — project-unbound.project-unbound.workers.dev" height="54" />
  </a>
</p>

<p align="center">
  <a href="https://project-unbound.project-unbound.workers.dev/#project/fine-print-assassin"><strong>Explore 17 Projects</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="https://github.com/N8N-DSC"><strong>Org Profile</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="docs/FOUR_LAYER_ARCHITECTURE.md"><strong>Architecture</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="CONTRIBUTING.md"><strong>Contribute (DCO)</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="LICENSE"><strong>MIT License</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="https://n8n-ds-community.netlify.app/"><strong>N8N-DSC Site &#8599;</strong></a>
</p>

<p align="center">
  <img src="./.github/assets/animated-divider.svg" alt="" width="100%" />
</p>

> **ONE SHARED VISION. MANY CONTRIBUTORS. PARALLEL DEVELOPMENT. CONTROLLED INTEGRATION. TRANSPARENT GOVERNANCE. AUTOMATED OPERATIONS. RECOVERABLE SYSTEMS.**

**PROJECT: UNBOUND** is N8N-DSC's open, automation-first, **₹0/month** multi-project engineering ecosystem. It coordinates versioned project specifications, open contributor participation, atomic issue claiming, PR merge safeguards, multi-kind credit attribution, community voting, signed GitHub webhooks, and encrypted backups — running live with zero personal-PC dependency.

| Live State | Value |
| --- | --- |
| **Visibility & Release** | **`PUBLIC BETA`** *(launched `2026-12-30`; Gate 0 `CLOSED`; 14-day pilot waived by admin)* |
| **Live Control Plane** | [`project-unbound.project-unbound.workers.dev`](https://project-unbound.project-unbound.workers.dev) (`Cloudflare Workers + D1`) |
| **Projects Registered** | **`17`** distinct `v1.0.0` specs (`0 of 17` sub-repos created prematurely) |
| **Operating Cost** | **`₹0/month`** · `0` runtime npm deps · `0` credit cards · `UPLOADS_ENABLED=false` · `AI_ENABLED=false` |
| **Licence & Sign-Off** | **`MIT`** ([`LICENSE`](LICENSE)) + **`DCO v1.1`** ([`DCO`](DCO)) · `protect-main` ruleset active (`ci` + `dco`) |

<p align="center">
  <img src="./.github/assets/animated-divider.svg" alt="" width="100%" />
</p>

## Four-Layer Architecture

<p align="center">
  <img src="./.github/assets/unbound-flow.svg" alt="Animated four-layer architecture: Public Discovery, Collaboration, Control Plane, GitHub Execution" width="100%" />
</p>

<details>
<summary><strong>&#9654; Expand live Mermaid sequence &amp; webhook data-flow diagram</strong></summary>

```mermaid
sequenceDiagram
  participant GH as GitHub (App / Webhooks)
  participant W as Cloudflare Worker
  participant D1 as Cloudflare D1 (48 tables)
  participant BR as Brevo Email API
  participant GHA as GitHub Actions (CI / DCO / Backup)

  GH->>W: POST /api/webhooks/github (HMAC-SHA-256)
  W->>W: Verify signature & payload size limit
  W->>D1: Atomic batch (webhook_deliveries + inbox_events + automation_jobs)
  D1-->>W: Deduplicated (UNIQUE delivery_id)
  W-->>GH: 202 Accepted

  loop Every 15 min (Cron Trigger)
    W->>D1: stale_claims_sweep, role_expiry_sweep, outbox_drain
  end

  W->>BR: Verification / Reset / Magic-Link email (quota-checked)
  GHA->>D1: Daily d1 export -> AES-256-GCM encrypt (private-repo guard active)
```

See [docs/FOUR_LAYER_ARCHITECTURE.md](docs/FOUR_LAYER_ARCHITECTURE.md) for the full ER diagram, source-of-truth matrix, and team hierarchy.

</details>

---

## All 17 Registered Projects

Every project has a distinct `v1.0.0` draft spec in [`specs/`](specs/) and opens directly inside the live **8-tab Project Detail Workspace**. Click **Open** to jump right in.

| # | Project | Category | Risk | Status | Live App | Spec |
| ---: | --- | --- | --- | --- | --- | --- |
| 01 | **Fine Print Assassin** | Document & Consumer Intelligence | `HIGH` | `UNDER_REVIEW` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/fine-print-assassin) | [Spec](specs/fine-print-assassin.md) |
| 02 | **RealityCheck** | Computer Vision | `HIGH` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/reality-check) | [Spec](specs/reality-check.md) |
| 03 | **Bureaucracy Autopilot** | Civic & Document Intelligence | `HIGH` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/bureaucracy-autopilot) | [Spec](specs/bureaucracy-autopilot.md) |
| 04 | **DeadStock** | Forecasting & Retail ML | `MEDIUM` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/dead-stock) | [Spec](specs/dead-stock.md) |
| 05 | **Invisible Queue** | Forecasting & Civic Systems | `MEDIUM` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/invisible-queue) | [Spec](specs/invisible-queue.md) |
| 06 | **GhostWriter for Reality** | Productivity & NLP | `MEDIUM` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/ghostwriter-for-reality) | [Spec](specs/ghostwriter-for-reality.md) |
| 07 | **RepairGPT** | Multimodal Diagnostics | `HIGH` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/repair-gpt) | [Spec](specs/repair-gpt.md) |
| 08 | **Lost Opportunity Radar** | Opportunity & Information Retrieval | `MEDIUM` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/lost-opportunity-radar) | [Spec](specs/lost-opportunity-radar.md) |
| 09 | **Digital Archaeologist** | Search & Local-First Systems | `HIGH` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/digital-archaeologist) | [Spec](specs/digital-archaeologist.md) |
| 10 | **Silent Infrastructure Detector** | Geospatial & Computer Vision | `HIGH` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/silent-infrastructure-detector) | [Spec](specs/silent-infrastructure-detector.md) |
| 11 | **Reverse Insurance** | Document & Consumer Intelligence | `HIGH` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/reverse-insurance) | [Spec](specs/reverse-insurance.md) |
| 12 | **Process Intelligence AI** | Process Mining & Analytics | `HIGH` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/process-intelligence-ai) | [Spec](specs/process-intelligence-ai.md) |
| 13 | **KAAGAZ OS** | Civic & Document Intelligence | `HIGH` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/kaagaz-os) | [Spec](specs/kaagaz-os.md) |
| 14 | **SADAK EYE** | Geospatial & Computer Vision | `HIGH` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/sadak-eye) | [Spec](specs/sadak-eye.md) |
| 15 | **BOLI BRIDGE** | Speech & Indic NLP | `HIGH` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/boli-bridge) | [Spec](specs/boli-bridge.md) |
| 16 | **NYAY TRACE** | Legal & Document Intelligence | `CRITICAL` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/nyay-trace) | [Spec](specs/nyay-trace.md) |
| 17 | **JUGAAD LAB** | Hardware & Embedded Engineering | `CRITICAL` | `PROPOSED` | [Open &rarr;](https://project-unbound.project-unbound.workers.dev/#project/jugaad-lab) | [Spec](specs/jugaad-lab.md) |

> *`Silent Infrastructure Detector` (civic defect detection + privacy masking) and `SADAK EYE` (longitudinal temporal visual memory + repair verification) remain strictly distinct.*

---

## Interactive Technical Reference

<details>
<summary><strong>&#9654; Honest Component &amp; Gate Status Matrix</strong></summary>

| Area | Status | Notes |
| --- | --- | --- |
| Registry, 17 `v1.0.0` specs & catalogue | **Implemented & Verified** | `npm run validate:registry`, `catalogue/`, `public/data/projects-detail.json` |
| API, auth, RBAC, claims, merge safeguards | **Implemented & Verified** | `50/50` automated tests + live E2E + Phase 12 edge load checks |
| `MIT` licence, `DCO v1.1` & secret-history scanner | **Implemented & Verified** | `LICENSE`, `DCO`, `scripts/{check-license,verify-dco,scan-secrets}.js` (`468` blobs clean) |
| GitHub Actions `ci` & `dco` PR workflows | **Active (`ci` Green)** | `.github/workflows/{ci,dco}.yml` SHA-pinned; `dco` required on PRs via `protect-main` |
| `d1-backup-and-health` workflow | **Guarded (Private-Repo Only)** | Auto-blocks backup artifact upload on public repos; route backups to a private ops repo |
| Branch ruleset on `main` | **Active (`protect-main`)** | PR + 1 human approval + `ci` + `dco` required; blocks force-push & deletion |
| 17 individual project repos | **Not Created (`0 of 17`)** | Provisioned only as projects graduate individually |

</details>

<details>
<summary><strong>&#9654; Technology Stack &amp; ₹0/month Cost Guardrails</strong></summary>

| Layer | Technology | Cost | Notes |
| --- | --- | --- | --- |
| Edge Runtime & API | Cloudflare Workers | ₹0/mo | 100k req/day, 10 ms CPU/req, hard cap, no card |
| Persistent Database | Cloudflare D1 (SQLite-compatible) | ₹0/mo | 500 MB/DB, 48 tables, append-only `audit_events` trigger |
| Local / Test Runtime | Node.js 24 (`node:sqlite`, `node:crypto`, `node:test`) | ₹0/mo | Zero runtime npm dependencies |
| Static Catalogue | `catalogue/` (generated from `registry/projects.json`) | ₹0/mo | Zero external JS dependencies |
| Email | Brevo Transactional v3 API | ₹0/mo | Free tier (300/day), quota-tracked |
| Backups & CI | GitHub Actions (`ci.yml`, `dco.yml`, `d1-backup-and-health.yml`) | ₹0/mo | SHA-pinned, least-privilege |
| AI (Optional) | Disabled by default (`AI_ENABLED=false`) | ₹0/mo | Zero paid fallbacks; advisory-only |

</details>

<details>
<summary><strong>&#9654; Security, Participation &amp; Governance Highlights</strong></summary>

- **Open participation:** Self-service registration and project joining; no competitive shortlisting; privileged roles strictly scoped and time-bounded.
- **No self-approval / self-adjudication:** Authors cannot approve their own ADRs, decide their own proposals, or adjudicate their own disputes.
- **Merge safeguards:** `/api/projects/:id/prs/:prId/merge-eligibility` enforces linked issue, human `APPROVE`, zero unresolved `CHANGES_REQUESTED`, zero open blocking deps, and flags file overlaps — **`AI_ADVISORY` never approves or merges**.
- **Append-only audit:** SQLite/D1 trigger rejects `UPDATE`/`DELETE` on `audit_events`.
- **Auth & sessions:** Versioned password hashes (`scrypt` on Node, `PBKDF2-SHA-256` 100k on Workers), passwordless SHA-256 magic-link, HMAC sessions with `token_version` revocation.
- **Accountable stewards (2026-12-30):** Platform + Community (`@Mrityunjai-hue`), Security + Governance + Privacy (`@iamdeveshk`). *External DPDP legal review recommended before broad public PII growth.*

</details>

<details>
<summary><strong>&#9654; Local Quick Start &amp; Environment Configuration</strong></summary>

```powershell
git clone https://github.com/N8N-DSC/project-unbound.git
cd project-unbound
npm run validate:registry     # Validate canonical 17-project registry
npm run build:catalogue       # Generate catalogue/
npm run build:project-data    # Generate public/data/projects-detail.json
npm run quality               # Syntax + registry + spec_path + secret scan
npm run check:license         # Verify MIT text, DCO v1.1 & metadata consistency
npm run scan:secrets:history  # Full working-tree & Git history secret scan
npm test                      # Run all 50 automated Node tests
npm run seed                  # Seed local SQLite database
npm start                     # Serve locally on http://127.0.0.1:8787
```

Environment templates: [`.env.example`](.env.example), [`.env.pilot.example`](.env.pilot.example). **Never commit `.env`, `.env.pilot`, `*.pem`, `*.enc`, or `data/*.db`.**

</details>

<details>
<summary><strong>&#9654; Documentation Index &amp; Repository Layout</strong></summary>

- **Architecture & API:** [docs/FOUR_LAYER_ARCHITECTURE.md](docs/FOUR_LAYER_ARCHITECTURE.md) · [docs/API_REFERENCE.md](docs/API_REFERENCE.md) · [docs/GITHUB_ORG_AND_REPO_STANDARDS.md](docs/GITHUB_ORG_AND_REPO_STANDARDS.md) · [docs/SOURCE_OF_TRUTH_MATRIX.md](docs/SOURCE_OF_TRUTH_MATRIX.md)
- **Decisions & Reports:** [docs/ARCHITECTURE_DECISIONS.md](docs/ARCHITECTURE_DECISIONS.md) (ADR-0001) · [docs/ADR-0002_CLOUDFLARE_MIGRATION_DESIGN.md](docs/ADR-0002_CLOUDFLARE_MIGRATION_DESIGN.md) · [GATE0_FINAL_CLOSURE_REPORT.md](GATE0_FINAL_CLOSURE_REPORT.md) · [GATE0_FINAL_INDEPENDENT_AUDIT.md](GATE0_FINAL_INDEPENDENT_AUDIT.md)
- **Licensing, DCO & IP:** [LICENSE](LICENSE) · [DCO](DCO) · [docs/LICENSING_AND_COPYRIGHT.md](docs/LICENSING_AND_COPYRIGHT.md) · [docs/DCO_CONTRIBUTION_PROCESS.md](docs/DCO_CONTRIBUTION_PROCESS.md) · [docs/INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md](docs/INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md)
- **Security, Privacy & Release:** [SECURITY.md](SECURITY.md) · [docs/SYSTEM_THREAT_MODEL.md](docs/SYSTEM_THREAT_MODEL.md) · [docs/PRIVACY_AND_DPDP_REVIEW.md](docs/PRIVACY_AND_DPDP_REVIEW.md) · [docs/PUBLIC_RELEASE_SECURITY_AUDIT.md](docs/PUBLIC_RELEASE_SECURITY_AUDIT.md) · [docs/PUBLIC_RELEASE_READINESS.md](docs/PUBLIC_RELEASE_READINESS.md)
- **Contributing & Governance:** [CONTRIBUTING.md](CONTRIBUTING.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · [docs/GOVERNANCE_AND_POLICIES.md](docs/GOVERNANCE_AND_POLICIES.md) · [docs/LAUNCH_GATE_STATUS.md](docs/LAUNCH_GATE_STATUS.md)

| Directory | Purpose |
| --- | --- |
| `registry/` | Canonical 17-project JSON registry & schema |
| `specs/` | All 17 `v1.0.0` draft specifications + `TEMPLATE.md` |
| `catalogue/` | Generated static catalogue & 34 agent context exports |
| `cloudflare/` | Cloudflare Workers runtime (`index.js`, `parity-routes.js`, `db-d1.js`, `schema-d1.sql`) |
| `src/` | Local Node.js 24 + SQLite compatibility API server |
| `public/` | Obsidian contributor portal & 8-tab project detail workspace |
| `db/migrations/` | Expand-and-contract SQLite schema migrations (48 tables) |
| `templates/project-repo/` | Standard template for future project repositories |
| `org-profile/profile/` | Source-of-truth for [`N8N-DSC/.github`](https://github.com/N8N-DSC) |
| `scripts/` | Registry, catalogue, quality, licence, DCO, secret-scan & backup tools |
| `tests/` | Automated unit, integration, concurrency, security & architecture tests |

</details>

---

## License, DCO & Attribution

Licensed under the **MIT License** ([`LICENSE`](LICENSE), `SPDX-License-Identifier: MIT`, `Copyright (c) 2026 PROJECT: UNBOUND contributors`). Contributions require **Developer Certificate of Origin Version 1.1** sign-off ([`DCO`](DCO), `git commit -s` — see [`CONTRIBUTING.md`](CONTRIBUTING.md)).

Individual contributors **retain copyright** in their original work; **`N8N-DSC`** (an informal student-led community) serves as steward — see [`docs/INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md`](docs/INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md). Credit spans engineering, research, data preparation, design, testing, documentation, reviews, mentoring, maintenance, bug reporting, architecture, and community support.

<p align="center">
  <img src="./.github/assets/animated-divider.svg" alt="" width="100%" />
</p>

<p align="center">
  <a href="https://project-unbound.project-unbound.workers.dev">
    <img src="./.github/assets/cta-launch-platform.svg" alt="Open Live Platform" height="50" />
  </a>
</p>

<p align="center"><strong>BUILD BEYOND THE OBVIOUS.</strong> &nbsp;&middot;&nbsp; <a href="mailto:n8ndatasciencecommunityevents@gmail.com">n8ndatasciencecommunityevents@gmail.com</a></p>

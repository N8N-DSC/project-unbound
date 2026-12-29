# GATE 0 CLOSURE REPORT — PROJECT: UNBOUND

**Organisation:** N8N-DSC (`n8ndatasciencecommunityevents@gmail.com`)
**Gate 0 Status:** **`OPEN — technical implementation complete; human/evidence blockers documented (see GATE0_FINAL_CLOSURE_REPORT.md)`**
**Updated:** 2026-12-30 (IST)
**Policy:** No Phase 12 feature development, no real contributor invitations, no activation of `fine-print-assassin`, and no creation of the 17 project repositories until every blocking row below is closed and genuinely signed.

---

## 1. Automated Verification Evidence (Actually Executed)

| Check | Command | Actual Result | Notes |
|---|---|---|---|
| Full test suite | `node --test tests/*.test.js` | **27/27 PASS, 0 fail** (`1685.9 ms`) | Covers `PH-01`–`PH-07`, GitHub App RS256 JWT, Phase 9 ops/community, Phase 10 `devToken` prod suppression + OAuth CSRF + quorum/showcase feed, and Brevo mocked email delivery (`tests/email-brevo.test.js`). |
| Quality & secret scan | `npm run quality` | **PASS** (`17 projects, 31 JS files syntax- & secret-checked`) | Verified after Brevo adapter & preflight edits. |
| Non-secret `.env` posture | Key-name check (zero secret values printed) | `SESSION_SECRET` (`len=64`), `GITHUB_WEBHOOK_SECRET` (`len=64`), `TRUST_PROXY=false`, `AI_ENABLED=false`, `GITHUB_ORG=N8N-DSC`, **`NODE_ENV` unset**, **`EMAIL_PROVIDER=none`** | Production mode is **not** active yet. |
| GitHub baseline | Verified previously against `N8N-DSC` | App `6446300`, Installation `198899153`, private control-plane repo `N8N-DSC/project-unbound`, **0/17** project repos created | GitHub Free blocks branch rulesets on private repos (`403`); public pilot repos get free rulesets. |

> **Preflight disclaimer:** Zero technical blockers in `scripts/pilot-preflight.js` means local configuration sanity passed — it does **not** prove independent security verification, offline key backups, live email delivery, or Gate 0 approval.

---

## 2. Blocking Items Required to Close Gate 0

### A. Runtime & Delivery (Technical Blockers Before Any Real Pilot Trial)

| ID | Requirement | Current State | Status | Evidence Needed to Close |
|---|---|---|---|---|
| G0-T1 | **`NODE_ENV=production`** set & verified | Private gitignored `.env.pilot` created (`NODE_ENV=production`, `EMAIL_PROVIDER=brevo`, unique 64-hex `SESSION_SECRET` & `GITHUB_WEBHOOK_SECRET`, `TRUST_PROXY=false`). Verified `0 technical BLOCKER(s)` via `node scripts/pilot-preflight.js .env.pilot` and live probe confirmed `hasDevToken: false` on both verification & password-reset endpoints. | **VERIFIED (2026-12-29)** | Re-verify after any env change or host move. |
| G0-T2 | **Real transactional email provider (`GAP-010`) — Brevo** | **Live verified.** Scoped least-privilege Brevo HTTP v3 API key (`Transactional email: All` only, all other perms `None`, MCP key `OFF`) configured in gitignored `.env.pilot`. Live send against in-memory DB returned `state: "SENT"` (`error: null`, `hasDevToken: false`) for both email verification and password reset, and **user confirmed receipt of both emails** in `n8ndatasciencecommunityevents@gmail.com`. | **VERIFIED (2026-12-29)** | For public launch later, switch `EMAIL_FROM` from `@gmail.com` to a custom domain with SPF/DKIM verified in Brevo for reliable deliverability. Note: key expires after 90 days of inactivity or Dec 29, 2027. |
| G0-T3 | **Private key existence & offline backup** | Key exists outside repo (`<LOCAL_SECRETS_DIR>/unbound-app.pem`). Both `unbound-app.pem.enc` (`1,727` B) and pilot DB snapshot `unbound-2026-12-29T13-03-35-148Z.db.enc` (`577,588` B) were encrypted with `scripts/encrypt-backup.js` (`AES-256-GCM`), verified by full decrypt + SHA-256 + `PRAGMA integrity_check` (`17` projects), passphrase saved separately outside repo (`<LOCAL_SECRETS_DIR>/backup-passphrase.txt`), and **user confirmed off-host copy**. | **VERIFIED (2026-12-29)** | Move passphrase out of local `.txt` into password manager/offline note if not already done; delete local plaintext snapshot after rotation. |
| G0-T4 | **Test suite re-run on exact pilot commit** | **27/27 PASS** executed on `2026-12-29` against local working tree (on top of `b99f778`, including Brevo mocked adapter). Must be re-run after committing and after final pilot config changes. | **PASS (working tree); RE-RUN ON TAGGED PILOT COMMIT** | Attach fresh `node --test` output for the exact tagged pilot commit. |

### B. Security, Governance & Legal Sign-Offs (Human Decisions Required)

| ID | Requirement | Current State | Status | Decision / Action |
|---|---|---|---|---|
| G0-H1 | **2FA & offline recovery codes** on `n8n-dsc-admin` | Live `2026-12-30`: `members?filter=2fa_disabled` = `[]`, `two_factor_requirement_enabled: true`, `members_can_change_repo_visibility: false`, offline `.pem` custody attested `Yes` — **`members_can_create_repositories` is still `true`!** | **PARTIAL — 1 TOGGLE LEFT** | Disable `members_can_create_repositories` in GitHub org Settings. |
| G0-H2 | **Named accountable roles (`GAP-004`)** | Platform + Community: Mrityunjai Sachan (`@Mrityunjai-hue`, `CONFIRMED`); Security: Devesh Kumar (`@iamdeveshk`); Governance: Prakhar Mishra (handle pending); Privacy: Shrey Nigam (handle pending) | **PARTIAL** | Provide GitHub handles for Prakhar Mishra & Shrey Nigam + confirm individual acceptances. |
| G0-H3 | **Privacy approval (`GAP-005`)** | Internal approval recorded by `@Mrityunjai-hue` (`2026-12-30`, scope comment saved verbatim) — **NOT external legal counsel** | **INTERNAL APPROVAL RECORDED** | Qualified DPDP legal review recommended before collecting public PII at scale. |
| G0-H4 | **Repository licence & DCO (`GAP-006`)** | `MIT` + `DCO v1.1` + contributor copyright (`LICENSE`); `@Mrityunjai-hue` confirmed all 30 commits (`IP-2`) & AI-generated free status for 6 WebP images (`IP-3`) on `2026-12-30` | **PASS (ATTESTED)** | Archive AI image tool name/terms if desired prior to public release. |
| G0-H5 | **Upload security / AV policy (`GAP-009`)** | Admin asked to turn uploads ON (`2026-12-30`), **blocked technically:** Workers has no cloud object storage (`501 UPLOADS_NOT_IMPLEMENTED`, R2 needs a card, no AV scanner). `UPLOADS_ENABLED=false` stays enforced. | **STAYS OFF (BLOCKED TECHNICALLY)** | Confirm keeping disabled until card-free storage + malware scanning is designed. |

### C. Verified Independent Org Cloud Stack & Remaining Caveats
- **Independent Org Cloud (ADR-0002, zero personal-PC dependency):** **`https://project-unbound.project-unbound.workers.dev`** under `n8ndatasciencecommunityevents@gmail.com` (`e2a90f88cf30d17ad90bc964791f9f3d`) + D1 `project-unbound-db` (`570573b0-4a2e-445e-9e9d-55a8f856bf80`, `APAC/SIN`, `47` tables, `17` projects, `88` modules). Tailscale Funnel (`mj.tail6ae32a.ts.net`) is **OFF** and local PC daemon is stopped.
- **Live GitHub App webhooks:** pointed to `https://project-unbound.project-unbound.workers.dev/api/webhooks/github` (`PATCH 200`, `secretSet: true`, forged probe `401`, redelivered signed `ping` **`202 OK`**).
- **GitHub OAuth (dedicated org OAuth App):** configured (`configured: true`); user updated Homepage & Callback URL to `workers.dev`.
- **Automated Cloud Backups & Health Checks:** `.github/workflows/d1-backup-and-health.yml` live on `main` (`831ad39`) with all 4 secrets set; **user confirmed both `health-check` and `encrypted-d1-backup` passed green** in GitHub Actions (runs every 6h / daily with zero PC dependency).
- **Uploads disabled:** `UPLOADS_ENABLED=false` enforced (`401` unauth / `503 UPLOADS_DISABLED` authed).
- **Optional AI adapters (`GAP-011`):** `AI_ENABLED=false` (adapters complete & mock-tested; core platform requires zero AI).
- **Screen-reader pass** (NVDA/VoiceOver) not yet performed manually.
- **Stale doc note:** resolved — `ARCHITECTURE_GAP_ANALYSIS.md` aligned; see `ADR-0002_CLOUDFLARE_MIGRATION_DESIGN.md` for live org cloud architecture.

---

## 3. Preserved Principle: Academic-Batch Continuity Pathway

UNBOUND projects must outlive any single hackathon or graduating batch. Before and during the pilot, preserve these continuity rules (already defined in [PHASE11_CONTROLLED_INTERNAL_PILOT.md](PHASE11_CONTROLLED_INTERNAL_PILOT.md)):

1. **Bring & Showcase** — students submit past hackathon/semester builds (`project_showcase`) with public repo URLs and safety notes so work isn't lost in chat history.
2. **Feature Across Batches** — reviewed entries appear via `/api/public/showcase.json`.
3. **Propose Next Evolution** — next-batch students pitch `IMPROVEMENT` or `NEW_PROJECT` proposals with written rationale (votes remain non-binding feedback signals).
4. **Adopt With Continuity** — only promote to an active repo with an approved spec, **both** a primary Project Lead and a **Backup Maintainer**, and protected `main`.
5. **Handover & Preservation** — graduating maintainers hand off via documented runbooks, stale-claim sweeps preserve work, and leaving members **never** lose contribution history (`MERGED`, `SUPERSEDED`, reviews, docs, testing, mentoring).

---

## 4. Gate 0 Sign-Off Table (To Be Completed by N8N-DSC)

| Role | Name / Handle | Confirmed Scope | Signature / Date |
|---|---|---|---|
| Organisation Owner (`n8n-dsc-admin`) | `________________` | 2FA + recovery codes + offline `.pem` backup | `________________` |
| Pilot Project Lead (`fine-print-assassin`) | `________________` | Backlog, reviews, 14-day pilot facilitation | `________________` |
| Backup Maintainer (batch continuity) | `________________` | Succession, handover drill, stale-claim review | `________________` |
| Security Maintainer | `________________` | `NODE_ENV=production`, `GAP-009` upload policy, stop-pilot authority | `________________` |
| Privacy / Grievance Owner | `________________` | `GAP-005` DPDP review, takedown/deletion requests | `________________` |
| Incident Commander | `________________` | Escalation via `n8ndatasciencecommunityevents@gmail.com` | `________________` |
| Licence / IP Approver | `________________` | `GAP-006` licence (`MIT` / `Apache-2.0`) + DCO/CLA | `________________` |

---

## 5. Exact Sequence After This Report Is Signed

1. ~~Configure Brevo credentials + verified sending domain for `.env.pilot` and complete the live verification + password-reset test (`G0-T2`).~~ **DONE (2026-12-29).**
2. ~~Create private `.env.pilot` (outside Git), run `node scripts/pilot-preflight.js .env.pilot`, and verify no `devToken` under `NODE_ENV=production` (`G0-T1`).~~ **DONE (2026-12-29).**
3. ~~Confirm encrypted offline backup of `unbound-app.pem` (`G0-T3`) — helper available at `scripts/encrypt-backup.js` (`AES-256-GCM`).~~ **DONE (2026-12-29).**
4. Obtain genuine human sign-offs for `G0-H1`–`G0-H5` in §4 (never invent names or mark complete without confirmation).
5. Re-run `npm run quality` and `node --test tests/*.test.js` on the exact tagged pilot commit (`G0-T4`).
6. Change Gate 0 Status above from `OPEN` to **`SIGNED_CLOSED`** with commit SHA.
7. Run the **14-day controlled pilot** with **3–5 trusted N8N-DSC members** per [PHASE11_CONTROLLED_INTERNAL_PILOT.md](PHASE11_CONTROLLED_INTERNAL_PILOT.md) — **no Phase 12 features**, no `fine-print-assassin` activation, and no project repo creation until approved.

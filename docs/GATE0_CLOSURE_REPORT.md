# GATE 0 CLOSURE REPORT — PROJECT: UNBOUND

**Organisation:** N8N-DSC (`n8ndatasciencecommunityevents@gmail.com`)
**Gate 0 Status:** **`OPEN — technically progressing, governance sign-off pending`**
**Baseline Commit Tested:** `b99f778` + Brevo mocked adapter & pilot env template (pending commit)
**Date:** 2026-12-29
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
| G0-T1 | **`NODE_ENV=production`** set & verified | Local `.env` remains dev (unset). Separate production-equivalent template created at [`.env.pilot.example`](../.env.pilot.example) with `NODE_ENV=production` and `EMAIL_PROVIDER=brevo`. `package.json` `start` script now uses `--env-file-if-exists=.env` so `.env` is actually loaded on startup. | **OPEN (template ready)** | Copy `.env.pilot.example` to private `.env.pilot`, set unique `SESSION_SECRET`, run `node scripts/pilot-preflight.js .env.pilot`, and probe `/api/auth/request-password-reset` to verify no `devToken` field is returned. |
| G0-T2 | **Real transactional email provider (`GAP-010`) — Brevo** | **Provider approved: Brevo.** Zero-dependency HTTP v3 adapter implemented in `src/modules/email.js`, direct ephemeral auth-token delivery wired in `src/modules/phase9-ops.js` (`sendEmailVerification` / `sendPasswordReset` — raw tokens never persisted in DB or returned in prod API), and `createNotificationDeliveryFn` wired into `src/api/router.js`, `src/server.js`, and `scripts/run-maintenance.js`. Mocked tests pass (`tests/email-brevo.test.js`). **Live sending NOT yet tested** (waiting for Brevo API key & verified sending domain). | **IMPLEMENTED (mock-tested); LIVE TEST PENDING** | Configure `BREVO_API_KEY` and verified `EMAIL_FROM` domain in `.env.pilot`, then verify live receipt of 1 email verification + 1 password reset message. |
| G0-T3 | **Private key existence & offline backup** | Confirmed file exists on host outside repo (`C:\Users\Mrityunjai\.n8n-dsc-secrets\unbound-app.pem`); offline encrypted backup is **unconfirmed** and cannot be verified by script. | **OPEN** | Confirm key permissions (operator-only read) and encrypted offline backup in a second location. |
| G0-T4 | **Test suite re-run on exact pilot commit** | **27/27 PASS** executed on `2026-12-29` against local working tree (on top of `b99f778`, including Brevo mocked adapter). Must be re-run after committing and after final pilot config changes. | **PASS (working tree); RE-RUN ON TAGGED PILOT COMMIT** | Attach fresh `node --test` output for the exact tagged pilot commit. |

### B. Security, Governance & Legal Sign-Offs (Human Decisions Required)

| ID | Requirement | Current State | Status | Decision / Action |
|---|---|---|---|---|
| G0-H1 | **2FA & offline recovery codes** on `n8n-dsc-admin` | Unconfirmed by N8N-DSC owner | **OPEN** | Confirm authenticator/hardware 2FA enabled + recovery codes stored offline. |
| G0-H2 | **Named human owners (`GAP-004`)** | Unassigned | **OPEN** | Fill in §4 below: Pilot Lead, Backup Maintainer, Security Maintainer, Privacy/Grievance Owner, Incident Commander. |
| G0-H3 | **Indian DPDP Act review (`GAP-005`)** | Not reviewed | **OPEN** | Complete formal review for pilot participant emails/profiles/contributions (purpose, consent notice, retention, deletion/pseudonymisation, grievance contact, minors policy). |
| G0-H4 | **Repository licence & DCO/CLA (`GAP-006`)** | Unconfirmed | **OPEN** | Approve default licence (`MIT` or `Apache-2.0`) and contributor model (`DCO` vs. `CLA`). |
| G0-H5 | **Upload security / AV policy (`GAP-009`)** | No AV scanner on ₹0/month host; pure-Node JPEG/PNG metadata strip + full-buffer text scan exist | **OPEN** | Formally decide: disable/restrict real-world file uploads for the pilot (synthetic text-only fixtures only) **or** approve an isolated scanner before allowing uploads. |

### C. Known Non-Blocking Pilot Caveats (Documented Honestly)
- **GitHub OAuth** not configured (optional until a hosted callback URL exists); webhook delivery inactive until HTTPS host/tunnel exists.
- **Screen-reader pass** (NVDA/VoiceOver) not yet performed manually.
- **Stale doc note:** `docs/ARCHITECTURE_GAP_ANALYSIS.md` rows `GAP-003` and `GAP-012` still reference Cloudflare D1 as future production; authoritative decision remains **ADR-0001** (Node.js 24 + SQLite for this stage).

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

1. Configure Brevo credentials + verified sending domain for `.env.pilot` and complete the live verification + password-reset test (`G0-T2`).
2. Copy `.env.pilot.example` into private `.env.pilot` (outside Git), run `node scripts/pilot-preflight.js .env.pilot`, and probe `/api/auth/request-password-reset` under `NODE_ENV=production` (`G0-T1`).
3. Obtain genuine human sign-offs for `G0-H1`–`G0-H5` in §4 (never invent names or mark complete without confirmation).
4. Re-run `npm run quality` and `node --test tests/*.test.js` on the exact tagged pilot commit (`G0-T4`).
5. Change Gate 0 Status above from `OPEN` to **`SIGNED_CLOSED`** with commit SHA.
6. Run the **14-day controlled pilot** with **3–5 trusted N8N-DSC members** per [PHASE11_CONTROLLED_INTERNAL_PILOT.md](PHASE11_CONTROLLED_INTERNAL_PILOT.md) — **no Phase 12 features**, no `fine-print-assassin` activation, and no project repo creation until approved.

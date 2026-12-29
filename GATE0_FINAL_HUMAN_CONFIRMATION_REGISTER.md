# GATE 0 FINAL HUMAN CONFIRMATION REGISTER — PROJECT: UNBOUND

**Status:** **`INCOMPLETE — AWAITING GENUINE HUMAN RECORDS`**
**Rule:** Zero names, signatures, approvals, or DCO certifications are fabricated. Every blank cell below represents missing evidence that keeps Gate 0 **`OPEN`**.

> **Privacy note:** Store signed private identity records, emails, or off-repo agreements outside this public-ready tree if personal contact details should remain private; reference only non-sensitive confirmation IDs/dates here once verified.

---

## 1. Five Accountable Owners (`G0-H2`)

Leadership reports that five accountable owners have been selected. **No names, GitHub handles, or acceptance records exist in the repository yet.**

| # | Required Responsibility | Selected Name / Handle | Acceptance Recorded? | Acceptance Date | Evidence Ref | Status |
| ---: | --- | --- | --- | --- | --- | --- |
| 1 | **Platform and technical operations** | `UNRECORDED` | `NO` | `____-__-__` | `NONE` | **`BLOCKED`** |
| 2 | **Security and infrastructure** | `UNRECORDED` | `NO` | `____-__-__` | `NONE` | **`BLOCKED`** |
| 3 | **Governance and project stewardship** | `UNRECORDED` | `NO` | `____-__-__` | `NONE` | **`BLOCKED`** |
| 4 | **Contributor and community operations** | `UNRECORDED` | `NO` | `____-__-__` | `NONE` | **`BLOCKED`** |
| 5 | **Privacy and data protection** | `UNRECORDED` | `NO` | `____-__-__` | `NONE` | **`BLOCKED`** |

---

## 2. Privacy / DPDP Approval Record (`G0-H3`)

Leadership reports that privacy approval has been obtained. **No approval record was located in the repository.**

| Field | Recorded Value | Status |
| --- | --- | --- |
| Reviewer identity & authority | `UNRECORDED — evidence not located in repo` | **`BLOCKED`** |
| Approval date | `____-__-__` | **`BLOCKED`** |
| Reviewed document version(s) | `UNRECORDED` (current repo file: `docs/PRIVACY_AND_DPDP_REVIEW.md` marked `DRAFT`) | **`BLOCKED`** |
| Review scope | `UNRECORDED` (must specify auth, profiles, GitHub OAuth, Brevo, Cloudflare D1, backups, minors) | **`BLOCKED`** |
| Conditions / limitations | `UNRECORDED` | **`BLOCKED`** |
| DPDP considerations covered | `UNRECORDED` (consent notice, retention/deletion vs Git attribution, minors/parental consent, grievance contact) | **`BLOCKED`** |

---

## 3. Account Security & Uploads Restriction Confirmations (`G0-H1`, `G0-H5`)

| ID | Control | Automated / Live Evidence | Human Confirmation Needed | Status |
| --- | --- | --- | --- | --- |
| `G0-H1a` | Individual GitHub 2FA on current org members | `gh api "orgs/N8N-DSC/members?filter=2fa_disabled"` returned `[]` (2026-12-29) | Confirm hardware/app 2FA + offline recovery codes for both `Mrityunjai-hue` and `n8n-dsc-admin` | **`PARTIAL`** |
| `G0-H1b` | Org-wide GitHub security policies | Live API shows `two_factor_requirement_enabled: false`, `members_can_change_repo_visibility: true`, `members_can_create_repositories: true` | Enable org-wide 2FA requirement and restrict visibility/repo creation in GitHub org Settings | **`BLOCKED`** |
| `G0-H1c` | Offline encrypted backup of GitHub App `.pem` | Prior user note recorded in `docs/GATE0_CLOSURE_REPORT.md` (2026-12-29) | Security owner confirms current off-host custody + passphrase stored separately in password manager | **`PARTIAL`** |
| `G0-H5` | `UPLOADS_ENABLED=false` restriction | Live `/api/health` → `"uploadsEnabled":false`; local `src/api/router.js` fixed to fail closed | Security owner written acceptance of keeping uploads disabled until storage/AV approved | **`PENDING SIGN-OFF`** |

---

## 4. Visual Asset Provenance (`IP-3` — 6 `public/assets/*.webp` Files)

Detailed hashes and Git origin are in [`public/assets/PROVENANCE.md`](public/assets/PROVENANCE.md).

| File | Original Source / Tool | Creator | Licence / Redistribution Rights | Confirmed By / Date | Status |
| --- | --- | --- | --- | --- | --- |
| `auth-structure.webp` | `UNRECORDED` | `UNRECORDED` | `UNRECORDED` | `NONE` | **`BLOCKED`** |
| `hero-eclipse.webp` | `UNRECORDED` | `UNRECORDED` | `UNRECORDED` | `NONE` | **`BLOCKED`** |
| `proj-01.webp` | `UNRECORDED` | `UNRECORDED` | `UNRECORDED` | `NONE` | **`BLOCKED`** |
| `proj-07.webp` | `UNRECORDED` | `UNRECORDED` | `UNRECORDED` | `NONE` | **`BLOCKED`** |
| `proj-14.webp` | `UNRECORDED` | `UNRECORDED` | `UNRECORDED` | `NONE` | **`BLOCKED`** |
| `proj-analytics.webp` | `UNRECORDED` | `UNRECORDED` | `UNRECORDED` | `NONE` | **`BLOCKED`** |

---

## 5. Historical Commit Authorship Register (`IP-2` — All 30 Commits on `main`)

Every existing commit uses shared account `N8N-DSC <n8ndatasciencecommunityevents@gmail.com>` (29 commits) or `n8n-dsc-admin <375068685+n8n-dsc-admin@users.noreply.github.com>` (1 commit). **Git history is preserved untouched. Do NOT fabricate `Signed-off-by` lines.** Each actual human author must individually confirm authorship and rights to license their work under `MIT` (retaining their copyright).

| # | Commit SHA | Date (IST) | Recorded Git Account | Subject | Human Author | MIT Rights Confirmed? | Status |
| ---: | --- | --- | --- | --- | --- | --- | --- |
| 1 | `6639bf6` | 2026-12-29 14:41 | `N8N-DSC` | feat: PROJECT UNBOUND verified baseline (ADR-0001, PH-01–PH-07 remediated, SHA-pinned CI) | `UNCONFIRMED` | `NO` | `PENDING` |
| 2 | `e6d90aa` | 2026-12-29 14:49 | `N8N-DSC` | fix(validation): hide proposed ADRs on anon detail API, a11y polish, complete pilot template | `UNCONFIRMED` | `NO` | `PENDING` |
| 3 | `d1a370f` | 2026-12-29 14:57 | `N8N-DSC` | feat(ecosystem): open self-service onboarding, stale-claim sweep, dependencies, dashboards, SAVEPOINT nesting | `UNCONFIRMED` | `NO` | `PENDING` |
| 4 | `d6be2fe` | 2026-12-29 15:03 | `N8N-DSC` | feat(phase9): recoverable scheduler, auth tokens, retries, OAuth contract, showcase, proposals & governance voting | `UNCONFIRMED` | `NO` | `PENDING` |
| 5 | `3a9c4ec` | 2026-12-29 15:09 | `N8N-DSC` | fix(phase10): suppress devToken in prod, add OAuth CSRF state, non-binding quorum, public showcase feed | `UNCONFIRMED` | `NO` | `PENDING` |
| 6 | `b6aa73d` | 2026-12-29 15:29 | `N8N-DSC` | docs(phase11): add controlled internal pilot playbook and preflight check | `UNCONFIRMED` | `NO` | `PENDING` |
| 7 | `b99f778` | 2026-12-29 15:39 | `N8N-DSC` | docs(gate0): add Gate 0 closure report and honest preflight key check | `UNCONFIRMED` | `NO` | `PENDING` |
| 8 | `ae8a1e9` | 2026-12-29 18:07 | `N8N-DSC` | feat(email): add Brevo v3 adapter, direct auth-token delivery, and pilot env template | `UNCONFIRMED` | `NO` | `PENDING` |
| 9 | `035534c` | 2026-12-29 18:13 | `N8N-DSC` | feat(platform): complete AI/PR/upload/monitoring APIs, full UI controls, backup CLIs, and ADR-0001 docs | `UNCONFIRMED` | `NO` | `PENDING` |
| 10 | `d67a54b` | 2026-12-29 18:15 | `N8N-DSC` | chore(security): ignore .env.* and *.enc files; add zero-dep AES-256-GCM backup encryption helper | `UNCONFIRMED` | `NO` | `PENDING` |
| 11 | `528bba5` | 2026-12-29 18:30 | `N8N-DSC` | docs(gate0): mark G0-T1 and G0-T2 (Brevo live receipt) VERIFIED | `UNCONFIRMED` | `NO` | `PENDING` |
| 12 | `579e4e6` | 2026-12-29 18:37 | `N8N-DSC` | docs(gate0): mark G0-T3 encrypted offline backup VERIFIED | `UNCONFIRMED` | `NO` | `PENDING` |
| 13 | `61d1701` | 2026-12-29 19:01 | `N8N-DSC` | docs(gate0): record live Funnel HTTPS, signed webhook 202, and OAuth verification | `UNCONFIRMED` | `NO` | `PENDING` |
| 14 | `6100b36` | 2026-12-29 19:10 | `N8N-DSC` | feat(premigration): versioned password hashes, stale scheduler recovery, quota shedding, uploads gate, ADR-0002 | `UNCONFIRMED` | `NO` | `PENDING` |
| 15 | `3366d66` | 2026-12-29 19:23 | `N8N-DSC` | feat(cloudflare): deploy independent Workers + D1 stack and Cron sweeps | `UNCONFIRMED` | `NO` | `PENDING` |
| 16 | `a6cb78d` | 2026-12-29 19:35 | `N8N-DSC` | chore(cloudflare): cut over to N8N-DSC org account D1 and record live verification | `UNCONFIRMED` | `NO` | `PENDING` |
| 17 | `831ad39` | 2026-12-29 19:42 | `n8n-dsc-admin` | Create d1-backup-and-health.yml | `UNCONFIRMED` | `NO` | `PENDING` |
| 18 | `9fb553a` | 2026-12-29 19:56 | `N8N-DSC` | docs(gate0): record green cloud backup/health workflow and decommissioned PC staging | `UNCONFIRMED` | `NO` | `PENDING` |
| 19 | `8c8dde0` | 2026-12-29 19:58 | `N8N-DSC` | docs(gate0): add MIT LICENSE, DCO CONTRIBUTING.md, and DPDP review draft (G0-H1–H5 remain OPEN) | `UNCONFIRMED` | `NO` | `PENDING` |
| 20 | `517ac4b` | 2026-12-29 20:06 | `N8N-DSC` | feat(cloudflare): achieve full API parity and record Phase 10-12 automated checks | `UNCONFIRMED` | `NO` | `PENDING` |
| 21 | `c54a81a` | 2026-12-29 20:20 | `N8N-DSC` | feat(unbound): complete 17 v1.0.0 specs, catalogue, org standards, magic-link, merge-eligibility & final report | `UNCONFIRMED` | `NO` | `PENDING` |
| 22 | `fdce365` | 2026-12-29 20:50 | `N8N-DSC` | feat(ui): obsidian redesign matching reference layout, chord map, Kanban, heatmap profile & split-screen auth | `UNCONFIRMED` | `NO` | `PENDING` |
| 23 | `981aa90` | 2026-12-29 23:31 | `N8N-DSC` | feat(ui): animated hero FX, unified 17 cards, green/red statuses, separate workspace pages, live feeds & real Netlify URL | `UNCONFIRMED` | `NO` | `PENDING` |
| 24 | `3599032` | 2026-12-29 23:39 | `N8N-DSC` | perf(ui): pause canvas off-home, SWR cache, auto-zoom wireframe, GitHub-grade semantic colors, Contributions Studio & OAuth redirect fix | `UNCONFIRMED` | `NO` | `PENDING` |
| 25 | `c10ff93` | 2026-12-29 23:50 | `N8N-DSC` | perf(ui): WebP 18x asset cut, hero stacking/canvas fix, horizontal Ego-Focus wireframe, minimal auth & dashboard polish | `UNCONFIRMED` | `NO` | `PENDING` |
| 26 | `efebe43` | 2026-12-29 23:55 | `N8N-DSC` | fix(auth): keep GitHub OAuth linking in same tab so sessionStorage token survives callback | `UNCONFIRMED` | `NO` | `PENDING` |
| 27 | `340260b` | 2026-12-29 23:58 | `N8N-DSC` | feat(ui): add global obsidian site footer and Governance Policies, Terms & Legal section | `UNCONFIRMED` | `NO` | `PENDING` |
| 28 | `12ace7d` | 2026-12-29 23:59 | `N8N-DSC` | fix(auth): send redirect_uri, trimmed creds, User-Agent & error code on GitHub OAuth token exchange | `UNCONFIRMED` | `NO` | `PENDING` |
| 29 | `83d8965` | 2026-12-30 00:18 | `N8N-DSC` | feat(ui): add reusable 8-tab project detail workspace, catalogue filters & IA report | `UNCONFIRMED` | `NO` | `PENDING` |
| 30 | `7078ab8` | 2026-12-30 00:23 | `N8N-DSC` | docs(org-profile): redesign N8N-DSC GitHub org profile with monochrome SVGs & sync policy | `UNCONFIRMED` | `NO` | `PENDING` |

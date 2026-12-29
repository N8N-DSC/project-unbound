# GATE 0 FINAL HUMAN CONFIRMATION REGISTER — PROJECT: UNBOUND

**Status:** **`ALL EVIDENCE RECORDED EXCEPT FINAL G0-H5 UPLOAD-OFF CONFIRMATION`**
**Rule:** Zero names, handles, approvals, or DCO certifications are fabricated.

> **Privacy note:** Store signed private identity records, emails, or off-repo agreements outside this public-ready tree if personal contact details should remain private; reference only non-sensitive confirmation IDs/dates here once verified.

---

## 1. Five Accountable Responsibilities (`G0-H2`)

Updated 2026-12-30 per admin (`@Mrityunjai-hue`): Prakhar Mishra & Shrey Nigam replaced by **Devesh Kumar (`@iamdeveshk`)**. Admin confirmed all acceptances on `2026-12-30`.

| # | Required Responsibility | Assigned Name / Handle | Acceptance Recorded? | Acceptance Date | Status |
| ---: | --- | --- | --- | --- | --- |
| 1 | **Platform and technical operations** | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES` | `2026-12-30` | **`CONFIRMED`** |
| 2 | **Security and infrastructure** | Devesh Kumar (`@iamdeveshk`) | `YES` *(admin-attested)* | `2026-12-30` | **`CONFIRMED`** |
| 3 | **Governance and project stewardship** | Devesh Kumar (`@iamdeveshk`) | `YES` *(admin-attested)* | `2026-12-30` | **`CONFIRMED`** |
| 4 | **Contributor and community operations** | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES` | `2026-12-30` | **`CONFIRMED`** |
| 5 | **Privacy and data protection** | Devesh Kumar (`@iamdeveshk`) | `YES` *(admin-attested)* | `2026-12-30` | **`CONFIRMED`** |

> *Continuity note:* All 5 roles are currently concentrated across 2 people (`@Mrityunjai-hue`, `@iamdeveshk`); avoid self-review/self-adjudication by having the other owner review sensitive disputes/changes, and expand with backup maintainers during the pilot.

---

## 2. Privacy / DPDP Approval Record (`G0-H3`)

| Field | Recorded Value | Status |
| --- | --- | --- |
| Reviewer identity & authority | Mrityunjai Sachan (`@Mrityunjai-hue`, internal platform/community admin — **NOT external legal counsel**) | **`INTERNAL APPROVAL RECORDED`** |
| Approval date | `2026-12-30` | **`RECORDED`** |
| Reviewed document version(s) | Current repo `docs/PRIVACY_AND_DPDP_REVIEW.md` (`DRAFT`) | **`INTERNAL`** |
| Review scope / conditions (verbatim) | *"projects will be owned by students only the n8n-dsc will have only ownership of unbound and managing credits only"* | **`RECORDED`** |
| Independent DPDP legal review | Not yet conducted by qualified legal counsel (recommended before collecting real public PII at scale) | **`NOT LEGALLY VERIFIED`** |

---

## 3. Account Security & Uploads Restriction Confirmations (`G0-H1`, `G0-H5`)

| ID | Control | Automated / Live Evidence | Status |
| --- | --- | --- | --- |
| `G0-H1a` | Individual GitHub 2FA on current org members | `gh api "orgs/N8N-DSC/members?filter=2fa_disabled"` → **`[]` (`HTTP 200`)** | **`PASS`** |
| `G0-H1b` | Org-wide GitHub security policies (`2026-12-30` live API check) | `two_factor_requirement_enabled: true`, `members_can_change_repo_visibility: false`, `members_can_create_repositories: false` | **`PASS`** |
| `G0-H1c` | Offline encrypted backup of GitHub App `.pem` | Admin (`@Mrityunjai-hue`) confirmed **`Yes`** on `2026-12-30` (prior encryption verified `2026-12-29`) | **`ATTESTED`** |
| `G0-H5` | `UPLOADS_ENABLED=false` restriction | Admin asked to turn uploads ON (`2026-12-30`), **but live Workers runtime has NO cloud object storage bound** (`cloudflare/index.js:682` returns `501 UPLOADS_NOT_IMPLEMENTED`; R2 requires a payment card + no malware scanner under `GAP-009`). Uploads remain **`false`** safely. | **`BLOCKED TECHNICALLY — STAYS OFF`** |

---

## 4. Visual Asset Provenance (`IP-3` — 6 `public/assets/*.webp` Files)

Detailed hashes and Git origin are in [`public/assets/PROVENANCE.md`](public/assets/PROVENANCE.md).

| File | Original Source / Tool | Creator / Attestation | Licence / Redistribution Rights | Confirmed By / Date | Status |
| --- | --- | --- | --- | --- | --- |
| `auth-structure.webp` | AI-generated *(tool name not recorded)* | Attested by `@Mrityunjai-hue` | Freely usable per attestation (no third-party stock rights claimed) | `@Mrityunjai-hue` / `2026-12-30` | **`ATTESTED`** |
| `hero-eclipse.webp` | AI-generated *(tool name not recorded)* | Attested by `@Mrityunjai-hue` | Freely usable per attestation (no third-party stock rights claimed) | `@Mrityunjai-hue` / `2026-12-30` | **`ATTESTED`** |
| `proj-01.webp` | AI-generated *(tool name not recorded)* | Attested by `@Mrityunjai-hue` | Freely usable per attestation (no third-party stock rights claimed) | `@Mrityunjai-hue` / `2026-12-30` | **`ATTESTED`** |
| `proj-07.webp` | AI-generated *(tool name not recorded)* | Attested by `@Mrityunjai-hue` | Freely usable per attestation (no third-party stock rights claimed) | `@Mrityunjai-hue` / `2026-12-30` | **`ATTESTED`** |
| `proj-14.webp` | AI-generated *(tool name not recorded)* | Attested by `@Mrityunjai-hue` | Freely usable per attestation (no third-party stock rights claimed) | `@Mrityunjai-hue` / `2026-12-30` | **`ATTESTED`** |
| `proj-analytics.webp` | AI-generated *(tool name not recorded)* | Attested by `@Mrityunjai-hue` | Freely usable per attestation (no third-party stock rights claimed) | `@Mrityunjai-hue` / `2026-12-30` | **`ATTESTED`** |

---

## 5. Historical Commit Authorship Register (`IP-2` — All 30 Commits on `main`)

On **`2026-12-30`**, **`@Mrityunjai-hue` (Mrityunjai Sachan)** confirmed authorship of all 30 commits (`6639bf6`..`7078ab8`, committed via shared org accounts `N8N-DSC` and `n8n-dsc-admin`) and confirmed agreement to release them under the **`MIT` Licence** while retaining contributor copyright. **Git history is preserved untouched; zero retrospective `Signed-off-by` lines were fabricated.**

| # | Commit SHA | Date (IST) | Recorded Git Account | Subject | Human Author | MIT Rights Confirmed? | Status |
| ---: | --- | --- | --- | --- | --- | --- | --- |
| 1 | `6639bf6` | 2026-12-29 14:41 | `N8N-DSC` | feat: PROJECT UNBOUND verified baseline (ADR-0001, PH-01–PH-07 remediated, SHA-pinned CI) | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 2 | `e6d90aa` | 2026-12-29 14:49 | `N8N-DSC` | fix(validation): hide proposed ADRs on anon detail API, a11y polish, complete pilot template | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 3 | `d1a370f` | 2026-12-29 14:57 | `N8N-DSC` | feat(ecosystem): open self-service onboarding, stale-claim sweep, dependencies, dashboards, SAVEPOINT nesting | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 4 | `d6be2fe` | 2026-12-29 15:03 | `N8N-DSC` | feat(phase9): recoverable scheduler, auth tokens, retries, OAuth contract, showcase, proposals & governance voting | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 5 | `3a9c4ec` | 2026-12-29 15:09 | `N8N-DSC` | fix(phase10): suppress devToken in prod, add OAuth CSRF state, non-binding quorum, public showcase feed | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 6 | `b6aa73d` | 2026-12-29 15:29 | `N8N-DSC` | docs(phase11): add controlled internal pilot playbook and preflight check | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 7 | `b99f778` | 2026-12-29 15:39 | `N8N-DSC` | docs(gate0): add Gate 0 closure report and honest preflight key check | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 8 | `ae8a1e9` | 2026-12-29 18:07 | `N8N-DSC` | feat(email): add Brevo v3 adapter, direct auth-token delivery, and pilot env template | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 9 | `035534c` | 2026-12-29 18:13 | `N8N-DSC` | feat(platform): complete AI/PR/upload/monitoring APIs, full UI controls, backup CLIs, and ADR-0001 docs | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 10 | `d67a54b` | 2026-12-29 18:15 | `N8N-DSC` | chore(security): ignore .env.* and *.enc files; add zero-dep AES-256-GCM backup encryption helper | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 11 | `528bba5` | 2026-12-29 18:30 | `N8N-DSC` | docs(gate0): mark G0-T1 and G0-T2 (Brevo live receipt) VERIFIED | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 12 | `579e4e6` | 2026-12-29 18:37 | `N8N-DSC` | docs(gate0): mark G0-T3 encrypted offline backup VERIFIED | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 13 | `61d1701` | 2026-12-29 19:01 | `N8N-DSC` | docs(gate0): record live Funnel HTTPS, signed webhook 202, and OAuth verification | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 14 | `6100b36` | 2026-12-29 19:10 | `N8N-DSC` | feat(premigration): versioned password hashes, stale scheduler recovery, quota shedding, uploads gate, ADR-0002 | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 15 | `3366d66` | 2026-12-29 19:23 | `N8N-DSC` | feat(cloudflare): deploy independent Workers + D1 stack and Cron sweeps | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 16 | `a6cb78d` | 2026-12-29 19:35 | `N8N-DSC` | chore(cloudflare): cut over to N8N-DSC org account D1 and record live verification | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 17 | `831ad39` | 2026-12-29 19:42 | `n8n-dsc-admin` | Create d1-backup-and-health.yml | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 18 | `9fb553a` | 2026-12-29 19:56 | `N8N-DSC` | docs(gate0): record green cloud backup/health workflow and decommissioned PC staging | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 19 | `8c8dde0` | 2026-12-29 19:58 | `N8N-DSC` | docs(gate0): add MIT LICENSE, DCO CONTRIBUTING.md, and DPDP review draft (G0-H1–H5 remain OPEN) | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 20 | `517ac4b` | 2026-12-29 20:06 | `N8N-DSC` | feat(cloudflare): achieve full API parity and record Phase 10-12 automated checks | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 21 | `c54a81a` | 2026-12-29 20:20 | `N8N-DSC` | feat(unbound): complete 17 v1.0.0 specs, catalogue, org standards, magic-link, merge-eligibility & final report | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 22 | `fdce365` | 2026-12-29 20:50 | `N8N-DSC` | feat(ui): obsidian redesign matching reference layout, chord map, Kanban, heatmap profile & split-screen auth | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 23 | `981aa90` | 2026-12-29 23:31 | `N8N-DSC` | feat(ui): animated hero FX, unified 17 cards, green/red statuses, separate workspace pages, live feeds & real Netlify URL | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 24 | `3599032` | 2026-12-29 23:39 | `N8N-DSC` | perf(ui): pause canvas off-home, SWR cache, auto-zoom wireframe, GitHub-grade semantic colors, Contributions Studio & OAuth redirect fix | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 25 | `c10ff93` | 2026-12-29 23:50 | `N8N-DSC` | perf(ui): WebP 18x asset cut, hero stacking/canvas fix, horizontal Ego-Focus wireframe, minimal auth & dashboard polish | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 26 | `efebe43` | 2026-12-29 23:55 | `N8N-DSC` | fix(auth): keep GitHub OAuth linking in same tab so sessionStorage token survives callback | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 27 | `340260b` | 2026-12-29 23:58 | `N8N-DSC` | feat(ui): add global obsidian site footer and Governance Policies, Terms & Legal section | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 28 | `12ace7d` | 2026-12-29 23:59 | `N8N-DSC` | fix(auth): send redirect_uri, trimmed creds, User-Agent & error code on GitHub OAuth token exchange | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 29 | `83d8965` | 2026-12-30 00:18 | `N8N-DSC` | feat(ui): add reusable 8-tab project detail workspace, catalogue filters & IA report | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |
| 30 | `7078ab8` | 2026-12-30 00:23 | `N8N-DSC` | docs(org-profile): redesign N8N-DSC GitHub org profile with monochrome SVGs & sync policy | Mrityunjai Sachan (`@Mrityunjai-hue`) | `YES (2026-12-30)` | `CONFIRMED` |

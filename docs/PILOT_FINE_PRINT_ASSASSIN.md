# Pilot Preparation Dossier — Fine Print Assassin (`fine-print-assassin`)

**Status:** `PILOT_PREP` (DO NOT create GitHub repository until Gate 0 checklist below is signed off by N8N-DSC).
**Spec:** [specs/fine-print-assassin.md](../specs/fine-print-assassin.md) (`v1.0.0`)
**Risk Class:** `HIGH`

## 1. Security & Safety Boundaries
- Always label findings **`NEEDS_REVIEW`** — distinguish *detected anomalies* from *verified wrongdoing*. Never fabricate fraud allegations.
- **Synthetic test fixtures ONLY** in the Git repository — never commit real bank statements, invoices, or insurance PDFs.
- Local/private processing by default; redact account numbers before any optional AI call.
- Zero paid API fallback; core parser and anomaly rules must run offline.
- Protected `main` branch ruleset enabled (**free on public repos** under GitHub Free plan) + SHA-pinned `ci.yml` (`actions/checkout@11d5960a326750d5838078e36cf38b85af677262`).

## 2. Initial Pilot Backlog (First 4 Tasks — Ready Upon Approval)
1. **`[ocr-pipeline]` Synthetic statement fixture suite:** CSV + text-PDF bank/subscription samples with known hidden fee & price-delta ground truth (no real PII).
2. **`[clause-parser]` Deterministic transaction & clause schema parser:** normalized JSON output carrying `source_page` + `raw_line` citations.
3. **`[anomaly-detector]` Recurring charge, duplicate & fee-delta detector:** emits `NEEDS_REVIEW` findings with citation + rule ID.
4. **`[evaluation]` Precision / Recall / FPR benchmark harness:** runs offline against synthetic fixtures and documents baseline thresholds.

## 3. Pilot Acceptance Criteria
- At least 2 real contributors register, join `fine-print-assassin`, claim distinct issues atomically, collaborate on 1 overlapping proposal, and submit PRs through `ci.yml`.
- 100% of detector findings carry verifiable `source_page` + `raw_line` citations and `NEEDS_REVIEW` label.
- Branch ruleset active on `N8N-DSC/fine-print-assassin` (public repo = ₹0/month).
- One backup/restore drill verified on the pilot database.
- Zero unresolved P0/P1 findings in the pilot retrospective.

## 4. Gate 0 Sign-Off Status (**`CLOSED` — 2026-12-30**)
- [x] Confirm 2FA + offline recovery codes + org hardening (`two_factor_requirement_enabled: true`, `members_can_change_repo_visibility: false`, `members_can_create_repositories: false`, offline `.pem` attested)
- [x] Assign all 5 accountable responsibilities (`Platform + Community`: Mrityunjai Sachan `@Mrityunjai-hue`; `Security + Governance + Privacy`: Devesh Kumar `@iamdeveshk` — all accepted `2026-12-30`)
- [x] Record internal privacy approval (`@Mrityunjai-hue`, `2026-12-30` — *note: external DPDP counsel review recommended before broad public launch*)
- [x] Approve repository licence (`MIT`), `DCO v1.1`, historical commit authorship (`IP-2`), and AI-generated image attestation (`IP-3`)
- [x] Confirm uploads stay disabled (`UPLOADS_ENABLED=false`, `2026-12-30`)
- [ ] **Pilot activation step (pending explicit admin go-ahead):** set `project_spec_versions.status = 'APPROVED'` & `governance_status = 'APPROVED'`, and provision **only** `N8N-DSC/fine-print-assassin` (do NOT create the other 16 repos).

## 5. Gate F — 14-Day Pilot Execution Plan (Ready to Launch)
1. **Days 1–2 (Onboarding):** Invite 3–5 trusted N8N-DSC students to `https://project-unbound.project-unbound.workers.dev` (zero coaching; log friction). Share Google Drive/GitHub links instead of website uploads (`UPLOADS_ENABLED=false`).
2. **Days 3–7 (Build + DCO PR Drill):** Contributors claim the 4 starter tasks above, add synthetic-only CSV/PDF fixtures, submit at least 2 PRs signed off with `git commit -s` (verifying `.github/workflows/dco.yml` live for the first time), and test 1 overlapping file PR review.
3. **Days 8–11 (Continuity & Governance):** Each student submits 1 showcase item, 1 improvement proposal with written rationale, and 1 non-code contribution (`DOCUMENTATION`/`TESTING`/`RESEARCH`/`DESIGN`). Run 1 stale-claim / backup-restore drill.
4. **Days 12–14 (Retrospective):** Collect friction log, confirm ≥ 2 backup maintainers identified, verify 0 P0/P1 issues, and record Gate F result in [`LAUNCH_GATE_STATUS.md`](LAUNCH_GATE_STATUS.md).

### Ready-to-Send Pilot Invite Message
> Welcome to the **PROJECT: UNBOUND** 14-day internal pilot (`Fine Print Assassin`, synthetic data only — never upload real bank statements or IDs).
> - Portal: `https://project-unbound.project-unbound.workers.dev`
> - Register, join **Fine Print Assassin**, read its safety notice, claim a task, and share files via GitHub/Google Drive links (website uploads are intentionally off).
> - Sign off Git commits with `git commit -s` (DCO v1.1). Report bugs or security concerns privately to `n8ndatasciencecommunityevents@gmail.com`.

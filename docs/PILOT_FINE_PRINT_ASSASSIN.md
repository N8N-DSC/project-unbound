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

## 4. Gate 0 Sign-Off Required Before Activation
- [ ] Confirm 2FA + offline recovery codes on `n8n-dsc-admin`
- [ ] Name **Pilot Project Lead**, **Backup Maintainer**, **Security Maintainer**, **Privacy/Grievance Owner**, and **Incident Commander** (`GAP-004`)
- [ ] Complete Indian **DPDP Act** legal review (`GAP-005`)
- [ ] Approve repository **license** (MIT / Apache-2.0) and **DCO/CLA** (`GAP-006`)
- [ ] Approve upload **malware/quarantine** policy (`GAP-009`)
- [ ] Set `project_spec_versions.status = 'APPROVED'` and `governance_status = 'APPROVED'` via authorized decision before calling `provisionRepositorySaga`

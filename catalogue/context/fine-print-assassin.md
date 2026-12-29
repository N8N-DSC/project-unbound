---
project_id: fine-print-assassin
spec_version: 1.0.0
registry_hash: 73fe70fadd95ee692e07485f1d310326f1c6d5e6b34cf1f021a631580ec5ee85
spec_sha256: f39d556b5f5a3414f80e13c5fbf40779b123e5f9958abba3f6b8d20b7e5cca86
governance_status: UNDER_REVIEW
warnings: 2
---

## Starter Prompt (Coding Agent Context)

```text
You are working on PROJECT: UNBOUND (Fine Print Assassin, id=fine-print-assassin, v1.0.0).
Problem: Consumers routinely miss hidden fees, silent subscription renewals, and buried adverse clauses inside lengthy financial statements and invoices.
Risk class: HIGH. Safety mandate: Distinguish detected anomalies from verified wrongdoing. Never fabricate financial allegations.
Modules: ocr-pipeline, clause-parser, anomaly-detector, api, dashboard, evaluation, documentation.
Never fabricate metrics or bypass human review gates.
```

## Warnings
- governance_status is UNDER_REVIEW (not yet APPROVED).
- Repository not yet provisioned (0/17 repos created).

---

# Specification: Fine Print Assassin (`fine-print-assassin`)

**Version:** `1.0.0` | **Status:** Draft Pilot Candidate (`UNDER_REVIEW`) | **Risk Class:** `HIGH`
**Safety Mandate:** Always distinguish *detected anomalies* from *verified wrongdoing*. Never fabricate financial allegations or accuse an issuer of fraud automatically.

## 1. Identity
- Project ID: `fine-print-assassin` (Registry #1)
- Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem & Vision
Consumers miss hidden fees, recurring auto-renewals, and price-jump clauses buried inside bank statements, invoices, insurance notes, and subscription PDFs. Vision: an open, local-first/zero-cost tool that extracts structured charges and clauses with exact page/line evidence so humans can inspect anomalies rapidly.

## 3. Target Users & Journeys
- Students, households, and consumer-rights volunteers auditing personal monthly statements or vendor invoices.
- Journey: upload/select statement → validate file type & size → parse line items & recurring cadence → flag unexplained deltas/clauses with page citations → human review & export summary.

## 4. Functional & Non-Functional Requirements
- **FR1:** Parse CSV statements and text/OCR PDF invoices into normalized transactions (`date`, `merchant`, `amount`, `currency`, `source_page`, `raw_line`).
- **FR2:** Detect recurring charges, duplicate billings, unexpected price increases, and fee-like keywords using deterministic rules first (AI strictly optional).
- **FR3:** Attach exact source snippet + page/line citation to every finding.
- **FR4:** Label every finding `NEEDS_REVIEW` (never `FRAUD` or `ILLEGAL`).
- **NFR1:** Privacy-by-default — process locally or in isolated private storage; never expose uploaded financial documents publicly.
- **NFR2:** Zero paid API fallback; core parser + anomaly detector run offline.

## 5. Scope & Non-Scope
- **In scope:** Synthetic/user-owned CSV & PDF parsing, recurring detection, fee/price-delta flags, evidence citations.
- **Out of scope:** Automated legal filings, bank-account credential scraping, credit-score adjudication, fraud accusations.

## 6. Architecture & Modules
- `ocr-pipeline` (text extraction + OCR fallback adapter)
- `clause-parser` (regex/schema clause & line-item extraction)
- `anomaly-detector` (deterministic recurring/duplicate/delta rules)
- `api` (upload guard + job runner)
- `dashboard` (monochrome review UI with evidence drawer)
- `evaluation` (precision/recall/FPR benchmark harness on synthetic fixtures)
- `documentation` (user guide, safety notice, dataset card)

## 7. Security, Privacy & Datasets
- Test fixtures MUST be synthetic — never commit real bank statements.
- Enforce file size limits, MIME/magic-byte check, private storage, explicit deletion.
- Redact account numbers before any optional AI explanation request.

## 8. Evaluation Metrics & Acceptance Criteria
- Field extraction accuracy, anomaly Precision, Recall, False-Positive Rate on documented synthetic benchmark.
- 100% of flagged findings include a verifiable `source_page` + `raw_line` citation and `NEEDS_REVIEW` label.

## 9. MVP & Milestones
- **M1:** Synthetic CSV/PDF fixtures + deterministic schema parser + unit tests.
- **M2:** Recurring charge & price-delta detector + evaluation baseline.
- **M3:** Monochrome review UI + allowlisted summary export + pilot review.

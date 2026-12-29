---
project_id: reverse-insurance
spec_version: 1.0.0
registry_hash: 73fe70fadd95ee692e07485f1d310326f1c6d5e6b34cf1f021a631580ec5ee85
spec_sha256: 6577a6c80cb97c5b7dbdfed63b6aa7937a91a57bf77cf086d4f1b4a97542623c
governance_status: PROPOSED
warnings: 2
---

## Starter Prompt (Coding Agent Context)

```text
You are working on PROJECT: UNBOUND (Reverse Insurance, id=reverse-insurance, v1.0.0).
Problem: Policyholders discover exclusions, sub-limits, and missing claim documents only after a claim is rejected.
Risk class: HIGH. Safety mandate: Evidence-backed explanations only. No claim approval guarantees or unsupported legal interpretations.
Modules: policy-parser, exclusion-graph, claim-checklist, citation-ui, evaluation.
Never fabricate metrics or bypass human review gates.
```

## Warnings
- governance_status is PROPOSED (not yet APPROVED).
- Repository not yet provisioned (0/17 repos created).

---

# Specification: Reverse Insurance (`reverse-insurance`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `HIGH`
**Safety Mandate:** Evidence-backed explanations only. No claim approval guarantees, legal advice, or unsupported interpretations.

## 1. Identity
- Project ID: `reverse-insurance` (Registry #11) | Category: Document & Consumer Intelligence | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Policyholders routinely discover exclusions, waiting periods, co-pays, sub-limits, and missing claim documents only *after* a claim is delayed or rejected because policy wordings are long, cross-referenced, and hard to interpret.

## 3. Target Users & Use Cases
- Health, motor, travel, and home insurance policyholders, student consumer advocates, and family caretakers.
- Use cases: upload/parse policy schedule & wording → extract coverage/exclusions/deductibles/waiting periods → link every claim to exact page/clause span → generate claim-document readiness checklist.

## 4. Functional & Non-Functional Requirements
- **FR1:** Parse PDF/OCR policy schedules, wordings, endorsements, and add-on riders while preserving page, section, and clause identifiers.
- **FR2:** Build a structured exclusion & coverage graph connecting benefits, sub-limits, deductibles, co-payments, waiting periods, and conditional exclusions.
- **FR3:** Generate claim-scenario document checklists explicitly linked to source clauses.
- **FR4:** Refuse to emit any explanation without an exact verbatim quote/citation; show *"Not stated in provided document"* when evidence is absent.
- **NFR1:** Policy documents are sensitive personal/financial records — local-first or private-by-default processing with zero implicit external sharing.
- **NFR2:** Deterministic clause indexing works without mandatory AI; optional LLM summaries must pass citation-span verification.

## 5. Proposed Architecture & Modules
`policy-parser` → `exclusion-graph` → `claim-checklist` → `citation-ui` → `evaluation`

## 6. Data Requirements & Governance
- Use synthetic or publicly published IRDAI/insurer specimen policy wordings with stripped personal data for tests and benchmarks.
- Never commit real policyholder names, policy numbers, medical records, or claim letters.

## 7. Technology Stack
Python, PDF text/OCR extractor, structured JSON graph schema, citation-first monochrome web UI.

## 8. AI/ML & Evaluation Metrics
- Metrics: `Clause extraction Precision/Recall`, `Citation faithfulness` (verifiable verbatim span rate), abstention accuracy on missing clauses.

## 9. Security & Privacy
- Strict PDF parser isolation, file-size and page-count caps, zero logging of raw policy text, encrypted-at-rest local storage option, mandatory disclaimer banner.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `notebooks/`, `configs/`, `docs/`, `scripts/`, `data/` (public/synthetic specimen PDFs only).

## 11. Development Roadmap & Milestones
- **M1:** Clause-preserving PDF parser + synthetic specimen policy schema.
- **M2:** Coverage/exclusion/deductible graph extractor + abstention guards.
- **M3:** Claim-document checklist + verbatim-citation verification UI.

## 12. Testing Requirements
Parser unit tests for nested tables/footnotes, citation faithfulness checks (0 hallucinated clause IDs), missing-clause abstention tests, privacy/no-PII log tests.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, legal-disclaimer review, synthetic corpus readiness, and Gate 0 closure.

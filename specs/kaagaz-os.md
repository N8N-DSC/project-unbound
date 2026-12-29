# Specification: KAAGAZ OS (`kaagaz-os`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `HIGH`
**Safety Mandate:** Human review required on all mismatch flags. Never perform silent identity merging, store unencrypted government IDs publicly, or trigger automatic rejection.

## 1. Identity
- Project ID: `kaagaz-os` (Registry #13) | Category: Civic & Document Intelligence | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Indian citizens juggle heterogeneous documents (marksheets, income/caste/domicile certificates, ID cards, affidavits) where subtle transliteration, date-format, or layout discrepancies silently cause institutional rejections.

## 3. Target Users & Use Cases
- Students, applicants, citizen-helpdesk volunteers, and downstream integration with `Bureaucracy Autopilot`.
- Use cases: OCR + layout analysis of user-supplied documents → build structured evidence graph → detect cross-document field mismatches (name spelling, DOB, validity dates) → produce readiness checklist with source bounding boxes.

## 4. Functional & Non-Functional Requirements
- **FR1:** Perform layout-aware OCR separating headers, key-value fields, tables, seals, and signatures with bounding-box provenance.
- **FR2:** Model requirements and extracted fields as an explicit **evidence graph** linking every requirement to supporting document fields and confidence scores.
- **FR3:** Detect cross-document mismatches (transliteration variants, `DD/MM/YYYY` vs `MM/DD/YYYY`, expired certificates, missing attestations) and flag them for *human review* — never silently auto-correcting or merging identities.
- **FR4:** Maintain clean separation from `Bureaucracy Autopilot`: `KAAGAZ OS` is the reusable document-parsing, layout, and evidence-graph layer; `Bureaucracy Autopilot` handles application workflows, forms, and deadlines.
- **NFR1:** Privacy-by-default & local-first option — never upload Indian identity documents to third-party APIs implicitly.
- **NFR2:** Support English + Devanagari/Indic script benchmarks transparently.

## 5. Proposed Architecture & Modules
`layout-analyzer` → `ocr-engine` → `evidence-graph` → `mismatch-detector` → `readiness-ui`

## 6. Data Requirements & Governance
- **Zero real Aadhaar/PAN/passport/marksheet uploads in Git or test suites.** Use synthetic generated Indian-style document fixtures with clearly watermarked fake numbers.
- Document data-minimisation and deletion workflows aligned with India's DPDP Act review.

## 7. Technology Stack
Python, open-source OCR & layout ML, JSON/Graph evidence schema, monochrome bounding-box review UI.

## 8. AI/ML & Evaluation Metrics
- Metrics: `OCR CER`, `Layout mAP`, `Cross-doc mismatch F1`, false-merge rate (target: 0 silent merges), per-script error breakdown.

## 9. Security & Privacy
- Strict redaction helpers (mask ID numbers in logs/exports), isolated PDF/image parsing, explicit retention & immediate deletion option, no third-party telemetry.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `notebooks/`, `configs/`, `docs/`, `scripts/`, `data/` (watermarked synthetic fixtures only).

## 11. Development Roadmap & Milestones
- **M1:** Synthetic Indian document generator + evidence-graph JSON schema.
- **M2:** Layout-aware OCR pipeline + date/name mismatch detector (human-in-the-loop).
- **M3:** Document readiness UI + bounding-box provenance view + benchmark card.

## 12. Testing Requirements
Unit tests for date ambiguity & transliteration edge cases, zero-silent-merge tests, synthetic OCR CER benchmarks, log-redaction checks.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, DPDP/identity-document privacy review, and Gate 0 closure.

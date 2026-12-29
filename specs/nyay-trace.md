# Specification: NYAY TRACE (`nyay-trace`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `CRITICAL`
**Safety Mandate:** Strictly informational with exact, verifiable source citations. Never claim to provide or replace qualified legal advice, predict court outcomes, or fabricate citations.

## 1. Identity
- Project ID: `nyay-trace` (Registry #16) | Category: Legal & Document Intelligence | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Litigants, legal-aid volunteers, and researchers face sprawling PDF bundles of court orders, filings, annexures, and statutory citations where missed dates or unverified references cause severe procedural harm.

## 3. Target Users & Use Cases
- Legal-aid clinics, law students, academic researchers, and self-represented citizens organising their own records.
- Use cases: parse order/case PDFs → construct chronological event timeline → surface explicit procedural dates/deadlines for human verification → organise evidence annexures → retrieve public judgments with exact verifiable citations.

## 4. Functional & Non-Functional Requirements
- **FR1:** Parse court orders, pleadings, and annexures while preserving page, paragraph, court, case number, and order-date metadata.
- **FR2:** Build chronological case timelines linking each event to the exact source page/excerpt.
- **FR3:** Extract explicit filing/hearing/compliance dates with **mandatory human-verification flag** — never compute statutory limitation periods automatically without authoritative rule review.
- **FR4:** Retrieve judgments and statutes with strict citation verification: reject/flag any citation not resolvable to the indexed source corpus (zero hallucinated citations).
- **FR5:** Display persistent disclaimer: *"Informational record-organisation tool only — not legal advice."*
- **NFR1:** Strict confidential case-file isolation; zero implicit transmission to external AI APIs.

## 5. Proposed Architecture & Modules
`order-parser` → `timeline-builder` → `deadline-engine` → `evidence-vault` → `citation-search`

## 6. Data Requirements & Governance
- Use strictly public, open-access court judgments/statutes (with documented court source attribution) and synthetic mock case bundles for tests.
- Prohibit committing confidential client filings or sealed/sensitive personal records (e.g., family, minor, or victim identities).

## 7. Technology Stack
Python, PDF/OCR pipeline, SQLite FTS5 / retrieval index, strict citation verifier, monochrome timeline UI.

## 8. AI/ML & Evaluation Metrics
- Metrics: `Recall@K`, `MRR`, `Deadline extraction accuracy`, `Citation verification rate` (target: 100% resolvable citations; unverified references suppressed or flagged).

## 9. Security & Privacy
- Private-by-default encrypted vault option, strict access isolation between cases, zero external logging of legal text, PDF parser sandboxing, immutable provenance hashes for ingested orders.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `notebooks/`, `configs/`, `docs/`, `scripts/`, `data/` (public/synthetic mock case bundles only).

## 11. Development Roadmap & Milestones
- **M1:** Synthetic case-bundle corpus + provenance-preserving order parser.
- **M2:** Chronological timeline builder + human-verified deadline extractor.
- **M3:** Citation-verified retrieval engine + evidence vault UI + critical-risk evaluation card.

## 12. Testing Requirements
Unit tests for order-date extraction & timezone/calendar correctness, adversarial fabricated-citation rejection tests (0 fake citations allowed), cross-case access-isolation tests, `Recall@K`/`MRR` benchmarks.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, **mandatory legal/CRITICAL-risk review**, zero-hallucination citation gate verification, and Gate 0 closure.

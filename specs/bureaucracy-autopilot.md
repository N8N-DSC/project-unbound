# Specification: Bureaucracy Autopilot (`bureaucracy-autopilot`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `HIGH`
**Safety Mandate:** Human-reviewed submissions only. No claims of guaranteed official approval or automated government portal filing without user control.

## 1. Identity
- Project ID: `bureaucracy-autopilot` (Registry #3) | Category: Civic & Document Intelligence | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Students and citizens lose scholarships, admissions, and certificates due to dense multi-page eligibility notices, subtle document format/name mismatches, and missed deadlines.

## 3. Target Users & Use Cases
- Students applying for scholarships/admissions and citizens compiling Indian government/institutional forms.
- Use cases: parse official notice PDF → extract eligibility & document checklist → check user-provided metadata for mismatches → track verified deadline reminders.

## 4. Functional & Non-Functional Requirements
- **FR1:** Extract structured requirements (`eligibility`, `required_docs`, `format_limits`, `deadline_utc`, `official_source_url`) from official notices.
- **FR2:** Generate interactive readiness checklists distinguishing mandatory vs. optional documents.
- **FR3:** Detect deterministic mismatches (date-of-birth, spelling variants, expired certificates, file-size/DPI limits).
- **FR4:** Require explicit source citation and freshness date on every extracted rule (forms change frequently).
- **NFR1:** Local-first handling for identity documents; never upload Aadhaar/PAN/certificates to unapproved third-party APIs.
- **NFR2:** Zero paid API requirement for deterministic rules and checklist engine.

## 5. Proposed Architecture & Modules
`requirement-extractor` → `checklist-engine` → `mismatch-checker` → `deadline-tracker` → `documentation`

## 6. Data Requirements & Governance
- Store only public official notice PDFs/URLs with retrieval timestamps.
- Test fixtures MUST be synthetic — never commit real ID cards, marksheets, or income certificates.

## 7. Technology Stack
Python, JSON Schemas, OCR adapter, monochrome web checklist UI, SQLite/D1 for non-PII rule metadata.

## 8. AI/ML & Evaluation Metrics
- Metrics: `Field accuracy`, `Mismatch recall`, `Checklist completeness`, stale-notice detection rate.
- Optional AI assists summarisation only; eligibility decisions remain deterministic and human-verified.

## 9. Security & Privacy
- Strict PII redaction before optional AI calls, UTC deadline normalization with explicit IST display, local-first storage.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `configs/`, `docs/`, `scripts/`, `data/` (synthetic fixtures only).

## 11. Development Roadmap & Milestones
- **M1:** JSON schema for Indian scholarship/admission notices + synthetic fixture pack.
- **M2:** Deterministic mismatch engine + checklist generator + deadline tracker.
- **M3:** Freshness warnings + source verification audit + evaluation baseline.

## 12. Testing Requirements
Unit tests for date/name mismatch rules, timezone/IST deadline boundary tests, schema contract validation, extraction accuracy benchmarks.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, DPDP PII-handling sign-off, and regular official-source freshness checks.

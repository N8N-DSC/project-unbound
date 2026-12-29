# Specification: RepairGPT (`repair-gpt`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `HIGH`
**Safety Mandate:** No fabricated prices or certainty from insufficient evidence. Always warn clearly on electrical, gas, refrigerant, battery, or structural hazards.

## 1. Identity
- Project ID: `repair-gpt` (Registry #7) | Category: Multimodal Diagnostics | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Consumers struggle to interpret technical repair quotations, distinguish plausible fault causes from guesswork, spot potentially unexplained line items, and decide whether repair makes economic sense over replacement.

## 3. Target Users & Use Cases
- Appliance, laptop, phone, and vehicle owners reviewing technician quotes or visible symptoms.
- Use cases: upload/paste quote + symptoms → extract itemized parts/labour → flag missing details/duplicates/unexplained fees → structured repair-vs-replace checklist with hazard warnings.

## 4. Functional & Non-Functional Requirements
- **FR1:** Parse repair quotations into structured line items (`part`, `labour`, `tax`, `warranty`, `notes`) with source citations.
- **FR2:** Rank plausible fault explanations with explicit uncertainty and *"questions to ask a qualified technician"*.
- **FR3:** Trigger mandatory hazard banners for mains electricity, lithium-ion swelling, gas/LPG, pressure vessels, brakes, or structural components.
- **FR4:** Repair-vs-replace calculator uses **user-supplied** or cited public prices — never fabricated market estimates.
- **NFR1:** Core quote parser & hazard classifier run deterministically without mandatory AI APIs.

## 5. Proposed Architecture & Modules
`quote-parser` → `symptom-engine` → `repair-vs-replace` → `safety-filter` → `ui`

## 6. Data Requirements & Governance
- Synthetic quotes and open repair manuals/fault taxonomies with clear attribution and licensing.

## 7. Technology Stack
Python, OCR adapter, deterministic hazard rule engine, optional multimodal AI adapter, monochrome web UI.

## 8. AI/ML & Evaluation Metrics
- Metrics: `Quote extraction accuracy`, `Fault ranking Recall@K`, `Hazard recall` (target 100% on test suite), `Uncertainty calibration`.

## 9. Security & Privacy
- Strip metadata from uploaded photos, mask personal phone/address from quotes before optional AI calls, hard block unsafe DIY instructions.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `configs/`, `docs/`, `scripts/`, `data/` (synthetic).

## 11. Development Roadmap & Milestones
- **M1:** Quote schema + hazard rule engine (safety-first gate) + synthetic quote pack.
- **M2:** Unexplained-charge & duplicate detector + repair-vs-replace calculator.
- **M3:** Evidence-linked review UI + optional multimodal diagnostic adapter.

## 12. Testing Requirements
100% pass rate on hazard-trigger regression set, fabricated-price guard tests, quote OCR accuracy benchmarks.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, and safety-filter verification sign-off.

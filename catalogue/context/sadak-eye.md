---
project_id: sadak-eye
spec_version: 1.0.0
registry_hash: 73fe70fadd95ee692e07485f1d310326f1c6d5e6b34cf1f021a631580ec5ee85
spec_sha256: cd7663eb79db33e589b55909b60cdef1975f7456f317bf747bfde11864b55d4b
governance_status: PROPOSED
warnings: 2
---

## Starter Prompt (Coding Agent Context)

```text
You are working on PROJECT: UNBOUND (SADAK EYE, id=sadak-eye, v1.0.0).
Problem: Even after road defects are reported, there is no longitudinal visual record proving whether deterioration worsened or repairs actually held up.
Risk class: HIGH. Safety mandate: Protect geolocation privacy. Kept strictly distinct from Silent Infrastructure Detector (event detection vs. temporal visual memory/repair verification).
Modules: geo-matcher, temporal-memory, change-detector, repair-verifier, evaluation.
Never fabricate metrics or bypass human review gates.
```

## Warnings
- governance_status is PROPOSED (not yet APPROVED).
- Repository not yet provisioned (0/17 repos created).

---

# Specification: SADAK EYE (`sadak-eye`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `HIGH`
**Safety Mandate:** Protect geolocation privacy. Kept strictly distinct from `Silent Infrastructure Detector` (longitudinal temporal visual memory & repair verification vs. event detection & civic triage).

## 1. Identity
- Project ID: `sadak-eye` (Registry #14) | Category: Geospatial & Computer Vision | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Even after road and street defects are reported, cities and citizens lack a longitudinal visual memory showing whether a specific location deteriorated over weeks/months or whether a claimed repair actually held up.

## 3. Target Users & Use Cases
- Civic auditors, urban researchers, road-safety volunteers, and public infrastructure maintainers.
- Use cases: ingest geotagged road observations over time → match repeat captures to the same physical segment/spot → detect visual change across seasons/lighting → verify whether a reported defect appears patched, unchanged, or worsened.

## 4. Functional & Non-Functional Requirements
- **FR1:** Match repeat geotagged observations to persistent spatial asset records using GPS proximity, heading/bearing tolerance, and visual descriptor similarity.
- **FR2:** Maintain an append-only temporal timeline per road segment/location (`baseline` → `re-observed` → `repair-claimed` → `verified` / `relapsed`).
- **FR3:** Compute visual change masks between matched pairs with explicit confidence scores and warnings for rain, shadows, occlusion, or camera drift.
- **FR4:** Emit probabilistic **repair-verification indicators** (`likely_patched`, `unchanged`, `deteriorated`, `inconclusive`) — never asserting fraud or legal liability.
- **FR5:** Respect strict boundary from `Silent Infrastructure Detector`: `SADAK EYE` owns longitudinal visual memory and repair verification rather than initial multi-class complaint triage.
- **NFR1:** Strip/blur bystanders, license plates, and exact private-home timestamps; obfuscate contributor route tracks to protect submitter privacy.

## 5. Proposed Architecture & Modules
`geo-matcher` → `temporal-memory` → `change-detector` → `repair-verifier` → `evaluation`

## 6. Data Requirements & Governance
- Use open street-imagery benchmarks or explicitly consented volunteer road-capture sequences with contributor route-privacy controls.
- Document spatial aggregation and deletion policies for sensitive routes/locations.

## 7. Technology Stack
Python, geotagged computer vision (OpenCV/feature matching), PostGIS/Spatialite schema, timeline comparison UI.

## 8. AI/ML & Evaluation Metrics
- Metrics: `Spatial match Precision/Recall`, `Change-detection IoU`, `Repair-verification F1`, false-relapse rate under lighting/weather shifts.

## 9. Security & Privacy
- EXIF sanitisation preserving only task-needed coarse heading/coords, contributor ID pseudonymisation so home/work commute patterns cannot be inferred, image-upload validation, mandatory disclaimer.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `notebooks/`, `configs/`, `docs/`, `scripts/`, `data/` (synthetic/open pairs only).

## 11. Development Roadmap & Milestones
- **M1:** Spatial matching schema + synthetic multi-date road-pair dataset.
- **M2:** Visual change detector + temporal memory timeline builder.
- **M3:** Repair-verification classifier with `inconclusive` abstention + evaluation report.

## 12. Testing Requirements
Unit tests for bearing/GPS matching & route obfuscation, change-detection tests across simulated lighting/rain, repair-verification F1 benchmarks, non-overlap check vs. `silent-infrastructure-detector`.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, geolocation-privacy review, and Gate 0 closure.

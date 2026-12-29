---
project_id: silent-infrastructure-detector
spec_version: 1.0.0
registry_hash: 73fe70fadd95ee692e07485f1d310326f1c6d5e6b34cf1f021a631580ec5ee85
spec_sha256: c9d9b41e5ca516b039c6d358fb81ef114f3c12925cc50dfe8fe215f9fe7ee69e
governance_status: PROPOSED
warnings: 2
---

## Starter Prompt (Coding Agent Context)

```text
You are working on PROJECT: UNBOUND (Silent Infrastructure Detector, id=silent-infrastructure-detector, v1.0.0).
Problem: Municipal defect reports are duplicated, unstructured, and frequently expose bystander faces or license plates.
Risk class: HIGH. Safety mandate: Privacy masking required before publishing imagery. Distinct from SADAK EYE (temporal visual memory/repair verification).
Modules: issue-detector, privacy-masker, geo-clustering, severity-scorer, map-ui.
Never fabricate metrics or bypass human review gates.
```

## Warnings
- governance_status is PROPOSED (not yet APPROVED).
- Repository not yet provisioned (0/17 repos created).

---

# Specification: Silent Infrastructure Detector (`silent-infrastructure-detector`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `HIGH`
**Safety Mandate:** Privacy masking required before publishing any imagery. Strictly distinct from `SADAK EYE` (event detection & civic triage vs. temporal visual memory & repair verification).

## 1. Identity
- Project ID: `silent-infrastructure-detector` (Registry #10) | Category: Geospatial & Computer Vision | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Municipal defect reports (potholes, broken streetlights, uncollected garbage, blocked drainage) arrive as duplicate, unstructured complaints and frequently expose bystander faces, minors, or vehicle license plates.

## 3. Target Users & Use Cases
- Civic volunteers, municipal engineers, campus maintenance teams, and local residents.
- Use cases: incident photo submission → automatic face/plate masking → defect classification & severity scoring → geospatial duplicate clustering → deduplicated civic ticket feed.

## 4. Functional & Non-Functional Requirements
- **FR1:** Detect candidate civic issues across four core classes: potholes/road surface hazards, non-functioning streetlights, garbage dumping, and drainage blockage.
- **FR2:** Apply mandatory privacy masking (blur/redact faces, bystanders, and license plates) *before* persistence or public display; discard unmasked originals by default.
- **FR3:** Cluster spatially proximate reports (configurable radius + time window) to suppress duplicates and surface recurrence counts.
- **FR4:** Compute transparent, rule-based severity indicators (issue class, cluster count, road-type tag) without fabricating official safety ratings.
- **FR5:** Maintain clear boundary from `SADAK EYE`: this project handles event ingestion, privacy masking, and civic triage; longitudinal visual change tracking and repair verification belong to `SADAK EYE`.
- **NFR1:** Privacy masking fails closed — if the masking stage errors, the image is quarantined and never published.
- **NFR2:** Strip precise EXIF metadata beyond rounded/authorised cluster coordinates.

## 5. Proposed Architecture & Modules
`issue-detector` → `privacy-masker` → `geo-clustering` → `severity-scorer` → `map-ui`

## 6. Data Requirements & Governance
- Use only public, open-licensed civic defect datasets or explicitly consented volunteer submissions.
- Retain masked derivative images only; document retention window and takedown procedure for accidental PII exposure.

## 7. Technology Stack
Python, OpenCV / open-weight CV pipeline, geospatial SQLite/Spatialite, static monochrome map/list UI.

## 8. AI/ML & Evaluation Metrics
- Metrics: `mAP`, `IoU`, `Duplicate-cluster F1`, **face/plate redaction recall** (release gate: report miss rate honestly and test low-light/angled edge cases).

## 9. Security & Privacy
- Validate image headers/magic bytes, enforce strict file-size caps, fail closed on privacy-masker errors, rate-limit report endpoints to resist spam/brigading, fuzz/snap coordinates when privacy requires it.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `notebooks/`, `configs/`, `docs/`, `scripts/`, `data/` (synthetic fixtures only).

## 11. Development Roadmap & Milestones
- **M1:** Fail-closed privacy masker + synthetic face/plate masking evaluation harness.
- **M2:** Four-class defect detector + geospatial deduplication clusterer.
- **M3:** Severity scoring rules + redacted public cluster viewer + evaluation card.

## 12. Testing Requirements
Unit tests for coordinate clustering & fail-closed masking, adversarial redaction tests (blurred/angled plates), `mAP`/`IoU`/cluster-F1 benchmarks, rate-limit tests.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, privacy/redaction review, non-overlap confirmation with `SADAK EYE`, and Gate 0 closure.

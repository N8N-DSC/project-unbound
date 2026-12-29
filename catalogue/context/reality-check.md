---
project_id: reality-check
spec_version: 1.0.0
registry_hash: 73fe70fadd95ee692e07485f1d310326f1c6d5e6b34cf1f021a631580ec5ee85
spec_sha256: 5254b6c545a9f93ac2f8b40846eacfd4709a72826bf1cf1682caf3db9442d526
governance_status: PROPOSED
warnings: 2
---

## Starter Prompt (Coding Agent Context)

```text
You are working on PROJECT: UNBOUND (RealityCheck, id=reality-check, v1.0.0).
Problem: Minor physical damage often escalates unnoticed because users lack repeatable visual comparison tools over time.
Risk class: HIGH. Safety mandate: No safety certification or replacement of qualified structural, mechanical, or electrical inspection.
Modules: image-alignment, damage-detector, temporal-diff, api, frontend, evaluation.
Never fabricate metrics or bypass human review gates.
```

## Warnings
- governance_status is PROPOSED (not yet APPROVED).
- Repository not yet provisioned (0/17 repos created).

---

# Specification: RealityCheck (`reality-check`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `HIGH`
**Safety Mandate:** No safety certification or replacement of qualified structural, mechanical, or electrical inspection.

## 1. Identity
- Project ID: `reality-check` (Registry #2) | Category: Computer Vision | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Minor physical damage (wall cracks, damp leaks, rust, appliance/vehicle wear) often escalates into costly or hazardous failures because individuals lack repeatable visual comparison tools to track visible deterioration over time.

## 3. Target Users & Use Cases
- Renters, homeowners, campus facility volunteers, and vehicle/appliance owners documenting visible wear.
- Use cases: baseline photo capture → follow-up capture alignment → crack/leak/wear highlight overlay → timeline diff report for qualified inspector handoff.

## 4. Functional & Non-Functional Requirements
- **FR1:** Align repeated images of the same surface via feature matching / homography before computing change diffs.
- **FR2:** Detect and localize candidate visible defects (cracks, stains/leaks, surface spalling, corrosion) with bounding boxes/masks and confidence scores.
- **FR3:** Generate side-by-side temporal change reports noting lighting/angle mismatch warnings.
- **FR4:** Attach mandatory disclaimer: *"Candidate visual indicator only — not a structural/safety certification."*
- **NFR1:** Privacy-by-default — strip GPS/EXIF metadata before storage or export.
- **NFR2:** Deterministic preprocessing works offline; optional cloud inference never mandatory.

## 5. Proposed Architecture & Modules
`image-alignment` → `damage-detector` → `temporal-diff` → `api` → `frontend` → `evaluation`

## 6. Data Requirements & Governance
- Use only public, licensed, or explicitly consented datasets (e.g., open crack datasets with documented attribution).
- Never publish photos containing identifiable people, license plates, or private residence addresses.

## 7. Technology Stack
Python, OpenCV / PyTorch (open-weight models), REST API, monochrome web comparison viewer.

## 8. AI/ML & Evaluation Metrics
- Metrics: `mAP`, `IoU`, `Change-detection F1`, lighting-invariance false-positive rate.
- Require explicit confidence intervals and failure-mode documentation (shadows, glare, wet surfaces).

## 9. Security & Privacy
- Validate image magic bytes, strip JPEG EXIF/XMP/GPS & PNG metadata, enforce upload size limits, isolate processing.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `notebooks/`, `configs/`, `docs/`, `scripts/`, `data/` (synthetic/metadata only).

## 11. Development Roadmap & Milestones
- **M1:** Image alignment + synthetic lighting/crack benchmark harness.
- **M2:** Baseline crack/stain detector + temporal diff overlay.
- **M3:** Privacy-stripped report export + evaluation card.

## 12. Testing Requirements
Unit tests for alignment & EXIF stripping, regression suite on lighting-shifted pairs, threshold validation for `mAP`/`IoU`.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, dataset provenance review, and Gate 0 closure. Maintenance tracks model drift and false-positive reports.

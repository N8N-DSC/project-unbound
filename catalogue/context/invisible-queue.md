---
project_id: invisible-queue
spec_version: 1.0.0
registry_hash: 73fe70fadd95ee692e07485f1d310326f1c6d5e6b34cf1f021a631580ec5ee85
spec_sha256: 5e1219b7cb0690889798fa7eb55d81cc30970b5d7c67e1497ba1546bf7b0749b
governance_status: PROPOSED
warnings: 2
---

## Starter Prompt (Coding Agent Context)

```text
You are working on PROJECT: UNBOUND (Invisible Queue, id=invisible-queue, v1.0.0).
Problem: Citizens waste hours in unpredictable queues without reliable waiting-time estimates or uncertainty reporting.
Risk class: MEDIUM. Safety mandate: Display sample recency and uncertainty bands. Never use for emergency medical triage.
Modules: crowd-reporting, queue-forecaster, uncertainty-engine, frontend, evaluation.
Never fabricate metrics or bypass human review gates.
```

## Warnings
- governance_status is PROPOSED (not yet APPROVED).
- Repository not yet provisioned (0/17 repos created).

---

# Specification: Invisible Queue (`invisible-queue`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `MEDIUM`
**Safety Mandate:** Always display sample recency and uncertainty bands. Never use for emergency medical triage or life-critical routing.

## 1. Identity
- Project ID: `invisible-queue` (Registry #5) | Category: Forecasting & Civic Systems | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Citizens and students lose hours waiting at hospitals, diagnostic labs, banks, and government offices because no trustworthy historical/live waiting-time estimates with honest uncertainty exist.

## 3. Target Users & Use Cases
- Patients (non-emergency), bank customers, citizens visiting civic offices, and students visiting campus counters.
- Use cases: anonymous timestamped wait-time check-in → outlier filtering → historical + live rolling forecast → interval display (`20–45 min`, updated `8 min ago`).

## 4. Functional & Non-Functional Requirements
- **FR1:** Accept privacy-minimised wait-time reports (`location_id`, `service_type`, `minutes`, `reported_at_utc`).
- **FR2:** Detect spam, stale data, and adversarial outlier flooding without storing invasive user tracking.
- **FR3:** Output point forecasts **plus** calibrated prediction intervals and explicit sample-recency badges.
- **FR4:** Gracefully display `INSUFFICIENT_DATA` rather than inventing estimates.
- **NFR1:** Low-bandwidth friendly UI; works cleanly with zero personal identity required to read forecasts.

## 5. Proposed Architecture & Modules
`crowd-reporting` → `queue-forecaster` → `uncertainty-engine` → `frontend` → `evaluation`

## 6. Data Requirements & Governance
- Store aggregated/anonymised wait observations only; avoid storing raw GPS traces or individual visit histories.
- Synthetic simulator data used for initial benchmarking (never misrepresented as live civic data).

## 7. Technology Stack
Python, time-series quantile forecasting, Workers/D1-compatible SQL, lightweight monochrome web UI.

## 8. AI/ML & Evaluation Metrics
- Metrics: `MAE`, `RMSE`, **prediction interval coverage probability (PICP)**, calibration error across peak/off-peak hours, staleness decay checks.

## 9. Security & Privacy
- Rate limiting & anti-gaming outlier damping on crowd reports, strict no-PII location observations, honest uncertainty disclaimers.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `notebooks/`, `configs/`, `docs/`, `scripts/`, `data/`.

## 11. Development Roadmap & Milestones
- **M1:** Synthetic queue simulator + location schema + honest `INSUFFICIENT_DATA` API.
- **M2:** Quantile forecaster + outlier filter + calibration report.
- **M3:** Lightweight low-bandwidth web UI with recency badges.

## 12. Testing Requirements
Burst/spam injection tests, stale-data decay tests, peak-hour vs. holiday shift regression, interval coverage validation.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, and verified calibration baselines.

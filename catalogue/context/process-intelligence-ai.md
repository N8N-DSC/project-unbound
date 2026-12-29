---
project_id: process-intelligence-ai
spec_version: 1.0.0
registry_hash: 73fe70fadd95ee692e07485f1d310326f1c6d5e6b34cf1f021a631580ec5ee85
spec_sha256: ed80dd56a43f204df9813745574ba608e28baa155d6f4b65ef49a4b2c165ba67
governance_status: PROPOSED
warnings: 2
---

## Starter Prompt (Coding Agent Context)

```text
You are working on PROJECT: UNBOUND (Process Intelligence AI, id=process-intelligence-ai, v1.0.0).
Problem: Organisations automate the wrong steps because they lack quantitative visibility into event-log bottlenecks and rework loops.
Risk class: HIGH. Safety mandate: Authorised anonymised datasets only. Never build individual employee surveillance.
Modules: event-log-loader, dfg-builder, bottleneck-analyzer, rework-detector, report-ui.
Never fabricate metrics or bypass human review gates.
```

## Warnings
- governance_status is PROPOSED (not yet APPROVED).
- Repository not yet provisioned (0/17 repos created).

---

# Specification: Process Intelligence AI (`process-intelligence-ai`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `HIGH`
**Safety Mandate:** Authorised anonymised datasets only. Never build individual employee surveillance, scoring, or disciplinary tracking.

## 1. Identity
- Project ID: `process-intelligence-ai` (Registry #12) | Category: Process Mining & Analytics | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Organisations often automate the wrong workflow steps because they lack quantitative visibility into event-log bottlenecks, rework/re-entry loops, exception rates, and manual handoff delays.

## 3. Target Users & Use Cases
- Operations analysts, student researchers, NGOs, and open-source maintainers optimising aggregate workflows.
- Use cases: load authorised XES/CSV event logs → construct Directly-Follows Graph (DFG) → detect aggregate bottlenecks & rework loops → surface candidate automation opportunities with uncertainty bounds.

## 4. Functional & Non-Functional Requirements
- **FR1:** Ingest standard XES and CSV event logs (`case_id`, `activity`, `timestamp`, optional anonymised `role_group`).
- **FR2:** Build Directly-Follows Graphs (DFGs) and variant frequency distributions across aggregate cases.
- **FR3:** Detect bottlenecks (p50/p90/p99 transition times), process re-entry/rework loops, and high-error handoffs.
- **FR4:** Reject or automatically strip direct individual identifiers (`email`, `employee_name`, `user_id`) and enforce minimum group-size aggregation (`k >= 5`) to prevent individual profiling.
- **NFR1:** Core mining algorithms are fully deterministic and run offline without AI APIs.
- **NFR2:** Clearly distinguish correlation/queue delay from root-cause attribution.

## 5. Proposed Architecture & Modules
`event-log-loader` → `dfg-builder` → `bottleneck-analyzer` → `rework-detector` → `report-ui`

## 6. Data Requirements & Governance
- Use strictly authorised, public benchmark (e.g., BPI Challenge open logs) or synthetic event logs with documented provenance.
- Prohibit any use case that ranks, monitors, or scores individual workers.

## 7. Technology Stack
Python, event-log analytics (NumPy/Pandas/PM4Py-compatible schemas), static monochrome DFG & metrics visualisation.

## 8. AI/ML & Evaluation Metrics
- Metrics: `Bottleneck detection Precision/Recall`, `Re-entry accuracy`, `Detection delay`, k-anonymity enforcement pass rate.

## 9. Security & Privacy
- CSV formula-injection sanitisation, strict schema validation, memory/row limits to prevent DoS, mandatory PII-column stripping & minimum cohort thresholds.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `notebooks/`, `configs/`, `docs/`, `scripts/`, `data/` (synthetic/open logs only).

## 11. Development Roadmap & Milestones
- **M1:** Schema-validated XES/CSV loader + k-anonymity & PII stripper.
- **M2:** DFG builder + bottleneck & rework-loop analyser on synthetic logs.
- **M3:** Monochrome report UI + automation-opportunity prioritisation rubric.

## 12. Testing Requirements
Unit tests for DFG edge counts & cycle detection, privacy tests rejecting unmasked individual tracking, formula-injection tests, benchmark recall checks.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, anti-surveillance policy sign-off, authorised dataset registry, and Gate 0 closure.

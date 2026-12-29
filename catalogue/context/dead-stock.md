---
project_id: dead-stock
spec_version: 1.0.0
registry_hash: 73fe70fadd95ee692e07485f1d310326f1c6d5e6b34cf1f021a631580ec5ee85
spec_sha256: 465e3cbc0d73cec3a1b3914e415c62a6f44f498269aa65a36a3bda25c6a61d07
governance_status: PROPOSED
warnings: 2
---

## Starter Prompt (Coding Agent Context)

```text
You are working on PROJECT: UNBOUND (DeadStock, id=dead-stock, v1.0.0).
Problem: Small retailers suffer simultaneous losses from expired dead stock and avoidable stockouts of fast-moving items.
Risk class: MEDIUM. Safety mandate: Store-operator verification required before disposing of or discounting flagged stock.
Modules: data-ingestion, expiry-ocr, forecasting, dashboard, evaluation.
Never fabricate metrics or bypass human review gates.
```

## Warnings
- governance_status is PROPOSED (not yet APPROVED).
- Repository not yet provisioned (0/17 repos created).

---

# Specification: DeadStock (`dead-stock`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `MEDIUM`
**Safety Mandate:** Store-operator verification required before disposing of, discounting, or reordering flagged stock.

## 1. Identity
- Project ID: `dead-stock` (Registry #4) | Category: Forecasting & Retail ML | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Small and mid-sized retailers suffer simultaneous losses from expired or slow-moving dead stock tying up working capital and avoidable stockouts of fast-moving essentials.

## 3. Target Users & Use Cases
- Campus canteens, pharmacies (decision-support only), kirana/retail shops, and lab inventory managers.
- Use cases: import sales/stock CSV → scan batch expiry labels → flag slow-moving SKUs & upcoming expiry windows → forecast stockout dates & reorder ranges.

## 4. Functional & Non-Functional Requirements
- **FR1:** Ingest normalized SKU, batch, quantity, unit cost, sales history, and expiry date records (CSV/API).
- **FR2:** Optional OCR extraction of printed manufacturing/expiry dates with mandatory confidence & human confirmation prompt.
- **FR3:** Compute turnover velocity, days-of-cover, dead-stock risk score, and probabilistic demand forecasts with prediction intervals.
- **FR4:** Flag stockouts and expiry alerts with transparent formulas (never black-box discard orders).
- **NFR1:** Strict train/validation temporal splits to prevent time-series data leakage.
- **NFR2:** Runs cleanly offline/low-cost with deterministic statistical baselines before ML models.

## 5. Proposed Architecture & Modules
`data-ingestion` → `expiry-ocr` → `forecasting` → `dashboard` → `evaluation`

## 6. Data Requirements & Governance
- Use synthetic or openly licensed retail demand datasets (or explicitly authorised anonymized merchant logs).
- Never expose proprietary supplier pricing publicly.

## 7. Technology Stack
Python, statistical/time-series ML (`pandas`, `statsmodels`/scikit-learn), OCR adapter, SQLite/D1, web dashboard.

## 8. AI/ML & Evaluation Metrics
- Metrics: `MAE`, `RMSE`, `MAPE` (zero-demand safe variant), expiry OCR character accuracy, **backtesting leakage checks**.
- Must beat seasonal-naive baseline before promoting any ML forecaster.

## 9. Security & Privacy
- Upload CSV formula-injection neutralization, tenant isolation, audit trail on manual inventory adjustments.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `notebooks/`, `configs/`, `docs/`, `scripts/`, `data/` (synthetic).

## 11. Development Roadmap & Milestones
- **M1:** Canonical inventory schema + synthetic retail generator + seasonal-naive baseline.
- **M2:** Dead-stock & expiry-window rules + walk-forward backtester.
- **M3:** Expiry OCR helper (with human confirmation) + dashboard.

## 12. Testing Requirements
Temporal leakage unit tests, zero/intermittent demand edge cases, CSV sanitization tests, expiry date parsing across Indian/ISO formats (`DD/MM/YY`, `MM/YYYY`).

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, and documented baseline forecast benchmarks.

---
project_id: lost-opportunity-radar
spec_version: 1.0.0
registry_hash: 73fe70fadd95ee692e07485f1d310326f1c6d5e6b34cf1f021a631580ec5ee85
spec_sha256: 55524bf6fb5e095e92dbfbc6e1870b7f57765e8a45c0b07375d0c572738fdaf9
governance_status: PROPOSED
warnings: 2
---

## Starter Prompt (Coding Agent Context)

```text
You are working on PROJECT: UNBOUND (Lost Opportunity Radar, id=lost-opportunity-radar, v1.0.0).
Problem: Students miss relevant funded opportunities because notices are scattered, unverified, and hard to match against eligibility criteria.
Risk class: MEDIUM. Safety mandate: Official-source verification required. Flag unverified or fee-charging listings clearly.
Modules: source-verifier, eligibility-rules, deadline-tracker, readiness-checker, ui.
Never fabricate metrics or bypass human review gates.
```

## Warnings
- governance_status is PROPOSED (not yet APPROVED).
- Repository not yet provisioned (0/17 repos created).

---

# Specification: Lost Opportunity Radar (`lost-opportunity-radar`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `MEDIUM`
**Safety Mandate:** Official-source verification required. Clearly flag unverified, expired, or fee-charging listings to protect students from fraud.

## 1. Identity
- Project ID: `lost-opportunity-radar` (Registry #8) | Category: Opportunity & Information Retrieval | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Students miss scholarships, internships, fellowships, hackathons, and grants because legitimate announcements are scattered across institutional portals while fake/expired listings circulate freely on social media.

## 3. Target Users & Use Cases
- Undergraduate/graduate students, researchers, and early-career builders seeking verified opportunities.
- Use cases: ingest official-domain notices → verify domain & deadline freshness → evaluate user profile against deterministic eligibility rules → highlight missing requirements & application readiness.

## 4. Functional & Non-Functional Requirements
- **FR1:** Store structured opportunity records (`title`, `type`, `official_url`, `domain_verified`, `deadline_utc`, `eligibility_rules`, `fee_required`, `last_checked_at`).
- **FR2:** Deterministic eligibility matcher returning `ELIGIBLE`, `INELIGIBLE`, or `NEEDS_CHECK` with exact missing-requirement reasons.
- **FR3:** Automatic staleness/expiry marking and prominent `UNVERIFIED_SOURCE` / `FEE_WARNING` badges.
- **FR4:** Readiness checklist export without collecting unnecessary sensitive identity numbers.
- **NFR1:** Respect robots.txt and rate limits on any automated fetchers; no aggressive scraping.

## 5. Proposed Architecture & Modules
`source-verifier` → `eligibility-rules` → `deadline-tracker` → `readiness-checker` → `ui`

## 6. Data Requirements & Governance
- Publicly published official notices only with source URL, checksum, and verification timestamp.

## 7. Technology Stack
Python/Node, structured rule engine, SQLite/D1, scheduled freshness checker, web UI.

## 8. AI/ML & Evaluation Metrics
- Metrics: `Precision@K`, `Recall@K`, `Freshness accuracy`, fraudulent/unverified-domain catch rate.

## 9. Security & Privacy
- SSRF guards on URL verification fetchers, strict anti-phishing domain warnings, minimal stored student profile fields.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `configs/`, `docs/`, `scripts/`, `data/`.

## 11. Development Roadmap & Milestones
- **M1:** Opportunity JSON schema + official-domain allowlist verifier + synthetic dataset.
- **M2:** Deterministic eligibility & missing-requirement matcher + deadline tracker.
- **M3:** Public catalogue integration + readiness checklist UI.

## 12. Testing Requirements
SSRF/invalid-URL rejection tests, timezone deadline tests, eligibility rule matrix tests, stale-listing flagging tests.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, and verified source-verification policy.

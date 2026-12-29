---
project_id: ghostwriter-for-reality
spec_version: 1.0.0
registry_hash: 73fe70fadd95ee692e07485f1d310326f1c6d5e6b34cf1f021a631580ec5ee85
spec_sha256: 8d77cc407ca33db57e6e153635917ab58c3bd58260715be08978f098253d4687
governance_status: PROPOSED
warnings: 2
---

## Starter Prompt (Coding Agent Context)

```text
You are working on PROJECT: UNBOUND (GhostWriter for Reality, id=ghostwriter-for-reality, v1.0.0).
Problem: Important verbal, screenshot, and email commitments fall through the cracks without structured owner and deadline tracking.
Risk class: MEDIUM. Safety mandate: Human confirmation required for extracted attribution and before sending any follow-up.
Modules: ingestion-parsers, commitment-extractor, ledger, reminder-scheduler, drafting.
Never fabricate metrics or bypass human review gates.
```

## Warnings
- governance_status is PROPOSED (not yet APPROVED).
- Repository not yet provisioned (0/17 repos created).

---

# Specification: GhostWriter for Reality (`ghostwriter-for-reality`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `MEDIUM`
**Safety Mandate:** Human confirmation required for extracted commitment attribution and before sending any drafted follow-up.

## 1. Identity
- Project ID: `ghostwriter-for-reality` (Registry #6) | Category: Productivity & NLP | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Verbal promises, chat screenshots, and emails containing deadlines and deliverables routinely fall through the cracks because people lack a structured, evidence-linked commitment ledger.

## 3. Target Users & Use Cases
- Students, project teams, freelancers, and community coordinators tracking who promised what and by when.
- Use cases: paste/import email, screenshot (OCR), or voice transcript → extract candidate commitments (`actor`, `action`, `due_date`, `evidence_snippet`) → human confirm → reminder + polite follow-up draft.

## 4. Functional & Non-Functional Requirements
- **FR1:** Extract structured candidate commitments with exact source snippet and ambiguity flags (`owner_unclear`, `date_relative`).
- **FR2:** Maintain an append-safe commitment ledger (`PROPOSED`, `CONFIRMED`, `IN_PROGRESS`, `COMPLETED`, `RENEGOTIATED`, `DROPPED`).
- **FR3:** Generate editable reminder schedules and follow-up drafts (never auto-send externally).
- **FR4:** Preserve explicit source UTC timestamp to resolve relative dates ("next Friday") deterministically.
- **NFR1:** Local-first / private-by-default — never forward private email bodies or chat screenshots to unapproved AI tiers.

## 5. Proposed Architecture & Modules
`ingestion-parsers` → `commitment-extractor` → `ledger` → `reminder-scheduler` → `drafting`

## 6. Data Requirements & Governance
- Test exclusively on synthetic emails/transcripts; require explicit user consent before ingesting any real communication.

## 7. Technology Stack
Python/Node, deterministic regex/date parser, optional OCR/ASR & AI adapters, SQLite ledger.

## 8. AI/ML & Evaluation Metrics
- Metrics: `Entity F1`, `Commitment Precision/Recall`, `Due-date extraction accuracy`, false-attribution rate.

## 9. Security & Privacy
- Prompt-injection hygiene when processing untrusted email text, strict no-auto-send rule, user-controlled deletion/export.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `configs/`, `docs/`, `scripts/`, `data/` (synthetic).

## 11. Development Roadmap & Milestones
- **M1:** Ledger schema + relative-date resolver + synthetic email/chat fixtures.
- **M2:** Rule-based commitment extractor + human confirmation state machine.
- **M3:** Reminder scheduler + editable follow-up templates.

## 12. Testing Requirements
Relative-date & timezone edge cases, misattribution regression tests, prompt-injection safety checks, OCR noise tolerance.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, and verified no-auto-send guardrails.

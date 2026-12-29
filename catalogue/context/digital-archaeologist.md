---
project_id: digital-archaeologist
spec_version: 1.0.0
registry_hash: 73fe70fadd95ee692e07485f1d310326f1c6d5e6b34cf1f021a631580ec5ee85
spec_sha256: 5f66af1d4713860bcc9707c608cd0936a7ec7eefe7ed2d025906e4606c789f22
governance_status: PROPOSED
warnings: 2
---

## Starter Prompt (Coding Agent Context)

```text
You are working on PROJECT: UNBOUND (Digital Archaeologist, id=digital-archaeologist, v1.0.0).
Problem: People capture thousands of screenshots, PDFs, and links but cannot recover them from vague partial memories without cloud lock-in.
Risk class: HIGH. Safety mandate: Local-first privacy model. Never upload private indexed archives to external providers implicitly.
Modules: indexer, text-ocr, embedding-adapter, retrieval-ranker, desktop-ui.
Never fabricate metrics or bypass human review gates.
```

## Warnings
- governance_status is PROPOSED (not yet APPROVED).
- Repository not yet provisioned (0/17 repos created).

---

# Specification: Digital Archaeologist (`digital-archaeologist`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `HIGH`
**Safety Mandate:** Local-first privacy model. Never upload private indexed archives, screenshots, PDFs, or bookmarks to external providers implicitly.

## 1. Identity
- Project ID: `digital-archaeologist` (Registry #9) | Category: Search & Local-First Systems | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Knowledge workers and students accumulate thousands of screenshots, PDFs, notes, and bookmarks and later remember only vague fragments ("that blue slide from March about caching") that keyword search fails to find.

## 3. Target Users & Use Cases
- Students, researchers, developers, and journalists searching personal local archives privately.
- Use cases: index local folder → OCR screenshots/PDFs → hybrid lexical (`FTS5`) + optional local/explicitly-consented semantic retrieval → snippet & exact file path results.

## 4. Functional & Non-Functional Requirements
- **FR1:** Watch/scan user-selected local directories with explicit `.ignore` allow/deny controls.
- **FR2:** Extract text from PDFs, notes, bookmarks, and screenshots (OCR adapter) into a local SQLite `FTS5` index.
- **FR3:** Support hybrid ranking combining BM25 lexical matching, date/type hints, and optional embedding vectors (pluggable adapter — zero mandatory cloud upload).
- **FR4:** Support vague memory-based queries with ranked evidence snippets, confidence scores, and exact file location links.
- **NFR1:** Zero outbound network calls in default offline mode.

## 5. Proposed Architecture & Modules
`indexer` → `text-ocr` → `embedding-adapter` → `retrieval-ranker` → `desktop-ui`

## 6. Data Requirements & Governance
- Evaluation benchmarks use synthetic/publicly licensed screenshots, PDFs, and bookmark sets — never private user drives.

## 7. Technology Stack
Python, SQLite `FTS5`, OCR adapter, optional embedding adapter, local CLI / minimal desktop web UI.

## 8. AI/ML & Evaluation Metrics
- Metrics: `Recall@K`, `Precision@K`, `MRR`, p95 query latency on 10k-doc synthetic corpus, offline-mode zero-egress test.

## 9. Security & Privacy
- Symlink-loop & path-traversal protection during directory crawl, secret-file exclusion defaults (`.env`, `*.pem`, `*.key`, SSH dirs), encrypted index option.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `configs/`, `docs/`, `scripts/`, `data/` (synthetic corpus).

## 11. Development Roadmap & Milestones
- **M1:** Safe local crawler (with secret/symlink guards) + SQLite `FTS5` baseline.
- **M2:** OCR adapter + hybrid ranker + `Recall@K`/`MRR` evaluation harness.
- **M3:** Optional embedding adapter + minimal local search UI.

## 12. Testing Requirements
Zero-egress test in default mode, secret-file skip tests, symlink traversal guards, hybrid retrieval ranking benchmarks.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, and verified secret-exclusion defaults.

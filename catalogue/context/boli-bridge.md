---
project_id: boli-bridge
spec_version: 1.0.0
registry_hash: 73fe70fadd95ee692e07485f1d310326f1c6d5e6b34cf1f021a631580ec5ee85
spec_sha256: 2770715982c33d777aad90cf219f2c790497a691f8ac0daa1b79b53a18f7ab34
governance_status: PROPOSED
warnings: 2
---

## Starter Prompt (Coding Agent Context)

```text
You are working on PROJECT: UNBOUND (BOLI BRIDGE, id=boli-bridge, v1.0.0).
Problem: Most speech systems fail on real Indic dialects and Hindi-English code-switching under low-bandwidth conditions.
Risk class: HIGH. Safety mandate: Use consented datasets only. Measure and report WER, CER, and task-specific F1 honestly.
Modules: audio-prep, asr-adapter, diarisation, code-switch-nlu, offline-benchmark.
Never fabricate metrics or bypass human review gates.
```

## Warnings
- governance_status is PROPOSED (not yet APPROVED).
- Repository not yet provisioned (0/17 repos created).

---

# Specification: BOLI BRIDGE (`boli-bridge`)

**Version:** `1.0.0` | **Status:** Draft Specification (`PROPOSED` — awaiting governance review) | **Risk Class:** `HIGH`
**Safety Mandate:** Use consented datasets only. Measure and report `WER`, `CER`, `DER`, and task-specific `F1` honestly across dialects and code-switching regimes.

## 1. Identity
- Project ID: `boli-bridge` (Registry #15) | Category: Speech & Indic NLP | Organisation: `N8N-DSC` / PROJECT: UNBOUND

## 2. Problem Statement
Most commercial and open speech pipelines degrade sharply on real-world Indic dialects, noisy mobile audio, and Hindi-English (Hinglish) code-switching — especially under low-bandwidth or offline constraints.

## 3. Target Users & Use Cases
- Students, regional-language civic tools, field volunteers, and downstream voice-note extraction (e.g., `GhostWriter for Reality`).
- Use cases: preprocess low-bitrate audio → run pluggable ASR (offline or optional API) → speaker diarisation → extract intents, entities, and candidate commitments with confidence flags.

## 4. Functional & Non-Functional Requirements
- **FR1:** Audio preparation pipeline supporting resampling, noise checks, VAD segmentation, and low-bandwidth codec benchmarks.
- **FR2:** Pluggable ASR adapter interface supporting local open-weight evaluation models and optional approved APIs (never making a paid API mandatory for benchmarks).
- **FR3:** Speaker diarisation adapter producing timestamped speaker turns (`SPEAKER_00`, ...) with overlap warnings.
- **FR4:** Code-switched NLU extracting intents, named entities, dates/amounts, and candidate commitments — explicitly marking low-confidence spans for human confirmation.
- **NFR1:** Benchmark offline/low-bandwidth latency, model size, and RTF (real-time factor) alongside accuracy.
- **NFR2:** Report disaggregated metrics per language/dialect/SNR bucket so weak-dialect performance is never hidden behind averages.

## 5. Proposed Architecture & Modules
`audio-prep` → `asr-adapter` → `diarisation` → `code-switch-nlu` → `offline-benchmark`

## 6. Data Requirements & Governance
- **Consented or open-licensed Indic speech datasets only** (e.g., publicly licensed corpora with explicit speaker-consent documentation).
- Never scrape private voice notes, call recordings, or broadcast media without licence/consent. Support speaker deletion requests.

## 7. Technology Stack
Python, open-source speech ML evaluation harnesses, JSONL transcript/evaluation format, reproducible benchmark scripts.

## 8. AI/ML & Evaluation Metrics
- Metrics: `WER`, `CER`, `Diarisation DER`, `Intent F1`, `Entity F1`, code-switch boundary accuracy, and offline RTF/memory footprint.

## 9. Security & Privacy
- Audio container/codec validation, duration & size caps, no persistent retention of raw voice data unless explicitly consented, zero implicit upload to external speech APIs.

## 10. Repository Structure
Standard UNBOUND template: `.github/`, `src/`, `tests/`, `notebooks/`, `configs/`, `docs/`, `scripts/`, `data/` (manifests/synthetic fixtures only; no raw audio committed).

## 11. Development Roadmap & Milestones
- **M1:** Audio-prep + disaggregated `WER`/`CER`/`DER` evaluation harness.
- **M2:** Pluggable ASR + diarisation adapters + Hinglish code-switch NLU baseline.
- **M3:** Low-bandwidth/offline benchmark report + dialect error analysis card.

## 12. Testing Requirements
Unit tests for `WER`/`CER` calculation (including Devanagari Unicode normalisation), audio validation tests, synthetic code-switch NLU F1 checks, consent-manifest checks.

## 13. Activation Criteria & Maintenance
Requires approved `v1.0` spec, named Project Lead + Backup Maintainer, voice-data consent/licensing review, and Gate 0 closure.

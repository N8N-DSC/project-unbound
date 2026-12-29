# ARCHITECTURE DECISIONS — PROJECT: UNBOUND

## ADR-0001: Single Runtime Database Model — Node.js 24 + SQLite (`node:sqlite`)
- **Date:** 2026-12-29
- **Status:** `APPROVED` (directed during Phase 0–8 hardening review)
- **Context:** Initial scaffolding carried both a synchronous `node:sqlite` adapter and an unused async `wrapD1` stub, creating an incompatible dual-model illusion (`worker.js` returning `503`).
- **Problem:** Maintaining two incompatible sync/async DB models hides broken portability assumptions and slows security hardening.
- **Alternatives:**
  1. Rewrite every domain module to async + Cloudflare D1 `batch()` now.
  2. Standardize on **Node.js 24 + SQLite** (`node:sqlite`, WAL mode, `BEGIN IMMEDIATE` transactions) for the hardening and pilot stages.
- **Decision:** Choose **Option 2 — Node.js 24 + SQLite** as the sole active database model. Remove `wrapD1` from `src/core/db.js`. Revisit Cloudflare Workers + D1 only if edge-serverless deployment becomes a mandatory requirement (which will require a deliberate async/batch migration ADR).
- **Consequences:** Single-node deployment is straightforward, zero-dependency, and supports true ACID `BEGIN IMMEDIATE` transactions and `VACUUM INTO` backups. Multi-region horizontal scaling is explicitly out of scope for this stage.

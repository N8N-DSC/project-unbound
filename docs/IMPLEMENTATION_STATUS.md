# IMPLEMENTATION STATUS — PROJECT: UNBOUND

**Last Updated:** 2026-12-29 (post PH-01–PH-07 remediation; 16/16 tests pass)
**Authoritative Runtime:** Node.js 24 + SQLite (`node:sqlite`, WAL mode) — see [ARCHITECTURE_DECISIONS.md](ARCHITECTURE_DECISIONS.md) (ADR-0001). Cloudflare D1 is **deferred**.

Statuses: `NOT_STARTED` | `IMPLEMENTED` | `TESTED` | `VERIFIED` (local only) | `BLOCKED_EXTERNAL` | `DEFERRED`

| Area | Status | What Actually Works / Honest Limitation |
|---|---|---|
| Phase 0 audit & existing site protection | `VERIFIED` | `n8n-community-os` and global Git config untouched |
| Gate 0 org/GitHub/Cloudflare/legal approvals | `BLOCKED_EXTERNAL` | Pending human N8N-DSC approvals (`GAP-001`–`GAP-006`); Git `main` has 0 commits yet |
| Single DB model (Node 24 + SQLite, 42 tables, 3 migrations) | `VERIFIED` | `0001` + `0002` + `0003` (`lease_owner`/`lease_expires_at`, `rate_limit_buckets`, append-only audit triggers, `token_version`, non-exclusive claims). 10 schema tables have no `src/` usage yet. |
| Auth (`scrypt` async, max len 256, `token_version`, SQLite rate limit) | `VERIFIED` | Verified across 4 OS processes + restarts + spoofed `X-Forwarded-For` ignored. Live OAuth/email verification is `BLOCKED_EXTERNAL`. |
| Scoped RBAC, org-incident auth & membership revocation | `VERIFIED` | Suspended/left/revoked grants revoked; org incidents require org `MAINTAINER`; dispute cross-project/overwrite blocked; attribution spoofing blocked. |
| Webhook HMAC, header/JSON checks & replay protection | `VERIFIED` | Fails closed (`503`), verifies HMAC before DB insert, checks `Content-Type`, JSON object, header length/chars. Live GitHub App is `BLOCKED_EXTERNAL`. |
| Cross-process provisioning saga & `reconcileRepository` | `TESTED` | DB-backed atomic lease verified across 4 OS processes (1 winner, 3 `PROVISION_IN_PROGRESS`) + crash recovery. Mocked `githubClient` only. |
| Outbox/job queue + fencing + real handlers + server dispatcher | `VERIFIED` | Shared `createDefaultJobHandlers(db)` used by `server.js` & `/api/admin/jobs/run`; missing handlers move to `NEEDS_APPROVAL` (never silent `SUCCEEDED`); `inbox_events.processed=1` on success. |
| Registry validation, sync & spec drift | `VERIFIED` | Strict schema + `realpathSync` `spec_path` containment + lifecycle sync. 16/17 specs remain `v0.1.0` draft. |
| Collaboration (atomic claims, non-exclusive claims, ADRs) | `VERIFIED` | Multi-connection race passes; non-exclusive claims work; ADR self-approval blocked; duplicate ADR `409`; non-member collaborator blocked. |
| Context exports (full-payload secret scan + anon ADR filter) | `VERIFIED` | Blocks PAT, AWS, Slack, `sk-`, Bearer, basic-auth URLs, DB DSNs; anonymous exports hide `PROPOSED` ADRs and write 0 DB rows. |
| Private file uploads (`POST/GET /api/projects/:id/uploads`) | `VERIFIED` | Full-buffer script scan, `realpathSync` containment, JPEG APP1–15/COM & PNG metadata stripping, DB-first write. **No malware AV scanner (`GAP-009`).** |
| Audit trail (`audit_events`) | `VERIFIED` | Append-only SQLite triggers + key & free-text secret/email redaction. Off-host immutable copy recommended before prod. |
| Backups & verified restore | `VERIFIED` | Streaming SHA-256 + staging-file `integrity_check` before atomic rename. Off-host encrypted storage is `NOT_STARTED`. |
| Optional AI adapter (`src/modules/ai.js`) | `IMPLEMENTED` | Policy guards verified with mocks. **No live Gemini/Groq/Workers AI HTTP calls implemented.** |
| Public platform & portal UI (`public/`) | `TESTED` | Monochrome, CSP/Referrer/XFO on static + API, per-route streaming caps. Live browser visual/a11y audit still pending. |
| Repo template (`templates/project-repo/`) | `IMPLEMENTED` | Needs SHA-pinned Actions (`GAP-008`), `ISSUE_TEMPLATE/`, `LICENSE`, `CODE_OF_CONDUCT.md`. |
| Cloudflare Workers / D1 deployment | `DEFERRED` | Deferred by ADR-0001; `src/worker.js` returns `501`. |
| Phases 9–12 (live deploy, pilot, launch, external audits) | `NOT_STARTED` | Prohibited until Gate 0 + Launch Gates A–G pass. |

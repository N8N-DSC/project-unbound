# SYSTEM THREAT MODEL (STRIDE) — PROJECT: UNBOUND

**Status:** Initial local threat model (v1.0). Must be reviewed by an independent Security Maintainer prior to public launch (Gate B).

## Trust Boundaries
1. Public Internet ↔ Public Static Platform & API Router
2. Authenticated Contributor ↔ Scoped Project APIs
3. Maintainer / Org Admin ↔ Privileged Governance, Role Grants, Provisioning
4. API Router ↔ SQLite/D1 Database & Outbox/Job Queue
5. GitHub Webhooks ↔ Signature Verification & Inbox Deduplication
6. Platform ↔ External AI Adapters (strictly optional, untrusted output)
7. Contributor Uploads ↔ File Validation & Isolated Private Storage

## STRIDE Analysis

| Category | Threat | Control Implemented | Residual Risk / Gap |
|---|---|---|---|
| **S**poofing | Forged GitHub webhooks | HMAC-SHA256 verification using `crypto.timingSafeEqual` on raw payload + delivery dedup | Secret rotation runbook required before prod |
| **S**poofing | Credential stuffing / weak passwords / fake sessions | `scrypt` salted password hashes, HMAC-SHA256 signed expiring tokens, timing-safe signature compare | Add Cloudflare Turnstile/edge rate limiting & GitHub OAuth before public launch |
| **T**ampering | Race condition / double issue claiming | SQLite `BEGIN IMMEDIATE` + partial unique index on active claim | Verify D1 batch/transaction semantics when deployed to Cloudflare D1 |
| **T**ampering | Malicious SQL / XSS / path traversal | Parameterised queries only, HTML escaping in `public/app.js`, strict filename/slug allowlists | Add CSP header enforcement audit on deployed host |
| **T**ampering | Untrusted PR stealing CI secrets | `templates/project-repo/.github/workflows/ci.yml` restricts `permissions: contents: read`, forbids `pull_request_target` secret exposure | Pin all third-party actions to immutable SHAs (GAP-008) |
| **R**epudiation | Silent role change, claim override, dispute resolution | Append-only `audit_events` table recording actor, prev/new state, authz reason | Ship periodic off-DB immutable audit log backup for production |
| **I**nformation Disclosure | Cross-project access or private upload leak | Project-scoped RBAC checks on every write/private read; private-by-default uploads | Add real object-storage bucket isolation (e.g. R2 private bucket) before prod |
| **I**nformation Disclosure | Secrets leaked into context export | Explicit allowlist + regex secret redaction/blocking in `src/modules/context-export.js` | Human review recommended for custom free-text specs |
| **I**nformation Disclosure | Personal/confidential data sent to AI | AI disabled by default; prompt redaction/classification gate; NVIDIA NIM restricted to `dev_only` | Verify provider data-retention terms (GAP-011) |
| **D**enial of Service | Payload floods, webhook replay storms, archive bombs | Request size caps, upload byte limits, webhook delivery dedup, job lease & max retry limits, pagination caps | Add edge WAF / distributed rate limiting (Cloudflare Free) at launch |
| **E**levation of Privilege | Project Lead acting as Org Admin; self-adjudicating disputes | Scoped `project_role_grants` (`scope_type='project' vs 'org'`); `role` check refuses cross-project/org escalation; dispute resolver ≠ involved party | Enforce 2FA / step-up auth for Org Admin actions before prod |
| **E**levation of Privilege | Prompt injection in AI review | AI output strictly JSON-validated, read-only, never authorised to merge, approve, or alter permissions | Continuous evaluation when AI is enabled |

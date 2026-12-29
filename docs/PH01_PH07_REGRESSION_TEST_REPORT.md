# PH-01 THROUGH PH-07 REGRESSION TEST REPORT

**Executed:** 2026-12-29 | **Runtime:** Node.js `v24.12.0`, SQLite `3.50.4`

## Commands Executed & Actual Outcomes

| Command | Result | Key Evidence |
|---|---|---|
| `node scripts/validate-registry.js` | **PASS** | `Registry valid: 17 projects (v1.0.0, sha256:efbd40507572)` |
| `node scripts/seed.js` | **PASS** | `Migrations applied: 1` (`0003_remediation.sql`), `Projects synced: 17` |
| `node --test tests/unbound.test.js tests/remediation.test.js` | **PASS (16/16, 0 fail, 1432 ms)** | Includes 4-OS-process provisioning race, 4-OS-process SQLite rate-limit race, 2-connection claim race, metadata stripping, audit redaction, and API authz regressions |
| Live HTTP security probes (`http://127.0.0.1:8787`) | **PASS** | `oversizedLoginStatus: 413` (300 KB body rejected at 256 KB per-route stream cap); `spoofedXffStatuses: [401, 401, 429]` (`AUTH_RATE_LIMIT=2`); `rootStatus: 200`, `rootCsp: true`, `rootRef: "strict-origin-when-cross-origin"`, `rootXfo: "DENY"` |

## Permanent Test Coverage Added (`tests/remediation.test.js`)
1. `PH-01: 4 OS processes racing provisionRepositorySaga allow ONLY 1 repo creation + crash lease recovery` (`465.6 ms`)
2. `PH-02: missing job handler NEVER succeeds; real handlers process webhooks and outbox idempotently` (`120.4 ms`)
3. `PH-03: SQLite rate limiter ignores spoofed X-Forwarded-For, shares limits across OS processes & restarts` (`217.5 ms`)
4. `PH-04: uploads scan entire text buffer, strip JPEG EXIF & PNG metadata, reject malformed images` (`112.8 ms`)
5. `PH-05: audit_events redacts embedded secrets, connection strings, Bearer tokens, and emails in free text` (`67.9 ms`)
6. `PH-06 & PH-07: AWS/Slack/URL secret scan, anon ADR filter, org-incident auth, dispute & input validation, webhook JSON/headers` (`237.9 ms`)

## Still Not Tested
- Live GitHub App webhook delivery & repository creation (external credentials required).
- Live AI HTTP provider calls (not implemented; offline deterministic fallback only).
- Symlink/junction creation attack on Windows (blocked by sandbox permission).
- Browser visual & screen-reader accessibility audit.
- Multi-hour stress/load & mid-backup `SIGKILL` recovery.

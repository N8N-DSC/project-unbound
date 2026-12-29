# Security Policy — N8N-DSC / PROJECT: UNBOUND

## Supported Versions

| Component | Status |
| --- | --- |
| `project-unbound` (`main` branch, Cloudflare Workers + D1) | Pre-launch (Gate 0 `OPEN`) |
| Local Node.js 24 + SQLite compatibility layer (`src/`) | Pre-launch |

## Reporting a Vulnerability

**Do NOT open a public GitHub issue for security vulnerabilities, credential leaks, or privacy exposures.**

Report privately to:
- **Email:** `n8ndatasciencecommunityevents@gmail.com`
- **Subject:** `[SECURITY] PROJECT: UNBOUND — <short summary>`

Include:
1. Affected component / endpoint / commit SHA
2. Minimal reproduction steps (avoid testing against third-party data or causing DoS)
3. Potential impact (auth bypass, privilege escalation, secret leakage, PII exposure, etc.)

Please allow reasonable time for triage and coordinated remediation before public disclosure. *Note: named Security Maintainer and Incident Commander appointments remain pending under Gate 0 (`G0-H2` / `GAP-004`).*

## Security Design Baseline

- **Zero secrets in Git:** `.env*`, `*.pem`, `*.enc`, and database files are gitignored and scanned by `npm run quality`.
- **GitHub App least privilege:** Short-lived installation tokens only; signed webhook verification (`X-Hub-Signature-256` HMAC-SHA-256 + delivery deduplication).
- **Zero-trust AI:** Optional AI adapters are strictly advisory-only (`AI_ADVISORY` can never approve PRs, merge code, grant roles, or alter governance).
- **Uploads disabled:** `UPLOADS_ENABLED=false` is enforced until a secure, card-free storage backend is approved (`GAP-009`).
- **Append-only audit trail:** `audit_events` rejects updates/deletes via database trigger.
- **Passwords & sessions:** Versioned password hashes (`scrypt` on Node, `PBKDF2-SHA-256` 100k on Workers), HMAC-signed tokens with `token_version` revocation, and passwordless SHA-256 magic-link support.

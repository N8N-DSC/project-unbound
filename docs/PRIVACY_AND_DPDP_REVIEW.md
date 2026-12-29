# PRIVACY & INDIAN DPDP ACT REVIEW DRAFT — PROJECT: UNBOUND

> **Status:** **`DRAFT — NOT LEGAL ADVICE`**. Requires qualified review and appointment of a named Privacy / Grievance Owner (`G0-H2`, `G0-H3`, `GAP-005`) before collecting real personal data publicly.

**Organisation:** N8N-DSC | **Contact / Grievance Mailbox:** `n8ndatasciencecommunityevents@gmail.com` (volunteer best-effort; named Grievance Officer pending appointment).

## 1. Data Collected by the Live Platform
| Data Category | Exact Fields / Tables | Purpose |
|---|---|---|
| Account & Auth | `email`, `email_verified`, `password_hash` (`PBKDF2-SHA-256` on Workers / `scrypt` on Node), `token_version` (`users`) | Authentication, account security, session revocation |
| Verification / Reset | SHA-256 hash **only** of one-time tokens + expiry (`auth_tokens`) | Email verification & password reset (raw tokens never stored) |
| Profile | `display_name`, `bio`, `interests_json`, `skills_json`, `timezone`, `public_profile` (`contributor_profiles`) | Voluntary contributor collaboration |
| External Identity | GitHub numeric `external_id`, `username` (`external_identities`, optional) | Verified GitHub account linking (never matched by name alone) |
| Participation & Governance | Memberships, scoped roles, issues, claims, contributions, disputes, showcase submissions, proposals, votes | Ecosystem coordination & attribution recognition |
| Operational & Security | Redacted `audit_events`, IP-hashed/keyed `rate_limit_buckets` (short window), `notification_deliveries`, `usage_records` | Abuse prevention, security audit, free-tier quota tracking |
| File Uploads | **Disabled** (`UPLOADS_ENABLED=false`) on live Cloudflare deployment | Not collected until secure, card-free storage is approved (`GAP-009`) |

## 2. Third-Party Processors (₹0/month Free Tiers)
- **Cloudflare (Workers + D1, APAC/SIN region):** hosting, database storage, TLS, edge routing.
- **Brevo (Transactional Email HTTP v3 API):** sending verification and password-reset emails only (no marketing lists).
- **GitHub (N8N-DSC Org + Actions + OAuth):** source code, webhooks, optional OAuth identity verification, daily encrypted D1 backup artifacts (`AES-256-GCM`).
- **AI Providers:** **disabled by default** (`AI_ENABLED=false`); no user data sent to AI providers.

## 3. Consent, Retention, Deletion & Minors
- **Separate consent notice needed:** university email verification alone does **not** constitute consent for every purpose. Add an explicit affirmative notice before public launch.
- **Minors (under 18):** DPDP Act requires verifiable parental/guardian consent rules where applicable — decide minimum age / parental-consent process during legal review before opening public registration.
- **Account deletion vs. attribution history:** removing personal identifiers (`email`, `display_name`, `bio`) while pseudonymising historical attribution (`contributions` ledger / Git commits) requires legal sign-off. Note: external Git commit history cannot always be rewritten silently.
- **Backups:** encrypted D1 snapshots retain data for up to 90 days in GitHub Actions artifacts (`d1-backup-and-health.yml`); D1 Time Travel retains 7 days automatically.
- **Breach response:** follow incident state machine (`DETECTED → ... → RESOLVED`), rotate compromised keys, preserve evidence, and notify affected users / authorities as required by law in force at launch.

## 4. Open Questions for Qualified Reviewer (`G0-H3`)
1. Confirm exact DPDP Act rules and commencement provisions in force at launch date.
2. Confirm whether participants under 18 are eligible and, if so, the verifiable parental-consent workflow.
3. Approve final privacy notice wording, retention windows, deletion/pseudonymisation SLA, and cross-border processor disclosures (Cloudflare / Brevo / GitHub).
4. Appoint a named Grievance / Privacy Officer (`G0-H2`).

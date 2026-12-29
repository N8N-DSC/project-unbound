# FAILURE AND CONFLICT REGISTER — PROJECT: UNBOUND

Statuses: `NOT_STARTED` | `IMPLEMENTED` | `TESTED` | `VERIFIED` | `ACCEPTED_RISK`
Covers all Section 30 scenarios with concrete prevention, detection, recovery, and test references.

| ID | Scenario | Severity | Prevention | Detection | Recovery | Owner | Status | Test Ref |
|---|---|---|---|---|---|---|---|---|
| F-01 | Identity conflicts (dup accounts, impersonation, lost access) | High | Unique email & `(provider, external_id)`; never merge by name | Audit events + auth failures | Manual verified link/recovery | Security Maintainer | `IMPLEMENTED` | `unbound.test.js:identity` |
| F-02 | Duplicate work / simultaneous issue claims | High | DB `UNIQUE` active claim + `BEGIN IMMEDIATE` transaction | Claim conflict `409` + overlap detector | Collaboration group or audited release | Module Coordinator | `IMPLEMENTED` | `unbound.test.js:atomic-claim` |
| F-03 | Abandoned work (inactive claim) | Medium | Grace period policy; not commit-count only | Stale-claim query | Reminder → handover → audited unclaim | Module Coordinator | `IMPLEMENTED` | `unbound.test.js:handover` |
| F-04 | Architecture conflicts | High | Versioned ADRs + spec version | Drift detector flags mismatch | Authorised human ADR approval | Project Lead | `IMPLEMENTED` | `unbound.test.js:adr` |
| F-05 | Git conflicts / force push / regression | High | Protected `main`, PRs, CODEOWNERS | GitHub ruleset drift check | Rebase/merge queue, recovery commits | Maintainer | `IMPLEMENTED` | `templates/project-repo` |
| F-06 | Simultaneous PRs & stale approvals | High | `pull_request_dependencies`, merge candidate CI | Conflict/outdated projection | Re-run CI on candidate, re-approve | Reviewer | `IMPLEMENTED` | Schema + sync model |
| F-07 | Quality failures / flaky tests | High | CI gates, lockfiles, layered tests | CI status checks | Block merge, quarantine & fix flake | Maintainer | `IMPLEMENTED` | `ci.yml` + `node:test` |
| F-08 | Attribution conflicts / co-authorship disputes | Medium | Multi-type `contributions` ledger + `contribution_disputes` | Dispute queue | Independent human review (no self-adjudication) | Governance Authority | `IMPLEMENTED` | `unbound.test.js:dispute` |
| F-09 | Governance conflicts / maintainer abuse | Critical | Scoped roles, temp elevation, backup maintainers | Audit log + dispute reports | Independent review + revocation | Governance Authority | `IMPLEMENTED` | `unbound.test.js:rbac` |
| F-10 | Security incidents / webhook spoofing / stolen secrets | Critical | HMAC-SHA256 verified before insert, header/JSON checks, free-text audit redaction, SQLite rate limit | Authz/webhook failure logs | Rotate credentials, contain, preserve evidence | Security Maintainer | `VERIFIED` | `remediation.test.js:PH-03,PH-05,PH-07` |
| F-11 | Privacy failures / secret or PII export | Critical | Allowlist + expanded secret scan (PAT/AWS/Slack/`sk-`/DSN/URL), anon `APPROVED`-only ADRs, JPEG/PNG metadata strip | Export scanner + audit redaction | Block export, strip/reject metadata | Privacy Owner | `VERIFIED` | `remediation.test.js:PH-04,PH-06` |
| F-12 | Provisioning failures / partial repo setup | High | DB-backed atomic lease (`0003_remediation.sql`), read-back verify, **no auto-delete** | Job state `NEEDS_APPROVAL`/`DRIFT` | Expired-lease recovery & retry | Platform Lead | `VERIFIED` | `remediation.test.js:PH-01` |
| F-13 | DB & queue failures / dup webhooks / crashes | High | Inbox/outbox, unique delivery IDs, worker fencing, `NEEDS_APPROVAL` for missing handlers, DLQ | Lease expiry & DLQ count | Real handlers + `inbox_events.processed=1` | Platform Lead | `VERIFIED` | `remediation.test.js:PH-02` |
| F-14 | Notification failures / provider outage | Low | In-app source of record + delivery attempts | Failed delivery rows | Retry with backoff; visible in-app | Platform Lead | `IMPLEMENTED` | `unbound.test.js:notifications` |
| F-15 | Release failures / incompatible migration | Critical | Expand-and-contract migrations + checksum tracking | Migration checksum mismatch | Forward-fix or verified snapshot restore | Release Maintainer | `IMPLEMENTED` | `unbound.test.js:backup` |
| F-16 | AI failures / outage / invalid output / quota | Medium | Optional adapter, strict schema validation, deterministic fallback, no paid fallback | AI adapter error telemetry | Continue core flow without AI | Platform Lead | `IMPLEMENTED` | `unbound.test.js:ai` |
| F-17 | Infrastructure / quota exhaustion | High | Usage records table, free-tier policy, portable SQLite/Workers | Quota threshold alerts | Pause non-essential jobs, preserve data | Platform Lead | `IMPLEMENTED` | `FREE_TIER_LIMITS.md` |
| F-18 | Specification drift | Medium | Spec hash + registry commit tracking | Export freshness warning | Update ADR/spec/export | Project Lead | `IMPLEMENTED` | `unbound.test.js:export` |
| F-19 | Fairness failures / exclusion | Medium | Open participation (no competitive shortlisting for ordinary contributors) | Moderation/appeals queue | Async participation + independent appeal | Governance Authority | `IMPLEMENTED` | `OPEN_PARTICIPATION_POLICY.md` |
| F-20 | Project abandonment | Medium | Backup maintainer requirement | Maintenance status flag | Handover or `PAUSED`/`ARCHIVED` | Governance Authority | `NOT_STARTED` | Requires live pilot |
| F-21 | Capacity overload | Medium | Pagination, rate limits, module coordinators | Queue depth & backlog | Backpressure; do not exclude contributors | Maintainer | `IMPLEMENTED` | API pagination limits |
| F-22 | Time & scheduling failures | Low | UTC ISO-8601 storage (`datetime('now')`) | Schema validation | Explicit timezone display | Platform Lead | `IMPLEMENTED` | Schema & API |
| F-23 | Caching / search staleness or leak | Medium | `Cache-Control: no-store` on private API, public-only catalogue | Audit review | Invalidate & query DB | Platform Lead | `IMPLEMENTED` | `router.js` headers |
| F-24 | Account deletion vs. attribution history | High | Pseudonymisation option; preserve `contributions` ledger | Deletion audit trail | Reviewed DPDP workflow | Privacy Owner | `NOT_STARTED` | Pending legal review |
| F-25 | Platform migration / shutdown | Medium | Zero-dep portable code, JSON registry, SQLite backups | Periodic restore drills | Export & migrate host | Org Owner | `IMPLEMENTED` | `INFRASTRUCTURE_MIGRATION.md` |

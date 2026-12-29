# GOVERNANCE, OPEN PARTICIPATION, PRIVACY, IP & OPERATIONS SUMMARY

## Open Participation Policy
- Ordinary contribution requires **no competitive shortlisting**. Eligible contributors register, join one or more projects, read specs, claim open issues, collaborate, and submit PRs.
- Scoped privileged roles (Module Coordinator, Reviewer, Project Lead, Maintainer, Org Admin) are separate and earned/appointed transparently.

## Responsibility Matrix (Pending Named Appointees — GAP-004)
- Routine task coordination: Module Coordinator (R) / Project Lead (A)
- Architecture review: Technical Reviewers (R) / Project Lead (A)
- Code integration: Reviewer/Maintainer (R) / Designated Maintainer (A)
- Repository security: Security Maintainer (R) / Authorised Org Owner (A)
- Release: Release Maintainer (R) / Authorised Project Maintainer (A)
- Privacy & DPDP: Designated Privacy Owner (R) / Authorised Community Body (A)
- Dispute adjudication: Independent Reviewer (R) / Governance Authority (A) — **involved parties cannot self-adjudicate**
- Incident response: Incident Responder (R) / Incident Commander (A)

## Privacy & Legal Compliance Register (Status: Pre-Review)
- Applicable Indian law (Digital Personal Data Protection Act and rules/commencement provisions in force at launch) **must be reviewed by counsel before public collection of personal data**.
- University email verification alone does **not** establish consent for every processing purpose.
- Minors policy, grievance officer contact (`n8ndatasciencecommunityevents@gmail.com` placeholder pending appointment), data retention/deletion vs. Git attribution pseudonymisation, and third-party processor transfers remain `OPEN` (GAP-005).

## IP & Licensing Policy (Technically Configured — Pending Human Confirmation `G0-H4` / `GAP-006`)
- Selected licence: **MIT License** (`SPDX-License-Identifier: MIT`, [`LICENSE`](../LICENSE)) for eligible project code, paired with **Developer Certificate of Origin Version 1.1** ([`DCO`](../DCO)).
- Contributors retain ownership of their original submitted work unless a separate valid written agreement provides otherwise; submission does not transfer ownership silently.
- N8N-DSC acts as ecosystem steward; brand names, logos, and seals are protected separately from MIT.
- Dataset provenance, third-party licences, and AI-assisted contribution disclosures are required before merge or release.
- See [`LICENSING_AND_COPYRIGHT.md`](LICENSING_AND_COPYRIGHT.md), [`DCO_CONTRIBUTION_PROCESS.md`](DCO_CONTRIBUTION_PROCESS.md), and [`INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md`](INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md).

## Incident Response & Disaster Recovery
- Incident states: `DETECTED -> TRIAGED -> CONTAINED -> INVESTIGATING -> RESOLVING -> VERIFYING -> RESOLVED | REOPENED | FALSE_POSITIVE`.
- Target local backup: SHA-256 checksummed SQLite snapshot with **tested restore verification** (`src/modules/backup.js`).
- Proposed RPO/RTO (verify once hosted): RPO <= 24h (DB snapshot) / <= 0h for code on GitHub; RTO <= 4h.
- Support expectations: Best-effort community volunteer support via `n8ndatasciencecommunityevents@gmail.com`; **no 24/7 SLA claimed**.

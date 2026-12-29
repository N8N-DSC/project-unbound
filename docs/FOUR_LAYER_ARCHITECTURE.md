# Four-Layer Platform Architecture — PROJECT: UNBOUND

**Organisation:** `N8N-DSC` | **Tagline:** *Build beyond the obvious.*
**Target Operating Cost:** ₹0/month (no mandatory payment card, no auto-billing, no personal-PC runtime dependency).

## 1. Architecture Evolution (ADR History)

Both architecture decisions are preserved in full:
- **ADR-0001** ([docs/ARCHITECTURE_DECISIONS.md](ARCHITECTURE_DECISIONS.md)) — Established the zero-dependency **Node.js 24 + SQLite** local runtime (`src/`, `db/migrations/`). Still maintained for local development, offline testing, and deterministic CI.
- **ADR-0002** ([docs/ADR-0002_CLOUDFLARE_MIGRATION_DESIGN.md](ADR-0002_CLOUDFLARE_MIGRATION_DESIGN.md)) — Selected **Cloudflare Workers + D1 (`APAC/SIN`) + Workers Static Assets + Cron Triggers** for independent, always-on cloud execution without relying on any contributor's PC.

## 2. Four-Layer Architecture

```mermaid
flowchart TB
  subgraph L1["Layer 1 — Public Discovery"]
    A1["catalogue/ (GitHub Pages static HTML/JSON/MD)"]
    A2["/api/public/catalogue.json · roadmap.json · activity.json · showcase.json"]
    A3["Agent Context Exports (34 files: 17 MD + 17 JSON)"]
  end

  subgraph L2["Layer 2 — Contributor & Collaboration"]
    B1["Auth: PBKDF2-SHA-256 (v2) / scrypt (v1) + Magic Link + GitHub OAuth"]
    B2["Contributor Portal (public/) — Profiles, Join/Leave, Claims, Deps"]
    B3["PR Lifecycle, Reviews & Merge Eligibility Engine"]
    B4["Independent Showcase, Idea Pitching & Non-Binding Voting"]
    B5["Multi-Kind Contribution Ledger & Independent Disputes"]
  end

  subgraph L3["Layer 3 — Control Plane & Orchestration"]
    C1["Canonical Registry (registry/projects.json + 17 v1.0.0 specs)"]
    C2["Durable Cron (*/15 * * * *) + Outbox/Inbox/DLQ"]
    C3["Scoped RBAC, Rate Limits, Quota Shedding & Append-Only Audit"]
    C4["Optional Advisory-Only AI Adapters (disabled by default)"]
    C5["Incident Management & Encrypted Backup/Restore"]
  end

  subgraph L4["Layer 4 — GitHub & Project Execution"]
    D1["GitHub App: n8n-dsc-unbound-bot (minimal perms, HMAC webhooks)"]
    D2["Gated Repository Provisioning Saga (0/17 repos created)"]
    D3["Standard Template (templates/project-repo/) & CI Checks"]
    D4["GitHub Actions: 6h Health Check + Daily Encrypted D1 Export"]
  end

  L1 --> L3
  L2 --> L3
  L3 --> L4
```

## 3. Component Boundaries & Source-of-Truth Matrix

A synchronised copy is always a projection — never a competing authority.

| Data Domain | Authoritative Source | Projection / Sync Notes |
| --- | --- | --- |
| Source code, branches, commits | GitHub | Never overwritten by platform DB |
| Pull requests, reviews, CI, releases | GitHub | Mirrored via signed webhooks + reconciliation |
| Actual repo permissions | GitHub | Platform grants never auto-escalate org perms |
| Accounts, profiles, internal memberships | Platform DB (D1 / SQLite) | `users`, `contributor_profiles`, `project_memberships`, `project_role_grants` |
| Governance decisions & voting | Platform DB (D1 / SQLite) | Non-binding votes + audited human decisions |
| Public project catalogue | `registry/projects.json` | Validated by JSON checks; builds `catalogue/` |
| Project specifications | `specs/*.md` (versioned) | Hashed into `project_spec_versions` |
| Background job, audit & incident history | Platform DB (D1 / SQLite) | `audit_events` protected by append-only SQL trigger |
| Deployment health | Deployment environment | Probed by 6h GitHub Actions workflow |

## 4. Database Entity-Relationship Overview (All 48 Tables)

Every table below exists identically in `db/migrations/*.sql` (Node/SQLite) and `cloudflare/schema-d1.sql` (Cloudflare D1).

```mermaid
erDiagram
  users ||--o| contributor_profiles : "has"
  users ||--o{ external_identities : "links"
  users ||--o{ auth_tokens : "redeems"
  users ||--o{ magic_link_tokens : "signs_in_with"
  users ||--o{ project_memberships : "joins"
  users ||--o{ project_role_grants : "holds"
  users ||--o{ notifications : "receives"
  notifications ||--o{ notification_deliveries : "tracks"

  projects ||--o{ project_spec_versions : "versions"
  projects ||--o{ project_modules : "defines"
  project_modules ||--o{ module_ownership : "assigned"
  projects ||--o{ project_memberships : "admits"
  projects ||--o{ issues : "tracks"
  projects ||--o{ architecture_decisions : "records"
  projects ||--o{ pull_requests : "receives"
  projects ||--o{ contributions : "credits"
  projects ||--o{ contribution_outcomes : "logs"
  projects ||--o{ contribution_disputes : "handles"
  projects ||--o{ releases : "ships"
  releases ||--o{ deployments : "deploys"
  projects ||--o{ dataset_records : "catalogues"
  projects ||--o{ model_evaluations : "benchmarks"
  projects ||--o{ context_exports : "exports"
  projects ||--o{ repository_integrations : "binds"
  repository_integrations ||--o{ repository_permissions : "syncs"
  projects ||--o{ file_uploads : "quarantines"
  projects ||--o{ incidents : "logs"
  incidents ||--o{ incident_events : "records"
  projects ||--o{ governance_decisions : "governs"

  issues ||--o{ issue_claims : "claimed_by"
  issues ||--o{ issue_collaborators : "shared_with"
  issues ||--o{ issue_dependencies : "depends_on"
  pull_requests ||--o{ pull_request_reviews : "reviewed_by"
  pull_requests ||--o{ pull_request_dependencies : "depends_on"

  users ||--o{ project_showcase : "submits"
  users ||--o{ community_proposals : "authors"
  community_proposals ||--o{ proposal_votes : "receives"

  automation_jobs ||--o{ automation_job_attempts : "attempts"
  webhook_deliveries ||--o{ inbox_events : "deduplicates"
```

Standalone operational/control tables (making **48 tables total**):
- `schema_migrations`, `outbox_events`, `audit_events` (append-only trigger), `usage_records` (free-tier quota ledger), `rate_limit_buckets`, `scheduled_runs` (idempotent cron execution tracker).

## 5. GitHub Organisation Team Hierarchy (Target)

| Team / Role | Scope | Permissions | Notes |
| --- | --- | --- | --- |
| `@N8N-DSC/org-admins` | Organisation | Admin / secrets / workflow approval | 2FA + offline recovery codes (`G0-H1`) |
| `@N8N-DSC/maintainers` | Cross-repo triage | Maintain / review / incident response | No billing or org-ownership rights |
| `@N8N-DSC/security` | Security-sensitive paths | Review `CODEOWNERS` security paths | Mandatory for auth/RBAC/migrations |
| `@N8N-DSC/project-leads` | Single assigned project | Lead that project only | Never inherits org-wide admin |
| `@N8N-DSC/contributors` | Public / opted-in repos | Read / PR from forks or feature branches | Never push directly to `main` |

*Actual named human appointments for Pilot Lead, Backup Maintainer, Security Maintainer, Privacy Owner, and Incident Commander remain pending under Gate 0 (`G0-H2` / `GAP-004`).*

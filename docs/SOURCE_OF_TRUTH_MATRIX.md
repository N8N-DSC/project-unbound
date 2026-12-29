# SOURCE OF TRUTH MATRIX

| Data Domain | Authoritative Source | Projection / Cache | Conflict Rule |
|---|---|---|---|
| Source code, branches, commits | GitHub | Platform DB metadata | GitHub wins; stale cache never overwrites newer SHA |
| Pull requests, reviews, CI, releases | GitHub | `pull_requests`, `pull_request_reviews`, `releases` | GitHub wins; track `last_synced_version` & `sync_status` |
| Actual repository permissions | GitHub | `repository_permissions` | GitHub wins; reconciler flags drift |
| Contributor accounts & profiles | Platform DB | None | Platform DB wins |
| Internal memberships & scoped roles | Platform DB | GitHub team mapping (derived) | Platform DB wins; approval required for destructive sync |
| Governance decisions & disputes | Platform DB + approved records | Public summary | Platform DB wins |
| Public project catalogue | Version-controlled `registry/projects.json` | DB `projects` table | Registry wins; drift check fails build on mismatch |
| Project specification | Approved versioned `specs/*.md` | Context export | Spec wins; exports carry `spec_hash` & staleness warnings |
| Deployment health | Deployment environment | `deployments` table | Environment probe wins |
| Background jobs, audit, incidents | Platform DB | Dashboards/alerts | Append-only DB wins |

Every external projection record retains: `id` (internal stable ID), `external_id`, `provider`, `last_synced_version`, `last_synced_at`, `sync_status`, `last_error`, `reconciliation_status`.

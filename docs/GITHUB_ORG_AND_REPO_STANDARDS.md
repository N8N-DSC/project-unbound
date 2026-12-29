# GitHub Organisation & Repository Standards — N8N-DSC

This document defines the canonical GitHub establishment baseline for **N8N-DSC / PROJECT: UNBOUND** without creating premature repositories or modifying personal Git settings.

## 1. Organisation Presentation

- **Source-of-truth profile bundle:** [`org-profile/profile/`](../org-profile/profile/) containing `README.md` and self-contained monochrome SVG assets under `assets/`.
- **GitHub publication target:** `https://github.com/N8N-DSC/.github` → `profile/README.md` + `profile/assets/*.svg` *(currently `404` / not created yet — awaiting explicit authorisation before creating the public `.github` repository).*
- **Sync policy:** Never edit `N8N-DSC/.github/profile/` in isolation. Edit `org-profile/profile/` in `project-unbound` first, run `node --test tests/org-profile.test.js`, then copy/publish the entire `profile/` folder together so relative `./assets/*.svg` paths stay valid even while `project-unbound` is private.
- **Existing community website:** https://n8n-ds-community.netlify.app/ remains **untouched**.
- **Master repository topics (recommended):** `project-unbound`, `n8n-dsc`, `cloudflare-workers`, `d1`, `sqlite`, `open-source`, `automation`, `governance`, `zero-cost`.
- **Master repository description:** *PROJECT: UNBOUND — Build beyond the obvious. N8N-DSC open, automation-first, ₹0/month multi-project engineering ecosystem (17 registered projects, Cloudflare Workers + D1).*

## 2. GitHub App Least-Privilege Configuration (`n8n-dsc-unbound-bot`)

| Setting | Configured Value |
| --- | --- |
| App ID | `6446300` |
| Installation ID | `198899153` |
| Authentication | Short-lived RS256 JWT → 1h installation token (never long-lived PATs) |
| Webhook URL | `https://project-unbound.project-unbound.workers.dev/api/webhooks/github` |
| Webhook Security | `X-Hub-Signature-256` HMAC-SHA-256 + `delivery_id` deduplication |
| Workflows Permission | **Intentionally NOT granted** to the bot (prevents automated CI/backup workflow tampering) |

## 3. Repository Standards (Master & Provisioned Repos)

Every repository follows this baseline (instantiated for future projects from `templates/project-repo/`):

- `.github/CODEOWNERS` — Elevated review on security, auth, RBAC, DB migrations, registry, specs, and governance docs.
- `.github/ISSUE_TEMPLATE/` — `task.md`, `bug_report.md`, `proposal.md`.
- `.github/pull_request_template.md` — Linked issue, verification checklist, zero-cost/AI/DCO checks.
- `SECURITY.md` — Private reporting (`n8ndatasciencecommunityevents@gmail.com`), zero-secret & upload policy.
- `CODE_OF_CONDUCT.md` — Independent dispute handling, multi-kind credit, anti-abuse fairness.
- `CONTRIBUTING.md` — DCO v1.1 (`git commit -s`), third-party & AI policies, 12 contribution categories.
- `DCO` — Official verbatim Developer Certificate of Origin Version 1.1.
- `LICENSE` — Standard unmodified MIT License (`SPDX-License-Identifier: MIT`; rights-holder confirmation pending `G0-H4`).
- `.github/workflows/ci.yml` — Registry, syntax, licence/DCO consistency, working-tree + history secret scan, catalogue freshness, and unit tests.
- `.github/workflows/dco.yml` — Repository-owned PR DCO v1.1 enforcement (₹0/month; zero extra third-party app risk).
- `.github/social-preview.svg` — Monochrome `1280×640` source artwork (export to PNG & upload via Settings → Social preview).
- `.gitignore` — Excludes `.env*` (except `*.example`), `*.pem`, `*.enc`, `data/*.db`, secrets.

## 4. Branch Protection & Merge Safeguards

Recommended ruleset on `main` *(currently blocked with `HTTP 403` on GitHub Free while private; activate immediately upon authorised public release)*:
1. Require pull request before merging (no direct pushes by contributors).
2. Require at least **1 independent human approval** (`AI_ADVISORY` never qualifies).
3. Dismiss stale approvals on new commits (`head_sha` mismatch).
4. Require status checks (`ci`, `dco`) to pass on the merge candidate.
5. Require conversation resolution and block force pushes / branch deletion.
6. Restrict `.github/workflows/*` changes to `@N8N-DSC` organisation owners (enforced by bot permission boundary as well).

## 5. Gated Repository Provisioning Sequence (0 of 17 Created)

No individual project repository may be created until:
1. Project `spec_version` `1.0.0` is formally `APPROVED` in `project_spec_versions`.
2. Project Lead and Backup Maintainer are named (Gate 0 `G0-H2`).
3. Gate 0 is closed by N8N-DSC.
4. Provisioning saga executes idempotently from `templates/project-repo/`, applies branch rulesets, labels, `CODEOWNERS`, reads back state to verify, and updates `registry/projects.json`.
5. **Never** delete a repository automatically as a rollback mechanism.

## 6. Independent Cloud Automation (`.github/workflows/d1-backup-and-health.yml`)

- Runs on GitHub-hosted runners independently of any personal PC.
- **Health check (every 6h):** Probes `/api/health` on `UNBOUND_PUBLIC_URL`.
- **Encrypted D1 backup (daily):** Exports remote D1 via `wrangler d1 export`, encrypts with `AES-256-GCM` (`UNBOUND_BACKUP_PASSPHRASE`), decrypts into a fresh SQLite DB, runs `PRAGMA integrity_check`, retains encrypted artifact for 90 days.

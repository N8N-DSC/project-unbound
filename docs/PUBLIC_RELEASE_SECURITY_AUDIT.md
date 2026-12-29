# Public Release Security Audit — PROJECT: UNBOUND

**Audit Date:** 2026-12-30 (IST)
**Scope:** Full Git working tree, **all reachable Git history blobs (`353` blobs across `30` commits)**, tracked file paths, GitHub repository/app configuration, Actions workflows, generated catalogues, and documentation hygiene.
**Repository Visibility:** **`PRIVATE`** (unchanged — verified via `gh api repos/N8N-DSC/project-unbound`).
**Secrets Printed in This Report:** **None** (zero secret values logged or echoed).

---

## 1. Automated Scans Executed

| Scan | Command / Tool | Scope | Result |
| --- | --- | --- | --- |
| Working-tree secret & forbidden-file scan | `node scripts/scan-secrets.js` | `234` tracked files (`.env*`, `*.pem`, `*.key`, `*.enc`, `*.db`, `*.sqlite`, `backups/`, tokens, keys, JWTs, DB URLs) | **PASS — 0 findings** |
| Full Git history secret & forbidden-file scan | `node scripts/scan-secrets.js --history` | `353` historical blobs across all `30` commits (single-batch `git cat-file --batch`) | **PASS — 0 findings** |
| Runtime JS syntax & secret check | `npm run quality` | `17` projects, `45` JS files | **PASS** |
| Tracked sensitive filename check | `git ls-files` + `git rev-list --objects --all` | Full tree + full history | **PASS** — only `*.example` templates, backup scripts, and backup workflow exist |
| Git LFS / Tags / Releases check | `Test-Path .git/lfs`, `git tag -l` | Repository metadata | **PASS** — no LFS objects, no tags |
| Third-party npm dependencies | `package.json` inspection | Runtime + dev deps | **PASS** — `0` runtime deps, `0` dev deps |
| Live GitHub App installation audit | `gh api orgs/N8N-DSC/installations` | Org-wide installed apps | **1 app:** `n8n-dsc-unbound-bot` (no `workflows: write` grant; no external DCO app installed) |
| Live GitHub repo visibility & rulesets | `gh api repos/N8N-DSC/project-unbound` | Repo settings | `private: true`, `license: MIT`, `topics: []`, rulesets blocked (`403` GitHub Free on private repos) |

> **Local untracked files note (NOT in Git):** Local ignored files `.env`, `.env.pilot`, `data/*.db`, and `backups/*.{db,enc,json}` exist on the developer machine and are properly excluded by `.gitignore`. **Never force-add or upload them.**

### Note on Synthetic Scanner Exemptions
`scripts/scan-secrets.js` narrows exemptions strictly to:
- Test/audit fixture files (`tests/*.test.js`, `audit/post-hardening/run_security_audit.mjs`) that intentionally construct fake regex test inputs.
- Two documented prose literals in `audit/post-hardening/POST_HARDENING_SECURITY_AUDIT.md` (`AKIAIOSFODNN7EXAMPLE`, AWS's published documentation key, and `admin:supersecret@db.local`).
Real provider credentials (`xkeysib-`, `nvapi-`, live `ghp_`, PEM private keys, assigned env secrets, forbidden filenames) are **never** ignored in any file.

---

## 2. Findings & Remediation Register

| ID | Severity | Finding | Current Working Tree | Git History | Remediation |
| --- | --- | --- | --- | --- | --- |
| `SEC-PUB-01` | **MEDIUM** | Personal Gmail address (`mrityu...` redacted) and obsolete personal Cloudflare Worker/D1 identifiers appeared in `docs/ADR-0002_CLOUDFLARE_MIGRATION_DESIGN.md`, `docs/LAUNCH_GATE_STATUS.md`, and `docs/FINAL_UNBOUND_IMPLEMENTATION_REPORT.md` | **FIXED** (redacted in working tree) | Present in earlier commits (history **not** rewritten per policy) | Confirm deletion of obsolete personal Worker/D1; decide before public release whether historical commit redaction is warranted (requires separate explicit authorisation) |
| `SEC-PUB-02` | **MEDIUM** | Local Windows username path (`C:\Users\<user>\.n8n-dsc-secrets\...` and workspace root) appeared in `docs/GATE0_CLOSURE_REPORT.md`, `docs/ENVIRONMENT_AUDIT.md`, `docs/INTERNAL_VALIDATION_REPORT.md`, `docs/PHASE11_CONTROLLED_INTERNAL_PILOT.md`, `audit/post-remediation/POST_REMEDIATION_SECURITY_AUDIT.md`, and `audit/post-hardening/*.mjs` | **FIXED** (replaced with `<LOCAL_SECRETS_DIR>`, `<WORKSPACE_PARENT>`, `<USER_SCOOP_SHIMS>`, and portable `path.resolve(import.meta.dirname, '..', '..')`) | Present in earlier commits | History intentionally preserved untouched; note during final pre-publication review |
| `SEC-PUB-03` | **LOW** | Operational identifiers (`App ID`, `Installation ID`, Cloudflare account ID, D1 database UUID) appear in `cloudflare/wrangler.toml` and operational docs. These are **not secrets** (they cannot authenticate without private keys/tokens), though exposing Cloudflare account/DB IDs publicly is unnecessary operational metadata. | **Documented (classified below)** | Same | Decide during final human review whether to keep or move operational deployment docs/UUIDs to a private ops doc before switching visibility to public |
| `SEC-PUB-04` | **LOW** | `n8n-dsc-unbound-bot` has `repository_selection: "all"` and `administration: write` / `contents: write` / `issues: write` / `pull_requests: write`. | Expected for future gated repo provisioning | N/A | Keep private key strictly offline/in Worker secrets; confirm `workflows: write` remains **ungranted**; verify 2FA on `n8n-dsc-admin` (`G0-H1`) |
| `SEC-PUB-05` | **LOW** | GitHub Free plan blocks branch rulesets on private repos (`HTTP 403`). Direct pushes to `main` cannot currently be hard-blocked by rulesets while private. | **Partially mitigated** via `CODEOWNERS` + Actions CI/DCO workflows | N/A | Immediately upon any authorised public visibility change, activate branch ruleset on `main` requiring PR, 1 human approval, `ci`, and `dco` checks |
| `SEC-PUB-06` | **INFO** | Community mailbox `n8ndatasciencecommunityevents@gmail.com` is intentionally public across `SECURITY.md`, `CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`, `README.md`, and footer links. | Expected public contact | Same | Consider switching transactional email `EMAIL_FROM` to a custom domain with SPF/DKIM before broad public launch |
| `SEC-PUB-07` | **INFO** | Zero real API keys, tokens, private keys, encrypted backups, or `.db` files found in any of the `234` tracked files or `353` historical Git blobs. | **CLEAN** | **CLEAN** | Re-run `npm run scan:secrets:history` right before any authorised visibility change |

> **No secret rotation is triggered** by this audit because zero real secrets were found in Git history or the working tree. (Routine key hygiene and `G0-H1` 2FA confirmation still apply.)

---

## 3. Public / Private Information Classification

| Classification | Examples | Public Repository Allowed? |
| --- | --- | --- |
| **PUBLIC** | Source code (`src/`, `cloudflare/`, `public/`), `registry/`, `specs/`, `catalogue/`, `templates/`, `org-profile/`, `README.md`, `LICENSE`, `DCO`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, architecture docs, IP/DCO/licensing policies | **Yes** |
| **PUBLIC (NON-SECRET OPS)** | Live public URL (`workers.dev`), public community email (`n8ndatasciencecommunityevents@gmail.com`), security design baseline, honest Gate 0 status summaries (without personal paths/emails) | **Yes** (with review) |
| **RESTRICTED INTERNAL** | Cloudflare account ID / personal deploy notes, unpatched vulnerability reports, live incident logs, raw participant personal data, local filesystem paths, personal email addresses | **No** — keep out of public tree; redact before publication |
| **SECRET (NEVER IN GIT)** | `.env`, `.env.pilot`, `*.pem`, `*.key`, `*.enc`, `data/*.db`, `backups/`, `SESSION_SECRET`, `BREVO_API_KEY`, `CLOUDFLARE_API_TOKEN`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_CLIENT_SECRET`, `UNBOUND_BACKUP_PASSPHRASE` | **Strictly Prohibited** |

---

## 4. Workflow Security Audit

| Workflow | Trigger | Permissions | Third-Party Actions Pinned? | Notes |
| --- | --- | --- | --- | --- |
| `.github/workflows/ci.yml` | `push` / `pull_request` (`main`) | `contents: read` | Yes (`actions/checkout@11d5960a...`, `actions/setup-node@49933ea5...`) | `persist-credentials: false`, `fetch-depth: 0` for history scan; **not yet run remotely** |
| `.github/workflows/dco.yml` | `pull_request` (`opened`, `synchronize`, `reopened`, `edited`) | `contents: read`, `pull-requests: read` | Yes (`actions/checkout@11d5960a...`) | `persist-credentials: false`, `fetch-depth: 0`; **not yet run remotely** |
| `.github/workflows/d1-backup-and-health.yml` | `schedule` + `workflow_dispatch` | `contents: read` | Yes (`actions/checkout@11d5960a...`, `actions/upload-artifact@ea165f8d...`) | Verified green previously on `main` (`831ad39`) |

---

## 5. External Tool Note

Dedicated third-party CLI scanners (`gitleaks`, `trufflehog`) are **not installed** in this Windows environment; this audit used our repository-owned zero-dependency `scripts/scan-secrets.js` scanner across 100% of tracked files and reachable Git blobs. Running `gitleaks detect --source .` once prior to public release is recommended as a defense-in-depth second opinion.

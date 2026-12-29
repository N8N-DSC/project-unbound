# ENVIRONMENT AUDIT — PROJECT: UNBOUND

**Audit Date:** 2026-12-29 (IST, UTC+05:30)
**Organisation:** N8N-DSC
**Community Email:** `n8ndatasciencecommunityevents@gmail.com`
**Existing Community Website (Untouched):** `https://n8n-dsc-netlify.app/`

This document separates **verified facts**, **unverified/blocked external state**, and **assumptions/recommendations**. No global settings or existing community websites were modified.

---

## 1. Verified Facts (Local Machine Inspection)

| Item | Status | Verified Value |
|---|---|---|
| OS | Verified | Windows (PowerShell 5.1 shell environment) |
| Active Workspace | Verified | None configured; default project root is `C:\Users\Mrityunjai\.gemini\antigravity\scratch` |
| Existing N8N-DSC Site | Verified (Read-Only) | `C:\Users\Mrityunjai\.gemini\antigravity\scratch\n8n-community-os` (contains `index.html`, `netlify.toml`, `.netlify/`, `assets/`, `DESIGN.md`). **Left completely untouched.** |
| Existing Brand Assets | Verified (Read-Only) | `n8n-community-os/assets/` contains `logo-primary.svg`, `logo-icon.svg`, `logo-one-color.svg`, `logo-on-dark.svg`, `logo-horizontal.svg`, `community-logo.png`, monochrome seals, and event logos. |
| Git | Verified | `F:\Git\cmd\git.exe` (`git version 2.53.0.windows.1`) |
| Global Git Identity | Verified (Read-Only, Unchanged) | Global config points to a personal name/email. **Not modified.** Local repo uses `--local` config (`N8N-DSC` / `n8ndatasciencecommunityevents@gmail.com`). |
| Node.js | Verified | `C:\Program Files\nodejs\node.exe` (`v24.12.0`). Built-in `node:sqlite` (`DatabaseSync`), `node:test`, `node:crypto`, and `node:http` are available. |
| npm / npx | Verified | `11.4.0` |
| Python | Verified | `C:\Python314\python.exe` (`3.14.2`), built-in `sqlite3` `3.50.4`. |
| pnpm | Not Installed | `NOT_FOUND` |
| wrangler | Not Installed | `NOT_FOUND` |
| sqlite3 CLI | Not Installed | `NOT_FOUND` (Node `node:sqlite` and Python `sqlite3` cover local DB operations) |
| ruff / pytest | Not Installed | `NOT_FOUND` globally |
| GitHub CLI (`gh`) | Present, Blocked in Sandbox | `C:\Users\Mrityunjai\scoop\shims\gh.exe` (access to `AppData\Roaming\GitHub CLI\config.yml` denied in sandbox; auth state unverified) |
| Relevant Env Vars | Verified | No `GITHUB_*`, `CF_*`, `CLOUDFLARE_*`, `GEMINI_*`, `GROQ_*`, or `NVIDIA_*` API keys present in shell environment. |
| Duplicate Check | Verified | No existing `project-unbound` folder in `scratch/`. Created isolated `project-unbound/` directory. |

---

## 2. Unverified / External Blockers (Requires Human Confirmation or Access)

1. **GitHub Organisation & Permissions:** **VERIFIED (2026-12-29)** — Free organisation `https://github.com/N8N-DSC` created under dedicated separate account `n8n-dsc-admin`. Live read-only check via GitHub App confirms `totalCount: 0` repositories (zero duplicates).
2. **Community Email Verification on GitHub:** **VERIFIED (2026-12-29)** — `n8ndatasciencecommunityevents@gmail.com` is used on the dedicated `n8n-dsc-admin` account (never linked to personal account).
3. **GitHub App Availability:** **VERIFIED (2026-12-29)** — `n8n-dsc-unbound-bot` created (`App ID: 6446300`, `Installation ID: 198899153`, 8 minimal permissions, `129/137` left at `No access`). Private key stored **outside** repo at `C:\Users\Mrityunjai\.n8n-dsc-secrets\unbound-app.pem`; live RS256 JWT + short-lived installation token verified via `scripts/verify-github-app.js` (`connected: true`). Webhook remains disabled until a public HTTPS host is provisioned.
4. **Cloudflare Account & Limits:** No Cloudflare account, Wrangler auth, D1 database, Queues binding, or custom domain is connected. Note: Cloudflare Queues free-tier availability must be verified at provisioning time (historically Queues may require Workers Paid plan depending on current Cloudflare pricing — see `FREE_TIER_LIMITS.md` and `ARCHITECTURE_GAP_ANALYSIS.md`).
5. **AI Provider Keys:** No Gemini, Groq, Cloudflare Workers AI, or NVIDIA NIM keys are configured. Core platform runs with `AI_ENABLED=false`.
6. **Email Provider:** No transactional email API key is configured. Notifications persist in-app.
7. **Legal / DPDP Act Review:** No legal review or confirmed community entity/grievance officer appointment exists yet.
8. **Domain Availability:** Custom domain availability for PROJECT: UNBOUND is unverified.

---

## 3. Decisions Requiring Explicit N8N-DSC Authorisation

1. Confirm the authoritative GitHub organisation slug (`N8N-DSC` or exact existing org handle) and approve creating a **GitHub App** (minimal permissions) instead of a PAT.
2. Confirm verification status of `n8ndatasciencecommunityevents@gmail.com` on GitHub.
3. Confirm hosting target (Cloudflare Pages + Workers + D1 vs. GitHub Pages + portable Node/SQLite fallback) and verify current free-tier eligibility for **Cloudflare Queues** before provisioning.
4. Appoint actual named humans for: Organisation Admin, Security Maintainer, Privacy/Grievance Owner, Incident Commander, and Pilot Project Lead.
5. Approve which **1 pilot project** (recommended: `fine-print-assassin` — spec v1.0.0 drafted) activates first in Phase 10.
6. Approve IP/licensing model (MIT/Apache-2.0 for code, DCO vs. CLA for contributions).
7. Approve any external AI provider usage and confirm data-classification boundaries before enabling `AI_ENABLED=true`.
8. Confirm exact wording of student/contributor eligibility rules and minor-registration policy (DPDP Act parental consent considerations).

---

## 4. Assumptions & Recommendations

- **Assumed for local development only:** Single-node SQLite (`node:sqlite`) mirrors Cloudflare D1 SQL syntax cleanly so the entire backend, DB migrations, tests, and UI work offline at ₹0/month.
- **Recommended:** Keep zero npm runtime dependencies in the core control plane to eliminate supply-chain bloat and match Node 24 / Cloudflare Workers Fetch API portability.
- **Recommended:** Do not create 17 empty GitHub repositories. Keep all 17 projects in `registry/projects.json`; provision repositories only after approved activation + complete specification + assigned maintainers.

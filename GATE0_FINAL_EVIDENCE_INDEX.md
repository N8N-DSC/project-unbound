# GATE 0 FINAL EVIDENCE INDEX — PROJECT: UNBOUND

**Captured:** 2026-12-30 (IST) | **Commit Baseline:** `7078ab8ab7e083176a406071b8e6de39ae1d3161` + uncommitted Gate 0 & open-source readiness remediation changes.

---

## 1. Automated Command & Test Suite Evidence

| Ref | Check | Command Executed | Actual Result |
| --- | --- | --- | --- |
| `EV-01` | Registry validation | `npm run validate:registry` | **PASS** — `17 projects (v1.0.0, sha256:73fe70fadd95)` |
| `EV-02` | Syntax, spec-path & runtime secret check | `npm run quality` | **PASS** — `17 projects, 48 JS files syntax- & secret-checked` |
| `EV-03` | Licence, DCO v1.1 & metadata consistency | `npm run check:license` | **PASS** — MIT, contributor copyright notice, DCO v1.1, `package.json`, templates, docs, catalogues consistent |
| `EV-04` | Full working-tree & Git history secret scan | `npm run scan:secrets:history` | **PASS** — `234 tracked file(s), 353 historical blob(s) — 0 findings` |
| `EV-05` | Full Node.js automated test suite | `npm test` (`node --test tests/*.test.js`) | **PASS** — `50/50 pass, 0 fail, 0 skipped` (`3039.7 ms`); covers unit, API, auth/RBAC, concurrency, multi-process races, migrations, backup/restore, Brevo, GitHub App RS256, Worker parity/magic-link, merge-eligibility/`AI_ADVISORY`, `project-detail`, `org-profile`, licensing/DCO, secret scanner, SHA-pinned workflows, backup private-repo guard, fail-closed uploads, WebP provenance hash sync |
| `EV-06` | DCO CLI negative test (unsigned historical commits) | `node scripts/verify-dco.js --range 7078ab8~2..7078ab8 --ignore-merges` | **PASS (Expected FAIL exit `1`)** — flagged `83d89657` & `7078ab8a` with remediation steps |
| `EV-07` | Relative markdown link integrity | Node script checking 11 root/docs/template markdown files | **PASS** — `ALL_LOCAL_DOC_LINKS_OK (11 files checked)` |
| `EV-08` | Working-tree PII/local-path grep | `git grep -n -i -E "mrityunjai\|flux-mj\|f1cd2784\|n8n-dsc-secrets"` | **PASS** — exit `1` (`0` matches) |
| `EV-09` | Zero npm runtime/dev dependencies | `package.json` inspection | **PASS** — `dependencies: []`, `devDependencies: []`, `optionalDependencies: []` |

---

## 2. Live Browser E2E Evidence (`https://project-unbound.project-unbound.workers.dev`)

Executed via automated headless/DevTools Chrome session (strictly **read-only**, zero accounts created, zero mutations):

| Ref | View / Check | Result | Recorded Counts & Details |
| --- | --- | --- | --- |
| `EV-B1` | Home view | **PASS** | Hero `UNBOUND_` / `"Build beyond the obvious."`; `17 Projects`, `1 Members`, `0 Contributions`, `0 Open Tasks`; 3 featured cards; visible images loaded (`1280×720`, `640×360`) |
| `EV-B2` | Projects catalogue & filters | **PASS** | `17/17` cards & images loaded (`naturalWidth: 640`); search `"sadak"` → `1/17` (`#14 SADAK EYE`); clear → `17/17`; Grid/List toggle switched cleanly |
| `EV-B3` | 8-tab Project Detail (`#project/fine-print-assassin`) | **PASS** | All 8 tabs (`Overview`, `Roadmap`, `Tasks`, `Team`, `Research`, `Discussions`, `Docs`, `Activity`) rendered cleanly with `aria-selected="true"` |
| `EV-B4` | Governance & live public feeds | **PASS** | `Gate 0 OPEN` badge + 6 legal cards; re-check returned `200 OK` on all 4 feeds (`catalogue.json`, `roadmap.json`, `activity.json`, `showcase.json`) |
| `EV-B5` | Docs & wireframe | **PASS** | Quickstart CLI block, 6 doc cards, radial dependency map SVG (`780×696`) + mode buttons |
| `EV-B6` | Console / network / images | **PASS** | `0` console errors, `0` failed requests (`45/45` `200`/`304`), `0` broken visible images *(note: lazy-loaded `auth-structure.webp` returned `200 OK` when auth modal opened)* |

*Note on minor non-blocking UI observation:* Sidebar navigation after opening `#project/fine-print-assassin` switches views cleanly without clearing the URL hash. Also, newly edited local `public/index.html` legal cards (`DCO v1.1`, `IP & Stewardship`) are not yet deployed to `workers.dev`.

---

## 3. Live Cloudflare Worker & Security Header Evidence

| Ref | Probe | Result | Key Response Detail |
| --- | --- | --- | --- |
| `EV-W1` | `GET /api/health` | **200 OK** | `runtime: "cloudflare-workers-d1"`, `aiEnabled: false`, `uploadsEnabled: false`, `projects: 17`, `contributors: 1`, `deadLetterJobs: 0` |
| `EV-W2` | Security headers | **PASS** | `CSP`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cache-Control: no-store` |
| `EV-W3` | Unauth `POST /api/projects/fine-print-assassin/uploads` | **401 Unauthorized** | `UNAUTHENTICATED` (and code/env confirm `UPLOADS_ENABLED=false`) |
| `EV-W4` | Forged `POST /api/webhooks/github` | **401 Unauthorized** | `INVALID_WEBHOOK_SIGNATURE` (HMAC-SHA-256 verified) |

---

## 4. Live GitHub API Evidence (`N8N-DSC` / `project-unbound`)

| Ref | Check | Result |
| --- | --- | --- |
| `EV-G1` | Repository visibility & licence | `private: true`, `visibility: "private"`, `license: MIT`, `topics: []`, `0` additional project repos created (`orgs/N8N-DSC/repos` has only `project-unbound`) |
| `EV-G2` | Installed GitHub Apps | **1** app: `n8n-dsc-unbound-bot` (`app_id: 6446300`, `id: 198899153`, **no `workflows: write`**); no external DCO app installed |
| `EV-G3` | Repo Actions secrets (names only) | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `UNBOUND_BACKUP_PASSPHRASE`, `UNBOUND_PUBLIC_URL` |
| `EV-G4` | Remote workflow runs | **`ci` (`52596434067`, `7f014f0`):** **`success`** (zero deps, registry, syntax/secret, MIT/DCO, 442-blob history scan, catalogue freshness, `50/50` tests). **`d1-backup-and-health` (`52596753128`, `7f014f0`):** **`success`** (strict private-repo guard, AES-256-GCM export + real restore verify, `if: always()` SQL cleanup, private artifact upload, `/api/health` probe). **`dco`:** active (awaits first PR). |
| `EV-G5` | Org members & 2FA filter | 2 members (`Mrityunjai-hue`, `n8n-dsc-admin`); `members?filter=2fa_disabled` → **`[]` (`HTTP 200`, 0 members without 2FA)** |
| `EV-G6` | Org hardening settings | **`two_factor_requirement_enabled: false`**, **`members_can_change_repo_visibility: true`**, **`members_can_create_repositories: true`** *(action required)* |
| `EV-G7` | Branch rulesets | `HTTP 403` (GitHub Free limitation on private repositories) |

---

## 5. Phase 12 Edge Load, Burst & Static A11y Evidence (2026-12-30)

| Ref | Test | Result | Exact Metrics |
| --- | --- | --- | --- |
| `EV-L1` | `GET /api/health` (50 concurrent) | **PASS** | `50/50` `200 OK`, `0` errors, `min 1050 ms`, `p50 1476 ms`, `p95 6420 ms`, `max 7528 ms` |
| `EV-L2` | `GET /api/public/catalogue.json` (25 concurrent) | **PASS** | `25/25` `200 OK`, `0` errors, `min 653 ms`, `p50 806 ms`, `p95 3777 ms`, `max 4057 ms` |
| `EV-L3` | `GET /api/projects` (25 concurrent) | **PASS** | `25/25` `200 OK`, `0` errors, `min 651 ms`, `p50 752 ms`, `p95 1832 ms`, `max 2653 ms` |
| `EV-L4` | Forged `POST /api/webhooks/github` (10 concurrent) | **PASS** | `10/10` `401 INVALID_WEBHOOK_SIGNATURE`, `0` accepted, `p50 496 ms`, `max 1191 ms` |
| `EV-A1` | Static A11y & XSS audit (`public/`) | **PASS (13/13)** | `lang="en"`, skip-link, `<main>`, 3 `<nav aria-label>`, 3 `<dialog>`, `0` inline scripts, `0` inline handlers, `0` `eval`/`new Function`, `0` missing `alt`, `0` missing button `type`, `:focus-visible`, `prefers-reduced-motion`, `@media` |

---

## 6. Missing Evidence (Why Gate 0 Remains `OPEN`)

- `MISS-01`: Individual human author confirmations for all 30 historical commits (`IP-2`).
- `MISS-02`: Original source, creator, and licence documentation for 6 `public/assets/*.webp` images (`IP-3`; WebP headers verified `VP8` bitstream only).
- `MISS-03`: Names, GitHub handles, and written acceptances for the 5 selected accountable owners (`G0-H2`).
- `MISS-04`: Underlying privacy approval document / reviewer / date / reviewed version / scope (`G0-H3`).
- `MISS-05`: Remote PR execution proof for `.github/workflows/dco.yml` (awaits first pull request).
- `MISS-06`: Org-wide GitHub 2FA enforcement & visibility/repo-creation restriction (`G0-H1b`) + re-verified offline `.pem` custody (`G0-H1c`).
- `MISS-07`: Written Security owner acceptance of `UPLOADS_ENABLED=false` (`G0-H5`).

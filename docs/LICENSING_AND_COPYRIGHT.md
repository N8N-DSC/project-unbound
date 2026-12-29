# Licensing and Copyright — PROJECT: UNBOUND (N8N-DSC)

**SPDX Licence Identifier:** `MIT`
**Repository Licence File:** [`LICENSE`](../LICENSE)
**Contributor Certification:** Developer Certificate of Origin Version 1.1 ([`DCO`](../DCO))
**Status:** Technically implemented and verified. Authoritative project decisions established (`N8N-DSC` is an informal student-led community, not a registered legal entity; contributors retain copyright; `N8N-DSC` acts as steward; `MIT` + `DCO v1.1`). **Individual historical authorship confirmations (`IP-2`) and `public/assets/*.webp` provenance (`IP-3`) remain pending — Gate 0 stays `OPEN`.**

> *This document records technical implementation, observed repository provenance, and open ownership questions. It is not legal advice and does not constitute a signed rights-holder approval.*

---

## 1. Selected Licence & Scope

- **Licence:** Standard **MIT License** (`SPDX-License-Identifier: MIT`), unmodified canonical text in [`LICENSE`](../LICENSE) and [`templates/project-repo/LICENSE`](../templates/project-repo/LICENSE).
- **No dual licensing / no extra restrictions:** The project does not introduce dual licensing, source-available clauses, or custom restrictions inconsistent with MIT.
- **What MIT covers:** Eligible original source code, scripts, schemas, generated catalogue outputs, and documentation files in `N8N-DSC/project-unbound` for which the copyright holder(s) hold the right to grant MIT permissions.
- **What MIT does NOT cover:**
  - **Names, logos, seals, and branding** (`N8N-DSC`, `PROJECT: UNBOUND`, and brand assets) — see [`INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md`](INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md).
  - **Third-party code, datasets, media, fonts, or open-hardware assets** governed by their own licences.
  - **Private/external community sites** (such as `https://n8n-ds-community.netlify.app/`, maintained separately).
  - **Patent/trademark rights** beyond what MIT expressly states.

---

## 2. Copyright Notice

Current notice in [`LICENSE`](../LICENSE) and [`templates/project-repo/LICENSE`](../templates/project-repo/LICENSE):

```text
Copyright (c) 2026 PROJECT: UNBOUND contributors
```

- **Why updated from the earlier `N8N-DSC (PROJECT: UNBOUND)` draft:** Leadership confirmed that **N8N-DSC is an informal student-led community, not a registered legal entity**, and that **original contributors retain copyright in their contributions** (N8N-DSC does not automatically own contributor-created code). Naming contributors accurately avoids falsely representing an informal community as the sole legal copyright holder.
- Individual named authors of the 30 historical commits are tracked separately in the author-confirmation register ([`GATE0_FINAL_HUMAN_CONFIRMATION_REGISTER.md`](../GATE0_FINAL_HUMAN_CONFIRMATION_REGISTER.md)) pending individual confirmation (`IP-2`).

---

## 3. Observed Provenance & Ownership Evidence

Inspected directly from full Git history (`git log`, 30 commits on `main`, 0 tags, 0 Git LFS objects):

| Evidence Source | Finding |
| --- | --- |
| Commit author 1 (`29` commits) | `N8N-DSC <n8ndatasciencecommunityevents@gmail.com>` |
| Commit author 2 (`1` commit: `831ad39`) | `n8n-dsc-admin <375068685+n8n-dsc-admin@users.noreply.github.com>` |
| `Co-authored-by:` trailers | **None** (`0` across all 30 commits) |
| `Signed-off-by:` (DCO) trailers | **None** (`0` across all 30 commits — historical commits predate DCO enforcement) |
| Written IP assignment / CLA files | **None** found in the repository |
| GitHub repo license detection | `MIT` (`spdx_id: "MIT"`, verified via GitHub API) |
| Runtime / dev npm dependencies | **0** (`dependencies: []`, `devDependencies: []`, `optionalDependencies: []`) |
| External JS CDN imports | **0** in `public/`, `catalogue/`, and `org-profile/` |
| Media assets in repo | 4 custom monochrome SVGs (`org-profile/profile/assets/*.svg`) + 6 WebP images (`public/assets/*.webp`) |

### Ownership Limitation

Git commit metadata shows shared organisation accounts (`N8N-DSC`, `n8n-dsc-admin`). **Storing code inside a GitHub organisation repository or committing under a shared account does not automatically establish legal copyright ownership or written assignment from the individual human author(s).**

---

## 4. Third-Party Material & Dependency Policy

| Asset / Dependency | Licence / Origin Status | Action Required |
| --- | --- | --- |
| Node.js 24 built-ins (`node:sqlite`, `node:crypto`, `node:test`, `node:http`) | Platform runtime (not bundled in repo) | None |
| `package.json` `dependencies` / `devDependencies` | **None** (0 npm packages) | Audit any future added package for MIT compatibility |
| GitHub Actions (`actions/checkout`, `actions/setup-node`, `actions/upload-artifact`) | Third-party CI actions (SHA-pinned, executed externally, not redistributed in app) | Maintain immutable commit SHA pinning |
| `public/assets/*.webp` (6 raster images) | **Provenance unverified in Git** (added in `fdce365` / converted to WebP in `c10ff93`) | Confirm original creation vs. AI-generated vs. licensed stock source |
| `org-profile/profile/assets/*.svg` (4 monochrome SVGs) | Created inside repository (`7078ab8`) | Confirm creator & branding status (protected as brand marks where applicable) |
| Project specs (`specs/*.md`, 17 projects) | Drafted inside repository; reference future open/consented datasets only | Audit dataset licences before each project activates |
| System font names in CSS (`Inter`, `IBM Plex Mono`, `JetBrains Mono`) | Referenced as local system fallback names only (no font files bundled) | None unless font binaries are added |
| `DCO` file | Copyright (C) 2004, 2006 The Linux Foundation and its contributors | Verbatim copy permitted; modification prohibited |

Every contributor adding third-party code, datasets, images, models, schematics, or documents must disclose source URL, owner, licence, and attribution requirements in the pull request.

---

## 5. Outstanding Ownership & Rights-Holder Review Record

| Item | Affected Material | Known Authors / Evidence | Missing Evidence | Status / Decision Required |
| --- | --- | --- | --- | --- |
| `IP-1` Legal entity & copyright notice | Entire original codebase, specs, docs (`LICENSE`, `templates/project-repo/LICENSE`) | Approved: N8N-DSC is an informal student-led community (not a legal entity); contributors retain copyright | None for policy choice; `LICENSE` corrected to `Copyright (c) 2026 PROJECT: UNBOUND contributors` | **RESOLVED (POLICY & NOTICE)** — subject to `IP-2` individual author confirmation |
| `IP-2` Historical commits (`30` commits) | All files committed through `7078ab8` | Shared org accounts `N8N-DSC` (`29` commits) & `n8n-dsc-admin` (`1` commit); no `Signed-off-by` trailers | Individual human author confirmations for each of the 30 commits | **`BLOCKED / PENDING`** — obtain individual confirmations (never rewrite history or fabricate sign-offs) |
| `IP-3` Visual asset provenance | `public/assets/{auth-structure,hero-eclipse,proj-01,proj-07,proj-14,proj-analytics}.webp` | Chunk check verified `VP8` bitstream only (zero metadata); tracked in [`public/assets/PROVENANCE.md`](../public/assets/PROVENANCE.md) | Written source/creator/licence record | **`BLOCKED / QUARANTINE_BEFORE_PUBLIC`** — verify rights or replace with bespoke SVG before any public release |
| `IP-4` Formal `MIT` + `DCO v1.1` approval (`G0-H4`) | Entire ecosystem policy | Approved by project leadership (Decisions #1–#6) | Individual rights confirmations (`IP-2`, `IP-3`) & named Licensing/Governance owner acceptance (`G0-H2`) | **`OPEN (PARTIAL)`** — policy approved; individual evidence still required |

---

## 6. Contribution Licensing Model & Automated Verification

- **Inbound = Outbound:** Contributors certify under **DCO Version 1.1** (`Signed-off-by`) that they have the right to submit their work under the repository's stated licence (`MIT`).
- **Ownership retained:** Contributors keep copyright in their original work unless a separate valid written agreement states otherwise.
- **Automated check:** `npm run check:license` ([`scripts/check-license.js`](../scripts/check-license.js)) validates:
  - `LICENSE` and `templates/project-repo/LICENSE` exist and contain the unmodified MIT text + non-placeholder copyright notice.
  - `DCO` and `templates/project-repo/DCO` contain the complete verbatim DCO Version 1.1 text.
  - `package.json`, `README.md`, `CONTRIBUTING.md`, template docs, `catalogue/projects.json`, and `public/data/projects-detail.json` all consistently declare `MIT`.
  - Required licensing, DCO, and IP policy documentation files exist.

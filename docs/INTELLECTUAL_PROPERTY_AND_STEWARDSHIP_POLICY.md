# Intellectual Property and Organisational Stewardship Policy — PROJECT: UNBOUND

**Organisation:** `N8N-DSC`
**Initiative:** `PROJECT: UNBOUND` (*Build beyond the obvious.*)
**Status:** **Approved stewardship framework** (per authoritative leadership decisions #1–#6: `N8N-DSC` is an informal student-led community, **not** a registered legal entity; contributors retain copyright; `N8N-DSC` acts as steward; `MIT` + `DCO v1.1`). *Not legal advice; no trademark registration is claimed.*

---

## 1. Core Principles

PROJECT: UNBOUND balances two goals transparently and fairly:
1. **Respecting individual contributors** — contributors keep ownership of their original work and receive durable attribution.
2. **Protecting ecosystem continuity** — N8N-DSC holds the clear operational permissions needed to maintain, review, modify, distribute, and steward all projects across graduating batches.

---

## 2. Contributor Copyright Ownership (No Silent Assignment)

- **Individual contributors retain copyright** in their original code, documentation, specs, designs, tests, research, and other copyrightable contributions unless a separate, explicit, valid written agreement provides otherwise.
- **No automatic assignment:** Submitting a pull request, joining N8N-DSC, claiming an issue, or using the UNBOUND platform does **not** transfer ownership of your copyright to N8N-DSC.
- **No retroactive ownership claims:** N8N-DSC makes no retrospective ownership claim over work created prior to this policy or contributed outside an explicit written agreement.

---

## 3. Outbound Licence (`MIT`) & Inbound Certification (`DCO v1.1`)

- Eligible original project code and documentation in `N8N-DSC/project-unbound` are intended to be distributed under the **MIT License** (`SPDX-License-Identifier: MIT`, [`LICENSE`](../LICENSE)).
- Contributors certify their right to submit each contribution under the project's licence using **Developer Certificate of Origin Version 1.1** ([`DCO`](../DCO)) via `git commit -s` (`Signed-off-by: Name <email>`).
- By submitting an eligible MIT-licensed contribution certified under DCO v1.1, the contributor grants N8N-DSC and downstream users the permissions needed under the **MIT License** to use, copy, modify, merge, publish, distribute, sublicense, and maintain that contribution as part of the project — **without assigning copyright away**.

---

## 4. Attribution Preservation

N8N-DSC commits to preserving honest contributor attribution across all disciplines (code, research, data preparation, design, testing, documentation, review, mentoring, maintenance, bug reporting, architecture, and community support):

- **Git history:** Commit author records, `Co-authored-by` trailers, and `Signed-off-by` trailers remain preserved in repository history.
- **Platform ledger:** The append-only/persistent contribution ledger records multi-kind credit even if a contributor leaves a project or steps back from maintenance (`MERGED`, `SUPERSEDED`, `DEFERRED`, docs, reviews, etc.).
- **Departure / archival:** Leaving a project or graduating never erases attribution history. (Personal-data removal/pseudonymisation requests are governed separately by the reviewed DPDP/privacy policy — see [`PRIVACY_AND_DPDP_REVIEW.md`](PRIVACY_AND_DPDP_REVIEW.md).)
- **No attribution spoofing:** Platform permissions prevent contributors from falsely attributing credit to other accounts without authorised review.

---

## 5. Organisational Stewardship & Maintainer Authority

N8N-DSC serves as the **steward** of the PROJECT: UNBOUND ecosystem — not an undisclosed copyright owner of every member's work.

### N8N-DSC Responsibilities
- Coordinating the canonical 17-project registry, standards, specifications, and architectural continuity.
- Maintaining shared infrastructure (GitHub organisation, Cloudflare Workers/D1, CI workflows, automated encrypted backups, security monitoring) within the **₹0/month** policy.
- Enforcing transparent, non-discriminatory governance, security response, `CODE_OF_CONDUCT.md`, and independent dispute adjudication.
- Ensuring repositories have named human stewards and backup maintainers before activation.

### Maintainer Authority & Limits
- Designated maintainers may triage issues, review/merge PRs passing automated checks and human review, enforce coding/security/DCO standards, cut releases, and manage repository configuration within their granted scope (`CODEOWNERS`, time-bounded scoped roles).
- Maintainers may **not** unilaterally relicense another contributor's work to an incompatible licence, strip valid copyright/attribution notices, fabricate DCO sign-offs, self-approve their own ADRs, or self-adjudicate disputes involving themselves.
- **No silent repo deletion:** Archival requires transparent community review and an improvement window; automation never deletes repositories as a rollback mechanism.

---

## 6. Trademarks, Names, Logos & Branding (Separate from MIT)

The **MIT License** governs copyright in eligible software/documentation. **MIT does not automatically grant trademark rights or permission to endorse derivative products.**

Protected separately from the software licence:
- The organisation name **`N8N-DSC`**
- The platform/initiative name **`PROJECT: UNBOUND`** and tagline ***Build beyond the obvious.***
- Official logos, monochrome SVG banners/dividers, seals, and visual brand identity (`org-profile/profile/assets/*.svg` and assets belonging to the separate N8N-DSC community site).

**Permitted fair reference:** Forks or community posts may factually state that software is *"based on PROJECT: UNBOUND by N8N-DSC"* or link to the upstream repository.
**Not permitted without written approval:** Using N8N-DSC / PROJECT: UNBOUND names or logos to imply official endorsement, sponsorship, certification, or affiliation of an unrelated product, service, token, or commercial fork.

*(Formal trademark registration status is currently **unverified / not claimed**; N8N-DSC leadership should confirm desired brand-usage wording during final legal review.)*

---

## 7. Third-Party Material

- Contributors must identify external code, datasets, images, fonts, models, schematics, or documents along with source URL, owner, and licence terms.
- Third-party material remains governed by its original licence and is **not** automatically relicensed under MIT or transferred to N8N-DSC.
- Copied proprietary code, unconsented datasets, and real personal identity documents are prohibited.

---

## 8. Continuity When Contributors Leave

Because UNBOUND is student-led and multi-batch:
1. Contributions accepted under **MIT + DCO v1.1** remain validly usable, modifiable, and maintainable by N8N-DSC and subsequent contributor batches even after the original author leaves or graduates.
2. Active repositories require **both** a primary Project Lead and a **Backup Maintainer** before activation (`G0-H2`).
3. Stale task claims expire gracefully through documented sweeps so work is never permanently stranded.
4. Departing contributors retain attribution for all accepted/recorded work.

---

## 9. Voluntary Copyright Assignment or Additional Agreements

PROJECT: UNBOUND does **not** require a Contributor License Agreement (CLA) or copyright assignment for ordinary contributions.

If a future situation genuinely requires an additional licence or voluntary copyright assignment (for example: relicensing a specific component, hosting/publishing a dataset with unique obligations, or transferring rights to a newly formed legal entity):
1. N8N-DSC will explain in plain language **why** the agreement is needed, **which specific material** it covers, and **what rights** would be granted or assigned.
2. Participation must be **completely voluntary**, documented in writing, and signed personally by the actual rights holder(s) — never implied, coerced, or fabricated.
3. Contributors may decline without retaliation; alternative options (e.g., isolating or replacing that component cleanly) must be evaluated fairly.
4. Legal counsel should draft or review any assignment or CLA template before it is ever used.

---

## 10. Status of Stewardship Confirmations (`STEW-1`–`STEW-5`)

| Ref | Provision | Current Status | Notes |
| --- | --- | --- | --- |
| `STEW-1` | Status of `N8N-DSC` & copyright notice | **RESOLVED (Decision #1–#4)** | `N8N-DSC` is confirmed to be an **informal student-led community, not a registered legal entity**. `LICENSE` corrected to `Copyright (c) 2026 PROJECT: UNBOUND contributors`. N8N-DSC acts as community steward, not automatic exclusive copyright owner. |
| `STEW-2` | Trademark & brand usage clause (§6) | **RESOLVED (Policy)** | No trademark registration is claimed or invented. `N8N-DSC`, `PROJECT: UNBOUND`, tagline, and brand assets are attributed separately from `MIT`; misleading endorsement is prohibited. |
| `STEW-3` | Relicensing governance rule (§5) | **RESOLVED (Policy)** | Because contributors retain copyright, `N8N-DSC` **cannot** unilaterally relicense contributor-owned code to an incompatible licence without separate rights-holder consent or replacement of those contributions. |
| `STEW-4` | Voluntary assignment / special-agreement process (§9) | **DEFERRED (Only if ever needed)** | No CLA or assignment is required for ordinary contributions. Review jurisdiction-appropriate written wording with counsel before issuing any future voluntary assignment. |
| `STEW-5` | Minors / student contributors & DPDP interplay | **`BLOCKED / EVIDENCE MISSING`** | Awaits written privacy approval evidence (`G0-H3`). |

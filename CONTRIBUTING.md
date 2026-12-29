# Contributing to PROJECT: UNBOUND (N8N-DSC)

**Tagline:** *Build beyond the obvious.*
**Licence:** `MIT` ([`LICENSE`](LICENSE)) — see [`docs/LICENSING_AND_COPYRIGHT.md`](docs/LICENSING_AND_COPYRIGHT.md)
**Contributor Certification:** Developer Certificate of Origin Version 1.1 ([`DCO`](DCO) · <https://developercertificate.org/>) — see [`docs/DCO_CONTRIBUTION_PROCESS.md`](docs/DCO_CONTRIBUTION_PROCESS.md)
**IP & Stewardship Policy:** [`docs/INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md`](docs/INTELLECTUAL_PROPERTY_AND_STEWARDSHIP_POLICY.md)

> **Status:** Technically configured for `MIT` + `DCO v1.1`. Formal rights-holder confirmation of existing copyright ownership and Gate 0 human sign-off (`G0-H4`) remain pending prior to public release.

---

## 1. Open Participation & Contribution Categories

Ordinary participation requires **no competitive shortlisting**. You may browse all 17 projects, read specifications, join one or more projects, claim open issues, collaborate, and submit pull requests.

We recognise and credit contributions beyond code — never commit count alone:

- **Engineering** (backend, frontend, edge workers, automation, infra)
- **Research** (problem framing, benchmarks, literature review, evaluation design)
- **Data preparation** (synthetic fixtures, open datasets, schema validation, cleaning)
- **Design** (UI/UX, accessibility, monochrome visual assets, information architecture)
- **Testing** (unit, integration, edge-case, regression, domain-metric checks)
- **Documentation** (specs, guides, runbooks, API references, onboarding docs)
- **Reviews** (code reviews, spec reviews, ADR feedback, safety checks)
- **Mentoring** (helping new contributors onboard, pairing, knowledge handover)
- **Maintenance** (bug triage, dependency hygiene, backups, stale-claim sweeps)
- **Bug reporting** (reproducible defects, sanitized logs, edge-case reports)
- **Architecture** (ADRs, threat modelling, data-flow and scalability design)
- **Community support** (answering questions, moderating constructively, coordination)

---

## 2. How to Contribute (Workflow)

1. Check existing issues and open PRs to avoid duplicating work.
2. Fork or create a focused branch (`feature/<slug>`, `fix/<slug>`, or `docs/<slug>`). **Never push directly to `main`.**
3. Keep changes minimal, scoped, and aligned with repository conventions and **₹0/month** free-tier limits.
4. Add or update automated tests for any non-trivial logic (branches, loops, parsers, security, scripts).
5. Update documentation or specs (`specs/*.md`, `docs/`) when behaviour or architecture changes.
6. Run required checks locally before opening a pull request:

```bash
npm run validate:registry
npm run quality
npm run check:license
npm run scan:secrets
npm test
```

7. Sign off every commit with DCO v1.1 (`git commit -s`).
8. Open a pull request using `.github/pull_request_template.md`, linking the relevant issue or ADR.
9. All merges require **independent human review** and passing automated checks. `AI_ADVISORY` reviews never approve or merge code.

---

## 3. Coding, Documentation & Security Standards

- **Zero runtime npm dependencies** unless an ADR justifies the dependency and its licence compatibility is audited.
- **No fabricated metrics, fake legal approvals, or unverified claims.** Label draft/proposed status honestly.
- **Security:** Never commit `.env*` (except `*.example`), `*.pem`, `*.key`, `*.enc`, local `*.db` files, credentials, tokens, or real personal data (PII). Report vulnerabilities **privately** — see [`SECURITY.md`](SECURITY.md).
- **Accessibility:** Semantic HTML, keyboard focus visibility, ARIA labels, and CSP-safe event handlers (no inline `onclick=`).
- **Conduct:** Follow [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md). Critique code and evidence, never people.

---

## 4. Licensing & Developer Certificate of Origin (DCO v1.1)

PROJECT: UNBOUND code is licensed under the **MIT License** (`SPDX-License-Identifier: MIT`).

- **You retain copyright** in your original contributions unless a separate valid written agreement provides otherwise. Submission does **not** silently transfer ownership to N8N-DSC.
- By adding `Signed-off-by` to a commit, you certify under **DCO Version 1.1** ([`DCO`](DCO)) that you wrote the work or have the right to submit it under the repository's licence (`MIT`).
- **Public record:** DCO sign-offs (name and email) are retained indefinitely as part of the public Git contribution history.
- **Attribution:** Contributors receive credit in Git history, PRs, and the platform's multi-kind contribution ledger.
- **DCO is not a CLA** and is not a substitute for the project's `MIT` licence. It does not prove legal validity automatically if third-party rights are infringed.

### Signing Off Your Commits

Always use Git's native `-s` flag:

```bash
git commit -s -m "docs: clarify contribution workflow"
```

This appends:

```text
Signed-off-by: Your Real Name <your.email@example.com>
```

> **Note:** `-s` (DCO sign-off trailer) is **different** from `-S` (cryptographic GPG/SSH commit signing). Cryptographic signing is optional and not currently required.

### Fixing a Missing Sign-Off

- **Latest commit only:**

  ```bash
  git commit --amend -s --no-edit
  git push --force-with-lease
  ```

- **Multiple commits in your own PR branch:**

  ```bash
  git rebase --signoff origin/main
  git push --force-with-lease
  ```

  Do **not** rewrite shared branches (such as `main`) without maintainer coordination. Historical commits made before DCO enforcement are **never** rewritten or retrospectively signed off.

---

## 5. Third-Party Material Policy

Before including **any** third-party code, dataset, image, font, icon, model, schematic, or document:

1. Identify the exact source URL, author/owner, version, and licence in your PR description (and in the file/directory attribution notice).
2. Confirm the licence is compatible with **MIT** distribution (or, for datasets/media/hardware, explicitly permitted for the intended use with attribution preserved).
3. Never commit copied proprietary code, scraped private content, unconsented datasets, real identity documents (e.g., Aadhaar/PAN/passports), or unmasked personal photos.
4. Track open-source and open-hardware attributions honestly (`NOTICE` / dataset card / spec section). If provenance is unclear, **do not submit it** — open an issue to review first.

---

## 6. AI-Assisted Contributions

- You **must disclose** substantial AI assistance (tools/models used and what was generated vs. human-reviewed) in your pull request description.
- You remain **fully responsible** for verifying correctness, security, tests, and licence/provenance of every line you submit.
- You may **not** ask an AI system to fabricate or add another person's `Signed-off-by` trailer, legal approval, or test result.
- AI tools are strictly advisory inside PROJECT: UNBOUND — they never merge PRs, grant permissions, or adjudicate disputes.

---

## 7. Contact

General, security, privacy, and grievance contact: `n8ndatasciencecommunityevents@gmail.com` (volunteer best-effort; no 24/7 SLA).

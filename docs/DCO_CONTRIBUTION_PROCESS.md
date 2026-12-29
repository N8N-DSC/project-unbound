# DCO Version 1.1 Contribution Process — PROJECT: UNBOUND

**Official Standard:** Developer Certificate of Origin Version 1.1 (<https://developercertificate.org/>)
**Repository Copy:** [`DCO`](../DCO) (and [`templates/project-repo/DCO`](../templates/project-repo/DCO))
**Enforcement Script:** [`scripts/verify-dco.js`](../scripts/verify-dco.js)
**GitHub Actions Workflow:** [`.github/workflows/dco.yml`](../.github/workflows/dco.yml)

---

## 1. What the DCO Is (and Is Not)

- The **DCO** is a lightweight, transparent certification attached to each commit stating that the contributor wrote the work or otherwise has the right to submit it under the project's open-source licence (`MIT`).
- The **DCO does not replace `MIT`**. `MIT` governs how others may use/modify/redistribute the project; `DCO` records each contributor's right to submit their contribution.
- The **DCO is not a CLA** (Contributor License Agreement). Contributors retain ownership of their original contributions.
- The **DCO does not require an organisation-wide signature**. Each contributor individually signs off their own commits.
- **Public record:** `Signed-off-by` lines (name and email) are retained indefinitely in public Git history and redistributed with the project consistent with `MIT`.
- **Legal limit:** A valid `Signed-off-by` trailer does not automatically guarantee legal validity if a contributor submits infringing or proprietary third-party code in error.

---

## 2. How to Sign Off Commits (`-s` vs `-S`)

Use Git's native `-s` flag when committing:

```bash
git commit -s -m "Add project documentation"
```

This appends:

```text
Signed-off-by: Contributor Name <contributor@example.com>
```

| Flag | Purpose | Required in UNBOUND? |
| --- | --- | --- |
| `git commit -s` | **DCO Sign-off** — adds a plain-text `Signed-off-by:` trailer certifying DCO v1.1 | **Yes** (enforced on new PR commits) |
| `git commit -S` | **Cryptographic signing** — attaches a GPG/SSH/S/MIME signature verifying key identity | **No** (optional; not currently mandated) |

Make sure your Git author matches the identity you sign off with:

```bash
git config --local user.name "Your Real Name"
git config --local user.email "you@example.com"
```

*(Never overwrite global Git configuration unless you intentionally want to.)*

---

## 3. Fixing Missing or Invalid Sign-Offs

### Latest commit only
```bash
git commit --amend -s --no-edit
git push --force-with-lease
```

### Multiple commits on your own pull-request branch
```bash
git rebase --signoff origin/main
git push --force-with-lease
```

> **Safety rule:** Never rewrite shared branches (such as `main`) without maintainer coordination.

---

## 4. Historical Commits Policy

- Existing commits on `main` (30 commits through `7078ab8`) **do not** carry `Signed-off-by` trailers because they predated DCO enforcement.
- **Existing Git history is intentionally NOT rewritten.**
- **No AI tool or maintainer may fabricate or retroactively add another person's `Signed-off-by` trailer.**
- Historical authorship and rights-holder confirmation are tracked separately in [`LICENSING_AND_COPYRIGHT.md`](LICENSING_AND_COPYRIGHT.md).

---

## 5. Automated Enforcement Mechanism (Repository-Owned vs External App)

### Current Implementation (Active Repository Configuration)
We chose a **repository-owned, zero-dependency GitHub Actions workflow** ([`.github/workflows/dco.yml`](../.github/workflows/dco.yml) + [`scripts/verify-dco.js`](../scripts/verify-dco.js)):

- **Cost:** **₹0/month** (runs inside GitHub Actions free allowance; no paid SaaS required).
- **Supply-chain risk:** Minimal — no extra third-party GitHub App holding org-wide write permissions; `actions/checkout` is pinned to an immutable commit SHA; permissions are strictly `contents: read` and `pull-requests: read`.
- **What it checks on every PR commit (`base..head`, skipping pure 2-parent merge commits with `--ignore-merges`):**
  1. Presence of at least one `Signed-off-by: Name <email>` trailer.
  2. Valid format (non-empty name, valid email inside `<...>`, rejects placeholders like `Your Name <you@example.com>`).
  3. No duplicate identical `Signed-off-by` trailers on the same commit.
  4. Matches commit author name (case-insensitive) and email (case-insensitive).
  5. Safe error output (strips ASCII control characters so commit subjects cannot inject log sequences).
  6. Fails the `dco` check with exact offending commit SHA(s), reason(s), and copy-paste remediation commands written to both job logs and `$GITHUB_STEP_SUMMARY`.
- **Verification note:** Workflow execution on GitHub Actions will be verified upon the next pushed pull request. Local automated tests (`tests/licensing-and-dco.test.js`) verify all parser and validator branches directly.

### Optional External Alternative: Official GitHub DCO App (`dcoapp/app`)
Live inspection (`gh api orgs/N8N-DSC/installations`) confirmed **no DCO GitHub App is currently installed** on `N8N-DSC` (only `n8n-dsc-unbound-bot` is installed).

If the organisation later chooses to install the free open-source GitHub DCO App in addition to (or instead of) `.github/workflows/dco.yml`:
1. Visit `https://github.com/apps/dco` (open-source: `https://github.com/dcoapp/app`).
2. Permissions requested by the official app: `checks: write` (or commit statuses), `pull_requests: read`, `metadata: read` (review permissions on GitHub's install screen before approving).
3. Install on `N8N-DSC` selecting only target repositories (e.g., `project-unbound`).
4. Do not claim the external app is active until confirmed via `gh api orgs/N8N-DSC/installations`.

### Branch Protection / Rulesets Limitation (GitHub Free Plan)
Live inspection (`gh api repos/N8N-DSC/project-unbound/rulesets`) returned `HTTP 403`:
> *"Upgrade to GitHub Pro or make this repository public to enable this feature."*

- **While private on GitHub Free:** The `dco` workflow runs automatically on every pull request and visibly fails invalid PRs, **but GitHub Free does not allow marking `dco` as a hard-blocked required status check on private repositories**.
- **After explicitly authorised public release (₹0/month):** Enable a repository ruleset on `main` requiring status check **`dco`** (alongside `ci`) plus at least 1 independent human approval. No paid upgrade is recommended or required.

---

## 6. Automated Test Coverage

[`tests/licensing-and-dco.test.js`](../tests/licensing-and-dco.test.js) tests:
- Valid sign-off (including case-insensitive email/name match and multiple distinct sign-offs).
- Missing sign-off.
- Malformed sign-off (missing angle brackets, invalid email, placeholder name/email).
- Multiple commits (all valid).
- Incorrect author / sign-off identity mismatch.
- Duplicate identical `Signed-off-by` trailers.
- Mixed valid and invalid commits in a single PR (only offending commit flagged, job fails).
- Safe error reporting (control character stripping / no ANSI injection).
- Merge commit skip behaviour with `--ignore-merges`.

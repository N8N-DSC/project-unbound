# MAINTAINER GUIDE — PROJECT: UNBOUND

Maintainers focus on **architecture, mentorship, security, and exceptions** — not manually approving every join or claim.

- **Automated Hygiene (Hourly + Manual):** `server.js` runs `drainOutbox` + `runJobBatch` every 5s and `sweepStaleClaims` + `expireStaleRoleGrants` hourly. Org Admins can also trigger all four from **Governance & Status → Run Automation Sweep**.
- **Project Maintainer Report:** `GET /api/projects/:id/maintainer` (scoped to `PROJECT_LEAD`/`MAINTAINER` or `ORG_ADMIN`) reports active members, issue backlog, stale claims (`>7d`), PR backlog, PR file overlaps, blocked dependencies, open disputes, open incidents, and repo reconciliation status.
- **What Requires Human Judgment:**
  - Approving ADRs (never self-approved by author) & project specifications before repo provisioning.
  - Recording PR/proposal outcomes (`POST /api/projects/:id/outcomes`) including `SUPERSEDED` or `DEFERRED` with transparent reasons.
  - Granting/revoking privileged roles (`ORG_ADMIN` actions audited & immutable via SQLite triggers).
  - Resolving attribution disputes (independent reviewer only — never self-adjudication).
  - Responding to security incidents (non-owner verification required before `RESOLVED`).
- **GitHub Safety:** Never commit `.pem` keys or `.env`; `github-app-client.js` intentionally exposes no `deleteRepo` method. Keep `fine-print-assassin` unprovisioned until Gate 0 sign-off.

# COLLABORATION MODEL — PROJECT: UNBOUND

- **One Shared Project:** One official repository (provisioned only after approval + approved spec), one canonical spec, one roadmap, one protected `main` branch.
- **Atomic Issue Claiming:** Backed by SQLite `BEGIN IMMEDIATE` + scoped partial unique index (`exclusive_claim = 1` allows one active claim; `exclusive_claim = 0` allows multiple parallel claimers).
- **Collaboration Groups:** Active project members can join any issue's collaboration group without blocking the primary assignee.
- **Issue Dependencies & PR Linking:** Same-project `BLOCKS` / `RELATED` / `DUPLICATE_CANDIDATE` links (`POST /api/issues/:id/dependencies`) and PR-to-issue links (`POST /api/projects/:id/prs/:prId/link`).
- **Overlap Detection (Advisory Only):** Jaccard similarity warns on overlapping issues and `detectPrFileOverlaps` flags shared files across open PRs. Automation **never** silently discards or rejects legitimate alternative work.
- **Automated Coordination & Handover:** Hourly `sweepStaleClaims()` sends idempotent in-app check-in reminders after **7 days** of inactivity and auto-releases abandoned claims to `OPEN` after **14 days** (preserving full history and never judging solely by commit count).
- **Fair Recognition:** 12 contribution kinds tracked (`CODE`, `RESEARCH`, `DESIGN`, `DOCUMENTATION`, `TESTING`, `REVIEW`, `MENTORING`, `MAINTENANCE`, `BUG_REPORT`, `INCIDENT_RESPONSE`, `ARCHITECTURE`, `DATA_PREP`) with `byKind` breakdown and `contribution_outcomes` (`MERGED`, `SUPERSEDED`, `DUPLICATE`, `DEFERRED`, etc.).

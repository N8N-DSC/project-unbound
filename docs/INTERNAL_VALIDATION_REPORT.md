# INTERNAL PLATFORM VALIDATION REPORT (STAGE 1)

**Date:** 2026-12-29 | **Target:** `http://127.0.0.1:8787` (isolated temp DB; `data/unbound.db` untouched)
**Console Errors:** `0` | **CSP Violations:** `0` | **Failed Network Requests:** `0`

## Live Browser UI Journeys Verified
| Flow | Result | Notes |
|---|---|---|
| Home page, monochrome UI & live counters (`17`, `0`, `OPTIONAL/OFF`, `0`) | **PASS** | All headers enforced (`CSP`, `X-Frame-Options: DENY`, `nosniff`, `no-store`) |
| Search (`crack`) & Risk filter (`CRITICAL`) & reset | **PASS** | Restored all 17 projects cleanly |
| Register (`QA Alice`), login & Contributor Portal | **PASS** | `201` + `200`, contributor count updated `0 -> 1` |
| Join `Fine Print Assassin` + Exports (MD / JSON / Starter Prompt) | **PASS** | SHA-256 + `REPO_NOT_PROVISIONED` warning displayed |
| Create Issue → Claim → Propose ADR (`ADR-001`) → Log Contribution | **PASS** | All persisted live; card updated to `MEMBERS: 1`, `ISSUES: 0 open / 1 claimed` |
| Release Claim & Logout (Session Revocation) | **PASS** | Active claims `1 -> 0`; token revoked server-side (`POST /api/auth/logout`) |
| Anonymous Export Privacy (`PROPOSED ADR-001`) | **PASS** | Hidden from anonymous Export JSON (`"adrs": []`) |
| Accessibility spot-check (`skip-link`, `48/48` buttons labeled, `7/7` inputs labeled, `390x844` overflow `0px`, `Escape` closes modal, visible `2px` focus) | **PASS** | Minor polish items below fixed immediately |

## Defects Caught & Fixed Right After Validation
1. **Anonymous `GET /api/projects/:id` returned `PROPOSED` ADRs** (mismatch with anonymous `GET /export`) → fixed in `src/api/router.js` to return `APPROVED` ADRs only when unauthenticated.
2. **Heading hierarchy skip (`<h1>` → `<h3>`)** → added sr-only `<h2>Project Catalogue</h2>` in `public/index.html`.
3. **Auth modal tab ARIA semantics** → added `role="tablist"`, `role="tab"`, `aria-selected` in `public/index.html` & `public/app.js`.
4. **Display Name `required` attribute** → toggled dynamically in `openAuthModal('register')`.
5. **Focus restoration on `Escape`** → restores focus to triggering element on `#project-modal` `close`.
6. **Catalogue card button state** → displays `Joined` when `isMemberOf(p.id)` is true.
7. **Un-debounced search** → added 150ms debounce on `#search-input`.

## Still Remaining (Human / Gate 0)
- Confirm **2FA + offline recovery codes** on `n8n-dsc-admin` and encrypted offline backup of `C:\Users\Mrityunjai\.n8n-dsc-secrets\unbound-app.pem`.
- Appoint named maintainers & governance owners (`GAP-004`).
- Complete Indian **DPDP Act** legal review (`GAP-005`).
- Approve **license** & **DCO/CLA** (`GAP-006`).
- Decide **antivirus/quarantine** requirements (`GAP-009`).
- Optional UI polish: Copy button on export panel, Reset Filters button, full screen-reader pass (NVDA/VoiceOver).
- **Do NOT create the 17 project repos yet** — wait for Gate 0 sign-off on [PILOT_FINE_PRINT_ASSASSIN.md](PILOT_FINE_PRINT_ASSASSIN.md).

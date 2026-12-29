# PHASE 11 — CONTROLLED INTERNAL PILOT PLAYBOOK

**Scope:** 3–5 trusted **N8N-DSC** members · **Duration:** 7–14 days · **Mode:** Internal staging/local only (NOT public launch; do NOT create all 17 repos yet).
**North Star:** Prove that a student's work **doesn't disappear after a hackathon or semester ends** — bring a project → showcase it → find collaborators → pitch its next evolution → graduate it into a community-supported project across batches.

---

## 1. Hard Pre-Entry Gate 0 Sign-Off (**`CLOSED` — 2026-12-30, commit `c7f28c4`**)
- [x] **2FA + offline recovery codes + org hardening** verified live (`two_factor_requirement_enabled: true`, `members_can_change_repo_visibility: false`, `members_can_create_repositories: false`, `members?filter=2fa_disabled: []`)
- [x] **Encrypted offline backup** of `<LOCAL_SECRETS_DIR>/unbound-app.pem` (attested `Yes`, `2026-12-30`)
- [x] **Accountable roles (`GAP-004`):**
  - Platform + Community: Mrityunjai Sachan (`@Mrityunjai-hue`, accepted `2026-12-30`)
  - Security + Governance + Privacy: Devesh Kumar (`@iamdeveshk`, accepted `2026-12-30`)
  - Backup Maintainers: *onboard during pilot so roles aren't concentrated on 2 people*
- [x] **Privacy approval (`GAP-005`)** — internal approval recorded by `@Mrityunjai-hue` (`2026-12-30`; external DPDP counsel review recommended before public scale)
- [x] **License & contributor agreement (`GAP-006`)** approved (`MIT` + `DCO v1.1`, `IP-2`/`IP-3` attested `2026-12-30`)
- [x] **Upload policy (`GAP-009`)** confirmed — **keep uploads OFF** (`UPLOADS_ENABLED=false`; students share GitHub/Google Drive links during pilot)
- [x] **Email provider (`GAP-010`)** Brevo live-verified for pilot (`n8ndatasciencecommunityevents@gmail.com`)
- [x] Run `node scripts/pilot-preflight.js .env.pilot` (`0` technical blockers)

---

## 2. Unassisted Participant Tasks (Test Human Behaviour, Not Just Code)
Give each pilot member **only the URL** and observe silently (no coaching unless stuck >10 minutes; log every friction point!):

1. **Discover (unlogged):** Find a project that interests you, read its safety notice & spec, and export a Starter Prompt.
2. **Onboard:** Register, edit your profile, and join `Fine Print Assassin` (plus one other project if desired) without asking an admin.
3. **Collaborate:** Create or claim 1 issue, join a collaborator's issue, propose 1 ADR, and log 1 non-code contribution (`RESEARCH`, `DOCUMENTATION`, `TESTING`, or `DESIGN`).
4. **Showcase continuity:** Submit 1 past hackathon/semester project you personally built to the **Community Project Showcase** (public repo URL + safety notes).
5. **Evolve & Govern:** Pitch 1 feature or `NEW_PROJECT` proposal (or `IMPROVEMENT` on an existing project). Vote on 2 proposals with brief written rationales — remember votes are **non-binding feedback signals**.
6. **Clean exit / handover:** Release 1 claimed issue (or leave 1 project) and verify your contribution history stays intact.

---

## 3. Pilot Evaluation Rubric (Measure After Day 14)

| Question | Success Signal | Friction Log |
|---|---|---|
| Can a new student understand UNBOUND without help? | ≥ 4/5 complete Task 1 without coaching | |
| Can they discover & join independently? | 100% self-joined with 0 admin approvals | |
| Can students submit their own projects for showcasing? | ≥ 2 real submissions reviewed to `FEATURED` | |
| Can they pitch ideas & get constructive feedback? | ≥ 3 proposals with written rationales (not bare votes) | |
| Do community votes feel fair & transparent? | Post-pilot survey confirms non-binding policy understood | |
| Can contributors collaborate without admin bottlenecks? | 0 routine joins/claims waited on an admin | |
| Can maintainers handle exceptions cleanly? | 1 rehearsed dispute/stale-claim/backup-restore drill passed | |

---

## 4. Continuity Pathway Across Academic Batches
1. **Submitted** (`project_showcase`) → student brings independent hackathon/semester build.
2. **Featured** (`/api/public/showcase.json`) → visible across batches, never buried in old chats.
3. **Evolved** (`community_proposals` — `NEW_PROJECT` / `IMPROVEMENT`) → community pitches next version with technical rationale & risk notes.
4. **Adopted** (approved spec + named lead & backup maintainer + GitHub App provisioning) → moves into active parallel development with protected `main`, multi-type attribution ledger, and handover sweeps.
5. **Preserved** (`RETAIN` / `IMPROVEMENT_WINDOW` / `ARCHIVED`) → never silently deleted; always given a fair improvement window first.

---

## 5. Stop-Pilot Triggers (Immediate Pause)
- Any secret, credential, or unredacted personal data discovered in repo, exports, logs, or showcase.
- Any real user bank statement, ID card, or unconsented dataset uploaded.
- Any authorization bypass, cross-project leak, or broken backup restoration.
- Escalate privately to `n8ndatasciencecommunityevents@gmail.com` and follow [INCIDENT_RESPONSE / GOVERNANCE_AND_POLICIES.md](GOVERNANCE_AND_POLICIES.md).

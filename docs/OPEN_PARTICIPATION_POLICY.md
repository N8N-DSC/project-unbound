# OPEN PARTICIPATION POLICY — PROJECT: UNBOUND

**Core Philosophy:** Anyone can discover. Any eligible member can join. Anyone can contribute. Automation coordinates. Humans handle exceptions.

- **Open Discovery (no account required):** Browse all 17 projects, specifications, lifecycle statuses, open opportunities (`/api/opportunities`), roadmaps, public contributions, and public allowlisted context exports (`APPROVED` ADRs only).
- **No Competitive Shortlisting:** Ordinary participation requires **no interviews, shortlisting, or administrator approval queues**. Eligible members register independently, receive automatic onboarding notifications, edit their own profile, join one or more available projects (`POST /api/projects/:id/join`), claim open tasks, collaborate, propose ADRs, and submit contributions.
- **Self-Service Departure:** Contributors may leave any project (`POST /api/projects/:id/leave`) at any time; project role grants are revoked automatically while contribution history is permanently preserved.
- **Privileged Roles Remain Scoped & Separate:** Module Coordinator, Reviewer, Project Lead, Maintainer, and Org Admin permissions require explicit scoped grants (`project` vs. `org`), temporary grants auto-expire (`expireStaleRoleGrants`), and involved parties never self-adjudicate disputes or self-approve ADRs.

# ROLE PERMISSION MATRIX (LEAST PRIVILEGE)

Roles are strictly scoped (`scope_type`: `project` or `org`). A project role NEVER grants organisation-wide permissions. Sensitive actions require explicit grant or temporary elevation (`expires_at`).

| Action | Visitor | Contributor | Trusted Contributor | Module Coordinator | Reviewer | Project Lead | Maintainer | Org Admin |
|---|---|---|---|---|---|---|---|---|
| Browse public catalogue & specs | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Register & join open projects | — | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Claim/unclaim open issue | — | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Create collaboration group / ADR draft | — | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Coordinate module backlog & handover | — | — | — | Project | — | Project | Project | — (unless granted) |
| Review & request PR changes | — | — | — | — | Project | Project | Project | — (unless granted) |
| Approve ADR / release request | — | — | — | — | — | Project | Project | Org |
| Approve project activation / repo provisioning | — | — | — | — | — | — | — | Org |
| Grant/revoke project-scoped roles | — | — | — | — | — | Project (non-admin) | Project (non-admin) | Org |
| Adjudicate governance/attribution dispute | — | — | — | — | Independent only | Independent only | Independent only | Independent only |
| Grant Org Admin or change security policy | — | — | — | — | — | — | — | Org (temp elevation + audit) |

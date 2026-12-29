# LAUNCH READINESS CHECKLIST (GATES A–G)

Public launch is **PROHIBITED** until every mandatory item has verified evidence (not documentation alone).

- [ ] **Gate A — Governance:** Open participation policy approved; named human owners appointed; DPDP legal review complete; IP/DCO license approved; dispute/moderation flow tested.
- [ ] **Gate B — Security:** Independent STRIDE review done; OAuth/auth/RBAC tested; GitHub App minimal permissions verified; untrusted PR execution isolated; action SHAs pinned (GAP-008); secrets protected; upload handling & malware decision (GAP-009) resolved; cross-project isolation verified.
- [ ] **Gate C — Reliability:** Migrations tested (expand/contract); webhook replay dedup tested; queue lease/retry/DLQ recovery tested; reconciliation tested; backup restored & integrity-verified.
- [ ] **Gate D — Collaboration:** Concurrent atomic issue claims tested; duplicate/overlap detection tested; simultaneous PR handling tested; attribution ledger & dispute flow verified; maintainer succession rehearsed.
- [ ] **Gate E — Operations:** Monitoring & alert owners live; free-tier quotas re-verified (including Cloudflare Queues — GAP-003); support process live; recovery runbook rehearsed.
- [ ] **Gate F — Pilot:** 1 approved project activated; real contributors onboarded; real PRs reviewed & merged; conflict resolved; incident/restore rehearsed; findings logged.
- [ ] **Gate G — Public Launch:** Zero unresolved critical security or data-integrity issues; public limitations & non-24/7 support communicated honestly.

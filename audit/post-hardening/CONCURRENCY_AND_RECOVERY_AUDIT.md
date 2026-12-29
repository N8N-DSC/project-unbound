# CONCURRENCY AND RECOVERY AUDIT — PROJECT: UNBOUND

Executed via **real separate Node.js OS child processes** (`child_process.spawn`) sharing a file-backed WAL SQLite database (`audit/post-hardening/run_multiprocess_audit.mjs` + `worker_child.mjs`).

## 1. Multi-Process Results Summary

| Scenario | Processes | Observed Result | Verdict |
|---|---|---|---|
| Simultaneous exclusive issue claim | 4 OS processes | `winners: 1`, `conflicts: 3`, `activeClaimsInDb: 1`, `rawErrors: []` | `PASS` |
| **Concurrent `provisionRepositorySaga`** | **2 OS processes** | **`createRepoCalledCount: 2` (`proc-A` and `proc-B` both called `createRepoFromTemplate`); `proc-A` returned `proc-B`'s `external_id`** | **`FAIL` (P1)** |
| Multiple workers leasing same job | 4 OS processes | `workersThatGotJob: 1` (`os-worker-1` got job; 2–4 got `null`) | `PASS` |
| Stale worker fencing on expired lease | 2 OS processes | `staleComplete: { completed: false, fencedOut: true }`; `freshComplete: { completed: true, fencedOut: false }`; `finalJobState: "SUCCEEDED"` | `PASS` |
| Concurrent duplicate webhook delivery | 2 OS processes | `deliveryRows: 1`, `jobRows: 1` (one `RECEIVED`, one `DUPLICATE`) | `PASS` |
| Concurrent `syncRegistryToDb` | 2 OS processes | Both returned `count: 17`, zero lock errors (`busy_timeout=5000`) | `PASS` |
| Simultaneous out-of-order PR updates (`v10` vs `v9`) | 2 OS processes | `finalVersion: "10", state: "MERGED"`; `v9` ignored (`STALE_VERSION_IGNORED`) | `PASS` |
| WAL & integrity check | Single host | `journal_mode: "wal"`, `integrity_check: "ok"`, `-wal` file present | `PASS` |

## 2. Critical Finding: In-Process Provisioning Lock (`src/modules/github.js:103`)

`const activeProvisions = new Set();` is **only local to one V8 isolate / OS process**. When two processes invoke `provisionRepositorySaga` simultaneously (e.g., an admin CLI script + web server, or two containers), both read `integration = null`, both insert or race past the check, and **both call `githubClient.createRepoFromTemplate()`**.

### Recommended DB-Backed Fix
1. Add `lease_owner TEXT` and `lease_expires_at TEXT` to `repository_integrations` (expand-only migration `0003`).
2. Inside `db.transaction()` (`BEGIN IMMEDIATE`), atomically claim provisioning:
   - Insert placeholder row (`provisioning_state = 'VALIDATED'`, `lease_owner = workerId`, `lease_expires_at = now + 120s`) using `ON CONFLICT(project_id) DO UPDATE ... WHERE provisioning_state != 'VERIFIED' AND (lease_expires_at IS NULL OR lease_expires_at <= now)`.
   - Verify `changes === 1`; otherwise throw `409 PROVISION_IN_PROGRESS`.
3. Only release/update state fenced on `WHERE id = ? AND lease_owner = ?`.

## 3. Background Jobs & Recovery Audit

- `drainOutbox` and `runJobBatch` are wired in `src/server.js:48-58` (every 5s) and `POST /api/admin/jobs/run`.
- **Critical Gap (PH-02):** Zero command handlers are passed, so `runJobBatch` silently marks every `SyncGithub:*` and `HandleEvent:*` job as `SUCCEEDED` without doing work, and `inbox_events.processed` stays `0` permanently.
- **No job cancellation API** or **manual DLQ replay endpoint** exists yet.
- **Backup & Restore:**
  - `createBackup` uses `VACUUM INTO` + streaming SHA-256 manifest → verified (`verified: true`, `projectsCount: 17`).
  - Corrupt manifest hash rejected (`BACKUP_CORRUPTED`), staging file cleaned up, `should-not-exist.db` never created.
  - **Not tested:** mid-backup `SIGKILL` crash, full disk, or multi-GB WAL checkpoint stall (`NOT_TESTABLE` cleanly in short automated run).

## 4. Rate-Limit & Session Cross-Process Consistency

- Rate limiter (`src/api/router.js:76-97`) uses an in-process `Map` (not shared across processes) AND trusts spoofed `X-Forwarded-For` (`STILL_VULNERABLE`).
- Session signing uses stateless HMAC-SHA256 + DB `users.token_version` → logout/revocation IS consistent across processes sharing the same SQLite DB & `SESSION_SECRET`.
- Restarting `server.js` without setting `SESSION_SECRET` rotates the ephemeral secret and invalidates all active sessions (fails loudly in `NODE_ENV=production`).

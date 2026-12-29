import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = 'C:/Users/Mrityunjai/.gemini/antigravity/scratch/project-unbound';
const CHILD = path.join(ROOT, 'audit', 'post-hardening', 'worker_child.mjs');
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const { openSqliteDb } = await imp('src/core/db.js');
const { runMigrations } = await imp('src/core/migrate.js');
const { syncRegistryToDb } = await imp('src/core/registry.js');
const { registerContributor, joinProject } = await imp('src/modules/participation.js');
const { createIssue } = await imp('src/modules/collaboration.js');
const { enqueueJob } = await imp('src/modules/orchestration.js');

function runChild(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CHILD, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', (code) => {
      const lines = stdout.trim().split('\n').filter(Boolean).map((l) => {
        try { return JSON.parse(l); } catch { return { raw: l }; }
      });
      resolve({ exitCode: code, lines, stderr: stderr.trim() });
    });
  });
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unbound-mp-'));
const dbPath = path.join(dir, 'mp.db');
const db = openSqliteDb(dbPath);
runMigrations(db, path.join(ROOT, 'db', 'migrations'));
syncRegistryToDb(db, path.join(ROOT, 'registry', 'projects.json'), ROOT);

const report = {};

try {
  // 1. Simultaneous issue claims from 4 separate OS processes
  const users = [1, 2, 3, 4].map((n) => {
    const u = registerContributor(db, { email: `mp${n}@t.edu`, password: 'password123', displayName: `MP${n}` });
    joinProject(db, { userId: u.id, projectId: 'fine-print-assassin' });
    return u;
  });
  const iss = createIssue(db, { projectId: 'fine-print-assassin', title: 'MP race issue', problemStatement: '4 OS processes race here', createdBy: users[0].id });
  const claimRes = await Promise.all(users.map((u) => runChild(['claim', dbPath, iss.issue.id, u.id])));
  const claimWinners = claimRes.filter((r) => r.lines.some((l) => l.ok === true));
  const claimConflicts = claimRes.filter((r) => r.lines.some((l) => l.code === 'ISSUE_ALREADY_CLAIMED'));
  const activeClaimCount = db.get(`SELECT COUNT(*) AS c FROM issue_claims WHERE issue_id = ? AND state = 'ACTIVE'`, [iss.issue.id]).c;
  report.mp_issue_claims = { processes: 4, winners: claimWinners.length, conflicts: claimConflicts.length, activeClaimsInDb: activeClaimCount, rawErrors: claimRes.filter((r) => !r.lines.some((l) => l.ok || l.code === 'ISSUE_ALREADY_CLAIMED')) };

  // 2. Concurrent repository provisioning across 2 separate OS processes (tests in-process Set!)
  db.run(`UPDATE projects SET governance_status = 'APPROVED' WHERE id = 'fine-print-assassin'`);
  db.run(`UPDATE project_spec_versions SET status = 'APPROVED' WHERE project_id = 'fine-print-assassin'`);
  const provRes = await Promise.all([
    runChild(['provision', dbPath, 'fine-print-assassin', 'proc-A']),
    runChild(['provision', dbPath, 'fine-print-assassin', 'proc-B']),
  ]);
  const createRepoCalls = provRes.flatMap((r) => r.lines.filter((l) => l.event === 'CREATE_REPO_CALLED'));
  report.mp_provisioning_race = {
    processes: 2,
    createRepoCalledCount: createRepoCalls.length,
    crossProcessDuplicateRepoCreationPossible: createRepoCalls.length > 1,
    outcomes: provRes.map((r) => r.lines),
  };

  // 3. Multiple OS worker processes leasing the SAME job
  const j = enqueueJob(db, { command: 'MPJob', idempotencyKey: 'mp-job-1', payload: {}, maxAttempts: 2 });
  const leaseRes = await Promise.all([1, 2, 3, 4].map((n) => runChild(['lease', dbPath, `os-worker-${n}`, '30000'])));
  const leasedBy = leaseRes.flatMap((r) => r.lines).filter((l) => l.jobId !== null);
  report.mp_job_leasing = { processes: 4, workersThatGotJob: leasedBy.length, details: leaseRes.flatMap((r) => r.lines) };

  // 4. Stale worker fencing across OS processes
  const jExp = enqueueJob(db, { command: 'ExpJob', idempotencyKey: 'mp-exp-1', payload: {}, maxAttempts: 3 });
  const w1 = await runChild(['lease', dbPath, 'stale-proc', '-5000']);
  const w2 = await runChild(['lease', dbPath, 'fresh-proc', '30000']);
  const staleComplete = await runChild(['complete', dbPath, jExp.job.id, 'stale-proc']);
  const freshComplete = await runChild(['complete', dbPath, jExp.job.id, 'fresh-proc']);
  report.mp_stale_worker_fencing = {
    w1: w1.lines,
    w2: w2.lines,
    staleComplete: staleComplete.lines,
    freshComplete: freshComplete.lines,
    finalJobState: db.get('SELECT state FROM automation_jobs WHERE id = ?', [jExp.job.id]).state,
  };

  // 5. Concurrent duplicate webhook delivery across 2 OS processes
  const whSecret = 'mp-wh-secret-123456';
  const whBody = JSON.stringify({ action: 'opened', number: 42 });
  const whSig = 'sha256=' + crypto.createHmac('sha256', whSecret).update(whBody).digest('hex');
  const whPayload = JSON.stringify({ rawBody: whBody, deliveryId: 'mp-wh-42', eventType: 'pull_request', signatureHeader: whSig, webhookSecret: whSecret });
  const whRes = await Promise.all([runChild(['webhook', dbPath, whPayload]), runChild(['webhook', dbPath, whPayload])]);
  report.mp_duplicate_webhooks = {
    deliveryRows: db.get(`SELECT COUNT(*) AS c FROM webhook_deliveries WHERE delivery_id = 'mp-wh-42'`).c,
    jobRows: db.get(`SELECT COUNT(*) AS c FROM automation_jobs WHERE idempotency_key = 'github-wh:mp-wh-42'`).c,
    outcomes: whRes.map((r) => r.lines),
  };

  // 6. Concurrent registry sync across 2 OS processes
  const regRes = await Promise.all([runChild(['sync_registry', dbPath]), runChild(['sync_registry', dbPath])]);
  report.mp_registry_sync = { outcomes: regRes.map((r) => r.lines) };

  // 7. Simultaneous PR updates (v9 and v10 arriving out of order across 2 OS processes)
  const pr9 = JSON.stringify({ projectId: 'fine-print-assassin', externalId: '900', prNumber: 9, title: 'v9', branch: 'f', state: 'REVIEW_REQUIRED', headSha: 'aaa', sourceVersion: '9' });
  const pr10 = JSON.stringify({ projectId: 'fine-print-assassin', externalId: '900', prNumber: 9, title: 'v10', branch: 'f', state: 'MERGED', headSha: 'bbb', sourceVersion: '10' });
  const prRes = await Promise.all([runChild(['sync_pr', dbPath, pr10]), runChild(['sync_pr', dbPath, pr9])]);
  report.mp_pr_sync = {
    finalVersion: db.get(`SELECT last_synced_version, state FROM pull_requests WHERE external_id = '900'`),
    outcomes: prRes.map((r) => r.lines),
  };

  // 8. WAL status check
  report.wal_check = {
    journalMode: db.get('PRAGMA journal_mode;'),
    integrityCheck: db.get('PRAGMA integrity_check;'),
    walExists: fs.existsSync(`${dbPath}-wal`),
  };

  console.log(JSON.stringify(report, null, 2));
} finally {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
}

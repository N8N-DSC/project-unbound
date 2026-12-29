import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { openSqliteDb } from '../src/core/db.js';
import { runMigrations } from '../src/core/migrate.js';
import { loadRegistry, validateRegistry, syncRegistryToDb, detectSpecDrift, resolveSafeSpecPath } from '../src/core/registry.js';
import { grantRole, revokeRole, hasRole, requireRole, signSessionToken, verifySessionToken } from '../src/core/auth.js';
import { registerContributor, loginContributor, linkExternalIdentity, joinProject, transitionMembership } from '../src/modules/participation.js';
import { createIssue, claimIssue, addCollaborator, releaseIssueClaim, findOverlappingIssues, createAdr, approveAdr } from '../src/modules/collaboration.js';
import { ingestGithubWebhook, provisionRepositorySaga, reconcileRepository, syncPullRequestProjection, detectPrFileOverlaps, isNewerVersion } from '../src/modules/github.js';
import { enqueueJob, leaseNextJob, completeJob, failJob, computeBackoffMs, drainOutbox, runJobBatch, createDefaultJobHandlers } from '../src/modules/orchestration.js';
import { recordContribution, openDispute, resolveDispute, createIncident, transitionIncident } from '../src/modules/governance.js';
import { runAdvisoryAi } from '../src/modules/ai.js';
import { buildContextExport } from '../src/modules/context-export.js';
import { storeValidatedUpload } from '../src/modules/uploads.js';
import { createBackup, restoreAndVerifyBackup } from '../src/modules/backup.js';
import { notifyUser } from '../src/modules/notifications.js';
import { createApiHandler, resolveRootDir } from '../src/api/router.js';

const ROOT = resolveRootDir();
const MIGRATIONS = path.join(ROOT, 'db', 'migrations');
const REGISTRY = path.join(ROOT, 'registry', 'projects.json');
const SECRET = 'test-session-secret-0123456789abcdef';

function freshDb() {
  const db = openSqliteDb(':memory:');
  runMigrations(db, MIGRATIONS);
  syncRegistryToDb(db, REGISTRY, ROOT);
  return db;
}

test('registry validates schema strictly, syncs lifecycle updates, and prevents spec_path traversal', () => {
  const { data } = loadRegistry(REGISTRY);
  assert.equal(validateRegistry(data).valid, true);
  assert.equal(data.projects.length, 17);
  assert.throws(() => resolveSafeSpecPath(ROOT, '../package.json'), /specs\//);

  const db = freshDb();
  assert.equal(detectSpecDrift(db, 'fine-print-assassin', ROOT).drifted, false);
  db.run(`UPDATE project_spec_versions SET content_hash = 'deadbeef' WHERE project_id = 'fine-print-assassin'`);
  assert.equal(detectSpecDrift(db, 'fine-print-assassin', ROOT).reason, 'SPEC_HASH_MISMATCH');

  // Regression (BUG-04): lifecycle status updates in registry MUST propagate on sync
  const tmpReg = path.join(os.tmpdir(), `unbound-reg-${process.pid}.json`);
  try {
    const mutated = structuredClone(data);
    mutated.projects[0].governance_status = 'APPROVED';
    mutated.projects[0].updated_at = '2099-01-01T00:00:00Z';
    fs.writeFileSync(tmpReg, JSON.stringify(mutated));
    syncRegistryToDb(db, tmpReg, ROOT);
    assert.equal(db.get(`SELECT governance_status FROM projects WHERE id = 'fine-print-assassin'`).governance_status, 'APPROVED');

    // Invalid schema field rejected
    mutated.projects[0].unexpected_field = 'bad';
    assert.equal(validateRegistry(mutated).valid, false);
  } finally {
    if (fs.existsSync(tmpReg)) fs.unlinkSync(tmpReg);
    db.close();
  }
});

test('migrations are idempotent, detect checksum tampering, and make audit_events append-only', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'unbound-mig-'));
  try {
    fs.writeFileSync(path.join(tmp, '0001_init.sql'), 'CREATE TABLE t (id TEXT PRIMARY KEY);');
    const db = openSqliteDb(':memory:');
    assert.deepEqual(runMigrations(db, tmp), ['0001_init.sql']);
    assert.deepEqual(runMigrations(db, tmp), []);
    fs.writeFileSync(path.join(tmp, '0001_init.sql'), 'CREATE TABLE t (id TEXT PRIMARY KEY, x INT);');
    assert.throws(() => runMigrations(db, tmp), /MIGRATION_CHECKSUM_MISMATCH|changed/);
    db.close();
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  // Regression (BUG-07): audit_events immutable at DB layer
  const db = freshDb();
  registerContributor(db, { email: 'aud@example.edu', password: 'password123', displayName: 'Aud' });
  const row = db.get('SELECT * FROM audit_events LIMIT 1');
  assert.ok(row);
  assert.ok(!row.new_state_json.includes('aud@example.edu'), 'Email must be redacted in audit_events');
  assert.throws(() => db.run('DELETE FROM audit_events'), /append-only/);
  assert.throws(() => db.run(`UPDATE audit_events SET action = 'TAMPERED'`), /append-only/);
  db.close();
});

test('auth, logout token revocation, suspended role revocation, and strictly scoped RBAC', async () => {
  const db = freshDb();
  const alice = registerContributor(db, { email: 'alice@example.edu', password: 'password123', displayName: 'Alice' });
  assert.throws(() => registerContributor(db, { email: 'alice@example.edu', password: 'password123', displayName: 'Alice 2' }), /already exists/);
  const bob = registerContributor(db, { email: 'bob@example.edu', password: 'password123', displayName: 'Alice' });

  linkExternalIdentity(db, { userId: alice.id, provider: 'github', externalId: 'gh_1001', username: 'alice-gh', verified: true });
  assert.throws(() => linkExternalIdentity(db, { userId: bob.id, provider: 'github', externalId: 'gh_1001', username: 'alice-gh' }), /already linked/);

  const sess = loginContributor(db, { email: 'alice@example.edu', password: 'password123' }, SECRET);
  assert.equal(verifySessionToken(`${sess.token}x`, SECRET), null);
  assert.equal(verifySessionToken(signSessionToken({ sub: alice.id }, SECRET, -10), SECRET), null);

  // Scoped RBAC
  const grantId = grantRole(db, { userId: alice.id, scopeType: 'project', projectId: 'fine-print-assassin', role: 'PROJECT_LEAD', reason: 'Pilot lead' });
  assert.equal(hasRole(db, { userId: alice.id, scopeType: 'project', projectId: 'fine-print-assassin', minRole: 'PROJECT_LEAD' }), true);
  assert.equal(hasRole(db, { userId: alice.id, scopeType: 'project', projectId: 'sadak-eye', minRole: 'CONTRIBUTOR' }), false);
  assert.equal(hasRole(db, { userId: alice.id, scopeType: 'org', minRole: 'ORG_ADMIN' }), false);
  assert.throws(() => requireRole(db, { userId: alice.id, scopeType: 'org', minRole: 'ORG_ADMIN' }), /Requires ORG_ADMIN/);
  revokeRole(db, { grantId, actorId: alice.id });

  // Regression (SEC-03): suspending membership revokes project role grants and blocks project actions
  const memBob = joinProject(db, { userId: bob.id, projectId: 'fine-print-assassin' });
  assert.equal(hasRole(db, { userId: bob.id, scopeType: 'project', projectId: 'fine-print-assassin', minRole: 'CONTRIBUTOR' }), true);
  transitionMembership(db, { membershipId: memBob.id, newState: 'SUSPENDED', actorId: alice.id, reason: 'policy violation' });
  assert.equal(hasRole(db, { userId: bob.id, scopeType: 'project', projectId: 'fine-print-assassin', minRole: 'CONTRIBUTOR' }), false);

  // Regression (SEC-02): logout immediately revokes token via token_version
  const api = createApiHandler({ db, rootDir: ROOT, config: { SESSION_SECRET: SECRET } });
  const auth = { Authorization: `Bearer ${sess.token}` };
  assert.equal((await api(new Request('http://localhost/api/me', { headers: auth }))).status, 200);
  assert.equal((await api(new Request('http://localhost/api/auth/logout', { method: 'POST', headers: auth }))).status, 200);
  assert.equal((await api(new Request('http://localhost/api/me', { headers: auth }))).status, 401);
  db.close();
});

test('multi-connection concurrent claims, non-exclusive claims, collaborator gating, ADR rules', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'unbound-race-'));
  const dbPath = path.join(tmp, 'race.db');
  const db1 = openSqliteDb(dbPath);
  const db2 = openSqliteDb(dbPath);
  try {
    runMigrations(db1, MIGRATIONS);
    syncRegistryToDb(db1, REGISTRY, ROOT);
    const a = registerContributor(db1, { email: 'a@example.edu', password: 'password123', displayName: 'Dev A' });
    const b = registerContributor(db1, { email: 'b@example.edu', password: 'password123', displayName: 'Dev B' });
    const outsider = registerContributor(db1, { email: 'o@example.edu', password: 'password123', displayName: 'Outsider' });

    const memA = joinProject(db1, { userId: a.id, projectId: 'fine-print-assassin' });
    joinProject(db1, { userId: a.id, projectId: 'nyay-trace' });
    joinProject(db2, { userId: b.id, projectId: 'fine-print-assassin' });

    // Cross-project module / ADR rejected
    assert.throws(() => createIssue(db1, { projectId: 'fine-print-assassin', title: 'Bad mod', problemStatement: 'Invalid module slug check.', moduleSlug: 'nonexistent', createdBy: a.id }), /does not belong/);

    const created = createIssue(db1, {
      projectId: 'fine-print-assassin',
      title: 'Build recurring subscription fee parser',
      problemStatement: 'Extract recurring monthly charges and price deltas from synthetic CSV invoices.',
      moduleSlug: 'clause-parser',
      createdBy: a.id,
    });
    assert.equal(findOverlappingIssues(db1, { projectId: 'fine-print-assassin', title: 'Recurring subscription fee parser CSV', problemStatement: 'recurring monthly charges price deltas' }).length, 1);

    // Real two-connection race on exclusive issue
    let winners = 0;
    let conflicts = 0;
    for (const [conn, uid] of [[db1, a.id], [db2, b.id]]) {
      try {
        claimIssue(conn, { issueId: created.issue.id, userId: uid });
        winners += 1;
      } catch (e) {
        if (e.code === 'ISSUE_ALREADY_CLAIMED') conflicts += 1;
        else throw e;
      }
    }
    assert.equal(winners, 1);
    assert.equal(conflicts, 1);

    // Regression (BUG-06): outsider cannot join collaboration group
    assert.throws(() => addCollaborator(db1, { issueId: created.issue.id, userId: outsider.id, actorId: outsider.id }), /active project members/i);
    assert.equal(addCollaborator(db1, { issueId: created.issue.id, userId: b.id, actorId: b.id }).length, 1);

    // Regression (BUG-06b): non-exclusive issues allow multiple active claimers
    const nonExcl = createIssue(db1, {
      projectId: 'fine-print-assassin',
      title: 'Write synthetic sample invoices',
      problemStatement: 'Multiple contributors can write independent fixtures.',
      exclusiveClaim: false,
      createdBy: a.id,
    });
    claimIssue(db1, { issueId: nonExcl.issue.id, userId: a.id });
    claimIssue(db2, { issueId: nonExcl.issue.id, userId: b.id });
    assert.equal(db1.get(`SELECT COUNT(*) AS c FROM issue_claims WHERE issue_id = ? AND state = 'ACTIVE'`, [nonExcl.issue.id]).c, 2);

    // Release one claim on non-exclusive keeps issue CLAIMED until last released
    releaseIssueClaim(db1, { issueId: nonExcl.issue.id, actorId: a.id });
    assert.equal(db1.get('SELECT status FROM issues WHERE id = ?', [nonExcl.issue.id]).status, 'CLAIMED');
    releaseIssueClaim(db2, { issueId: nonExcl.issue.id, actorId: b.id });
    assert.equal(db1.get('SELECT status FROM issues WHERE id = ?', [nonExcl.issue.id]).status, 'OPEN');

    // Preserved contributions on departure
    recordContribution(db1, { projectId: 'fine-print-assassin', userId: a.id, kind: 'DOCUMENTATION', summary: 'Fixture guide', actorId: a.id });
    transitionMembership(db1, { membershipId: memA.id, newState: 'LEFT', actorId: a.id });
    assert.equal(db1.all('SELECT * FROM contributions WHERE user_id = ?', [a.id]).length, 1);

    // Regression (BUG-06): ADR duplicate returns 409, self-approval forbidden
    const adr = createAdr(db1, { projectId: 'fine-print-assassin', adrCode: 'ADR-001', title: 'Synthetic only', context: 'Privacy', problem: 'Bank PII', decision: 'Synthetic data', authorId: a.id });
    assert.throws(() => createAdr(db1, { projectId: 'fine-print-assassin', adrCode: 'ADR-001', title: 'Dup ADR', context: 'Privacy', problem: 'Bank PII', decision: 'Other' , authorId: b.id }), (err) => err.status === 409);
    assert.throws(() => approveAdr(db1, { adrId: adr.id, approverId: a.id }), (err) => err.status === 403);
    assert.equal(approveAdr(db1, { adrId: adr.id, approverId: b.id }).status, 'APPROVED');
  } finally {
    db1.close();
    db2.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('webhook rejects forged deliveries WITHOUT poisoning replay ID, saga checks approved spec + repairs drift, numeric PR versions', async () => {
  const db = freshDb();
  const whSecret = 'whsec_test_1234567890';
  const body = JSON.stringify({ action: 'opened', number: 7 });
  const goodSig = `sha256=${crypto.createHmac('sha256', whSecret).update(body).digest('hex')}`;

  // Missing secret fails closed (503)
  assert.throws(() => ingestGithubWebhook(db, { rawBody: body, deliveryId: 'd0', eventType: 'push', signatureHeader: goodSig, webhookSecret: '' }), (e) => e.status === 503);

  // Regression (SEC-01): forged request MUST NOT poison real deliveryId
  assert.throws(() => ingestGithubWebhook(db, { rawBody: body, deliveryId: 'd-real', eventType: 'pull_request', signatureHeader: 'sha256=bad', webhookSecret: whSecret }), /signature/);
  const genuine = ingestGithubWebhook(db, { rawBody: body, deliveryId: 'd-real', eventType: 'pull_request', signatureHeader: goodSig, webhookSecret: whSecret });
  assert.equal(genuine.duplicate, false);
  assert.equal(ingestGithubWebhook(db, { rawBody: body, deliveryId: 'd-real', eventType: 'pull_request', signatureHeader: goodSig, webhookSecret: whSecret }).duplicate, true);

  // Regression (BUG-03): draft v0.2.0 still blocked until project_spec_versions.status === 'APPROVED'
  db.run(`UPDATE projects SET governance_status = 'APPROVED' WHERE id = 'fine-print-assassin'`);
  await assert.rejects(() => provisionRepositorySaga(db, { projectId: 'fine-print-assassin', repoFullName: 'N8N-DSC/fine-print-assassin', actorId: 'sys', githubClient: {} }), /APPROVED/);

  db.run(`UPDATE project_spec_versions SET status = 'APPROVED' WHERE project_id = 'fine-print-assassin'`);
  let deleteCalled = false;
  let rulesCalls = 0;
  const failingClient = {
    async createRepoFromTemplate() { return { id: 999 }; },
    async applyRulesetAndCodeowners() { rulesCalls += 1; },
    async getRepo() { return { id: 999, rulesActive: false }; },
    async deleteRepo() { deleteCalled = true; },
  };
  await assert.rejects(() => provisionRepositorySaga(db, { projectId: 'fine-print-assassin', repoFullName: 'N8N-DSC/fine-print-assassin', actorId: 'sys', githubClient: failingClient }), /preserved/);
  assert.equal(deleteCalled, false);
  assert.equal(rulesCalls, 1);

  // Retry from NEEDS_APPROVAL/DRIFT MUST re-apply ruleset without recreating repo
  const repairClient = {
    async createRepoFromTemplate() { throw new Error('Should not recreate'); },
    async applyRulesetAndCodeowners() { rulesCalls += 1; },
    async getRepo() { return { id: 999, rulesActive: true, defaultBranch: 'main' }; },
  };
  const r1 = await provisionRepositorySaga(db, { projectId: 'fine-print-assassin', repoFullName: 'N8N-DSC/fine-print-assassin', actorId: 'sys', githubClient: repairClient });
  assert.equal(r1.integration.provisioning_state, 'VERIFIED');
  assert.equal(rulesCalls, 2);
  assert.equal((await provisionRepositorySaga(db, { projectId: 'fine-print-assassin', repoFullName: 'N8N-DSC/fine-print-assassin', actorId: 'sys', githubClient: repairClient })).idempotentHit, true);

  // Reconciliation flags drift without deleting
  const rec = await reconcileRepository(db, { projectId: 'fine-print-assassin', githubClient: { async getRepo() { return { rulesActive: false, defaultBranch: 'master' }; } } });
  assert.equal(rec.drifted, true);
  assert.ok(rec.issues.includes('BRANCH_RULESET_DRIFT'));

  // Regression (BUG-01): numeric & timezone PR versions compare properly
  assert.equal(isNewerVersion('10', '9'), true);
  assert.equal(isNewerVersion('2026-12-29T10:00:00Z', '2026-12-29T15:00:00+05:30'), true);
  syncPullRequestProjection(db, { projectId: 'fine-print-assassin', externalId: '10', prNumber: 1, title: 'v9', branch: 'f', state: 'REVIEW_REQUIRED', headSha: 'a', changedFiles: ['src/p.py'], sourceVersion: '9' });
  assert.equal(syncPullRequestProjection(db, { projectId: 'fine-print-assassin', externalId: '10', prNumber: 1, title: 'v10', branch: 'f', state: 'MERGED', headSha: 'b', changedFiles: ['src/p.py'], sourceVersion: '10' }).updated, true);
  syncPullRequestProjection(db, { projectId: 'fine-print-assassin', externalId: '11', prNumber: 2, title: 'a', branch: 'f1', state: 'REVIEW_REQUIRED', headSha: 'c', changedFiles: ['src/x.py'], sourceVersion: '1' });
  syncPullRequestProjection(db, { projectId: 'fine-print-assassin', externalId: '12', prNumber: 3, title: 'b', branch: 'f2', state: 'REVIEW_REQUIRED', headSha: 'd', changedFiles: ['src/x.py'], sourceVersion: '1' });
  assert.equal(detectPrFileOverlaps(db, 'fine-print-assassin').length, 1);
  db.close();
});

test('queue enforces max_attempts on expired leases, worker fencing, outbox drain, and batch execution', async () => {
  const db = freshDb();
  const j1 = enqueueJob(db, { command: 'Crash', idempotencyKey: 'k1', payload: {}, maxAttempts: 1 });
  assert.equal(enqueueJob(db, { command: 'Crash', idempotencyKey: 'k1', payload: {}, maxAttempts: 1 }).deduplicated, true);
  assert.ok(computeBackoffMs(1, 100, 1000, () => 0.5) >= 100);

  // Regression (BUG-02): expired lease at max_attempts moves directly to DEAD_LETTER
  const w1 = leaseNextJob(db, 'w1', -1000);
  const w2 = leaseNextJob(db, 'w2', 30000);
  assert.equal(w2, null);
  assert.equal(db.get('SELECT state FROM automation_jobs WHERE id = ?', [j1.job.id]).state, 'DEAD_LETTER');
  assert.equal(completeJob(db, { jobId: j1.job.id, workerId: 'w1', attemptId: w1.attemptId }).fencedOut, true);

  // Stale worker cannot clobber newer active lease
  const j2 = enqueueJob(db, { command: 'Slow', idempotencyKey: 'k2', payload: {}, maxAttempts: 3 });
  const a1 = leaseNextJob(db, 'wA', -1000);
  const a2 = leaseNextJob(db, 'wB', 30000);
  assert.equal(a2.lease_owner, 'wB');
  assert.equal(completeJob(db, { jobId: j2.job.id, workerId: 'wA', attemptId: a1.attemptId }).fencedOut, true);
  assert.equal(failJob(db, { jobId: j2.job.id, workerId: 'wA', attemptId: a1.attemptId, error: 'stale' }).fencedOut, true);
  assert.equal(completeJob(db, { jobId: j2.job.id, workerId: 'wB', attemptId: a2.attemptId }).completed, true);

  // Outbox drain & job dispatcher
  registerContributor(db, { email: 'disp@example.edu', password: 'password123', displayName: 'Disp' });
  const drained = drainOutbox(db);
  assert.equal(drained.dispatched, 1);
  const ran = await runJobBatch(db, { workerId: 'test-w', handlers: createDefaultJobHandlers(db) });
  assert.equal(ran.succeeded, 1);
  db.close();
});

test('governance blocks self-adjudication, invalid incident jumps, and self-verification', () => {
  const db = freshDb();
  const a = registerContributor(db, { email: 'ga@example.edu', password: 'password123', displayName: 'GA' });
  const b = registerContributor(db, { email: 'gb@example.edu', password: 'password123', displayName: 'GB' });
  const ind = registerContributor(db, { email: 'ind@example.edu', password: 'password123', displayName: 'IND' });

  const d = openDispute(db, { projectId: 'fine-print-assassin', raisedBy: a.id, againstUserId: b.id, reason: 'Missing co-author credit.' });
  assert.throws(() => resolveDispute(db, { disputeId: d.id, resolverId: a.id, status: 'RESOLVED', resolution: 'Self approve' }), /cannot adjudicate/);
  assert.equal(resolveDispute(db, { disputeId: d.id, resolverId: ind.id, status: 'RESOLVED', resolution: 'Verified co-authorship via PR history.' }).status, 'RESOLVED');

  const inc = createIncident(db, { projectId: 'fine-print-assassin', severity: 'HIGH', incidentType: 'WEBHOOK_STORM', title: 'Duplicate webhook burst', detectionSource: 'monitor', ownerId: a.id });
  assert.throws(() => transitionIncident(db, { incidentId: inc.id, newState: 'RESOLVED', actorId: ind.id }), /verification/);
  assert.throws(() => transitionIncident(db, { incidentId: inc.id, newState: 'RESOLVED', actorId: a.id, verifiedBy: a.id, resolution: 'Fixed myself' }), /self-verify/i);
  assert.equal(transitionIncident(db, { incidentId: inc.id, newState: 'RESOLVED', actorId: ind.id, verifiedBy: ind.id, resolution: 'Rate limiter verified.' }).state, 'RESOLVED');
  assert.throws(() => transitionIncident(db, { incidentId: inc.id, newState: 'DETECTED', actorId: ind.id }), /Cannot transition/);
  db.close();
});

test('optional AI adapter enforces fallback, NIM dev-only, and secret blocking', async () => {
  assert.equal((await runAdvisoryAi({ config: { AI_ENABLED: 'false' }, task: 's', inputText: 'hi' })).mode, 'deterministic_fallback');
  await assert.rejects(() => runAdvisoryAi({ config: { AI_ENABLED: 'true', AI_PROVIDER: 'nvidia-nim' }, task: 't', inputText: 'x', envMode: 'production' }), /production/);
  await assert.rejects(() => runAdvisoryAi({ config: { AI_ENABLED: 'true', AI_PROVIDER: 'ollama' }, task: 't', inputText: 'x' }), /excluded/);
  assert.equal((await runAdvisoryAi({ config: { AI_ENABLED: 'true', AI_PROVIDER: 'gemini' }, task: 't', inputText: 'token ghp_1234567890abcdefghij123456' })).fallbackReason, 'BLOCKED_SECRET_DETECTED');
  assert.equal((await runAdvisoryAi({ config: { AI_ENABLED: 'true', AI_PROVIDER: 'gemini' }, task: 't', inputText: 'ok', providerFn: async () => ({ summary: 'x', authority: 'MERGE' }) })).fallbackReason, 'INVALID_AI_OUTPUT_SCHEMA');
  assert.equal((await runAdvisoryAi({ config: { AI_ENABLED: 'true', AI_PROVIDER: 'groq' }, task: 't', inputText: 'ok', providerFn: async () => { throw new Error('429'); } })).fallbackReason, 'AI_PROVIDER_ERROR');
});

test('context export scans ALL fields, upload traversal & orphans prevented, backup staging verified', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'unbound-io-'));
  const db = openSqliteDb(path.join(tmp, 'live.db'));
  try {
    runMigrations(db, MIGRATIONS);
    syncRegistryToDb(db, REGISTRY, ROOT);
    const u = registerContributor(db, { email: 'up@example.edu', password: 'password123', displayName: 'Uploader' });
    joinProject(db, { userId: u.id, projectId: 'fine-print-assassin' });

    // Regression (SEC-04): secret inside issue title MUST block export
    createIssue(db, { projectId: 'fine-print-assassin', title: 'Bad ghp_1234567890abcdefghij123456', problemStatement: 'Test leak check', createdBy: u.id });
    assert.throws(() => buildContextExport(db, { projectId: 'fine-print-assassin', rootDir: ROOT, format: 'JSON' }), (err) => err.code === 'SECRET_IN_EXPORT');
    db.run(`UPDATE issues SET title = 'Clean title'`);
    assert.equal(buildContextExport(db, { projectId: 'fine-print-assassin', rootDir: ROOT, format: 'JSON', persistRecord: false }).exportId, null);

    // Regression (SEC-06): upload traversal & script-in-text blocked, zero orphan files
    const uploadsDir = path.join(tmp, 'uploads');
    assert.throws(() => storeValidatedUpload(db, { projectId: '../escape', uploaderId: u.id, filename: 'ok.txt', buffer: Buffer.from('x'), declaredMime: 'text/plain', uploadsDir }), /Invalid projectId/);
    assert.equal(fs.existsSync(path.join(tmp, 'escape')), false);
    assert.throws(() => storeValidatedUpload(db, { projectId: 'fine-print-assassin', uploaderId: u.id, filename: 'xss.txt', buffer: Buffer.from('<script>alert(1)</script>'), declaredMime: 'text/plain', uploadsDir }), /signature/);

    const saved = storeValidatedUpload(db, { projectId: 'fine-print-assassin', uploaderId: u.id, filename: '../../evil.pdf', buffer: Buffer.from('%PDF-1.4\n'), declaredMime: 'application/pdf', uploadsDir });
    assert.equal(saved.visibility, 'PRIVATE');
    assert.equal(saved.original_name, 'evil.pdf');

    // Notifications dedup
    assert.equal(notifyUser(db, { userId: u.id, eventId: 'e1', title: 'Hi', body: 'Welcome' }).deduplicated, false);
    assert.equal(notifyUser(db, { userId: u.id, eventId: 'e1', title: 'Hi', body: 'Welcome' }).deduplicated, true);

    // Backup & atomic staging restore verification
    const { backupFile } = createBackup(db, path.join(tmp, 'backups'));
    const restored = restoreAndVerifyBackup(backupFile, path.join(tmp, 'restored.db'));
    assert.equal(restored.verified, true);
    assert.equal(restored.projectsCount, 17);
    fs.appendFileSync(backupFile, 'corrupt');
    assert.throws(() => restoreAndVerifyBackup(backupFile, path.join(tmp, 'bad-target.db')), /checksum/);
    assert.equal(fs.existsSync(path.join(tmp, 'bad-target.db')), false);
  } finally {
    db.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('HTTP API regressions: expired force-release, attribution spoof, anon export write spam, uploads route', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'unbound-api-'));
  const db = freshDb();
  try {
    const handle = createApiHandler({ db, rootDir: ROOT, config: { SESSION_SECRET: SECRET, UPLOADS_DIR: tmp, UPLOADS_ENABLED: 'true' } });
    const req = (url, opts = {}) => handle(new Request(`http://localhost${url}`, opts));

    // Anon GET /export does NOT write DB rows
    const beforeExp = db.get('SELECT COUNT(*) AS c FROM context_exports').c;
    assert.equal((await req('/api/projects/fine-print-assassin/export?format=MARKDOWN')).status, 200);
    assert.equal(db.get('SELECT COUNT(*) AS c FROM context_exports').c, beforeExp);

    // Register two users
    const r1 = await (await req('/api/auth/register', { method: 'POST', body: JSON.stringify({ email: 'u1@example.edu', password: 'password123', displayName: 'U1' }) })).json();
    const r2 = await (await req('/api/auth/register', { method: 'POST', body: JSON.stringify({ email: 'u2@example.edu', password: 'password123', displayName: 'U2' }) })).json();
    const t1 = (await (await req('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'u1@example.edu', password: 'password123' }) })).json()).token;
    const t2 = (await (await req('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'u2@example.edu', password: 'password123' }) })).json()).token;
    const h1 = { Authorization: `Bearer ${t1}`, 'Content-Type': 'application/json' };
    const h2 = { Authorization: `Bearer ${t2}`, 'Content-Type': 'application/json' };

    await req('/api/projects/fine-print-assassin/join', { method: 'POST', headers: h1, body: '{}' });
    await req('/api/projects/fine-print-assassin/join', { method: 'POST', headers: h2, body: '{}' });
    const iss = await (await req('/api/projects/fine-print-assassin/issues', { method: 'POST', headers: h1, body: JSON.stringify({ title: 'API test issue', problemStatement: 'Verify authz protections end-to-end.' }) })).json();
    await req(`/api/issues/${iss.issue.id}/claim`, { method: 'POST', headers: h1, body: '{}' });

    // Regression (SEC-02): expired coordinator cannot force-release
    grantRole(db, { userId: r2.user.id, scopeType: 'project', projectId: 'fine-print-assassin', role: 'MODULE_COORDINATOR', expiresAt: '2020-01-01T00:00:00Z' });
    assert.equal((await req(`/api/issues/${iss.issue.id}/release`, { method: 'POST', headers: h2, body: '{}' })).status, 403);

    // Regression (SEC-02b): contributor cannot spoof attribution to another userId
    assert.equal((await req('/api/projects/fine-print-assassin/contributions', { method: 'POST', headers: h2, body: JSON.stringify({ userId: r1.user.id, kind: 'CODE', summary: 'Spoof attempt' }) })).status, 403);

    // Upload route gated & works for active member
    const up = await req('/api/projects/fine-print-assassin/uploads', {
      method: 'POST',
      headers: h1,
      body: JSON.stringify({ filename: 'note.txt', mimeType: 'text/plain', contentBase64: Buffer.from('synthetic note').toString('base64') }),
    });
    assert.equal(up.status, 201);
    assert.equal((await req('/api/projects/sadak-eye/uploads', { headers: h1 })).status, 403);
    assert.equal((await req('/api/admin/audit', { headers: h1 })).status, 403);

    // Admin jobs/run drains outbox
    grantRole(db, { userId: r1.user.id, scopeType: 'org', role: 'ORG_ADMIN' });
    assert.equal((await req('/api/admin/jobs/run', { method: 'POST', headers: h1 })).status, 200);
  } finally {
    db.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

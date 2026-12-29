import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = 'C:/Users/Mrityunjai/.gemini/antigravity/scratch/project-unbound';
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const { openSqliteDb } = await imp('src/core/db.js');
const { runMigrations } = await imp('src/core/migrate.js');
const { syncRegistryToDb, resolveSafeSpecPath } = await imp('src/core/registry.js');
const { grantRole, hasRole, signSessionToken, verifySessionToken, revokeUserSessions } = await imp('src/core/auth.js');
const { recordAudit } = await imp('src/core/audit.js');
const { registerContributor, loginContributor, joinProject, transitionMembership } = await imp('src/modules/participation.js');
const { createIssue, claimIssue, addCollaborator, createAdr, approveAdr } = await imp('src/modules/collaboration.js');
const { ingestGithubWebhook, provisionRepositorySaga, reconcileRepository, syncPullRequestProjection } = await imp('src/modules/github.js');
const { enqueueJob, leaseNextJob, completeJob, failJob, drainOutbox, runJobBatch } = await imp('src/modules/orchestration.js');
const { openDispute, resolveDispute, createIncident, transitionIncident } = await imp('src/modules/governance.js');
const { buildContextExport } = await imp('src/modules/context-export.js');
const { storeValidatedUpload } = await imp('src/modules/uploads.js');
const { createBackup, restoreAndVerifyBackup } = await imp('src/modules/backup.js');
const { createApiHandler } = await imp('src/api/router.js');

const MIGRATIONS = path.join(ROOT, 'db', 'migrations');
const REGISTRY = path.join(ROOT, 'registry', 'projects.json');
const SECRET = 'audit-secret-key-0123456789abcdef';
const WH_SECRET = 'audit-webhook-secret-0123456789';

function makeTempDb(name = 'audit.db') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unbound-ph-audit-'));
  const dbPath = path.join(dir, name);
  const db = openSqliteDb(dbPath);
  runMigrations(db, MIGRATIONS);
  syncRegistryToDb(db, REGISTRY, ROOT);
  return { dir, dbPath, db };
}

const results = {};
const record = (key, data) => { results[key] = data; };

// === A. WEBHOOKS ===
{
  const { dir, db } = makeTempDb('wh.db');
  try {
    const body = JSON.stringify({ action: 'opened' });
    const sig = (s, b = body) => 'sha256=' + crypto.createHmac('sha256', s).update(b).digest('hex');

    // A1: Forged deliveryId replay poisoning
    let forgedErr = null;
    try {
      ingestGithubWebhook(db, { rawBody: body, deliveryId: 'victim-1', eventType: 'pull_request', signatureHeader: 'sha256=bad', webhookSecret: WH_SECRET });
    } catch (e) { forgedErr = { status: e.status, code: e.code }; }
    const rowsAfterForged = db.get('SELECT COUNT(*) AS c FROM webhook_deliveries').c;
    const validAfterForged = ingestGithubWebhook(db, { rawBody: body, deliveryId: 'victim-1', eventType: 'pull_request', signatureHeader: sig(WH_SECRET), webhookSecret: WH_SECRET });

    // A2: Missing secret
    let missingSecretErr = null;
    try {
      ingestGithubWebhook(db, { rawBody: body, deliveryId: 'miss-1', eventType: 'push', signatureHeader: sig(WH_SECRET), webhookSecret: '' });
    } catch (e) { missingSecretErr = { status: e.status, code: e.code }; }

    // A3: Oversized body (>2 MB)
    const bigBody = 'x'.repeat(2 * 1024 * 1024 + 10);
    let bigErr = null;
    try {
      ingestGithubWebhook(db, { rawBody: bigBody, deliveryId: 'big-1', eventType: 'push', signatureHeader: sig(WH_SECRET, bigBody), webhookSecret: WH_SECRET });
    } catch (e) { bigErr = { status: e.status, code: e.code }; }

    // A4: Valid signature on NON-JSON garbage body
    const garbage = 'not json {{{';
    const garbageRes = ingestGithubWebhook(db, { rawBody: garbage, deliveryId: 'garb-1', eventType: 'push', signatureHeader: sig(WH_SECRET, garbage), webhookSecret: WH_SECRET });

    // A5: Duplicate valid delivery
    const dupRes = ingestGithubWebhook(db, { rawBody: body, deliveryId: 'victim-1', eventType: 'pull_request', signatureHeader: sig(WH_SECRET), webhookSecret: WH_SECRET });

    // A6: Unbounded eventType/deliveryId accepted when signed
    const hugeEventRes = ingestGithubWebhook(db, { rawBody: body, deliveryId: 'ev-' + 'a'.repeat(500), eventType: 'e'.repeat(500), signatureHeader: sig(WH_SECRET), webhookSecret: WH_SECRET });

    record('A_webhooks', {
      forgedErr,
      rowsInsertedOnForged: rowsAfterForged,
      validAcceptedAfterForged: !validAfterForged.duplicate,
      missingSecretErr,
      oversizedErr: bigErr,
      nonJsonGarbageAccepted: garbageRes.accepted,
      duplicateDetected: dupRes.duplicate,
      hugeHeadersAccepted: hugeEventRes.accepted,
    });
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// === B. AUTHORIZATION ===
{
  const { dir, db } = makeTempDb('authz.db');
  try {
    const api = createApiHandler({ db, rootDir: ROOT, config: { SESSION_SECRET: SECRET, AUTH_RATE_LIMIT: 1000 } });
    const req = (u, o = {}) => api(new Request(`http://localhost${u}`, o));

    const u1 = registerContributor(db, { email: 'u1@t.edu', password: 'password123', displayName: 'U1' });
    const u2 = registerContributor(db, { email: 'u2@t.edu', password: 'password123', displayName: 'U2' });
    const u3 = registerContributor(db, { email: 'u3@t.edu', password: 'password123', displayName: 'U3' });
    const t1 = loginContributor(db, { email: 'u1@t.edu', password: 'password123' }, SECRET).token;
    const t2 = loginContributor(db, { email: 'u2@t.edu', password: 'password123' }, SECRET).token;
    const t3 = loginContributor(db, { email: 'u3@t.edu', password: 'password123' }, SECRET).token;
    const h = (t) => ({ Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' });

    const m1 = joinProject(db, { userId: u1.id, projectId: 'fine-print-assassin' });
    joinProject(db, { userId: u2.id, projectId: 'fine-print-assassin' });
    const iss = createIssue(db, { projectId: 'fine-print-assassin', title: 'Authz target', problemStatement: 'Testing role checks.', createdBy: u2.id });
    claimIssue(db, { issueId: iss.issue.id, userId: u2.id });

    // Suspend u1
    transitionMembership(db, { membershipId: m1.id, newState: 'SUSPENDED', actorId: u2.id });
    const suspIssue = (await req('/api/projects/fine-print-assassin/issues', { method: 'POST', headers: h(t1), body: JSON.stringify({ title: 'Susp issue', problemStatement: 'Should be forbidden' }) })).status;
    const suspHasRole = hasRole(db, { userId: u1.id, scopeType: 'project', projectId: 'fine-print-assassin', minRole: 'CONTRIBUTOR' });

    // Revoked membership
    const m3 = joinProject(db, { userId: u3.id, projectId: 'fine-print-assassin' });
    transitionMembership(db, { membershipId: m3.id, newState: 'REVOKED', actorId: u2.id });
    const revIssue = (await req('/api/projects/fine-print-assassin/issues', { method: 'POST', headers: h(t3), body: JSON.stringify({ title: 'Rev issue', problemStatement: 'Should be forbidden' }) })).status;
    const revRejoin = (await req('/api/projects/fine-print-assassin/join', { method: 'POST', headers: h(t3), body: '{}' })).status;

    // Expired temp role
    grantRole(db, { userId: u3.id, scopeType: 'project', projectId: 'fine-print-assassin', role: 'MODULE_COORDINATOR', expiresAt: '2020-01-01T00:00:00Z' });
    const expForceRelease = (await req(`/api/issues/${iss.issue.id}/release`, { method: 'POST', headers: h(t3), body: '{}' })).status;

    // Cross-project escalation: PROJECT_LEAD on fine-print-assassin tries sadak-eye & org admin
    grantRole(db, { userId: u2.id, scopeType: 'project', projectId: 'fine-print-assassin', role: 'PROJECT_LEAD' });
    const crossProj = (await req('/api/projects/sadak-eye/issues', { method: 'POST', headers: h(t2), body: JSON.stringify({ title: 'Cross proj', problemStatement: 'Should fail 403' }) })).status;
    const crossOrg = (await req('/api/admin/audit', { headers: h(t2) })).status;

    // Attribution spoofing
    const spoofByLead = (await req('/api/projects/fine-print-assassin/contributions', { method: 'POST', headers: h(t2), body: JSON.stringify({ userId: u3.id, kind: 'CODE', summary: 'Lead creds u3' }) })).status;
    const u4 = registerContributor(db, { email: 'u4@t.edu', password: 'password123', displayName: 'U4' });
    const t4 = loginContributor(db, { email: 'u4@t.edu', password: 'password123' }, SECRET).token;
    joinProject(db, { userId: u4.id, projectId: 'fine-print-assassin' });
    const spoofByContrib = (await req('/api/projects/fine-print-assassin/contributions', { method: 'POST', headers: h(t4), body: JSON.stringify({ userId: u2.id, kind: 'CODE', summary: 'Spoof by contrib' }) })).status;

    // NEW CHECK: evidenceUrl javascript: scheme & coAuthors non-string validation
    const jsUrlContrib = (await req('/api/projects/fine-print-assassin/contributions', { method: 'POST', headers: h(t4), body: JSON.stringify({ kind: 'CODE', summary: 'Check js url', evidenceUrl: 'javascript:alert(1)', coAuthors: [{ nested: true }] }) })).status;

    // Non-member dispute/incident/collaborator
    const u5 = registerContributor(db, { email: 'u5@t.edu', password: 'password123', displayName: 'U5' });
    const t5 = loginContributor(db, { email: 'u5@t.edu', password: 'password123' }, SECRET).token;
    const nonMemDispute = (await req('/api/disputes', { method: 'POST', headers: h(t5), body: JSON.stringify({ projectId: 'fine-print-assassin', reason: 'Outsider dispute attempt' }) })).status;
    const nonMemIncident = (await req('/api/incidents', { method: 'POST', headers: h(t5), body: JSON.stringify({ projectId: 'fine-print-assassin', severity: 'LOW', title: 'Outsider inc' }) })).status;
    const nonMemCollab = (await req(`/api/issues/${iss.issue.id}/collaborators`, { method: 'POST', headers: h(t5), body: '{}' })).status;

    // NEW CHECK: ORG-level incident (projectId omitted) by non-member user!
    const orgIncidentByAnyUser = (await req('/api/incidents', { method: 'POST', headers: h(t5), body: JSON.stringify({ severity: 'CRITICAL', title: 'Fake org incident by random user' }) })).status;

    // NEW CHECK: cross-project contributionId inside dispute!
    joinProject(db, { userId: u4.id, projectId: 'sadak-eye' });
    const sadakContrib = (await (await req('/api/projects/sadak-eye/contributions', { method: 'POST', headers: h(t4), body: JSON.stringify({ kind: 'CODE', summary: 'Sadak work' }) })).json()).contribution;
    const crossProjDisputeRef = (await req('/api/disputes', { method: 'POST', headers: h(t4), body: JSON.stringify({ projectId: 'fine-print-assassin', contributionId: sadakContrib.id, reason: 'Cross project contribution reference' }) })).status;

    // NEW CHECK: re-resolving an already RESOLVED dispute
    grantRole(db, { userId: u2.id, scopeType: 'org', role: 'ORG_ADMIN' });
    const dispObj = (await (await req('/api/disputes', { method: 'POST', headers: h(t4), body: JSON.stringify({ projectId: 'fine-print-assassin', reason: 'Valid dispute reason here' }) })).json()).dispute;
    const res1 = (await req(`/api/disputes/${dispObj.id}/resolve`, { method: 'POST', headers: h(t2), body: JSON.stringify({ status: 'RESOLVED', resolution: 'First resolution decision.' }) })).status;
    const res2 = (await req(`/api/disputes/${dispObj.id}/resolve`, { method: 'POST', headers: h(t2), body: JSON.stringify({ status: 'DISMISSED', resolution: 'Overwrote prior resolution!' }) })).status;

    record('B_authorization', {
      suspendedIssueStatus: suspIssue,
      suspendedHasRole: suspHasRole,
      revokedIssueStatus: revIssue,
      revokedRejoinStatus: revRejoin,
      expiredForceReleaseStatus: expForceRelease,
      crossProjectIssueStatus: crossProj,
      crossOrgAdminStatus: crossOrg,
      spoofByContribStatus: spoofByContrib,
      creditByLeadStatus: spoofByLead,
      jsUrlAndBadCoAuthorsStatus: jsUrlContrib,
      nonMemberDisputeStatus: nonMemDispute,
      nonMemberProjectIncidentStatus: nonMemIncident,
      nonMemberCollabStatus: nonMemCollab,
      orgIncidentByRandomUserStatus: orgIncidentByAnyUser,
      crossProjectDisputeContributionRefStatus: crossProjDisputeRef,
      disputeReResolveOverwritesStatus: { first: res1, second: res2 },
    });
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// === C. CONTEXT EXPORTS ===
{
  const { dir, db } = makeTempDb('exp.db');
  try {
    const api = createApiHandler({ db, rootDir: ROOT, config: { SESSION_SECRET: SECRET, EXPORT_RATE_LIMIT: 1000 } });
    const u = registerContributor(db, { email: 'c@t.edu', password: 'password123', displayName: 'User C' });
    joinProject(db, { userId: u.id, projectId: 'fine-print-assassin' });

    // C1: GitHub PAT in issue title
    createIssue(db, { projectId: 'fine-print-assassin', title: 'Issue ghp_1234567890abcdefghij123456', problemStatement: 'valid problem text check', createdBy: u.id });
    let patBlocked = false;
    try { buildContextExport(db, { projectId: 'fine-print-assassin', rootDir: ROOT, format: 'JSON' }); } catch (e) { patBlocked = e.code === 'SECRET_IN_EXPORT'; }
    db.run(`UPDATE issues SET title = 'Clean issue'`);

    // C2: Groq key in ADR decision
    createAdr(db, { projectId: 'fine-print-assassin', adrCode: 'ADR-C1', title: 'Title C1', context: 'ctx ctx', problem: 'prob prob', decision: 'gsk_1234567890abcdefghij123456', authorId: u.id });
    let groqBlocked = false;
    try { buildContextExport(db, { projectId: 'fine-print-assassin', rootDir: ROOT, format: 'JSON' }); } catch (e) { groqBlocked = e.code === 'SECRET_IN_EXPORT'; }

    // C3: NEW CHECK — OpenAI/AWS/Slack/basic-auth URL secrets NOT in SECRET_PATTERNS!
    db.run(`UPDATE architecture_decisions SET decision = 'AWS AKIAIOSFODNN7EXAMPLE slack xoxb-123456789012-abcdef12345678 url https://admin:supersecret@db.local'`);
    const expBypass = buildContextExport(db, { projectId: 'fine-print-assassin', rootDir: ROOT, format: 'JSON', persistRecord: false });

    // C4: Anonymous export DB write check
    db.run(`UPDATE architecture_decisions SET decision = 'clean decision'`);
    const before = db.get('SELECT COUNT(*) AS c FROM context_exports').c;
    const anonRes = await api(new Request('http://localhost/api/projects/fine-print-assassin/export?format=JSON'));
    const anonBody = await anonRes.json();
    const after = db.get('SELECT COUNT(*) AS c FROM context_exports').c;

    // C5: Does anonymous export expose PROPOSED/internal ADRs & open issues?
    const exposesProposedAdr = anonBody.content.includes('ADR-C1');

    // C6: Spec path traversal via DB
    db.run(`UPDATE projects SET spec_path = '../package.json' WHERE id = 'fine-print-assassin'`);
    let specTravBlocked = false;
    try { buildContextExport(db, { projectId: 'fine-print-assassin', rootDir: ROOT, format: 'JSON', persistRecord: false }); } catch (e) { specTravBlocked = e.code === 'INVALID_SPEC_PATH'; }

    record('C_exports', {
      issueTitlePatBlocked: patBlocked,
      adrDecisionGroqBlocked: groqBlocked,
      otherSecretsLeakedAwsSlackBasicAuth: {
        awsLeaked: expBypass.content.includes('AKIAIOSFODNN7EXAMPLE'),
        slackLeaked: expBypass.content.includes('xoxb-123456789012-abcdef12345678'),
        basicAuthUrlLeaked: expBypass.content.includes('admin:supersecret'),
      },
      anonExportStatus: anonRes.status,
      anonWritesDbRows: after - before,
      anonExposesProposedInternalAdr: exposesProposedAdr,
      specPathTraversalBlocked: specTravBlocked,
    });
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// === D. UPLOADS ===
{
  const { dir, db } = makeTempDb('upl.db');
  const uploadsDir = path.join(dir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  try {
    const u = registerContributor(db, { email: 'd@t.edu', password: 'password123', displayName: 'User D' });
    joinProject(db, { userId: u.id, projectId: 'fine-print-assassin' });

    const tryUpload = (opts) => {
      try { storeValidatedUpload(db, { uploaderId: u.id, uploadsDir, ...opts }); return { ok: true }; }
      catch (e) { return { ok: false, code: e.code, status: e.status }; }
    };

    const trav = tryUpload({ projectId: '../escape', filename: 'a.txt', buffer: Buffer.from('ok'), declaredMime: 'text/plain' });
    const badJson = tryUpload({ projectId: 'fine-print-assassin', filename: 'a.json', buffer: Buffer.from('{bad'), declaredMime: 'application/json' });
    const fakePdf = tryUpload({ projectId: 'fine-print-assassin', filename: 'a.pdf', buffer: Buffer.from('MZexe'), declaredMime: 'application/pdf' });
    const oversized = tryUpload({ projectId: 'fine-print-assassin', filename: 'big.txt', buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 'a'), declaredMime: 'text/plain' });
    // NEW CHECK: <script> AFTER byte 4096!
    const lateScript = Buffer.concat([Buffer.alloc(5000, 'a'), Buffer.from('<script>alert(1)</script>')]);
    const lateScriptRes = tryUpload({ projectId: 'fine-print-assassin', filename: 'late.txt', buffer: lateScript, declaredMime: 'text/plain' });
    // NEW CHECK: Symlink attack inside uploadsDir
    const outsideDir = path.join(dir, 'outside');
    fs.mkdirSync(outsideDir, { recursive: true });
    let symlinkTested = false;
    let symlinkEscaped = false;
    try {
      fs.symlinkSync(outsideDir, path.join(uploadsDir, 'sadak-eye'), 'junction');
      symlinkTested = true;
      joinProject(db, { userId: u.id, projectId: 'sadak-eye' });
      const symRes = tryUpload({ projectId: 'sadak-eye', filename: 'sym.txt', buffer: Buffer.from('escaped via symlink'), declaredMime: 'text/plain' });
      symlinkEscaped = symRes.ok && fs.readdirSync(outsideDir).length > 0;
    } catch (e) {
      symlinkTested = false;
    }
    // Check orphan file on DB FK failure
    const fkFail = tryUpload({ projectId: 'nonexistent-proj', filename: 'ok.txt', buffer: Buffer.from('ok'), declaredMime: 'text/plain' });
    const orphanExists = fs.existsSync(path.join(uploadsDir, 'nonexistent-proj'));

    // Check EXIF stripping on JPEG (APP1 Exif marker 0xFF 0xE1)
    const jpegWithExif = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x10, ...Buffer.from('Exif\0\0GPSDATA!')]);
    const savedJpeg = storeValidatedUpload(db, { projectId: 'fine-print-assassin', uploaderId: u.id, filename: 'photo.jpg', buffer: jpegWithExif, declaredMime: 'image/jpeg', uploadsDir });
    const diskBytes = fs.readFileSync(path.join(uploadsDir, savedJpeg.stored_key));
    const exifPreserved = diskBytes.includes(Buffer.from('GPSDATA!'));

    record('D_uploads', {
      projectIdTraversal: trav,
      invalidJson: badJson,
      fakePdf,
      oversized,
      lateScriptAfter4KB: lateScriptRes,
      symlinkTested,
      symlinkEscaped,
      fkFailureOrphanExists: orphanExists,
      fkFailureResult: fkFail,
      exifMetadataPreservedOnDisk: exifPreserved,
    });
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// === E. DATABASE & AUDIT ===
{
  const { dir, db } = makeTempDb('aud.db');
  try {
    registerContributor(db, { email: 'secret.person@example.edu', password: 'password123', displayName: 'SP' });
    let updateBlocked = false;
    let deleteBlocked = false;
    try { db.run(`UPDATE audit_events SET action = 'X'`); } catch (e) { updateBlocked = /append-only/.test(e.message); }
    try { db.run(`DELETE FROM audit_events`); } catch (e) { deleteBlocked = /append-only/.test(e.message); }

    // Trigger bypass test (by DB owner dropping trigger)
    let triggerBypassableByDbOwner = false;
    db.exec('DROP TRIGGER trg_audit_events_no_delete;');
    db.run('DELETE FROM audit_events');
    triggerBypassableByDbOwner = db.get('SELECT COUNT(*) AS c FROM audit_events').c === 0;

    // Free-text secret in audit reason / authorization_context / string field
    recordAudit(db, { action: 'TEST', resourceType: 't', resourceId: '1', authorizationContext: 'Bearer ghp_1234567890abcdefghij123456', newState: { reason: 'leaked ghp_1234567890abcdefghij123456 and alice@example.edu' } });
    const latest = db.get('SELECT * FROM audit_events ORDER BY created_at DESC LIMIT 1');

    record('E_audit', {
      updateBlockedByTrigger: updateBlocked,
      deleteBlockedByTrigger: deleteBlocked,
      triggerBypassableByDbOwner,
      freeTextTokenLeakedInAuditNewState: latest.new_state_json.includes('ghp_1234567890abcdefghij123456'),
      freeTextEmailLeakedInAuditNewState: latest.new_state_json.includes('alice@example.edu'),
      authCtxLeakedInAudit: latest.authorization_context.includes('ghp_1234567890abcdefghij123456'),
    });
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// === F. ORCHESTRATION, RATE LIMIT SPOOFING, PASSWORD DOS, BACKUP, MISC ===
{
  const { dir, dbPath, db } = makeTempDb('misc.db');
  try {
    // F1: Silent job completion with NO handler registered!
    enqueueJob(db, { command: 'SyncGithub:pull_request', idempotencyKey: 'silent-1', payload: { pr: 123 } });
    const batchRes = await runJobBatch(db, { workerId: 'no-handler-worker' });
    const jobState = db.get(`SELECT state FROM automation_jobs WHERE idempotency_key = 'silent-1'`).state;

    // F2: inbox_events never marked processed=1
    const body = JSON.stringify({ action: 'opened' });
    const sig = 'sha256=' + crypto.createHmac('sha256', WH_SECRET).update(body).digest('hex');
    ingestGithubWebhook(db, { rawBody: body, deliveryId: 'inb-test', eventType: 'pull_request', signatureHeader: sig, webhookSecret: WH_SECRET });
    await runJobBatch(db, { workerId: 'no-handler-worker' });
    const inboxRow = db.get(`SELECT processed FROM inbox_events WHERE event_id = 'github:inb-test'`);

    // F3: X-Forwarded-For rate-limit bypass!
    const api = createApiHandler({ db, rootDir: ROOT, config: { SESSION_SECRET: SECRET, AUTH_RATE_LIMIT: 2 } });
    const statuses = [];
    for (let i = 0; i < 4; i += 1) {
      const r = await api(new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `10.0.0.${i + 1}` },
        body: JSON.stringify({ email: 'nope@t.edu', password: 'wrongpassword' }),
      }));
      statuses.push(r.status);
    }

    // F4: Account enumeration on /api/auth/register
    await api(new Request('http://localhost/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'enum@t.edu', password: 'password123', displayName: 'Enum' }) }));
    const dupReg = await api(new Request('http://localhost/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'enum@t.edu', password: 'password123', displayName: 'Enum' }) }));

    // F5: Backup & WAL check
    const { backupFile, manifest } = createBackup(db, path.join(dir, 'backups'));
    const restored = restoreAndVerifyBackup(backupFile, path.join(dir, 'restored.db'));
    // Interrupted restore simulation (manifest points to wrong hash)
    fs.writeFileSync(`${backupFile}.manifest.json`, JSON.stringify({ ...manifest, sha256: '0'.repeat(64) }));
    let corruptCaught = false;
    try { restoreAndVerifyBackup(backupFile, path.join(dir, 'should-not-exist.db')); } catch (e) { corruptCaught = e.code === 'BACKUP_CORRUPTED'; }

    // F6: Secret rotation invalidates tokens immediately
    const u = registerContributor(db, { email: 'rot@t.edu', password: 'password123', displayName: 'Rot' });
    const oldTok = loginContributor(db, { email: 'rot@t.edu', password: 'password123' }, SECRET).token;
    const rotatedValid = verifySessionToken(oldTok, 'new-rotated-secret-0123456789abcdef') !== null;

    // F7: Password length upper bound check (e.g. 50000 chars)
    const bigPwRes = await api(new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bigpw@t.edu', password: 'p'.repeat(50_000), displayName: 'BigPW' }),
    }));

    // F8: Unused tables in src/
    const tables = db.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((r) => r.name);
    const srcFiles = ['src/core', 'src/modules', 'src/api', 'src/server.js', 'src/worker.js'].flatMap((p) => {
      const full = path.join(ROOT, p);
      return fs.statSync(full).isDirectory()
        ? fs.readdirSync(full).map((f) => fs.readFileSync(path.join(full, f), 'utf8'))
        : [fs.readFileSync(full, 'utf8')];
    }).join('\n');
    const unusedTables = tables.filter((t) => !new RegExp('\\b' + t + '\\b').test(srcFiles));

    record('F_orchestration_auth_backup_schema', {
      silentNoOpJobMarkedSucceeded: jobState === 'SUCCEEDED' && batchRes.succeeded === 1,
      inboxEventsProcessedAfterJobRun: inboxRow?.processed,
      rateLimitBypassedBySpoofedXff: statuses.every((s) => s !== 429),
      rateLimitStatuses: statuses,
      registerEnumStatus: dupReg.status,
      backupRestoredVerified: restored.verified,
      corruptBackupRejected: corruptCaught,
      corruptTargetNotCreated: !fs.existsSync(path.join(dir, 'should-not-exist.db')),
      secretRotationInvalidatesToken: !rotatedValid,
      huge50kPasswordStatus: bigPwRes.status,
      totalTables: tables.length,
      unusedTablesCount: unusedTables.length,
      unusedTables,
    });
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

console.log(JSON.stringify(results, null, 2));

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { openSqliteDb } from '../src/core/db.js';
import { runMigrations } from '../src/core/migrate.js';
import { syncRegistryToDb } from '../src/core/registry.js';
import { grantRole } from '../src/core/auth.js';
import { recordAudit } from '../src/core/audit.js';
import { registerContributor, loginContributor, joinProject } from '../src/modules/participation.js';
import { createIssue, createAdr } from '../src/modules/collaboration.js';
import { ingestGithubWebhook, provisionRepositorySaga } from '../src/modules/github.js';
import { enqueueJob, runJobBatch, createDefaultJobHandlers, drainOutbox } from '../src/modules/orchestration.js';
import { buildContextExport } from '../src/modules/context-export.js';
import { storeValidatedUpload, stripJpegMetadata, stripPngMetadata } from '../src/modules/uploads.js';
import { createApiHandler, resolveRootDir } from '../src/api/router.js';

const ROOT = resolveRootDir();
const MIGRATIONS = path.join(ROOT, 'db', 'migrations');
const REGISTRY = path.join(ROOT, 'registry', 'projects.json');
const WORKER = path.join(ROOT, 'tests', 'helpers', 'mp_worker.mjs');
const SECRET = 'remediation-test-secret-0123456789abcdef';
const WH_SECRET = 'remediation-wh-secret-0123456789';

function runWorker(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [WORKER, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d.toString(); });
    child.on('close', () => {
      resolve(out.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)));
    });
  });
}

function makeTempDb(name = 'rem.db') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unbound-rem-'));
  const dbPath = path.join(dir, name);
  const db = openSqliteDb(dbPath);
  runMigrations(db, MIGRATIONS);
  syncRegistryToDb(db, REGISTRY, ROOT);
  return { dir, dbPath, db };
}

test('PH-01: 4 OS processes racing provisionRepositorySaga allow ONLY 1 repo creation + crash lease recovery', async () => {
  const { dir, dbPath, db } = makeTempDb('ph01.db');
  try {
    db.run(`UPDATE projects SET governance_status = 'APPROVED' WHERE id = 'fine-print-assassin'`);
    db.run(`UPDATE project_spec_versions SET status = 'APPROVED' WHERE project_id = 'fine-print-assassin'`);

    const results = await Promise.all([1, 2, 3, 4].map((n) => runWorker(['provision', dbPath, 'fine-print-assassin', `proc-${n}`])));
    const createCalls = results.flat().filter((l) => l.event === 'CREATE_REPO_CALLED');
    const winners = results.flat().filter((l) => l.ok === true);
    const blocked = results.flat().filter((l) => l.code === 'PROVISION_IN_PROGRESS');
    assert.equal(createCalls.length, 1, 'Only ONE OS process may execute createRepoFromTemplate');
    assert.equal(winners.length, 1);
    assert.equal(blocked.length, 3);

    // Simulate crashed process holding an EXPIRED lease on another project -> new worker recovers safely
    db.run(`UPDATE projects SET governance_status = 'APPROVED' WHERE id = 'sadak-eye'`);
    db.run(`UPDATE project_spec_versions SET status = 'APPROVED' WHERE project_id = 'sadak-eye'`);
    db.run(
      `INSERT INTO repository_integrations (id, project_id, repo_full_name, provisioning_state, last_completed_step, lease_owner, lease_expires_at)
       VALUES ('rep_crash', 'sadak-eye', 'N8N-DSC/sadak-eye', 'VALIDATED', 'validate', 'dead-proc', '2020-01-01T00:00:00Z')`,
    );
    const recovered = await provisionRepositorySaga(db, {
      projectId: 'sadak-eye',
      repoFullName: 'N8N-DSC/sadak-eye',
      actorId: 'sys',
      githubClient: {
        async createRepoFromTemplate() { return { id: 777 }; },
        async applyRulesetAndCodeowners() {},
        async getRepo() { return { id: 777, rulesActive: true }; },
      },
    });
    assert.equal(recovered.integration.provisioning_state, 'VERIFIED');
    assert.equal(recovered.integration.lease_owner, null);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PH-02: missing job handler NEVER succeeds; real handlers process webhooks and outbox idempotently', async () => {
  const { dir, db } = makeTempDb('ph02.db');
  try {
    // Unknown command MUST move to NEEDS_APPROVAL, never SUCCEEDED
    enqueueJob(db, { command: 'SyncGithub:unknown_event', idempotencyKey: 'unk-1', payload: {} });
    const resUnknown = await runJobBatch(db, { workerId: 'w1', handlers: createDefaultJobHandlers(db) });
    assert.equal(resUnknown.rejectedNoHandler, 1);
    assert.equal(resUnknown.succeeded, 0);
    assert.equal(db.get(`SELECT state FROM automation_jobs WHERE idempotency_key = 'unk-1'`).state, 'NEEDS_APPROVAL');

    // Valid signed webhook -> job runs -> inbox_events.processed=1 & webhook_deliveries.status='PROCESSED'
    const body = JSON.stringify({ action: 'opened', number: 12 });
    const sig = 'sha256=' + crypto.createHmac('sha256', WH_SECRET).update(body).digest('hex');
    ingestGithubWebhook(db, { rawBody: body, deliveryId: 'wh-ok-1', eventType: 'pull_request', signatureHeader: sig, webhookSecret: WH_SECRET });
    const runRes = await runJobBatch(db, { workerId: 'w1', handlers: createDefaultJobHandlers(db) });
    assert.equal(runRes.succeeded, 1);
    assert.equal(db.get(`SELECT processed FROM inbox_events WHERE event_id = 'github:wh-ok-1'`).processed, 1);
    assert.equal(db.get(`SELECT status FROM webhook_deliveries WHERE delivery_id = 'wh-ok-1'`).status, 'PROCESSED');

    // Outbox event handled end-to-end
    registerContributor(db, { email: 'jb@example.edu', password: 'password123', displayName: 'JobUser' });
    assert.equal(drainOutbox(db).dispatched, 1);
    assert.equal((await runJobBatch(db, { workerId: 'w1', handlers: createDefaultJobHandlers(db) })).succeeded, 1);
    assert.equal(db.get(`SELECT COUNT(*) AS c FROM audit_events WHERE action = 'OUTBOX_EVENT_HANDLED'`).c, 1);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PH-03: SQLite rate limiter ignores spoofed X-Forwarded-For, shares limits across OS processes & restarts', async () => {
  const { dir, dbPath, db } = makeTempDb('ph03.db');
  try {
    const api = createApiHandler({ db, rootDir: ROOT, config: { SESSION_SECRET: SECRET, AUTH_RATE_LIMIT: 2 } });
    const statuses = [];
    for (let i = 0; i < 4; i += 1) {
      const r = await api(new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `10.0.0.${i + 1}` },
        body: JSON.stringify({ email: 'nope@t.edu', password: 'wrongpassword' }),
      }), { socketIp: '192.0.2.50' });
      statuses.push(r.status);
    }
    assert.deepEqual(statuses, [401, 401, 429, 429]);

    // Multi-process shared bucket check: 4 processes compete for max=2 -> exactly 2 allowed, 2 rate-limited
    const mp = await Promise.all([1, 2, 3, 4].map((n) => runWorker(['ratelimit', dbPath, 'auth:shared-ip', '2', `p${n}`])));
    const allowed = mp.flat().filter((x) => x.ok === true).length;
    const limited = mp.flat().filter((x) => x.code === 'RATE_LIMITED').length;
    assert.equal(allowed, 2);
    assert.equal(limited, 2);

    // Persists across DB close/reopen (simulated restart)
    db.close();
    const reopened = openSqliteDb(dbPath);
    const api2 = createApiHandler({ db: reopened, rootDir: ROOT, config: { SESSION_SECRET: SECRET, AUTH_RATE_LIMIT: 2 } });
    const afterRestart = await api2(new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nope@t.edu', password: 'wrongpassword' }),
    }), { socketIp: '192.0.2.50' });
    assert.equal(afterRestart.status, 429);
    reopened.close();
  } finally {
    try { db.close(); } catch { /* already closed */ }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PH-04: uploads scan entire text buffer, strip JPEG EXIF & PNG metadata, reject malformed images', () => {
  const { dir, db } = makeTempDb('ph04.db');
  const uploadsDir = path.join(dir, 'uploads');
  try {
    const u = registerContributor(db, { email: 'up@example.edu', password: 'password123', displayName: 'Uploader' });
    joinProject(db, { userId: u.id, projectId: 'fine-print-assassin' });

    // Script after byte 4096 MUST be rejected
    const lateScript = Buffer.concat([Buffer.alloc(5000, 'a'), Buffer.from('<script>alert(1)</script>')]);
    assert.throws(() => storeValidatedUpload(db, { projectId: 'fine-print-assassin', uploaderId: u.id, filename: 'late.txt', buffer: lateScript, declaredMime: 'text/plain', uploadsDir }), (e) => e.status === 415);

    // JPEG with APP1 EXIF/GPS segment -> GPSDATA stripped cleanly on disk
    const exifPayload = Buffer.from('Exif\0\0GPSDATA!');
    const app1Len = Buffer.alloc(2);
    app1Len.writeUInt16BE(exifPayload.length + 2, 0);
    const jpeg = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe1]),
      app1Len,
      exifPayload,
      Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x02, 0x03, 0x04, 0xff, 0xd9]),
    ]);
    const saved = storeValidatedUpload(db, { projectId: 'fine-print-assassin', uploaderId: u.id, filename: 'geo.jpg', buffer: jpeg, declaredMime: 'image/jpeg', uploadsDir });
    const stored = fs.readFileSync(path.join(uploadsDir, saved.stored_key));
    assert.equal(stored.includes(Buffer.from('GPSDATA!')), false);
    assert.equal(stored.includes(Buffer.from('Exif\0\0')), false);

    // Malformed JPEG rejected instead of silently retaining metadata
    assert.throws(() => stripJpegMetadata(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x99, 0x99])), (e) => e.code === 'METADATA_STRIP_FAILED');

    // PNG metadata chunk (tEXt) stripped
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const makeChunk = (type, data) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length, 0);
      return Buffer.concat([len, Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]);
    };
    const pngWithText = Buffer.concat([pngSig, makeChunk('IHDR', Buffer.alloc(13)), makeChunk('tEXt', Buffer.from('Author\0Secret')), makeChunk('IEND', Buffer.alloc(0))]);
    const cleanPng = stripPngMetadata(pngWithText);
    assert.equal(cleanPng.includes(Buffer.from('Secret')), false);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PH-05: audit_events redacts embedded secrets, connection strings, Bearer tokens, and emails in free text', () => {
  const { dir, db } = makeTempDb('ph05.db');
  try {
    recordAudit(db, {
      action: 'TEST_LEAK',
      resourceType: 'test',
      resourceId: 'ghp_1234567890abcdefghij123456',
      authorizationContext: 'Bearer ghp_1234567890abcdefghij123456',
      newState: {
        nested: {
          note: 'contact alice@example.edu with postgres://admin:superpass@db.internal:5432/app and AKIAIOSFODNN7EXAMPLE',
        },
        arr: ['slack xoxb-123456789012-abcdef12345678'],
      },
    });
    const row = db.get('SELECT * FROM audit_events ORDER BY created_at DESC LIMIT 1');
    const serialized = `${row.resource_id} ${row.authorization_context} ${row.new_state_json}`;
    for (const secret of ['ghp_1234567890abcdefghij123456', 'alice@example.edu', 'superpass', 'AKIAIOSFODNN7EXAMPLE', 'xoxb-123456789012-abcdef12345678']) {
      assert.equal(serialized.includes(secret), false, `Audit record leaked: ${secret}`);
    }
    assert.ok(row.new_state_json.includes('[redacted:'));
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PH-06 & PH-07: AWS/Slack/URL secret scan, anon ADR filter, org-incident auth, dispute & input validation, webhook JSON/headers', async () => {
  const { dir, db } = makeTempDb('ph0607.db');
  try {
    const api = createApiHandler({ db, rootDir: ROOT, config: { SESSION_SECRET: SECRET, GITHUB_WEBHOOK_SECRET: WH_SECRET, AUTH_RATE_LIMIT: 100 } });
    const req = (u, o = {}) => api(new Request(`http://localhost${u}`, o));

    const u1 = registerContributor(db, { email: 'u1@t.edu', password: 'password123', displayName: 'User One' });
    const u2 = registerContributor(db, { email: 'u2@t.edu', password: 'password123', displayName: 'User Two' });
    const t1 = loginContributor(db, { email: 'u1@t.edu', password: 'password123' }, SECRET).token;
    const t2 = loginContributor(db, { email: 'u2@t.edu', password: 'password123' }, SECRET).token;
    const h = (t) => ({ Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' });

    joinProject(db, { userId: u1.id, projectId: 'fine-print-assassin' });
    joinProject(db, { userId: u2.id, projectId: 'sadak-eye' });

    // PH-06: PROPOSED ADR hidden anonymously (zero leak); authed export catches AWS secret inside it!
    createAdr(db, { projectId: 'fine-print-assassin', adrCode: 'ADR-SEC', title: 'Draft secret', context: 'ctx ctx', problem: 'prob prob', decision: 'AKIAIOSFODNN7EXAMPLE', authorId: u1.id });
    const anonHidden = buildContextExport(db, { projectId: 'fine-print-assassin', rootDir: ROOT, format: 'JSON' });
    assert.equal(anonHidden.content.includes('AKIAIOSFODNN7EXAMPLE'), false);
    assert.throws(() => buildContextExport(db, { projectId: 'fine-print-assassin', rootDir: ROOT, format: 'JSON', actorId: u1.id }), (e) => e.code === 'SECRET_IN_EXPORT');
    db.run(`UPDATE architecture_decisions SET decision = 'Clean draft decision'`);
    const anonExp = await (await req('/api/projects/fine-print-assassin/export?format=JSON')).json();
    assert.equal(anonExp.content.includes('ADR-SEC'), false);
    const anonDetail = await (await req('/api/projects/fine-print-assassin')).json();
    assert.equal(anonDetail.adrs.some((a) => a.adr_code === 'ADR-SEC'), false);
    const authedExp = await (await req('/api/projects/fine-print-assassin/export?format=JSON', { headers: { Authorization: `Bearer ${t1}` } })).json();
    assert.equal(authedExp.content.includes('ADR-SEC'), true);

    // PH-07: org-level incident requires org MAINTAINER
    assert.equal((await req('/api/incidents', { method: 'POST', headers: h(t1), body: JSON.stringify({ severity: 'CRITICAL', title: 'Fake org incident' }) })).status, 403);

    // PH-07: cross-project contributionId inside dispute blocked; re-resolving closed dispute blocked
    const sadakCtr = (await (await req('/api/projects/sadak-eye/contributions', { method: 'POST', headers: h(t2), body: JSON.stringify({ kind: 'CODE', summary: 'Sadak work' }) })).json()).contribution;
    assert.equal((await req('/api/disputes', { method: 'POST', headers: h(t1), body: JSON.stringify({ projectId: 'fine-print-assassin', contributionId: sadakCtr.id, reason: 'Cross project reference attempt' }) })).status, 400);
    const dsp = (await (await req('/api/disputes', { method: 'POST', headers: h(t1), body: JSON.stringify({ projectId: 'fine-print-assassin', reason: 'Legitimate attribution dispute' }) })).json()).dispute;
    grantRole(db, { userId: u2.id, scopeType: 'org', role: 'ORG_ADMIN' });
    assert.equal((await req(`/api/disputes/${dsp.id}/resolve`, { method: 'POST', headers: h(t2), body: JSON.stringify({ status: 'RESOLVED', resolution: 'First final ruling.' }) })).status, 200);
    assert.equal((await req(`/api/disputes/${dsp.id}/resolve`, { method: 'POST', headers: h(t2), body: JSON.stringify({ status: 'DISMISSED', resolution: 'Overwrite attempt.' }) })).status, 409);

    // PH-07: unsafe evidenceUrl & non-string coAuthors rejected
    assert.equal((await req('/api/projects/fine-print-assassin/contributions', { method: 'POST', headers: h(t1), body: JSON.stringify({ kind: 'CODE', summary: 'Bad url', evidenceUrl: 'javascript:alert(1)' }) })).status, 400);
    assert.equal((await req('/api/projects/fine-print-assassin/contributions', { method: 'POST', headers: h(t1), body: JSON.stringify({ kind: 'CODE', summary: 'Bad coauth', coAuthors: [{ evil: true }] }) })).status, 400);

    // PH-07: oversized password rejected (400)
    assert.equal((await req('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'big@t.edu', password: 'p'.repeat(5000), displayName: 'BigPW' }) })).status, 400);

    // PH-07: signed non-JSON webhook, wrong Content-Type, & oversized headers rejected
    const garbage = 'not json {{{';
    const gSig = 'sha256=' + crypto.createHmac('sha256', WH_SECRET).update(garbage).digest('hex');
    assert.equal((await req('/api/webhooks/github', { method: 'POST', headers: { 'Content-Type': 'text/plain', 'x-github-delivery': 'w1', 'x-github-event': 'push', 'x-hub-signature-256': gSig }, body: garbage })).status, 415);
    assert.equal((await req('/api/webhooks/github', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-github-delivery': 'w1', 'x-github-event': 'push', 'x-hub-signature-256': gSig }, body: garbage })).status, 400);
    const valid = JSON.stringify({ action: 'ping' });
    const vSig = 'sha256=' + crypto.createHmac('sha256', WH_SECRET).update(valid).digest('hex');
    assert.equal((await req('/api/webhooks/github', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-github-delivery': 'x'.repeat(200), 'x-github-event': 'push', 'x-hub-signature-256': vSig }, body: valid })).status, 400);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

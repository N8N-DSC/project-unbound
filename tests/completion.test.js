import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { openSqliteDb } from '../src/core/db.js';
import { runMigrations } from '../src/core/migrate.js';
import { syncRegistryToDb } from '../src/core/registry.js';
import { grantRole } from '../src/core/auth.js';
import { registerContributor, loginContributor, joinProject } from '../src/modules/participation.js';
import { createAiProviderFn, runAdvisoryAi } from '../src/modules/ai.js';
import { syncPullRequestProjection } from '../src/modules/github.js';
import { storeValidatedUpload } from '../src/modules/uploads.js';
import { openDispute, createIncident } from '../src/modules/governance.js';
import { notifyUser } from '../src/modules/notifications.js';
import { createBackup, restoreAndVerifyBackup } from '../src/modules/backup.js';
import { runAllScheduledMaintenance } from '../src/modules/phase9-ops.js';
import { createApiHandler, resolveRootDir } from '../src/api/router.js';

const ROOT = resolveRootDir();
const MIGRATIONS = path.join(ROOT, 'db', 'migrations');
const REGISTRY = path.join(ROOT, 'registry', 'projects.json');
const SECRET = 'completion-test-secret-0123456789abcdef';

function freshDb() {
  const db = openSqliteDb(':memory:');
  runMigrations(db, MIGRATIONS);
  syncRegistryToDb(db, REGISTRY, ROOT);
  return db;
}

test('AI HTTP adapters support Gemini, Groq, CF Workers AI, NIM dev-only guard, redaction, and fallback', async () => {
  // Missing keys return null -> deterministic fallback
  assert.equal(createAiProviderFn({ AI_PROVIDER: 'gemini' }), null);
  assert.equal(createAiProviderFn({ AI_PROVIDER: 'groq' }), null);
  assert.equal(createAiProviderFn({ AI_PROVIDER: 'cloudflare-workers-ai', CLOUDFLARE_AI_ACCOUNT_ID: 'bad' }), null);

  // Gemini
  const geminiFn = createAiProviderFn(
    { AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'gem-secret-key' },
    {
      fetchFn: async (url, init) => {
        assert.ok(url.includes('generativelanguage.googleapis.com'));
        assert.equal(init.headers['x-goog-api-key'], 'gem-secret-key');
        return new Response(JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"summary":"Clean Gemini summary","suggestions":["Check tests"]}' }] } }],
        }), { status: 200 });
      },
    },
  );
  const gOut = await runAdvisoryAi({ config: { AI_ENABLED: 'true', AI_PROVIDER: 'gemini' }, task: 'review', inputText: 'hello', providerFn: geminiFn });
  assert.equal(gOut.mode, 'ai_advisory');
  assert.equal(gOut.summary, 'Clean Gemini summary');
  assert.equal(gOut.canApproveOrMerge, false);

  // Groq
  const groqFn = createAiProviderFn(
    { AI_PROVIDER: 'groq', GROQ_API_KEY: 'grq-secret-key' },
    {
      fetchFn: async (url, init) => {
        assert.ok(url.includes('api.groq.com'));
        assert.equal(init.headers.Authorization, 'Bearer grq-secret-key');
        return new Response(JSON.stringify({
          choices: [{ message: { content: '{"summary":"Groq ok","suggestions":[]}' } }],
        }), { status: 200 });
      },
    },
  );
  assert.equal((await runAdvisoryAi({ config: { AI_ENABLED: 'true', AI_PROVIDER: 'groq' }, task: 't', inputText: 'x', providerFn: groqFn })).summary, 'Groq ok');

  // Cloudflare Workers AI
  const cfFn = createAiProviderFn(
    { AI_PROVIDER: 'cloudflare-workers-ai', CLOUDFLARE_AI_ACCOUNT_ID: '0123456789abcdef0123456789abcdef', CLOUDFLARE_AI_API_TOKEN: 'cf-secret-tok' },
    {
      fetchFn: async (url) => {
        assert.ok(url.includes('api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef'));
        return new Response(JSON.stringify({ result: { response: '{"summary":"CF AI ok","suggestions":[]}' } }), { status: 200 });
      },
    },
  );
  assert.equal((await runAdvisoryAi({ config: { AI_ENABLED: 'true', AI_PROVIDER: 'cloudflare-workers-ai' }, task: 't', inputText: 'x', providerFn: cfFn })).summary, 'CF AI ok');

  // NIM blocked in production
  const nimFn = createAiProviderFn({ AI_PROVIDER: 'nvidia-nim', NVIDIA_NIM_API_KEY: 'nim-secret' }, { fetchFn: async () => new Response('{}') });
  await assert.rejects(
    () => runAdvisoryAi({ config: { AI_ENABLED: 'true', AI_PROVIDER: 'nvidia-nim' }, task: 't', inputText: 'x', envMode: 'production', providerFn: nimFn }),
    (e) => e.code === 'NIM_DEV_ONLY',
  );

  // Error path redacts key
  const badGemini = createAiProviderFn(
    { AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'gem-redact-me' },
    { fetchFn: async () => new Response(JSON.stringify({ error: { message: 'invalid gem-redact-me' } }), { status: 403 }) },
  );
  await assert.rejects(() => badGemini({ task: 't', inputText: 'x' }), (e) => !e.message.includes('gem-redact-me') && e.message.includes('[REDACTED]'));
});

test('Completion APIs: spec, OAuth callback, PR reviews, private download, disputes/incidents, notifications, monitoring & rate limits', async () => {
  const db = freshDb();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unbound-comp-'));
  const uploadsDir = path.join(tmpDir, 'uploads');
  const api = createApiHandler({
    db,
    rootDir: ROOT,
    config: {
      SESSION_SECRET: SECRET,
      NODE_ENV: 'production',
      UPLOADS_DIR: uploadsDir,
      AI_ENABLED: 'false',
      AI_RATE_LIMIT: 2,
      EMAIL_PROVIDER: 'none',
      GITHUB_OAUTH_CLIENT_ID: 'cid',
      GITHUB_OAUTH_CLIENT_SECRET: 'csec',
    },
  });
  const req = (u, o = {}) => api(new Request(`http://localhost${u}`, o));

  const alice = registerContributor(db, { email: 'alice@n8n.edu', password: 'password123', displayName: 'Alice' });
  const bob = registerContributor(db, { email: 'bob@n8n.edu', password: 'password123', displayName: 'Bob' });
  const admin = registerContributor(db, { email: 'admin@n8n.edu', password: 'password123', displayName: 'Admin' });
  grantRole(db, { userId: admin.id, scopeType: 'org', role: 'ORG_ADMIN' });
  grantRole(db, { userId: bob.id, scopeType: 'project', projectId: 'fine-print-assassin', role: 'REVIEWER' });
  joinProject(db, { userId: alice.id, projectId: 'fine-print-assassin', actorId: alice.id });
  joinProject(db, { userId: bob.id, projectId: 'fine-print-assassin', actorId: bob.id });

  const hAlice = { Authorization: `Bearer ${loginContributor(db, { email: 'alice@n8n.edu', password: 'password123' }, SECRET).token}`, 'Content-Type': 'application/json' };
  const hBob = { Authorization: `Bearer ${loginContributor(db, { email: 'bob@n8n.edu', password: 'password123' }, SECRET).token}`, 'Content-Type': 'application/json' };
  const hAdmin = { Authorization: `Bearer ${loginContributor(db, { email: 'admin@n8n.edu', password: 'password123' }, SECRET).token}`, 'Content-Type': 'application/json' };

  // Spec endpoint
  const specRes = await req('/api/projects/fine-print-assassin/spec');
  assert.equal(specRes.status, 200);
  assert.ok((await specRes.json()).content.includes('Fine Print Assassin'));

  // OAuth callback contract
  assert.equal((await req('/api/auth/github/callback')).status, 400);
  const cbOk = await req('/api/auth/github/callback?code=abc&state=xyz');
  assert.equal(cbOk.status, 200);
  assert.equal((await cbOk.json()).status, 'CODE_RECEIVED');

  // PR listing & reviews
  const { pullRequest: pr } = syncPullRequestProjection(db, {
    projectId: 'fine-print-assassin',
    externalId: '99',
    prNumber: 99,
    title: 'Add OCR parser',
    branch: 'feature/ocr',
    state: 'READY_FOR_REVIEW',
    headSha: 'abc1234',
    changedFiles: ['src/ocr.js'],
    sourceVersion: '1',
  });
  assert.equal((await req(`/api/projects/fine-print-assassin/prs/${pr.id}/reviews`, {
    method: 'POST', headers: hAlice, body: JSON.stringify({ verdict: 'APPROVE', summary: 'self' }),
  })).status, 403);
  assert.equal((await req(`/api/projects/fine-print-assassin/prs/${pr.id}/reviews`, {
    method: 'POST', headers: hBob, body: JSON.stringify({ verdict: 'APPROVE', summary: 'Looks solid' }),
  })).status, 201);
  const aiRev = await (await req(`/api/projects/fine-print-assassin/prs/${pr.id}/reviews`, {
    method: 'POST', headers: hBob, body: JSON.stringify({ verdict: 'AI_ADVISORY', summary: 'Automated note' }),
  })).json();
  assert.equal(aiRev.review.reviewer_id, null);
  const prList = await (await req('/api/projects/fine-print-assassin/prs')).json();
  assert.equal(prList.items[0].reviews.length, 2);

  // Private upload download isolation
  const upl = storeValidatedUpload(db, {
    projectId: 'fine-print-assassin',
    uploaderId: alice.id,
    filename: 'sample.txt',
    buffer: Buffer.from('synthetic test data'),
    declaredMime: 'text/plain',
    uploadsDir,
  });
  assert.equal((await req(`/api/projects/fine-print-assassin/uploads/${upl.id}/download`)).status, 401);
  assert.equal((await req(`/api/projects/fine-print-assassin/uploads/${upl.id}/download`, { headers: hAdmin })).status, 403);
  assert.equal((await req(`/api/projects/realitycheck/uploads/${upl.id}/download`, { headers: hAlice })).status, 403);
  const dl = await req(`/api/projects/fine-print-assassin/uploads/${upl.id}/download`, { headers: hAlice });
  assert.equal(dl.status, 200);
  assert.ok(dl.headers.get('content-disposition').includes('attachment;'));
  assert.equal(dl.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(await dl.text(), 'synthetic test data');

  // Disputes & incidents scoping
  openDispute(db, { projectId: 'fine-print-assassin', raisedBy: alice.id, reason: 'Missing co-author attribution on docs PR' });
  createIncident(db, { projectId: 'fine-print-assassin', severity: 'LOW', incidentType: 'TEST', title: 'Test incident', detectionSource: 'manual', ownerId: bob.id });
  assert.equal((await (await req('/api/projects/fine-print-assassin/disputes', { headers: hAlice })).json()).items.length, 1);
  assert.equal((await (await req('/api/projects/fine-print-assassin/disputes', { headers: hBob })).json()).items.length, 0);
  assert.equal((await (await req('/api/projects/fine-print-assassin/incidents', { headers: hBob })).json()).items.length, 1);

  // Notification mark-read IDOR guard
  const { notification: ntf } = notifyUser(db, { userId: alice.id, eventId: 'mark-read-1', title: 'Hello', body: 'Test' });
  assert.equal((await req(`/api/notifications/${ntf.id}/read`, { method: 'POST', headers: hBob })).status, 404);
  const readOk = await (await req(`/api/notifications/${ntf.id}/read`, { method: 'POST', headers: hAlice })).json();
  assert.ok(readOk.notification.read_at);

  // Monitoring & notification retry (ORG_ADMIN only)
  assert.equal((await req('/api/admin/monitoring', { headers: hAlice })).status, 403);
  const monRes = await req('/api/admin/monitoring', { headers: hAdmin });
  assert.equal(monRes.status, 200);
  const monText = await monRes.text();
  assert.equal(monText.includes(SECRET), false);
  const mon = JSON.parse(monText);
  assert.equal(mon.db.integrity, 'ok');
  assert.equal(mon.integrations.emailConfigured, false);
  assert.equal((await req('/api/admin/notifications/retry', { method: 'POST', headers: hAdmin })).status, 200);

  // AI rate limiting
  assert.equal((await req('/api/ai/advise', { method: 'POST', headers: hAlice, body: JSON.stringify({ task: 's', inputText: 'a' }) })).status, 200);
  assert.equal((await req('/api/ai/advise', { method: 'POST', headers: hAlice, body: JSON.stringify({ task: 's', inputText: 'b' }) })).status, 200);
  assert.equal((await req('/api/ai/advise', { method: 'POST', headers: hAlice, body: JSON.stringify({ task: 's', inputText: 'c' }) })).status, 429);

  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('File-backed backup, tamper rejection, verified restore, and scheduler window idempotency', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unbound-bk-'));
  const dbFile = path.join(tmpDir, 'live.db');
  const backupDir = path.join(tmpDir, 'backups');
  const restoreFile = path.join(tmpDir, 'restored.db');

  const db = openSqliteDb(dbFile);
  runMigrations(db, MIGRATIONS);
  syncRegistryToDb(db, REGISTRY, ROOT);
  registerContributor(db, { email: 'bk@n8n.edu', password: 'password123', displayName: 'Backup User' });

  // Scheduler idempotency within same window
  const run1 = await runAllScheduledMaintenance(db, { windowKey: '2026-12-29T18' });
  assert.equal(run1.staleClaims.state, 'SUCCEEDED');
  const run2 = await runAllScheduledMaintenance(db, { windowKey: '2026-12-29T18' });
  assert.equal(run2.staleClaims.skipped, true);

  // Create & restore verified backup
  const { backupFile } = createBackup(db, backupDir);
  db.close();

  const restored = restoreAndVerifyBackup(backupFile, restoreFile);
  assert.equal(restored.verified, true);
  assert.equal(restored.integrity, 'ok');
  assert.equal(restored.projectsCount, 17);

  // Tamper check rejects corrupted backup before overwriting target
  const tampered = path.join(tmpDir, 'tampered.db');
  fs.copyFileSync(backupFile, tampered);
  fs.copyFileSync(`${backupFile}.manifest.json`, `${tampered}.manifest.json`);
  fs.appendFileSync(tampered, Buffer.from('corrupt'));
  assert.throws(() => restoreAndVerifyBackup(tampered, path.join(tmpDir, 'bad.db')), (e) => e.code === 'BACKUP_CORRUPTED');

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

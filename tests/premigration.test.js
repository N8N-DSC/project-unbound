import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import { openSqliteDb } from '../src/core/db.js';
import { runMigrations } from '../src/core/migrate.js';
import { syncRegistryToDb } from '../src/core/registry.js';
import { hashPassword, hashPasswordAsync, hashPasswordPbkdf2Async, verifyPasswordAsync, needsPasswordRehash, grantRole } from '../src/core/auth.js';
import { registerContributor, loginContributor, joinProject } from '../src/modules/participation.js';
import { runScheduledTask } from '../src/modules/phase9-ops.js';
import { consumeQuota, getQuotaStatus } from '../src/modules/quota.js';
import { createApiHandler, resolveRootDir } from '../src/api/router.js';

const ROOT = resolveRootDir();
const MIGRATIONS = path.join(ROOT, 'db', 'migrations');
const REGISTRY = path.join(ROOT, 'registry', 'projects.json');
const SECRET = 'premigration-test-secret-0123456789abcdef';

function freshDb() {
  const db = openSqliteDb(':memory:');
  runMigrations(db, MIGRATIONS);
  syncRegistryToDb(db, REGISTRY, ROOT);
  return db;
}

test('Versioned password hashes support scrypt + pbkdf2-sha256:v2 dual-verify and rehash detection', async () => {
  const hScrypt = hashPassword('StrongPass123!');
  assert.ok(hScrypt.startsWith('scrypt:'));
  assert.equal(await verifyPasswordAsync('StrongPass123!', hScrypt), true);
  assert.equal(await verifyPasswordAsync('WrongPass123!', hScrypt), false);
  assert.equal(needsPasswordRehash(hScrypt, { targetAlgorithm: 'scrypt' }), false);
  assert.equal(needsPasswordRehash(hScrypt, { targetAlgorithm: 'pbkdf2-sha256' }), true);

  const hPbk = await hashPasswordPbkdf2Async('StrongPass123!', { iterations: 100_000 });
  assert.ok(hPbk.startsWith('pbkdf2-sha256:v2:100000:'));
  assert.equal(await verifyPasswordAsync('StrongPass123!', hPbk), true);
  assert.equal(await verifyPasswordAsync('WrongPass123!', hPbk), false);
  assert.equal(needsPasswordRehash(hPbk, { targetAlgorithm: 'pbkdf2-sha256', minPbkdf2Iterations: 100_000 }), false);
  assert.equal(needsPasswordRehash(hPbk, { targetAlgorithm: 'scrypt' }), true);

  // Default async hash remains scrypt (no blind replacement)
  assert.ok((await hashPasswordAsync('StrongPass123!')).startsWith('scrypt:'));
});

test('runScheduledTask recovers stale RUNNING rows after crash and skips fresh RUNNING rows', async () => {
  const db = freshDb();
  const oldTime = new Date(Date.now() - 10 * 60_000).toISOString();
  const freshTime = new Date().toISOString();

  // Simulate crashed worker holding RUNNING row past staleMs
  db.run(`INSERT INTO scheduled_runs (id, job_name, window_key, state, started_at) VALUES ('sch_old', 'stale_test', 'w1', 'RUNNING', ?)`, [oldTime]);
  const recovered = await runScheduledTask(db, { jobName: 'stale_test', windowKey: 'w1', taskFn: () => ({ ok: true }), staleMs: 5 * 60_000 });
  assert.equal(recovered.skipped, false);
  assert.equal(recovered.recoveredStale, true);
  assert.equal(recovered.state, 'SUCCEEDED');

  // Fresh RUNNING row must NOT be double-executed
  db.run(`INSERT INTO scheduled_runs (id, job_name, window_key, state, started_at) VALUES ('sch_fresh', 'fresh_test', 'w2', 'RUNNING', ?)`, [freshTime]);
  const skipped = await runScheduledTask(db, { jobName: 'fresh_test', windowKey: 'w2', taskFn: () => ({ ok: true }), staleMs: 5 * 60_000 });
  assert.equal(skipped.skipped, true);

  db.close();
});

test('Quota guard tracks WARN, SHED (non-essential), and EXHAUSTED states cleanly', () => {
  const db = freshDb();
  for (let i = 0; i < 7; i += 1) {
    consumeQuota(db, { service: 'ai', metric: 'calls', limit: 10, period: '2026-12-29' });
  }
  assert.equal(getQuotaStatus(db, { service: 'ai', metric: 'calls', limit: 10, period: '2026-12-29' }).status, 'WARN');

  consumeQuota(db, { service: 'ai', metric: 'calls', limit: 10, period: '2026-12-29' });
  // At 8/10 -> +1 = 9/10 >= 0.85 -> non-essential SHED
  assert.throws(
    () => consumeQuota(db, { service: 'ai', metric: 'calls', limit: 10, period: '2026-12-29', nonEssential: true }),
    (e) => e.status === 503 && e.code === 'QUOTA_SHED' && e.details.retryAfterSeconds > 0,
  );
  // Essential consumes up to 10/10, then EXHAUSTED
  consumeQuota(db, { service: 'ai', metric: 'calls', limit: 10, period: '2026-12-29', nonEssential: false });
  consumeQuota(db, { service: 'ai', metric: 'calls', limit: 10, period: '2026-12-29', nonEssential: false });
  assert.throws(
    () => consumeQuota(db, { service: 'ai', metric: 'calls', limit: 10, period: '2026-12-29', nonEssential: false }),
    (e) => e.status === 503 && e.code === 'QUOTA_EXHAUSTED',
  );
  db.close();
});

test('UPLOADS_ENABLED=false blocks arbitrary uploads cleanly and monitoring exposes quota snapshot', async () => {
  const db = freshDb();
  const api = createApiHandler({
    db,
    rootDir: ROOT,
    config: { SESSION_SECRET: SECRET, NODE_ENV: 'production', UPLOADS_ENABLED: 'false', EMAIL_PROVIDER: 'none' },
  });
  const req = (u, o = {}) => api(new Request(`http://localhost${u}`, o));

  const alice = registerContributor(db, { email: 'upl@n8n.edu', password: 'password123', displayName: 'Alice' });
  const admin = registerContributor(db, { email: 'adm@n8n.edu', password: 'password123', displayName: 'Admin' });
  grantRole(db, { userId: admin.id, scopeType: 'org', role: 'ORG_ADMIN' });
  joinProject(db, { userId: alice.id, projectId: 'fine-print-assassin', actorId: alice.id });

  const hAlice = { Authorization: `Bearer ${loginContributor(db, { email: 'upl@n8n.edu', password: 'password123' }, SECRET).token}`, 'Content-Type': 'application/json' };
  const hAdmin = { Authorization: `Bearer ${loginContributor(db, { email: 'adm@n8n.edu', password: 'password123' }, SECRET).token}` };

  const listRes = await (await req('/api/projects/fine-print-assassin/uploads', { headers: hAlice })).json();
  assert.equal(listRes.uploadsEnabled, false);

  const postRes = await req('/api/projects/fine-print-assassin/uploads', {
    method: 'POST',
    headers: hAlice,
    body: JSON.stringify({ filename: 'test.txt', contentBase64: Buffer.from('hello').toString('base64') }),
  });
  assert.equal(postRes.status, 503);
  assert.equal((await postRes.json()).error, 'UPLOADS_DISABLED');

  const mon = await (await req('/api/admin/monitoring', { headers: hAdmin })).json();
  assert.equal(mon.uploadsEnabled, false);
  assert.ok(Array.isArray(mon.quotas) && mon.quotas.length === 3);

  db.close();
});

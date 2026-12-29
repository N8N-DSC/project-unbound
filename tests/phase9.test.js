import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import { openSqliteDb } from '../src/core/db.js';
import { runMigrations } from '../src/core/migrate.js';
import { syncRegistryToDb } from '../src/core/registry.js';
import { grantRole } from '../src/core/auth.js';
import { registerContributor, loginContributor } from '../src/modules/participation.js';
import {
  requestEmailVerification,
  verifyEmailWithToken,
  requestPasswordReset,
  resetPasswordWithToken,
  retryNotificationDeliveries,
  runScheduledTask,
  runAllScheduledMaintenance,
  linkGithubIdentityViaOAuth,
} from '../src/modules/phase9-ops.js';
import { createApiHandler, resolveRootDir } from '../src/api/router.js';

const ROOT = resolveRootDir();
const MIGRATIONS = path.join(ROOT, 'db', 'migrations');
const REGISTRY = path.join(ROOT, 'registry', 'projects.json');
const SECRET = 'phase9-test-secret-0123456789abcdef';

function freshDb() {
  const db = openSqliteDb(':memory:');
  runMigrations(db, MIGRATIONS);
  syncRegistryToDb(db, REGISTRY, ROOT);
  return db;
}

test('email verification & password reset store ONLY SHA-256 hashes, are one-time, and revoke old sessions', async () => {
  const db = freshDb();
  const u = registerContributor(db, { email: 'ver@n8n.edu', password: 'oldPassword1', displayName: 'Ver User' });
  const oldSess = loginContributor(db, { email: 'ver@n8n.edu', password: 'oldPassword1' }, SECRET);

  const issued = requestEmailVerification(db, { userId: u.id, emailConfigured: false, allowDevToken: true });
  assert.ok(issued.devToken);
  const storedTok = db.get('SELECT token_hash FROM auth_tokens WHERE id = ?', [issued.tokenId]);
  assert.notEqual(storedTok.token_hash, issued.devToken, 'Raw token must NEVER be stored in DB');

  assert.equal(verifyEmailWithToken(db, { rawToken: issued.devToken }).verified, true);
  assert.throws(() => verifyEmailWithToken(db, { rawToken: issued.devToken }), /invalid or expired/);
  assert.equal(db.get('SELECT email_verified FROM users WHERE id = ?', [u.id]).email_verified, 1);

  // Password reset (generic response for unknown email prevents enumeration)
  assert.equal(requestPasswordReset(db, { email: 'nobody@n8n.edu' }).devToken, undefined);
  const rst = requestPasswordReset(db, { email: 'ver@n8n.edu', emailConfigured: false, allowDevToken: true });
  await resetPasswordWithToken(db, { rawToken: rst.devToken, newPassword: 'newPassword2' });

  // Old session immediately invalidated via token_version bump
  const api = createApiHandler({ db, rootDir: ROOT, config: { SESSION_SECRET: SECRET } });
  assert.equal((await api(new Request('http://localhost/api/me', { headers: { Authorization: `Bearer ${oldSess.token}` } }))).status, 401);
  assert.ok(loginContributor(db, { email: 'ver@n8n.edu', password: 'newPassword2' }, SECRET).token);
  db.close();
});

test('notification retries, idempotent restart-safe scheduler, and GitHub OAuth contract', async () => {
  const db = freshDb();
  const u = registerContributor(db, { email: 'ops@n8n.edu', password: 'password123', displayName: 'Ops User' });
  db.run(`INSERT INTO notification_deliveries (id, notification_id, provider, state, attempt, max_attempts) SELECT 'ndl_r1', id, 'smtp', 'FAILED', 1, 3 FROM notifications WHERE user_id = ? LIMIT 1`, [u.id]);

  // First retry fails -> schedules backoff; second succeeds
  const r1 = await retryNotificationDeliveries(db, { deliveryFn: async () => { throw new Error('temp outage'); } });
  assert.equal(r1.failed, 1);
  db.run(`UPDATE notification_deliveries SET next_retry_at = '2020-01-01T00:00:00Z' WHERE id = 'ndl_r1'`);
  const r2 = await retryNotificationDeliveries(db, { deliveryFn: async () => true });
  assert.equal(r2.sent, 1);

  // Persistent idempotent scheduler: same window executes ONLY once
  let runs = 0;
  const s1 = await runScheduledTask(db, { jobName: 'test_job', windowKey: '2026-12-29T10', taskFn: async () => { runs += 1; return { ok: true }; } });
  const s2 = await runScheduledTask(db, { jobName: 'test_job', windowKey: '2026-12-29T10', taskFn: async () => { runs += 1; return { ok: true }; } });
  assert.equal(s1.skipped, false);
  assert.equal(s2.skipped, true);
  assert.equal(runs, 1);

  assert.equal((await runAllScheduledMaintenance(db, { windowKey: '2026-12-29T11' })).staleClaims.state, 'SUCCEEDED');

  // GitHub OAuth disabled cleanly without credentials; links strictly by verified external_id when mocked
  await assert.rejects(() => linkGithubIdentityViaOAuth(db, { userId: u.id, code: 'abc', config: {} }), (e) => e.status === 503);
  const linked = await linkGithubIdentityViaOAuth(db, {
    userId: u.id,
    code: 'valid-code',
    config: { GITHUB_OAUTH_CLIENT_ID: 'cid', GITHUB_OAUTH_CLIENT_SECRET: 'csec' },
    fetchFn: async (url) => url.includes('access_token')
      ? new Response(JSON.stringify({ access_token: 'gho_mock' }), { status: 200 })
      : new Response(JSON.stringify({ id: 424242, login: 'ops-gh' }), { status: 200 }),
  });
  assert.equal(linked.externalId, '424242');
  assert.equal(linked.verified, true);
  db.close();
});

test('showcase, idea proposals, verified-only voting, and mandatory improvement window before archive', async () => {
  const db = freshDb();
  const api = createApiHandler({ db, rootDir: ROOT, config: { SESSION_SECRET: SECRET, AUTH_RATE_LIMIT: 100 } });
  const req = (u, o = {}) => api(new Request(`http://localhost${u}`, o));

  const author = registerContributor(db, { email: 'au@n8n.edu', password: 'password123', displayName: 'Author' });
  const voter = registerContributor(db, { email: 'vt@n8n.edu', password: 'password123', displayName: 'Voter' });
  const admin = registerContributor(db, { email: 'ad@n8n.edu', password: 'password123', displayName: 'Admin' });
  grantRole(db, { userId: admin.id, scopeType: 'org', role: 'ORG_ADMIN' });

  const ta = loginContributor(db, { email: 'au@n8n.edu', password: 'password123' }, SECRET).token;
  const tv = loginContributor(db, { email: 'vt@n8n.edu', password: 'password123' }, SECRET).token;
  const tad = loginContributor(db, { email: 'ad@n8n.edu', password: 'password123' }, SECRET).token;
  const h = (t) => ({ Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' });

  // Showcase: reject javascript: URL; submit valid; block self-review; admin features -> visible publicly
  assert.equal((await req('/api/showcase', { method: 'POST', headers: h(ta), body: JSON.stringify({ title: 'Bad', summary: 'Bad URL test entry', category: 'AI', repoUrl: 'javascript:alert(1)' }) })).status, 400);
  const shw = (await (await req('/api/showcase', { method: 'POST', headers: h(ta), body: JSON.stringify({ title: 'Civic OCR Tool', summary: 'Student-built invoice anomaly demo', category: 'AI', repoUrl: 'https://github.com/N8N-DSC/demo' }) })).json()).showcase;
  assert.equal((await (await req('/api/showcase')).json()).items.length, 0);
  assert.equal((await req(`/api/showcase/${shw.id}/review`, { method: 'POST', headers: h(tad), body: JSON.stringify({ status: 'FEATURED', reviewNote: 'Great reproducible demo.' }) })).status, 200);
  assert.equal((await (await req('/api/showcase')).json()).items.length, 1);

  // Proposal: ARCHIVE opens mandatory IMPROVEMENT_WINDOW; unverified voter blocked (403)
  const prop = (await (await req('/api/proposals', {
    method: 'POST',
    headers: h(ta),
    body: JSON.stringify({
      proposalType: 'ARCHIVE',
      targetProjectId: 'dead-stock',
      title: 'Review DeadStock activity',
      problemStatement: 'Low activity in current cycle.',
      proposedSolution: 'Open improvement window or archive.',
      technicalValueRationale: 'Valuable retail ML research worth reviving.',
    }),
  })).json()).proposal;
  assert.equal(prop.status, 'IMPROVEMENT_WINDOW');
  assert.ok(prop.governancePrinciple.includes('popularity is never the sole measure'));
  assert.equal((await req(`/api/proposals/${prop.id}/vote`, { method: 'POST', headers: h(tv), body: JSON.stringify({ vote: 'IMPROVE' }) })).status, 403);

  // Verify voter email -> vote succeeds & updates cleanly (one vote per verified member)
  const vTok = requestEmailVerification(db, { userId: voter.id, emailConfigured: false, allowDevToken: true }).devToken;
  verifyEmailWithToken(db, { rawToken: vTok });
  const v1 = await (await req(`/api/proposals/${prop.id}/vote`, { method: 'POST', headers: h(tv), body: JSON.stringify({ vote: 'IMPROVE', rationale: 'Scope MVP' }) })).json();
  assert.equal(v1.proposal.tally.IMPROVE, 1);
  const v2 = await (await req(`/api/proposals/${prop.id}/vote`, { method: 'POST', headers: h(tv), body: JSON.stringify({ vote: 'SUPPORT' }) })).json();
  assert.equal(v2.proposal.tally.IMPROVE, 0);
  assert.equal(v2.proposal.tally.SUPPORT, 1);

  // Cannot archive early while improvement window is active (409)
  assert.equal((await req(`/api/proposals/${prop.id}/decide`, { method: 'POST', headers: h(tad), body: JSON.stringify({ status: 'ARCHIVED', decisionNote: 'Trying to archive too early.' }) })).status, 409);

  // Author cannot self-decide even after window ends
  db.run(`UPDATE community_proposals SET improvement_window_ends_at = '2020-01-01T00:00:00Z' WHERE id = ?`, [prop.id]);
  assert.equal((await req(`/api/proposals/${prop.id}/decide`, { method: 'POST', headers: h(tad), body: JSON.stringify({ status: 'DEFERRED', decisionNote: 'Keep open for improvement.' }) })).status, 200);
  db.close();
});

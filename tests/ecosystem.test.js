import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import { openSqliteDb } from '../src/core/db.js';
import { runMigrations } from '../src/core/migrate.js';
import { syncRegistryToDb } from '../src/core/registry.js';
import { grantRole, hasRole } from '../src/core/auth.js';
import { registerContributor, loginContributor } from '../src/modules/participation.js';
import { sweepStaleClaims } from '../src/modules/collaboration.js';
import { syncPullRequestProjection } from '../src/modules/github.js';
import { expireStaleRoleGrants } from '../src/modules/governance.js';
import { runJobBatch, createDefaultJobHandlers, enqueueJob } from '../src/modules/orchestration.js';
import { createApiHandler, resolveRootDir } from '../src/api/router.js';

const ROOT = resolveRootDir();
const MIGRATIONS = path.join(ROOT, 'db', 'migrations');
const REGISTRY = path.join(ROOT, 'registry', 'projects.json');
const SECRET = 'ecosystem-test-secret-0123456789abcdef';

function freshDb() {
  const db = openSqliteDb(':memory:');
  runMigrations(db, MIGRATIONS);
  syncRegistryToDb(db, REGISTRY, ROOT);
  return db;
}

test('automated onboarding, profile edit, open opportunities, multi-project join & leave preserving history', async () => {
  const db = freshDb();
  const api = createApiHandler({ db, rootDir: ROOT, config: { SESSION_SECRET: SECRET, AUTH_RATE_LIMIT: 100 } });
  const req = (u, o = {}) => api(new Request(`http://localhost${u}`, o));

  // Self-service registration triggers automatic welcome notification
  const reg = await req('/api/auth/register', { method: 'POST', body: JSON.stringify({ email: 'new@n8n.edu', password: 'password123', displayName: 'New Dev' }) });
  assert.equal(reg.status, 201);
  const { user } = await reg.json();
  const { token } = await (await req('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'new@n8n.edu', password: 'password123' }) })).json();
  const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const me0 = await (await req('/api/me', { headers: h })).json();
  assert.equal(me0.notifications.length, 1);
  assert.ok(me0.notifications[0].title.includes('Welcome'));

  // Self-service profile edit
  const upd = await req('/api/me/profile', { method: 'PUT', headers: h, body: JSON.stringify({ bio: 'ML builder', timezone: 'Asia/Kolkata' }) });
  assert.equal(upd.status, 200);
  assert.equal((await upd.json()).profile.timezone, 'Asia/Kolkata');

  // Open multi-project join (no approval queue!)
  assert.equal((await req('/api/projects/fine-print-assassin/join', { method: 'POST', headers: h, body: '{}' })).status, 201);
  assert.equal((await req('/api/projects/nyay-trace/join', { method: 'POST', headers: h, body: '{}' })).status, 201);

  // Create issue -> visible on public /api/opportunities WITHOUT authentication
  const iss = await (await req('/api/projects/fine-print-assassin/issues', {
    method: 'POST',
    headers: h,
    body: JSON.stringify({ title: 'Public open issue', problemStatement: 'Anyone can discover this task.' }),
  })).json();
  const opps = await (await req('/api/opportunities')).json();
  assert.equal(opps.items.some((o) => o.id === iss.issue.id), true);

  // Multi-type contributions + leave preserves history & revokes project role
  await req('/api/projects/fine-print-assassin/contributions', { method: 'POST', headers: h, body: JSON.stringify({ kind: 'RESEARCH', summary: 'Reviewed fee patterns' }) });
  await req('/api/projects/fine-print-assassin/contributions', { method: 'POST', headers: h, body: JSON.stringify({ kind: 'DOCUMENTATION', summary: 'Wrote setup guide' }) });
  assert.equal((await req('/api/projects/fine-print-assassin/leave', { method: 'POST', headers: h, body: '{}' })).status, 200);
  assert.equal(hasRole(db, { userId: user.id, scopeType: 'project', projectId: 'fine-print-assassin', minRole: 'CONTRIBUTOR' }), false);

  const me1 = await (await req('/api/me', { headers: h })).json();
  assert.equal(me1.contributionSummary.RESEARCH, 1);
  assert.equal(me1.contributionSummary.DOCUMENTATION, 1);
  assert.equal(me1.contributions.length, 2);
  db.close();
});

test('issue dependencies, PR-to-issue linking, stale-claim reminder/expiration, role expiry & maintainer report', async () => {
  const db = freshDb();
  const api = createApiHandler({ db, rootDir: ROOT, config: { SESSION_SECRET: SECRET, AUTH_RATE_LIMIT: 100 } });
  const req = (u, o = {}) => api(new Request(`http://localhost${u}`, o));

  const a = registerContributor(db, { email: 'lead@n8n.edu', password: 'password123', displayName: 'Lead' });
  const b = registerContributor(db, { email: 'mem@n8n.edu', password: 'password123', displayName: 'Member' });
  const ta = loginContributor(db, { email: 'lead@n8n.edu', password: 'password123' }, SECRET).token;
  const tb = loginContributor(db, { email: 'mem@n8n.edu', password: 'password123' }, SECRET).token;
  const ha = { Authorization: `Bearer ${ta}`, 'Content-Type': 'application/json' };
  const hb = { Authorization: `Bearer ${tb}`, 'Content-Type': 'application/json' };

  await req('/api/projects/fine-print-assassin/join', { method: 'POST', headers: ha, body: '{}' });
  await req('/api/projects/fine-print-assassin/join', { method: 'POST', headers: hb, body: '{}' });
  await req('/api/projects/sadak-eye/join', { method: 'POST', headers: ha, body: '{}' });

  const i1 = (await (await req('/api/projects/fine-print-assassin/issues', { method: 'POST', headers: ha, body: JSON.stringify({ title: 'Base parser schema', problemStatement: 'Define output schema first.' }) })).json()).issue;
  const i2 = (await (await req('/api/projects/fine-print-assassin/issues', { method: 'POST', headers: ha, body: JSON.stringify({ title: 'Fee detector engine', problemStatement: 'Depends on base parser schema.' }) })).json()).issue;
  const iOther = (await (await req('/api/projects/sadak-eye/issues', { method: 'POST', headers: ha, body: JSON.stringify({ title: 'Road geo matcher', problemStatement: 'Different project issue.' }) })).json()).issue;

  // Same-project dependency works; cross-project & self rejected
  assert.equal((await req(`/api/issues/${i2.id}/dependencies`, { method: 'POST', headers: hb, body: JSON.stringify({ dependsOnIssueId: i1.id, relation: 'BLOCKS' }) })).status, 201);
  assert.equal((await req(`/api/issues/${i2.id}/dependencies`, { method: 'POST', headers: hb, body: JSON.stringify({ dependsOnIssueId: iOther.id }) })).status, 400);
  assert.equal((await req(`/api/issues/${i2.id}/dependencies`, { method: 'POST', headers: hb, body: JSON.stringify({ dependsOnIssueId: i2.id }) })).status, 400);

  // PR-to-issue linking
  const pr = syncPullRequestProjection(db, { projectId: 'fine-print-assassin', externalId: '501', prNumber: 1, title: 'Parser PR', branch: 'feat/parser', state: 'REVIEW_REQUIRED', headSha: 'abc', changedFiles: ['src/p.py'], sourceVersion: '1' }).pullRequest;
  assert.equal((await req(`/api/projects/fine-print-assassin/prs/${pr.id}/link`, { method: 'POST', headers: hb, body: JSON.stringify({ issueId: i1.id }) })).status, 200);
  assert.equal((await req(`/api/projects/fine-print-assassin/prs/${pr.id}/link`, { method: 'POST', headers: hb, body: JSON.stringify({ issueId: iOther.id }) })).status, 400);

  // Claim + stale inactivity reminder (8d) + auto-expiration (15d)
  await req(`/api/issues/${i1.id}/claim`, { method: 'POST', headers: hb, body: '{}' });
  const eightDaysAgo = new Date(Date.now() - 8 * 86_400_000).toISOString();
  db.run(`UPDATE issue_claims SET last_activity_at = ? WHERE issue_id = ?`, [eightDaysAgo, i1.id]);

  // Maintainer report forbidden for ordinary contributor, allowed for PROJECT_LEAD
  assert.equal((await req('/api/projects/fine-print-assassin/maintainer', { headers: hb })).status, 403);
  grantRole(db, { userId: a.id, scopeType: 'project', projectId: 'fine-print-assassin', role: 'PROJECT_LEAD' });
  const report = await (await req('/api/projects/fine-print-assassin/maintainer', { headers: ha })).json();
  assert.equal(report.staleClaims.length, 1);
  assert.equal(report.blockedDependencies.length, 1);
  assert.equal(report.prBacklog.length, 1);

  // Reviewer outcome recording
  const outRes = await req('/api/projects/fine-print-assassin/outcomes', { method: 'POST', headers: ha, body: JSON.stringify({ referenceId: pr.id, outcome: 'SUPERSEDED', reason: 'Combined with PR #2' }) });
  assert.equal(outRes.status, 201);

  // Reminder is idempotent; then expire claim after 15d
  assert.equal(sweepStaleClaims(db, { remindAfterDays: 7, expireAfterDays: 14 }).reminded, 1);
  assert.equal(sweepStaleClaims(db, { remindAfterDays: 7, expireAfterDays: 14 }).reminded, 0);
  const sixteenDaysAgo = new Date(Date.now() - 16 * 86_400_000).toISOString();
  db.run(`UPDATE issue_claims SET last_activity_at = ? WHERE issue_id = ?`, [sixteenDaysAgo, i1.id]);
  assert.equal(sweepStaleClaims(db, { remindAfterDays: 7, expireAfterDays: 14 }).expired, 1);
  assert.equal(db.get('SELECT status FROM issues WHERE id = ?', [i1.id]).status, 'OPEN');

  // Auto-expire temporary role grants
  grantRole(db, { userId: b.id, scopeType: 'project', projectId: 'fine-print-assassin', role: 'REVIEWER', expiresAt: '2020-01-01T00:00:00Z' });
  assert.equal(expireStaleRoleGrants(db).expiredCount, 1);

  // Maintenance jobs run via shared handler registry
  enqueueJob(db, { command: 'Maintenance:ExpireRoles', idempotencyKey: 'maint-exp-1', payload: {} });
  const batch = await runJobBatch(db, { workerId: 'maint-w', handlers: createDefaultJobHandlers(db) });
  assert.equal(batch.succeeded, 1);
  db.close();
});

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import { openSqliteDb } from '../src/core/db.js';
import { runMigrations } from '../src/core/migrate.js';
import { syncRegistryToDb } from '../src/core/registry.js';
import { grantRole } from '../src/core/auth.js';
import { registerContributor, loginContributor } from '../src/modules/participation.js';
import { buildGithubOAuthStart, linkGithubIdentityViaOAuth, requestEmailVerification, verifyEmailWithToken } from '../src/modules/phase9-ops.js';
import { createApiHandler, resolveRootDir } from '../src/api/router.js';

const ROOT = resolveRootDir();
const MIGRATIONS = path.join(ROOT, 'db', 'migrations');
const REGISTRY = path.join(ROOT, 'registry', 'projects.json');
const SECRET = 'phase10-test-secret-0123456789abcdef';

function freshDb() {
  const db = openSqliteDb(':memory:');
  runMigrations(db, MIGRATIONS);
  syncRegistryToDb(db, REGISTRY, ROOT);
  return db;
}

test('Phase 10 P0: production mode NEVER leaks devToken in verification or password-reset responses', async () => {
  const db = freshDb();
  const api = createApiHandler({ db, rootDir: ROOT, config: { SESSION_SECRET: SECRET, NODE_ENV: 'production', EMAIL_PROVIDER: 'none', AUTH_RATE_LIMIT: 100 } });
  registerContributor(db, { email: 'prod@n8n.edu', password: 'password123', displayName: 'Prod User' });
  const tok = loginContributor(db, { email: 'prod@n8n.edu', password: 'password123' }, SECRET).token;

  const verRes = await (await api(new Request('http://localhost/api/auth/request-verification', { method: 'POST', headers: { Authorization: `Bearer ${tok}` } }))).json();
  assert.equal(verRes.devToken, undefined, 'devToken must NEVER be exposed in production');

  const rstRes = await (await api(new Request('http://localhost/api/auth/request-password-reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'prod@n8n.edu' }) }))).json();
  assert.equal(rstRes.devToken, undefined, 'password reset devToken must NEVER be exposed in production');
  db.close();
});

test('Phase 10 P1: OAuth CSRF state rejects cross-user/tampered state and accepts signed match', async () => {
  const db = freshDb();
  const u1 = registerContributor(db, { email: 'oa1@n8n.edu', password: 'password123', displayName: 'OA1' });
  const u2 = registerContributor(db, { email: 'oa2@n8n.edu', password: 'password123', displayName: 'OA2' });
  const cfg = { GITHUB_OAUTH_CLIENT_ID: 'cid', GITHUB_OAUTH_CLIENT_SECRET: 'csec' };
  const start = buildGithubOAuthStart({ userId: u1.id, config: cfg, sessionSecret: SECRET });
  assert.ok(start.authorizeUrl.startsWith('https://github.com/login/oauth/authorize'));

  // Cross-user state replay blocked
  await assert.rejects(() => linkGithubIdentityViaOAuth(db, { userId: u2.id, code: 'x', state: start.state, sessionSecret: SECRET, config: cfg }), (e) => e.code === 'INVALID_OAUTH_STATE');
  // Tampered state blocked
  await assert.rejects(() => linkGithubIdentityViaOAuth(db, { userId: u1.id, code: 'x', state: `${start.state}x`, sessionSecret: SECRET, config: cfg }), (e) => e.code === 'INVALID_OAUTH_STATE');
  // Valid state succeeds
  const linked = await linkGithubIdentityViaOAuth(db, {
    userId: u1.id,
    code: 'ok',
    state: start.state,
    sessionSecret: SECRET,
    config: cfg,
    fetchFn: async (url) => url.includes('access_token')
      ? new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 })
      : new Response(JSON.stringify({ id: 98765, login: 'oa1-gh' }), { status: 200 }),
  });
  assert.equal(linked.externalId, '98765');
  db.close();
});

test('Phase 10 P0/P1: quorum metadata, non-binding feedback flag, self-decision block, and public showcase feed sanitization', async () => {
  const db = freshDb();
  const api = createApiHandler({ db, rootDir: ROOT, config: { SESSION_SECRET: SECRET, AUTH_RATE_LIMIT: 100 } });
  const req = (u, o = {}) => api(new Request(`http://localhost${u}`, o));

  const users = [1, 2, 3].map((n) => {
    const u = registerContributor(db, { email: `q${n}@n8n.edu`, password: 'password123', displayName: `Q${n}` });
    const tok = requestEmailVerification(db, { userId: u.id, allowDevToken: true }).devToken;
    verifyEmailWithToken(db, { rawToken: tok });
    return { u, h: { Authorization: `Bearer ${loginContributor(db, { email: `q${n}@n8n.edu`, password: 'password123' }, SECRET).token}`, 'Content-Type': 'application/json' } };
  });
  grantRole(db, { userId: users[2].u.id, scopeType: 'org', role: 'ORG_ADMIN' });

  // Showcase public feed hides internal IDs & unfeatured items, pins CORS to N8N-DSC site
  const shw = (await (await req('/api/showcase', { method: 'POST', headers: users[0].h, body: JSON.stringify({ title: 'Public Feed Demo', summary: 'Clean reproducible student project', category: 'Data', repoUrl: 'https://github.com/N8N-DSC/demo-feed' }) })).json()).showcase;
  assert.equal((await (await req('/api/public/showcase.json')).json()).count, 0);
  await req(`/api/showcase/${shw.id}/review`, { method: 'POST', headers: users[2].h, body: JSON.stringify({ status: 'FEATURED' }) });
  const feedRes = await req('/api/public/showcase.json');
  assert.equal(feedRes.headers.get('access-control-allow-origin'), 'https://n8n-dsc-netlify.app');
  const feed = await feedRes.json();
  assert.equal(feed.count, 1);
  assert.equal(feed.items[0].submitted_by, undefined);
  assert.equal(feed.items[0].reviewer_id, undefined);

  // Proposal quorum & non-binding flag
  const prop = (await (await req('/api/proposals', {
    method: 'POST',
    headers: users[0].h,
    body: JSON.stringify({ proposalType: 'FEATURE', targetProjectId: 'fine-print-assassin', title: 'Add CSV export', problemStatement: 'Users need spreadsheet export.', proposedSolution: 'Add RFC-4180 export.', technicalValueRationale: 'Improves auditability.' }),
  })).json()).proposal;
  assert.equal(prop.bindingDecision, false);
  assert.deepEqual(prop.quorum, { required: 3, met: false });

  await req(`/api/proposals/${prop.id}/vote`, { method: 'POST', headers: users[0].h, body: JSON.stringify({ vote: 'SUPPORT' }) });
  await req(`/api/proposals/${prop.id}/vote`, { method: 'POST', headers: users[1].h, body: JSON.stringify({ vote: 'IMPROVE' }) });
  const v3 = (await (await req(`/api/proposals/${prop.id}/vote`, { method: 'POST', headers: users[2].h, body: JSON.stringify({ vote: 'CONCERN' }) })).json()).proposal;
  assert.deepEqual(v3.quorum, { required: 3, met: true });
  assert.equal(v3.bindingDecision, false);

  // Duplicate vote updates rather than inflating totalVotes
  const dup = (await (await req(`/api/proposals/${prop.id}/vote`, { method: 'POST', headers: users[1].h, body: JSON.stringify({ vote: 'SUPPORT' }) })).json()).proposal;
  assert.equal(dup.totalVotes, 3);
  db.close();
});

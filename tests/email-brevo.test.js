import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import { openSqliteDb } from '../src/core/db.js';
import { runMigrations } from '../src/core/migrate.js';
import { syncRegistryToDb } from '../src/core/registry.js';
import { registerContributor, loginContributor } from '../src/modules/participation.js';
import { createEmailAdapter, createNotificationDeliveryFn, BREVO_SMTP_ENDPOINT } from '../src/modules/email.js';
import { retryNotificationDeliveries } from '../src/modules/phase9-ops.js';
import { notifyUser } from '../src/modules/notifications.js';
import { createApiHandler, resolveRootDir } from '../src/api/router.js';

const ROOT = resolveRootDir();
const MIGRATIONS = path.join(ROOT, 'db', 'migrations');
const REGISTRY = path.join(ROOT, 'registry', 'projects.json');
const SECRET = 'brevo-test-secret-0123456789abcdef';
const FAKE_KEY = 'xkeysib-mock-test-key-0000';

function freshDb() {
  const db = openSqliteDb(':memory:');
  runMigrations(db, MIGRATIONS);
  syncRegistryToDb(db, REGISTRY, ROOT);
  return db;
}

test('Brevo adapter fails closed when unconfigured/unsupported and sends valid v3 payload', async () => {
  assert.equal(createEmailAdapter({ EMAIL_PROVIDER: 'none' }).configured, false);
  const partial = createEmailAdapter({ EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: '', EMAIL_FROM: '' });
  assert.equal(partial.configured, false);
  assert.equal(partial.reason, 'MISSING_BREVO_CONFIG');
  assert.throws(() => createEmailAdapter({ EMAIL_PROVIDER: 'mailgun' }), (e) => e.code === 'UNSUPPORTED_EMAIL_PROVIDER');

  let seenUrl = null;
  let seenInit = null;
  const adapter = createEmailAdapter(
    {
      EMAIL_PROVIDER: 'brevo',
      BREVO_API_KEY: FAKE_KEY,
      EMAIL_FROM: 'noreply@example.org',
      EMAIL_FROM_NAME: 'N8N-DSC Test',
    },
    {
      fetchFn: async (url, init) => {
        seenUrl = url;
        seenInit = init;
        return new Response(JSON.stringify({ messageId: '<msg-1@brevo>' }), { status: 201 });
      },
    },
  );
  assert.equal(adapter.configured, true);

  const res = await adapter.send({ to: 'student@n8n.edu', subject: 'Hello\r\nBcc: evil@x.test', text: 'Body text' });
  assert.deepEqual(res, { provider: 'brevo', messageId: '<msg-1@brevo>' });
  assert.equal(seenUrl, BREVO_SMTP_ENDPOINT);
  assert.equal(seenInit.method, 'POST');
  assert.equal(seenInit.headers['api-key'], FAKE_KEY);
  const payload = JSON.parse(seenInit.body);
  assert.deepEqual(payload.sender, { email: 'noreply@example.org', name: 'N8N-DSC Test' });
  assert.deepEqual(payload.to, [{ email: 'student@n8n.edu' }]);
  assert.equal(payload.subject.includes('\n'), false);
  assert.equal(payload.subject.includes('\r'), false);
  assert.equal(payload.textContent, 'Body text');

  // Header injection on recipient blocked
  await assert.rejects(() => adapter.send({ to: 'a@b.com\r\nBcc: evil@x.test', subject: 'Hi', text: 'Body' }), (e) => e.code === 'INVALID_EMAIL_RECIPIENT');

  // Error response redacts API key
  const errAdapter = createEmailAdapter(
    { EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: FAKE_KEY, EMAIL_FROM: 'noreply@example.org' },
    {
      fetchFn: async () => new Response(JSON.stringify({ message: `bad key ${FAKE_KEY}` }), { status: 401 }),
    },
  );
  await assert.rejects(
    () => errAdapter.send({ to: 'student@n8n.edu', subject: 'Hi', text: 'Body' }),
    (e) => e.code === 'EMAIL_DELIVERY_FAILED' && !e.message.includes(FAKE_KEY) && e.message.includes('[REDACTED]'),
  );
});

test('Auth verification & password reset deliver ephemeral tokens via Brevo without DB/API leakage', async () => {
  const db = freshDb();
  const sent = [];
  const api = createApiHandler({
    db,
    rootDir: ROOT,
    config: {
      SESSION_SECRET: SECRET,
      NODE_ENV: 'production',
      PUBLIC_BASE_URL: 'https://unbound.example.org',
      EMAIL_PROVIDER: 'brevo',
      BREVO_API_KEY: FAKE_KEY,
      EMAIL_FROM: 'noreply@example.org',
      AUTH_RATE_LIMIT: 100,
    },
    emailFetchFn: async (_url, init) => {
      sent.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ messageId: `<id-${sent.length}>` }), { status: 201 });
    },
  });

  const user = registerContributor(db, { email: 'alice@n8n.edu', password: 'oldPassword123', displayName: 'Alice' });
  const oldTok = loginContributor(db, { email: 'alice@n8n.edu', password: 'oldPassword123' }, SECRET).token;

  // 1. Request email verification — API response MUST NOT expose devToken
  const verReq = await api(new Request('http://localhost/api/auth/request-verification', {
    method: 'POST',
    headers: { Authorization: `Bearer ${oldTok}` },
  }));
  const verJson = await verReq.json();
  assert.equal(verReq.status, 200);
  assert.equal(verJson.devToken, undefined);
  assert.equal(verJson.emailConfigured, true);
  assert.equal(verJson.delivered, true);
  assert.equal(sent.length, 1);

  const verToken = sent[0].textContent.match(/Token:\s+(\S+)/)?.[1];
  assert.ok(verToken, 'verification email should include one-time token');
  assert.ok(sent[0].textContent.includes('https://unbound.example.org/verify-email?token='));

  // Raw token MUST NOT exist in notifications or auth_tokens tables
  const allNotifs = JSON.stringify(db.all('SELECT * FROM notifications'));
  const allAuthTokens = JSON.stringify(db.all('SELECT * FROM auth_tokens'));
  const verDelivery = db.get(
    `SELECT d.* FROM notification_deliveries d JOIN notifications n ON n.id = d.notification_id WHERE n.event_id = ?`,
    [`auth-token:${verJson.tokenId}`],
  );
  assert.equal(allNotifs.includes(verToken), false);
  assert.equal(allAuthTokens.includes(verToken), false);
  assert.equal(verDelivery.state, 'SENT');
  assert.equal(verDelivery.provider, 'brevo');

  // Verify email using token extracted from mocked Brevo email
  const verConfirm = await api(new Request('http://localhost/api/auth/verify-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: verToken }),
  }));
  assert.equal((await verConfirm.json()).verified, true);

  // 2. Password reset for unknown email MUST NOT call Brevo (no enumeration / quota waste)
  await api(new Request('http://localhost/api/auth/request-password-reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ghost@n8n.edu' }),
  }));
  assert.equal(sent.length, 1);

  // 3. Password reset for active user delivers via Brevo & revokes old sessions
  const rstJson = await (await api(new Request('http://localhost/api/auth/request-password-reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alice@n8n.edu' }),
  }))).json();
  assert.equal(rstJson.devToken, undefined);
  assert.equal(sent.length, 2);

  const rstToken = sent[1].textContent.match(/Token:\s+(\S+)/)?.[1];
  assert.ok(rstToken);
  const rstConfirm = await api(new Request('http://localhost/api/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: rstToken, newPassword: 'newPassword456' }),
  }));
  assert.equal((await rstConfirm.json()).reset, true);

  // Old session rejected after reset
  const meAfter = await api(new Request('http://localhost/api/me', { headers: { Authorization: `Bearer ${oldTok}` } }));
  assert.equal(meAfter.status, 401);

  // 4. Outage handling: Brevo 503 marks delivery FAILED without exposing token in DB or audit logs
  const failApi = createApiHandler({
    db,
    rootDir: ROOT,
    config: {
      SESSION_SECRET: SECRET,
      NODE_ENV: 'production',
      EMAIL_PROVIDER: 'brevo',
      BREVO_API_KEY: FAKE_KEY,
      EMAIL_FROM: 'noreply@example.org',
      AUTH_RATE_LIMIT: 100,
    },
    emailFetchFn: async () => new Response(JSON.stringify({ message: 'provider outage' }), { status: 503 }),
  });
  const failRst = await (await failApi(new Request('http://localhost/api/auth/request-password-reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alice@n8n.edu' }),
  }))).json();
  assert.equal(failRst.accepted, true);
  assert.equal(failRst.devToken, undefined);
  const latestDelivery = db.get('SELECT * FROM notification_deliveries ORDER BY created_at DESC, rowid DESC LIMIT 1');
  assert.equal(latestDelivery.state, 'FAILED');
  assert.equal(latestDelivery.provider, 'brevo');
  assert.equal(latestDelivery.attempt, latestDelivery.max_attempts);
  assert.ok(latestDelivery.error.includes('503'));
  assert.equal(latestDelivery.error.includes(FAKE_KEY), false);

  // 5. Notification retry bridge sends pending notification rows via Brevo (and does NOT resend failed tokenless auth rows)
  const adapter = createEmailAdapter(
    { EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: FAKE_KEY, EMAIL_FROM: 'noreply@example.org' },
    {
      fetchFn: async (_url, init) => {
        sent.push(JSON.parse(init.body));
        return new Response(JSON.stringify({ messageId: '<ntf-1>' }), { status: 201 });
      },
    },
  );
  const sentBeforeRetry = sent.length;
  notifyUser(db, { userId: user.id, eventId: 'brevo-bridge-test', title: 'Issue Update', body: 'Your claim is ready.', emailConfigured: true });
  const deliveryFn = createNotificationDeliveryFn(db, adapter);
  const retryRes = await retryNotificationDeliveries(db, { deliveryFn });
  assert.equal(retryRes.sent, 1);
  assert.equal(sent.length, sentBeforeRetry + 1);
  assert.equal(sent[sent.length - 1].subject, 'Issue Update');
  assert.equal(createNotificationDeliveryFn(db, { configured: false }), null);

  db.close();
});

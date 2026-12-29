import crypto from 'node:crypto';
import { AppError, newId, nowIso, sha256Hex } from '../core/errors.js';
import { hashPasswordAsync, revokeUserSessions } from '../core/auth.js';
import { recordAudit } from '../core/audit.js';
import { requireEmail } from '../core/validation.js';
import { notifyUser } from './notifications.js';
import { linkExternalIdentity } from './participation.js';
import { drainOutbox, runJobBatch, createDefaultJobHandlers, computeBackoffMs } from './orchestration.js';
import { sweepStaleClaims } from './collaboration.js';
import { expireStaleRoleGrants } from './governance.js';

function createAuthTokenRecord(db, { userId, purpose, ttlMinutes = 30, emailConfigured = false }) {
  if (!['EMAIL_VERIFY', 'PASSWORD_RESET'].includes(purpose)) {
    throw new AppError(400, 'INVALID_PURPOSE', 'Unknown token purpose.');
  }
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000).toISOString();
  const id = newId('tok');
  let notificationId = null;

  db.transaction(() => {
    // Invalidate any prior unused tokens for the same user + purpose.
    db.run(
      `UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND purpose = ? AND used_at IS NULL`,
      [nowIso(), userId, purpose],
    );
    db.run(
      `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)`,
      [id, userId, purpose, tokenHash, expiresAt],
    );
    const created = notifyUser(db, {
      userId,
      eventId: `auth-token:${id}`,
      title: purpose === 'EMAIL_VERIFY' ? 'Verify your email' : 'Password reset requested',
      body: emailConfigured
        ? `A one-time ${purpose.toLowerCase()} link was queued for delivery (expires in ${ttlMinutes}m).`
        : `Email provider not configured — token issued safely for deferred delivery (expires in ${ttlMinutes}m).`,
      emailConfigured,
    });
    notificationId = created.notification?.id ?? null;
    recordAudit(db, {
      actorId: userId,
      action: `AUTH_TOKEN_ISSUED:${purpose}`,
      resourceType: 'auth_token',
      resourceId: id,
      newState: { purpose, expiresAt, emailConfigured },
    });
  });

  return { tokenId: id, rawToken, expiresAt, notificationId };
}

function buildAuthEmailContent({ purpose, rawToken, ttlMinutes, publicBaseUrl }) {
  const base = String(publicBaseUrl ?? '').trim().replace(/\/+$/, '');
  const safeBase = /^https?:\/\//i.test(base) ? base : '';
  if (purpose === 'EMAIL_VERIFY') {
    const linkLine = safeBase ? `\nVerification link: ${safeBase}/verify-email?token=${encodeURIComponent(rawToken)}\n` : '';
    return {
      subject: 'PROJECT: UNBOUND — Verify your email address',
      text: `Hello,\n\nUse the one-time token below to verify your email for PROJECT: UNBOUND (N8N-DSC). It expires in ${ttlMinutes} minutes.\n${linkLine}\nToken: ${rawToken}\n\nIf you did not request this, you can safely ignore this message.`,
    };
  }
  const linkLine = safeBase ? `\nReset link: ${safeBase}/reset-password?token=${encodeURIComponent(rawToken)}\n` : '';
  return {
    subject: 'PROJECT: UNBOUND — Password reset request',
    text: `Hello,\n\nA password reset was requested for your PROJECT: UNBOUND (N8N-DSC) account. Use the one-time token below within ${ttlMinutes} minutes.\n${linkLine}\nToken: ${rawToken}\n\nIf you did not request this, you can safely ignore this message.`,
  };
}

async function deliverAuthTokenEmail(db, { emailAdapter, userId, recipientEmail, tokenId, notificationId, purpose, rawToken, ttlMinutes, publicBaseUrl }) {
  const { subject, text } = buildAuthEmailContent({ purpose, rawToken, ttlMinutes, publicBaseUrl });
  try {
    await emailAdapter.send({ to: recipientEmail, subject, text });
    if (notificationId) {
      db.run(`UPDATE notification_deliveries SET provider = ?, state = 'SENT', error = NULL WHERE notification_id = ?`, [emailAdapter.provider, notificationId]);
    }
    return true;
  } catch (err) {
    // Strip ephemeral token defensively so it never reaches DB rows or audit logs.
    const safeError = String(err?.message ?? 'Email delivery failed').replaceAll(rawToken, '[REDACTED]').slice(0, 300);
    if (notificationId) {
      // Raw auth tokens are discarded after send; exhaust retries so background jobs never resend a tokenless generic body.
      db.run(
        `UPDATE notification_deliveries SET provider = ?, state = 'FAILED', attempt = max_attempts, error = ? WHERE notification_id = ?`,
        [emailAdapter.provider, safeError, notificationId],
      );
    }
    recordAudit(db, {
      actorId: userId,
      action: `AUTH_EMAIL_SEND_FAILED:${purpose}`,
      resourceType: 'auth_token',
      resourceId: tokenId,
      result: 'FAILED',
      newState: { provider: emailAdapter.provider, error: safeError },
    });
    return false;
  }
}

/**
 * Generates a one-time CSPRNG token and stores ONLY its SHA-256 hash.
 * In dev/offline mode (no email provider), `emailConfigured` is false and the event is
 * persisted in-app as DEFERRED rather than pretending email was delivered.
 */
export function issueAuthToken(db, { userId, purpose, ttlMinutes = 30, emailConfigured = false, allowDevToken = false }) {
  const { tokenId, rawToken, expiresAt } = createAuthTokenRecord(db, { userId, purpose, ttlMinutes, emailConfigured });
  // Never return raw tokens in API responses unless explicitly running in non-production dev mode.
  const exposeDevToken = allowDevToken && !emailConfigured;
  return { tokenId, expiresAt, emailConfigured, ...(exposeDevToken ? { devToken: rawToken } : {}) };
}

export function requestEmailVerification(db, { userId, emailConfigured = false, allowDevToken = false }) {
  const user = db.get('SELECT id, email_verified FROM users WHERE id = ?', [userId]);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  if (user.email_verified === 1) return { alreadyVerified: true };
  return issueAuthToken(db, { userId, purpose: 'EMAIL_VERIFY', ttlMinutes: 60, emailConfigured, allowDevToken });
}

export async function sendEmailVerification(db, { userId, emailAdapter = null, publicBaseUrl = '', allowDevToken = false }) {
  const user = db.get('SELECT id, email, email_verified FROM users WHERE id = ?', [userId]);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  if (user.email_verified === 1) return { alreadyVerified: true };
  const emailConfigured = Boolean(emailAdapter?.configured);
  const rec = createAuthTokenRecord(db, { userId, purpose: 'EMAIL_VERIFY', ttlMinutes: 60, emailConfigured });
  let delivered = false;
  if (emailConfigured) {
    delivered = await deliverAuthTokenEmail(db, {
      emailAdapter,
      userId,
      recipientEmail: user.email,
      tokenId: rec.tokenId,
      notificationId: rec.notificationId,
      purpose: 'EMAIL_VERIFY',
      rawToken: rec.rawToken,
      ttlMinutes: 60,
      publicBaseUrl,
    });
  }
  const exposeDevToken = allowDevToken && !emailConfigured;
  return {
    tokenId: rec.tokenId,
    expiresAt: rec.expiresAt,
    emailConfigured,
    ...(emailConfigured ? { delivered } : {}),
    ...(exposeDevToken ? { devToken: rec.rawToken } : {}),
  };
}

export function verifyEmailWithToken(db, { rawToken }) {
  if (!rawToken || typeof rawToken !== 'string') {
    throw new AppError(400, 'INVALID_TOKEN', 'Verification token is required.');
  }
  const tokenHash = sha256Hex(rawToken.trim());
  const now = nowIso();
  return db.transaction(() => {
    const row = db.get(
      `SELECT * FROM auth_tokens WHERE token_hash = ? AND purpose = 'EMAIL_VERIFY' AND used_at IS NULL`,
      [tokenHash],
    );
    if (!row || row.expires_at <= now) {
      throw new AppError(400, 'TOKEN_INVALID_OR_EXPIRED', 'Verification token is invalid or expired.');
    }
    db.run('UPDATE auth_tokens SET used_at = ? WHERE id = ?', [now, row.id]);
    db.run('UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?', [now, row.user_id]);
    recordAudit(db, {
      actorId: row.user_id,
      action: 'EMAIL_VERIFIED',
      resourceType: 'user',
      resourceId: row.user_id,
    });
    return { verified: true, userId: row.user_id };
  });
}

export function requestPasswordReset(db, { email, emailConfigured = false, allowDevToken = false }) {
  const cleanEmail = requireEmail(email);
  const user = db.get('SELECT id, account_state FROM users WHERE email = ?', [cleanEmail]);
  // Always return generic response to prevent account enumeration.
  if (!user || user.account_state !== 'ACTIVE') {
    return { accepted: true, message: 'If the account exists, a password reset instruction has been issued.' };
  }
  const issued = issueAuthToken(db, { userId: user.id, purpose: 'PASSWORD_RESET', ttlMinutes: 30, emailConfigured, allowDevToken });
  return {
    accepted: true,
    message: 'If the account exists, a password reset instruction has been issued.',
    ...(issued.devToken ? { devToken: issued.devToken, expiresAt: issued.expiresAt } : {}),
  };
}

export async function sendPasswordReset(db, { email, emailAdapter = null, publicBaseUrl = '', allowDevToken = false }) {
  const cleanEmail = requireEmail(email);
  const user = db.get('SELECT id, email, account_state FROM users WHERE email = ?', [cleanEmail]);
  // Always return generic response to prevent account enumeration.
  if (!user || user.account_state !== 'ACTIVE') {
    return { accepted: true, message: 'If the account exists, a password reset instruction has been issued.' };
  }
  const emailConfigured = Boolean(emailAdapter?.configured);
  const rec = createAuthTokenRecord(db, { userId: user.id, purpose: 'PASSWORD_RESET', ttlMinutes: 30, emailConfigured });
  if (emailConfigured) {
    await deliverAuthTokenEmail(db, {
      emailAdapter,
      userId: user.id,
      recipientEmail: user.email,
      tokenId: rec.tokenId,
      notificationId: rec.notificationId,
      purpose: 'PASSWORD_RESET',
      rawToken: rec.rawToken,
      ttlMinutes: 30,
      publicBaseUrl,
    });
  }
  const exposeDevToken = allowDevToken && !emailConfigured;
  return {
    accepted: true,
    message: 'If the account exists, a password reset instruction has been issued.',
    ...(exposeDevToken ? { devToken: rec.rawToken, expiresAt: rec.expiresAt } : {}),
  };
}

export async function resetPasswordWithToken(db, { rawToken, newPassword }) {
  if (!rawToken || typeof rawToken !== 'string') {
    throw new AppError(400, 'INVALID_TOKEN', 'Reset token is required.');
  }
  const passwordHash = await hashPasswordAsync(newPassword);
  const tokenHash = sha256Hex(rawToken.trim());
  const now = nowIso();
  return db.transaction(() => {
    const row = db.get(
      `SELECT * FROM auth_tokens WHERE token_hash = ? AND purpose = 'PASSWORD_RESET' AND used_at IS NULL`,
      [tokenHash],
    );
    if (!row || row.expires_at <= now) {
      throw new AppError(400, 'TOKEN_INVALID_OR_EXPIRED', 'Reset token is invalid or expired.');
    }
    db.run('UPDATE auth_tokens SET used_at = ? WHERE id = ?', [now, row.id]);
    db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [passwordHash, now, row.user_id]);
    revokeUserSessions(db, row.user_id, row.user_id);
    recordAudit(db, {
      actorId: row.user_id,
      action: 'PASSWORD_RESET_COMPLETED',
      resourceType: 'user',
      resourceId: row.user_id,
    });
    return { reset: true, userId: row.user_id };
  });
}

/**
 * Retries due PENDING/FAILED notification deliveries with bounded exponential backoff.
 */
export async function retryNotificationDeliveries(db, { deliveryFn = null, maxBatch = 20 } = {}) {
  const now = nowIso();
  const due = db.all(
    `SELECT d.*, n.user_id, n.title, n.body
     FROM notification_deliveries d JOIN notifications n ON n.id = d.notification_id
     WHERE d.state IN ('PENDING','FAILED')
       AND d.attempt < d.max_attempts
       AND (d.next_retry_at IS NULL OR d.next_retry_at <= ?)
     ORDER BY d.created_at ASC LIMIT ?`,
    [now, maxBatch],
  );
  let sent = 0;
  let failed = 0;
  let deferred = 0;
  for (const row of due) {
    if (!deliveryFn) {
      db.run(
        `UPDATE notification_deliveries SET state = 'DEFERRED', error = 'No email provider configured; visible in-app.' WHERE id = ?`,
        [row.id],
      );
      deferred += 1;
      continue;
    }
    try {
      await deliveryFn(row);
      db.run(`UPDATE notification_deliveries SET state = 'SENT', error = NULL WHERE id = ?`, [row.id]);
      sent += 1;
    } catch (err) {
      const nextAttempt = row.attempt + 1;
      const nextRetryAt = new Date(Date.now() + computeBackoffMs(nextAttempt)).toISOString();
      db.run(
        `UPDATE notification_deliveries SET state = 'FAILED', attempt = ?, next_retry_at = ?, error = ? WHERE id = ?`,
        [nextAttempt, nextRetryAt, String(err.message).slice(0, 300), row.id],
      );
      failed += 1;
    }
  }
  return { checked: due.length, sent, failed, deferred };
}

/**
 * Idempotent persistent scheduler keyed by (job_name, window_key).
 * Safe across restarts and external cron/Task Scheduler invocations.
 */
export async function runScheduledTask(db, { jobName, windowKey, taskFn, staleMs = 5 * 60_000 }) {
  const now = nowIso();
  const staleBefore = new Date(Date.now() - staleMs).toISOString();
  let acquired = false;
  let recoveredStale = false;
  db.transaction(() => {
    const existing = db.get('SELECT * FROM scheduled_runs WHERE job_name = ? AND window_key = ?', [jobName, windowKey]);
    if (existing && existing.state === 'SUCCEEDED') return;
    if (existing && existing.state === 'RUNNING' && existing.started_at > staleBefore) return;
    if (existing) {
      recoveredStale = existing.state === 'RUNNING';
      const note = recoveredStale ? 'RECOVERED_FROM_STALE_RUNNING' : null;
      db.run(`UPDATE scheduled_runs SET state = 'RUNNING', started_at = ?, last_error = ? WHERE id = ?`, [now, note, existing.id]);
    } else {
      db.run(`INSERT INTO scheduled_runs (id, job_name, window_key, state, started_at) VALUES (?, ?, ?, 'RUNNING', ?)`, [newId('sch'), jobName, windowKey, now]);
    }
    acquired = true;
  });
  if (!acquired) return { jobName, windowKey, skipped: true, reason: 'ALREADY_SUCCEEDED_OR_RUNNING' };

  try {
    const result = await taskFn();
    db.run(
      `UPDATE scheduled_runs SET state = 'SUCCEEDED', result_json = ?, finished_at = ? WHERE job_name = ? AND window_key = ?`,
      [JSON.stringify(result ?? {}), nowIso(), jobName, windowKey],
    );
    return { jobName, windowKey, skipped: false, recoveredStale, state: 'SUCCEEDED', result };
  } catch (err) {
    db.run(
      `UPDATE scheduled_runs SET state = 'FAILED', last_error = ?, finished_at = ? WHERE job_name = ? AND window_key = ?`,
      [String(err.message).slice(0, 400), nowIso(), jobName, windowKey],
    );
    return { jobName, windowKey, skipped: false, recoveredStale, state: 'FAILED', error: String(err.message) };
  }
}

export async function runAllScheduledMaintenance(db, { windowKey = new Date().toISOString().slice(0, 13), deliveryFn = null } = {}) {
  const handlers = createDefaultJobHandlers(db);
  return {
    windowKey,
    outbox: await runScheduledTask(db, { jobName: 'outbox_drain', windowKey: `${windowKey}:${Math.floor(Date.now() / 60_000)}`, taskFn: () => drainOutbox(db) }),
    jobs: await runScheduledTask(db, { jobName: 'job_batch', windowKey: `${windowKey}:${Math.floor(Date.now() / 60_000)}`, taskFn: () => runJobBatch(db, { workerId: `sched:${process.pid}`, handlers }) }),
    staleClaims: await runScheduledTask(db, { jobName: 'stale_claims_sweep', windowKey, taskFn: () => sweepStaleClaims(db) }),
    roleExpiry: await runScheduledTask(db, { jobName: 'role_expiry_sweep', windowKey, taskFn: () => expireStaleRoleGrants(db) }),
    notifications: await runScheduledTask(db, { jobName: 'notification_retries', windowKey, taskFn: () => retryNotificationDeliveries(db, { deliveryFn }) }),
  };
}

/**
 * Generates a signed CSRF-safe OAuth state token bound to userId (10 min TTL).
 */
export function buildGithubOAuthStart({ userId, config = {}, sessionSecret }) {
  if (!config.GITHUB_OAUTH_CLIENT_ID || !config.GITHUB_OAUTH_CLIENT_SECRET) {
    throw new AppError(503, 'OAUTH_NOT_CONFIGURED', 'GitHub OAuth credentials are not configured yet.');
  }
  if (!sessionSecret || sessionSecret.length < 16) {
    throw new AppError(500, 'MISSING_SESSION_SECRET', 'SESSION_SECRET required for OAuth state signing.');
  }
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url');
  const sig = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  const state = `${payload}.${sig}`;
  const url = new URL('https://github.com/login/oauth/authorize');
  url.searchParams.set('client_id', config.GITHUB_OAUTH_CLIENT_ID);
  url.searchParams.set('scope', 'read:user');
  url.searchParams.set('state', state);
  return { authorizeUrl: url.toString(), state };
}

export function verifyGithubOAuthState({ state, expectedUserId, sessionSecret }) {
  if (!state || typeof state !== 'string' || !sessionSecret) return false;
  const parts = state.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.sub === expectedUserId && typeof data.exp === 'number' && data.exp >= Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

/**
 * Links a contributor's GitHub identity strictly via verified OAuth code exchange (never by matching names).
 */
export async function linkGithubIdentityViaOAuth(db, { userId, code, state = null, sessionSecret = '', config = {}, fetchFn = globalThis.fetch }) {
  const clientId = config.GITHUB_OAUTH_CLIENT_ID;
  const clientSecret = config.GITHUB_OAUTH_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new AppError(503, 'OAUTH_NOT_CONFIGURED', 'GitHub OAuth credentials are not configured yet.');
  }
  if (state !== null && !verifyGithubOAuthState({ state, expectedUserId: userId, sessionSecret })) {
    throw new AppError(403, 'INVALID_OAUTH_STATE', 'OAuth CSRF state verification failed.');
  }
  if (!code || typeof code !== 'string') {
    throw new AppError(400, 'INVALID_OAUTH_CODE', 'OAuth authorization code is required.');
  }
  const tokRes = await fetchFn('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code }),
  });
  const tokData = await tokRes.json().catch(() => ({}));
  if (!tokRes.ok || !tokData.access_token) {
    throw new AppError(401, 'OAUTH_EXCHANGE_FAILED', 'Failed to exchange GitHub OAuth code.');
  }
  const userRes = await fetchFn('https://api.github.com/user', {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${tokData.access_token}`, 'User-Agent': 'N8N-DSC-Project-Unbound/0.1' },
  });
  const ghUser = await userRes.json().catch(() => ({}));
  if (!userRes.ok || !ghUser.id) {
    throw new AppError(502, 'GITHUB_USER_FETCH_FAILED', 'Failed to fetch verified GitHub identity.');
  }
  return linkExternalIdentity(db, {
    userId,
    provider: 'github',
    externalId: String(ghUser.id),
    username: ghUser.login ?? null,
    verified: true,
    actorId: userId,
  });
}

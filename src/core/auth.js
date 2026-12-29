import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { AppError, newId, nowIso } from './errors.js';
import { recordAudit } from './audit.js';

const scryptAsync = promisify(crypto.scrypt);

export const ROLES = [
  'VISITOR',
  'CONTRIBUTOR',
  'TRUSTED_CONTRIBUTOR',
  'MODULE_COORDINATOR',
  'REVIEWER',
  'PROJECT_LEAD',
  'MAINTAINER',
  'ORG_ADMIN',
];

const ROLE_LEVEL = Object.fromEntries(ROLES.map((r, i) => [r, i]));

export const MAX_PASSWORD_LENGTH = 256;

function validatePasswordInput(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw new AppError(400, 'WEAK_PASSWORD', 'Password must be at least 8 characters.');
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new AppError(400, 'PASSWORD_TOO_LONG', `Password must be at most ${MAX_PASSWORD_LENGTH} characters.`);
  }
}

export function hashPassword(password) {
  validatePasswordInput(password);
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export async function hashPasswordAsync(password, { algorithm = 'scrypt', iterations = 100_000 } = {}) {
  if (algorithm === 'pbkdf2-sha256') {
    return hashPasswordPbkdf2Async(password, { iterations });
  }
  validatePasswordInput(password);
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = (await scryptAsync(password, salt, 64)).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

/**
 * Versioned Web Crypto PBKDF2-SHA-256 hash (`pbkdf2-sha256:v2:<iter>:<saltHex>:<hashHex>`).
 * Note: Cloudflare Workers `workerd` caps iterations at 100,000; benchmark actual deployed CPU
 * before enabling on Workers Free (10ms CPU limit). Node default remains `scrypt`.
 */
export async function hashPasswordPbkdf2Async(password, { iterations = 100_000 } = {}) {
  validatePasswordInput(password);
  const safeIter = Math.max(10_000, Math.min(600_000, Math.floor(Number(iterations) || 100_000)));
  const salt = crypto.randomBytes(16);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: safeIter, hash: 'SHA-256' }, key, 256);
  return `pbkdf2-sha256:v2:${safeIter}:${salt.toString('hex')}:${Buffer.from(bits).toString('hex')}`;
}

export function needsPasswordRehash(storedHash, { targetAlgorithm = 'scrypt', minPbkdf2Iterations = 100_000 } = {}) {
  if (!storedHash || typeof storedHash !== 'string') return true;
  if (targetAlgorithm === 'scrypt') return !storedHash.startsWith('scrypt:');
  if (targetAlgorithm === 'pbkdf2-sha256') {
    if (!storedHash.startsWith('pbkdf2-sha256:v2:')) return true;
    const iter = Number(storedHash.split(':')[2]);
    return !Number.isFinite(iter) || iter < minPbkdf2Iterations;
  }
  return false;
}

export function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || password.length > MAX_PASSWORD_LENGTH) return false;
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const [, salt, hex] = storedHash.split(':');
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = crypto.scryptSync(password, salt, expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

export async function verifyPasswordAsync(password, storedHash) {
  if (typeof password !== 'string' || password.length > MAX_PASSWORD_LENGTH) return false;
  if (!storedHash || typeof storedHash !== 'string') return false;
  if (storedHash.startsWith('pbkdf2-sha256:v2:')) {
    const [, , iterStr, saltHex, hashHex] = storedHash.split(':');
    const iterations = Number(iterStr);
    if (!Number.isInteger(iterations) || iterations < 10_000 || !saltHex || !hashHex) return false;
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, expected.length * 8);
    const actual = Buffer.from(bits);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  }
  if (!storedHash.startsWith('scrypt:')) return false;
  const [, salt, hex] = storedHash.split(':');
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = await scryptAsync(password, salt, expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64url');
}

export function signSessionToken(payload, secret, ttlSeconds = 86400) {
  if (!secret || secret.length < 16) {
    throw new AppError(500, 'MISSING_SESSION_SECRET', 'Server SESSION_SECRET must be at least 16 characters.');
  }
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + ttlSeconds;
  const body = b64url(JSON.stringify({ ...payload, iat, exp }));
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(token, secret) {
  if (!token || typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let data;
  try {
    data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!data?.sub || typeof data.exp !== 'number' || data.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  return data;
}

export function grantRole(db, {
  userId,
  scopeType,
  projectId = null,
  role,
  grantedBy = null,
  reason = '',
  expiresAt = null,
}) {
  if (!ROLES.includes(role)) {
    throw new AppError(400, 'INVALID_ROLE', `Unknown role: ${role}`);
  }
  if (scopeType === 'org' && projectId !== null) {
    throw new AppError(400, 'INVALID_SCOPE', 'Org-scoped role must not specify a projectId.');
  }
  if (scopeType === 'project' && !projectId) {
    throw new AppError(400, 'INVALID_SCOPE', 'Project-scoped role requires a projectId.');
  }
  const id = newId('grant');
  db.run(
    `INSERT INTO project_role_grants
      (id, user_id, scope_type, project_id, role, granted_by, reason, is_temporary, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, scopeType, projectId, role, grantedBy, reason, expiresAt ? 1 : 0, expiresAt],
  );
  recordAudit(db, {
    actorId: grantedBy,
    action: 'ROLE_GRANTED',
    resourceType: 'role_grant',
    resourceId: id,
    authorizationContext: `${scopeType}:${projectId ?? 'org'}:${role}`,
    newState: { userId, scopeType, projectId, role, expiresAt, reason },
  });
  return id;
}

export function revokeRole(db, { grantId, actorId }) {
  const grant = db.get('SELECT * FROM project_role_grants WHERE id = ? AND revoked_at IS NULL', [grantId]);
  if (!grant) throw new AppError(404, 'GRANT_NOT_FOUND', 'Active role grant not found.');
  db.run('UPDATE project_role_grants SET revoked_at = ? WHERE id = ?', [nowIso(), grantId]);
  recordAudit(db, {
    actorId,
    action: 'ROLE_REVOKED',
    resourceType: 'role_grant',
    resourceId: grantId,
    previousState: { userId: grant.user_id, scopeType: grant.scope_type, projectId: grant.project_id, role: grant.role },
    newState: { revoked: true },
  });
  return { grantId, revoked: true };
}

export function revokeProjectRolesForUser(db, { userId, projectId, actorId, reason = 'Membership inactive' }) {
  const active = db.all(
    `SELECT id, role FROM project_role_grants
     WHERE user_id = ? AND scope_type = 'project' AND project_id = ? AND revoked_at IS NULL`,
    [userId, projectId],
  );
  const now = nowIso();
  for (const g of active) {
    db.run('UPDATE project_role_grants SET revoked_at = ? WHERE id = ?', [now, g.id]);
    recordAudit(db, {
      actorId,
      action: 'ROLE_REVOKED',
      resourceType: 'role_grant',
      resourceId: g.id,
      previousState: { userId, scopeType: 'project', projectId, role: g.role },
      newState: { revoked: true, reason },
    });
  }
  return active.length;
}

/**
 * Strictly scoped permission check:
 * - A project-scoped role NEVER satisfies an org-scoped requirement.
 * - Expired temporary grants are ignored.
 * - Non-ACTIVE project memberships block project-scoped access even if a stale grant exists.
 */
export function hasRole(db, { userId, scopeType, projectId = null, minRole, allowOrgAdmin = false }) {
  if (!userId) return false;
  const now = nowIso();
  const minLevel = ROLE_LEVEL[minRole];
  if (minLevel === undefined) return false;

  if (scopeType === 'project') {
    const membership = db.get(
      'SELECT state FROM project_memberships WHERE project_id = ? AND user_id = ?',
      [projectId, userId],
    );
    const hasActiveMembership = membership?.state === 'ACTIVE';
    const grants = db.all(
      `SELECT scope_type, project_id, role, expires_at FROM project_role_grants
       WHERE user_id = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)`,
      [userId, now],
    );
    for (const g of grants) {
      const level = ROLE_LEVEL[g.role] ?? -1;
      if (g.scope_type === 'project' && g.project_id === projectId && level >= minLevel) {
        // Explicit membership row in SUSPENDED/LEFT/REVOKED state always overrides project grant.
        if (!membership || hasActiveMembership) return true;
      }
      if (allowOrgAdmin && g.scope_type === 'org' && g.role === 'ORG_ADMIN') return true;
    }
    return false;
  }

  const grants = db.all(
    `SELECT role FROM project_role_grants
     WHERE user_id = ? AND scope_type = 'org' AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)`,
    [userId, now],
  );
  return grants.some((g) => (ROLE_LEVEL[g.role] ?? -1) >= minLevel);
}

export function requireRole(db, opts) {
  if (!hasRole(db, opts)) {
    recordAudit(db, {
      actorId: opts.userId ?? null,
      action: 'AUTHZ_DENIED',
      resourceType: opts.scopeType,
      resourceId: opts.projectId ?? 'org',
      authorizationContext: `required:${opts.minRole}`,
      result: 'DENIED',
    });
    throw new AppError(403, 'FORBIDDEN', `Requires ${opts.minRole} on ${opts.scopeType}${opts.projectId ? `:${opts.projectId}` : ''}.`);
  }
}

export function revokeUserSessions(db, userId, actorId = null) {
  db.run('UPDATE users SET token_version = token_version + 1, updated_at = ? WHERE id = ?', [nowIso(), userId]);
  recordAudit(db, {
    actorId: actorId ?? userId,
    action: 'USER_SESSIONS_REVOKED',
    resourceType: 'user',
    resourceId: userId,
  });
}

export function getAuthUser(db, userId, tokenVersion = null) {
  if (!userId) return null;
  const user = db.get(
    'SELECT id, email, email_verified, account_state, token_version, created_at FROM users WHERE id = ?',
    [userId],
  );
  if (!user || user.account_state !== 'ACTIVE') return null;
  if (tokenVersion !== null && user.token_version !== tokenVersion) return null;
  return user;
}

import registryData from '../registry/projects.json' with { type: 'json' };
import {
  newId,
  nowIso,
  randomToken,
  sha256Hex,
  hmacSha256Base64url,
  signSessionToken,
  verifySessionToken,
  verifyWebhookSignature,
  hashPasswordPbkdf2,
  verifyPasswordVersioned,
  timingSafeEqualStr,
  benchmarkCrypto,
} from './crypto.js';
import {
  d1Get,
  d1All,
  d1Run,
  checkRateLimitD1,
  consumeQuotaD1,
  claimIssueD1,
  runScheduledTaskD1,
  recordAuditD1,
} from './db-d1.js';
import { handleParityRoutes } from './parity-routes.js';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self';",
};

const ROLE_ORDER = ['VISITOR', 'CONTRIBUTOR', 'TRUSTED_CONTRIBUTOR', 'MODULE_COORDINATOR', 'REVIEWER', 'PROJECT_LEAD', 'MAINTAINER', 'ORG_ADMIN'];
const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const MAX_JSON_BYTES = 256_000;
const MAX_WEBHOOK_BYTES = 2 * 1024 * 1024;
const SAFE_HEADER_RE = /^[A-Za-z0-9_.:-]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CONTRIBUTION_KINDS = ['CODE', 'RESEARCH', 'DESIGN', 'DOCUMENTATION', 'TESTING', 'REVIEW', 'MENTORING', 'MAINTENANCE', 'BUG_REPORT', 'INCIDENT_RESPONSE', 'ARCHITECTURE', 'DATA_PREP'];
const SHOWCASE_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'FEATURED', 'CHANGES_REQUESTED', 'ARCHIVED'];
const PROPOSAL_TYPES = ['NEW_PROJECT', 'FEATURE', 'RESEARCH_TRACK', 'IMPROVEMENT', 'RETAIN', 'PAUSE', 'ARCHIVE', 'REMOVAL_REVIEW'];
const PROPOSAL_STATUSES = ['OPEN', 'IMPROVEMENT_WINDOW', 'UNDER_REVIEW', 'APPROVED', 'DEFERRED', 'ARCHIVED', 'REJECTED'];
const VOTE_CHOICES = ['SUPPORT', 'IMPROVE', 'CONCERN', 'ABSTAIN'];
const PR_VERDICTS = ['COMMENT', 'APPROVE', 'CHANGES_REQUESTED', 'AI_ADVISORY'];

class HttpError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...extraHeaders },
  });
}

function clientIp(request) {
  return request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'edge';
}

async function readTextLimited(request, maxBytes) {
  const txt = await request.text();
  if (new TextEncoder().encode(txt).byteLength > maxBytes) {
    throw new HttpError(413, 'PAYLOAD_TOO_LARGE', `Payload exceeded ${maxBytes} byte limit.`);
  }
  return txt;
}

async function readJson(request, maxBytes = MAX_JSON_BYTES) {
  const txt = await readTextLimited(request, maxBytes);
  if (!txt) return {};
  try {
    const parsed = JSON.parse(txt);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new HttpError(400, 'INVALID_JSON', 'Request body must be a JSON object.');
    }
    return parsed;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, 'INVALID_JSON', 'Invalid JSON body.');
  }
}

function requireText(val, field, min = 1, max = 500) {
  const s = String(val ?? '').trim();
  if (s.length < min || s.length > max) throw new HttpError(400, 'INVALID_TEXT', `${field} must be ${min}-${max} chars.`);
  return s;
}

function requireEmail(val) {
  const s = String(val ?? '').trim().toLowerCase();
  if (!s || s.length > 254 || !EMAIL_RE.test(s)) throw new HttpError(400, 'INVALID_EMAIL', 'Valid email is required.');
  return s;
}

function requireSafeUrl(val, field, required = false) {
  if (!val) {
    if (required) throw new HttpError(400, 'URL_REQUIRED', `${field} is required.`);
    return null;
  }
  try {
    const u = new URL(String(val));
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad proto');
    return u.toString();
  } catch {
    throw new HttpError(400, 'INVALID_URL', `${field} must be a valid http(s) URL.`);
  }
}

async function enforceRateLimit(db, request, scope, max = 30) {
  const rl = await checkRateLimitD1(db, { key: `${scope}:${clientIp(request)}`, max });
  if (!rl.allowed) throw new HttpError(429, 'RATE_LIMITED', 'Too many requests; please retry shortly.');
}

async function getBearerUser(db, request, secret) {
  const auth = request.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return null;
  const payload = await verifySessionToken(auth.slice(7).trim(), secret);
  if (!payload?.sub) return null;
  const user = await d1Get(db, 'SELECT id, email, email_verified, account_state, token_version FROM users WHERE id = ?', [payload.sub]);
  if (!user || user.account_state !== 'ACTIVE') return null;
  if (Number(payload.tv ?? 0) !== Number(user.token_version ?? 1)) return null;
  return user;
}

async function requireAuth(db, request, secret) {
  const user = await getBearerUser(db, request, secret);
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Authentication required.');
  return user;
}

async function hasRole(db, userId, scopeType, projectId, minRole) {
  const need = ROLE_ORDER.indexOf(minRole);
  const rows = await d1All(
    db,
    `SELECT scope_type, project_id, role FROM project_role_grants
     WHERE user_id = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)`,
    [userId, nowIso()],
  );
  return rows.some((r) => {
    const lvl = ROLE_ORDER.indexOf(r.role);
    if (r.scope_type === 'org' && r.role === 'ORG_ADMIN') return true;
    if (scopeType === 'org') return r.scope_type === 'org' && lvl >= need;
    return r.scope_type === 'project' && r.project_id === projectId && lvl >= need;
  });
}

async function requireRole(db, userId, scopeType, projectId, minRole) {
  if (!(await hasRole(db, userId, scopeType, projectId, minRole))) {
    throw new HttpError(403, 'FORBIDDEN', `Requires ${minRole} permission.`);
  }
}

async function requireActiveMember(db, userId, projectId) {
  const m = await d1Get(db, 'SELECT state FROM project_memberships WHERE project_id = ? AND user_id = ?', [projectId, userId]);
  if (!m || m.state !== 'ACTIVE') throw new HttpError(403, 'NOT_PROJECT_MEMBER', 'Active membership in this project is required.');
}

async function sendBrevoEmail(env, db, { to, subject, text }) {
  const provider = String(env.EMAIL_PROVIDER ?? 'none').toLowerCase();
  const apiKey = String(env.BREVO_API_KEY ?? '').trim();
  const fromEmail = String(env.EMAIL_FROM ?? '').trim();
  if (provider !== 'brevo' || !apiKey || !fromEmail) {
    return { configured: false, sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
  }
  const quota = await consumeQuotaD1(db, { service: 'brevo', metric: 'emails', limit: 300, nonEssential: false });
  if (!quota.allowed) {
    return { configured: true, sent: false, reason: quota.code, retryAfterSeconds: quota.retryAfterSeconds };
  }
  const res = await fetch(BREVO_ENDPOINT, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'api-key': apiKey },
    body: JSON.stringify({
      sender: { email: fromEmail, name: String(env.EMAIL_FROM_NAME ?? 'N8N-DSC · PROJECT: UNBOUND').slice(0, 100) },
      to: [{ email: to }],
      subject: String(subject).replace(/[\r\n]+/g, ' ').slice(0, 200),
      textContent: String(text),
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const safe = String(body?.message ?? `HTTP ${res.status}`).replaceAll(apiKey, '[REDACTED]').slice(0, 160);
    return { configured: true, sent: false, reason: `BREVO_${res.status}: ${safe}` };
  }
  return { configured: true, sent: true };
}

async function issueAuthTokenD1(env, db, { userId, recipientEmail, purpose, ttlMinutes = 30 }) {
  const rawToken = randomToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000).toISOString();
  const tokId = newId('tok');
  const ntfId = newId('ntf');
  const emailConfigured = String(env.EMAIL_PROVIDER ?? 'none').toLowerCase() === 'brevo' && Boolean(env.BREVO_API_KEY && env.EMAIL_FROM);
  const now = nowIso();

  await db.batch([
    db.prepare('UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND purpose = ? AND used_at IS NULL').bind(now, userId, purpose),
    db.prepare('INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)').bind(tokId, userId, purpose, tokenHash, expiresAt),
    db.prepare(`INSERT INTO notifications (id, user_id, event_id, channel, title, body) VALUES (?, ?, ?, 'IN_APP', ?, ?)`)
      .bind(ntfId, userId, `auth-token:${tokId}`, purpose === 'EMAIL_VERIFY' ? 'Verify your email' : 'Password reset requested', `One-time ${purpose.toLowerCase()} link requested (expires in ${ttlMinutes}m).`),
    db.prepare(`INSERT INTO notification_deliveries (id, notification_id, provider, state, attempt, error) VALUES (?, ?, ?, ?, 1, ?)`)
      .bind(newId('ndl'), ntfId, emailConfigured ? 'brevo' : 'in_app_only', emailConfigured ? 'PENDING' : 'DEFERRED', emailConfigured ? null : 'Email unconfigured'),
  ]);

  let delivered = false;
  if (emailConfigured) {
    const base = String(env.PUBLIC_BASE_URL ?? '').replace(/\/+$/, '');
    const pathPart = purpose === 'EMAIL_VERIFY' ? 'verify-email' : 'reset-password';
    const link = base ? `\nLink: ${base}/${pathPart}?token=${encodeURIComponent(rawToken)}\n` : '';
    const sendRes = await sendBrevoEmail(env, db, {
      to: recipientEmail,
      subject: purpose === 'EMAIL_VERIFY' ? 'PROJECT: UNBOUND — Verify your email address' : 'PROJECT: UNBOUND — Password reset request',
      text: `Hello,\n\nOne-time token for PROJECT: UNBOUND (N8N-DSC), valid for ${ttlMinutes} minutes.\n${link}\nToken: ${rawToken}\n`,
    });
    delivered = sendRes.sent;
    await d1Run(
      db,
      `UPDATE notification_deliveries SET state = ?, attempt = CASE WHEN ? THEN attempt ELSE max_attempts END, error = ? WHERE notification_id = ?`,
      [sendRes.sent ? 'SENT' : 'FAILED', sendRes.sent ? 1 : 0, sendRes.sent ? null : String(sendRes.reason).replaceAll(rawToken, '[REDACTED]').slice(0, 200), ntfId],
    );
  }
  return { tokenId: tokId, expiresAt, emailConfigured, delivered };
}

async function runMaintenanceCron(env) {
  const db = env.DB;
  const windowHour = new Date().toISOString().slice(0, 13);
  const windowMin = new Date().toISOString().slice(0, 16);

  const staleClaims = await runScheduledTaskD1(db, {
    jobName: 'stale_claims_sweep',
    windowKey: windowHour,
    taskFn: async () => {
      const reminderCutoff = new Date(Date.now() - 7 * 86_400_000).toISOString();
      const expiryCutoff = new Date(Date.now() - 14 * 86_400_000).toISOString();
      const stale = await d1All(db, `SELECT id, issue_id, user_id, reminder_sent_at FROM issue_claims WHERE state = 'ACTIVE' AND last_activity_at <= ? LIMIT 50`, [reminderCutoff]);
      let reminded = 0;
      let expired = 0;
      for (const c of stale) {
        if (!c.reminder_sent_at) {
          await db.batch([
            db.prepare('UPDATE issue_claims SET reminder_sent_at = ? WHERE id = ?').bind(nowIso(), c.id),
            db.prepare(`INSERT OR IGNORE INTO notifications (id, user_id, event_id, channel, title, body) VALUES (?, ?, ?, 'IN_APP', 'Inactive claim reminder', ?)`).bind(newId('ntf'), c.user_id, `stale-claim:${c.id}`, `Claim ${c.id} has been inactive for 7+ days.`),
          ]);
          reminded += 1;
        }
      }
      const toExpire = await d1All(db, `SELECT id, issue_id FROM issue_claims WHERE state = 'ACTIVE' AND last_activity_at <= ? LIMIT 50`, [expiryCutoff]);
      for (const c of toExpire) {
        await db.batch([
          db.prepare(`UPDATE issue_claims SET state = 'EXPIRED', released_at = ? WHERE id = ? AND state = 'ACTIVE'`).bind(nowIso(), c.id),
          db.prepare(`UPDATE issues SET status = 'OPEN', updated_at = ? WHERE id = ? AND status = 'CLAIMED' AND NOT EXISTS (SELECT 1 FROM issue_claims WHERE issue_id = ? AND state = 'ACTIVE')`).bind(nowIso(), c.issue_id, c.issue_id),
        ]);
        expired += 1;
      }
      return { reminded, expired };
    },
  });

  const roleExpiry = await runScheduledTaskD1(db, {
    jobName: 'role_expiry_sweep',
    windowKey: windowHour,
    taskFn: async () => {
      const now = nowIso();
      const res = await d1Run(db, `UPDATE project_role_grants SET revoked_at = ? WHERE revoked_at IS NULL AND expires_at IS NOT NULL AND expires_at <= ?`, [now, now]);
      return { expiredCount: res.changes };
    },
  });

  const outbox = await runScheduledTaskD1(db, {
    jobName: 'outbox_drain',
    windowKey: windowMin,
    taskFn: async () => {
      const pending = await d1All(db, `SELECT id, event_type, aggregate_id FROM outbox_events WHERE published = 0 LIMIT 25`);
      let dispatched = 0;
      for (const evt of pending) {
        await d1Run(db, `UPDATE outbox_events SET published = 1, published_at = ? WHERE id = ?`, [nowIso(), evt.id]);
        dispatched += 1;
      }
      return { dispatched };
    },
  });

  return { windowHour, staleClaims, roleExpiry, outbox };
}

async function getProposalWithVotesD1(db, proposalId) {
  const row = await d1Get(db, 'SELECT * FROM community_proposals WHERE id = ?', [proposalId]);
  if (!row) throw new HttpError(404, 'PROPOSAL_NOT_FOUND', 'Proposal not found.');
  const counts = await d1All(db, 'SELECT vote, COUNT(*) AS count FROM proposal_votes WHERE proposal_id = ? GROUP BY vote', [proposalId]);
  const tally = Object.fromEntries(VOTE_CHOICES.map((c) => [c, 0]));
  for (const r of counts) tally[r.vote] = Number(r.count);
  const totalVotes = Object.values(tally).reduce((a, b) => a + b, 0);
  return {
    ...row,
    tally,
    totalVotes,
    bindingDecision: false,
    quorum: { required: 3, met: totalVotes >= 3 },
    governancePrinciple: 'Community votes (SUPPORT, IMPROVE, CONCERN, ABSTAIN) are non-binding feedback signals — popularity is never the sole measure of technical value.',
  };
}

async function handleApi(request, env) {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();
  const db = env.DB;
  const secret = env.SESSION_SECRET ?? '';
  const uploadsEnabled = String(env.UPLOADS_ENABLED ?? 'false') !== 'false';

  try {
    // Secret-guarded real workerd CPU benchmark endpoint (remove or keep gated after ADR-0002 audit).
    if (method === 'POST' && pathname === '/api/internal/bench-crypto') {
      const provided = request.headers.get('x-bench-secret') ?? '';
      if (!secret || !timingSafeEqualStr(provided, secret)) throw new HttpError(403, 'FORBIDDEN', 'Invalid benchmark secret.');
      return json({ runtime: 'cloudflare-workerd', results: await benchmarkCrypto() });
    }

    if (method === 'GET' && pathname === '/api/health') {
      const projects = (await d1Get(db, 'SELECT COUNT(*) AS count FROM projects'))?.count ?? 0;
      const users = (await d1Get(db, 'SELECT COUNT(*) AS count FROM users'))?.count ?? 0;
      const dlq = (await d1Get(db, `SELECT COUNT(*) AS count FROM automation_jobs WHERE state = 'DEAD_LETTER'`))?.count ?? 0;
      return json({
        status: 'ok',
        runtime: 'cloudflare-workers-d1',
        organisation: 'N8N-DSC',
        initiative: 'PROJECT: UNBOUND',
        aiEnabled: String(env.AI_ENABLED ?? 'false') === 'true',
        aiProvider: String(env.AI_PROVIDER ?? 'none'),
        uploadsEnabled,
        counts: { projects: Number(projects), contributors: Number(users), deadLetterJobs: Number(dlq) },
      });
    }

    if (method === 'GET' && pathname === '/api/opportunities') {
      const items = await d1All(
        db,
        `SELECT i.id, i.project_id, p.name AS project_name, i.title, i.module_slug, i.priority, i.status, i.created_at
         FROM issues i JOIN projects p ON p.id = i.project_id
         WHERE i.status = 'OPEN' ORDER BY i.created_at DESC LIMIT 100`,
      );
      return json({ items });
    }

    if (method === 'GET' && pathname === '/api/projects') {
      const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
      const category = (url.searchParams.get('category') ?? '').trim();
      const risk = (url.searchParams.get('risk') ?? '').trim().toUpperCase();
      const status = (url.searchParams.get('status') ?? '').trim().toUpperCase();
      const allProjects = await d1All(db, 'SELECT * FROM projects ORDER BY project_number ASC');
      const categories = [...new Set(allProjects.map((p) => p.category))].sort();
      const issueRows = await d1All(db, `SELECT project_id, status, COUNT(*) AS c FROM issues GROUP BY project_id, status`);
      const memberRows = await d1All(db, `SELECT project_id, COUNT(*) AS c FROM project_memberships WHERE state = 'ACTIVE' GROUP BY project_id`);
      const memberMap = Object.fromEntries(memberRows.map((m) => [m.project_id, Number(m.c)]));
      const issueMap = {};
      for (const r of issueRows) {
        issueMap[r.project_id] ??= { open: 0, claimed: 0 };
        if (r.status === 'OPEN') issueMap[r.project_id].open = Number(r.c);
        if (r.status === 'CLAIMED') issueMap[r.project_id].claimed = Number(r.c);
      }
      const items = allProjects
        .filter((p) => (!q || `${p.name} ${p.problem} ${p.description} ${p.category}`.toLowerCase().includes(q))
          && (!category || p.category === category)
          && (!risk || p.risk_class === risk)
          && (!status || p.participation_status === status))
        .map((p) => ({ ...p, contributor_count: memberMap[p.id] ?? 0, issue_counts: issueMap[p.id] ?? { open: 0, claimed: 0 } }));
      return json({ items, categories, total: items.length, registryVersion: registryData.registry_version });
    }

    const projectDetailMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)$/);
    if (method === 'GET' && projectDetailMatch) {
      const id = projectDetailMatch[1];
      const project = await d1Get(db, 'SELECT * FROM projects WHERE id = ?', [id]);
      if (!project) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      const user = await getBearerUser(db, request, secret);
      const [modules, issues, adrs, contributions, memberRow] = await Promise.all([
        d1All(db, 'SELECT * FROM project_modules WHERE project_id = ? ORDER BY slug', [id]),
        d1All(db, `SELECT i.*, (SELECT COUNT(*) FROM issue_claims c WHERE c.issue_id = i.id AND c.state = 'ACTIVE') AS active_claim_count FROM issues i WHERE i.project_id = ? ORDER BY i.created_at DESC LIMIT 100`, [id]),
        user
          ? d1All(db, 'SELECT * FROM architecture_decisions WHERE project_id = ? ORDER BY created_at DESC', [id])
          : d1All(db, `SELECT * FROM architecture_decisions WHERE project_id = ? AND status = 'APPROVED' ORDER BY created_at DESC`, [id]),
        d1All(db, 'SELECT id, user_id, kind, summary, created_at FROM contributions WHERE project_id = ? ORDER BY created_at DESC LIMIT 50', [id]),
        d1Get(db, `SELECT COUNT(*) AS c FROM project_memberships WHERE project_id = ? AND state = 'ACTIVE'`, [id]),
      ]);
      return json({ project: { ...project, contributor_count: Number(memberRow?.c ?? 0) }, modules, issues, adrs, contributions, specDrift: { drifted: false }, prOverlaps: [] });
    }

    const exportMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/export$/);
    if (method === 'GET' && exportMatch) {
      await enforceRateLimit(db, request, 'export', 30);
      const q = await consumeQuotaD1(db, { service: 'exports', metric: 'count', limit: 500, nonEssential: true });
      if (!q.allowed) throw new HttpError(503, q.code, 'Export quota paused until 00:00 UTC.', { retryAfterSeconds: q.retryAfterSeconds });
      const project = await d1Get(db, 'SELECT * FROM projects WHERE id = ?', [exportMatch[1]]);
      if (!project) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      const format = (url.searchParams.get('format') ?? 'MARKDOWN').toUpperCase();
      const content = format === 'JSON'
        ? JSON.stringify({ id: project.id, name: project.name, problem: project.problem, safetyNotice: project.safety_notice, specVersion: project.spec_version }, null, 2)
        : `# ${project.name}\n\n**Problem:** ${project.problem}\n\n**Safety Notice (${project.risk_class}):** ${project.safety_notice}\n\n**Spec:** ${project.spec_path} (v${project.spec_version})\n`;
      return json({ format, contentHash: await sha256Hex(content), content, manifest: { isStale: false, warnings: [] } });
    }

    // Auth (versioned PBKDF2-SHA-256 + passwordless magic-link ready)
    if (method === 'POST' && pathname === '/api/auth/register') {
      await enforceRateLimit(db, request, 'auth', 20);
      const body = await readJson(request);
      const email = requireEmail(body.email);
      const displayName = requireText(body.displayName, 'displayName', 2, 100);
      const existing = await d1Get(db, 'SELECT id FROM users WHERE email = ?', [email]);
      if (existing) throw new HttpError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
      const passwordHash = await hashPasswordPbkdf2(body.password, 100_000);
      const userId = newId('usr');
      await db.batch([
        db.prepare('INSERT INTO users (id, email, password_hash, email_verified, account_state) VALUES (?, ?, ?, 0, ?)').bind(userId, email, passwordHash, 'ACTIVE'),
        db.prepare('INSERT INTO contributor_profiles (user_id, display_name) VALUES (?, ?)').bind(userId, displayName),
      ]);
      return json({ user: { id: userId, email, displayName } }, 201);
    }

    if (method === 'POST' && pathname === '/api/auth/login') {
      await enforceRateLimit(db, request, 'auth', 30);
      const body = await readJson(request);
      const email = requireEmail(body.email);
      const user = await d1Get(db, 'SELECT * FROM users WHERE email = ?', [email]);
      if (!user || user.account_state !== 'ACTIVE') throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      const check = await verifyPasswordVersioned(body.password, user.password_hash);
      if (check.unsupported) {
        throw new HttpError(409, 'PASSWORD_REHASH_REQUIRED', 'Use email password reset to upgrade legacy scrypt hash on Workers.');
      }
      if (!check.ok) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      const token = await signSessionToken({ sub: user.id, tv: user.token_version ?? 1 }, secret, 86_400);
      return json({ token, user: { id: user.id, email: user.email, email_verified: user.email_verified } });
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      const user = await requireAuth(db, request, secret);
      await d1Run(db, 'UPDATE users SET token_version = token_version + 1, updated_at = ? WHERE id = ?', [nowIso(), user.id]);
      return json({ loggedOut: true });
    }

    if (method === 'POST' && pathname === '/api/auth/request-verification') {
      await enforceRateLimit(db, request, 'auth', 20);
      const user = await requireAuth(db, request, secret);
      if (user.email_verified === 1) return json({ alreadyVerified: true });
      return json(await issueAuthTokenD1(env, db, { userId: user.id, recipientEmail: user.email, purpose: 'EMAIL_VERIFY', ttlMinutes: 60 }));
    }

    if (method === 'POST' && pathname === '/api/auth/verify-email') {
      await enforceRateLimit(db, request, 'auth', 20);
      const body = await readJson(request);
      const tokenHash = await sha256Hex(String(body.token ?? '').trim());
      const now = nowIso();
      const row = await d1Get(db, `SELECT * FROM auth_tokens WHERE token_hash = ? AND purpose = 'EMAIL_VERIFY' AND used_at IS NULL AND expires_at > ?`, [tokenHash, now]);
      if (!row) throw new HttpError(400, 'TOKEN_INVALID_OR_EXPIRED', 'Verification token is invalid or expired.');
      await db.batch([
        db.prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL').bind(now, row.id),
        db.prepare('UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?').bind(now, row.user_id),
      ]);
      return json({ verified: true, userId: row.user_id });
    }

    if (method === 'POST' && pathname === '/api/auth/request-password-reset') {
      await enforceRateLimit(db, request, 'auth', 20);
      const body = await readJson(request);
      const email = requireEmail(body.email);
      const user = await d1Get(db, 'SELECT id, email, account_state FROM users WHERE email = ?', [email]);
      if (user && user.account_state === 'ACTIVE') {
        await issueAuthTokenD1(env, db, { userId: user.id, recipientEmail: user.email, purpose: 'PASSWORD_RESET', ttlMinutes: 30 });
      }
      return json({ accepted: true, message: 'If the account exists, a password reset instruction has been issued.' });
    }

    if (method === 'POST' && pathname === '/api/auth/reset-password') {
      await enforceRateLimit(db, request, 'auth', 20);
      const body = await readJson(request);
      const tokenHash = await sha256Hex(String(body.token ?? '').trim());
      const now = nowIso();
      const row = await d1Get(db, `SELECT * FROM auth_tokens WHERE token_hash = ? AND purpose = 'PASSWORD_RESET' AND used_at IS NULL AND expires_at > ?`, [tokenHash, now]);
      if (!row) throw new HttpError(400, 'TOKEN_INVALID_OR_EXPIRED', 'Reset token is invalid or expired.');
      const passwordHash = await hashPasswordPbkdf2(body.newPassword, 100_000);
      await db.batch([
        db.prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL').bind(now, row.id),
        db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?').bind(passwordHash, now, row.user_id),
      ]);
      return json({ reset: true, userId: row.user_id });
    }

    // GitHub OAuth (trim secrets to prevent %0D%0A breaking authorize URLs; explicit redirect_uri)
    if (method === 'GET' && pathname === '/api/auth/github/status') {
      return json({ configured: Boolean(String(env.GITHUB_OAUTH_CLIENT_ID ?? '').trim() && String(env.GITHUB_OAUTH_CLIENT_SECRET ?? '').trim()) });
    }
    if (method === 'GET' && pathname === '/api/auth/github/start') {
      const user = await requireAuth(db, request, secret);
      const ghClientId = String(env.GITHUB_OAUTH_CLIENT_ID ?? '').trim();
      const ghSecret = String(env.GITHUB_OAUTH_CLIENT_SECRET ?? '').trim();
      if (!ghClientId || !ghSecret) throw new HttpError(503, 'OAUTH_NOT_CONFIGURED', 'GitHub OAuth not configured.');
      const payload = btoa(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 600 })).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
      const state = `${payload}.${await hmacSha256Base64url(payload, secret)}`;
      const base = String(env.PUBLIC_BASE_URL ?? url.origin).trim().replace(/\/+$/, '');
      const u = new URL('https://github.com/login/oauth/authorize');
      u.searchParams.set('client_id', ghClientId);
      u.searchParams.set('redirect_uri', `${base}/api/auth/github/callback`);
      u.searchParams.set('scope', 'read:user');
      u.searchParams.set('state', state);
      return json({ authorizeUrl: u.toString(), state });
    }
    if (method === 'GET' && pathname === '/api/auth/github/callback') {
      const ghClientId = String(env.GITHUB_OAUTH_CLIENT_ID ?? '').trim();
      const ghSecret = String(env.GITHUB_OAUTH_CLIENT_SECRET ?? '').trim();
      if (!ghClientId || !ghSecret) throw new HttpError(503, 'OAUTH_NOT_CONFIGURED', 'GitHub OAuth not configured.');
      const code = url.searchParams.get('code') ?? '';
      const st = url.searchParams.get('state') ?? '';
      if (!code || !st) throw new HttpError(400, 'INVALID_OAUTH_CALLBACK', 'Missing code or state.');
      // Browser redirect completes linking automatically inside the SPA; JSON callers keep structured contract.
      if ((request.headers.get('accept') ?? '').includes('text/html')) {
        const dest = new URL('/', url.origin);
        dest.searchParams.set('gh_code', code);
        dest.searchParams.set('gh_state', st);
        return Response.redirect(dest.toString(), 302);
      }
      return json({ status: 'CODE_RECEIVED', nextStep: 'Submit code and state via authenticated POST /api/me/github-link.' });
    }

    // Public showcase feed
    if (method === 'GET' && pathname === '/api/public/showcase.json') {
      const rows = await d1All(db, `SELECT title, summary, category, repo_url, demo_url, tech_stack_json, updated_at FROM project_showcase WHERE status = 'FEATURED' ORDER BY updated_at DESC LIMIT 100`);
      return json(
        {
          organisation: 'N8N-DSC',
          initiative: 'PROJECT: UNBOUND',
          count: rows.length,
          items: rows.map((s) => ({ title: s.title, summary: s.summary, category: s.category, repoUrl: s.repo_url, demoUrl: s.demo_url, techStack: JSON.parse(s.tech_stack_json || '[]'), featuredAt: s.updated_at })),
        },
        200,
        { 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': 'https://n8n-ds-community.netlify.app' },
      );
    }

    if (method === 'GET' && pathname === '/api/showcase') {
      const user = await getBearerUser(db, request, secret);
      const isAdmin = user && (await hasRole(db, user.id, 'org', null, 'MAINTAINER'));
      const rows = isAdmin
        ? await d1All(db, 'SELECT * FROM project_showcase ORDER BY created_at DESC LIMIT 100')
        : await d1All(db, `SELECT * FROM project_showcase WHERE status = 'FEATURED' ORDER BY updated_at DESC LIMIT 100`);
      return json({ items: rows.map((r) => ({ ...r, tech_stack: JSON.parse(r.tech_stack_json || '[]') })) });
    }
    if (method === 'POST' && pathname === '/api/showcase') {
      await enforceRateLimit(db, request, 'community', 20);
      const user = await requireAuth(db, request, secret);
      const body = await readJson(request);
      const id = newId('shw');
      await d1Run(
        db,
        `INSERT INTO project_showcase (id, submitted_by, title, summary, category, repo_url, demo_url, tech_stack_json, safety_notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED')`,
        [id, user.id, requireText(body.title, 'title', 3, 140), requireText(body.summary, 'summary', 10, 1500), requireText(body.category, 'category', 2, 80), requireSafeUrl(body.repoUrl, 'repoUrl', true), requireSafeUrl(body.demoUrl, 'demoUrl', false), JSON.stringify(Array.isArray(body.techStack) ? body.techStack.slice(0, 15) : []), requireText(body.safetyNotes ?? '', 'safetyNotes', 0, 1000)],
      );
      return json({ showcase: await d1Get(db, 'SELECT * FROM project_showcase WHERE id = ?', [id]) }, 201);
    }

    if (method === 'GET' && pathname === '/api/proposals') {
      const rows = await d1All(db, 'SELECT id FROM community_proposals ORDER BY created_at DESC LIMIT 100');
      const items = await Promise.all(rows.map((r) => getProposalWithVotesD1(db, r.id)));
      return json({ governancePrinciple: 'Community votes are non-binding feedback signals.', items });
    }
    if (method === 'POST' && pathname === '/api/proposals') {
      await enforceRateLimit(db, request, 'community', 20);
      const user = await requireAuth(db, request, secret);
      const body = await readJson(request);
      if (!PROPOSAL_TYPES.includes(body.proposalType)) throw new HttpError(400, 'INVALID_TYPE', 'Invalid proposalType.');
      const isArchive = ['ARCHIVE', 'REMOVAL_REVIEW'].includes(body.proposalType);
      const id = newId('prp');
      const winEnd = isArchive ? new Date(Date.now() + 30 * 86_400_000).toISOString() : null;
      await d1Run(
        db,
        `INSERT INTO community_proposals (id, author_id, proposal_type, target_project_id, title, problem_statement, proposed_solution, technical_value_rationale, risk_notes, status, improvement_window_ends_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, user.id, body.proposalType, body.targetProjectId ?? null, requireText(body.title, 'title', 4, 180), requireText(body.problemStatement, 'problemStatement', 8, 3000), requireText(body.proposedSolution, 'proposedSolution', 8, 3000), requireText(body.technicalValueRationale, 'technicalValueRationale', 8, 2000), requireText(body.riskNotes ?? '', 'riskNotes', 0, 2000), isArchive ? 'IMPROVEMENT_WINDOW' : 'OPEN', winEnd],
      );
      return json({ proposal: await getProposalWithVotesD1(db, id) }, 201);
    }

    const voteMatch = pathname.match(/^\/api\/proposals\/([a-z0-9_]+)\/vote$/);
    if (method === 'POST' && voteMatch) {
      await enforceRateLimit(db, request, 'vote', 30);
      const user = await requireAuth(db, request, secret);
      if (user.email_verified !== 1) throw new HttpError(403, 'EMAIL_VERIFICATION_REQUIRED', 'Verify your email before voting.');
      const body = await readJson(request);
      if (!VOTE_CHOICES.includes(body.vote)) throw new HttpError(400, 'INVALID_VOTE', 'Invalid vote.');
      const now = nowIso();
      await d1Run(
        db,
        `INSERT INTO proposal_votes (id, proposal_id, user_id, vote, rationale, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(proposal_id, user_id) DO UPDATE SET vote = excluded.vote, rationale = excluded.rationale, updated_at = excluded.updated_at`,
        [newId('vot'), voteMatch[1], user.id, body.vote, requireText(body.rationale ?? '', 'rationale', 0, 1000), now, now],
      );
      return json({ proposal: await getProposalWithVotesD1(db, voteMatch[1]) });
    }

    // Contributor Portal
    if (method === 'GET' && pathname === '/api/me') {
      const user = await requireAuth(db, request, secret);
      const [profile, memberships, roles, activeClaims, collaborations, externalIdentities, contributions, notifications] = await Promise.all([
        d1Get(db, 'SELECT * FROM contributor_profiles WHERE user_id = ?', [user.id]),
        d1All(db, `SELECT m.*, p.name AS project_name, p.participation_status FROM project_memberships m JOIN projects p ON p.id = m.project_id WHERE m.user_id = ? ORDER BY m.joined_at DESC`, [user.id]),
        d1All(db, `SELECT id, scope_type, project_id, role, is_temporary, expires_at FROM project_role_grants WHERE user_id = ? AND revoked_at IS NULL`, [user.id]),
        d1All(db, `SELECT c.*, i.title, i.project_id, i.status AS issue_status FROM issue_claims c JOIN issues i ON i.id = c.issue_id WHERE c.user_id = ? AND c.state = 'ACTIVE'`, [user.id]),
        d1All(db, `SELECT col.*, i.title, i.project_id, i.status AS issue_status FROM issue_collaborators col JOIN issues i ON i.id = col.issue_id WHERE col.user_id = ?`, [user.id]),
        d1All(db, `SELECT id, provider, username, verified, created_at FROM external_identities WHERE user_id = ?`, [user.id]),
        d1All(db, 'SELECT * FROM contributions WHERE user_id = ? ORDER BY created_at DESC LIMIT 50', [user.id]),
        d1All(db, 'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50', [user.id]),
      ]);
      const contributionSummary = {};
      for (const c of contributions) contributionSummary[c.kind] = (contributionSummary[c.kind] ?? 0) + 1;
      return json({ user, profile, memberships, roles, activeClaims, collaborations, externalIdentities, contributions, contributionSummary, notifications });
    }

    const joinMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/join$/);
    if (method === 'POST' && joinMatch) {
      const user = await requireAuth(db, request, secret);
      const projectId = joinMatch[1];
      if (!(await d1Get(db, 'SELECT id FROM projects WHERE id = ?', [projectId]))) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      const now = nowIso();
      await db.batch([
        db.prepare(`INSERT INTO project_memberships (id, project_id, user_id, state, joined_at, updated_at) VALUES (?, ?, ?, 'ACTIVE', ?, ?) ON CONFLICT(project_id, user_id) DO UPDATE SET state = 'ACTIVE', updated_at = excluded.updated_at`).bind(newId('mem'), projectId, user.id, now, now),
        db.prepare(`INSERT OR IGNORE INTO project_role_grants (id, user_id, scope_type, project_id, role, granted_by, reason) VALUES (?, ?, 'project', ?, 'CONTRIBUTOR', ?, 'Open participation')`).bind(newId('rlg'), user.id, projectId, user.id),
      ]);
      await recordAuditD1(db, { actorId: user.id, action: 'PROJECT_JOINED', resourceType: 'project', resourceId: projectId });
      return json({ joined: true, projectId }, 201);
    }

    const leaveMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/leave$/);
    if (method === 'POST' && leaveMatch) {
      const user = await requireAuth(db, request, secret);
      const projectId = leaveMatch[1];
      const now = nowIso();
      await db.batch([
        db.prepare(`UPDATE project_memberships SET state = 'LEFT', updated_at = ? WHERE project_id = ? AND user_id = ?`).bind(now, projectId, user.id),
        db.prepare(`UPDATE project_role_grants SET revoked_at = ? WHERE project_id = ? AND user_id = ? AND revoked_at IS NULL`).bind(now, projectId, user.id),
      ]);
      return json({ left: true, projectId });
    }

    const claimMatch = pathname.match(/^\/api\/issues\/([a-z0-9_]+)\/claim$/);
    if (method === 'POST' && claimMatch) {
      const user = await requireAuth(db, request, secret);
      const res = await claimIssueD1(db, { issueId: claimMatch[1], userId: user.id, exclusive: true });
      if (!res.ok) throw new HttpError(res.status, res.code, res.code === 'CLAIM_CONFLICT' ? 'Issue is already claimed.' : 'Cannot claim issue.');
      return json({ claim: res.claim }, 201);
    }

    const releaseMatch = pathname.match(/^\/api\/issues\/([a-z0-9_]+)\/release$/);
    if (method === 'POST' && releaseMatch) {
      const user = await requireAuth(db, request, secret);
      const now = nowIso();
      await db.batch([
        db.prepare(`UPDATE issue_claims SET state = 'RELEASED', released_at = ? WHERE issue_id = ? AND user_id = ? AND state = 'ACTIVE'`).bind(now, releaseMatch[1], user.id),
        db.prepare(`UPDATE issues SET status = 'OPEN', updated_at = ? WHERE id = ? AND status = 'CLAIMED' AND NOT EXISTS (SELECT 1 FROM issue_claims WHERE issue_id = ? AND state = 'ACTIVE')`).bind(now, releaseMatch[1], releaseMatch[1]),
      ]);
      return json({ released: true });
    }

    const uploadMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/uploads$/);
    if (method === 'GET' && uploadMatch) {
      const user = await requireAuth(db, request, secret);
      await requireActiveMember(db, user.id, uploadMatch[1]);
      return json({ uploadsEnabled, items: [] });
    }
    if (method === 'POST' && uploadMatch) {
      const user = await requireAuth(db, request, secret);
      await requireActiveMember(db, user.id, uploadMatch[1]);
      if (!uploadsEnabled) {
        throw new HttpError(503, 'UPLOADS_DISABLED', 'Arbitrary file uploads are disabled until secure, card-free storage is approved (GAP-009).');
      }
      throw new HttpError(501, 'UPLOADS_NOT_IMPLEMENTED', 'Cloud object storage not configured.');
    }

    const prsMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/prs$/);
    if (method === 'GET' && prsMatch) {
      const rows = await d1All(db, 'SELECT * FROM pull_requests WHERE project_id = ? ORDER BY updated_at DESC LIMIT 100', [prsMatch[1]]);
      const items = await Promise.all(rows.map(async (p) => ({
        ...p,
        changed_files: JSON.parse(p.changed_files_json || '[]'),
        reviews: await d1All(db, 'SELECT id, reviewer_id, verdict, summary, commit_sha, created_at FROM pull_request_reviews WHERE pull_request_id = ? ORDER BY created_at DESC', [p.id]),
      })));
      const overlaps = [];
      for (let i = 0; i < items.length; i += 1) {
        if (['MERGED', 'CLOSED', 'SUPERSEDED'].includes(items[i].state)) continue;
        const setA = new Set(items[i].changed_files);
        for (let j = i + 1; j < items.length; j += 1) {
          if (['MERGED', 'CLOSED', 'SUPERSEDED'].includes(items[j].state)) continue;
          const shared = items[j].changed_files.filter((f) => setA.has(f));
          if (shared.length) overlaps.push({ prA: items[i].id, prB: items[j].id, sharedFiles: shared });
        }
      }
      return json({ items, overlaps });
    }

    // Signed GitHub Webhooks
    if (method === 'POST' && pathname === '/api/webhooks/github') {
      const whSecret = env.GITHUB_WEBHOOK_SECRET ?? '';
      if (!whSecret) throw new HttpError(503, 'WEBHOOK_NOT_CONFIGURED', 'Webhook secret not configured.');
      const deliveryId = request.headers.get('x-github-delivery') ?? '';
      const eventType = request.headers.get('x-github-event') ?? '';
      const sig = request.headers.get('x-hub-signature-256') ?? '';
      if (!deliveryId || !eventType || !SAFE_HEADER_RE.test(deliveryId) || !SAFE_HEADER_RE.test(eventType)) {
        throw new HttpError(400, 'INVALID_WEBHOOK', 'Invalid webhook headers.');
      }
      const rawBody = await readTextLimited(request, MAX_WEBHOOK_BYTES);
      if (!(await verifyWebhookSignature(rawBody, sig, whSecret))) {
        await recordAuditD1(db, { action: 'WEBHOOK_REJECTED', resourceType: 'webhook', resourceId: deliveryId, result: 'DENIED' });
        throw new HttpError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Webhook signature verification failed.');
      }
      let parsed;
      try { parsed = JSON.parse(rawBody); } catch { throw new HttpError(400, 'INVALID_WEBHOOK_JSON', 'Body must be JSON.'); }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new HttpError(400, 'INVALID_WEBHOOK_JSON', 'Body must be JSON object.');
      const payloadHash = await sha256Hex(rawBody);
      try {
        await db.batch([
          db.prepare(`INSERT INTO webhook_deliveries (id, provider, delivery_id, event_type, signature_valid, payload_hash, status) VALUES (?, 'github', ?, ?, 1, ?, 'RECEIVED')`).bind(newId('whd'), deliveryId, eventType, payloadHash),
          db.prepare(`INSERT INTO inbox_events (id, event_id, source, event_type, payload_hash) VALUES (?, ?, 'github', ?, ?)`).bind(newId('inb'), `github:${deliveryId}`, eventType, payloadHash),
          db.prepare(`INSERT INTO automation_jobs (id, command, idempotency_key, payload_json, state) VALUES (?, ?, ?, ?, 'PENDING')`).bind(newId('job'), `SyncGithub:${eventType}`, `github-wh:${deliveryId}`, JSON.stringify({ deliveryId, eventType, action: parsed.action ?? null })),
        ]);
        return json({ accepted: true, duplicate: false, deliveryId, status: 'RECEIVED' }, 202);
      } catch (err) {
        if (String(err?.message ?? '').includes('UNIQUE constraint')) {
          return json({ accepted: true, duplicate: true, deliveryId, status: 'DUPLICATE' }, 202);
        }
        throw err;
      }
    }

    const ntfReadMatch = pathname.match(/^\/api\/notifications\/([a-z0-9_]+)\/read$/);
    if (method === 'POST' && ntfReadMatch) {
      const user = await requireAuth(db, request, secret);
      const res = await d1Run(db, 'UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL', [nowIso(), ntfReadMatch[1], user.id]);
      if (res.changes === 0 && !(await d1Get(db, 'SELECT id FROM notifications WHERE id = ? AND user_id = ?', [ntfReadMatch[1], user.id]))) {
        throw new HttpError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
      }
      return json({ notification: await d1Get(db, 'SELECT * FROM notifications WHERE id = ? AND user_id = ?', [ntfReadMatch[1], user.id]) });
    }

    if (method === 'POST' && pathname === '/api/ai/advise') {
      await enforceRateLimit(db, request, 'ai', 10);
      await requireAuth(db, request, secret);
      const q = await consumeQuotaD1(db, { service: 'ai', metric: 'calls', limit: 100, nonEssential: true });
      if (!q.allowed) throw new HttpError(503, q.code, 'AI quota paused until 00:00 UTC.', { retryAfterSeconds: q.retryAfterSeconds });
      return json({ mode: 'deterministic_fallback', provider: 'none', advisoryOnly: true, canApproveOrMerge: false, fallbackReason: 'AI_DISABLED', summary: 'AI disabled on Workers Free. Core workflow continues deterministically.' });
    }

    if (method === 'GET' && pathname === '/api/admin/monitoring') {
      const user = await requireAuth(db, request, secret);
      await requireRole(db, user.id, 'org', null, 'ORG_ADMIN');
      const day = new Date().toISOString().slice(0, 10);
      const usage = await d1All(db, 'SELECT service, metric, SUM(amount) AS used FROM usage_records WHERE period = ? GROUP BY service, metric', [day]);
      return json({
        status: 'healthy',
        runtime: 'cloudflare-workers-d1',
        nodeEnv: String(env.NODE_ENV ?? 'production'),
        uploadsEnabled,
        db: { integrity: 'managed-d1', migrationsCount: Number((await d1Get(db, 'SELECT COUNT(*) AS c FROM schema_migrations'))?.c ?? 0) },
        integrations: {
          emailProvider: String(env.EMAIL_PROVIDER ?? 'none'),
          emailConfigured: Boolean(env.BREVO_API_KEY && env.EMAIL_FROM),
          githubOAuthConfigured: Boolean(env.GITHUB_OAUTH_CLIENT_ID && env.GITHUB_OAUTH_CLIENT_SECRET),
        },
        usage,
      });
    }

    if (method === 'GET' && pathname === '/api/admin/overview') {
      const user = await requireAuth(db, request, secret);
      await requireRole(db, user.id, 'org', null, 'ORG_ADMIN');
      const [projects, openIncidents, openDisputes, deadLetterJobs] = await Promise.all([
        d1All(db, 'SELECT id, name, governance_status, development_status, release_status, deployment_status, maintenance_status, risk_class FROM projects ORDER BY project_number'),
        d1All(db, `SELECT * FROM incidents WHERE state NOT IN ('RESOLVED','FALSE_POSITIVE') ORDER BY created_at DESC`),
        d1All(db, `SELECT * FROM contribution_disputes WHERE status IN ('OPEN','UNDER_REVIEW') ORDER BY created_at DESC`),
        d1All(db, `SELECT * FROM automation_jobs WHERE state IN ('DEAD_LETTER','NEEDS_APPROVAL') ORDER BY updated_at DESC`),
      ]);
      return json({ projects, openIncidents, openDisputes, deadLetterJobs, pendingJobs: 0, unpublishedOutbox: 0 });
    }

    if (method === 'POST' && pathname === '/api/admin/maintenance/run') {
      const user = await requireAuth(db, request, secret);
      await requireRole(db, user.id, 'org', null, 'ORG_ADMIN');
      return json(await runMaintenanceCron(env));
    }

    const parityRes = await handleParityRoutes({
      request, env, url, pathname, method, db, secret, registryData,
      HttpError, json, readJson, requireText, requireEmail, requireSafeUrl,
      enforceRateLimit, requireAuth, hasRole, requireRole, requireActiveMember,
      getProposalWithVotesD1, sendBrevoEmail, runMaintenanceCron,
      randomToken, sha256Hex, signSessionToken,
    });
    if (parityRes) return parityRes;

    return json({ error: 'NOT_FOUND', message: `Route ${method} ${pathname} not found.` }, 404);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.code, message: err.message, details: err.details }, err.status);
    return json({ error: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' }, 500);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.toLowerCase().startsWith('/api/')) {
      return handleApi(request, env);
    }
    if (url.pathname === '/verify-email' || url.pathname === '/reset-password' || url.pathname === '/magic-link') {
      const idx = await env.ASSETS.fetch(new Request(new URL('/', request.url), request));
      const headers = new Headers(idx.headers);
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
      return new Response(idx.body, { status: 200, headers });
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runMaintenanceCron(env));
  },
};

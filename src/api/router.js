import fs from 'node:fs';
import path from 'node:path';
import { AppError } from '../core/errors.js';
import { verifySessionToken, hasRole, requireRole, getAuthUser } from '../core/auth.js';
import { listAuditEvents } from '../core/audit.js';
import { parsePagination, requireSafeHttpUrl, requireStringArray } from '../core/validation.js';
import { detectSpecDrift, resolveSafeSpecPath } from '../core/registry.js';
import {
  registerContributorAsync,
  loginContributorAsync,
  logoutContributor,
  joinProject,
  leaveProject,
  updateContributorProfile,
  getContributorSummary,
} from '../modules/participation.js';
import {
  createIssue,
  claimIssue,
  addCollaborator,
  releaseIssueClaim,
  findOverlappingIssues,
  createAdr,
  approveAdr,
  addIssueDependency,
  listIssueDependencies,
  linkPrToIssue,
  sweepStaleClaims,
  getProjectMaintainerReport,
} from '../modules/collaboration.js';
import { ingestGithubWebhook, detectPrFileOverlaps, listProjectPullRequests, recordPullRequestReview } from '../modules/github.js';
import { drainOutbox, runJobBatch, createDefaultJobHandlers } from '../modules/orchestration.js';
import {
  recordContribution,
  recordContributionOutcome,
  getContributionBreakdown,
  expireStaleRoleGrants,
  openDispute,
  resolveDispute,
  createIncident,
  transitionIncident,
} from '../modules/governance.js';
import {
  sendEmailVerification,
  verifyEmailWithToken,
  sendPasswordReset,
  resetPasswordWithToken,
  runAllScheduledMaintenance,
  retryNotificationDeliveries,
  buildGithubOAuthStart,
  linkGithubIdentityViaOAuth,
} from '../modules/phase9-ops.js';
import { createEmailAdapter, createNotificationDeliveryFn } from '../modules/email.js';
import {
  submitShowcaseProject,
  listShowcaseProjects,
  reviewShowcaseProject,
  createProposal,
  listProposals,
  castProposalVote,
  decideProposal,
} from '../modules/community.js';
import { buildContextExport } from '../modules/context-export.js';
import { runAdvisoryAi, createAiProviderFn } from '../modules/ai.js';
import { listNotifications, notifyUser, markNotificationRead } from '../modules/notifications.js';
import { storeValidatedUpload, listProjectUploads, readValidatedUploadFile } from '../modules/uploads.js';
import { consumeQuota, getDailyQuotaSnapshot, DEFAULT_DAILY_QUOTAS } from '../modules/quota.js';

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self';",
};

const MAX_JSON_BYTES = 256_000;
const MAX_WEBHOOK_BYTES = 2 * 1024 * 1024;
const MAX_UPLOAD_BODY_BYTES = 14 * 1024 * 1024; // base64 overhead over 10 MB file cap

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

async function readTextLimited(request, maxBytes) {
  const cl = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(cl) && cl > maxBytes) {
    throw new AppError(413, 'PAYLOAD_TOO_LARGE', `Request payload exceeds ${maxBytes} bytes.`);
  }
  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    throw new AppError(413, 'PAYLOAD_TOO_LARGE', `Request payload exceeds ${maxBytes} bytes.`);
  }
  return raw;
}

async function readJson(request, maxBytes = MAX_JSON_BYTES) {
  const raw = await readTextLimited(request, maxBytes);
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new AppError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }
}

/**
 * PH-03: Shared, atomic SQLite-backed rate limiter (cross-process & restart persistent).
 * Opportunistically purges expired buckets to bound table size.
 */
export function checkSqlRateLimit(db, { key, windowMs = 60_000, max = 60 }) {
  const now = Date.now();
  return db.transaction(() => {
    db.run('DELETE FROM rate_limit_buckets WHERE reset_at_ms <= ?', [now]);
    const existing = db.get('SELECT count, reset_at_ms FROM rate_limit_buckets WHERE bucket_key = ?', [key]);
    if (!existing) {
      db.run('INSERT INTO rate_limit_buckets (bucket_key, count, reset_at_ms) VALUES (?, 1, ?)', [key, now + windowMs]);
      return { allowed: true, count: 1, limit: max };
    }
    const nextCount = existing.count + 1;
    db.run('UPDATE rate_limit_buckets SET count = ? WHERE bucket_key = ?', [nextCount, key]);
    if (nextCount > max) {
      throw new AppError(429, 'RATE_LIMITED', 'Too many requests. Please slow down and retry.');
    }
    return { allowed: true, count: nextCount, limit: max };
  });
}

function clientKey(request, scope, meta, config) {
  const trustProxy = String(config.TRUST_PROXY ?? 'false') === 'true';
  const ip = (trustProxy ? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() : null)
    || meta?.socketIp
    || 'local';
  return `${scope}:${ip}`;
}

function getBearerUser(db, request, secret) {
  const header = request.headers.get('authorization') ?? '';
  if (!header.startsWith('Bearer ')) return null;
  const payload = verifySessionToken(header.slice(7).trim(), secret);
  if (!payload) return null;
  return getAuthUser(db, payload.sub, payload.tv ?? null);
}

function requireAuth(db, request, secret) {
  const user = getBearerUser(db, request, secret);
  if (!user) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
  return user;
}

function requireActiveProjectMember(db, userId, projectId) {
  const member = db.get(
    'SELECT state FROM project_memberships WHERE project_id = ? AND user_id = ?',
    [projectId, userId],
  );
  if (!member || member.state !== 'ACTIVE') {
    throw new AppError(403, 'NOT_PROJECT_MEMBER', 'Active membership in this project is required.');
  }
}

export function createApiHandler({ db, rootDir, config = {}, emailFetchFn = globalThis.fetch, aiFetchFn = globalThis.fetch }) {
  const sessionSecret = config.SESSION_SECRET ?? '';
  const uploadsDir = path.resolve(rootDir, config.UPLOADS_DIR ?? 'uploads');
  const maxUploadBytes = Number(config.MAX_UPLOAD_BYTES ?? 10 * 1024 * 1024);
  const authMax = Number(config.AUTH_RATE_LIMIT ?? 30);
  const exportMax = Number(config.EXPORT_RATE_LIMIT ?? 30);
  const webhookMax = Number(config.WEBHOOK_RATE_LIMIT ?? 120);
  const jobHandlers = createDefaultJobHandlers(db);
  const emailAdapter = createEmailAdapter(config, { fetchFn: emailFetchFn });
  const emailDeliveryFn = createNotificationDeliveryFn(db, emailAdapter);
  const aiProviderFn = createAiProviderFn(config, { fetchFn: aiFetchFn });

  return async function handleApiRequest(request, meta = {}) {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();

    try {
      // Health & meta
      if (method === 'GET' && pathname === '/api/health') {
        const projects = db.get('SELECT COUNT(*) AS count FROM projects').count;
        const users = db.get('SELECT COUNT(*) AS count FROM users').count;
        const dlq = db.get(`SELECT COUNT(*) AS count FROM automation_jobs WHERE state = 'DEAD_LETTER'`).count;
        const pendingJobs = db.get(`SELECT COUNT(*) AS count FROM automation_jobs WHERE state IN ('PENDING','QUEUED','RETRY_WAIT')`).count;
        const unpublishedOutbox = db.get(`SELECT COUNT(*) AS count FROM outbox_events WHERE published = 0`).count;
        return json({
          status: 'ok',
          runtime: 'node-sqlite',
          organisation: 'N8N-DSC',
          initiative: 'PROJECT: UNBOUND',
          aiEnabled: String(config.AI_ENABLED ?? 'false') === 'true',
          aiProvider: config.AI_PROVIDER ?? 'none',
          counts: { projects, contributors: users, deadLetterJobs: dlq, pendingJobs, unpublishedOutbox },
          timestamp: new Date().toISOString(),
        });
      }

      // Public open opportunities feed (no registration required)
      if (method === 'GET' && pathname === '/api/opportunities') {
        const { limit, offset } = parsePagination(url.searchParams, { defaultLimit: 50, maxLimit: 100 });
        const rows = db.all(
          `SELECT i.id, i.project_id, p.name AS project_name, i.title, i.module_slug, i.priority, i.status, i.exclusive_claim, i.created_at
           FROM issues i JOIN projects p ON p.id = i.project_id
           WHERE i.status = 'OPEN' AND p.participation_status != 'PAUSED'
           ORDER BY i.created_at DESC LIMIT ? OFFSET ?`,
          [limit, offset],
        );
        return json({ items: rows });
      }

      // Public project catalogue (sourced from synced canonical registry)
      if (method === 'GET' && pathname === '/api/projects') {
        const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
        const category = (url.searchParams.get('category') ?? '').trim();
        const status = (url.searchParams.get('status') ?? '').trim();
        const risk = (url.searchParams.get('risk') ?? '').trim();
        const { limit, offset } = parsePagination(url.searchParams, { defaultLimit: 50, maxLimit: 100 });

        const rows = db.all('SELECT * FROM projects ORDER BY project_number ASC');
        const allCategories = [...new Set(rows.map((p) => p.category))].sort();
        const filtered = rows.filter((p) => {
          if (category && p.category !== category) return false;
          if (status && p.participation_status !== status && p.governance_status !== status) return false;
          if (risk && p.risk_class !== risk) return false;
          if (q && !`${p.name} ${p.description} ${p.problem} ${p.category} ${p.id}`.toLowerCase().includes(q)) return false;
          return true;
        });
        const enriched = filtered.slice(offset, offset + limit).map((p) => {
          const modules = db.all('SELECT slug FROM project_modules WHERE project_id = ? ORDER BY slug', [p.id]).map((m) => m.slug);
          const openIssues = db.get(`SELECT COUNT(*) AS c FROM issues WHERE project_id = ? AND status = 'OPEN'`, [p.id]).c;
          const claimedIssues = db.get(`SELECT COUNT(*) AS c FROM issues WHERE project_id = ? AND status = 'CLAIMED'`, [p.id]).c;
          const members = db.get(`SELECT COUNT(*) AS c FROM project_memberships WHERE project_id = ? AND state = 'ACTIVE'`, [p.id]).c;
          return { ...p, modules, contributor_count: members, issue_counts: { open: openIssues, claimed: claimedIssues } };
        });
        return json({ total: filtered.length, categories: allCategories, items: enriched });
      }

      const projectDetailMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)$/);
      if (method === 'GET' && projectDetailMatch) {
        const id = projectDetailMatch[1];
        const project = db.get('SELECT * FROM projects WHERE id = ?', [id]);
        if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', `Project ${id} not found.`);
        const user = getBearerUser(db, request, sessionSecret);
        const modules = db.all('SELECT * FROM project_modules WHERE project_id = ? ORDER BY slug', [id]);
        const issues = db.all(
          `SELECT i.*, (SELECT COUNT(*) FROM issue_claims c WHERE c.issue_id = i.id AND c.state = 'ACTIVE') AS active_claim_count
           FROM issues i WHERE i.project_id = ? ORDER BY i.created_at DESC LIMIT 100`,
          [id],
        );
        // Match export privacy policy: anonymous callers see APPROVED ADRs only.
        const adrs = user
          ? db.all('SELECT * FROM architecture_decisions WHERE project_id = ? ORDER BY created_at DESC', [id])
          : db.all(`SELECT * FROM architecture_decisions WHERE project_id = ? AND status = 'APPROVED' ORDER BY created_at DESC`, [id]);
        const contributions = db.all('SELECT id, user_id, kind, summary, created_at FROM contributions WHERE project_id = ? ORDER BY created_at DESC LIMIT 50', [id]);
        const members = db.get(`SELECT COUNT(*) AS c FROM project_memberships WHERE project_id = ? AND state = 'ACTIVE'`, [id]).c;
        const drift = detectSpecDrift(db, id, rootDir);
        const prOverlaps = detectPrFileOverlaps(db, id);
        return json({ project: { ...project, contributor_count: members }, modules, issues, adrs, contributions, specDrift: drift, prOverlaps });
      }

      // Project specification content (realpath-contained, read-only)
      const specMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/spec$/);
      if (method === 'GET' && specMatch) {
        const project = db.get('SELECT id, name, spec_path, spec_version FROM projects WHERE id = ?', [specMatch[1]]);
        if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
        const safeSpec = resolveSafeSpecPath(rootDir, project.spec_path);
        if (!fs.existsSync(safeSpec)) {
          throw new AppError(404, 'SPEC_NOT_FOUND', 'Project specification file not found.');
        }
        return json({
          projectId: project.id,
          specVersion: project.spec_version,
          specPath: project.spec_path,
          content: fs.readFileSync(safeSpec, 'utf8'),
        });
      }

      // Context export (allowlisted, full-payload secret scan; DB row only persisted for authed requests)
      const exportMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/export$/);
      if (method === 'GET' && exportMatch) {
        checkSqlRateLimit(db, { key: clientKey(request, 'export', meta, config), max: exportMax });
        consumeQuota(db, { ...DEFAULT_DAILY_QUOTAS.exports_count, nonEssential: true });
        const projectId = exportMatch[1];
        const format = (url.searchParams.get('format') ?? 'MARKDOWN').toUpperCase();
        if (!['MARKDOWN', 'JSON', 'STARTER_PROMPT'].includes(format)) {
          throw new AppError(400, 'INVALID_FORMAT', 'format must be MARKDOWN, JSON, or STARTER_PROMPT.');
        }
        const user = getBearerUser(db, request, sessionSecret);
        const exp = buildContextExport(db, {
          projectId,
          rootDir,
          format,
          actorId: user?.id ?? null,
          persistRecord: Boolean(user),
        });
        return json(exp);
      }

      // Open registration, login, logout
      if (method === 'POST' && pathname === '/api/auth/register') {
        checkSqlRateLimit(db, { key: clientKey(request, 'auth', meta, config), max: authMax });
        const body = await readJson(request);
        const user = await registerContributorAsync(db, {
          email: body.email,
          password: body.password,
          displayName: body.displayName,
          interests: body.interests,
          skills: body.skills,
        });
        return json({ user }, 201);
      }

      if (method === 'POST' && pathname === '/api/auth/login') {
        checkSqlRateLimit(db, { key: clientKey(request, 'auth', meta, config), max: authMax });
        const body = await readJson(request);
        const session = await loginContributorAsync(db, { email: body.email, password: body.password }, sessionSecret);
        return json(session);
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const user = requireAuth(db, request, sessionSecret);
        return json(logoutContributor(db, user.id));
      }

      // Phase 9: Automated email verification & password recovery (SHA-256 hashed one-time tokens)
      // Security: NEVER expose devToken when NODE_ENV === 'production'.
      const allowDevToken = String(config.NODE_ENV ?? process.env.NODE_ENV ?? 'development') !== 'production';
      if (method === 'POST' && pathname === '/api/auth/request-verification') {
        checkSqlRateLimit(db, { key: clientKey(request, 'auth', meta, config), max: authMax });
        const user = requireAuth(db, request, sessionSecret);
        return json(await sendEmailVerification(db, {
          userId: user.id,
          emailAdapter,
          publicBaseUrl: config.PUBLIC_BASE_URL ?? '',
          allowDevToken,
        }));
      }
      if (method === 'POST' && pathname === '/api/auth/verify-email') {
        checkSqlRateLimit(db, { key: clientKey(request, 'auth', meta, config), max: authMax });
        const body = await readJson(request);
        return json(verifyEmailWithToken(db, { rawToken: body.token }));
      }
      if (method === 'POST' && pathname === '/api/auth/request-password-reset') {
        checkSqlRateLimit(db, { key: clientKey(request, 'auth', meta, config), max: authMax });
        const body = await readJson(request);
        return json(await sendPasswordReset(db, {
          email: body.email,
          emailAdapter,
          publicBaseUrl: config.PUBLIC_BASE_URL ?? '',
          allowDevToken,
        }));
      }
      if (method === 'POST' && pathname === '/api/auth/reset-password') {
        checkSqlRateLimit(db, { key: clientKey(request, 'auth', meta, config), max: authMax });
        const body = await readJson(request);
        return json(await resetPasswordWithToken(db, { rawToken: body.token, newPassword: body.newPassword }));
      }

      // Phase 9/10: GitHub OAuth status, CSRF-protected start URL & identity linking
      if (method === 'GET' && pathname === '/api/auth/github/status') {
        return json({ configured: Boolean(config.GITHUB_OAUTH_CLIENT_ID && config.GITHUB_OAUTH_CLIENT_SECRET) });
      }
      if (method === 'GET' && pathname === '/api/auth/github/start') {
        const user = requireAuth(db, request, sessionSecret);
        return json(buildGithubOAuthStart({ userId: user.id, config, sessionSecret }));
      }
      if (method === 'GET' && pathname === '/api/auth/github/callback') {
        if (!config.GITHUB_OAUTH_CLIENT_ID || !config.GITHUB_OAUTH_CLIENT_SECRET) {
          throw new AppError(503, 'OAUTH_NOT_CONFIGURED', 'GitHub OAuth credentials are not configured yet.');
        }
        const code = url.searchParams.get('code') ?? '';
        const state = url.searchParams.get('state') ?? '';
        if (!code || !state) {
          throw new AppError(400, 'INVALID_OAUTH_CALLBACK', 'Missing code or state parameter.');
        }
        // Returns JSON handoff only (never executes scripts or exposes credentials/tokens).
        return json({
          status: 'CODE_RECEIVED',
          nextStep: 'Submit code and state via authenticated POST /api/me/github-link to verify CSRF state and link your GitHub identity.',
          codePresent: true,
          statePresent: true,
        });
      }
      if (method === 'POST' && pathname === '/api/me/github-link') {
        const user = requireAuth(db, request, sessionSecret);
        const body = await readJson(request);
        return json(await linkGithubIdentityViaOAuth(db, { userId: user.id, code: body.code, state: body.state ?? '', sessionSecret, config }));
      }

      // Phase 10: Public read-only showcase feed for official N8N-DSC website (no internal IDs, FEATURED only)
      if (method === 'GET' && pathname === '/api/public/showcase.json') {
        const items = listShowcaseProjects(db, { includeUnfeatured: false }).map((s) => ({
          title: s.title,
          summary: s.summary,
          category: s.category,
          repoUrl: s.repo_url,
          demoUrl: s.demo_url,
          techStack: s.tech_stack,
          featuredAt: s.updated_at,
        }));
        return json(
          { organisation: 'N8N-DSC', initiative: 'PROJECT: UNBOUND', count: items.length, items },
          200,
          { 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': 'https://n8n-dsc-netlify.app' },
        );
      }

      // Phase 9: Community Project Showcase (separate from canonical 17 projects)
      if (method === 'GET' && pathname === '/api/showcase') {
        const user = getBearerUser(db, request, sessionSecret);
        const isAdmin = user && hasRole(db, { userId: user.id, scopeType: 'org', minRole: 'MAINTAINER' });
        return json({ items: listShowcaseProjects(db, { includeUnfeatured: Boolean(isAdmin) }) });
      }
      if (method === 'POST' && pathname === '/api/showcase') {
        checkSqlRateLimit(db, { key: clientKey(request, 'community', meta, config), max: 20 });
        const user = requireAuth(db, request, sessionSecret);
        const body = await readJson(request);
        return json({
          showcase: submitShowcaseProject(db, {
            userId: user.id,
            title: body.title,
            summary: body.summary,
            category: body.category,
            repoUrl: body.repoUrl,
            demoUrl: body.demoUrl ?? null,
            techStack: body.techStack ?? [],
            safetyNotes: body.safetyNotes ?? '',
          }),
        }, 201);
      }
      const showcaseReviewMatch = pathname.match(/^\/api\/showcase\/([a-z0-9_]+)\/review$/);
      if (method === 'POST' && showcaseReviewMatch) {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'org', minRole: 'MAINTAINER' });
        const body = await readJson(request);
        return json({
          showcase: reviewShowcaseProject(db, {
            showcaseId: showcaseReviewMatch[1],
            reviewerId: user.id,
            status: body.status,
            reviewNote: body.reviewNote ?? '',
          }),
        });
      }

      // Phase 9: Idea Pitching, Roadmap Proposals & Evidence-Based Voting
      if (method === 'GET' && pathname === '/api/proposals') {
        return json(listProposals(db, {
          status: url.searchParams.get('status') || null,
          targetProjectId: url.searchParams.get('projectId') || null,
        }));
      }
      if (method === 'POST' && pathname === '/api/proposals') {
        checkSqlRateLimit(db, { key: clientKey(request, 'community', meta, config), max: 20 });
        const user = requireAuth(db, request, sessionSecret);
        const body = await readJson(request);
        return json({
          proposal: createProposal(db, {
            authorId: user.id,
            proposalType: body.proposalType,
            targetProjectId: body.targetProjectId ?? null,
            title: body.title,
            problemStatement: body.problemStatement,
            proposedSolution: body.proposedSolution,
            technicalValueRationale: body.technicalValueRationale,
            riskNotes: body.riskNotes ?? '',
          }),
        }, 201);
      }
      const propVoteMatch = pathname.match(/^\/api\/proposals\/([a-z0-9_]+)\/vote$/);
      if (method === 'POST' && propVoteMatch) {
        checkSqlRateLimit(db, { key: clientKey(request, 'vote', meta, config), max: 30 });
        const user = requireAuth(db, request, sessionSecret);
        const body = await readJson(request);
        return json({
          proposal: castProposalVote(db, {
            proposalId: propVoteMatch[1],
            userId: user.id,
            vote: body.vote,
            rationale: body.rationale ?? '',
          }),
        });
      }
      const propDecideMatch = pathname.match(/^\/api\/proposals\/([a-z0-9_]+)\/decide$/);
      if (method === 'POST' && propDecideMatch) {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'org', minRole: 'ORG_ADMIN' });
        const body = await readJson(request);
        return json({
          proposal: decideProposal(db, {
            proposalId: propDecideMatch[1],
            deciderId: user.id,
            status: body.status,
            decisionNote: body.decisionNote,
            emergencySecurityReason: body.emergencySecurityReason ?? null,
          }),
        });
      }

      // Contributor portal & self-service profile edit
      if (method === 'GET' && pathname === '/api/me') {
        const user = requireAuth(db, request, sessionSecret);
        return json({
          ...getContributorSummary(db, user.id),
          notifications: listNotifications(db, user.id),
        });
      }
      if (method === 'PUT' && pathname === '/api/me/profile') {
        const user = requireAuth(db, request, sessionSecret);
        const body = await readJson(request);
        return json({
          profile: updateContributorProfile(db, {
            userId: user.id,
            displayName: body.displayName,
            bio: body.bio,
            interests: body.interests,
            skills: body.skills,
            timezone: body.timezone,
            publicProfile: body.publicProfile,
          }),
        });
      }

      // Join & self-service leave project (open participation)
      const leaveMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/leave$/);
      if (method === 'POST' && leaveMatch) {
        const user = requireAuth(db, request, sessionSecret);
        const body = await readJson(request);
        return json({ membership: leaveProject(db, { userId: user.id, projectId: leaveMatch[1], reason: body.reason ?? 'Voluntary departure' }) });
      }
      const joinMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/join$/);
      if (method === 'POST' && joinMatch) {
        const user = requireAuth(db, request, sessionSecret);
        const body = await readJson(request);
        const membership = joinProject(db, {
          userId: user.id,
          projectId: joinMatch[1],
          interests: Array.isArray(body.interests) ? body.interests : [],
        });
        notifyUser(db, {
          userId: user.id,
          eventId: `join:${joinMatch[1]}:${user.id}`,
          title: `Joined ${joinMatch[1]}`,
          body: 'Welcome! Review the project specification and open issues to start contributing.',
        });
        return json({ membership }, 201);
      }

      // Overlap check (advisory only)
      const overlapMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/issues\/overlaps$/);
      if (method === 'POST' && overlapMatch) {
        requireAuth(db, request, sessionSecret);
        const body = await readJson(request);
        const overlaps = findOverlappingIssues(db, {
          projectId: overlapMatch[1],
          title: body.title ?? '',
          problemStatement: body.problemStatement ?? '',
        });
        return json({ overlaps, advisoryOnly: true });
      }

      // Create issue (explicit field allowlist)
      const issuesMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/issues$/);
      if (method === 'POST' && issuesMatch) {
        const user = requireAuth(db, request, sessionSecret);
        const projectId = issuesMatch[1];
        requireRole(db, { userId: user.id, scopeType: 'project', projectId, minRole: 'CONTRIBUTOR' });
        const body = await readJson(request);
        const result = createIssue(db, {
          projectId,
          title: body.title,
          problemStatement: body.problemStatement,
          outcome: body.outcome ?? '',
          acceptanceCriteria: body.acceptanceCriteria ?? '',
          moduleSlug: body.moduleSlug ?? null,
          priority: body.priority ?? 'MEDIUM',
          exclusiveClaim: body.exclusiveClaim !== false,
          relatedAdrId: body.relatedAdrId ?? null,
          testingRequirements: body.testingRequirements ?? '',
          createdBy: user.id,
        });
        return json(result, 201);
      }

      // Atomic claim
      const claimMatch = pathname.match(/^\/api\/issues\/([a-z0-9_]+)\/claim$/);
      if (method === 'POST' && claimMatch) {
        const user = requireAuth(db, request, sessionSecret);
        const body = await readJson(request);
        return json(claimIssue(db, { issueId: claimMatch[1], userId: user.id, reason: body.reason ?? '' }));
      }

      // Release claim (uses hasRole so expired temp grants are strictly rejected)
      const releaseMatch = pathname.match(/^\/api\/issues\/([a-z0-9_]+)\/release$/);
      if (method === 'POST' && releaseMatch) {
        const user = requireAuth(db, request, sessionSecret);
        const body = await readJson(request);
        const issue = db.get('SELECT project_id FROM issues WHERE id = ?', [releaseMatch[1]]);
        if (!issue) throw new AppError(404, 'ISSUE_NOT_FOUND', 'Issue not found.');
        const isCoord = hasRole(db, {
          userId: user.id,
          scopeType: 'project',
          projectId: issue.project_id,
          minRole: 'MODULE_COORDINATOR',
        });
        return json(releaseIssueClaim(db, {
          issueId: releaseMatch[1],
          actorId: user.id,
          targetUserId: body.targetUserId ?? null,
          reason: body.reason ?? 'Voluntary release',
          force: isCoord,
        }));
      }

      // Join collaboration group on issue (active members only)
      const collabMatch = pathname.match(/^\/api\/issues\/([a-z0-9_]+)\/collaborators$/);
      if (method === 'POST' && collabMatch) {
        const user = requireAuth(db, request, sessionSecret);
        return json({ collaborators: addCollaborator(db, { issueId: collabMatch[1], userId: user.id, actorId: user.id }) });
      }

      // Issue dependencies (same-project validated)
      const depsMatch = pathname.match(/^\/api\/issues\/([a-z0-9_]+)\/dependencies$/);
      if (method === 'GET' && depsMatch) {
        return json({ items: listIssueDependencies(db, depsMatch[1]) });
      }
      if (method === 'POST' && depsMatch) {
        const user = requireAuth(db, request, sessionSecret);
        const issue = db.get('SELECT project_id FROM issues WHERE id = ?', [depsMatch[1]]);
        if (!issue) throw new AppError(404, 'ISSUE_NOT_FOUND', 'Issue not found.');
        requireRole(db, { userId: user.id, scopeType: 'project', projectId: issue.project_id, minRole: 'CONTRIBUTOR' });
        const body = await readJson(request);
        return json({
          dependencies: addIssueDependency(db, {
            issueId: depsMatch[1],
            dependsOnIssueId: body.dependsOnIssueId,
            relation: body.relation ?? 'BLOCKS',
            actorId: user.id,
          }),
        }, 201);
      }

      // Mark own notification read
      const notifReadMatch = pathname.match(/^\/api\/notifications\/([a-z0-9_]+)\/read$/);
      if (method === 'POST' && notifReadMatch) {
        const user = requireAuth(db, request, sessionSecret);
        return json({ notification: markNotificationRead(db, { notificationId: notifReadMatch[1], userId: user.id }) });
      }

      // PR list, review recording, and PR-to-issue linking
      const prListMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/prs$/);
      if (method === 'GET' && prListMatch) {
        const project = db.get('SELECT id FROM projects WHERE id = ?', [prListMatch[1]]);
        if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
        return json({
          items: listProjectPullRequests(db, prListMatch[1]),
          overlaps: detectPrFileOverlaps(db, prListMatch[1]),
        });
      }
      const prReviewMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/prs\/([a-z0-9_]+)\/reviews$/);
      if (method === 'POST' && prReviewMatch) {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'project', projectId: prReviewMatch[1], minRole: 'REVIEWER', allowOrgAdmin: true });
        const body = await readJson(request);
        return json({
          review: recordPullRequestReview(db, {
            projectId: prReviewMatch[1],
            prId: prReviewMatch[2],
            reviewerId: user.id,
            verdict: body.verdict,
            summary: body.summary ?? '',
            commitSha: body.commitSha ?? null,
          }),
        }, 201);
      }

      // PR-to-issue linking
      const prLinkMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/prs\/([a-z0-9_]+)\/link$/);
      if (method === 'POST' && prLinkMatch) {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'project', projectId: prLinkMatch[1], minRole: 'CONTRIBUTOR' });
        const body = await readJson(request);
        return json({ pullRequest: linkPrToIssue(db, { projectId: prLinkMatch[1], prId: prLinkMatch[2], issueId: body.issueId, actorId: user.id }) });
      }

      // Project maintainer report (scoped to PROJECT_LEAD/MAINTAINER or ORG_ADMIN)
      const maintMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/maintainer$/);
      if (method === 'GET' && maintMatch) {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'project', projectId: maintMatch[1], minRole: 'PROJECT_LEAD', allowOrgAdmin: true });
        return json({
          ...getProjectMaintainerReport(db, maintMatch[1]),
          prOverlaps: detectPrFileOverlaps(db, maintMatch[1]),
        });
      }

      // Contribution outcomes (reviewers/maintainers record MERGED/SUPERSEDED/DEFERRED/etc.)
      const outcomeMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/outcomes$/);
      if (method === 'POST' && outcomeMatch) {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'project', projectId: outcomeMatch[1], minRole: 'REVIEWER', allowOrgAdmin: true });
        const body = await readJson(request);
        return json({
          outcome: recordContributionOutcome(db, {
            projectId: outcomeMatch[1],
            referenceType: body.referenceType ?? 'pull_request',
            referenceId: body.referenceId,
            outcome: body.outcome,
            reason: body.reason ?? '',
            recordedBy: user.id,
          }),
        }, 201);
      }

      // ADRs (explicit allowlist + scoped approval)
      const adrMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/adrs$/);
      if (method === 'POST' && adrMatch) {
        const user = requireAuth(db, request, sessionSecret);
        const projectId = adrMatch[1];
        requireRole(db, { userId: user.id, scopeType: 'project', projectId, minRole: 'CONTRIBUTOR' });
        const body = await readJson(request);
        return json({
          adr: createAdr(db, {
            projectId,
            adrCode: body.adrCode,
            title: body.title,
            context: body.context,
            problem: body.problem,
            alternatives: body.alternatives ?? '',
            tradeoffs: body.tradeoffs ?? '',
            decision: body.decision,
            rationale: body.rationale ?? '',
            consequences: body.consequences ?? '',
            authorId: user.id,
          }),
        }, 201);
      }
      const adrApproveMatch = pathname.match(/^\/api\/adrs\/([a-z0-9_]+)\/approve$/);
      if (method === 'POST' && adrApproveMatch) {
        const user = requireAuth(db, request, sessionSecret);
        const adr = db.get('SELECT project_id FROM architecture_decisions WHERE id = ?', [adrApproveMatch[1]]);
        if (!adr) throw new AppError(404, 'ADR_NOT_FOUND', 'ADR not found.');
        requireRole(db, { userId: user.id, scopeType: 'project', projectId: adr.project_id, minRole: 'PROJECT_LEAD' });
        return json({ adr: approveAdr(db, { adrId: adrApproveMatch[1], approverId: user.id }) });
      }

      // Contributions (no attribution spoofing: only PROJECT_LEAD/MAINTAINER may credit another userId)
      const contribMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/contributions$/);
      if (method === 'GET' && contribMatch) {
        const rows = db.all(
          'SELECT id, project_id, user_id, kind, summary, reference_type, reference_id, co_authors_json, evidence_url, created_at FROM contributions WHERE project_id = ? ORDER BY created_at DESC LIMIT 100',
          [contribMatch[1]],
        );
        return json({ items: rows, breakdown: getContributionBreakdown(db, { projectId: contribMatch[1] }) });
      }
      if (method === 'POST' && contribMatch) {
        const user = requireAuth(db, request, sessionSecret);
        const projectId = contribMatch[1];
        requireRole(db, { userId: user.id, scopeType: 'project', projectId, minRole: 'CONTRIBUTOR' });
        const body = await readJson(request);
        let targetUserId = user.id;
        if (body.userId && body.userId !== user.id) {
          requireRole(db, { userId: user.id, scopeType: 'project', projectId, minRole: 'PROJECT_LEAD' });
          targetUserId = body.userId;
        }
        return json({
          contribution: recordContribution(db, {
            projectId,
            userId: targetUserId,
            kind: body.kind,
            summary: body.summary,
            referenceType: body.referenceType ?? null,
            referenceId: body.referenceId ?? null,
            coAuthors: requireStringArray(body.coAuthors, 'coAuthors', { maxItems: 20, maxItemLen: 80 }),
            evidenceUrl: requireSafeHttpUrl(body.evidenceUrl, 'evidenceUrl'),
            actorId: user.id,
          }),
        }, 201);
      }

      // Private project file uploads (active project members only; disabled cleanly when UPLOADS_ENABLED=false)
      const uploadMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/uploads$/);
      if (method === 'GET' && uploadMatch) {
        const user = requireAuth(db, request, sessionSecret);
        requireActiveProjectMember(db, user.id, uploadMatch[1]);
        return json({ uploadsEnabled: String(config.UPLOADS_ENABLED ?? 'false') === 'true', items: listProjectUploads(db, uploadMatch[1]) });
      }
      if (method === 'POST' && uploadMatch) {
        if (String(config.UPLOADS_ENABLED ?? 'false') !== 'true') {
          throw new AppError(503, 'UPLOADS_DISABLED', 'Arbitrary file uploads are disabled until secure, card-free storage is approved (GAP-009).');
        }
        checkSqlRateLimit(db, { key: clientKey(request, 'upload', meta, config), max: Number(config.UPLOAD_RATE_LIMIT ?? 20) });
        const user = requireAuth(db, request, sessionSecret);
        requireActiveProjectMember(db, user.id, uploadMatch[1]);
        const body = await readJson(request, MAX_UPLOAD_BODY_BYTES);
        if (typeof body.contentBase64 !== 'string') {
          throw new AppError(400, 'INVALID_UPLOAD', 'contentBase64 string is required.');
        }
        const buffer = Buffer.from(body.contentBase64, 'base64');
        const upload = storeValidatedUpload(db, {
          projectId: uploadMatch[1],
          uploaderId: user.id,
          filename: body.filename,
          buffer,
          declaredMime: body.mimeType,
          uploadsDir,
          maxBytes: maxUploadBytes,
        });
        return json({ upload }, 201);
      }

      const uploadDownloadMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/uploads\/([a-z0-9_]+)\/download$/);
      if (method === 'GET' && uploadDownloadMatch) {
        const user = requireAuth(db, request, sessionSecret);
        requireActiveProjectMember(db, user.id, uploadDownloadMatch[1]);
        const { upload, buffer } = readValidatedUploadFile(db, {
          projectId: uploadDownloadMatch[1],
          uploadId: uploadDownloadMatch[2],
          uploadsDir,
        });
        const safeDlName = String(upload.original_name || 'file.bin').replace(/[^a-zA-Z0-9._-]/g, '_');
        return new Response(buffer, {
          status: 200,
          headers: {
            'Content-Type': upload.mime_type || 'application/octet-stream',
            'Content-Disposition': `attachment; filename="${safeDlName}"`,
            'Cache-Control': 'no-store',
            ...SECURITY_HEADERS,
          },
        });
      }

      // Project-scoped disputes & incidents listing
      const projDisputesMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/disputes$/);
      if (method === 'GET' && projDisputesMatch) {
        const user = requireAuth(db, request, sessionSecret);
        const projectId = projDisputesMatch[1];
        requireActiveProjectMember(db, user.id, projectId);
        const isLeadOrAdmin = hasRole(db, { userId: user.id, scopeType: 'project', projectId, minRole: 'PROJECT_LEAD', allowOrgAdmin: true });
        const items = isLeadOrAdmin
          ? db.all('SELECT * FROM contribution_disputes WHERE project_id = ? ORDER BY created_at DESC LIMIT 100', [projectId])
          : db.all('SELECT * FROM contribution_disputes WHERE project_id = ? AND (raised_by = ? OR against_user_id = ?) ORDER BY created_at DESC LIMIT 100', [projectId, user.id, user.id]);
        return json({ items });
      }
      const projIncidentsMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/incidents$/);
      if (method === 'GET' && projIncidentsMatch) {
        const user = requireAuth(db, request, sessionSecret);
        requireActiveProjectMember(db, user.id, projIncidentsMatch[1]);
        const items = db.all('SELECT * FROM incidents WHERE project_id = ? ORDER BY created_at DESC LIMIT 100', [projIncidentsMatch[1]]);
        return json({ items });
      }

      // Disputes (project membership required when targeting a project)
      if (method === 'POST' && pathname === '/api/disputes') {
        const user = requireAuth(db, request, sessionSecret);
        const body = await readJson(request);
        if (!body.projectId) throw new AppError(400, 'PROJECT_REQUIRED', 'projectId is required.');
        requireActiveProjectMember(db, user.id, body.projectId);
        return json({
          dispute: openDispute(db, {
            projectId: body.projectId,
            contributionId: body.contributionId ?? null,
            raisedBy: user.id,
            againstUserId: body.againstUserId ?? null,
            reason: body.reason,
            evidence: body.evidence ?? '',
          }),
        }, 201);
      }
      const resolveDisputeMatch = pathname.match(/^\/api\/disputes\/([a-z0-9_]+)\/resolve$/);
      if (method === 'POST' && resolveDisputeMatch) {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'org', minRole: 'ORG_ADMIN' });
        const body = await readJson(request);
        return json({ dispute: resolveDispute(db, { disputeId: resolveDisputeMatch[1], resolverId: user.id, status: body.status, resolution: body.resolution }) });
      }

      // Incidents (project membership required for project incidents; org role required for org-level incidents)
      if (method === 'POST' && pathname === '/api/incidents') {
        const user = requireAuth(db, request, sessionSecret);
        const body = await readJson(request);
        if (body.projectId) {
          requireActiveProjectMember(db, user.id, body.projectId);
        } else {
          requireRole(db, { userId: user.id, scopeType: 'org', minRole: 'MAINTAINER' });
        }
        return json({
          incident: createIncident(db, {
            projectId: body.projectId ?? null,
            severity: body.severity,
            incidentType: body.incidentType ?? 'GENERAL',
            title: body.title,
            affectedResources: body.affectedResources ?? '',
            detectionSource: body.detectionSource ?? 'manual',
            ownerId: user.id,
          }),
        }, 201);
      }
      const incUpdateMatch = pathname.match(/^\/api\/incidents\/([a-z0-9_]+)\/transition$/);
      if (method === 'POST' && incUpdateMatch) {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'org', minRole: 'ORG_ADMIN' });
        const body = await readJson(request);
        return json({
          incident: transitionIncident(db, {
            incidentId: incUpdateMatch[1],
            newState: body.newState,
            actorId: user.id,
            note: body.note ?? '',
            verifiedBy: body.verifiedBy ?? null,
            resolution: body.resolution ?? null,
          }),
        });
      }

      // GitHub signed webhook endpoint (size-capped, SQLite rate-limited, JSON content-type checked, verified before DB write)
      if (method === 'POST' && pathname === '/api/webhooks/github') {
        checkSqlRateLimit(db, { key: clientKey(request, 'webhook', meta, config), max: webhookMax });
        const ct = (request.headers.get('content-type') ?? '').toLowerCase();
        if (ct && !ct.includes('application/json')) {
          throw new AppError(415, 'UNSUPPORTED_CONTENT_TYPE', 'Webhook Content-Type must be application/json.');
        }
        const rawBody = await readTextLimited(request, MAX_WEBHOOK_BYTES);
        const result = ingestGithubWebhook(db, {
          rawBody,
          deliveryId: request.headers.get('x-github-delivery') ?? '',
          eventType: request.headers.get('x-github-event') ?? '',
          signatureHeader: request.headers.get('x-hub-signature-256') ?? '',
          webhookSecret: config.GITHUB_WEBHOOK_SECRET ?? '',
        });
        return json(result, 202);
      }

      // Optional AI advisory endpoint (always safe fallback when disabled)
      if (method === 'POST' && pathname === '/api/ai/advise') {
        checkSqlRateLimit(db, { key: clientKey(request, 'ai', meta, config), max: Number(config.AI_RATE_LIMIT ?? 10) });
        consumeQuota(db, { ...DEFAULT_DAILY_QUOTAS.ai_calls, nonEssential: true });
        requireAuth(db, request, sessionSecret);
        const body = await readJson(request);
        const out = await runAdvisoryAi({
          config,
          task: body.task ?? 'summary',
          inputText: body.inputText ?? '',
          classification: body.classification ?? 'PUBLIC',
          envMode: config.NODE_ENV ?? config.ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
          providerFn: aiProviderFn,
        });
        return json(out);
      }

      // Maintainer / Org Admin endpoints
      if (method === 'GET' && pathname === '/api/admin/audit') {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'org', minRole: 'ORG_ADMIN' });
        const { limit, offset } = parsePagination(url.searchParams);
        return json({ items: listAuditEvents(db, { limit, offset }) });
      }

      if (method === 'POST' && pathname === '/api/admin/maintenance/run') {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'org', minRole: 'ORG_ADMIN' });
        const summary = await runAllScheduledMaintenance(db, { deliveryFn: emailDeliveryFn });
        return json(summary);
      }

      if (method === 'GET' && pathname === '/api/admin/scheduled-runs') {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'org', minRole: 'ORG_ADMIN' });
        return json({ items: db.all('SELECT * FROM scheduled_runs ORDER BY started_at DESC LIMIT 50') });
      }

      if (method === 'POST' && pathname === '/api/admin/jobs/run') {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'org', minRole: 'ORG_ADMIN' });
        const outbox = drainOutbox(db);
        const jobs = await runJobBatch(db, { workerId: `admin:${user.id}`, handlers: jobHandlers });
        const staleClaims = sweepStaleClaims(db);
        const expiredRoles = expireStaleRoleGrants(db);
        return json({ outbox, jobs, staleClaims, expiredRoles });
      }

      if (method === 'POST' && pathname === '/api/admin/notifications/retry') {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'org', minRole: 'ORG_ADMIN' });
        return json(await retryNotificationDeliveries(db, { deliveryFn: emailDeliveryFn }));
      }

      if (method === 'GET' && pathname === '/api/admin/monitoring') {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'org', minRole: 'ORG_ADMIN' });
        const integrity = db.get('PRAGMA integrity_check;')?.integrity_check ?? 'unknown';
        const migrationsCount = db.get('SELECT COUNT(*) AS c FROM schema_migrations;')?.c ?? 0;
        const dbFileBytes = db.path && db.path !== ':memory:' && fs.existsSync(db.path) ? fs.statSync(db.path).size : null;
        const walPath = db.path && db.path !== ':memory:' ? `${db.path}-wal` : null;
        const walFileBytes = walPath && fs.existsSync(walPath) ? fs.statSync(walPath).size : 0;
        const backupDir = path.resolve(rootDir, config.BACKUP_DIR ?? 'backups');
        let backupsCount = 0;
        let latestBackup = null;
        if (fs.existsSync(backupDir)) {
          const manifests = fs.readdirSync(backupDir).filter((f) => f.endsWith('.manifest.json')).sort();
          backupsCount = manifests.length;
          latestBackup = manifests.length ? manifests[manifests.length - 1] : null;
        }
        return json({
          status: integrity === 'ok' ? 'healthy' : 'degraded',
          runtime: 'node-sqlite',
          nodeEnv: String(config.NODE_ENV ?? process.env.NODE_ENV ?? 'development'),
          db: { integrity, migrationsCount, dbFileBytes, walFileBytes },
          backups: { count: backupsCount, latestManifest: latestBackup },
          queues: {
            pendingJobs: db.get(`SELECT COUNT(*) AS c FROM automation_jobs WHERE state IN ('PENDING','QUEUED','RETRY_WAIT')`).c,
            deadLetterJobs: db.get(`SELECT COUNT(*) AS c FROM automation_jobs WHERE state = 'DEAD_LETTER'`).c,
            needsApprovalJobs: db.get(`SELECT COUNT(*) AS c FROM automation_jobs WHERE state = 'NEEDS_APPROVAL'`).c,
            unpublishedOutbox: db.get(`SELECT COUNT(*) AS c FROM outbox_events WHERE published = 0`).c,
          },
          notifications: {
            pending: db.get(`SELECT COUNT(*) AS c FROM notification_deliveries WHERE state = 'PENDING'`).c,
            failed: db.get(`SELECT COUNT(*) AS c FROM notification_deliveries WHERE state = 'FAILED'`).c,
            deferred: db.get(`SELECT COUNT(*) AS c FROM notification_deliveries WHERE state = 'DEFERRED'`).c,
          },
          integrations: {
            emailProvider: emailAdapter.provider,
            emailConfigured: emailAdapter.configured,
            aiEnabled: String(config.AI_ENABLED ?? 'false') === 'true',
            aiProvider: String(config.AI_PROVIDER ?? 'none'),
            aiKeyConfigured: Boolean(aiProviderFn),
            githubOAuthConfigured: Boolean(config.GITHUB_OAUTH_CLIENT_ID && config.GITHUB_OAUTH_CLIENT_SECRET),
          },
          rateLimitBuckets: db.get('SELECT COUNT(*) AS c FROM rate_limit_buckets;').c,
          quotas: getDailyQuotaSnapshot(db),
          uploadsEnabled: String(config.UPLOADS_ENABLED ?? 'false') === 'true',
          openIncidents: db.get(`SELECT COUNT(*) AS c FROM incidents WHERE state NOT IN ('RESOLVED','FALSE_POSITIVE')`).c,
        });
      }

      if (method === 'GET' && pathname === '/api/admin/overview') {
        const user = requireAuth(db, request, sessionSecret);
        requireRole(db, { userId: user.id, scopeType: 'org', minRole: 'ORG_ADMIN' });
        const staleCutoff = new Date(Date.now() - 7 * 86_400_000).toISOString();
        const now = new Date().toISOString();
        return json({
          projects: db.all('SELECT id, name, governance_status, development_status, release_status, deployment_status, maintenance_status, risk_class FROM projects ORDER BY project_number'),
          openIncidents: db.all(`SELECT * FROM incidents WHERE state NOT IN ('RESOLVED','FALSE_POSITIVE') ORDER BY created_at DESC`),
          openDisputes: db.all(`SELECT * FROM contribution_disputes WHERE status IN ('OPEN','UNDER_REVIEW') ORDER BY created_at DESC`),
          deadLetterJobs: db.all(`SELECT * FROM automation_jobs WHERE state IN ('DEAD_LETTER','NEEDS_APPROVAL') ORDER BY updated_at DESC`),
          pendingJobs: db.get(`SELECT COUNT(*) AS c FROM automation_jobs WHERE state IN ('PENDING','QUEUED','RETRY_WAIT')`).c,
          unpublishedOutbox: db.get(`SELECT COUNT(*) AS c FROM outbox_events WHERE published = 0`).c,
          staleClaimsCount: db.get(`SELECT COUNT(*) AS c FROM issue_claims WHERE state = 'ACTIVE' AND last_activity_at <= ?`, [staleCutoff]).c,
          expiredRolesCount: db.get(`SELECT COUNT(*) AS c FROM project_role_grants WHERE revoked_at IS NULL AND expires_at IS NOT NULL AND expires_at <= ?`, [now]).c,
          prBacklogCount: db.get(`SELECT COUNT(*) AS c FROM pull_requests WHERE state NOT IN ('MERGED','CLOSED','SUPERSEDED')`).c,
          blockedDependenciesCount: db.get(`SELECT COUNT(*) AS c FROM issue_dependencies d JOIN issues b ON b.id = d.depends_on_issue_id WHERE d.relation = 'BLOCKS' AND b.status NOT IN ('DONE','CLOSED')`).c,
          quotaUsage: db.all('SELECT * FROM usage_records ORDER BY recorded_at DESC LIMIT 50'),
        });
      }

      return json({ error: 'NOT_FOUND', message: `Route ${method} ${pathname} not found.` }, 404);
    } catch (err) {
      if (err instanceof AppError) {
        return json({ error: err.code, message: err.message, details: err.details }, err.status);
      }
      return json({ error: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' }, 500);
    }
  };
}

export function resolveRootDir() {
  return path.resolve(import.meta.dirname, '..', '..');
}

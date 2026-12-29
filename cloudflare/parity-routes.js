import { newId, nowIso, hmacSha256Base64url, timingSafeEqualStr } from './crypto.js';
import { d1Get, d1All, d1Run, recordAuditD1 } from './db-d1.js';

const CONTRIBUTION_KINDS = ['CODE', 'RESEARCH', 'DESIGN', 'DOCUMENTATION', 'TESTING', 'REVIEW', 'MENTORING', 'MAINTENANCE', 'BUG_REPORT', 'INCIDENT_RESPONSE', 'ARCHITECTURE', 'DATA_PREP'];
const OUTCOMES = ['MERGED', 'CHANGES_REQUESTED', 'SUPERSEDED', 'DUPLICATE', 'DEFERRED', 'REJECTED', 'CONVERTED_TO_ANOTHER_ISSUE'];
const SHOWCASE_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'FEATURED', 'CHANGES_REQUESTED', 'ARCHIVED'];
const PROPOSAL_STATUSES = ['OPEN', 'IMPROVEMENT_WINDOW', 'UNDER_REVIEW', 'APPROVED', 'DEFERRED', 'ARCHIVED', 'REJECTED'];
const PR_VERDICTS = ['COMMENT', 'APPROVE', 'CHANGES_REQUESTED', 'AI_ADVISORY'];
const INCIDENT_STATES = ['DETECTED', 'TRIAGED', 'CONTAINED', 'INVESTIGATING', 'RESOLVING', 'VERIFYING', 'RESOLVED', 'REOPENED', 'FALSE_POSITIVE'];

const ALLOWED_INCIDENT_TRANSITIONS = {
  DETECTED: ['TRIAGED', 'CONTAINED', 'INVESTIGATING', 'RESOLVING', 'VERIFYING', 'RESOLVED', 'FALSE_POSITIVE'],
  TRIAGED: ['CONTAINED', 'INVESTIGATING', 'RESOLVING', 'VERIFYING', 'RESOLVED', 'FALSE_POSITIVE'],
  CONTAINED: ['INVESTIGATING', 'RESOLVING', 'VERIFYING', 'RESOLVED', 'FALSE_POSITIVE'],
  INVESTIGATING: ['CONTAINED', 'RESOLVING', 'VERIFYING', 'RESOLVED', 'FALSE_POSITIVE'],
  RESOLVING: ['INVESTIGATING', 'VERIFYING', 'RESOLVED'],
  VERIFYING: ['RESOLVED', 'REOPENED', 'RESOLVING'],
  RESOLVED: ['REOPENED'],
  REOPENED: ['TRIAGED', 'INVESTIGATING', 'RESOLVING', 'VERIFYING', 'RESOLVED'],
  FALSE_POSITIVE: ['REOPENED'],
};

function overlapTokens(text) {
  return new Set(String(text ?? '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3));
}

async function findOverlapsD1(db, projectId, title) {
  const target = overlapTokens(title);
  if (target.size === 0) return [];
  const open = await d1All(db, `SELECT id, title, status, module_slug FROM issues WHERE project_id = ? AND status NOT IN ('DONE','CLOSED') LIMIT 100`, [projectId]);
  return open
    .map((i) => {
      const toks = overlapTokens(i.title);
      let shared = 0;
      for (const t of target) if (toks.has(t)) shared += 1;
      return { ...i, score: shared / Math.max(1, Math.min(target.size, toks.size)) };
    })
    .filter((i) => i.score >= 0.4)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
}

/**
 * Handles remaining platform API parity routes on Cloudflare Workers + D1.
 * Returns a Response when matched, or null to let the caller return 404.
 */
export async function handleParityRoutes(ctx) {
  const {
    request, env, url, pathname, method, db, secret, registryData,
    HttpError, json, readJson, requireText, requireEmail, requireSafeUrl,
    enforceRateLimit, requireAuth, hasRole, requireRole, requireActiveMember,
    getProposalWithVotesD1, sendBrevoEmail, runMaintenanceCron,
    randomToken, sha256Hex, signSessionToken,
  } = ctx;

  // 0A. Public discovery JSON feeds (catalogue, roadmap, real non-sensitive activity)
  if (method === 'GET' && pathname === '/api/public/catalogue.json') {
    const items = await d1All(db, 'SELECT id, project_number, name, description, problem, category, spec_version, spec_path, governance_status, development_status, release_status, deployment_status, maintenance_status, participation_status, risk_class, safety_notice, github_repo, demo_url, latest_release, updated_at FROM projects ORDER BY project_number ASC');
    return json(
      { organisation: 'N8N-DSC', initiative: 'PROJECT: UNBOUND', registryVersion: registryData?.registry_version ?? '1.0.0', total: items.length, items },
      200,
      { 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': 'https://n8n-ds-community.netlify.app' },
    );
  }

  if (method === 'GET' && pathname === '/api/public/roadmap.json') {
    const items = await d1All(db, 'SELECT id, project_number, name, governance_status, development_status, release_status, deployment_status, maintenance_status, risk_class, spec_version, github_repo, updated_at FROM projects ORDER BY project_number ASC');
    const byId = Object.fromEntries((registryData?.projects ?? []).map((p) => [p.id, p]));
    return json(
      {
        organisation: 'N8N-DSC',
        initiative: 'PROJECT: UNBOUND',
        total: items.length,
        items: items.map((p) => ({ ...p, milestones: byId[p.id]?.milestones ?? [] })),
      },
      200,
      { 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': 'https://n8n-ds-community.netlify.app' },
    );
  }

  if (method === 'GET' && pathname === '/api/public/activity.json') {
    const [showcase, adrs, prs] = await Promise.all([
      d1All(db, `SELECT id, title, category, updated_at FROM project_showcase WHERE status = 'FEATURED' ORDER BY updated_at DESC LIMIT 10`),
      d1All(db, `SELECT id, project_id, adr_code, title, COALESCE(approved_at, created_at) AS ts FROM architecture_decisions WHERE status = 'APPROVED' ORDER BY created_at DESC LIMIT 10`),
      d1All(db, `SELECT id, project_id, title, state, updated_at FROM pull_requests WHERE state IN ('MERGED','READY_FOR_REVIEW','APPROVED') ORDER BY updated_at DESC LIMIT 10`),
    ]);
    const events = [
      ...showcase.map((s) => ({ type: 'SHOWCASE_FEATURED', id: s.id, title: s.title, category: s.category, timestamp: s.updated_at })),
      ...adrs.map((a) => ({ type: 'ADR_APPROVED', id: a.id, projectId: a.project_id, title: `${a.adr_code}: ${a.title}`, timestamp: a.ts })),
      ...prs.map((p) => ({ type: `PR_${p.state}`, id: p.id, projectId: p.project_id, title: p.title, timestamp: p.updated_at })),
    ].sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp))).slice(0, 25);
    return json(
      { organisation: 'N8N-DSC', initiative: 'PROJECT: UNBOUND', zeroFabricatedActivity: true, count: events.length, items: events },
      200,
      { 'Cache-Control': 'public, max-age=180', 'Access-Control-Allow-Origin': 'https://n8n-ds-community.netlify.app' },
    );
  }

  // 0B. Passwordless magic-link authentication (<1ms SHA-256 on Workers; non-enumerating; single-use)
  if (method === 'POST' && pathname === '/api/auth/request-magic-link') {
    await enforceRateLimit(db, request, 'auth', 20);
    const body = await readJson(request);
    const email = requireEmail(body.email);
    const user = await d1Get(db, 'SELECT id, email, account_state FROM users WHERE email = ?', [email]);
    let emailConfigured = String(env.EMAIL_PROVIDER ?? 'none').toLowerCase() === 'brevo' && Boolean(env.BREVO_API_KEY && env.EMAIL_FROM);
    if (user && user.account_state === 'ACTIVE') {
      const rawToken = randomToken(32);
      const tokenHash = await sha256Hex(rawToken);
      const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
      const tokId = newId('mlt');
      const now = nowIso();
      await db.batch([
        db.prepare('UPDATE magic_link_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL').bind(now, user.id),
        db.prepare('INSERT INTO magic_link_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)').bind(tokId, user.id, tokenHash, expiresAt),
      ]);
      if (emailConfigured) {
        const base = String(env.PUBLIC_BASE_URL ?? '').replace(/\/+$/, '');
        const link = base ? `\nSign-in link: ${base}/magic-link?token=${encodeURIComponent(rawToken)}\n` : '';
        await sendBrevoEmail(env, db, {
          to: user.email,
          subject: 'PROJECT: UNBOUND — Your passwordless sign-in link',
          text: `Hello,\n\nUse this single-use sign-in link for PROJECT: UNBOUND (N8N-DSC), valid for 15 minutes.\n${link}\nToken: ${rawToken}\nIf you did not request this, ignore this email.\n`,
        });
      }
    }
    return json({ accepted: true, emailConfigured, message: 'If an active account exists for this email, a single-use sign-in link has been issued.' });
  }

  if (method === 'POST' && pathname === '/api/auth/magic-link') {
    await enforceRateLimit(db, request, 'auth', 20);
    const body = await readJson(request);
    const raw = String(body.token ?? '').trim();
    if (!raw || raw.length < 16) throw new HttpError(400, 'TOKEN_INVALID_OR_EXPIRED', 'Sign-in token is invalid or expired.');
    const tokenHash = await sha256Hex(raw);
    const now = nowIso();
    const row = await d1Get(db, `SELECT * FROM magic_link_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?`, [tokenHash, now]);
    if (!row) throw new HttpError(400, 'TOKEN_INVALID_OR_EXPIRED', 'Sign-in token is invalid or expired.');
    const consumeRes = await d1Run(db, `UPDATE magic_link_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL`, [now, row.id]);
    if (consumeRes.changes !== 1) throw new HttpError(400, 'TOKEN_INVALID_OR_EXPIRED', 'Sign-in token was already used.');
    await d1Run(db, `UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?`, [now, row.user_id]);
    const user = await d1Get(db, 'SELECT id, email, email_verified, account_state, token_version FROM users WHERE id = ?', [row.user_id]);
    if (!user || user.account_state !== 'ACTIVE') throw new HttpError(401, 'ACCOUNT_INACTIVE', 'Account is not active.');
    const sessionToken = await signSessionToken({ sub: user.id, tv: user.token_version ?? 1 }, secret, 86_400);
    await recordAuditD1(db, { actorId: user.id, action: 'MAGIC_LINK_LOGIN', resourceType: 'user', resourceId: user.id });
    return json({ token: sessionToken, user: { id: user.id, email: user.email, email_verified: user.email_verified } });
  }

  // 1. Project specification view (served from authoritative D1 registry + modules)
  const specMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/spec$/);
  if (method === 'GET' && specMatch) {
    const project = await d1Get(db, 'SELECT * FROM projects WHERE id = ?', [specMatch[1]]);
    if (!project) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    const spec = await d1Get(db, 'SELECT * FROM project_spec_versions WHERE project_id = ? AND spec_version = ?', [project.id, project.spec_version]);
    const mods = await d1All(db, 'SELECT slug, name FROM project_modules WHERE project_id = ? ORDER BY slug', [project.id]);
    const content = `# ${project.name} — Specification v${project.spec_version}

**Status:** ${spec?.status ?? 'DRAFT'} | **Governance:** ${project.governance_status} | **Development:** ${project.development_status} | **Risk:** ${project.risk_class}
**Source file:** \`${project.spec_path}\` (full Markdown source lives in the N8N-DSC/project-unbound repository)

## Problem
${project.problem}

## Description
${project.description}

## Safety Notice
${project.safety_notice}

## Modules (${mods.length})
${mods.map((m) => `- \`${m.slug}\` — ${m.name}`).join('\n') || '- None yet'}
`;
    return json({ projectId: project.id, specVersion: project.spec_version, specPath: project.spec_path, content });
  }

  // 2. Profile edit
  if (method === 'PUT' && pathname === '/api/me/profile') {
    const user = await requireAuth(db, request, secret);
    const body = await readJson(request);
    const existing = await d1Get(db, 'SELECT * FROM contributor_profiles WHERE user_id = ?', [user.id]);
    if (!existing) throw new HttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found.');
    const nextName = body.displayName !== undefined ? requireText(body.displayName, 'displayName', 2, 100) : existing.display_name;
    const nextBio = body.bio !== undefined ? requireText(body.bio, 'bio', 0, 500) : existing.bio;
    const nextTz = body.timezone !== undefined ? requireText(body.timezone, 'timezone', 2, 60) : existing.timezone;
    const nextPub = body.publicProfile !== undefined ? (body.publicProfile ? 1 : 0) : existing.public_profile;
    await d1Run(
      db,
      `UPDATE contributor_profiles SET display_name = ?, bio = ?, timezone = ?, public_profile = ?, updated_at = ? WHERE user_id = ?`,
      [nextName, nextBio, nextTz, nextPub, nowIso(), user.id],
    );
    await recordAuditD1(db, { actorId: user.id, action: 'PROFILE_UPDATED', resourceType: 'contributor_profile', resourceId: user.id });
    return json({ profile: await d1Get(db, 'SELECT * FROM contributor_profiles WHERE user_id = ?', [user.id]) });
  }

  // 3. GitHub OAuth identity linking (CSRF-verified HMAC state)
  if (method === 'POST' && pathname === '/api/me/github-link') {
    const user = await requireAuth(db, request, secret);
    if (!env.GITHUB_OAUTH_CLIENT_ID || !env.GITHUB_OAUTH_CLIENT_SECRET) {
      throw new HttpError(503, 'OAUTH_NOT_CONFIGURED', 'GitHub OAuth not configured.');
    }
    const body = await readJson(request);
    const state = String(body.state ?? '');
    const parts = state.split('.');
    if (parts.length !== 2 || !timingSafeEqualStr(parts[1], await hmacSha256Base64url(parts[0], secret))) {
      throw new HttpError(403, 'INVALID_OAUTH_STATE', 'OAuth CSRF state verification failed.');
    }
    let stData;
    try {
      stData = JSON.parse(atob(parts[0].replaceAll('-', '+').replaceAll('_', '/')));
    } catch {
      throw new HttpError(403, 'INVALID_OAUTH_STATE', 'Malformed OAuth state.');
    }
    if (stData.sub !== user.id || typeof stData.exp !== 'number' || stData.exp < Math.floor(Date.now() / 1000)) {
      throw new HttpError(403, 'INVALID_OAUTH_STATE', 'OAuth state expired or user mismatch.');
    }
    const code = requireText(body.code, 'code', 1, 256);
    const ghClientId = String(env.GITHUB_OAUTH_CLIENT_ID ?? '').trim();
    const ghSecret = String(env.GITHUB_OAUTH_CLIENT_SECRET ?? '').trim();
    const base = String(env.PUBLIC_BASE_URL ?? url.origin).trim().replace(/\/+$/, '');
    const tokRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'N8N-DSC-Project-Unbound/0.1',
      },
      body: JSON.stringify({
        client_id: ghClientId,
        client_secret: ghSecret,
        code,
        redirect_uri: `${base}/api/auth/github/callback`,
      }),
    });
    const tokData = await tokRes.json().catch(() => ({}));
    if (!tokRes.ok || !tokData.access_token) {
      const ghErr = String(tokData?.error ?? `HTTP_${tokRes.status}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
      throw new HttpError(401, 'OAUTH_EXCHANGE_FAILED', `Failed to exchange GitHub OAuth code (${ghErr}).`);
    }
    const ghRes = await fetch('https://api.github.com/user', {
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${tokData.access_token}`, 'User-Agent': 'N8N-DSC-Project-Unbound/0.1' },
    });
    const ghUser = await ghRes.json().catch(() => ({}));
    if (!ghRes.ok || !ghUser.id) throw new HttpError(502, 'GITHUB_USER_FETCH_FAILED', 'Failed to fetch GitHub user.');
    try {
      await d1Run(
        db,
        `INSERT INTO external_identities (id, user_id, provider, external_id, username, verified, last_synced_at) VALUES (?, ?, 'github', ?, ?, 1, ?)`,
        [newId('ext'), user.id, String(ghUser.id), ghUser.login ?? null, nowIso()],
      );
    } catch (err) {
      if (String(err?.message ?? '').includes('UNIQUE constraint')) {
        throw new HttpError(409, 'IDENTITY_ALREADY_LINKED', 'This GitHub account is already linked.');
      }
      throw err;
    }
    await recordAuditD1(db, { actorId: user.id, action: 'EXTERNAL_IDENTITY_LINKED', resourceType: 'external_identity', resourceId: String(ghUser.id) });
    return json({ linked: true, provider: 'github', externalId: String(ghUser.id), username: ghUser.login ?? null }, 201);
  }

  // 4. Issue overlap check, creation, collaborators, dependencies
  const overlapMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/issues\/overlaps$/);
  if (method === 'GET' && overlapMatch) {
    const items = await findOverlapsD1(db, overlapMatch[1], url.searchParams.get('title') ?? '');
    return json({ items });
  }

  const issuesMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/issues$/);
  if (method === 'GET' && issuesMatch) {
    const items = await d1All(db, 'SELECT * FROM issues WHERE project_id = ? ORDER BY created_at DESC LIMIT 100', [issuesMatch[1]]);
    return json({ items });
  }
  if (method === 'POST' && issuesMatch) {
    const user = await requireAuth(db, request, secret);
    const projectId = issuesMatch[1];
    await requireActiveMember(db, user.id, projectId);
    const body = await readJson(request);
    const title = requireText(body.title, 'title', 4, 180);
    const problemStatement = requireText(body.problemStatement, 'problemStatement', 8, 3000);
    const possibleOverlaps = await findOverlapsD1(db, projectId, title);
    const id = newId('iss');
    await d1Run(
      db,
      `INSERT INTO issues (id, project_id, module_slug, title, problem_statement, priority, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?)`,
      [id, projectId, body.moduleSlug ?? null, title, problemStatement, ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(body.priority) ? body.priority : 'MEDIUM', user.id],
    );
    await recordAuditD1(db, { actorId: user.id, action: 'ISSUE_CREATED', resourceType: 'issue', resourceId: id, newState: { projectId } });
    return json({ issue: await d1Get(db, 'SELECT * FROM issues WHERE id = ?', [id]), possibleOverlaps }, 201);
  }

  const collabMatch = pathname.match(/^\/api\/issues\/([a-z0-9_]+)\/collaborators$/);
  if (method === 'POST' && collabMatch) {
    const user = await requireAuth(db, request, secret);
    const issue = await d1Get(db, 'SELECT id, project_id FROM issues WHERE id = ?', [collabMatch[1]]);
    if (!issue) throw new HttpError(404, 'ISSUE_NOT_FOUND', 'Issue not found.');
    await requireActiveMember(db, user.id, issue.project_id);
    await d1Run(
      db,
      `INSERT OR IGNORE INTO issue_collaborators (id, issue_id, user_id, joined_at) VALUES (?, ?, ?, ?)`,
      [newId('col'), issue.id, user.id, nowIso()],
    );
    return json({ added: true, issueId: issue.id }, 201);
  }

  const depsMatch = pathname.match(/^\/api\/issues\/([a-z0-9_]+)\/dependencies$/);
  if (method === 'GET' && depsMatch) {
    const items = await d1All(db, 'SELECT * FROM issue_dependencies WHERE issue_id = ? ORDER BY created_at DESC', [depsMatch[1]]);
    return json({ items });
  }
  if (method === 'POST' && depsMatch) {
    const user = await requireAuth(db, request, secret);
    const issue = await d1Get(db, 'SELECT id, project_id FROM issues WHERE id = ?', [depsMatch[1]]);
    if (!issue) throw new HttpError(404, 'ISSUE_NOT_FOUND', 'Issue not found.');
    await requireActiveMember(db, user.id, issue.project_id);
    const body = await readJson(request);
    if (!body.dependsOnIssueId || body.dependsOnIssueId === issue.id) {
      throw new HttpError(400, 'INVALID_DEPENDENCY', 'Issue cannot depend on itself.');
    }
    const target = await d1Get(db, 'SELECT id, project_id FROM issues WHERE id = ?', [body.dependsOnIssueId]);
    if (!target || target.project_id !== issue.project_id) {
      throw new HttpError(404, 'DEPENDENCY_NOT_FOUND', 'Target issue not found in this project.');
    }
    const rel = body.relation === 'RELATES_TO' ? 'RELATES_TO' : 'BLOCKS';
    await d1Run(
      db,
      `INSERT OR IGNORE INTO issue_dependencies (id, issue_id, depends_on_issue_id, relation) VALUES (?, ?, ?, ?)`,
      [newId('dep'), issue.id, target.id, rel],
    );
    return json({ added: true, relation: rel }, 201);
  }

  // 5. PR merge eligibility, reviews, PR-to-issue link, outcomes, maintainer report
  const prEligMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/prs\/([a-z0-9_]+)\/merge-eligibility$/);
  if (method === 'GET' && prEligMatch) {
    const projectId = prEligMatch[1];
    const pr = await d1Get(db, 'SELECT * FROM pull_requests WHERE id = ? AND project_id = ?', [prEligMatch[2], projectId]);
    if (!pr) throw new HttpError(404, 'PR_NOT_FOUND', 'Pull request not found.');
    const [reviews, deps, siblingPrs] = await Promise.all([
      d1All(db, 'SELECT id, reviewer_id, verdict, commit_sha, created_at FROM pull_request_reviews WHERE pull_request_id = ? ORDER BY created_at DESC', [pr.id]),
      d1All(db, `SELECT d.depends_on_pr_id, d.relation, p.state FROM pull_request_dependencies d JOIN pull_requests p ON p.id = d.depends_on_pr_id WHERE d.pull_request_id = ? AND d.relation IN ('DEPENDS_ON','SCHEMA_CONFLICT','API_CONFLICT')`, [pr.id]),
      d1All(db, `SELECT id, changed_files_json, state FROM pull_requests WHERE project_id = ? AND id != ? AND state NOT IN ('MERGED','CLOSED','SUPERSEDED')`, [projectId, pr.id]),
    ]);
    // AI_ADVISORY and reviews lacking a human reviewer_id NEVER satisfy approval requirements.
    const latestHumanByReviewer = new Map();
    let aiAdvisoryCount = 0;
    for (const r of reviews) {
      if (r.verdict === 'AI_ADVISORY' || !r.reviewer_id) {
        if (r.verdict === 'AI_ADVISORY') aiAdvisoryCount += 1;
        continue;
      }
      if (!latestHumanByReviewer.has(r.reviewer_id)) latestHumanByReviewer.set(r.reviewer_id, r);
    }
    const humanReviews = [...latestHumanByReviewer.values()];
    const freshApprovals = humanReviews.filter((r) => r.verdict === 'APPROVE' && (!pr.head_sha || !r.commit_sha || r.commit_sha === pr.head_sha));
    const unresolvedChanges = humanReviews.filter((r) => r.verdict === 'CHANGES_REQUESTED');
    const openBlockers = deps.filter((d) => d.state !== 'MERGED');
    const myFiles = new Set(JSON.parse(pr.changed_files_json || '[]'));
    const fileOverlaps = [];
    for (const s of siblingPrs) {
      const shared = JSON.parse(s.changed_files_json || '[]').filter((f) => myFiles.has(f));
      if (shared.length) fileOverlaps.push({ prId: s.id, sharedFiles: shared });
    }
    const blockers = [];
    if (!pr.issue_id) blockers.push('MISSING_LINKED_ISSUE');
    if (freshApprovals.length === 0) blockers.push('HUMAN_APPROVAL_REQUIRED');
    if (unresolvedChanges.length > 0) blockers.push('CHANGES_REQUESTED_UNRESOLVED');
    if (openBlockers.length > 0) blockers.push('OPEN_PR_DEPENDENCIES');
    if (['CONFLICTING', 'BLOCKED', 'DRAFT', 'CLOSED', 'SUPERSEDED', 'MERGED'].includes(pr.state)) blockers.push(`PR_STATE_${pr.state}`);
    return json({
      prId: pr.id,
      projectId,
      headSha: pr.head_sha,
      eligible: blockers.length === 0,
      blockers,
      checks: {
        issueLinked: Boolean(pr.issue_id),
        humanApprovals: freshApprovals.length,
        aiAdvisoryCount,
        aiSatisfiesApproval: false,
        unresolvedChangesRequested: unresolvedChanges.length,
        openBlockingPrs: openBlockers.length,
        fileOverlaps,
      },
    });
  }

  const prReviewMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/prs\/([a-z0-9_]+)\/reviews$/);
  if (method === 'POST' && prReviewMatch) {
    const user = await requireAuth(db, request, secret);
    await requireRole(db, user.id, 'project', prReviewMatch[1], 'REVIEWER');
    const body = await readJson(request);
    if (!PR_VERDICTS.includes(body.verdict)) throw new HttpError(400, 'INVALID_VERDICT', 'Invalid verdict.');
    const pr = await d1Get(db, 'SELECT id, head_sha FROM pull_requests WHERE id = ? AND project_id = ?', [prReviewMatch[2], prReviewMatch[1]]);
    if (!pr) throw new HttpError(404, 'PR_NOT_FOUND', 'Pull request not found.');
    const id = newId('prv');
    await d1Run(
      db,
      `INSERT INTO pull_request_reviews (id, pull_request_id, reviewer_id, verdict, summary, commit_sha) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, pr.id, body.verdict === 'AI_ADVISORY' ? null : user.id, body.verdict, requireText(body.summary ?? '', 'summary', 0, 2000), pr.head_sha],
    );
    return json({ review: await d1Get(db, 'SELECT * FROM pull_request_reviews WHERE id = ?', [id]) }, 201);
  }

  const prLinkMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/prs\/([a-z0-9_]+)\/link$/);
  if (method === 'POST' && prLinkMatch) {
    const user = await requireAuth(db, request, secret);
    await requireRole(db, user.id, 'project', prLinkMatch[1], 'CONTRIBUTOR');
    const body = await readJson(request);
    const res = await d1Run(db, 'UPDATE pull_requests SET issue_id = ?, updated_at = ? WHERE id = ? AND project_id = ?', [body.issueId, nowIso(), prLinkMatch[2], prLinkMatch[1]]);
    if (res.changes === 0) throw new HttpError(404, 'PR_NOT_FOUND', 'Pull request not found.');
    return json({ pullRequest: await d1Get(db, 'SELECT * FROM pull_requests WHERE id = ?', [prLinkMatch[2]]) });
  }

  const outcomeMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/outcomes$/);
  if (method === 'POST' && outcomeMatch) {
    const user = await requireAuth(db, request, secret);
    await requireRole(db, user.id, 'project', outcomeMatch[1], 'REVIEWER');
    const body = await readJson(request);
    if (!OUTCOMES.includes(body.outcome)) throw new HttpError(400, 'INVALID_OUTCOME', 'Invalid outcome.');
    const id = newId('out');
    await d1Run(
      db,
      `INSERT INTO contribution_outcomes (id, project_id, reference_type, reference_id, outcome, reason, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, outcomeMatch[1], body.referenceType ?? 'pull_request', requireText(body.referenceId, 'referenceId', 1, 100), body.outcome, requireText(body.reason ?? '', 'reason', 0, 500), user.id],
    );
    return json({ outcome: await d1Get(db, 'SELECT * FROM contribution_outcomes WHERE id = ?', [id]) }, 201);
  }

  const maintMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/maintainer$/);
  if (method === 'GET' && maintMatch) {
    const user = await requireAuth(db, request, secret);
    await requireRole(db, user.id, 'project', maintMatch[1], 'PROJECT_LEAD');
    const projectId = maintMatch[1];
    const [members, openIssues, openPrs, openDisputes] = await Promise.all([
      d1Get(db, `SELECT COUNT(*) AS c FROM project_memberships WHERE project_id = ? AND state = 'ACTIVE'`, [projectId]),
      d1Get(db, `SELECT COUNT(*) AS c FROM issues WHERE project_id = ? AND status IN ('OPEN','CLAIMED')`, [projectId]),
      d1Get(db, `SELECT COUNT(*) AS c FROM pull_requests WHERE project_id = ? AND state NOT IN ('MERGED','CLOSED','SUPERSEDED')`, [projectId]),
      d1Get(db, `SELECT COUNT(*) AS c FROM contribution_disputes WHERE project_id = ? AND status IN ('OPEN','UNDER_REVIEW')`, [projectId]),
    ]);
    return json({ projectId, activeMembers: Number(members?.c ?? 0), openIssues: Number(openIssues?.c ?? 0), openPrs: Number(openPrs?.c ?? 0), openDisputes: Number(openDisputes?.c ?? 0), prOverlaps: [] });
  }

  // 6. ADRs & Contributions
  const adrMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/adrs$/);
  if (method === 'POST' && adrMatch) {
    const user = await requireAuth(db, request, secret);
    const projectId = adrMatch[1];
    await requireRole(db, user.id, 'project', projectId, 'CONTRIBUTOR');
    const body = await readJson(request);
    const id = newId('adr');
    try {
      await d1Run(
        db,
        `INSERT INTO architecture_decisions (id, project_id, adr_code, title, context, problem, alternatives, tradeoffs, decision, rationale, consequences, author_id, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PROPOSED')`,
        [id, projectId, requireText(body.adrCode, 'adrCode', 3, 32), requireText(body.title, 'title', 4, 200), requireText(body.context, 'context', 4, 2000), requireText(body.problem, 'problem', 4, 2000), requireText(body.alternatives ?? '', 'alternatives', 0, 2000), requireText(body.tradeoffs ?? '', 'tradeoffs', 0, 2000), requireText(body.decision, 'decision', 4, 2000), requireText(body.rationale ?? '', 'rationale', 0, 2000), requireText(body.consequences ?? '', 'consequences', 0, 2000), user.id],
      );
    } catch (err) {
      if (String(err?.message ?? '').includes('UNIQUE constraint')) throw new HttpError(409, 'ADR_DUPLICATE', 'ADR code already exists for this project.');
      throw err;
    }
    return json({ adr: await d1Get(db, 'SELECT * FROM architecture_decisions WHERE id = ?', [id]) }, 201);
  }

  const adrApproveMatch = pathname.match(/^\/api\/adrs\/([a-z0-9_]+)\/approve$/);
  if (method === 'POST' && adrApproveMatch) {
    const user = await requireAuth(db, request, secret);
    const adr = await d1Get(db, 'SELECT * FROM architecture_decisions WHERE id = ?', [adrApproveMatch[1]]);
    if (!adr) throw new HttpError(404, 'ADR_NOT_FOUND', 'ADR not found.');
    await requireRole(db, user.id, 'project', adr.project_id, 'PROJECT_LEAD');
    if (adr.author_id === user.id) throw new HttpError(403, 'SELF_APPROVAL_FORBIDDEN', 'ADR author cannot approve their own ADR.');
    await d1Run(db, `UPDATE architecture_decisions SET status = 'APPROVED', approver_id = ?, approved_at = ? WHERE id = ?`, [user.id, nowIso(), adr.id]);
    await recordAuditD1(db, { actorId: user.id, action: 'ADR_APPROVED', resourceType: 'adr', resourceId: adr.id });
    return json({ adr: await d1Get(db, 'SELECT * FROM architecture_decisions WHERE id = ?', [adr.id]) });
  }

  const contribMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/contributions$/);
  if (method === 'GET' && contribMatch) {
    const items = await d1All(db, 'SELECT id, project_id, user_id, kind, summary, reference_type, reference_id, co_authors_json, evidence_url, created_at FROM contributions WHERE project_id = ? ORDER BY created_at DESC LIMIT 100', [contribMatch[1]]);
    const byKind = {};
    for (const c of items) byKind[c.kind] = (byKind[c.kind] ?? 0) + 1;
    return json({ items, breakdown: { byKind, total: items.length } });
  }
  if (method === 'POST' && contribMatch) {
    const user = await requireAuth(db, request, secret);
    const projectId = contribMatch[1];
    await requireRole(db, user.id, 'project', projectId, 'CONTRIBUTOR');
    const body = await readJson(request);
    if (!CONTRIBUTION_KINDS.includes(body.kind)) throw new HttpError(400, 'INVALID_KIND', 'Invalid contribution kind.');
    let targetUserId = user.id;
    if (body.userId && body.userId !== user.id) {
      await requireRole(db, user.id, 'project', projectId, 'PROJECT_LEAD');
      targetUserId = body.userId;
    }
    const id = newId('ctr');
    await d1Run(
      db,
      `INSERT INTO contributions (id, project_id, user_id, kind, reference_type, reference_id, co_authors_json, summary, evidence_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, projectId, targetUserId, body.kind, body.referenceType ?? null, body.referenceId ?? null, JSON.stringify(Array.isArray(body.coAuthors) ? body.coAuthors.slice(0, 20) : []), requireText(body.summary, 'summary', 4, 500), requireSafeUrl(body.evidenceUrl, 'evidenceUrl', false)],
    );
    await recordAuditD1(db, { actorId: user.id, action: 'CONTRIBUTION_RECORDED', resourceType: 'contribution', resourceId: id });
    return json({ contribution: await d1Get(db, 'SELECT * FROM contributions WHERE id = ?', [id]) }, 201);
  }

  // 7. Showcase review & Proposal decision
  const showcaseReviewMatch = pathname.match(/^\/api\/showcase\/([a-z0-9_]+)\/review$/);
  if (method === 'POST' && showcaseReviewMatch) {
    const user = await requireAuth(db, request, secret);
    await requireRole(db, user.id, 'org', null, 'MAINTAINER');
    const body = await readJson(request);
    if (!SHOWCASE_STATUSES.includes(body.status)) throw new HttpError(400, 'INVALID_STATUS', 'Invalid status.');
    const row = await d1Get(db, 'SELECT * FROM project_showcase WHERE id = ?', [showcaseReviewMatch[1]]);
    if (!row) throw new HttpError(404, 'SHOWCASE_NOT_FOUND', 'Showcase submission not found.');
    if (row.submitted_by === user.id) throw new HttpError(403, 'SELF_REVIEW_FORBIDDEN', 'Submitters cannot review their own showcase project.');
    await d1Run(db, `UPDATE project_showcase SET status = ?, reviewer_id = ?, review_note = ?, updated_at = ? WHERE id = ?`, [body.status, user.id, requireText(body.reviewNote ?? '', 'reviewNote', 0, 1000), nowIso(), row.id]);
    await recordAuditD1(db, { actorId: user.id, action: 'SHOWCASE_REVIEWED', resourceType: 'project_showcase', resourceId: row.id });
    return json({ showcase: await d1Get(db, 'SELECT * FROM project_showcase WHERE id = ?', [row.id]) });
  }

  const propDecideMatch = pathname.match(/^\/api\/proposals\/([a-z0-9_]+)\/decide$/);
  if (method === 'POST' && propDecideMatch) {
    const user = await requireAuth(db, request, secret);
    await requireRole(db, user.id, 'org', null, 'ORG_ADMIN');
    const body = await readJson(request);
    if (!PROPOSAL_STATUSES.includes(body.status)) throw new HttpError(400, 'INVALID_STATUS', 'Invalid status.');
    const prop = await d1Get(db, 'SELECT * FROM community_proposals WHERE id = ?', [propDecideMatch[1]]);
    if (!prop) throw new HttpError(404, 'PROPOSAL_NOT_FOUND', 'Proposal not found.');
    if (prop.author_id === user.id) throw new HttpError(403, 'SELF_DECISION_FORBIDDEN', 'Proposal authors cannot decide their own proposal.');
    if (body.status === 'ARCHIVED' && prop.improvement_window_ends_at && prop.improvement_window_ends_at > nowIso() && !body.emergencySecurityReason) {
      throw new HttpError(409, 'IMPROVEMENT_WINDOW_ACTIVE', `Fair improvement window open until ${prop.improvement_window_ends_at}.`);
    }
    await d1Run(db, `UPDATE community_proposals SET status = ?, decided_by = ?, decision_note = ?, updated_at = ? WHERE id = ?`, [body.status, user.id, requireText(body.decisionNote, 'decisionNote', 8, 2000), nowIso(), prop.id]);
    await recordAuditD1(db, { actorId: user.id, action: 'PROPOSAL_DECIDED', resourceType: 'community_proposal', resourceId: prop.id });
    return json({ proposal: await getProposalWithVotesD1(db, prop.id) });
  }

  // 8. Disputes & Incidents
  const projDisputesMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/disputes$/);
  if (method === 'GET' && projDisputesMatch) {
    const user = await requireAuth(db, request, secret);
    await requireActiveMember(db, user.id, projDisputesMatch[1]);
    const lead = await hasRole(db, user.id, 'project', projDisputesMatch[1], 'PROJECT_LEAD');
    const items = lead
      ? await d1All(db, 'SELECT * FROM contribution_disputes WHERE project_id = ? ORDER BY created_at DESC LIMIT 100', [projDisputesMatch[1]])
      : await d1All(db, 'SELECT * FROM contribution_disputes WHERE project_id = ? AND (raised_by = ? OR against_user_id = ?) ORDER BY created_at DESC LIMIT 100', [projDisputesMatch[1], user.id, user.id]);
    return json({ items });
  }
  if (method === 'POST' && pathname === '/api/disputes') {
    const user = await requireAuth(db, request, secret);
    const body = await readJson(request);
    if (!body.projectId) throw new HttpError(400, 'PROJECT_REQUIRED', 'projectId is required.');
    await requireActiveMember(db, user.id, body.projectId);
    const id = newId('dsp');
    await d1Run(
      db,
      `INSERT INTO contribution_disputes (id, project_id, contribution_id, raised_by, against_user_id, reason, evidence) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, body.projectId, body.contributionId ?? null, user.id, body.againstUserId ?? null, requireText(body.reason, 'reason', 8, 2000), requireText(body.evidence ?? '', 'evidence', 0, 1000)],
    );
    await recordAuditD1(db, { actorId: user.id, action: 'DISPUTE_OPENED', resourceType: 'contribution_dispute', resourceId: id });
    return json({ dispute: await d1Get(db, 'SELECT * FROM contribution_disputes WHERE id = ?', [id]) }, 201);
  }
  const resolveDisputeMatch = pathname.match(/^\/api\/disputes\/([a-z0-9_]+)\/resolve$/);
  if (method === 'POST' && resolveDisputeMatch) {
    const user = await requireAuth(db, request, secret);
    await requireRole(db, user.id, 'org', null, 'ORG_ADMIN');
    const body = await readJson(request);
    if (!['RESOLVED', 'DISMISSED'].includes(body.status)) throw new HttpError(400, 'INVALID_STATUS', 'Invalid dispute status.');
    const dsp = await d1Get(db, 'SELECT * FROM contribution_disputes WHERE id = ?', [resolveDisputeMatch[1]]);
    if (!dsp) throw new HttpError(404, 'DISPUTE_NOT_FOUND', 'Dispute not found.');
    if (['RESOLVED', 'DISMISSED'].includes(dsp.status)) throw new HttpError(409, 'DISPUTE_ALREADY_CLOSED', 'Dispute already closed.');
    if (user.id === dsp.raised_by || user.id === dsp.against_user_id) throw new HttpError(403, 'SELF_ADJUDICATION_FORBIDDEN', 'Involved party cannot adjudicate.');
    await d1Run(db, `UPDATE contribution_disputes SET status = ?, resolver_id = ?, resolution = ?, resolved_at = ? WHERE id = ?`, [body.status, user.id, requireText(body.resolution, 'resolution', 8, 2000), nowIso(), dsp.id]);
    await recordAuditD1(db, { actorId: user.id, action: 'DISPUTE_RESOLVED', resourceType: 'contribution_dispute', resourceId: dsp.id });
    return json({ dispute: await d1Get(db, 'SELECT * FROM contribution_disputes WHERE id = ?', [dsp.id]) });
  }

  const projIncidentsMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/incidents$/);
  if (method === 'GET' && projIncidentsMatch) {
    const user = await requireAuth(db, request, secret);
    await requireActiveMember(db, user.id, projIncidentsMatch[1]);
    return json({ items: await d1All(db, 'SELECT * FROM incidents WHERE project_id = ? ORDER BY created_at DESC LIMIT 100', [projIncidentsMatch[1]]) });
  }
  if (method === 'POST' && pathname === '/api/incidents') {
    const user = await requireAuth(db, request, secret);
    const body = await readJson(request);
    if (body.projectId) await requireActiveMember(db, user.id, body.projectId);
    else await requireRole(db, user.id, 'org', null, 'MAINTAINER');
    if (!['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(body.severity)) throw new HttpError(400, 'INVALID_SEVERITY', 'Invalid severity.');
    const id = newId('inc');
    await db.batch([
      db.prepare(`INSERT INTO incidents (id, project_id, severity, incident_type, title, affected_resources, detection_source, state, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?, 'DETECTED', ?)`)
        .bind(id, body.projectId ?? null, body.severity, body.incidentType ?? 'GENERAL', requireText(body.title, 'title', 4, 200), body.affectedResources ?? '', body.detectionSource ?? 'manual', user.id),
      db.prepare(`INSERT INTO incident_events (id, incident_id, actor_id, event_note, new_state) VALUES (?, ?, ?, 'Incident created', 'DETECTED')`).bind(newId('iev'), id, user.id),
    ]);
    await recordAuditD1(db, { actorId: user.id, action: 'INCIDENT_CREATED', resourceType: 'incident', resourceId: id });
    return json({ incident: await d1Get(db, 'SELECT * FROM incidents WHERE id = ?', [id]) }, 201);
  }
  const incTransMatch = pathname.match(/^\/api\/incidents\/([a-z0-9_]+)\/transition$/);
  if (method === 'POST' && incTransMatch) {
    const user = await requireAuth(db, request, secret);
    await requireRole(db, user.id, 'org', null, 'MAINTAINER');
    const body = await readJson(request);
    if (!INCIDENT_STATES.includes(body.state)) throw new HttpError(400, 'INVALID_STATE', 'Invalid incident state.');
    const inc = await d1Get(db, 'SELECT * FROM incidents WHERE id = ?', [incTransMatch[1]]);
    if (!inc) throw new HttpError(404, 'INCIDENT_NOT_FOUND', 'Incident not found.');
    if (!(ALLOWED_INCIDENT_TRANSITIONS[inc.state] ?? []).includes(body.state)) {
      throw new HttpError(409, 'INVALID_INCIDENT_TRANSITION', `Cannot transition from ${inc.state} to ${body.state}.`);
    }
    if (body.state === 'RESOLVED') {
      const verifier = body.verifiedBy ?? null;
      if (!verifier || !body.resolution) throw new HttpError(409, 'VERIFICATION_REQUIRED', 'Resolution and independent verifiedBy are required.');
      if (inc.owner_id && verifier === inc.owner_id) throw new HttpError(403, 'SELF_VERIFICATION_FORBIDDEN', 'Owner cannot self-verify.');
    }
    await db.batch([
      db.prepare(`UPDATE incidents SET state = ?, resolution = COALESCE(?, resolution), verified_by = COALESCE(?, verified_by), updated_at = ? WHERE id = ?`)
        .bind(body.state, body.resolution ?? null, body.verifiedBy ?? null, nowIso(), inc.id),
      db.prepare(`INSERT INTO incident_events (id, incident_id, actor_id, event_note, new_state) VALUES (?, ?, ?, ?, ?)`).bind(newId('iev'), inc.id, user.id, body.note || `State -> ${body.state}`, body.state),
    ]);
    await recordAuditD1(db, { actorId: user.id, action: 'INCIDENT_UPDATED', resourceType: 'incident', resourceId: inc.id });
    return json({ incident: await d1Get(db, 'SELECT * FROM incidents WHERE id = ?', [inc.id]) });
  }

  // 9. Admin audit, scheduled runs, jobs run, notification retries
  if (method === 'GET' && pathname === '/api/admin/audit') {
    const user = await requireAuth(db, request, secret);
    await requireRole(db, user.id, 'org', null, 'ORG_ADMIN');
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit') ?? 50)));
    return json({ items: await d1All(db, 'SELECT * FROM audit_events ORDER BY created_at DESC LIMIT ?', [limit]) });
  }
  if (method === 'GET' && pathname === '/api/admin/scheduled-runs') {
    const user = await requireAuth(db, request, secret);
    await requireRole(db, user.id, 'org', null, 'ORG_ADMIN');
    return json({ items: await d1All(db, 'SELECT * FROM scheduled_runs ORDER BY started_at DESC LIMIT 50') });
  }
  if (method === 'POST' && pathname === '/api/admin/jobs/run') {
    const user = await requireAuth(db, request, secret);
    await requireRole(db, user.id, 'org', null, 'ORG_ADMIN');
    const summary = await runMaintenanceCron(env);
    return json({
      outbox: summary.outbox?.result ?? { dispatched: 0 },
      jobs: { processed: 0 },
      staleClaims: summary.staleClaims?.result ?? { reminded: 0, expired: 0 },
      expiredRoles: summary.roleExpiry?.result ?? { expiredCount: 0 },
    });
  }
  if (method === 'POST' && pathname === '/api/admin/notifications/retry') {
    const user = await requireAuth(db, request, secret);
    await requireRole(db, user.id, 'org', null, 'ORG_ADMIN');
    const due = await d1All(
      db,
      `SELECT d.id, d.attempt, n.title, n.body, u.email FROM notification_deliveries d
       JOIN notifications n ON n.id = d.notification_id JOIN users u ON u.id = n.user_id
       WHERE d.state IN ('PENDING','FAILED') AND d.attempt < d.max_attempts LIMIT 20`,
    );
    let sent = 0;
    let failed = 0;
    for (const row of due) {
      const r = await sendBrevoEmail(env, db, { to: row.email, subject: row.title, text: row.body });
      if (r.sent) {
        await d1Run(db, `UPDATE notification_deliveries SET state = 'SENT', error = NULL WHERE id = ?`, [row.id]);
        sent += 1;
      } else {
        await d1Run(db, `UPDATE notification_deliveries SET state = 'FAILED', attempt = attempt + 1, error = ? WHERE id = ?`, [String(r.reason).slice(0, 200), row.id]);
        failed += 1;
      }
    }
    return json({ checked: due.length, sent, failed, deferred: 0 });
  }

  return null;
}

/**
 * Full architecture verification suite covering:
 * - All 17/17 distinct v1.0.0 project specs & registry integrity
 * - Public GitHub Pages catalogue/ outputs (HTML, 17 detail pages, 34 agent context exports, feeds, A11y/XSS)
 * - GitHub org & repo standards files
 * - Cloudflare Worker parity routes: public feeds, merge-eligibility (AI_ADVISORY never approves!),
 *   and passwordless magic-link round-trip + replay rejection (using in-memory node:sqlite D1 shim)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openSqliteDb } from '../src/core/db.js';
import { runMigrations } from '../src/core/migrate.js';
import { loadRegistry, validateRegistry, resolveSafeSpecPath, syncRegistryToDb } from '../src/core/registry.js';
import worker from '../cloudflare/index.js';

const root = path.resolve(import.meta.dirname, '..');

function makeD1Shim(sqlite) {
  return {
    prepare(sql) {
      let args = [];
      return {
        bind(...vals) { args = vals; return this; },
        async first() { return sqlite.get(sql, args) ?? null; },
        async all() { return { results: sqlite.all(sql, args) }; },
        async run() {
          const info = sqlite.run(sql, args);
          return { success: true, meta: { changes: Number(info.changes ?? 0) } };
        },
      };
    },
    async batch(stmts) {
      // Execute sequentially inside an atomic SQLite transaction
      const results = [];
      sqlite.raw.exec('BEGIN');
      try {
        for (const s of stmts) results.push(await s.run());
        sqlite.raw.exec('COMMIT');
      } catch (err) {
        sqlite.raw.exec('ROLLBACK');
        throw err;
      }
      return results;
    },
  };
}

function makeEnv(sqlite) {
  return {
    DB: makeD1Shim(sqlite),
    SESSION_SECRET: 'test-session-secret-0123456789abcdef',
    EMAIL_PROVIDER: 'none',
    UPLOADS_ENABLED: 'false',
    AI_ENABLED: 'false',
    NODE_ENV: 'test',
    ASSETS: { fetch: async () => new Response('asset', { status: 200 }) },
  };
}

test('all 17 projects have distinct v1.0.0 specs and valid registry entries', () => {
  const { data } = loadRegistry(path.join(root, 'registry', 'projects.json'));
  const check = validateRegistry(data);
  assert.equal(check.valid, true, check.errors.join('; '));
  assert.equal(data.projects.length, 17);
  const seenSpecs = new Set();
  for (const p of data.projects) {
    assert.equal(p.spec_version, '1.0.0', `${p.id} spec_version must be 1.0.0`);
    assert.notEqual(p.spec_path, 'specs/TEMPLATE.md', `${p.id} must not use TEMPLATE.md`);
    assert.equal(seenSpecs.has(p.spec_path), false, `duplicate spec_path ${p.spec_path}`);
    seenSpecs.add(p.spec_path);
    const abs = resolveSafeSpecPath(root, p.spec_path);
    const content = fs.readFileSync(abs, 'utf8');
    assert.ok(content.length > 800, `${p.id} spec should be substantive`);
    assert.match(content, /Safety Mandate:/);
    assert.match(content, /Milestones/);
  }
  // Confirm Silent Infrastructure Detector and SADAK EYE remain strictly distinct
  const sid = fs.readFileSync(path.join(root, 'specs', 'silent-infrastructure-detector.md'), 'utf8');
  const sadak = fs.readFileSync(path.join(root, 'specs', 'sadak-eye.md'), 'utf8');
  assert.match(sid, /SADAK EYE/);
  assert.match(sadak, /Silent Infrastructure Detector/);
  assert.match(sadak, /repair verification/i);
});

test('public GitHub Pages catalogue and GitHub org/repo standards are complete and safe', () => {
  const required = [
    'README.md',
    'SECURITY.md',
    'CODE_OF_CONDUCT.md',
    'CONTRIBUTING.md',
    'LICENSE',
    '.github/CODEOWNERS',
    '.github/ISSUE_TEMPLATE/task.md',
    '.github/ISSUE_TEMPLATE/bug_report.md',
    '.github/ISSUE_TEMPLATE/proposal.md',
    '.github/pull_request_template.md',
    'org-profile/profile/README.md',
    'docs/FOUR_LAYER_ARCHITECTURE.md',
    'docs/API_REFERENCE.md',
    'docs/GITHUB_ORG_AND_REPO_STANDARDS.md',
    'catalogue/index.html',
    'catalogue/roadmap.html',
    'catalogue/projects.json',
    'catalogue/feed.json',
    'catalogue/styles.css',
    'catalogue/catalogue.js',
  ];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(root, rel)), `Missing required file: ${rel}`);
  }
  const catJson = JSON.parse(fs.readFileSync(path.join(root, 'catalogue', 'projects.json'), 'utf8'));
  assert.equal(catJson.total, 17);
  for (const p of catJson.projects) {
    assert.ok(fs.existsSync(path.join(root, 'catalogue', p.detail_page)), `Missing ${p.detail_page}`);
    assert.ok(fs.existsSync(path.join(root, 'catalogue', p.context_md)), `Missing ${p.context_md}`);
    assert.ok(fs.existsSync(path.join(root, 'catalogue', p.context_json)), `Missing ${p.context_json}`);
    const ctx = JSON.parse(fs.readFileSync(path.join(root, 'catalogue', p.context_json), 'utf8'));
    assert.equal(ctx.manifest.allowlisted_only, true);
    assert.equal(ctx.manifest.contains_secrets, false);
    assert.equal(ctx.manifest.contains_private_data, false);
  }
  // Static A11y & XSS checks on generated catalogue HTML
  const idxHtml = fs.readFileSync(path.join(root, 'catalogue', 'index.html'), 'utf8');
  assert.match(idxHtml, /<html lang="en">/);
  assert.match(idxHtml, /class="skip"/);
  assert.match(idxHtml, /aria-live="polite"/);
  assert.equal(/<script>(?!$)/.test(idxHtml), false, 'No inline script blocks');
  assert.equal(/on(click|error|load)=/i.test(idxHtml), false, 'No inline event handlers');
  const rootReadme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.match(rootReadme, /```mermaid/);
});

test('Worker public feeds, merge-eligibility safeguards, and AI_ADVISORY rejection work end-to-end', async () => {
  const sqlite = openSqliteDb(':memory:');
  try {
    runMigrations(sqlite, path.join(root, 'db', 'migrations'));
    syncRegistryToDb(sqlite, path.join(root, 'registry', 'projects.json'), root);
    const env = makeEnv(sqlite);

    // Public JSON feeds
    const catRes = await worker.fetch(new Request('https://example.test/api/public/catalogue.json'), env);
    assert.equal(catRes.status, 200);
    const cat = await catRes.json();
    assert.equal(cat.total, 17);

    const rmRes = await worker.fetch(new Request('https://example.test/api/public/roadmap.json'), env);
    assert.equal(rmRes.status, 200);
    assert.equal((await rmRes.json()).total, 17);

    const actRes = await worker.fetch(new Request('https://example.test/api/public/activity.json'), env);
    assert.equal(actRes.status, 200);
    const act = await actRes.json();
    assert.equal(act.zeroFabricatedActivity, true);
    assert.equal(act.count, 0);

    // Seed PR + users for merge-eligibility check
    sqlite.run(`INSERT INTO users (id, email, password_hash, email_verified, account_state) VALUES ('usr_1', 'a@example.test', 'x', 1, 'ACTIVE')`);
    sqlite.run(`INSERT INTO users (id, email, password_hash, email_verified, account_state) VALUES ('usr_2', 'b@example.test', 'x', 1, 'ACTIVE')`);
    sqlite.run(`INSERT INTO issues (id, project_id, title, problem_statement, status, created_by) VALUES ('iss_1', 'reality-check', 'Align frames', 'Need homography alignment', 'OPEN', 'usr_1')`);
    sqlite.run(`INSERT INTO pull_requests (id, project_id, issue_id, title, branch, head_sha, state, author_id, changed_files_json) VALUES ('pr_1', 'reality-check', NULL, 'Add alignment', 'feat/align', 'sha_a', 'READY_FOR_REVIEW', 'usr_1', '["src/align.py"]')`);
    sqlite.run(`INSERT INTO pull_requests (id, project_id, issue_id, title, branch, head_sha, state, author_id, changed_files_json) VALUES ('pr_2', 'reality-check', 'iss_1', 'Touch align too', 'feat/align2', 'sha_b', 'READY_FOR_REVIEW', 'usr_2', '["src/align.py"]')`);
    sqlite.run(`INSERT INTO pull_request_reviews (id, pull_request_id, reviewer_id, verdict, summary, commit_sha) VALUES ('prv_ai', 'pr_1', NULL, 'AI_ADVISORY', 'Looks good to AI', 'sha_a')`);

    // 1. Missing linked issue + AI_ADVISORY only -> NOT eligible
    let res = await worker.fetch(new Request('https://example.test/api/projects/reality-check/prs/pr_1/merge-eligibility'), env);
    assert.equal(res.status, 200);
    let data = await res.json();
    assert.equal(data.eligible, false);
    assert.equal(data.checks.aiSatisfiesApproval, false);
    assert.ok(data.blockers.includes('MISSING_LINKED_ISSUE'));
    assert.ok(data.blockers.includes('HUMAN_APPROVAL_REQUIRED'));
    assert.equal(data.checks.fileOverlaps.length, 1);

    // 2. Link issue + add blocking DEPENDS_ON + human CHANGES_REQUESTED -> still blocked
    sqlite.run(`UPDATE pull_requests SET issue_id = 'iss_1' WHERE id = 'pr_1'`);
    sqlite.run(`INSERT INTO pull_request_dependencies (id, pull_request_id, depends_on_pr_id, relation) VALUES ('pd_1', 'pr_1', 'pr_2', 'DEPENDS_ON')`);
    sqlite.run(`INSERT INTO pull_request_reviews (id, pull_request_id, reviewer_id, verdict, summary, commit_sha) VALUES ('prv_h1', 'pr_1', 'usr_2', 'CHANGES_REQUESTED', 'Fix edge case', 'sha_a')`);
    res = await worker.fetch(new Request('https://example.test/api/projects/reality-check/prs/pr_1/merge-eligibility'), env);
    data = await res.json();
    assert.equal(data.eligible, false);
    assert.ok(data.blockers.includes('CHANGES_REQUESTED_UNRESOLVED'));
    assert.ok(data.blockers.includes('OPEN_PR_DEPENDENCIES'));

    // 3. Resolve blocker + fresh human APPROVE matching head_sha -> eligible!
    sqlite.run(`UPDATE pull_requests SET state = 'MERGED' WHERE id = 'pr_2'`);
    sqlite.run(`INSERT INTO pull_request_reviews (id, pull_request_id, reviewer_id, verdict, summary, commit_sha, created_at) VALUES ('prv_h2', 'pr_1', 'usr_2', 'APPROVE', 'Verified fix', 'sha_a', '2099-01-01T00:00:00.000Z')`);
    res = await worker.fetch(new Request('https://example.test/api/projects/reality-check/prs/pr_1/merge-eligibility'), env);
    data = await res.json();
    assert.equal(data.eligible, true);
    assert.deepEqual(data.blockers, []);
    assert.equal(data.checks.humanApprovals, 1);
  } finally {
    sqlite.close();
  }
});

test('Worker passwordless magic-link authenticates once, verifies email, and rejects replay', async () => {
  const sqlite = openSqliteDb(':memory:');
  try {
    runMigrations(sqlite, path.join(root, 'db', 'migrations'));
    const env = makeEnv(sqlite);
    sqlite.run(`INSERT INTO users (id, email, password_hash, email_verified, account_state) VALUES ('usr_ml', 'ml@example.test', 'pbkdf2:unused', 0, 'ACTIVE')`);

    // Request endpoint is non-enumerating and never leaks raw token
    const reqRes = await worker.fetch(new Request('https://example.test/api/auth/request-magic-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ml@example.test' }),
    }), env);
    assert.equal(reqRes.status, 200);
    const reqBody = await reqRes.json();
    assert.equal(reqBody.accepted, true);
    assert.equal('token' in reqBody, false);

    // Insert known raw token hash directly to verify redemption + replay rejection
    const { createHash } = await import('node:crypto');
    const raw = 'magic-token-test-0123456789abcdef';
    const hash = createHash('sha256').update(raw).digest('hex');
    const future = new Date(Date.now() + 600_000).toISOString();
    sqlite.run(`INSERT INTO magic_link_tokens (id, user_id, token_hash, expires_at) VALUES ('mlt_1', 'usr_ml', ?, ?)`, [hash, future]);

    const useRes = await worker.fetch(new Request('https://example.test/api/auth/magic-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: raw }),
    }), env);
    assert.equal(useRes.status, 200);
    const useBody = await useRes.json();
    assert.ok(useBody.token);
    assert.equal(useBody.user.email_verified, 1);

    // Replay MUST fail
    const replayRes = await worker.fetch(new Request('https://example.test/api/auth/magic-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: raw }),
    }), env);
    assert.equal(replayRes.status, 400);
    assert.equal((await replayRes.json()).error, 'TOKEN_INVALID_OR_EXPIRED');

    // Returned session token works on /api/me
    const meRes = await worker.fetch(new Request('https://example.test/api/me', {
      headers: { Authorization: `Bearer ${useBody.token}` },
    }), env);
    assert.equal(meRes.status, 200);
  } finally {
    sqlite.close();
  }
});

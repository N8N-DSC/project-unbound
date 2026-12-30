import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { findSecrets } from '../src/core/validation.js';
import { loadRegistry, resolveSafeSpecPath } from '../src/core/registry.js';

const root = path.resolve(import.meta.dirname, '..');
const detailPath = path.join(root, 'public', 'data', 'projects-detail.json');
const indexPath = path.join(root, 'public', 'index.html');
const rendererPath = path.join(root, 'public', 'project-detail.js');

test('projects-detail.json covers all 17 distinct projects with honest metadata and valid spec hashes', () => {
  const payload = JSON.parse(fs.readFileSync(detailPath, 'utf8'));
  const { data: reg } = loadRegistry(path.join(root, 'registry', 'projects.json'));

  assert.equal(payload.total, 17);
  assert.equal(payload.projects.length, 17);
  assert.equal(reg.projects.length, 17);

  const ids = new Set();
  const taglines = new Set();

  for (const p of payload.projects) {
    assert.ok(!ids.has(p.id), `duplicate project id: ${p.id}`);
    ids.add(p.id);

    assert.ok(p.tagline && p.tagline.length > 10, `${p.id} missing tagline`);
    assert.ok(!taglines.has(p.tagline), `duplicate tagline on ${p.id}`);
    taglines.add(p.tagline);

    assert.ok(p.problemStatement && p.problemStatement.length > 20, `${p.id} missing problemStatement`);
    assert.ok(p.proposedSolution && p.proposedSolution.length > 20, `${p.id} missing proposedSolution`);
    assert.ok(Array.isArray(p.targetUsers) && p.targetUsers.length > 0, `${p.id} missing targetUsers`);
    assert.ok(Array.isArray(p.capabilities) && p.capabilities.length > 0, `${p.id} missing capabilities`);

    // Must never mislabel planned capabilities or proposed architecture as implemented
    for (const c of p.capabilities) {
      assert.equal(c.state, 'Planned', `${p.id} capability "${c.name}" should be Planned`);
    }
    assert.equal(p.architecture?.status, 'Proposed', `${p.id} architecture must be marked Proposed`);
    assert.equal(p.intelligence?.securityReviewStatus, 'Not yet reviewed', `${p.id} security review must be honest`);

    // Zero fabricated milestone dates
    assert.ok(Array.isArray(p.milestones) && p.milestones.length > 0, `${p.id} missing milestones`);
    for (const m of p.milestones) {
      assert.equal(m.startDate, null, `${p.id} milestone "${m.title}" must not invent startDate`);
      assert.equal(m.targetDate, null, `${p.id} milestone "${m.title}" must not invent targetDate`);
    }

    // Spec SHA-256 matches actual spec markdown file on disk
    const absSpec = resolveSafeSpecPath(root, p.links.specPath);
    const actualHash = createHash('sha256').update(fs.readFileSync(absSpec, 'utf8')).digest('hex');
    assert.equal(p.specSha256, actualHash, `${p.id} specSha256 mismatch`);
  }

  // Zero secret patterns in exported public data
  assert.deepEqual(findSecrets(fs.readFileSync(detailPath, 'utf8')), []);
});

test('index.html exposes catalogue filter controls, Grid/List toggle, and reusable project detail section', () => {
  const html = fs.readFileSync(indexPath, 'utf8');
  for (const id of ['search-input', 'category-filter', 'tech-filter', 'risk-filter', 'status-filter', 'opp-filter', 'sort-filter', 'view-project-detail', 'project-detail-host']) {
    assert.ok(html.includes(`id="${id}"`), `index.html missing #${id}`);
  }
  assert.ok(html.includes('data-cat-view="grid"'), 'missing grid toggle');
  assert.ok(html.includes('data-cat-view="list"'), 'missing list toggle');
  assert.ok(html.includes('class="auth-mini-tabs" id="auth-extra-tabs"'), 'auth tabs (including Register) must be visible by default');
  assert.ok(html.includes('data-auth-tab="login">Sign In<'), 'Sign In tab should be first/default');
  assert.ok(html.includes('data-auth-tab="register"'), 'Register tab missing from auth modal');
  assert.ok(html.includes('class="btn-github full hidden" id="auth-github-btn"'), 'GitHub link button must stay hidden when signed out');
  const appJs = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
  assert.ok(!appJs.includes("auth-extra-tabs')?.classList.toggle('hidden', mode === 'magic')"), 'auth tabs must not be hidden in magic mode');
  assert.ok(appJs.includes('if (state.me) {'), 'openAuthModal must redirect signed-in users to portal');
});

test('project-detail.js defines all 8 required tabs, 9 doc categories, and CSP-safe event wiring', () => {
  const src = fs.readFileSync(rendererPath, 'utf8');

  for (const tab of ['overview', 'roadmap', 'tasks', 'team', 'research', 'discussions', 'docs', 'activity']) {
    assert.ok(src.includes(`['${tab}',`), `missing tab definition: ${tab}`);
  }
  for (const cat of ['overview', 'requirements', 'architecture', 'data', 'security', 'testing', 'repo', 'activation', 'export']) {
    assert.ok(src.includes(`['${cat}',`), `missing doc category: ${cat}`);
  }
  for (const action of ['pd-follow', 'pd-share', 'pd-join', 'pd-exp-md', 'pd-exp-json']) {
    assert.ok(src.includes(`id="${action}"`), `missing action control: #${action}`);
  }

  // Strict CSP safety: no inline HTML event attributes, no external script imports
  assert.ok(!/\sonclick\s*=\s*["']/i.test(src), 'project-detail.js must not emit inline HTML onclick=');
  assert.ok(!/https?:\/\/[^\s'"]+\.js/i.test(src), 'project-detail.js must not reference external JS URLs');
  assert.deepEqual(findSecrets(src), []);
});

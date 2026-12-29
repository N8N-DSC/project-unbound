import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadRegistry } from '../src/core/registry.js';
import { findSecrets } from '../src/core/validation.js';

const root = path.resolve(import.meta.dirname, '..');
const profileDir = path.join(root, 'org-profile', 'profile');
const readmePath = path.join(profileDir, 'README.md');

test('org-profile README references valid local SVG assets and verified repository files', () => {
  const md = fs.readFileSync(readmePath, 'utf8');

  // Must not contain old broken domain or unsafe HTML/scripts
  assert.ok(!md.includes('n8n-dsc-netlify.app'), 'old broken domain must not appear');
  assert.ok(md.includes('https://n8n-ds-community.netlify.app/'), 'real community URL missing');
  assert.ok(md.includes('https://project-unbound.project-unbound.workers.dev'), 'live platform URL missing');
  assert.ok(!/<script\b|<style\b|javascript:/i.test(md), 'unsupported HTML/script found');

  // Every relative ./assets/... reference must exist and be clean SVG without scripts/foreignObject
  const assetRefs = [...md.matchAll(/\.\/assets\/([a-z0-9._-]+)/gi)].map((m) => m[1]);
  assert.ok(assetRefs.length >= 3, 'expected banner + architecture + journey SVGs');
  for (const name of new Set(assetRefs)) {
    const abs = path.join(profileDir, 'assets', name);
    assert.ok(fs.existsSync(abs), `missing asset: ${name}`);
    const svg = fs.readFileSync(abs, 'utf8');
    assert.ok(svg.includes('<svg') && svg.includes('</svg>'), `invalid SVG: ${name}`);
    assert.ok(!/<script\b|<foreignObject\b|@import/i.test(svg), `unsafe SVG construct in ${name}`);
    assert.deepEqual(findSecrets(svg), [], `secret pattern in ${name}`);
  }

  // Every GitHub blob/tree link into N8N-DSC/project-unbound must exist on disk
  const ghLinks = [...md.matchAll(/https:\/\/github\.com\/N8N-DSC\/project-unbound\/(?:blob|tree)\/main\/([^\s)"'#]+)/g)].map((m) => m[1]);
  assert.ok(ghLinks.length >= 10, 'expected documentation links');
  for (const rel of new Set(ghLinks)) {
    assert.ok(fs.existsSync(path.join(root, rel)), `broken repo link target: ${rel}`);
  }

  assert.deepEqual(findSecrets(md), [], 'secret pattern in org-profile README');
});

test('org-profile README lists all 17 canonical projects with matching governance statuses', () => {
  const md = fs.readFileSync(readmePath, 'utf8');
  const { data: reg } = loadRegistry(path.join(root, 'registry', 'projects.json'));

  assert.equal(reg.projects.length, 17);
  for (const p of reg.projects) {
    assert.ok(md.includes(`**${p.name}**`), `missing project name: ${p.name}`);
    assert.ok(md.includes(`/#project/${p.id}`), `missing deep link for: ${p.id}`);
    assert.ok(md.includes(`\`${p.governance_status}\``), `missing governance status ${p.governance_status} for ${p.name}`);
  }
  assert.ok(md.includes('Gate 0 remains `OPEN`'), 'must state Gate 0 remains OPEN honestly');
  assert.ok(md.includes('0 of 17'), 'must state 0 of 17 repos provisioned honestly');
});

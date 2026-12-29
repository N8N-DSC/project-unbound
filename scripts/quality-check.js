/**
 * Zero-dependency automated engineering quality check for PROJECT: UNBOUND.
 * Checks syntax across src/ + scripts/ + public/app.js, canonical registry validity,
 * spec_path safety, and scans tracked code for accidental real secret patterns.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadRegistry, validateRegistry, resolveSafeSpecPath } from '../src/core/registry.js';
import { findSecrets } from '../src/core/validation.js';

const root = path.resolve(import.meta.dirname, '..');
const errors = [];

// 1. Registry + spec path checks
const { data } = loadRegistry(path.join(root, 'registry', 'projects.json'));
const regCheck = validateRegistry(data);
if (!regCheck.valid) errors.push(...regCheck.errors.map((e) => `REGISTRY: ${e}`));
for (const p of data.projects) {
  try {
    const abs = resolveSafeSpecPath(root, p.spec_path);
    if (!fs.existsSync(abs)) errors.push(`SPEC_MISSING: ${p.id} -> ${p.spec_path}`);
  } catch (err) {
    errors.push(`SPEC_PATH: ${p.id} -> ${err.message}`);
  }
}

// 2. JS syntax check across src/, cloudflare/, scripts/, public/app.js
const jsTargets = ['public/app.js', 'public/chord.js', 'public/hero-fx.js', 'public/project-detail.js'];
for (const dir of ['src/core', 'src/modules', 'src/api', 'cloudflare', 'scripts']) {
  for (const f of fs.readdirSync(path.join(root, dir))) {
    if (f.endsWith('.js')) jsTargets.push(path.join(dir, f));
  }
}
jsTargets.push('src/server.js');
for (const rel of jsTargets) {
  try {
    execFileSync(process.execPath, ['--check', path.join(root, rel)], { stdio: 'pipe' });
  } catch (err) {
    errors.push(`SYNTAX: ${rel} -> ${err.stderr?.toString() || err.message}`);
  }
}

// 3. Secret scan across runtime source code
for (const rel of jsTargets) {
  const hits = findSecrets(fs.readFileSync(path.join(root, rel), 'utf8'));
  if (hits.length) errors.push(`SECRET_DETECTED: ${rel} -> ${hits.join(', ')}`);
}

if (errors.length) {
  console.error('Quality check FAILED:\n' + errors.map((e) => ` - ${e}`).join('\n'));
  process.exit(1);
}
console.log(`Quality check PASSED: ${data.projects.length} projects, ${jsTargets.length} JS files syntax- & secret-checked.`);

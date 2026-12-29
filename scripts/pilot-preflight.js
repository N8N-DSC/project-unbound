/**
 * Phase 11 Controlled Internal Pilot Pre-Flight Check.
 * Read-only, zero-dependency, prints ZERO secret values.
 * Usage: node scripts/pilot-preflight.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { openSqliteDb } from '../src/core/db.js';
import { loadRegistry, validateRegistry } from '../src/core/registry.js';

const root = path.resolve(import.meta.dirname, '..');
const envPath = path.join(root, '.env');
const env = { ...process.env };
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !env[m[1]]) env[m[1]] = m[2];
  }
}

const checks = [];
const add = (status, item, detail) => checks.push({ status, item, detail });

// 1. Registry check
const { data } = loadRegistry(path.join(root, 'registry', 'projects.json'));
const reg = validateRegistry(data);
add(reg.valid ? 'PASS' : 'BLOCKED', 'Canonical Registry', reg.valid ? `${data.projects.length} projects valid (v${data.registry_version})` : reg.errors.join('; '));

// 2. Database & migrations check (read-only against local DB if present)
const dbPath = path.resolve(root, env.DATABASE_PATH ?? 'data/unbound.db');
if (fs.existsSync(dbPath)) {
  const db = openSqliteDb(dbPath);
  try {
    const integrity = db.get('PRAGMA integrity_check;')?.integrity_check;
    const migCount = db.get('SELECT COUNT(*) AS c FROM schema_migrations;')?.c ?? 0;
    add(integrity === 'ok' && migCount >= 4 ? 'PASS' : 'BLOCKED', 'SQLite DB & Migrations', `integrity=${integrity}, migrations=${migCount}`);
  } finally {
    db.close();
  }
} else {
  add('WARN', 'SQLite DB', 'No local DB file yet — run npm run seed first');
}

// 3. Env & security posture (never prints secret values)
add(env.SESSION_SECRET && env.SESSION_SECRET.length >= 32 ? 'PASS' : 'BLOCKED', 'SESSION_SECRET', env.SESSION_SECRET ? `set (length=${env.SESSION_SECRET.length})` : 'missing');
add(env.NODE_ENV === 'production' ? 'PASS' : 'WARN', 'NODE_ENV', env.NODE_ENV || 'unset (devToken suppressed only when NODE_ENV=production)');
add(env.TRUST_PROXY === 'true' ? 'WARN' : 'PASS', 'TRUST_PROXY', env.TRUST_PROXY === 'true' ? 'true — ensure trusted reverse proxy!' : 'false (uses socket IP)');
add(env.EMAIL_PROVIDER && env.EMAIL_PROVIDER !== 'none' ? 'PASS' : 'WARN', 'EMAIL_PROVIDER', env.EMAIL_PROVIDER && env.EMAIL_PROVIDER !== 'none' ? env.EMAIL_PROVIDER : 'none (in-app deferred only; GAP-010)');
add(env.GITHUB_APP_ID && env.GITHUB_APP_INSTALLATION_ID ? 'PASS' : 'WARN', 'GitHub App IDs', env.GITHUB_APP_ID && env.GITHUB_APP_INSTALLATION_ID ? 'configured' : 'missing');
const resolvedKey = env.GITHUB_APP_PRIVATE_KEY_PATH ? path.resolve(root, env.GITHUB_APP_PRIVATE_KEY_PATH) : '';
const keyOutsideRepo = Boolean(resolvedKey) && path.relative(root, resolvedKey).startsWith('..');
let keyExists = 'unchecked';
if (resolvedKey) {
  try { keyExists = fs.existsSync(resolvedKey) ? 'exists' : 'missing'; } catch { keyExists = 'unreadable'; }
}
add(keyOutsideRepo && keyExists === 'exists' ? 'PASS' : 'WARN', 'Private Key File', resolvedKey ? `${keyOutsideRepo ? 'outside repo' : 'INSIDE repo'}, file=${keyExists} (offline backup NOT verifiable by script)` : 'unset');
add(env.GITHUB_OAUTH_CLIENT_ID && env.GITHUB_OAUTH_CLIENT_SECRET ? 'PASS' : 'WARN', 'GitHub OAuth', env.GITHUB_OAUTH_CLIENT_ID && env.GITHUB_OAUTH_CLIENT_SECRET ? 'configured' : 'not configured (optional until hosted callback exists)');

// 4. Pilot manual human gates reminder
add('MANUAL_GATE', 'Gate 0 Human Sign-Off', 'Confirm 2FA + offline .pem backup, named owners (GAP-004), DPDP review (GAP-005), license/DCO (GAP-006), AV policy (GAP-009)');

console.log('\nPROJECT: UNBOUND — Phase 11 Pilot Pre-Flight\n');
for (const c of checks) {
  console.log(`[${c.status.padEnd(11)}] ${c.item.padEnd(24)} ${c.detail}`);
}
const blocked = checks.filter((c) => c.status === 'BLOCKED').length;
console.log(`\nSummary: ${blocked} technical BLOCKER(s), ${checks.filter((c) => c.status === 'WARN').length} warning(s), 1 manual Gate 0 sign-off.`);
console.log('Note: Automated preflight checks configuration only — it does NOT verify offline backups, live email delivery, or Gate 0 human sign-offs.\n');
process.exit(blocked > 0 ? 1 : 0);

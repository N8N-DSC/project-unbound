import fs from 'node:fs';
import path from 'node:path';
import { openSqliteDb } from '../src/core/db.js';

const root = path.resolve(import.meta.dirname, '..');
const migDir = path.join(root, 'db', 'migrations');
const files = fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort();
const schemaParts = files.map((f) => `-- ${f}\n${fs.readFileSync(path.join(migDir, f), 'utf8').replace(/^PRAGMA\s+foreign_keys\s*=\s*ON;\s*$/gim, '')}`);
fs.writeFileSync(path.join(root, 'cloudflare', 'schema-d1.sql'), schemaParts.join('\n\n'));

const dbPath = path.resolve(root, process.argv[2] ?? 'data/unbound-pilot.db');
const db = openSqliteDb(dbPath);
const tables = [
  'schema_migrations', 'projects', 'project_spec_versions', 'project_modules',
  'users', 'contributor_profiles', 'project_memberships', 'project_role_grants',
  'issues', 'issue_claims', 'architecture_decisions', 'contributions',
  'project_showcase', 'community_proposals', 'proposal_votes', 'webhook_deliveries',
];
const sqlVal = (v) => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  return `'${String(v).replaceAll("'", "''")}'`;
};
const out = [];
const counts = {};
for (const t of tables) {
  const rows = db.all(`SELECT * FROM ${t}`);
  counts[t] = rows.length;
  for (const r of rows) {
    const cols = Object.keys(r);
    out.push(`INSERT OR IGNORE INTO ${t} (${cols.join(', ')}) VALUES (${cols.map((c) => sqlVal(r[c])).join(', ')});`);
  }
}
fs.writeFileSync(path.join(root, 'cloudflare', 'seed-d1.sql'), `${out.join('\n')}\n`);
db.close();
console.log(JSON.stringify({ migrationsBundled: files.length, counts }, null, 2));

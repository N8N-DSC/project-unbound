import path from 'node:path';
import { openSqliteDb } from '../src/core/db.js';
import { runMigrations } from '../src/core/migrate.js';
import { syncRegistryToDb } from '../src/core/registry.js';
import { buildContextExport } from '../src/modules/context-export.js';

const [projectId = 'fine-print-assassin', format = 'MARKDOWN'] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, '..');
const db = openSqliteDb(':memory:');
runMigrations(db, path.join(root, 'db', 'migrations'));
syncRegistryToDb(db, path.join(root, 'registry', 'projects.json'), root);
const out = buildContextExport(db, { projectId, rootDir: root, format: format.toUpperCase() });
console.log(out.content);
db.close();

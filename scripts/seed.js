import path from 'node:path';
import { openSqliteDb } from '../src/core/db.js';
import { runMigrations } from '../src/core/migrate.js';
import { syncRegistryToDb } from '../src/core/registry.js';

const root = path.resolve(import.meta.dirname, '..');
const dbPath = path.resolve(root, process.env.DATABASE_PATH ?? 'data/unbound.db');
const db = openSqliteDb(dbPath);
const applied = runMigrations(db, path.join(root, 'db', 'migrations'));
const sync = syncRegistryToDb(db, path.join(root, 'registry', 'projects.json'), root);
console.log(`Seed complete. Migrations applied: ${applied.length}. Projects synced: ${sync.count} (v${sync.registryVersion}).`);
db.close();

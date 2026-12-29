/**
 * CLI wrapper to create a verified SQLite VACUUM INTO snapshot + SHA-256 manifest.
 * Usage: node --env-file-if-exists=.env scripts/backup-db.js [backup-dir]
 */
import path from 'node:path';
import { openSqliteDb } from '../src/core/db.js';
import { createBackup } from '../src/modules/backup.js';

const root = path.resolve(import.meta.dirname, '..');
const dbPath = path.resolve(root, process.env.DATABASE_PATH ?? 'data/unbound.db');
const backupDir = path.resolve(root, process.argv[2] ?? process.env.BACKUP_DIR ?? 'backups');

const db = openSqliteDb(dbPath);
try {
  const result = createBackup(db, backupDir);
  console.log(JSON.stringify(result, null, 2));
} finally {
  db.close();
}

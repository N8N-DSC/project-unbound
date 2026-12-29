import fs from 'node:fs';
import path from 'node:path';
import { AppError, sha256Hex } from './errors.js';

export function runMigrations(db, migrationsDir) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    checksum TEXT NOT NULL,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );`);

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const applied = [];
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const checksum = sha256Hex(sql);
    const existing = db.get('SELECT version, checksum FROM schema_migrations WHERE version = ?', [file]);
    if (existing) {
      if (existing.checksum !== checksum) {
        throw new AppError(500, 'MIGRATION_CHECKSUM_MISMATCH', `Migration ${file} changed after being applied.`);
      }
      continue;
    }
    db.transaction(() => {
      db.exec(sql);
      db.run('INSERT INTO schema_migrations (version, checksum) VALUES (?, ?)', [file, checksum]);
    });
    applied.push(file);
  }
  return applied;
}

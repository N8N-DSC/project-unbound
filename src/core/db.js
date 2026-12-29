import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Single authoritative DB model for the hardening stage: Node.js 24 + SQLite (node:sqlite).
 * See docs/ARCHITECTURE_DECISIONS.md (ADR-0001). Do NOT add a competing async D1 wrapper
 * until an explicit migration converts every domain module to async/batch semantics.
 */
export function openSqliteDb(dbPath = ':memory:') {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const raw = new DatabaseSync(dbPath);
  raw.exec('PRAGMA foreign_keys = ON;');
  raw.exec('PRAGMA busy_timeout = 5000;');
  if (dbPath !== ':memory:') raw.exec('PRAGMA journal_mode = WAL;');

  return {
    dialect: 'sqlite',
    path: dbPath,
    raw,
    exec(sql) {
      raw.exec(sql);
    },
    get(sql, params = []) {
      return raw.prepare(sql).get(...params) ?? null;
    },
    all(sql, params = []) {
      return raw.prepare(sql).all(...params);
    },
    run(sql, params = []) {
      const info = raw.prepare(sql).run(...params);
      return { changes: Number(info.changes ?? 0), lastInsertRowid: info.lastInsertRowid };
    },
    transaction(fn) {
      // BEGIN IMMEDIATE prevents concurrent writer upgrade deadlocks on atomic claims.
      raw.exec('BEGIN IMMEDIATE;');
      try {
        const result = fn();
        raw.exec('COMMIT;');
        return result;
      } catch (err) {
        try {
          raw.exec('ROLLBACK;');
        } catch {
          // ignore secondary rollback failure
        }
        throw err;
      }
    },
    close() {
      raw.close();
    },
  };
}

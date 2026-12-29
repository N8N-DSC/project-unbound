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

  let txDepth = 0;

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
      // BEGIN IMMEDIATE at depth 0; SAVEPOINT lets composable domain helpers nest safely.
      if (txDepth === 0) {
        raw.exec('BEGIN IMMEDIATE;');
        txDepth = 1;
        try {
          const result = fn();
          raw.exec('COMMIT;');
          return result;
        } catch (err) {
          try { raw.exec('ROLLBACK;'); } catch { /* ignore */ }
          throw err;
        } finally {
          txDepth = 0;
        }
      }
      const sp = `sp_${txDepth}`;
      txDepth += 1;
      raw.exec(`SAVEPOINT ${sp};`);
      try {
        const result = fn();
        raw.exec(`RELEASE SAVEPOINT ${sp};`);
        return result;
      } catch (err) {
        try {
          raw.exec(`ROLLBACK TO SAVEPOINT ${sp};`);
          raw.exec(`RELEASE SAVEPOINT ${sp};`);
        } catch { /* ignore */ }
        throw err;
      } finally {
        txDepth -= 1;
      }
    },
    close() {
      raw.close();
    },
  };
}

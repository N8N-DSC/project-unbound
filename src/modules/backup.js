import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { AppError, nowIso } from '../core/errors.js';

function hashFileStream(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.allocUnsafe(64 * 1024);
  try {
    let bytesRead;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(bytesRead === buf.length ? buf : buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

/**
 * Creates a consistent SQLite backup using VACUUM INTO and records a streaming SHA-256 manifest.
 */
export function createBackup(db, backupDir) {
  if (db.path === ':memory:') {
    throw new AppError(400, 'IN_MEMORY_DB', 'Snapshot backup requires a file-backed SQLite database.');
  }
  const resolvedDir = path.resolve(backupDir);
  fs.mkdirSync(resolvedDir, { recursive: true });
  const stamp = nowIso().replace(/[:.]/g, '-');
  const filename = `unbound-${stamp}.db`;
  const backupFile = path.resolve(resolvedDir, filename);
  if (!backupFile.startsWith(resolvedDir + path.sep)) {
    throw new AppError(400, 'INVALID_BACKUP_PATH', 'Backup destination escaped backupDir.');
  }
  const escaped = backupFile.replaceAll("'", "''");
  db.exec(`VACUUM INTO '${escaped}';`);
  const digest = hashFileStream(backupFile);
  const manifest = { file: filename, sha256: digest, createdAt: nowIso() };
  fs.writeFileSync(`${backupFile}.manifest.json`, JSON.stringify(manifest, null, 2));
  return { backupFile, manifest };
}

/**
 * Verifies backup checksum, restores into a staging file, runs integrity_check,
 * and ONLY renames into `restorePath` once verified (never leaves a corrupt target).
 */
export function restoreAndVerifyBackup(backupFile, restorePath) {
  const manifestPath = `${backupFile}.manifest.json`;
  if (!fs.existsSync(backupFile) || !fs.existsSync(manifestPath)) {
    throw new AppError(404, 'BACKUP_NOT_FOUND', 'Backup file or manifest missing.');
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const actualHash = hashFileStream(backupFile);
  if (actualHash !== manifest.sha256) {
    throw new AppError(422, 'BACKUP_CORRUPTED', 'Backup SHA-256 checksum mismatch.');
  }
  const targetDir = path.dirname(path.resolve(restorePath));
  fs.mkdirSync(targetDir, { recursive: true });
  const stagePath = `${restorePath}.staging-${process.pid}`;
  fs.copyFileSync(backupFile, stagePath);
  let restored;
  try {
    restored = new DatabaseSync(stagePath);
    const check = restored.prepare('PRAGMA integrity_check;').get();
    const ok = check?.integrity_check === 'ok';
    const projectsCount = restored.prepare('SELECT COUNT(*) AS cnt FROM projects;').get().cnt;
    restored.close();
    restored = null;
    if (!ok) {
      fs.unlinkSync(stagePath);
      throw new AppError(500, 'RESTORE_INTEGRITY_FAILED', 'SQLite integrity_check failed.');
    }
    fs.renameSync(stagePath, restorePath);
    return { verified: true, integrity: 'ok', projectsCount, sha256: actualHash, restorePath };
  } catch (err) {
    if (restored) {
      try { restored.close(); } catch { /* ignore */ }
    }
    if (fs.existsSync(stagePath)) {
      try { fs.unlinkSync(stagePath); } catch { /* ignore */ }
    }
    throw err;
  }
}

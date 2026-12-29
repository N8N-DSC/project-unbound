/**
 * CLI wrapper to verify SHA-256, stage, run integrity_check, and atomically restore a backup.
 * Usage: node scripts/restore-db.js <backup-file.db> <target-restore-path.db>
 */
import path from 'node:path';
import { restoreAndVerifyBackup } from '../src/modules/backup.js';

const [, , backupArg, targetArg] = process.argv;
if (!backupArg || !targetArg) {
  console.error('Usage: node scripts/restore-db.js <backup-file.db> <target-restore-path.db>');
  process.exit(1);
}
const result = restoreAndVerifyBackup(path.resolve(backupArg), path.resolve(targetArg));
console.log(JSON.stringify(result, null, 2));

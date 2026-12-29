/**
 * Standalone idempotent maintenance runner for PROJECT: UNBOUND.
 * Schedule via Windows Task Scheduler, cron, or CI so critical maintenance
 * never depends solely on an in-process setInterval timer.
 *
 * Usage: node scripts/run-maintenance.js
 */
import path from 'node:path';
import { openSqliteDb } from '../src/core/db.js';
import { runMigrations } from '../src/core/migrate.js';
import { runAllScheduledMaintenance } from '../src/modules/phase9-ops.js';
import { createEmailAdapter, createNotificationDeliveryFn } from '../src/modules/email.js';

const root = path.resolve(import.meta.dirname, '..');
const dbPath = path.resolve(root, process.env.DATABASE_PATH ?? 'data/unbound.db');
const db = openSqliteDb(dbPath);
try {
  runMigrations(db, path.join(root, 'db', 'migrations'));
  const emailAdapter = createEmailAdapter(process.env);
  const summary = await runAllScheduledMaintenance(db, { deliveryFn: createNotificationDeliveryFn(db, emailAdapter) });
  console.log(JSON.stringify(summary, null, 2));
} finally {
  db.close();
}

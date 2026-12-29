import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { openSqliteDb } from './core/db.js';
import { runMigrations } from './core/migrate.js';
import { syncRegistryToDb } from './core/registry.js';
import { runAllScheduledMaintenance } from './modules/phase9-ops.js';
import { createEmailAdapter, createNotificationDeliveryFn } from './modules/email.js';
import { createApiHandler, resolveRootDir, SECURITY_HEADERS } from './api/router.js';

const ROOT = resolveRootDir();
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '127.0.0.1';
const DB_PATH = path.resolve(ROOT, process.env.DATABASE_PATH ?? 'data/unbound.db');
const IS_PROD = process.env.NODE_ENV === 'production';

if (IS_PROD && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  console.error('FATAL: SESSION_SECRET (>=32 chars) must be set in production.');
  process.exit(1);
}
const SESSION_SECRET = process.env.SESSION_SECRET ?? crypto.randomBytes(32).toString('hex');
if (!process.env.SESSION_SECRET) {
  console.warn('WARN: Using ephemeral dev SESSION_SECRET; sessions will reset on restart.');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8',
};

function maxStreamBytesFor(pathname) {
  const lower = pathname.toLowerCase();
  if (lower.startsWith('/api/webhooks/')) return 2 * 1024 * 1024;
  if (/^\/api\/projects\/[^/]+\/uploads$/.test(lower)) return 14 * 1024 * 1024;
  return 256_000;
}

const db = openSqliteDb(DB_PATH);
runMigrations(db, path.join(ROOT, 'db', 'migrations'));
syncRegistryToDb(db, path.join(ROOT, 'registry', 'projects.json'), ROOT);

const emailAdapter = createEmailAdapter(process.env);
const emailDeliveryFn = createNotificationDeliveryFn(db, emailAdapter);

const handleApi = createApiHandler({
  db,
  rootDir: ROOT,
  config: { ...process.env, SESSION_SECRET },
});

// Persistent, idempotent maintenance loop backed by `scheduled_runs` table.
// Also runnable externally via `node scripts/run-maintenance.js` (cron / Task Scheduler).
let dispatching = false;
const dispatchTimer = setInterval(async () => {
  if (dispatching) return;
  dispatching = true;
  try {
    await runAllScheduledMaintenance(db, { deliveryFn: emailDeliveryFn });
  } catch (err) {
    console.error('Maintenance error:', err.message);
  } finally {
    dispatching = false;
  }
}, 60_000);
dispatchTimer.unref();

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url ?? '/', `http://${HOST}:${PORT}`);
    if (reqUrl.pathname.toLowerCase().startsWith('/api/')) {
      const limit = maxStreamBytesFor(reqUrl.pathname);
      let totalBytes = 0;
      const chunks = [];
      let tooLarge = false;
      if (!['GET', 'HEAD'].includes(req.method)) {
        for await (const chunk of req) {
          totalBytes += chunk.length;
          if (totalBytes > limit) {
            tooLarge = true;
            req.resume();
            break;
          }
          chunks.push(chunk);
        }
      }
      if (tooLarge) {
        res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS });
        res.end(JSON.stringify({ error: 'PAYLOAD_TOO_LARGE', message: `Request exceeded ${limit} byte limit.` }));
        return;
      }
      const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
      const webReq = new Request(reqUrl.toString(), {
        method: req.method,
        headers: req.headers,
        body,
      });
      const webRes = await handleApi(webReq, { socketIp: req.socket?.remoteAddress ?? 'local' });
      res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
      const buf = Buffer.from(await webRes.arrayBuffer());
      res.end(buf);
      return;
    }

    // Safe static asset serving (path traversal guard + consistent security headers)
    let decoded;
    try {
      decoded = decodeURIComponent(reqUrl.pathname);
    } catch {
      res.writeHead(400, SECURITY_HEADERS);
      res.end('Bad Request');
      return;
    }
    const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
    const safePath = path.resolve(PUBLIC_DIR, rel);
    if (!safePath.startsWith(PUBLIC_DIR + path.sep) && safePath !== path.join(PUBLIC_DIR, 'index.html')) {
      res.writeHead(403, SECURITY_HEADERS);
      res.end('Forbidden');
      return;
    }
    const target = fs.existsSync(safePath) && fs.statSync(safePath).isFile()
      ? safePath
      : path.join(PUBLIC_DIR, 'index.html');
    const realPublic = fs.realpathSync(PUBLIC_DIR);
    const realTarget = fs.realpathSync(target);
    if (!realTarget.startsWith(realPublic + path.sep) && realTarget !== path.join(realPublic, 'index.html')) {
      res.writeHead(403, SECURITY_HEADERS);
      res.end('Forbidden');
      return;
    }
    const ext = path.extname(realTarget);
    res.writeHead(200, {
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      ...SECURITY_HEADERS,
    });
    fs.createReadStream(realTarget).pipe(res);
  } catch {
    res.writeHead(500, SECURITY_HEADERS);
    res.end('Internal Server Error');
  }
});

function shutdown() {
  clearInterval(dispatchTimer);
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, HOST, () => {
  console.log(`PROJECT: UNBOUND listening at http://${HOST}:${PORT} (node:sqlite, db: ${DB_PATH})`);
});

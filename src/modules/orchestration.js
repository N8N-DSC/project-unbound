import { AppError, newId, nowIso } from '../core/errors.js';
import { recordAudit } from '../core/audit.js';
import { sweepStaleClaims } from './collaboration.js';
import { expireStaleRoleGrants } from './governance.js';

export function enqueueJob(db, { command, idempotencyKey, payload, maxAttempts = 5 }) {
  const existing = db.get('SELECT * FROM automation_jobs WHERE idempotency_key = ?', [idempotencyKey]);
  if (existing) return { job: existing, deduplicated: true };
  const id = newId('job');
  const now = nowIso();
  db.run(
    `INSERT INTO automation_jobs (id, command, idempotency_key, payload_json, state, max_attempts, next_run_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'QUEUED', ?, ?, ?, ?)`,
    [id, command, idempotencyKey, JSON.stringify(payload), maxAttempts, now, now, now],
  );
  return { job: db.get('SELECT * FROM automation_jobs WHERE id = ?', [id]), deduplicated: false };
}

export function computeBackoffMs(attempts, baseMs = 500, capMs = 60_000, rng = Math.random) {
  const exp = Math.min(capMs, baseMs * 2 ** Math.max(0, attempts - 1));
  const jitter = Math.floor(rng() * exp * 0.25);
  return exp + jitter;
}

export function leaseNextJob(db, workerId, leaseDurationMs = 30_000) {
  return db.transaction(() => {
    const now = nowIso();
    db.run(
      `UPDATE automation_jobs
       SET state = 'DEAD_LETTER', lease_owner = NULL, lease_expires_at = NULL,
           last_error = COALESCE(last_error, 'Lease expired after max_attempts'), updated_at = ?
       WHERE state = 'LEASED' AND lease_expires_at <= ? AND attempts >= max_attempts`,
      [now, now],
    );
    const job = db.get(
      `SELECT * FROM automation_jobs
       WHERE ((state IN ('PENDING','QUEUED','RETRY_WAIT') AND next_run_at <= ?)
          OR (state = 'LEASED' AND lease_expires_at <= ?))
         AND attempts < max_attempts
       ORDER BY created_at ASC LIMIT 1`,
      [now, now],
    );
    if (!job) return null;
    const expires = new Date(Date.now() + leaseDurationMs).toISOString();
    const nextAttempt = job.attempts + 1;
    db.run(
      `UPDATE automation_jobs
       SET state = 'LEASED', lease_owner = ?, lease_expires_at = ?, attempts = ?, updated_at = ?
       WHERE id = ?`,
      [workerId, expires, nextAttempt, now, job.id],
    );
    const attemptId = newId('jat');
    db.run(
      `INSERT INTO automation_job_attempts (id, job_id, attempt_number, worker_id, status)
       VALUES (?, ?, ?, ?, 'STARTED')`,
      [attemptId, job.id, nextAttempt, workerId],
    );
    return { ...db.get('SELECT * FROM automation_jobs WHERE id = ?', [job.id]), attemptId };
  });
}

export function completeJob(db, { jobId, workerId, attemptId }) {
  const now = nowIso();
  return db.transaction(() => {
    const res = db.run(
      `UPDATE automation_jobs SET state = 'SUCCEEDED', lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
       WHERE id = ? AND state = 'LEASED' AND lease_owner = ?`,
      [now, jobId, workerId],
    );
    if (res.changes === 0) {
      return { completed: false, fencedOut: true };
    }
    if (attemptId) {
      db.run(`UPDATE automation_job_attempts SET status = 'SUCCEEDED', finished_at = ? WHERE id = ?`, [now, attemptId]);
    }
    return { completed: true, fencedOut: false };
  });
}

export function failJob(db, { jobId, workerId, attemptId, error, requiresApproval = false }) {
  const job = db.get('SELECT * FROM automation_jobs WHERE id = ?', [jobId]);
  if (!job) throw new AppError(404, 'JOB_NOT_FOUND', 'Job not found.');
  if (job.state !== 'LEASED' || (workerId && job.lease_owner !== workerId)) {
    return { jobId, fencedOut: true, state: job.state };
  }
  const now = nowIso();
  const msg = String(error?.message ?? error).slice(0, 500);
  let nextState;
  let nextRunAt = now;
  if (requiresApproval) {
    nextState = 'NEEDS_APPROVAL';
  } else if (job.attempts >= job.max_attempts) {
    nextState = 'DEAD_LETTER';
  } else {
    nextState = 'RETRY_WAIT';
    nextRunAt = new Date(Date.now() + computeBackoffMs(job.attempts)).toISOString();
  }
  db.transaction(() => {
    const res = db.run(
      `UPDATE automation_jobs
       SET state = ?, lease_owner = NULL, lease_expires_at = NULL, next_run_at = ?, last_error = ?, updated_at = ?
       WHERE id = ? AND state = 'LEASED' AND lease_owner = ?`,
      [nextState, nextRunAt, msg, now, jobId, job.lease_owner],
    );
    if (res.changes === 0) return;
    if (attemptId) {
      db.run(
        `UPDATE automation_job_attempts SET status = 'FAILED', error = ?, finished_at = ? WHERE id = ?`,
        [msg, now, attemptId],
      );
    }
  });
  return { jobId, fencedOut: false, state: nextState, nextRunAt, attempts: job.attempts };
}

export function drainOutbox(db, { limit = 50 } = {}) {
  const events = db.all(
    'SELECT * FROM outbox_events WHERE published = 0 ORDER BY created_at ASC LIMIT ?',
    [limit],
  );
  let dispatched = 0;
  for (const evt of events) {
    db.transaction(() => {
      enqueueJob(db, {
        command: `HandleEvent:${evt.event_type}`,
        idempotencyKey: `outbox:${evt.id}`,
        payload: { outboxId: evt.id, eventType: evt.event_type, aggregateType: evt.aggregate_type, aggregateId: evt.aggregate_id },
      });
      db.run('UPDATE outbox_events SET published = 1 WHERE id = ?', [evt.id]);
      dispatched += 1;
    });
  }
  return { dispatched };
}

/**
 * PH-02: Shared handler registry used identically by server.js and POST /api/admin/jobs/run.
 * Handlers are idempotent and only mark inbox_events.processed = 1 on success.
 */
const SUPPORTED_GITHUB_EVENTS = new Set(['ping', 'push', 'pull_request', 'issues', 'release', 'repository']);
const SUPPORTED_DOMAIN_EVENTS = new Set(['ContributorRegistered', 'ProjectJoined', 'IssueClaimed', 'IssueReleased']);

export function createDefaultJobHandlers(db) {
  function handleGithubEvent(payload, job) {
    const { deliveryId, eventType, action } = payload ?? {};
    if (!deliveryId || !eventType) {
      throw new AppError(400, 'INVALID_JOB_PAYLOAD', 'SyncGithub job missing deliveryId or eventType.');
    }
    if (!SUPPORTED_GITHUB_EVENTS.has(eventType)) {
      const err = new AppError(400, 'UNSUPPORTED_GITHUB_EVENT', `Unsupported GitHub webhook event: ${eventType}`);
      err.requiresApproval = true;
      throw err;
    }
    const inboxId = `github:${deliveryId}`;
    db.transaction(() => {
      const inbox = db.get('SELECT id, processed FROM inbox_events WHERE event_id = ?', [inboxId]);
      if (!inbox) {
        throw new AppError(404, 'INBOX_EVENT_MISSING', `Inbox event ${inboxId} not found.`);
      }
      if (inbox.processed === 1) return; // Idempotent retry
      db.run('UPDATE inbox_events SET processed = 1 WHERE id = ?', [inbox.id]);
      db.run(
        `UPDATE webhook_deliveries SET status = 'PROCESSED' WHERE provider = 'github' AND delivery_id = ?`,
        [deliveryId],
      );
      recordAudit(db, {
        actorId: job.lease_owner ?? 'worker',
        action: 'WEBHOOK_PROCESSED',
        resourceType: 'webhook',
        resourceId: deliveryId,
        newState: { eventType, action: action ?? null, jobId: job.id },
      });
    });
  }

  function handleDomainEvent(payload, job) {
    const { outboxId, eventType, aggregateType, aggregateId } = payload ?? {};
    if (!outboxId || !eventType || !SUPPORTED_DOMAIN_EVENTS.has(eventType)) {
      const err = new AppError(400, 'UNSUPPORTED_DOMAIN_EVENT', `Unsupported domain event: ${eventType}`);
      err.requiresApproval = true;
      throw err;
    }
    const marker = `job_outcome:${job.id}`;
    const already = db.get(`SELECT id FROM audit_events WHERE correlation_id = ? AND action = 'OUTBOX_EVENT_HANDLED'`, [marker]);
    if (already) return;
    recordAudit(db, {
      actorId: job.lease_owner ?? 'worker',
      action: 'OUTBOX_EVENT_HANDLED',
      resourceType: aggregateType ?? 'domain_event',
      resourceId: String(aggregateId ?? outboxId),
      correlationId: marker,
      newState: { eventType, outboxId },
    });
  }

  const handlers = {};
  for (const evt of SUPPORTED_GITHUB_EVENTS) handlers[`SyncGithub:${evt}`] = handleGithubEvent;
  for (const evt of SUPPORTED_DOMAIN_EVENTS) handlers[`HandleEvent:${evt}`] = handleDomainEvent;
  handlers['Maintenance:SweepStaleClaims'] = (payload) => sweepStaleClaims(db, payload ?? {});
  handlers['Maintenance:ExpireRoles'] = () => expireStaleRoleGrants(db);
  return handlers;
}

/**
 * PH-02: Executes queued/expired jobs using explicit handlers ONLY.
 * Jobs with NO registered handler are moved to NEEDS_APPROVAL — NEVER silently marked SUCCEEDED.
 */
export async function runJobBatch(db, { workerId = 'local-worker', handlers = {}, maxJobs = 20 } = {}) {
  let processed = 0;
  let succeeded = 0;
  let failed = 0;
  let rejectedNoHandler = 0;
  while (processed < maxJobs) {
    const leased = leaseNextJob(db, workerId);
    if (!leased) break;
    processed += 1;
    const handler = handlers[leased.command];
    if (typeof handler !== 'function') {
      failJob(db, {
        jobId: leased.id,
        workerId,
        attemptId: leased.attemptId,
        error: `NO_HANDLER_REGISTERED: ${leased.command}`,
        requiresApproval: true,
      });
      rejectedNoHandler += 1;
      continue;
    }
    try {
      await handler(JSON.parse(leased.payload_json), leased);
      completeJob(db, { jobId: leased.id, workerId, attemptId: leased.attemptId });
      succeeded += 1;
    } catch (err) {
      failJob(db, {
        jobId: leased.id,
        workerId,
        attemptId: leased.attemptId,
        error: err,
        requiresApproval: Boolean(err?.requiresApproval),
      });
      failed += 1;
    }
  }
  return { processed, succeeded, failed, rejectedNoHandler };
}

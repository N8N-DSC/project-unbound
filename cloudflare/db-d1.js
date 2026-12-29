import { newId, nowIso } from './crypto.js';

/**
 * Async D1 database primitives preserving atomicity, concurrency, and claim safeguards
 * without interactive BEGIN/SAVEPOINT (which Cloudflare D1 does not support).
 */

export async function d1Get(db, sql, params = []) {
  const row = await db.prepare(sql).bind(...params).first();
  return row ?? null;
}

export async function d1All(db, sql, params = []) {
  const res = await db.prepare(sql).bind(...params).all();
  return res?.results ?? [];
}

export async function d1Run(db, sql, params = []) {
  const res = await db.prepare(sql).bind(...params).run();
  return { changes: Number(res?.meta?.changes ?? 0), lastRowId: res?.meta?.last_row_id ?? null };
}

/**
 * Single atomic D1 SQLite rate-limit increment (no read-then-write race).
 */
export async function checkRateLimitD1(db, { key, max = 30, windowSeconds = 60 }) {
  const nowMs = Date.now();
  const windowMs = windowSeconds * 1000;
  const resetAtMs = Math.floor(nowMs / windowMs) * windowMs + windowMs;
  const row = await db
    .prepare(
      `INSERT INTO rate_limit_buckets (bucket_key, count, reset_at_ms)
       VALUES (?, 1, ?)
       ON CONFLICT(bucket_key) DO UPDATE SET
         count = CASE WHEN rate_limit_buckets.reset_at_ms <= ? THEN 1 ELSE rate_limit_buckets.count + 1 END,
         reset_at_ms = CASE WHEN rate_limit_buckets.reset_at_ms <= ? THEN ? ELSE rate_limit_buckets.reset_at_ms END
       RETURNING count, reset_at_ms`,
    )
    .bind(key, resetAtMs, nowMs, nowMs, resetAtMs)
    .first();
  const count = Number(row?.count ?? 1);
  if (count > max) {
    return { allowed: false, count, resetAtMs: Number(row?.reset_at_ms ?? resetAtMs) };
  }
  return { allowed: true, count, resetAtMs: Number(row?.reset_at_ms ?? resetAtMs) };
}

/**
 * Single atomic guarded quota check + record (no race window on daily free-tier limits).
 */
export async function consumeQuotaD1(db, { service, metric, limit, amount = 1, nonEssential = false }) {
  const now = new Date();
  const period = now.toISOString().slice(0, 10);
  const nextMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const retryAfterSeconds = Math.max(1, Math.ceil((nextMidnight - now.getTime()) / 1000));
  const threshold = nonEssential ? Math.floor(limit * 0.85) : limit;

  const res = await d1Run(
    db,
    `INSERT INTO usage_records (id, service, metric, amount, quota_limit, period, recorded_at)
     SELECT ?, ?, ?, ?, ?, ?, ?
     WHERE (SELECT COALESCE(SUM(amount), 0) FROM usage_records WHERE service = ? AND metric = ? AND period = ?) + ? <= ?`,
    [newId('usg'), service, metric, amount, limit, period, nowIso(), service, metric, period, amount, threshold],
  );
  if (res.changes === 0) {
    const row = await d1Get(
      db,
      `SELECT COALESCE(SUM(amount), 0) AS total FROM usage_records WHERE service = ? AND metric = ? AND period = ?`,
      [service, metric, period],
    );
    const used = Number(row?.total ?? 0);
    return {
      allowed: false,
      code: used >= limit ? 'QUOTA_EXHAUSTED' : 'QUOTA_SHED',
      used,
      limit,
      retryAfterSeconds,
    };
  }
  return { allowed: true, period, limit, retryAfterSeconds };
}

/**
 * Atomic D1 issue claiming:
 * - Relies on partial UNIQUE index `idx_one_active_claim` (WHERE state='ACTIVE' AND is_exclusive=1)
 * - Uses guarded INSERT ... SELECT checking active membership + issue existence in one atomic statement
 * - Pairs issue status update inside a single `db.batch()` atomic transaction.
 */
export async function claimIssueD1(db, { issueId, userId, exclusive = true }) {
  const now = nowIso();
  const claimId = newId('clm');
  try {
    const [insRes] = await db.batch([
      db.prepare(
        `INSERT INTO issue_claims (id, issue_id, user_id, is_exclusive, state, claimed_at, last_activity_at)
         SELECT ?, i.id, ?, ?, 'ACTIVE', ?, ?
         FROM issues i
         JOIN project_memberships m ON m.project_id = i.project_id AND m.user_id = ? AND m.state = 'ACTIVE'
         WHERE i.id = ?`,
      ).bind(claimId, userId, exclusive ? 1 : 0, now, now, userId, issueId),
      db.prepare(
        `UPDATE issues SET status = 'CLAIMED', updated_at = ?, version = version + 1
         WHERE id = ? AND status = 'OPEN'
           AND EXISTS (SELECT 1 FROM issue_claims WHERE id = ?)`,
      ).bind(now, issueId, claimId),
    ]);
    if ((insRes?.meta?.changes ?? 0) === 0) {
      return { ok: false, status: 403, code: 'NOT_ELIGIBLE_OR_NOT_FOUND' };
    }
    return { ok: true, claim: await d1Get(db, 'SELECT * FROM issue_claims WHERE id = ?', [claimId]) };
  } catch (err) {
    if (String(err?.message ?? '').includes('UNIQUE constraint')) {
      return { ok: false, status: 409, code: 'CLAIM_CONFLICT' };
    }
    throw err;
  }
}

/**
 * Crash-safe persistent scheduler claim using single guarded atomic UPSERT.
 * Automatically recovers rows stuck in RUNNING past `staleMs`.
 */
export async function runScheduledTaskD1(db, { jobName, windowKey, taskFn, staleMs = 5 * 60_000 }) {
  const now = nowIso();
  const staleBefore = new Date(Date.now() - staleMs).toISOString();
  const claim = await d1Run(
    db,
    `INSERT INTO scheduled_runs (id, job_name, window_key, state, started_at)
     VALUES (?, ?, ?, 'RUNNING', ?)
     ON CONFLICT(job_name, window_key) DO UPDATE SET
       state = 'RUNNING',
       started_at = excluded.started_at,
       last_error = CASE WHEN scheduled_runs.state = 'RUNNING' THEN 'RECOVERED_FROM_STALE_RUNNING' ELSE NULL END
     WHERE scheduled_runs.state != 'SUCCEEDED'
       AND (scheduled_runs.state != 'RUNNING' OR scheduled_runs.started_at <= ?)`,
    [newId('sch'), jobName, windowKey, now, staleBefore],
  );
  if (claim.changes === 0) {
    return { jobName, windowKey, skipped: true, reason: 'ALREADY_SUCCEEDED_OR_RUNNING' };
  }
  try {
    const result = await taskFn();
    await d1Run(
      db,
      `UPDATE scheduled_runs SET state = 'SUCCEEDED', result_json = ?, finished_at = ? WHERE job_name = ? AND window_key = ?`,
      [JSON.stringify(result ?? {}), nowIso(), jobName, windowKey],
    );
    return { jobName, windowKey, skipped: false, state: 'SUCCEEDED', result };
  } catch (err) {
    await d1Run(
      db,
      `UPDATE scheduled_runs SET state = 'FAILED', last_error = ?, finished_at = ? WHERE job_name = ? AND window_key = ?`,
      [String(err?.message ?? err).slice(0, 400), nowIso(), jobName, windowKey],
    );
    return { jobName, windowKey, skipped: false, state: 'FAILED', error: String(err?.message ?? err) };
  }
}

export async function recordAuditD1(db, { actorId = null, action, resourceType, resourceId = '', result = 'SUCCEEDED', newState = null }) {
  const redacted = newState ? JSON.stringify(newState).replace(/(xkeysib-|ghp_|github_pat_|AIza|gsk_|Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]').slice(0, 1000) : null;
  await d1Run(
    db,
    `INSERT INTO audit_events (id, actor_id, action, resource_type, resource_id, new_state_json, result)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [newId('aud'), actorId, action, resourceType, resourceId, redacted, result],
  );
}

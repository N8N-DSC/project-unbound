import { AppError, newId, nowIso } from '../core/errors.js';

export const DEFAULT_DAILY_QUOTAS = {
  brevo_emails: { service: 'brevo', metric: 'emails', limit: 300 },
  ai_calls: { service: 'ai', metric: 'calls', limit: 100 },
  exports_count: { service: 'exports', metric: 'count', limit: 500 },
};

function currentUtcDay() {
  return new Date().toISOString().slice(0, 10);
}

function secondsUntilNextUtcMidnight() {
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0);
  return Math.max(1, Math.ceil((next - now.getTime()) / 1000));
}

export function getQuotaStatus(db, { service, metric, limit, period = currentUtcDay(), warnAt = 0.7, shedAt = 0.85 }) {
  const row = db.get(
    `SELECT COALESCE(SUM(amount), 0) AS total FROM usage_records WHERE service = ? AND metric = ? AND period = ?`,
    [service, metric, period],
  );
  const used = Number(row?.total ?? 0);
  const ratio = limit > 0 ? used / limit : 0;
  let status = 'OK';
  if (used >= limit) status = 'EXHAUSTED';
  else if (ratio >= shedAt) status = 'SHED';
  else if (ratio >= warnAt) status = 'WARN';
  return { service, metric, period, used, limit, ratio: Number(ratio.toFixed(4)), status, retryAfterSeconds: secondsUntilNextUtcMidnight() };
}

/**
 * Records usage against a daily free-tier budget and enforces controlled failure responses.
 * Non-essential operations fail closed at `shedAt` (85%) so core auth/webhooks retain headroom.
 */
export function consumeQuota(db, { service, metric, limit, amount = 1, nonEssential = false, period = currentUtcDay(), warnAt = 0.7, shedAt = 0.85 }) {
  return db.transaction(() => {
    const status = getQuotaStatus(db, { service, metric, limit, period, warnAt, shedAt });
    if (status.used + amount > limit) {
      throw new AppError(
        503,
        'QUOTA_EXHAUSTED',
        `Daily free-tier quota exhausted for ${service}/${metric} (${status.used}/${limit}). Resets at 00:00 UTC.`,
        { service, metric, used: status.used, limit, retryAfterSeconds: status.retryAfterSeconds },
      );
    }
    if (nonEssential && (status.used + amount) / limit >= shedAt) {
      throw new AppError(
        503,
        'QUOTA_SHED',
        `Non-essential ${service}/${metric} temporarily paused at >=${Math.round(shedAt * 100)}% of daily free-tier quota.`,
        { service, metric, used: status.used, limit, retryAfterSeconds: status.retryAfterSeconds },
      );
    }
    db.run(
      `INSERT INTO usage_records (id, service, metric, amount, quota_limit, period, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [newId('usg'), service, metric, amount, limit, period, nowIso()],
    );
    return getQuotaStatus(db, { service, metric, limit, period, warnAt, shedAt });
  });
}

export function getDailyQuotaSnapshot(db, { period = currentUtcDay() } = {}) {
  return Object.values(DEFAULT_DAILY_QUOTAS).map((q) => getQuotaStatus(db, { ...q, period }));
}

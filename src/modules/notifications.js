import { AppError, newId, nowIso } from '../core/errors.js';

/**
 * In-app notifications are preserved as the reliable fallback when email is unconfigured.
 * Deduplicates by (user_id, event_id, channel).
 */
export function notifyUser(db, { userId, eventId = null, title, body, emailConfigured = false }) {
  const id = newId('ntf');
  const evtId = eventId ?? newId('nevt');
  const existing = db.get(
    `SELECT * FROM notifications WHERE user_id = ? AND event_id = ? AND channel = 'IN_APP'`,
    [userId, evtId],
  );
  if (existing) return { notification: existing, deduplicated: true };

  db.transaction(() => {
    db.run(
      `INSERT INTO notifications (id, user_id, event_id, channel, title, body)
       VALUES (?, ?, ?, 'IN_APP', ?, ?)`,
      [id, userId, evtId, title, body],
    );
    db.run(
      `INSERT INTO notification_deliveries (id, notification_id, provider, state, attempt, error)
       VALUES (?, ?, ?, ?, 1, ?)`,
      [
        newId('ndl'),
        id,
        emailConfigured ? 'email_adapter' : 'in_app_only',
        emailConfigured ? 'PENDING' : 'DEFERRED',
        emailConfigured ? null : 'Email provider not configured; preserved in-app.',
      ],
    );
  });
  return { notification: db.get('SELECT * FROM notifications WHERE id = ?', [id]), deduplicated: false };
}

export function listNotifications(db, userId, { limit = 50 } = {}) {
  return db.all(
    `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
    [userId, limit],
  );
}

export function markNotificationRead(db, { notificationId, userId }) {
  const row = db.get('SELECT * FROM notifications WHERE id = ? AND user_id = ?', [notificationId, userId]);
  if (!row) throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
  if (!row.read_at) {
    db.run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?', [nowIso(), notificationId, userId]);
  }
  return db.get('SELECT * FROM notifications WHERE id = ? AND user_id = ?', [notificationId, userId]);
}

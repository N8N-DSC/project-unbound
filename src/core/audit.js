import { newId, sha256Hex } from './errors.js';
import { redactText } from './validation.js';

const SENSITIVE_KEY_RE = /^(email|password|password_hash|passwordhash|token|secret|authorization|api_key|apikey|private_key|connection_string|dsn)$/i;

function redactValue(value, depth = 0) {
  if (depth > 8) return '[redacted:depth]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactText(value);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = typeof v === 'string' && k.toLowerCase() === 'email'
          ? `[redacted:${sha256Hex(v.toLowerCase()).slice(0, 10)}]`
          : '[redacted]';
      } else {
        out[k] = redactValue(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function recordAudit(db, {
  actorId = null,
  action,
  resourceType,
  resourceId,
  authorizationContext = '',
  previousState = null,
  newState = null,
  result = 'SUCCEEDED',
  correlationId = null,
}) {
  const id = newId('aud');
  db.run(
    `INSERT INTO audit_events
      (id, actor_id, action, resource_type, resource_id, authorization_context, previous_state_json, new_state_json, result, correlation_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      actorId,
      action,
      resourceType,
      redactText(String(resourceId ?? '')),
      redactText(String(authorizationContext ?? '')),
      previousState === null ? null : JSON.stringify(redactValue(previousState)),
      newState === null ? null : JSON.stringify(redactValue(newState)),
      result,
      correlationId,
    ],
  );
  return id;
}

export function listAuditEvents(db, { resourceType = null, resourceId = null, limit = 50, offset = 0 } = {}) {
  const clauses = [];
  const params = [];
  if (resourceType) {
    clauses.push('resource_type = ?');
    params.push(resourceType);
  }
  if (resourceId) {
    clauses.push('resource_id = ?');
    params.push(resourceId);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  params.push(limit, offset);
  return db.all(`SELECT * FROM audit_events ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`, params);
}

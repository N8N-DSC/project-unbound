import { AppError, newId, nowIso } from '../core/errors.js';
import { recordAudit } from '../core/audit.js';
import { requireEnum, requireText } from '../core/validation.js';

export const CONTRIBUTION_KINDS = [
  'CODE', 'RESEARCH', 'DESIGN', 'DOCUMENTATION', 'TESTING', 'REVIEW',
  'MENTORING', 'MAINTENANCE', 'BUG_REPORT', 'INCIDENT_RESPONSE', 'ARCHITECTURE', 'DATA_PREP',
];

export const OUTCOMES = [
  'MERGED', 'CHANGES_REQUESTED', 'SUPERSEDED', 'DUPLICATE', 'DEFERRED', 'REJECTED', 'CONVERTED_TO_ANOTHER_ISSUE',
];

export const INCIDENT_STATES = [
  'DETECTED', 'TRIAGED', 'CONTAINED', 'INVESTIGATING', 'RESOLVING', 'VERIFYING', 'RESOLVED', 'REOPENED', 'FALSE_POSITIVE',
];

const ALLOWED_INCIDENT_TRANSITIONS = {
  DETECTED: ['TRIAGED', 'CONTAINED', 'INVESTIGATING', 'RESOLVING', 'VERIFYING', 'RESOLVED', 'FALSE_POSITIVE'],
  TRIAGED: ['CONTAINED', 'INVESTIGATING', 'RESOLVING', 'VERIFYING', 'RESOLVED', 'FALSE_POSITIVE'],
  CONTAINED: ['INVESTIGATING', 'RESOLVING', 'VERIFYING', 'RESOLVED', 'FALSE_POSITIVE'],
  INVESTIGATING: ['CONTAINED', 'RESOLVING', 'VERIFYING', 'RESOLVED', 'FALSE_POSITIVE'],
  RESOLVING: ['INVESTIGATING', 'VERIFYING', 'RESOLVED'],
  VERIFYING: ['RESOLVED', 'REOPENED', 'RESOLVING'],
  RESOLVED: ['REOPENED'],
  REOPENED: ['TRIAGED', 'INVESTIGATING', 'RESOLVING', 'VERIFYING', 'RESOLVED'],
  FALSE_POSITIVE: ['REOPENED'],
};

export function recordContribution(db, { projectId, userId, kind, summary, referenceType = null, referenceId = null, coAuthors = [], evidenceUrl = null, actorId }) {
  requireEnum(kind, CONTRIBUTION_KINDS, 'kind');
  const id = newId('ctr');
  db.run(
    `INSERT INTO contributions
      (id, project_id, user_id, kind, reference_type, reference_id, co_authors_json, summary, evidence_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, projectId, userId, kind, referenceType, referenceId, JSON.stringify(coAuthors), requireText(summary, 'summary', { min: 4, max: 500 }), evidenceUrl],
  );
  recordAudit(db, {
    actorId: actorId ?? userId,
    action: 'CONTRIBUTION_RECORDED',
    resourceType: 'contribution',
    resourceId: id,
    newState: { projectId, userId, kind, coAuthors },
  });
  return db.get('SELECT * FROM contributions WHERE id = ?', [id]);
}

export function recordContributionOutcome(db, { projectId, referenceType, referenceId, outcome, reason = '', recordedBy }) {
  requireEnum(outcome, OUTCOMES, 'outcome');
  const id = newId('out');
  db.run(
    `INSERT INTO contribution_outcomes (id, project_id, reference_type, reference_id, outcome, reason, recorded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, projectId, referenceType, referenceId, outcome, reason, recordedBy],
  );
  return db.get('SELECT * FROM contribution_outcomes WHERE id = ?', [id]);
}

export function openDispute(db, { projectId, contributionId = null, raisedBy, againstUserId = null, reason, evidence = '' }) {
  if (contributionId) {
    const contrib = db.get('SELECT project_id FROM contributions WHERE id = ?', [contributionId]);
    if (!contrib || contrib.project_id !== projectId) {
      throw new AppError(400, 'INVALID_CONTRIBUTION_REF', 'Referenced contribution does not belong to this project.');
    }
  }
  const id = newId('dsp');
  db.run(
    `INSERT INTO contribution_disputes (id, project_id, contribution_id, raised_by, against_user_id, reason, evidence)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, projectId, contributionId, raisedBy, againstUserId, requireText(reason, 'reason', { min: 8, max: 2000 }), evidence],
  );
  recordAudit(db, {
    actorId: raisedBy,
    action: 'DISPUTE_OPENED',
    resourceType: 'contribution_dispute',
    resourceId: id,
    newState: { projectId, againstUserId },
  });
  return db.get('SELECT * FROM contribution_disputes WHERE id = ?', [id]);
}

export function resolveDispute(db, { disputeId, resolverId, status, resolution }) {
  requireEnum(status, ['RESOLVED', 'DISMISSED'], 'status');
  const dispute = db.get('SELECT * FROM contribution_disputes WHERE id = ?', [disputeId]);
  if (!dispute) throw new AppError(404, 'DISPUTE_NOT_FOUND', 'Dispute not found.');
  if (['RESOLVED', 'DISMISSED'].includes(dispute.status)) {
    throw new AppError(409, 'DISPUTE_ALREADY_CLOSED', `Dispute is already ${dispute.status} and cannot be overwritten.`);
  }
  if (resolverId === dispute.raised_by || resolverId === dispute.against_user_id) {
    throw new AppError(403, 'SELF_ADJUDICATION_FORBIDDEN', 'A party involved in a dispute cannot adjudicate it.');
  }
  db.run(
    `UPDATE contribution_disputes SET status = ?, resolver_id = ?, resolution = ?, resolved_at = ? WHERE id = ?`,
    [status, resolverId, requireText(resolution, 'resolution', { min: 8, max: 2000 }), nowIso(), disputeId],
  );
  recordAudit(db, {
    actorId: resolverId,
    action: 'DISPUTE_RESOLVED',
    resourceType: 'contribution_dispute',
    resourceId: disputeId,
    previousState: { status: dispute.status },
    newState: { status, resolution },
  });
  return db.get('SELECT * FROM contribution_disputes WHERE id = ?', [disputeId]);
}

export function createIncident(db, { projectId = null, severity, incidentType, title, affectedResources = '', detectionSource, ownerId = null }) {
  requireEnum(severity, ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], 'severity');
  const id = newId('inc');
  db.transaction(() => {
    db.run(
      `INSERT INTO incidents
        (id, project_id, severity, incident_type, title, affected_resources, detection_source, state, owner_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'DETECTED', ?)`,
      [id, projectId, severity, incidentType, requireText(title, 'title', { min: 4, max: 200 }), affectedResources, detectionSource, ownerId],
    );
    db.run(
      `INSERT INTO incident_events (id, incident_id, actor_id, event_note, new_state)
       VALUES (?, ?, ?, 'Incident created', 'DETECTED')`,
      [newId('iev'), id, ownerId],
    );
    recordAudit(db, {
      actorId: ownerId,
      action: 'INCIDENT_CREATED',
      resourceType: 'incident',
      resourceId: id,
      newState: { projectId, severity, incidentType, state: 'DETECTED' },
    });
  });
  return db.get('SELECT * FROM incidents WHERE id = ?', [id]);
}

export function transitionIncident(db, { incidentId, newState, actorId, note = '', verifiedBy = null, resolution = null }) {
  requireEnum(newState, INCIDENT_STATES, 'state');
  const inc = db.get('SELECT * FROM incidents WHERE id = ?', [incidentId]);
  if (!inc) throw new AppError(404, 'INCIDENT_NOT_FOUND', 'Incident not found.');
  const allowed = ALLOWED_INCIDENT_TRANSITIONS[inc.state] ?? [];
  if (!allowed.includes(newState)) {
    throw new AppError(409, 'INVALID_INCIDENT_TRANSITION', `Cannot transition incident from ${inc.state} to ${newState}.`);
  }
  if (newState === 'RESOLVED') {
    if (!verifiedBy || !resolution) {
      throw new AppError(409, 'VERIFICATION_REQUIRED', 'Incidents cannot be marked RESOLVED without resolution details and verification.');
    }
    if (inc.owner_id && verifiedBy === inc.owner_id) {
      throw new AppError(403, 'SELF_VERIFICATION_FORBIDDEN', 'Incident owner cannot self-verify resolution.');
    }
  }
  db.transaction(() => {
    db.run(
      `UPDATE incidents SET state = ?, resolution = COALESCE(?, resolution), verified_by = COALESCE(?, verified_by), updated_at = ?
       WHERE id = ?`,
      [newState, resolution, verifiedBy, nowIso(), incidentId],
    );
    db.run(
      `INSERT INTO incident_events (id, incident_id, actor_id, event_note, new_state) VALUES (?, ?, ?, ?, ?)`,
      [newId('iev'), incidentId, actorId, note || `State changed to ${newState}`, newState],
    );
    recordAudit(db, {
      actorId,
      action: 'INCIDENT_UPDATED',
      resourceType: 'incident',
      resourceId: incidentId,
      previousState: { state: inc.state },
      newState: { state: newState, verifiedBy },
    });
  });
  return db.get('SELECT * FROM incidents WHERE id = ?', [incidentId]);
}

export function getContributionBreakdown(db, { projectId = null, userId = null } = {}) {
  const clauses = [];
  const params = [];
  if (projectId) { clauses.push('project_id = ?'); params.push(projectId); }
  if (userId) { clauses.push('user_id = ?'); params.push(userId); }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.all(`SELECT kind, COUNT(*) AS count FROM contributions ${where} GROUP BY kind`, params);
  return {
    byKind: Object.fromEntries(rows.map((r) => [r.kind, r.count])),
    total: rows.reduce((sum, r) => sum + r.count, 0),
    note: 'Multi-type recognition across code, docs, testing, research, design, reviews, mentoring, and incident response (never ranked by commits alone).',
  };
}

/**
 * Automatically marks expired temporary role grants as revoked to maintain least-privilege hygiene.
 */
export function expireStaleRoleGrants(db, { now = nowIso() } = {}) {
  const expired = db.all(
    `SELECT id, user_id, scope_type, project_id, role FROM project_role_grants
     WHERE revoked_at IS NULL AND expires_at IS NOT NULL AND expires_at <= ?`,
    [now],
  );
  db.transaction(() => {
    for (const g of expired) {
      db.run('UPDATE project_role_grants SET revoked_at = ? WHERE id = ?', [now, g.id]);
      recordAudit(db, {
        actorId: 'system:automation',
        action: 'ROLE_AUTO_EXPIRED',
        resourceType: 'role_grant',
        resourceId: g.id,
        previousState: { role: g.role, scopeType: g.scope_type, projectId: g.project_id },
        newState: { revoked: true },
      });
    }
  });
  return { expiredCount: expired.length };
}

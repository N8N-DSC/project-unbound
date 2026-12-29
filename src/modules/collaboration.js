import { AppError, newId, nowIso } from '../core/errors.js';
import { recordAudit } from '../core/audit.js';
import { requireText, requireEnum } from '../core/validation.js';

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const STOP_WORDS = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'add', 'fix', 'use', 'build']);

function tokenize(text) {
  return new Set(
    String(text ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2 && !STOP_WORDS.has(t)),
  );
}

export function jaccardSimilarity(a, b) {
  const sa = tokenize(a);
  const sb = tokenize(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const t of sa) if (sb.has(t)) inter += 1;
  return inter / (sa.size + sb.size - inter);
}

/**
 * Advisory duplicate/overlap detector. Never rejects or closes issues automatically.
 */
export function findOverlappingIssues(db, { projectId, title, problemStatement = '', threshold = 0.35 }) {
  const openIssues = db.all(
    `SELECT id, title, problem_statement, module_slug, status FROM issues
     WHERE project_id = ? AND status NOT IN ('CLOSED')`,
    [projectId],
  );
  const query = `${title} ${problemStatement}`;
  return openIssues
    .map((issue) => ({
      issueId: issue.id,
      title: issue.title,
      moduleSlug: issue.module_slug,
      status: issue.status,
      similarity: Number(jaccardSimilarity(query, `${issue.title} ${issue.problem_statement}`).toFixed(3)),
    }))
    .filter((hit) => hit.similarity >= threshold)
    .sort((a, b) => b.similarity - a.similarity);
}

export function createIssue(db, {
  projectId,
  title,
  problemStatement,
  outcome = '',
  acceptanceCriteria = '',
  moduleSlug = null,
  priority = 'MEDIUM',
  exclusiveClaim = true,
  relatedAdrId = null,
  testingRequirements = '',
  createdBy,
}) {
  const project = db.get('SELECT id FROM projects WHERE id = ?', [projectId]);
  if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', `Project ${projectId} not found.`);
  const cleanTitle = requireText(title, 'title', { min: 4, max: 180 });
  const cleanProblem = requireText(problemStatement, 'problemStatement', { min: 8, max: 4000 });
  requireEnum(priority, PRIORITIES, 'priority');

  if (moduleSlug) {
    const mod = db.get('SELECT id FROM project_modules WHERE project_id = ? AND slug = ?', [projectId, moduleSlug]);
    if (!mod) throw new AppError(400, 'INVALID_MODULE', `Module ${moduleSlug} does not belong to ${projectId}.`);
  }
  if (relatedAdrId) {
    const adr = db.get('SELECT id FROM architecture_decisions WHERE id = ? AND project_id = ?', [relatedAdrId, projectId]);
    if (!adr) throw new AppError(400, 'INVALID_ADR_REF', `ADR ${relatedAdrId} does not belong to ${projectId}.`);
  }

  const overlaps = findOverlappingIssues(db, { projectId, title: cleanTitle, problemStatement: cleanProblem });
  const id = newId('iss');
  db.transaction(() => {
    db.run(
      `INSERT INTO issues
        (id, project_id, title, problem_statement, outcome, acceptance_criteria, module_slug,
         priority, status, exclusive_claim, related_adr_id, testing_requirements, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?, ?)`,
      [
        id, projectId, cleanTitle, cleanProblem, outcome, acceptanceCriteria, moduleSlug,
        priority, exclusiveClaim ? 1 : 0, relatedAdrId, testingRequirements, createdBy,
      ],
    );
    recordAudit(db, {
      actorId: createdBy,
      action: 'ISSUE_CREATED',
      resourceType: 'issue',
      resourceId: id,
      newState: { projectId, title: cleanTitle, moduleSlug, priority, overlapCount: overlaps.length },
    });
  });
  return {
    issue: db.get('SELECT * FROM issues WHERE id = ?', [id]),
    possibleOverlaps: overlaps,
    note: overlaps.length ? 'Advisory only — humans decide whether to collaborate or keep separate.' : null,
  };
}

/**
 * Atomic, transactional issue claiming backed by BEGIN IMMEDIATE + partial UNIQUE index.
 * Respects `issue.exclusive_claim`: exclusive issues allow 1 active claim; non-exclusive allow multiple.
 */
export function claimIssue(db, { issueId, userId, reason = '' }) {
  try {
    return db.transaction(() => {
      const issue = db.get('SELECT * FROM issues WHERE id = ?', [issueId]);
      if (!issue) throw new AppError(404, 'ISSUE_NOT_FOUND', 'Issue not found.');
      if (['CLOSED', 'DONE'].includes(issue.status)) {
        throw new AppError(409, 'ISSUE_NOT_CLAIMABLE', `Issue is already ${issue.status}.`);
      }
      const member = db.get(
        `SELECT state FROM project_memberships WHERE project_id = ? AND user_id = ?`,
        [issue.project_id, userId],
      );
      if (!member || member.state !== 'ACTIVE') {
        throw new AppError(403, 'NOT_PROJECT_MEMBER', 'Join this project before claiming issues.');
      }
      const alreadyMine = db.get(
        `SELECT * FROM issue_claims WHERE issue_id = ? AND user_id = ? AND state = 'ACTIVE'`,
        [issueId, userId],
      );
      if (alreadyMine) return { claim: alreadyMine, alreadyClaimedByYou: true };

      const isExclusive = issue.exclusive_claim === 1;
      if (isExclusive) {
        const active = db.get(`SELECT * FROM issue_claims WHERE issue_id = ? AND state = 'ACTIVE'`, [issueId]);
        if (active) {
          throw new AppError(409, 'ISSUE_ALREADY_CLAIMED', 'Issue is already claimed by another contributor. Consider joining as a collaborator.');
        }
      }
      const claimId = newId('clm');
      db.run(
        `INSERT INTO issue_claims (id, issue_id, user_id, state, reason, is_exclusive) VALUES (?, ?, ?, 'ACTIVE', ?, ?)`,
        [claimId, issueId, userId, reason, isExclusive ? 1 : 0],
      );
      db.run(
        `UPDATE issues SET status = 'CLAIMED', version = version + 1, updated_at = ? WHERE id = ?`,
        [nowIso(), issueId],
      );
      db.run(
        `INSERT INTO outbox_events (id, event_type, aggregate_type, aggregate_id, payload_json)
         VALUES (?, 'IssueClaimed', 'issue', ?, ?)`,
        [newId('evt'), issueId, JSON.stringify({ issueId, claimId, userId, projectId: issue.project_id })],
      );
      recordAudit(db, {
        actorId: userId,
        action: 'ISSUE_CLAIMED',
        resourceType: 'issue',
        resourceId: issueId,
        previousState: { status: issue.status },
        newState: { status: 'CLAIMED', claimId, userId, exclusive: isExclusive },
      });
      return { claim: db.get('SELECT * FROM issue_claims WHERE id = ?', [claimId]) };
    });
  } catch (err) {
    if (String(err.message).includes('UNIQUE constraint failed')) {
      throw new AppError(409, 'ISSUE_ALREADY_CLAIMED', 'Concurrent claim conflict — issue was claimed first.');
    }
    throw err;
  }
}

export function addCollaborator(db, { issueId, userId, role = 'COLLABORATOR', actorId }) {
  const issue = db.get('SELECT id, project_id FROM issues WHERE id = ?', [issueId]);
  if (!issue) throw new AppError(404, 'ISSUE_NOT_FOUND', 'Issue not found.');
  const member = db.get(
    `SELECT state FROM project_memberships WHERE project_id = ? AND user_id = ?`,
    [issue.project_id, userId],
  );
  if (!member || member.state !== 'ACTIVE') {
    throw new AppError(403, 'NOT_PROJECT_MEMBER', 'Only active project members can join an issue collaboration group.');
  }
  const id = newId('col');
  db.run(
    `INSERT OR IGNORE INTO issue_collaborators (id, issue_id, user_id, role) VALUES (?, ?, ?, ?)`,
    [id, issueId, userId, role],
  );
  recordAudit(db, {
    actorId: actorId ?? userId,
    action: 'ISSUE_COLLABORATOR_ADDED',
    resourceType: 'issue',
    resourceId: issueId,
    newState: { userId, role },
  });
  return db.all('SELECT * FROM issue_collaborators WHERE issue_id = ?', [issueId]);
}

export function releaseIssueClaim(db, { issueId, actorId, targetUserId = null, reason = 'Voluntary release', force = false }) {
  return db.transaction(() => {
    const active = targetUserId
      ? db.get(`SELECT * FROM issue_claims WHERE issue_id = ? AND user_id = ? AND state = 'ACTIVE'`, [issueId, targetUserId])
      : db.get(`SELECT * FROM issue_claims WHERE issue_id = ? AND state = 'ACTIVE' AND user_id = ?`, [issueId, actorId])
        ?? (force ? db.get(`SELECT * FROM issue_claims WHERE issue_id = ? AND state = 'ACTIVE'`, [issueId]) : null);
    if (!active) {
      const anyActive = db.get(`SELECT * FROM issue_claims WHERE issue_id = ? AND state = 'ACTIVE'`, [issueId]);
      if (anyActive && !force) {
        throw new AppError(403, 'NOT_CLAIM_OWNER', 'Only the assignee or a coordinator may release this claim.');
      }
      throw new AppError(404, 'NO_ACTIVE_CLAIM', 'No active claim exists on this issue.');
    }
    if (active.user_id !== actorId && !force) {
      throw new AppError(403, 'NOT_CLAIM_OWNER', 'Only the assignee or a coordinator may release this claim.');
    }
    const now = nowIso();
    const nextClaimState = force && active.user_id !== actorId ? 'REASSIGNED' : 'RELEASED';
    db.run(
      `UPDATE issue_claims SET state = ?, reason = ?, released_at = ? WHERE id = ?`,
      [nextClaimState, reason, now, active.id],
    );
    const remaining = db.get(`SELECT COUNT(*) AS c FROM issue_claims WHERE issue_id = ? AND state = 'ACTIVE'`, [issueId]).c;
    if (remaining === 0) {
      db.run(
        `UPDATE issues SET status = 'OPEN', version = version + 1, updated_at = ? WHERE id = ?`,
        [now, issueId],
      );
    }
    db.run(
      `INSERT INTO outbox_events (id, event_type, aggregate_type, aggregate_id, payload_json)
       VALUES (?, 'IssueReleased', 'issue', ?, ?)`,
      [newId('evt'), issueId, JSON.stringify({ issueId, previousUserId: active.user_id, reason })],
    );
    recordAudit(db, {
      actorId,
      action: 'ISSUE_RELEASED',
      resourceType: 'issue',
      resourceId: issueId,
      previousState: { claimedBy: active.user_id, state: 'ACTIVE' },
      newState: { state: nextClaimState, reason, remainingActiveClaims: remaining },
    });
    return { released: true, previousUserId: active.user_id, nextClaimState, remainingActiveClaims: remaining };
  });
}

export function createAdr(db, { projectId, adrCode, title, context, problem, alternatives = '', tradeoffs = '', decision, rationale = '', consequences = '', authorId }) {
  const id = newId('adr');
  try {
    db.run(
      `INSERT INTO architecture_decisions
        (id, project_id, adr_code, title, context, problem, alternatives, tradeoffs, decision, rationale, consequences, author_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PROPOSED')`,
      [
        id,
        projectId,
        requireText(adrCode, 'adrCode', { min: 3, max: 32 }),
        requireText(title, 'title', { min: 4, max: 180 }),
        requireText(context, 'context', { min: 4, max: 4000 }),
        requireText(problem, 'problem', { min: 4, max: 4000 }),
        alternatives,
        tradeoffs,
        requireText(decision, 'decision', { min: 4, max: 4000 }),
        rationale,
        consequences,
        authorId,
      ],
    );
  } catch (err) {
    if (String(err.message).includes('UNIQUE constraint failed')) {
      throw new AppError(409, 'DUPLICATE_ADR_CODE', `ADR ${adrCode} already exists in ${projectId}.`);
    }
    throw err;
  }
  recordAudit(db, {
    actorId: authorId,
    action: 'ADR_PROPOSED',
    resourceType: 'adr',
    resourceId: id,
    newState: { projectId, adrCode, status: 'PROPOSED' },
  });
  return db.get('SELECT * FROM architecture_decisions WHERE id = ?', [id]);
}

export function approveAdr(db, { adrId, approverId }) {
  const adr = db.get('SELECT * FROM architecture_decisions WHERE id = ?', [adrId]);
  if (!adr) throw new AppError(404, 'ADR_NOT_FOUND', 'ADR not found.');
  if (adr.author_id && adr.author_id === approverId) {
    throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'ADR authors cannot approve their own architecture decision.');
  }
  if (adr.status !== 'PROPOSED' && adr.status !== 'UNDER_REVIEW') {
    throw new AppError(409, 'ADR_NOT_APPROVABLE', `ADR in state ${adr.status} cannot be approved.`);
  }
  db.run(
    `UPDATE architecture_decisions SET status = 'APPROVED', approver_id = ?, approved_at = ? WHERE id = ?`,
    [approverId, nowIso(), adrId],
  );
  recordAudit(db, {
    actorId: approverId,
    action: 'ADR_APPROVED',
    resourceType: 'adr',
    resourceId: adrId,
    previousState: { status: adr.status },
    newState: { status: 'APPROVED' },
  });
  return db.get('SELECT * FROM architecture_decisions WHERE id = ?', [adrId]);
}

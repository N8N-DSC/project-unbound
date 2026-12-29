import { AppError, newId, nowIso } from '../core/errors.js';
import { recordAudit } from '../core/audit.js';
import { requireEnum, requireSafeHttpUrl, requireStringArray, requireText } from '../core/validation.js';

export const SHOWCASE_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'FEATURED', 'CHANGES_REQUESTED', 'ARCHIVED'];
export const PROPOSAL_TYPES = ['NEW_PROJECT', 'FEATURE', 'RESEARCH_TRACK', 'IMPROVEMENT', 'RETAIN', 'PAUSE', 'ARCHIVE', 'REMOVAL_REVIEW'];
export const PROPOSAL_STATUSES = ['OPEN', 'IMPROVEMENT_WINDOW', 'UNDER_REVIEW', 'APPROVED', 'DEFERRED', 'ARCHIVED', 'REJECTED'];
export const VOTE_CHOICES = ['SUPPORT', 'IMPROVE', 'CONCERN', 'ABSTAIN'];

const GOVERNANCE_PRINCIPLE = 'Community votes (SUPPORT, IMPROVE, CONCERN, ABSTAIN) are non-binding feedback signals — popularity is never the sole measure of technical value.';
const DEFAULT_IMPROVEMENT_WINDOW_DAYS = 30;
export const DEFAULT_ADVISORY_QUORUM = 3;

// === 1. COMMUNITY PROJECT SHOWCASE ===

export function submitShowcaseProject(db, { userId, title, summary, category, repoUrl, demoUrl = null, techStack = [], safetyNotes = '' }) {
  const cleanRepo = requireSafeHttpUrl(repoUrl, 'repoUrl');
  if (!cleanRepo) throw new AppError(400, 'REPO_URL_REQUIRED', 'repoUrl is required.');
  const cleanDemo = requireSafeHttpUrl(demoUrl, 'demoUrl');
  const id = newId('shw');
  db.run(
    `INSERT INTO project_showcase
      (id, submitted_by, title, summary, category, repo_url, demo_url, tech_stack_json, safety_notes, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED')`,
    [
      id,
      userId,
      requireText(title, 'title', { min: 3, max: 140 }),
      requireText(summary, 'summary', { min: 10, max: 1500 }),
      requireText(category, 'category', { min: 2, max: 80 }),
      cleanRepo,
      cleanDemo,
      JSON.stringify(requireStringArray(techStack, 'techStack', { maxItems: 15, maxItemLen: 40 })),
      requireText(safetyNotes, 'safetyNotes', { min: 0, max: 1000 }),
    ],
  );
  recordAudit(db, {
    actorId: userId,
    action: 'SHOWCASE_SUBMITTED',
    resourceType: 'project_showcase',
    resourceId: id,
    newState: { status: 'SUBMITTED' },
  });
  return db.get('SELECT * FROM project_showcase WHERE id = ?', [id]);
}

export function listShowcaseProjects(db, { includeUnfeatured = false } = {}) {
  const sql = includeUnfeatured
    ? 'SELECT * FROM project_showcase ORDER BY created_at DESC LIMIT 100'
    : `SELECT * FROM project_showcase WHERE status = 'FEATURED' ORDER BY updated_at DESC LIMIT 100`;
  return db.all(sql).map((r) => ({ ...r, tech_stack: JSON.parse(r.tech_stack_json || '[]') }));
}

export function reviewShowcaseProject(db, { showcaseId, reviewerId, status, reviewNote = '' }) {
  requireEnum(status, SHOWCASE_STATUSES, 'status');
  const row = db.get('SELECT * FROM project_showcase WHERE id = ?', [showcaseId]);
  if (!row) throw new AppError(404, 'SHOWCASE_NOT_FOUND', 'Showcase submission not found.');
  if (row.submitted_by === reviewerId) {
    throw new AppError(403, 'SELF_REVIEW_FORBIDDEN', 'Submitters cannot feature or review their own showcase project.');
  }
  db.run(
    `UPDATE project_showcase SET status = ?, reviewer_id = ?, review_note = ?, updated_at = ? WHERE id = ?`,
    [status, reviewerId, requireText(reviewNote, 'reviewNote', { min: 0, max: 1000 }), nowIso(), showcaseId],
  );
  recordAudit(db, {
    actorId: reviewerId,
    action: 'SHOWCASE_REVIEWED',
    resourceType: 'project_showcase',
    resourceId: showcaseId,
    previousState: { status: row.status },
    newState: { status },
  });
  return db.get('SELECT * FROM project_showcase WHERE id = ?', [showcaseId]);
}

// === 2. IDEA PITCHING & ROADMAP PROPOSALS ===

export function createProposal(db, {
  authorId,
  proposalType,
  targetProjectId = null,
  title,
  problemStatement,
  proposedSolution,
  technicalValueRationale,
  riskNotes = '',
  improvementWindowDays = DEFAULT_IMPROVEMENT_WINDOW_DAYS,
}) {
  requireEnum(proposalType, PROPOSAL_TYPES, 'proposalType');
  const needsTarget = ['IMPROVEMENT', 'RETAIN', 'PAUSE', 'ARCHIVE', 'REMOVAL_REVIEW'].includes(proposalType);
  if (needsTarget && !targetProjectId) {
    throw new AppError(400, 'TARGET_PROJECT_REQUIRED', `${proposalType} proposals require a targetProjectId.`);
  }
  if (targetProjectId && !db.get('SELECT id FROM projects WHERE id = ?', [targetProjectId])) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', `Project ${targetProjectId} not found.`);
  }

  // Central UNBOUND safeguard: archive/removal proposals always open a fair improvement window first.
  const isRemovalOrArchive = ['ARCHIVE', 'REMOVAL_REVIEW'].includes(proposalType);
  const initialStatus = isRemovalOrArchive ? 'IMPROVEMENT_WINDOW' : 'OPEN';
  const windowEndsAt = isRemovalOrArchive
    ? new Date(Date.now() + Math.max(7, improvementWindowDays) * 86_400_000).toISOString()
    : null;

  const id = newId('prp');
  db.run(
    `INSERT INTO community_proposals
      (id, author_id, proposal_type, target_project_id, title, problem_statement, proposed_solution,
       technical_value_rationale, risk_notes, status, improvement_window_ends_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      authorId,
      proposalType,
      targetProjectId,
      requireText(title, 'title', { min: 4, max: 180 }),
      requireText(problemStatement, 'problemStatement', { min: 8, max: 3000 }),
      requireText(proposedSolution, 'proposedSolution', { min: 8, max: 3000 }),
      requireText(technicalValueRationale, 'technicalValueRationale', { min: 8, max: 2000 }),
      requireText(riskNotes, 'riskNotes', { min: 0, max: 2000 }),
      initialStatus,
      windowEndsAt,
    ],
  );
  recordAudit(db, {
    actorId: authorId,
    action: 'PROPOSAL_CREATED',
    resourceType: 'community_proposal',
    resourceId: id,
    newState: { proposalType, targetProjectId, status: initialStatus, improvementWindowEndsAt: windowEndsAt },
  });
  return getProposalWithVotes(db, id);
}

export function getProposalWithVotes(db, proposalId, { minQuorum = DEFAULT_ADVISORY_QUORUM } = {}) {
  const row = db.get('SELECT * FROM community_proposals WHERE id = ?', [proposalId]);
  if (!row) throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposal not found.');
  const counts = db.all(
    'SELECT vote, COUNT(*) AS count FROM proposal_votes WHERE proposal_id = ? GROUP BY vote',
    [proposalId],
  );
  const tally = Object.fromEntries(VOTE_CHOICES.map((c) => [c, 0]));
  for (const r of counts) tally[r.vote] = r.count;
  const totalVotes = Object.values(tally).reduce((a, b) => a + b, 0);
  return {
    ...row,
    tally,
    totalVotes,
    bindingDecision: false,
    quorum: { required: minQuorum, met: totalVotes >= minQuorum },
    governancePrinciple: GOVERNANCE_PRINCIPLE,
  };
}

export function listProposals(db, { status = null, targetProjectId = null } = {}) {
  const clauses = [];
  const params = [];
  if (status) { clauses.push('status = ?'); params.push(status); }
  if (targetProjectId) { clauses.push('target_project_id = ?'); params.push(targetProjectId); }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.all(`SELECT id FROM community_proposals ${where} ORDER BY created_at DESC LIMIT 100`, params);
  return {
    governancePrinciple: GOVERNANCE_PRINCIPLE,
    items: rows.map((r) => getProposalWithVotes(db, r.id)),
  };
}

// === 3. COMMUNITY GOVERNANCE & VOTING ===

export function castProposalVote(db, { proposalId, userId, vote, rationale = '' }) {
  requireEnum(vote, VOTE_CHOICES, 'vote');
  const user = db.get('SELECT id, email_verified, account_state FROM users WHERE id = ?', [userId]);
  if (!user || user.account_state !== 'ACTIVE') {
    throw new AppError(403, 'ACCOUNT_INACTIVE', 'Active account required to vote.');
  }
  if (user.email_verified !== 1) {
    throw new AppError(403, 'EMAIL_VERIFICATION_REQUIRED', 'Verify your email before voting on governance proposals.');
  }
  const prop = db.get('SELECT * FROM community_proposals WHERE id = ?', [proposalId]);
  if (!prop) throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposal not found.');
  if (!['OPEN', 'IMPROVEMENT_WINDOW', 'UNDER_REVIEW'].includes(prop.status)) {
    throw new AppError(409, 'VOTING_CLOSED', `Voting is closed for proposal in state ${prop.status}.`);
  }
  const cleanRationale = requireText(rationale, 'rationale', { min: 0, max: 1000 });
  const now = nowIso();
  const existing = db.get('SELECT id FROM proposal_votes WHERE proposal_id = ? AND user_id = ?', [proposalId, userId]);
  if (existing) {
    db.run(
      `UPDATE proposal_votes SET vote = ?, rationale = ?, updated_at = ? WHERE id = ?`,
      [vote, cleanRationale, now, existing.id],
    );
  } else {
    db.run(
      `INSERT INTO proposal_votes (id, proposal_id, user_id, vote, rationale, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [newId('vot'), proposalId, userId, vote, cleanRationale, now, now],
    );
  }
  return getProposalWithVotes(db, proposalId);
}

/**
 * Concludes a proposal via authorized human decision.
 * Enforces improvement window before ARCHIVED unless emergencySecurityReason is supplied.
 */
export function decideProposal(db, { proposalId, deciderId, status, decisionNote, emergencySecurityReason = null }) {
  requireEnum(status, PROPOSAL_STATUSES, 'status');
  const prop = db.get('SELECT * FROM community_proposals WHERE id = ?', [proposalId]);
  if (!prop) throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposal not found.');
  if (prop.author_id === deciderId) {
    throw new AppError(403, 'SELF_DECISION_FORBIDDEN', 'Proposal authors cannot decide their own governance proposal.');
  }
  if (status === 'ARCHIVED' && prop.improvement_window_ends_at && prop.improvement_window_ends_at > nowIso() && !emergencySecurityReason) {
    throw new AppError(
      409,
      'IMPROVEMENT_WINDOW_ACTIVE',
      `Fair improvement window remains open until ${prop.improvement_window_ends_at}. Cannot archive early without documented emergency security justification.`,
    );
  }
  db.run(
    `UPDATE community_proposals SET status = ?, decided_by = ?, decision_note = ?, updated_at = ? WHERE id = ?`,
    [status, deciderId, requireText(decisionNote, 'decisionNote', { min: 8, max: 2000 }), nowIso(), proposalId],
  );
  recordAudit(db, {
    actorId: deciderId,
    action: 'PROPOSAL_DECIDED',
    resourceType: 'community_proposal',
    resourceId: proposalId,
    previousState: { status: prop.status },
    newState: { status, emergencyOverride: Boolean(emergencySecurityReason) },
  });
  return getProposalWithVotes(db, proposalId);
}

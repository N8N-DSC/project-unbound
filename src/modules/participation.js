import { AppError, newId, nowIso } from '../core/errors.js';
import {
  hashPassword,
  hashPasswordAsync,
  verifyPassword,
  verifyPasswordAsync,
  grantRole,
  revokeProjectRolesForUser,
  revokeUserSessions,
  signSessionToken,
} from '../core/auth.js';
import { recordAudit } from '../core/audit.js';
import { requireEmail, requireText, requireEnum, requireStringArray } from '../core/validation.js';
import { notifyUser } from './notifications.js';

export const MEMBERSHIP_STATES = ['REQUESTED', 'VERIFIED', 'ACTIVE', 'SUSPENDED', 'LEFT', 'REVOKED'];

function insertContributor(db, { cleanEmail, cleanName, passwordHash, interests, skills }) {
  const userId = newId('usr');
  db.transaction(() => {
    db.run(
      `INSERT INTO users (id, email, email_verified, password_hash, account_state, token_version)
       VALUES (?, ?, 0, ?, 'ACTIVE', 1)`,
      [userId, cleanEmail, passwordHash],
    );
    db.run(
      `INSERT INTO contributor_profiles (user_id, display_name, interests_json, skills_json)
       VALUES (?, ?, ?, ?)`,
      [userId, cleanName, JSON.stringify(interests.slice(0, 20)), JSON.stringify(skills.slice(0, 20))],
    );
    db.run(
      `INSERT INTO outbox_events (id, event_type, aggregate_type, aggregate_id, payload_json)
       VALUES (?, 'ContributorRegistered', 'user', ?, ?)`,
      [newId('evt'), userId, JSON.stringify({ userId, displayName: cleanName })],
    );
    recordAudit(db, {
      actorId: userId,
      action: 'CONTRIBUTOR_REGISTERED',
      resourceType: 'user',
      resourceId: userId,
      newState: { email: cleanEmail, displayName: cleanName, accountState: 'ACTIVE' },
    });
    notifyUser(db, {
      userId,
      eventId: `welcome:${userId}`,
      title: 'Welcome to PROJECT: UNBOUND',
      body: 'Your contributor profile is ready. Browse open projects, join any available project without shortlisting, and claim an open issue to begin.',
    });
  });
  return { id: userId, email: cleanEmail, displayName: cleanName, emailVerified: false, accountState: 'ACTIVE' };
}

export function registerContributor(db, { email, password, displayName, interests = [], skills = [] }) {
  const cleanEmail = requireEmail(email);
  const cleanName = requireText(displayName, 'displayName', { min: 2, max: 100 });
  if (db.get('SELECT id FROM users WHERE email = ?', [cleanEmail])) {
    throw new AppError(409, 'DUPLICATE_EMAIL', 'An account with this email already exists.');
  }
  return insertContributor(db, {
    cleanEmail,
    cleanName,
    passwordHash: hashPassword(password),
    interests: requireStringArray(interests, 'interests'),
    skills: requireStringArray(skills, 'skills'),
  });
}

export async function registerContributorAsync(db, { email, password, displayName, interests = [], skills = [] }) {
  const cleanEmail = requireEmail(email);
  const cleanName = requireText(displayName, 'displayName', { min: 2, max: 100 });
  if (db.get('SELECT id FROM users WHERE email = ?', [cleanEmail])) {
    throw new AppError(409, 'DUPLICATE_EMAIL', 'An account with this email already exists.');
  }
  const passwordHash = await hashPasswordAsync(password);
  return insertContributor(db, {
    cleanEmail,
    cleanName,
    passwordHash,
    interests: requireStringArray(interests, 'interests'),
    skills: requireStringArray(skills, 'skills'),
  });
}

function finalizeLogin(db, user, sessionSecret) {
  if (user.account_state !== 'ACTIVE') {
    throw new AppError(403, 'ACCOUNT_INACTIVE', `Account state is ${user.account_state}.`);
  }
  const token = signSessionToken({ sub: user.id, tv: user.token_version ?? 1 }, sessionSecret);
  recordAudit(db, {
    actorId: user.id,
    action: 'USER_LOGIN',
    resourceType: 'user',
    resourceId: user.id,
  });
  return {
    token,
    user: { id: user.id, email: user.email, emailVerified: Boolean(user.email_verified), accountState: user.account_state },
  };
}

export function loginContributor(db, { email, password }, sessionSecret) {
  const cleanEmail = requireEmail(email);
  const user = db.get('SELECT * FROM users WHERE email = ?', [cleanEmail]);
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  return finalizeLogin(db, user, sessionSecret);
}

export async function loginContributorAsync(db, { email, password }, sessionSecret) {
  const cleanEmail = requireEmail(email);
  const user = db.get('SELECT * FROM users WHERE email = ?', [cleanEmail]);
  if (!user || !(await verifyPasswordAsync(password, user.password_hash))) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  return finalizeLogin(db, user, sessionSecret);
}

export function logoutContributor(db, userId) {
  revokeUserSessions(db, userId, userId);
  return { loggedOut: true };
}

/**
 * Links an external identity strictly by verified provider + external_id (never by name similarity).
 */
export function linkExternalIdentity(db, { userId, provider, externalId, username, verified = false, actorId }) {
  if (!externalId || !provider) {
    throw new AppError(400, 'INVALID_IDENTITY', 'Provider and externalId are required.');
  }
  const conflict = db.get(
    'SELECT user_id FROM external_identities WHERE provider = ? AND external_id = ?',
    [provider, externalId],
  );
  if (conflict && conflict.user_id !== userId) {
    throw new AppError(409, 'IDENTITY_ALREADY_LINKED', 'This external identity is already linked to another account.');
  }
  if (conflict) return { alreadyLinked: true, userId };
  const id = newId('eid');
  db.run(
    `INSERT INTO external_identities (id, user_id, provider, external_id, username, verified, last_synced_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, provider, externalId, username ?? null, verified ? 1 : 0, nowIso()],
  );
  recordAudit(db, {
    actorId: actorId ?? userId,
    action: 'EXTERNAL_IDENTITY_LINKED',
    resourceType: 'external_identity',
    resourceId: id,
    newState: { userId, provider, externalId, verified },
  });
  return { id, userId, provider, externalId, verified };
}

/**
 * Open participation: eligible contributors join projects without competitive shortlisting.
 * Supports joining multiple projects and safely re-grants CONTRIBUTOR when rejoining from LEFT.
 */
export function joinProject(db, { userId, projectId, interests = [] }) {
  const project = db.get('SELECT id, participation_status, name FROM projects WHERE id = ?', [projectId]);
  if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', `Project ${projectId} not found.`);
  if (project.participation_status === 'PAUSED') {
    throw new AppError(409, 'PARTICIPATION_PAUSED', 'Project participation is currently paused.');
  }
  const existing = db.get(
    'SELECT * FROM project_memberships WHERE project_id = ? AND user_id = ?',
    [projectId, userId],
  );
  if (existing && existing.state === 'ACTIVE') return existing;
  if (existing && ['SUSPENDED', 'REVOKED'].includes(existing.state)) {
    throw new AppError(403, 'MEMBERSHIP_BLOCKED', `Membership is ${existing.state}; contact a maintainer.`);
  }
  let membership;
  db.transaction(() => {
    if (existing) {
      db.run(
        `UPDATE project_memberships SET state = 'ACTIVE', interests_json = ?, updated_at = ?, version = version + 1
         WHERE id = ?`,
        [JSON.stringify(interests.slice(0, 15)), nowIso(), existing.id],
      );
      membership = db.get('SELECT * FROM project_memberships WHERE id = ?', [existing.id]);
    } else {
      const id = newId('mem');
      db.run(
        `INSERT INTO project_memberships (id, project_id, user_id, state, interests_json)
         VALUES (?, ?, ?, 'ACTIVE', ?)`,
        [id, projectId, userId, JSON.stringify(interests.slice(0, 15))],
      );
      membership = db.get('SELECT * FROM project_memberships WHERE id = ?', [id]);
    }
    const existingGrant = db.get(
      `SELECT id FROM project_role_grants
       WHERE user_id = ? AND scope_type = 'project' AND project_id = ? AND revoked_at IS NULL`,
      [userId, projectId],
    );
    if (!existingGrant) {
      grantRole(db, {
        userId,
        scopeType: 'project',
        projectId,
        role: 'CONTRIBUTOR',
        grantedBy: userId,
        reason: 'Open participation self-join',
      });
    }
    db.run(
      `INSERT INTO outbox_events (id, event_type, aggregate_type, aggregate_id, payload_json)
       VALUES (?, 'ProjectJoined', 'project_membership', ?, ?)`,
      [newId('evt'), membership.id, JSON.stringify({ projectId, userId })],
    );
    recordAudit(db, {
      actorId: userId,
      action: 'PROJECT_JOINED',
      resourceType: 'project_membership',
      resourceId: membership.id,
      newState: { projectId, userId, state: 'ACTIVE' },
    });
  });
  return membership;
}

export function transitionMembership(db, { membershipId, newState, actorId, reason = '' }) {
  requireEnum(newState, MEMBERSHIP_STATES, 'state');
  const existing = db.get('SELECT * FROM project_memberships WHERE id = ?', [membershipId]);
  if (!existing) throw new AppError(404, 'MEMBERSHIP_NOT_FOUND', 'Membership not found.');
  db.transaction(() => {
    // Contribution history is never deleted when a contributor leaves or is revoked.
    db.run(
      `UPDATE project_memberships SET state = ?, updated_at = ?, version = version + 1 WHERE id = ?`,
      [newState, nowIso(), membershipId],
    );
    if (['SUSPENDED', 'LEFT', 'REVOKED'].includes(newState)) {
      revokeProjectRolesForUser(db, {
        userId: existing.user_id,
        projectId: existing.project_id,
        actorId,
        reason: `Membership transitioned to ${newState}: ${reason}`,
      });
    }
    recordAudit(db, {
      actorId,
      action: 'MEMBERSHIP_STATE_CHANGED',
      resourceType: 'project_membership',
      resourceId: membershipId,
      previousState: { state: existing.state },
      newState: { state: newState, reason },
    });
  });
  return db.get('SELECT * FROM project_memberships WHERE id = ?', [membershipId]);
}

export function updateContributorProfile(db, { userId, displayName, bio, interests, skills, timezone, publicProfile }) {
  const existing = db.get('SELECT * FROM contributor_profiles WHERE user_id = ?', [userId]);
  if (!existing) throw new AppError(404, 'PROFILE_NOT_FOUND', 'Contributor profile not found.');
  const nextName = displayName !== undefined ? requireText(displayName, 'displayName', { min: 2, max: 100 }) : existing.display_name;
  const nextBio = bio !== undefined ? requireText(bio, 'bio', { min: 0, max: 500 }) : existing.bio;
  const nextInterests = interests !== undefined ? JSON.stringify(requireStringArray(interests, 'interests')) : existing.interests_json;
  const nextSkills = skills !== undefined ? JSON.stringify(requireStringArray(skills, 'skills')) : existing.skills_json;
  const nextTz = timezone !== undefined ? requireText(timezone, 'timezone', { min: 2, max: 60 }) : existing.timezone;
  const nextPub = publicProfile !== undefined ? (publicProfile ? 1 : 0) : existing.public_profile;
  db.run(
    `UPDATE contributor_profiles
     SET display_name = ?, bio = ?, interests_json = ?, skills_json = ?, timezone = ?, public_profile = ?, updated_at = ?
     WHERE user_id = ?`,
    [nextName, nextBio, nextInterests, nextSkills, nextTz, nextPub, nowIso(), userId],
  );
  recordAudit(db, {
    actorId: userId,
    action: 'PROFILE_UPDATED',
    resourceType: 'contributor_profile',
    resourceId: userId,
    newState: { displayName: nextName, timezone: nextTz, publicProfile: Boolean(nextPub) },
  });
  return db.get('SELECT * FROM contributor_profiles WHERE user_id = ?', [userId]);
}

export function leaveProject(db, { userId, projectId, reason = 'Voluntary departure' }) {
  const membership = db.get(
    'SELECT * FROM project_memberships WHERE project_id = ? AND user_id = ?',
    [projectId, userId],
  );
  if (!membership) throw new AppError(404, 'MEMBERSHIP_NOT_FOUND', 'You are not a member of this project.');
  if (membership.state === 'LEFT') return membership;
  return transitionMembership(db, { membershipId: membership.id, newState: 'LEFT', actorId: userId, reason });
}

export function getContributorSummary(db, userId) {
  const user = db.get('SELECT id, email, email_verified, account_state, created_at FROM users WHERE id = ?', [userId]);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  const profile = db.get('SELECT * FROM contributor_profiles WHERE user_id = ?', [userId]);
  const memberships = db.all(
    `SELECT m.*, p.name AS project_name, p.participation_status
     FROM project_memberships m JOIN projects p ON p.id = m.project_id
     WHERE m.user_id = ? ORDER BY m.joined_at DESC`,
    [userId],
  );
  const roles = db.all(
    `SELECT id, scope_type, project_id, role, is_temporary, expires_at
     FROM project_role_grants WHERE user_id = ? AND revoked_at IS NULL`,
    [userId],
  );
  const claims = db.all(
    `SELECT c.*, i.title, i.project_id, i.status AS issue_status
     FROM issue_claims c JOIN issues i ON i.id = c.issue_id
     WHERE c.user_id = ? AND c.state = 'ACTIVE'`,
    [userId],
  );
  const collaborations = db.all(
    `SELECT col.*, i.title, i.project_id, i.status AS issue_status
     FROM issue_collaborators col JOIN issues i ON i.id = col.issue_id
     WHERE col.user_id = ? ORDER BY col.joined_at DESC`,
    [userId],
  );
  const externalIdentities = db.all(
    `SELECT id, provider, username, verified, created_at FROM external_identities WHERE user_id = ?`,
    [userId],
  );
  const contributions = db.all(
    'SELECT * FROM contributions WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
    [userId],
  );
  const byKindRows = db.all(
    'SELECT kind, COUNT(*) AS count FROM contributions WHERE user_id = ? GROUP BY kind',
    [userId],
  );
  const contributionSummary = Object.fromEntries(byKindRows.map((r) => [r.kind, r.count]));
  return { user, profile, memberships, roles, activeClaims: claims, collaborations, externalIdentities, contributions, contributionSummary };
}

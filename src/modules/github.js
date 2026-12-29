import crypto from 'node:crypto';
import { AppError, newId, nowIso, sha256Hex } from '../core/errors.js';
import { recordAudit } from '../core/audit.js';
import { enqueueJob } from './orchestration.js';

const MAX_WEBHOOK_BYTES = 2 * 1024 * 1024;
const SAFE_HEADER_RE = /^[A-Za-z0-9_.:-]+$/;

export function verifyWebhookSignature(rawBody, signatureHeader, secret) {
  if (!secret || !signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Verifies signed GitHub webhooks FIRST — NEVER inserts unauthenticated deliveryIds.
 * Validates header lengths/characters and ensures rawBody is valid JSON object.
 */
export function ingestGithubWebhook(db, { rawBody, deliveryId, eventType, signatureHeader, webhookSecret }) {
  if (!webhookSecret) {
    throw new AppError(503, 'WEBHOOK_NOT_CONFIGURED', 'GitHub webhook secret is not configured.');
  }
  if (!deliveryId || !eventType) {
    throw new AppError(400, 'INVALID_WEBHOOK', 'Missing X-GitHub-Delivery or X-GitHub-Event header.');
  }
  if (deliveryId.length > 128 || !SAFE_HEADER_RE.test(deliveryId)) {
    throw new AppError(400, 'INVALID_WEBHOOK_DELIVERY_ID', 'Invalid X-GitHub-Delivery header.');
  }
  if (eventType.length > 64 || !SAFE_HEADER_RE.test(eventType)) {
    throw new AppError(400, 'INVALID_WEBHOOK_EVENT', 'Invalid X-GitHub-Event header.');
  }
  if (typeof rawBody !== 'string' || Buffer.byteLength(rawBody, 'utf8') > MAX_WEBHOOK_BYTES) {
    throw new AppError(413, 'WEBHOOK_TOO_LARGE', 'Webhook payload exceeds 2 MB limit.');
  }
  const valid = verifyWebhookSignature(rawBody, signatureHeader, webhookSecret);
  if (!valid) {
    recordAudit(db, {
      action: 'WEBHOOK_REJECTED',
      resourceType: 'webhook',
      resourceId: deliveryId,
      result: 'DENIED',
      newState: { eventType },
    });
    throw new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Webhook signature verification failed.');
  }

  let parsedPayload;
  try {
    parsedPayload = JSON.parse(rawBody);
  } catch {
    throw new AppError(400, 'INVALID_WEBHOOK_JSON', 'Webhook body must be valid JSON.');
  }
  if (!parsedPayload || typeof parsedPayload !== 'object' || Array.isArray(parsedPayload)) {
    throw new AppError(400, 'INVALID_WEBHOOK_JSON', 'Webhook JSON body must be an object.');
  }

  const payloadHash = sha256Hex(rawBody);
  const dup = db.get(
    `SELECT id FROM webhook_deliveries WHERE provider = 'github' AND delivery_id = ?`,
    [deliveryId],
  );
  if (dup) {
    return { accepted: true, duplicate: true, deliveryId, status: 'DUPLICATE' };
  }

  const id = newId('whd');
  try {
    db.transaction(() => {
      db.run(
        `INSERT INTO webhook_deliveries (id, provider, delivery_id, event_type, signature_valid, payload_hash, status)
         VALUES (?, 'github', ?, ?, 1, ?, 'RECEIVED')`,
        [id, deliveryId, eventType, payloadHash],
      );
      db.run(
        `INSERT INTO inbox_events (id, event_id, source, event_type, payload_hash)
         VALUES (?, ?, 'github', ?, ?)`,
        [newId('inb'), `github:${deliveryId}`, eventType, payloadHash],
      );
      enqueueJob(db, {
        command: `SyncGithub:${eventType}`,
        idempotencyKey: `github-wh:${deliveryId}`,
        payload: { deliveryId, eventType, payloadHash, action: parsedPayload.action ?? null },
      });
    });
  } catch (err) {
    if (String(err.message).includes('UNIQUE constraint failed')) {
      return { accepted: true, duplicate: true, deliveryId, status: 'DUPLICATE' };
    }
    throw err;
  }
  return { accepted: true, duplicate: false, deliveryId, status: 'RECEIVED' };
}

export function isNewerVersion(candidate, existing) {
  if (!existing) return true;
  const cStr = String(candidate);
  const eStr = String(existing);
  if (/^\d+$/.test(cStr) && /^\d+$/.test(eStr)) {
    return BigInt(cStr) > BigInt(eStr);
  }
  const cTime = Date.parse(cStr);
  const eTime = Date.parse(eStr);
  if (!Number.isNaN(cTime) && !Number.isNaN(eTime)) {
    return cTime > eTime;
  }
  return cStr >= eStr;
}

/**
 * PH-01: Cross-process DB-backed atomic provisioning lock.
 * Replaces the process-local Set with a leased row in `repository_integrations`.
 */
function acquireProvisioningLease(db, { projectId, repoFullName, leaseOwner, leaseMs = 120_000 }) {
  return db.transaction(() => {
    const project = db.get('SELECT * FROM projects WHERE id = ?', [projectId]);
    if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    if (project.governance_status !== 'APPROVED') {
      throw new AppError(409, 'PROJECT_NOT_APPROVED', 'Project must be APPROVED before repository provisioning.');
    }
    const spec = db.get(
      'SELECT status FROM project_spec_versions WHERE project_id = ? AND spec_version = ?',
      [projectId, project.spec_version],
    );
    if (!spec || spec.status !== 'APPROVED') {
      throw new AppError(409, 'SPEC_NOT_APPROVED', `Project specification v${project.spec_version} must be APPROVED before provisioning.`);
    }

    const now = nowIso();
    const expires = new Date(Date.now() + leaseMs).toISOString();
    const existing = db.get('SELECT * FROM repository_integrations WHERE project_id = ?', [projectId]);

    if (existing) {
      if (existing.provisioning_state === 'VERIFIED') {
        return { acquired: false, alreadyVerified: true, integration: existing };
      }
      const res = db.run(
        `UPDATE repository_integrations
         SET lease_owner = ?, lease_expires_at = ?, updated_at = ?
         WHERE id = ? AND provisioning_state != 'VERIFIED'
           AND (lease_expires_at IS NULL OR lease_expires_at <= ?)`,
        [leaseOwner, expires, now, existing.id, now],
      );
      if (res.changes === 0) {
        throw new AppError(409, 'PROVISION_IN_PROGRESS', 'Repository provisioning is already locked by another worker.');
      }
      return { acquired: true, alreadyVerified: false, integration: db.get('SELECT * FROM repository_integrations WHERE id = ?', [existing.id]) };
    }

    const clash = db.get('SELECT id FROM repository_integrations WHERE repo_full_name = ?', [repoFullName]);
    if (clash) throw new AppError(409, 'DUPLICATE_REPO', `Repository ${repoFullName} is already mapped.`);

    const id = newId('rep');
    try {
      db.run(
        `INSERT INTO repository_integrations
          (id, project_id, repo_full_name, provisioning_state, last_completed_step, lease_owner, lease_expires_at, updated_at)
         VALUES (?, ?, ?, 'VALIDATED', 'validate', ?, ?, ?)`,
        [id, projectId, repoFullName, leaseOwner, expires, now],
      );
    } catch (err) {
      if (String(err.message).includes('UNIQUE constraint failed')) {
        throw new AppError(409, 'PROVISION_IN_PROGRESS', 'Repository provisioning lock already held by another process.');
      }
      throw err;
    }
    return { acquired: true, alreadyVerified: false, integration: db.get('SELECT * FROM repository_integrations WHERE id = ?', [id]) };
  });
}

function assertLeaseUpdate(res) {
  if (res.changes === 0) {
    throw new AppError(409, 'PROVISION_LEASE_LOST', 'Provisioning lease was lost to another worker.');
  }
}

/**
 * Idempotent cross-process repository provisioning saga.
 * - DB-backed atomic lease prevents duplicate repo creation across OS processes.
 * - All state transitions fenced on `lease_owner`.
 * - NEVER deletes a repository automatically as a rollback mechanism.
 */
export async function provisionRepositorySaga(db, { projectId, repoFullName, actorId, githubClient, leaseOwner = null, leaseMs = 120_000 }) {
  const owner = leaseOwner ?? `prov:${process.pid}:${newId('own')}`;
  const lock = acquireProvisioningLease(db, { projectId, repoFullName, leaseOwner: owner, leaseMs });
  if (lock.alreadyVerified) {
    return { integration: lock.integration, idempotentHit: true };
  }
  const integration = lock.integration;

  try {
    let externalId = integration.external_id;
    if (!externalId && !['CREATED', 'RULES_APPLIED', 'VERIFIED'].includes(integration.provisioning_state)) {
      const created = await githubClient.createRepoFromTemplate({ repoFullName });
      externalId = String(created.id);
      assertLeaseUpdate(db.run(
        `UPDATE repository_integrations
         SET external_id = ?, provisioning_state = 'CREATED', last_completed_step = 'create_repo', updated_at = ?
         WHERE id = ? AND lease_owner = ?`,
        [externalId, nowIso(), integration.id, owner],
      ));
    }
    const needsRules = integration.provisioning_state !== 'RULES_APPLIED'
      || integration.reconciliation_status === 'DRIFT';
    if (needsRules) {
      await githubClient.applyRulesetAndCodeowners({ repoFullName });
      assertLeaseUpdate(db.run(
        `UPDATE repository_integrations
         SET provisioning_state = 'RULES_APPLIED', last_completed_step = 'apply_rules', updated_at = ?
         WHERE id = ? AND lease_owner = ?`,
        [nowIso(), integration.id, owner],
      ));
    }
    const readback = await githubClient.getRepo({ repoFullName });
    if (!readback || !readback.rulesActive) {
      db.run(
        `UPDATE repository_integrations
         SET provisioning_state = 'NEEDS_APPROVAL', last_error = 'Read-back verification failed; repo preserved.',
             reconciliation_status = 'DRIFT', lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
         WHERE id = ? AND lease_owner = ?`,
        [nowIso(), integration.id, owner],
      );
      throw new AppError(502, 'PROVISION_VERIFY_FAILED', 'Read-back check failed; repository was preserved (no auto-delete).');
    }
    const now = nowIso();
    db.transaction(() => {
      assertLeaseUpdate(db.run(
        `UPDATE repository_integrations
         SET provisioning_state = 'VERIFIED', last_completed_step = 'verify', sync_status = 'SYNCED',
             reconciliation_status = 'OK', last_error = NULL, last_synced_at = ?,
             lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
         WHERE id = ? AND lease_owner = ?`,
        [now, now, integration.id, owner],
      ));
      db.run(`UPDATE projects SET github_repo = ?, updated_at = ? WHERE id = ?`, [repoFullName, now, projectId]);
      recordAudit(db, {
        actorId,
        action: 'REPOSITORY_PROVISIONED',
        resourceType: 'repository_integration',
        resourceId: integration.id,
        newState: { projectId, repoFullName, state: 'VERIFIED' },
      });
    });
    return { integration: db.get('SELECT * FROM repository_integrations WHERE id = ?', [integration.id]), idempotentHit: false };
  } catch (err) {
    if (err instanceof AppError) {
      // Clear lease cleanly on verification failure; never clear another worker's lease.
      db.run(
        `UPDATE repository_integrations SET lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
         WHERE id = ? AND lease_owner = ?`,
        [nowIso(), integration.id, owner],
      );
      throw err;
    }
    db.run(
      `UPDATE repository_integrations
       SET provisioning_state = 'NEEDS_APPROVAL', last_error = ?, lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
       WHERE id = ? AND lease_owner = ?`,
      [String(err.message), nowIso(), integration.id, owner],
    );
    throw new AppError(502, 'PROVISION_ERROR', `Provisioning halted safely (repo preserved): ${err.message}`);
  }
}

export async function reconcileRepository(db, { projectId, githubClient, actorId = null }) {
  const integration = db.get('SELECT * FROM repository_integrations WHERE project_id = ?', [projectId]);
  if (!integration) {
    return { projectId, status: 'NOT_PROVISIONED', drifted: false, issues: [] };
  }
  const issues = [];
  const actual = await githubClient.getRepo({ repoFullName: integration.repo_full_name });
  if (!actual) {
    issues.push('REPO_MISSING_ON_GITHUB');
  } else {
    if (!actual.rulesActive) issues.push('BRANCH_RULESET_DRIFT');
    if (actual.defaultBranch && actual.defaultBranch !== integration.default_branch) {
      issues.push(`DEFAULT_BRANCH_MISMATCH:${actual.defaultBranch}`);
    }
  }
  const now = nowIso();
  const status = issues.length ? 'DRIFT' : 'OK';
  db.run(
    `UPDATE repository_integrations SET reconciliation_status = ?, last_synced_at = ?, last_error = ?, updated_at = ?
     WHERE id = ?`,
    [status, now, issues.length ? issues.join('; ') : null, now, integration.id],
  );
  recordAudit(db, {
    actorId,
    action: 'REPOSITORY_RECONCILED',
    resourceType: 'repository_integration',
    resourceId: integration.id,
    newState: { status, issues },
  });
  return { projectId, repoFullName: integration.repo_full_name, status, drifted: issues.length > 0, issues };
}

export function syncPullRequestProjection(db, {
  projectId,
  externalId,
  prNumber,
  title,
  branch,
  state,
  headSha,
  changedFiles = [],
  sourceVersion,
  issueId = null,
}) {
  const existing = db.get(
    `SELECT * FROM pull_requests WHERE project_id = ? AND provider = 'github' AND external_id = ?`,
    [projectId, String(externalId)],
  );
  if (existing && existing.last_synced_version && !isNewerVersion(sourceVersion, existing.last_synced_version)) {
    return { updated: false, reason: 'STALE_VERSION_IGNORED', pullRequest: existing };
  }
  const now = nowIso();
  if (existing) {
    db.run(
      `UPDATE pull_requests
       SET title = ?, state = ?, head_sha = ?, changed_files_json = ?, last_synced_version = ?,
           last_synced_at = ?, sync_status = 'SYNCED', updated_at = ?
       WHERE id = ?`,
      [title, state, headSha, JSON.stringify(changedFiles), String(sourceVersion), now, now, existing.id],
    );
    return { updated: true, pullRequest: db.get('SELECT * FROM pull_requests WHERE id = ?', [existing.id]) };
  }
  const id = newId('pr');
  db.run(
    `INSERT INTO pull_requests
      (id, project_id, issue_id, external_id, provider, pr_number, title, branch, state, changed_files_json, head_sha, last_synced_version, last_synced_at, sync_status)
     VALUES (?, ?, ?, ?, 'github', ?, ?, ?, ?, ?, ?, ?, ?, 'SYNCED')`,
    [id, projectId, issueId, String(externalId), prNumber, title, branch, state, JSON.stringify(changedFiles), headSha, String(sourceVersion), now],
  );
  return { updated: true, pullRequest: db.get('SELECT * FROM pull_requests WHERE id = ?', [id]) };
}

export function detectPrFileOverlaps(db, projectId) {
  const openPrs = db.all(
    `SELECT id, pr_number, title, branch, changed_files_json FROM pull_requests
     WHERE project_id = ? AND state NOT IN ('MERGED','CLOSED','SUPERSEDED')`,
    [projectId],
  );
  const overlaps = [];
  for (let i = 0; i < openPrs.length; i += 1) {
    const filesA = new Set(JSON.parse(openPrs[i].changed_files_json || '[]'));
    for (let j = i + 1; j < openPrs.length; j += 1) {
      const filesB = JSON.parse(openPrs[j].changed_files_json || '[]');
      const shared = filesB.filter((f) => filesA.has(f));
      if (shared.length) {
        overlaps.push({ prA: openPrs[i].id, prB: openPrs[j].id, sharedFiles: shared });
      }
    }
  }
  return overlaps;
}

export const PR_REVIEW_VERDICTS = ['COMMENT', 'APPROVE', 'CHANGES_REQUESTED', 'AI_ADVISORY'];

export function listProjectPullRequests(db, projectId) {
  const prs = db.all(
    `SELECT * FROM pull_requests WHERE project_id = ? ORDER BY updated_at DESC LIMIT 100`,
    [projectId],
  );
  return prs.map((pr) => ({
    ...pr,
    changed_files: JSON.parse(pr.changed_files_json || '[]'),
    reviews: db.all(
      `SELECT id, reviewer_id, verdict, summary, commit_sha, created_at FROM pull_request_reviews WHERE pull_request_id = ? ORDER BY created_at DESC`,
      [pr.id],
    ),
  }));
}

export function recordPullRequestReview(db, { projectId, prId, reviewerId, verdict, summary = '', commitSha = null }) {
  if (!PR_REVIEW_VERDICTS.includes(verdict)) {
    throw new AppError(400, 'INVALID_VERDICT', `verdict must be one of: ${PR_REVIEW_VERDICTS.join(', ')}`);
  }
  const pr = db.get('SELECT * FROM pull_requests WHERE id = ? AND project_id = ?', [prId, projectId]);
  if (!pr) throw new AppError(404, 'PR_NOT_FOUND', 'Pull request not found in this project.');
  const id = newId('prv');
  const cleanSummary = String(summary ?? '').trim().slice(0, 2000);
  db.run(
    `INSERT INTO pull_request_reviews (id, pull_request_id, reviewer_id, verdict, summary, commit_sha)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, prId, verdict === 'AI_ADVISORY' ? null : reviewerId, verdict, cleanSummary, commitSha ? String(commitSha).slice(0, 64) : pr.head_sha],
  );
  recordAudit(db, {
    actorId: reviewerId,
    action: 'PR_REVIEW_RECORDED',
    resourceType: 'pull_request',
    resourceId: prId,
    newState: { verdict, commitSha: commitSha ?? pr.head_sha },
  });
  return db.get('SELECT * FROM pull_request_reviews WHERE id = ?', [id]);
}

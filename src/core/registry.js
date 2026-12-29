import fs from 'node:fs';
import path from 'node:path';
import { AppError, newId, sha256Hex } from './errors.js';

export const GOVERNANCE_STATES = ['PROPOSED', 'UNDER_REVIEW', 'APPROVED', 'PAUSED', 'ARCHIVED'];
export const DEVELOPMENT_STATES = ['PLANNING', 'ACTIVE', 'BLOCKED', 'TESTING', 'MAINTENANCE'];
export const RELEASE_STATES = ['DRAFT', 'VALIDATING', 'APPROVED', 'PUBLISHED', 'DEPLOYED', 'ROLLED_BACK'];
export const DEPLOYMENT_STATES = ['NOT_DEPLOYED', 'DEPLOYING', 'HEALTHY', 'DEGRADED', 'FAILED', 'ROLLED_BACK'];
export const MAINTENANCE_STATES = ['ACTIVE_MAINTENANCE', 'NEEDS_MAINTENANCE', 'PAUSED'];
export const PARTICIPATION_STATES = ['OPEN', 'PILOT_READY', 'SPEC_REQUIRED', 'PAUSED'];
export const RISK_CLASSES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

const EXPECTED_PROJECT_COUNT = 17;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const ALLOWED_PROJECT_KEYS = new Set([
  'id', 'number', 'name', 'description', 'problem', 'category', 'spec_version', 'spec_path',
  'governance_status', 'development_status', 'release_status', 'deployment_status', 'maintenance_status',
  'participation_status', 'risk_class', 'safety_notice', 'evaluation_metrics', 'contributor_count',
  'modules', 'tech_stack', 'github_repo', 'demo_url', 'latest_release', 'issue_counts', 'pr_counts',
  'milestones', 'updated_at',
]);

export function resolveSafeSpecPath(rootDir, specPath) {
  const specsRoot = path.resolve(rootDir, 'specs');
  const resolved = path.resolve(rootDir, String(specPath ?? ''));
  if (!resolved.startsWith(specsRoot + path.sep) || !resolved.endsWith('.md')) {
    throw new AppError(400, 'INVALID_SPEC_PATH', `spec_path must resolve to a .md file inside specs/: ${specPath}`);
  }
  // Guard against symlink escapes when the spec directory/file exists on disk.
  if (fs.existsSync(specsRoot) && fs.existsSync(resolved)) {
    const realRoot = fs.realpathSync(specsRoot);
    const realTarget = fs.realpathSync(resolved);
    if (!realTarget.startsWith(realRoot + path.sep)) {
      throw new AppError(400, 'INVALID_SPEC_PATH', `spec_path symlink escapes specs/: ${specPath}`);
    }
    return realTarget;
  }
  return resolved;
}

export function loadRegistry(registryPath) {
  const raw = fs.readFileSync(registryPath, 'utf8');
  const data = JSON.parse(raw);
  const hash = sha256Hex(raw);
  return { data, hash };
}

export function validateRegistry(registryData) {
  const errors = [];
  if (!registryData || !Array.isArray(registryData.projects)) {
    return { valid: false, errors: ['Registry must contain a projects array.'] };
  }
  if (registryData.projects.length !== EXPECTED_PROJECT_COUNT) {
    errors.push(`Expected exactly ${EXPECTED_PROJECT_COUNT} projects, found ${registryData.projects.length}.`);
  }
  const seenIds = new Set();
  const seenNums = new Set();
  for (const p of registryData.projects) {
    for (const k of Object.keys(p)) {
      if (!ALLOWED_PROJECT_KEYS.has(k)) errors.push(`${p.id}: unexpected property ${k}`);
    }
    if (!p.id || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.id)) errors.push(`Invalid project id: ${p.id}`);
    if (seenIds.has(p.id)) errors.push(`Duplicate project id: ${p.id}`);
    seenIds.add(p.id);
    if (!Number.isInteger(p.number) || p.number < 1 || p.number > 17) errors.push(`${p.id}: invalid number`);
    if (seenNums.has(p.number)) errors.push(`Duplicate project number: ${p.number}`);
    seenNums.add(p.number);
    if (!SEMVER_RE.test(String(p.spec_version ?? ''))) errors.push(`${p.id}: invalid spec_version semver`);
    if (!String(p.spec_path ?? '').startsWith('specs/') || String(p.spec_path).includes('..')) errors.push(`${p.id}: unsafe spec_path`);
    if (!ISO_RE.test(String(p.updated_at ?? '')) || Number.isNaN(Date.parse(p.updated_at))) errors.push(`${p.id}: invalid updated_at ISO UTC timestamp`);
    if (!GOVERNANCE_STATES.includes(p.governance_status)) errors.push(`${p.id}: invalid governance_status`);
    if (!DEVELOPMENT_STATES.includes(p.development_status)) errors.push(`${p.id}: invalid development_status`);
    if (!RELEASE_STATES.includes(p.release_status)) errors.push(`${p.id}: invalid release_status`);
    if (!DEPLOYMENT_STATES.includes(p.deployment_status)) errors.push(`${p.id}: invalid deployment_status`);
    if (!MAINTENANCE_STATES.includes(p.maintenance_status)) errors.push(`${p.id}: invalid maintenance_status`);
    if (!PARTICIPATION_STATES.includes(p.participation_status)) errors.push(`${p.id}: invalid participation_status`);
    if (!RISK_CLASSES.includes(p.risk_class)) errors.push(`${p.id}: invalid risk_class`);
    if (!p.safety_notice || p.safety_notice.length < 10) errors.push(`${p.id}: missing safety_notice`);
    if (!Array.isArray(p.modules) || p.modules.length === 0) errors.push(`${p.id}: must declare >=1 module`);
    if (!Array.isArray(p.tech_stack)) errors.push(`${p.id}: tech_stack must be an array`);
    if (p.demo_url !== null && p.demo_url !== undefined && !/^https:\/\//.test(p.demo_url)) {
      errors.push(`${p.id}: demo_url must be null or https://`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function syncRegistryToDb(db, registryPath, rootDir) {
  const { data, hash } = loadRegistry(registryPath);
  const check = validateRegistry(data);
  if (!check.valid) {
    throw new AppError(400, 'INVALID_REGISTRY', 'Canonical registry failed validation.', check.errors);
  }
  db.transaction(() => {
    for (const p of data.projects) {
      const absSpec = resolveSafeSpecPath(rootDir, p.spec_path);
      db.run(
        `INSERT INTO projects
          (id, project_number, name, description, problem, category, spec_version, spec_path,
           governance_status, development_status, release_status, deployment_status, maintenance_status,
           participation_status, risk_class, safety_notice, github_repo, demo_url, latest_release,
           registry_version, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name=excluded.name, description=excluded.description, problem=excluded.problem,
           category=excluded.category, spec_version=excluded.spec_version, spec_path=excluded.spec_path,
           governance_status=excluded.governance_status,
           development_status=excluded.development_status,
           release_status=excluded.release_status,
           deployment_status=excluded.deployment_status,
           maintenance_status=excluded.maintenance_status,
           participation_status=excluded.participation_status,
           risk_class=excluded.risk_class, safety_notice=excluded.safety_notice,
           github_repo=COALESCE(excluded.github_repo, projects.github_repo),
           demo_url=COALESCE(excluded.demo_url, projects.demo_url),
           latest_release=COALESCE(excluded.latest_release, projects.latest_release),
           registry_version=excluded.registry_version, updated_at=excluded.updated_at
         WHERE excluded.updated_at >= projects.updated_at`,
        [
          p.id, p.number, p.name, p.description, p.problem, p.category, p.spec_version, p.spec_path,
          p.governance_status, p.development_status, p.release_status, p.deployment_status, p.maintenance_status,
          p.participation_status, p.risk_class, p.safety_notice, p.github_repo ?? null, p.demo_url ?? null,
          p.latest_release ?? null, data.registry_version, p.updated_at,
        ],
      );
      for (const mod of p.modules) {
        db.run(
          `INSERT OR IGNORE INTO project_modules (id, project_id, slug, name)
           VALUES (?, ?, ?, ?)`,
          [newId('mod'), p.id, mod, mod],
        );
      }
      if (fs.existsSync(absSpec)) {
        const specHash = sha256Hex(fs.readFileSync(absSpec, 'utf8'));
        db.run(
          `INSERT OR IGNORE INTO project_spec_versions (id, project_id, spec_version, content_hash, spec_path, status)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [newId('spv'), p.id, p.spec_version, specHash, p.spec_path, p.spec_version === '1.0.0' ? 'UNDER_REVIEW' : 'DRAFT'],
        );
      }
    }
  });
  return { count: data.projects.length, registryVersion: data.registry_version, hash };
}

export function detectSpecDrift(db, projectId, rootDir) {
  const project = db.get('SELECT * FROM projects WHERE id = ?', [projectId]);
  if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', `Project ${projectId} not found.`);
  const absSpec = resolveSafeSpecPath(rootDir, project.spec_path);
  if (!fs.existsSync(absSpec)) {
    return { drifted: true, reason: 'SPEC_FILE_MISSING', specPath: project.spec_path };
  }
  const currentHash = sha256Hex(fs.readFileSync(absSpec, 'utf8'));
  const recorded = db.get(
    'SELECT * FROM project_spec_versions WHERE project_id = ? AND spec_version = ?',
    [projectId, project.spec_version],
  );
  if (!recorded) return { drifted: true, reason: 'SPEC_VERSION_UNRECORDED', currentHash };
  if (recorded.content_hash !== currentHash) {
    return { drifted: true, reason: 'SPEC_HASH_MISMATCH', recordedHash: recorded.content_hash, currentHash };
  }
  return { drifted: false, specVersion: project.spec_version, specStatus: recorded.status, hash: currentHash };
}

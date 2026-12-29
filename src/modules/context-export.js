import fs from 'node:fs';
import path from 'node:path';
import { AppError, newId, sha256Hex } from '../core/errors.js';
import { findSecrets } from '../core/validation.js';
import { detectSpecDrift, resolveSafeSpecPath } from '../core/registry.js';

/**
 * Generates allowlisted context exports (MARKDOWN, JSON, STARTER_PROMPT).
 * Scans ALL exported fields for secrets and marks stale/incomplete bundles explicitly.
 * Only writes a context_exports audit row when `persistRecord` is true (authenticated requests).
 */
export function buildContextExport(db, { projectId, rootDir, format = 'MARKDOWN', scope = 'FULL', actorId = null, persistRecord = true }) {
  const project = db.get('SELECT * FROM projects WHERE id = ?', [projectId]);
  if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', `Project ${projectId} not found.`);

  const modules = db.all('SELECT slug, name FROM project_modules WHERE project_id = ? ORDER BY slug', [projectId]);
  const openIssues = db.all(
    `SELECT id, title, module_slug, priority, status FROM issues WHERE project_id = ? AND status != 'CLOSED' LIMIT 50`,
    [projectId],
  );
  // Anonymous exports expose APPROVED ADRs only; PROPOSED/REJECTED drafts require authentication.
  const adrs = actorId
    ? db.all(`SELECT adr_code, title, status, decision FROM architecture_decisions WHERE project_id = ? ORDER BY created_at`, [projectId])
    : db.all(`SELECT adr_code, title, status, decision FROM architecture_decisions WHERE project_id = ? AND status = 'APPROVED' ORDER BY created_at`, [projectId]);

  const absSpec = resolveSafeSpecPath(rootDir, project.spec_path);
  const specText = fs.existsSync(absSpec) ? fs.readFileSync(absSpec, 'utf8') : '';

  const drift = detectSpecDrift(db, projectId, rootDir);
  const warnings = [];
  if (drift.drifted) warnings.push(`SPEC_DRIFT: ${drift.reason}`);
  if (project.spec_version === '0.1.0') warnings.push('SPEC_INCOMPLETE: Project still uses template v0.1.0.');
  if (!project.github_repo) warnings.push('REPO_NOT_PROVISIONED: No official GitHub repository linked yet.');

  const specHash = sha256Hex(specText);
  const payload = {
    manifest: {
      organisation: 'N8N-DSC',
      initiative: 'PROJECT: UNBOUND',
      projectId: project.id,
      specVersion: project.spec_version,
      specHash,
      registryVersion: project.registry_version,
      scope,
      format,
      isStale: drift.drifted || project.spec_version === '0.1.0',
      warnings,
      allowlistFields: ['identity', 'lifecycle', 'safety_notice', 'modules', 'open_issues', 'adrs', 'specification'],
    },
    project: {
      id: project.id,
      name: project.name,
      category: project.category,
      problem: project.problem,
      description: project.description,
      riskClass: project.risk_class,
      safetyNotice: project.safety_notice,
      githubRepo: project.github_repo,
      lifecycle: {
        governance: project.governance_status,
        development: project.development_status,
        release: project.release_status,
        deployment: project.deployment_status,
        maintenance: project.maintenance_status,
        participation: project.participation_status,
      },
    },
    modules,
    openIssues,
    adrs,
    specificationMarkdown: specText,
  };

  // Scan ENTIRE allowlisted payload (not just specText) so secrets in issues/ADRs never leak.
  const secretHits = findSecrets(JSON.stringify(payload));
  if (secretHits.length > 0) {
    throw new AppError(422, 'SECRET_IN_EXPORT', `Export blocked: detected potential secret pattern (${secretHits.join(', ')}).`);
  }

  let content;
  if (format === 'JSON') {
    content = JSON.stringify(payload, null, 2);
  } else if (format === 'STARTER_PROMPT') {
    content = [
      `You are contributing to ${project.name} (${project.id}) under N8N-DSC PROJECT: UNBOUND.`,
      `Tagline: Build beyond the obvious.`,
      `Safety rule: ${project.safety_notice}`,
      `Lifecycle: gov=${project.governance_status}, dev=${project.development_status}, spec=v${project.spec_version}`,
      warnings.length ? `WARNINGS: ${warnings.join(' | ')}` : 'FRESHNESS: Verified against recorded spec hash.',
      `Modules: ${modules.map((m) => m.slug).join(', ')}`,
      `Rules: Never commit secrets. Never modify protected main directly. Cite issue IDs. Distinguish anomalies from verified claims.`,
    ].join('\n');
  } else {
    content = [
      `# Context Export — ${project.name} (\`${project.id}\`)`,
      warnings.length ? `> **WARNING:** ${warnings.join(' | ')}` : '> **Freshness:** OK',
      `- **Spec Version:** \`${project.spec_version}\` (SHA-256: \`${specHash.slice(0, 12)}\`)`,
      `- **Risk Class:** \`${project.risk_class}\``,
      `- **Safety Notice:** ${project.safety_notice}`,
      `- **Modules:** ${modules.map((m) => `\`${m.slug}\``).join(', ')}`,
      `- **Open Issues (${openIssues.length}):** ${openIssues.map((i) => `${i.id}: ${i.title}`).join('; ') || 'None'}`,
      '',
      specText,
    ].join('\n');
  }

  const contentHash = sha256Hex(content);
  let exportId = null;
  if (persistRecord && actorId) {
    exportId = newId('exp');
    db.run(
      `INSERT INTO context_exports
        (id, project_id, format, scope, spec_version, spec_hash, registry_version, is_stale, warnings_json, content_hash, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        exportId, project.id, format, scope, project.spec_version, specHash,
        project.registry_version ?? 'unknown', payload.manifest.isStale ? 1 : 0,
        JSON.stringify(warnings), contentHash, actorId,
      ],
    );
  }
  return { exportId, manifest: payload.manifest, contentHash, content };
}

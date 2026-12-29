/**
 * Builds public/data/projects-detail.json directly from canonical registry/projects.json
 * and all 17 specs/*.md files. Single source of truth, zero fabricated metrics, zero secrets.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { loadRegistry, validateRegistry, resolveSafeSpecPath } from '../src/core/registry.js';

const root = path.resolve(import.meta.dirname, '..');
const outFile = path.join(root, 'public', 'data', 'projects-detail.json');

const TAGLINES = {
  'fine-print-assassin': 'Read between the lines. Before they cost you.',
  'reality-check': 'Spot visible deterioration early. Track change over time.',
  'bureaucracy-autopilot': 'Clear checklists and mismatch checks for Indian forms.',
  'dead-stock': 'Cut expired waste and prevent avoidable stockouts.',
  'invisible-queue': 'Honest wait-time forecasts with uncertainty bounds.',
  'ghostwriter-for-reality': 'Turn scattered promises into an accountable ledger.',
  'repair-gpt': 'Evidence-backed fault explanations and fair quote checks.',
  'lost-opportunity-radar': 'Verified scholarships, internships, and grants in time.',
  'digital-archaeologist': 'Find forgotten screenshots, PDFs, and notes — locally.',
  'silent-infrastructure-detector': 'Privacy-masked civic defect detection and clustering.',
  'reverse-insurance': 'Coverage, exclusions, and claim docs — tied to exact clauses.',
  'process-intelligence-ai': 'Surface workflow bottlenecks without employee surveillance.',
  'kaagaz-os': 'Layout-aware Indian document OCR and evidence graphs.',
  'sadak-eye': 'Longitudinal visual memory to track road repairs over time.',
  'boli-bridge': 'Honest Indic & code-switched speech intelligence benchmarks.',
  'nyay-trace': 'Chronological legal records with verifiable source citations.',
  'jugaad-lab': 'Constrained hardware ideas to safe, simulated prototypes.',
};

function parseSections(md) {
  const sections = {};
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  let cur = 'intro';
  sections[cur] = [];
  for (const line of lines) {
    const m = line.match(/^##\s+(?:\d+\.\s*)?(.+?)\s*$/);
    if (m) {
      cur = m[1].toLowerCase().trim();
      sections[cur] = sections[cur] || [];
    } else {
      sections[cur].push(line);
    }
  }
  const out = {};
  for (const [k, arr] of Object.entries(sections)) {
    out[k] = arr.join('\n').trim();
  }
  return out;
}

function pickSection(secs, ...patterns) {
  for (const p of patterns) {
    for (const [k, v] of Object.entries(secs)) {
      if (v && p.test(k)) return v;
    }
  }
  return '';
}

function extractBullets(text) {
  return String(text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- '))
    .map((l) => l.slice(2).replace(/\*\*/g, '').trim());
}

function stripInlineMd(text) {
  return String(text || '').replace(/\*\*/g, '').replace(/`([^`]+)`/g, '$1').replace(/\n+/g, ' ').trim();
}

export function buildProjectData() {
  const { data, hash: registryHash } = loadRegistry(path.join(root, 'registry', 'projects.json'));
  const check = validateRegistry(data);
  if (!check.valid) throw new Error(`Invalid registry: ${check.errors.join('; ')}`);

  const items = data.projects.map((p) => {
    const absSpec = resolveSafeSpecPath(root, p.spec_path);
    const specRaw = fs.readFileSync(absSpec, 'utf8');
    const specHash = createHash('sha256').update(specRaw).digest('hex');
    const secs = parseSections(specRaw);

    const problemText = stripInlineMd(pickSection(secs, /problem/)) || p.problem;
    const usersRaw = pickSection(secs, /target users|users/);
    const reqsRaw = pickSection(secs, /requirements/);
    const archRaw = pickSection(secs, /architecture/);
    const dataRaw = pickSection(secs, /data requirements|datasets|security, privacy & datasets/);
    const stackRaw = pickSection(secs, /technology stack/);
    const mlRaw = pickSection(secs, /ai\/ml|evaluation/);
    const secRaw = pickSection(secs, /security/);
    const repoRaw = pickSection(secs, /repository structure/);
    const testRaw = pickSection(secs, /testing/);
    const activationRaw = pickSection(secs, /activation/);
    const scopeRaw = pickSection(secs, /scope/);

    const reqBullets = extractBullets(reqsRaw);
    const functional = reqBullets.filter((b) => /^FR\d+/i.test(b));
    const nonFunctional = reqBullets.filter((b) => /^NFR\d+/i.test(b));
    const otherReqs = reqBullets.filter((b) => !/^(N?FR)\d+/i.test(b));

    const capabilities = (functional.length ? functional : p.modules.map((m) => `${m.replaceAll('-', ' ')}: planned core module inside ${p.name}`)).slice(0, 8).map((line, i) => {
      const clean = stripInlineMd(line);
      const colon = clean.indexOf(':');
      const name = colon > 0 && colon < 42 ? clean.slice(0, colon).trim() : (p.modules[i] || `Capability ${i + 1}`).replaceAll('-', ' ');
      const desc = colon > 0 && colon < 42 ? clean.slice(colon + 1).trim() : clean;
      return { name, description: desc, state: 'Planned' };
    });

    const specSectionsPresent = Object.keys(secs).filter((k) => k !== 'intro' && secs[k].length > 20).length;

    return {
      id: p.id,
      number: p.number,
      name: p.name,
      slug: p.id,
      tagline: TAGLINES[p.id] || p.category,
      shortDescription: p.description,
      problem: p.problem,
      problemStatement: problemText,
      whyItMatters: `Without structured tooling, ${p.problem.charAt(0).toLowerCase()}${p.problem.slice(1)} This creates preventable cost, delay, or safety risk for everyday users.`,
      proposedSolution: stripInlineMd(archRaw ? `${p.description} Planned pipeline: ${p.modules.join(' → ')}.` : p.description),
      expectedOutcomes: p.evaluation_metrics.map((m) => `Measurable target (not yet achieved): track ${m} against a documented baseline before release.`),
      targetUsers: extractBullets(usersRaw).length ? extractBullets(usersRaw).map(stripInlineMd) : ['Students, volunteers, and everyday users impacted by this problem domain.'],
      category: p.category,
      techStack: p.tech_stack,
      modules: p.modules,
      capabilities,
      architecture: {
        status: 'Proposed',
        summary: stripInlineMd(archRaw) || p.modules.join(' → '),
        pipeline: p.modules,
        repoStructure: stripInlineMd(repoRaw) || '.github/, src/, tests/, notebooks/, configs/, docs/, scripts/, data/',
        dataFlow: p.modules.map((m, idx) => ({
          step: idx + 1,
          component: m,
          responsibility: idx === 0
            ? 'Ingest, validate & normalise inputs (strict privacy checks)'
            : idx === p.modules.length - 1
              ? 'Present evidence-backed outputs, evaluation, or docs for human review'
              : `Process stage ${idx + 1} within proposed ${p.name} pipeline`,
        })),
      },
      requirements: {
        functional: (functional.length ? functional : otherReqs).map(stripInlineMd),
        nonFunctional: nonFunctional.map(stripInlineMd),
        scope: stripInlineMd(scopeRaw) || 'Defined in canonical spec v1.0.0.',
      },
      aiMl: {
        applicable: /ai|ml|ocr|vision|nlp|speech|forecast|semantic|retrieval|mining/i.test(`${p.category} ${p.description} ${p.tech_stack.join(' ')}`),
        notes: stripInlineMd(mlRaw) || 'Deterministic core first; optional AI strictly advisory.',
        metrics: p.evaluation_metrics,
      },
      dataGovernance: stripInlineMd(dataRaw) || 'Synthetic, public, or explicitly consented datasets only. Zero real personal data committed.',
      securityPrivacy: stripInlineMd(secRaw) || p.safety_notice,
      testingRequirements: stripInlineMd(testRaw) || `Automated unit, regression, and domain evaluation checks for: ${p.evaluation_metrics.join(', ')}.`,
      activationCriteria: stripInlineMd(activationRaw) || 'Requires approved v1.0.0 spec, named Project Lead + Backup Maintainer, and Gate 0 closure.',
      stackDetails: stripInlineMd(stackRaw) || p.tech_stack.join(', '),
      riskClass: p.risk_class,
      safetyNotice: p.safety_notice,
      evaluationMetrics: p.evaluation_metrics,
      milestones: p.milestones.map((m, i) => ({
        id: `${p.id}-m${i + 1}`,
        title: m,
        status: /completed/i.test(m) ? 'Draft Complete' : 'Planned',
        objective: i === 0 ? 'Establish clear scope, safety boundaries, and evaluation plan.' : 'Awaiting governance approval and project activation.',
        acceptanceCriteria: i === 0 ? 'Spec v1.0.0 merged & hashed in registry.' : 'Approved spec + named owners + Gate 0 closure.',
        startDate: null,
        targetDate: null,
      })),
      lifecycle: {
        governance: p.governance_status,
        development: p.development_status,
        release: p.release_status,
        deployment: p.deployment_status,
        maintenance: p.maintenance_status,
        participation: p.participation_status,
      },
      links: {
        githubRepo: p.github_repo,
        demoUrl: p.demo_url,
        latestRelease: p.latest_release,
        specPath: p.spec_path,
        specGithubUrl: `https://github.com/N8N-DSC/project-unbound/blob/main/${p.spec_path}`,
      },
      specVersion: p.spec_version,
      specSha256: specHash,
      intelligence: {
        specSectionsPresent,
        specStatus: p.governance_status === 'APPROVED' ? 'Approved' : p.governance_status === 'UNDER_REVIEW' ? 'Under Review' : 'Draft',
        activationReadiness: 'Blocked (Gate 0 OPEN — named owners & approvals pending)',
        repositoryStatus: p.github_repo ? 'Provisioned' : 'Not provisioned yet',
        securityReviewStatus: 'Not yet reviewed',
        documentationReadiness: `Spec v${p.spec_version} drafted (${specSectionsPresent} sections); contributor docs pending activation`,
      },
      updatedAt: p.updated_at,
    };
  });

  const payload = {
    schemaVersion: '1.0.0',
    organisation: 'N8N-DSC',
    initiative: 'PROJECT: UNBOUND',
    license: 'MIT',
    registryVersion: data.registry_version,
    registrySha256: registryHash,
    generatedAt: data.updated_at,
    total: items.length,
    projects: items,
  };

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return { count: items.length, bytes: Buffer.byteLength(JSON.stringify(payload, null, 2)) };
}

if (process.argv[1]?.endsWith('build-project-data.js')) {
  const r = buildProjectData();
  console.log(`Built public/data/projects-detail.json: ${r.count} projects (${Math.round(r.bytes / 1024)} KB)`);
}

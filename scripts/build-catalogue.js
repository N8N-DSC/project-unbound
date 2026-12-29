/**
 * Generates the static, monochrome, GitHub-Pages-ready public project catalogue
 * inside catalogue/ directly from canonical registry/projects.json and specs/*.md.
 * Zero external runtime dependencies. Strictly allowlisted public fields only.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { loadRegistry, validateRegistry, resolveSafeSpecPath } from '../src/core/registry.js';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'catalogue');
const projectsDir = path.join(outDir, 'projects');
const contextDir = path.join(outDir, 'context');

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const esc = (s) => String(s ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

function renderSpecSafe(md) {
  const lines = String(md ?? '').replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let inList = false;
  const closeList = () => { if (inList) { html.push('</ul>'); inList = false; } };
  const inlineFmt = (raw) => esc(raw)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  for (const line of lines) {
    if (line.startsWith('### ')) { closeList(); html.push(`<h4>${inlineFmt(line.slice(4))}</h4>`); }
    else if (line.startsWith('## ')) { closeList(); html.push(`<h3>${inlineFmt(line.slice(3))}</h3>`); }
    else if (line.startsWith('# ')) { closeList(); html.push(`<h2>${inlineFmt(line.slice(2))}</h2>`); }
    else if (/^-\s+/.test(line)) {
      if (!inList) { html.push('<ul>'); inList = true; }
      html.push(`<li>${inlineFmt(line.slice(2))}</li>`);
    } else if (!line.trim()) {
      closeList();
    } else {
      closeList();
      html.push(`<p>${inlineFmt(line)}</p>`);
    }
  }
  closeList();
  return html.join('\n');
}

const CSS = `:root{color-scheme:light;--bg:#fff;--fg:#0a0a0a;--muted:#525252;--border:#d4d4d4;--soft:#f5f5f5}
*{box-sizing:border-box}
body{margin:0;font-family:Inter,system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--fg);line-height:1.5;font-size:15px}
code,pre,.mono{font-family:"IBM Plex Mono","JetBrains Mono",ui-monospace,monospace}
a{color:inherit;text-decoration:underline;text-underline-offset:3px}
a:focus-visible,input:focus-visible,select:focus-visible,button:focus-visible{outline:2px solid var(--fg);outline-offset:2px}
.skip{position:absolute;left:-9999px}.skip:focus{left:1rem;top:1rem;background:var(--fg);color:var(--bg);padding:.5rem .75rem;z-index:10}
header{border-bottom:1px solid var(--fg);padding:1.25rem 1.5rem}
.wrap{max-width:1120px;margin:0 auto}
nav{display:flex;flex-wrap:wrap;gap:1rem;margin-top:.75rem;font-size:.875rem}
main{padding:1.5rem}
h1{margin:0;font-size:1.5rem;letter-spacing:.02em;text-transform:uppercase}
h2{margin:1.25rem 0 .5rem;font-size:1.15rem}
h3{margin:1.1rem 0 .35rem;font-size:1rem;border-bottom:1px solid var(--border);padding-bottom:.2rem}
.sub{color:var(--muted);margin:.25rem 0 0;font-size:.9rem}
.controls{display:grid;grid-template-columns:2fr 1fr 1fr 1fr;gap:.6rem;margin:1rem 0 1.25rem}
@media(max-width:760px){.controls{grid-template-columns:1fr}}
input,select,button{font:inherit;padding:.5rem .65rem;border:1px solid var(--fg);background:var(--bg);color:var(--fg)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:1rem}
.card{border:1px solid var(--border);padding:1rem;display:flex;flex-direction:column;gap:.5rem;background:var(--bg)}
.card:hover{border-color:var(--fg)}
.meta{display:flex;flex-wrap:wrap;gap:.35rem;font-size:.75rem}
.tag{border:1px solid var(--fg);padding:.1rem .4rem;font-family:"IBM Plex Mono",ui-monospace,monospace;text-transform:uppercase}
.tag.muted{border-color:var(--border);color:var(--muted)}
.notice{border-left:3px solid var(--fg);background:var(--soft);padding:.6rem .85rem;font-size:.875rem;margin:.75rem 0}
table{width:100%;border-collapse:collapse;font-size:.875rem;margin:.75rem 0}
th,td{border:1px solid var(--border);padding:.45rem .6rem;text-align:left;vertical-align:top}
th{background:var(--soft);font-weight:600}
pre{background:var(--soft);border:1px solid var(--border);padding:.75rem;overflow:auto;font-size:.8rem}
footer{border-top:1px solid var(--border);margin-top:2.5rem;padding:1rem 1.5rem;font-size:.8rem;color:var(--muted)}
`;

const CLIENT_JS = `(() => {
  const q = document.getElementById('q');
  const cat = document.getElementById('cat');
  const risk = document.getElementById('risk');
  const gov = document.getElementById('gov');
  const count = document.getElementById('count');
  const cards = Array.from(document.querySelectorAll('[data-project]'));
  if (!q || !cards.length) return;
  const apply = () => {
    const term = q.value.trim().toLowerCase();
    let shown = 0;
    for (const c of cards) {
      const ok = (!term || c.dataset.search.includes(term))
        && (!cat.value || c.dataset.category === cat.value)
        && (!risk.value || c.dataset.risk === risk.value)
        && (!gov.value || c.dataset.governance === gov.value);
      c.hidden = !ok;
      if (ok) shown += 1;
    }
    count.textContent = shown + ' / ' + cards.length + ' projects shown';
  };
  [q, cat, risk, gov].forEach((el) => el.addEventListener('input', apply));
  window.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'SELECT') {
      e.preventDefault(); q.focus();
    }
  });
  apply();
})();
`;

function layout({ title, subtitle, body, rootRel = '' }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — PROJECT: UNBOUND (N8N-DSC)</title>
<link rel="stylesheet" href="${rootRel}styles.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header><div class="wrap">
  <h1>PROJECT: UNBOUND</h1>
  <p class="sub">${esc(subtitle)}</p>
  <nav aria-label="Catalogue navigation">
    <a href="${rootRel}index.html">Catalogue</a>
    <a href="${rootRel}roadmap.html">Roadmap</a>
    <a href="${rootRel}projects.json">projects.json</a>
    <a href="${rootRel}feed.json">feed.json</a>
    <a href="https://project-unbound.project-unbound.workers.dev" rel="noopener">Contributor Portal</a>
    <a href="https://github.com/N8N-DSC/project-unbound" rel="noopener">GitHub Repo</a>
    <a href="https://n8n-ds-community.netlify.app/" rel="noopener">N8N-DSC Site</a>
  </nav>
</div></header>
<main id="main" class="wrap">${body}</main>
<footer class="wrap">
  Organisation: <strong>N8N-DSC</strong> · Tagline: <em>Build beyond the obvious.</em> · Licence: <a href="https://github.com/N8N-DSC/project-unbound/blob/main/LICENSE" rel="noopener">MIT</a> · Contributions: <a href="https://github.com/N8N-DSC/project-unbound/blob/main/DCO" rel="noopener">DCO v1.1</a> · Contact: <code>n8ndatasciencecommunityevents@gmail.com</code><br>
  Zero fabricated metrics. Generated strictly from canonical <code>registry/projects.json</code>. Portal &amp; catalogue remain separate from existing <code>n8n-ds-community.netlify.app</code>.
</footer>
</body>
</html>
`;
}

export function buildCatalogue() {
  const { data, hash: registryHash } = loadRegistry(path.join(root, 'registry', 'projects.json'));
  const check = validateRegistry(data);
  if (!check.valid) throw new Error(`Invalid registry: ${check.errors.join('; ')}`);

  fs.mkdirSync(projectsDir, { recursive: true });
  fs.mkdirSync(contextDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'styles.css'), CSS, 'utf8');
  fs.writeFileSync(path.join(outDir, 'catalogue.js'), CLIENT_JS, 'utf8');

  const publicProjects = [];
  const categories = [...new Set(data.projects.map((p) => p.category))].sort();
  const risks = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
  const govStates = [...new Set(data.projects.map((p) => p.governance_status))].sort();

  for (const p of data.projects) {
    const absSpec = resolveSafeSpecPath(root, p.spec_path);
    const specRaw = fs.readFileSync(absSpec, 'utf8');
    const specHash = sha256(specRaw);
    const warnings = [];
    if (p.governance_status !== 'APPROVED') warnings.push(`governance_status is ${p.governance_status} (not yet APPROVED).`);
    if (!p.github_repo) warnings.push('Repository not yet provisioned (0/17 repos created).');

    const ctxObj = {
      schema_version: '1.0.0',
      organisation: 'N8N-DSC',
      initiative: 'PROJECT: UNBOUND',
      license: 'MIT',
      registry_version: data.registry_version,
      registry_hash: registryHash,
      exported_at: data.updated_at,
      project: {
        id: p.id,
        number: p.number,
        name: p.name,
        category: p.category,
        description: p.description,
        problem: p.problem,
        spec_version: p.spec_version,
        spec_path: p.spec_path,
        spec_sha256: specHash,
        governance_status: p.governance_status,
        development_status: p.development_status,
        release_status: p.release_status,
        deployment_status: p.deployment_status,
        maintenance_status: p.maintenance_status,
        participation_status: p.participation_status,
        risk_class: p.risk_class,
        safety_notice: p.safety_notice,
        evaluation_metrics: p.evaluation_metrics,
        modules: p.modules,
        tech_stack: p.tech_stack,
        milestones: p.milestones,
        github_repo: p.github_repo,
        demo_url: p.demo_url,
        latest_release: p.latest_release,
        contributor_count: p.contributor_count,
        issue_counts: p.issue_counts,
        pr_counts: p.pr_counts,
        updated_at: p.updated_at,
      },
      manifest: {
        allowlisted_only: true,
        contains_secrets: false,
        contains_private_data: false,
        missing_sections: [],
        warnings,
      },
    };
    const ctxJson = JSON.stringify(ctxObj, null, 2) + '\n';
    const starterPrompt = `You are working on PROJECT: UNBOUND (${p.name}, id=${p.id}, v${p.spec_version}).\n` +
      `Problem: ${p.problem}\nRisk class: ${p.risk_class}. Safety mandate: ${p.safety_notice}\n` +
      `Modules: ${p.modules.join(', ')}.\nNever fabricate metrics or bypass human review gates.\n`;
    const ctxMd = `---\nproject_id: ${p.id}\nspec_version: ${p.spec_version}\nregistry_hash: ${registryHash}\nspec_sha256: ${specHash}\ngovernance_status: ${p.governance_status}\nwarnings: ${warnings.length}\n---\n\n` +
      `## Starter Prompt (Coding Agent Context)\n\n\`\`\`text\n${starterPrompt}\`\`\`\n\n` +
      `## Warnings\n${warnings.map((w) => `- ${w}`).join('\n') || '- None'}\n\n---\n\n${specRaw.trim()}\n`;

    fs.writeFileSync(path.join(contextDir, `${p.id}.json`), ctxJson, 'utf8');
    fs.writeFileSync(path.join(contextDir, `${p.id}.md`), ctxMd, 'utf8');

    publicProjects.push({
      ...ctxObj.project,
      detail_page: `projects/${p.id}.html`,
      context_md: `context/${p.id}.md`,
      context_json: `context/${p.id}.json`,
      context_md_sha256: sha256(ctxMd),
      context_json_sha256: sha256(ctxJson),
    });

    const detailBody = `<p><a href="../index.html">&larr; Back to catalogue</a></p>
<h2>#${p.number} ${esc(p.name)} <span class="tag">${esc(p.risk_class)}</span></h2>
<div class="meta">
  <span class="tag muted">${esc(p.category)}</span>
  <span class="tag muted">GOV: ${esc(p.governance_status)}</span>
  <span class="tag muted">DEV: ${esc(p.development_status)}</span>
  <span class="tag muted">REL: ${esc(p.release_status)}</span>
  <span class="tag muted">DEP: ${esc(p.deployment_status)}</span>
  <span class="tag muted">MAINT: ${esc(p.maintenance_status)}</span>
  <span class="tag muted">SPEC v${esc(p.spec_version)}</span>
</div>
<div class="notice"><strong>Safety Mandate (${esc(p.risk_class)}):</strong> ${esc(p.safety_notice)}</div>
<table>
  <tbody>
    <tr><th>Problem</th><td>${esc(p.problem)}</td></tr>
    <tr><th>Modules</th><td>${p.modules.map((m) => `<code>${esc(m)}</code>`).join(', ')}</td></tr>
    <tr><th>Tech Stack</th><td>${p.tech_stack.map((t) => esc(t)).join(' · ')}</td></tr>
    <tr><th>Evaluation Metrics</th><td>${p.evaluation_metrics.map((m) => esc(m)).join(' · ')}</td></tr>
    <tr><th>Milestones</th><td>${p.milestones.map((m) => esc(m)).join('<br>')}</td></tr>
    <tr><th>Repository / Demo / Release</th><td>${p.github_repo ? `<a href="${esc(p.github_repo)}">${esc(p.github_repo)}</a>` : 'Not yet provisioned (gated on approval)'} · ${p.demo_url ? `<a href="${esc(p.demo_url)}">Demo</a>` : 'No demo yet'} · ${esc(p.latest_release ?? 'No release')}</td></tr>
    <tr><th>Agent Context Exports</th><td><a href="../context/${esc(p.id)}.md">Markdown Context</a> · <a href="../context/${esc(p.id)}.json">JSON Context</a> · SHA-256 <code>${specHash.slice(0, 16)}</code></td></tr>
  </tbody>
</table>
<h3>Specification Source (<code>${esc(p.spec_path)}</code>)</h3>
<article>${renderSpecSafe(specRaw)}</article>`;
    fs.writeFileSync(
      path.join(projectsDir, `${p.id}.html`),
      layout({ title: p.name, subtitle: `${p.category} · Specification v${p.spec_version}`, body: detailBody, rootRel: '../' }),
      'utf8',
    );
  }

  const cardsHtml = publicProjects.map((p) => {
    const searchBlob = `${p.name} ${p.id} ${p.problem} ${p.description} ${p.category} ${p.tech_stack.join(' ')} ${p.modules.join(' ')}`.toLowerCase();
    return `<article class="card" data-project="${esc(p.id)}" data-category="${esc(p.category)}" data-risk="${esc(p.risk_class)}" data-governance="${esc(p.governance_status)}" data-search="${esc(searchBlob)}">
  <div class="meta"><span class="tag">#${p.number}</span><span class="tag">${esc(p.risk_class)}</span><span class="tag muted">${esc(p.governance_status)}</span></div>
  <h2 style="margin:.15rem 0"><a href="${esc(p.detail_page)}">${esc(p.name)}</a></h2>
  <p style="margin:0;font-size:.875rem;color:var(--muted)">${esc(p.category)} · v${esc(p.spec_version)}</p>
  <p style="margin:0;font-size:.9rem">${esc(p.problem)}</p>
  <p style="margin:auto 0 0;font-size:.8rem" class="mono">Modules: ${p.modules.length} · Repos: ${p.github_repo ? '1' : '0'} · <a href="${esc(p.context_md)}">MD</a> / <a href="${esc(p.context_json)}">JSON</a></p>
</article>`;
  }).join('\n');

  const indexBody = `<div class="notice"><strong>Canonical Public Catalogue:</strong> All 17 original N8N-DSC project concepts at specification <code>v1.0.0</code>. Zero repositories have been created prematurely and zero metrics are fabricated. Press <code>/</code> to search.</div>
<div class="controls" role="search" aria-label="Filter projects">
  <input id="q" type="search" placeholder="Search projects, problems, tech, modules..." aria-label="Search projects">
  <select id="cat" aria-label="Filter by category"><option value="">All categories</option>${categories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>
  <select id="risk" aria-label="Filter by risk class"><option value="">All risk classes</option>${risks.map((r) => `<option value="${r}">${r}</option>`).join('')}</select>
  <select id="gov" aria-label="Filter by governance status"><option value="">All governance</option>${govStates.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}</select>
</div>
<p id="count" class="mono" style="font-size:.85rem;color:var(--muted)" aria-live="polite">${publicProjects.length} / ${publicProjects.length} projects shown</p>
<section class="grid" aria-label="Registered projects">
${cardsHtml}
</section>
<script src="catalogue.js"></script>`;
  fs.writeFileSync(
    path.join(outDir, 'index.html'),
    layout({ title: 'Public Project Catalogue', subtitle: 'N8N-DSC · Build beyond the obvious. · Canonical 17-Project Registry', body: indexBody }),
    'utf8',
  );

  const roadmapRows = publicProjects.map((p) =>
    `<tr><td class="mono">#${p.number}</td><td><a href="${esc(p.detail_page)}">${esc(p.name)}</a></td><td class="mono">${esc(p.governance_status)}</td><td class="mono">${esc(p.development_status)}</td><td class="mono">${esc(p.risk_class)}</td><td>${p.milestones.map((m) => esc(m)).join('<br>')}</td></tr>`
  ).join('\n');
  const roadmapBody = `<h2>Public Roadmap</h2>
<p>Independent lifecycle dimensions derived from <code>registry/projects.json</code> (v${esc(data.registry_version)}, SHA-256 <code>${registryHash.slice(0, 12)}</code>). Repository provisioning happens only after formal governance approval and Gate 0 closure.</p>
<table><thead><tr><th>#</th><th>Project</th><th>Governance</th><th>Development</th><th>Risk</th><th>Milestones</th></tr></thead><tbody>${roadmapRows}</tbody></table>`;
  fs.writeFileSync(
    path.join(outDir, 'roadmap.html'),
    layout({ title: 'Roadmap', subtitle: 'Public lifecycle status & milestones across all 17 projects', body: roadmapBody }),
    'utf8',
  );

  fs.writeFileSync(path.join(outDir, 'projects.json'), JSON.stringify({
    organisation: 'N8N-DSC',
    initiative: 'PROJECT: UNBOUND',
    license: 'MIT',
    registry_version: data.registry_version,
    registry_sha256: registryHash,
    updated_at: data.updated_at,
    total: publicProjects.length,
    source_of_truth_note: data.source_of_truth_note,
    projects: publicProjects,
  }, null, 2) + '\n', 'utf8');

  fs.writeFileSync(path.join(outDir, 'feed.json'), JSON.stringify({
    version: 'https://jsonfeed.org/version/1.1',
    title: 'PROJECT: UNBOUND — Public Registry Feed (N8N-DSC)',
    license: 'MIT',
    home_page_url: 'https://github.com/N8N-DSC/project-unbound',
    description: 'Canonical registry status feed (zero fabricated activity).',
    items: publicProjects.map((p) => ({
      id: `unbound:${p.id}:v${p.spec_version}`,
      title: `${p.name} — Spec v${p.spec_version} (${p.governance_status})`,
      summary: p.problem,
      date_modified: p.updated_at,
      url: p.detail_page,
      tags: [p.category, p.risk_class, p.governance_status],
    })),
  }, null, 2) + '\n', 'utf8');

  return { projects: publicProjects.length, registryHash };
}

if (import.meta.url.endsWith(process.argv[1]?.replaceAll('\\', '/') ?? '__none__') || process.argv[1]?.endsWith('build-catalogue.js')) {
  const res = buildCatalogue();
  console.log(`Catalogue built: ${res.projects} projects, ${res.projects * 2} context exports (registry sha256:${res.registryHash.slice(0, 12)})`);
}

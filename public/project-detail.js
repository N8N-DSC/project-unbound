/**
 * Reusable Full-Page 8-Tab Project Detail Workspace for PROJECT: UNBOUND.
 * ONE template, populated dynamically from canonical public/data/projects-detail.json
 * plus live API data (/api/projects/:id, /issues, /prs, /proposals).
 * Zero fabricated metrics, zero mock threads, strict CSP-safe ('self').
 */

const TABS = [
  ['overview', 'Overview'],
  ['roadmap', 'Roadmap'],
  ['tasks', 'Tasks'],
  ['team', 'Team'],
  ['research', 'Research'],
  ['discussions', 'Discussions'],
  ['docs', 'Docs'],
  ['activity', 'Activity'],
];

const DOC_CATS = [
  ['overview', 'Getting Started & Overview'],
  ['requirements', 'Requirements & Scope'],
  ['architecture', 'Architecture & Data Flow'],
  ['data', 'Data & Governance'],
  ['security', 'Security & Privacy'],
  ['testing', 'Testing & Evaluation'],
  ['repo', 'Repository Structure'],
  ['activation', 'Activation & Maintenance'],
  ['export', 'AI Agent Context Export'],
];

const esc = (s) => String(s ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

function getFollowedSet() {
  try {
    return new Set(JSON.parse(localStorage.getItem('unbound_followed') || '[]'));
  } catch {
    return new Set();
  }
}

function toggleFollow(projectId) {
  const s = getFollowedSet();
  if (s.has(projectId)) s.delete(projectId);
  else s.add(projectId);
  localStorage.setItem('unbound_followed', JSON.stringify([...s]));
  return s.has(projectId);
}

function lifecycleBadge(gov) {
  if (gov === 'APPROVED') return '<span class="pill ok-pill">Approved</span>';
  if (gov === 'UNDER_REVIEW') return '<span class="pill warn-pill">Under Review</span>';
  if (gov === 'ARCHIVED') return '<span class="pill err-pill">Archived</span>';
  return '<span class="pill">Proposed</span>';
}

export async function renderProjectDetailView(container, ctx) {
  const {
    projectId,
    detail,
    liveProject,
    tab = 'overview',
    docCat = 'overview',
    taskView = 'list',
    taskFilter = '',
    activityFilter = 'ALL',
    vis,
    isMember,
    myClaims,
    signedIn,
    onBack,
    onTab,
    onDocCat,
    onTaskView,
    onTaskFilter,
    onActivityFilter,
    onJoin,
    onOpenAuth,
    onRefresh,
    api,
    showStatus,
    relativeTime,
    proposals = [],
  } = ctx;

  if (!detail) {
    container.innerHTML = `<div class="surface-card"><p class="err-txt">Project <code>${esc(projectId)}</code> not found in canonical registry.</p><button type="button" class="btn-outline-sm" id="pd-back-err">&larr; Back to Projects</button></div>`;
    container.querySelector('#pd-back-err').onclick = onBack;
    return;
  }

  const d = detail;
  const live = liveProject?.project || {};
  const issues = liveProject?.issues || [];
  const adrs = liveProject?.adrs || [];
  const contribs = liveProject?.contributions || [];
  const prs = liveProject?.prs || [];
  const openCount = issues.filter((i) => i.status === 'OPEN').length;
  const blockedCount = issues.filter((i) => i.status === 'BLOCKED').length;
  const memberCount = Number(live.contributor_count ?? 0);
  const followed = getFollowedSet().has(d.id);
  const projProposals = proposals.filter((p) => p.target_project_id === d.id);

  // Build real chronological activity stream from actual backend records
  const activityItems = [
    ...issues.map((i) => ({ type: 'TASKS', label: `Task [${i.status}]: ${i.title}`, ts: i.created_at || i.updated_at })),
    ...contribs.map((c) => ({ type: 'CONTRIBUTIONS', label: `[${c.kind}] ${c.summary}`, ts: c.created_at })),
    ...adrs.map((a) => ({ type: 'ADRS', label: `ADR ${a.adr_code} [${a.status}]: ${a.title}`, ts: a.approved_at || a.created_at })),
    ...prs.map((p) => ({ type: 'PRS', label: `PR #${p.pr_number || '?'} [${p.state}]: ${p.title}`, ts: p.updated_at })),
  ].sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || '')));
  const filteredActivity = activityFilter === 'ALL' ? activityItems : activityItems.filter((a) => a.type === activityFilter);

  const repoBtn = d.links.githubRepo
    ? `<a class="btn-outline-sm" href="${esc(d.links.githubRepo)}" target="_blank" rel="noopener noreferrer">Repository &#8599;</a>`
    : '<span class="pill" title="Repository will be provisioned only after governance approval">Repo: Not provisioned</span>';
  const demoBtn = d.links.demoUrl
    ? `<a class="btn-outline-sm" href="${esc(d.links.demoUrl)}" target="_blank" rel="noopener noreferrer">Live Demo &#8599;</a>`
    : '<span class="pill">Demo: Not deployed</span>';

  let tabBody = '';

  if (tab === 'overview') {
    tabBody = `
      <div class="pd-overview-grid">
        <div class="pd-main-col">
          <div class="surface-card">
            <h2 class="card-section-title">Problem Statement</h2>
            <p class="pd-prose">${esc(d.problemStatement)}</p>
            <h3 class="pd-subhead">Why It Matters</h3>
            <p class="pd-prose">${esc(d.whyItMatters)}</p>
          </div>

          <div class="surface-card">
            <h2 class="card-section-title">Proposed Solution</h2>
            <p class="pd-prose">${esc(d.proposedSolution)}</p>
            <h3 class="pd-subhead">Expected Outcomes <span class="pill">Not yet achieved</span></h3>
            <ul class="mono-list">${d.expectedOutcomes.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>
          </div>

          <div class="surface-card">
            <h2 class="card-section-title">Target Users &amp; Use Cases</h2>
            <div class="pd-list-grid">
              ${d.targetUsers.map((u) => `<div class="pd-mini-card">${esc(u)}</div>`).join('')}
            </div>
          </div>

          <div class="surface-card">
            <div class="section-head" style="margin-bottom:10px;">
              <h2>Core Capabilities (${d.capabilities.length})</h2>
              <span class="pill">All Planned</span>
            </div>
            <div class="pd-cap-grid">
              ${d.capabilities.map((c) => `
                <div class="pd-cap-card">
                  <div class="pd-cap-top"><strong>${esc(c.name)}</strong><span class="pill">${esc(c.state)}</span></div>
                  <p>${esc(c.description)}</p>
                </div>`).join('')}
            </div>
          </div>

          <div class="surface-card">
            <div class="section-head" style="margin-bottom:10px;">
              <h2>Architecture Preview</h2>
              <span class="pill warn-pill">${esc(d.architecture.status)}</span>
            </div>
            <div class="pd-pipeline" role="list" aria-label="Proposed component pipeline">
              ${d.architecture.pipeline.map((m, i) => `
                <div class="pd-pipe-step" role="listitem">
                  <span class="pd-pipe-idx">0${i + 1}</span>
                  <code>${esc(m)}</code>
                </div>${i < d.architecture.pipeline.length - 1 ? '<span class="pd-pipe-arrow" aria-hidden="true">&rarr;</span>' : ''}`).join('')}
            </div>
            <div class="pd-expanders">
              <details><summary>Component Responsibilities &amp; Data Flow (${d.architecture.dataFlow.length})</summary>
                <ul class="mono-list">${d.architecture.dataFlow.map((f) => `<li><strong><code>${esc(f.component)}</code></strong> &mdash; ${esc(f.responsibility)}</li>`).join('')}</ul>
              </details>
              <details><summary>Security &amp; Privacy Architecture</summary>
                <p class="pd-prose" style="margin-top:8px;">${esc(d.securityPrivacy)}</p>
              </details>
              <details><summary>Data Governance &amp; Storage</summary>
                <p class="pd-prose" style="margin-top:8px;">${esc(d.dataGovernance)}</p>
              </details>
              <details><summary>AI/ML Pipeline &amp; Evaluation ${d.aiMl.applicable ? '(Applicable)' : '(Optional)'}</summary>
                <p class="pd-prose" style="margin-top:8px;">${esc(d.aiMl.notes)}</p>
              </details>
              <details><summary>Testing &amp; Infrastructure</summary>
                <p class="pd-prose" style="margin-top:8px;">${esc(d.testingRequirements)}</p>
                <p class="muted-note" style="margin-top:6px;">Repo layout: <code>${esc(d.architecture.repoStructure)}</code></p>
              </details>
            </div>
          </div>
        </div>

        <aside class="pd-side-col">
          <div class="surface-card">
            <h2 class="card-section-title">Project Intelligence</h2>
            <dl class="pd-intel-list">
              <div><dt>Lifecycle</dt><dd>${lifecycleBadge(d.lifecycle.governance)}</dd></div>
              <div><dt>Spec Version</dt><dd><code>v${esc(d.specVersion)}</code> (${esc(d.intelligence.specStatus)})</dd></div>
              <div><dt>Spec Sections</dt><dd>${d.intelligence.specSectionsPresent} drafted</dd></div>
              <div><dt>Activation</dt><dd class="warn-txt">Gate 0 OPEN</dd></div>
              <div><dt>Repository</dt><dd>${esc(d.intelligence.repositoryStatus)}</dd></div>
              <div><dt>Open / Blocked</dt><dd>${openCount} open / ${blockedCount} blocked</dd></div>
              <div><dt>Security Review</dt><dd class="err-txt">${esc(d.intelligence.securityReviewStatus)}</dd></div>
              <div><dt>Next Milestone</dt><dd>${esc(d.milestones[0]?.title || 'Not specified')}</dd></div>
            </dl>
            <p class="muted-note" style="margin-top:10px;font-size:11px;">No arbitrary completion percentages. Spec completeness does not imply code implementation.</p>
          </div>

          <div class="surface-card">
            <h2 class="card-section-title">Technology Stack</h2>
            <div class="tag-row">${d.techStack.map((t) => `<span class="tech-pill">${esc(t)}</span>`).join('')}</div>
            <h3 class="pd-subhead" style="margin-top:14px;">Modules (${d.modules.length})</h3>
            <div class="tag-row">${d.modules.map((m) => `<span class="pill">${esc(m)}</span>`).join('')}</div>
          </div>

          <div class="safety-box" style="margin:0;">
            <strong>Safety Mandate (${esc(d.riskClass)}):</strong><br/>
            ${esc(d.safetyNotice)}
          </div>
        </aside>
      </div>`;
  } else if (tab === 'roadmap') {
    tabBody = `
      <div class="surface-card">
        <div class="section-head" style="margin-bottom:12px;">
          <h2>Project Roadmap (${d.milestones.length} Milestones)</h2>
          <span class="pill">No invented dates or %</span>
        </div>
        <div class="timeline-rail">
          ${d.milestones.map((m, idx) => `
            <details class="tl-milestone" ${idx === 0 ? 'open' : ''}>
              <summary class="tl-ms-head">
                <span><strong>M${idx + 1}:</strong> ${esc(m.title.replace(/^M\d+:\s*/i, ''))}</span>
                <span class="pill ${m.status === 'Draft Complete' ? 'ok-pill' : ''}">${esc(m.status)}</span>
              </summary>
              <div class="tl-ms-body">
                <p><strong>Objective:</strong> ${esc(m.objective)}</p>
                <p><strong>Acceptance Criteria:</strong> ${esc(m.acceptanceCriteria)}</p>
                <p class="muted-note">Start date: Not scheduled &middot; Target date: Not scheduled &middot; Associated tasks: ${issues.length}</p>
              </div>
            </details>`).join('')}
        </div>
      </div>`;
  } else if (tab === 'tasks') {
    const q = taskFilter.trim().toLowerCase();
    const filtered = issues.filter((i) => !q || `${i.title} ${i.module_slug || ''} ${i.status}`.toLowerCase().includes(q));
    const cols = [
      ['OPEN', 'Available', 'open'],
      ['CLAIMED', 'Claimed / In Progress', 'claimed'],
      ['IN_REVIEW', 'Review', 'review'],
      ['BLOCKED', 'Blocked / Closed', 'done'],
    ];
    tabBody = `
      <div class="surface-card">
        <div class="pd-task-bar">
          <input id="pd-task-search" type="search" placeholder="Search tasks in ${esc(d.name)}..." value="${esc(taskFilter)}" aria-label="Search project tasks" />
          <div class="chord-mode-group" role="tablist" aria-label="Task view mode">
            <button type="button" class="wf-mode-btn ${taskView === 'list' ? 'active' : ''}" data-pd-tview="list">List</button>
            <button type="button" class="wf-mode-btn ${taskView === 'kanban' ? 'active' : ''}" data-pd-tview="kanban">Kanban</button>
          </div>
        </div>
        ${isMember ? `
          <details style="margin:12px 0;"><summary style="cursor:pointer;font-size:12.5px;"><strong>+ Create New Task</strong></summary>
            <form id="pd-new-issue-form" class="stack-form" style="margin-top:8px;">
              <input id="pd-iss-title" required minlength="4" maxlength="180" placeholder="Short task title" />
              <textarea id="pd-iss-prob" required minlength="8" rows="2" placeholder="Problem statement &amp; expected outcome"></textarea>
              <select id="pd-iss-mod">${d.modules.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('')}</select>
              <button type="submit" class="btn-solid-white sm">Create Task</button>
            </form>
          </details>` : `<p class="muted-note" style="margin:10px 0;">Join this project to create or claim tasks. Lifecycle: <code>Available &rarr; Claimed &rarr; In Progress &rarr; PR &rarr; Review &rarr; Completed</code>.</p>`}
        ${taskView === 'kanban'
          ? `<div class="kanban-board" style="margin-top:10px;">${cols.map(([k, lbl, dot]) => {
            const list = filtered.filter((i) => (k === 'BLOCKED' ? ['BLOCKED', 'DONE', 'CLOSED'].includes(i.status) : i.status === k));
            return `<div class="kanban-col"><div class="kanban-col-head"><div class="col-head-left"><span class="col-dot ${dot}"></span><span>${lbl}</span></div><span class="col-count">${list.length}</span></div>
              <div class="kanban-cards">${list.length ? list.map((i) => `<div class="k-card"><div class="k-meta"><span>${esc(i.priority || 'MEDIUM')}</span><span>${esc(i.module_slug || '')}</span></div><h3 class="k-title">${esc(i.title)}</h3>
                <div class="k-foot">${isMember && i.status === 'OPEN' ? `<button type="button" class="btn-outline-sm ok-txt" data-pd-claim="${esc(i.id)}">Claim</button>` : ''}
                ${isMember && myClaims.has(i.id) ? `<button type="button" class="btn-outline-sm err-txt" data-pd-release="${esc(i.id)}">Release</button>` : ''}</div></div>`).join('') : '<div class="k-empty">Empty</div>'}</div></div>`;
          }).join('')}</div>`
          : filtered.length
            ? `<div class="pd-task-list">${filtered.map((i) => `<div class="pd-task-row">
                <div><strong>${esc(i.title)}</strong><div class="tag-row" style="margin-top:4px;"><span class="pill">${esc(i.status)}</span><span class="pill">${esc(i.priority || 'MEDIUM')}</span>${i.module_slug ? `<span class="pill">${esc(i.module_slug)}</span>` : ''}</div></div>
                <div class="head-actions">
                  ${isMember && i.status === 'OPEN' ? `<button type="button" class="btn-outline-sm ok-txt" data-pd-claim="${esc(i.id)}">Claim</button>` : ''}
                  ${isMember && myClaims.has(i.id) ? `<button type="button" class="btn-outline-sm err-txt" data-pd-release="${esc(i.id)}">Release</button>` : ''}
                </div></div>`).join('')}</div>`
            : '<div class="k-empty" style="margin-top:10px;">No tasks posted for this project yet. Once activated (or joined by members), tasks appear here in real time.</div>'}
      </div>`;
  } else if (tab === 'team') {
    tabBody = `
      <div class="surface-card">
        <div class="section-head" style="margin-bottom:10px;">
          <h2>Project Team</h2>
          <span class="pill">${memberCount} active member${memberCount === 1 ? '' : 's'}</span>
        </div>
        <div class="sot-grid">
          <div class="sot-item"><strong>Project Lead</strong><span>Pending appointment (Gate 0 G0-H2)</span></div>
          <div class="sot-item"><strong>Backup Maintainer</strong><span>Pending appointment (Gate 0 G0-H2)</span></div>
          <div class="sot-item"><strong>Open Contributors</strong><span>${memberCount} joined (zero private emails exposed)</span></div>
        </div>
        <p class="muted-note" style="margin-top:14px;">Ordinary participation is open without shortlisting. ${isMember ? '<span class="ok-txt">✓ You are an active member of this project.</span>' : 'Click <strong>Join Project</strong> in the header to join.'}</p>
      </div>`;
  } else if (tab === 'research') {
    tabBody = `
      <div class="pd-overview-grid">
        <div class="pd-main-col">
          <div class="surface-card">
            <div class="section-head" style="margin-bottom:10px;"><h2>Evaluation Metrics &amp; Benchmarks</h2><span class="pill warn-pill">Proposed — Not yet run</span></div>
            <div class="tag-row">${d.evaluationMetrics.map((m) => `<span class="tech-pill">${esc(m)}</span>`).join('')}</div>
            <p class="pd-prose" style="margin-top:12px;">${esc(d.aiMl.notes)}</p>
          </div>
          <div class="surface-card">
            <h2 class="card-section-title">Data Governance &amp; Provenance</h2>
            <p class="pd-prose">${esc(d.dataGovernance)}</p>
          </div>
        </div>
        <aside class="pd-side-col">
          <div class="surface-card">
            <h2 class="card-section-title">Published Findings</h2>
            <p class="muted-note">No published benchmark results exist yet. Proposed experiments are kept strictly separate from verified findings.</p>
          </div>
        </aside>
      </div>`;
  } else if (tab === 'discussions') {
    tabBody = `
      <div class="surface-card" style="margin-bottom:14px;">
        <div class="section-head" style="margin-bottom:10px;">
          <h2>Architecture Decisions (ADRs: ${adrs.length})</h2>
          ${isMember ? '<span class="pill ok-pill">Open for proposals</span>' : '<span class="pill">Join to propose</span>'}
        </div>
        ${isMember ? `<details style="margin-bottom:10px;"><summary style="cursor:pointer;font-size:12.5px;"><strong>+ Propose Architecture Decision (ADR)</strong></summary>
          <form id="pd-adr-form" class="stack-form" style="margin-top:8px;">
            <input id="pd-adr-code" required minlength="3" maxlength="32" placeholder="ADR code (e.g. ADR-001)" />
            <input id="pd-adr-title" required minlength="4" placeholder="Decision title" />
            <textarea id="pd-adr-ctx" required minlength="4" rows="2" placeholder="Context &amp; constraints"></textarea>
            <textarea id="pd-adr-prob" required minlength="4" rows="2" placeholder="Problem being solved"></textarea>
            <textarea id="pd-adr-dec" required minlength="4" rows="2" placeholder="Proposed decision"></textarea>
            <button type="submit" class="btn-solid-white sm">Submit ADR Proposal</button>
          </form></details>` : ''}
        ${adrs.length ? adrs.map((a) => `<div class="activity-row"><span><span class="pill" style="margin-right:8px;">${esc(a.adr_code)}</span>${esc(a.title)}</span><span class="pill">${esc(a.status)}</span></div>`).join('') : '<div class="k-empty">No ADRs proposed for this project yet.</div>'}
      </div>
      <div class="surface-card">
        <h2 class="card-section-title">Project Proposals (${projProposals.length})</h2>
        ${projProposals.length ? projProposals.map((p) => `<div class="activity-row"><span><strong>${esc(p.title)}</strong> (${esc(p.proposal_type)})</span><span class="pill">${esc(p.status)}</span></div>`).join('') : '<p class="muted-note">No linked community proposals yet. Pitch one from the Proposals section with target project ID <code>' + esc(d.id) + '</code>.</p>'}
      </div>`;
  } else if (tab === 'docs') {
    const docPanels = {
      overview: `<h3>Getting Started &amp; Overview</h3><p class="pd-prose">${esc(d.shortDescription)}</p><p class="pd-prose">${esc(d.problemStatement)}</p><p class="muted-note">Canonical source: <a href="${esc(d.links.specGithubUrl)}" target="_blank" rel="noopener noreferrer">${esc(d.links.specPath)} &#8599;</a> (v${esc(d.specVersion)}, SHA-256 <code>${d.specSha256.slice(0, 12)}</code>)</p>`,
      requirements: `<h3>Functional Requirements</h3><ul class="mono-list">${(d.requirements.functional.length ? d.requirements.functional : ['Not yet broken down into FR items.']).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>${d.requirements.nonFunctional.length ? `<h3 style="margin-top:12px;">Non-Functional Requirements</h3><ul class="mono-list">${d.requirements.nonFunctional.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}`,
      architecture: `<h3>Architecture (${esc(d.architecture.status)})</h3><p class="pd-prose">${esc(d.architecture.summary)}</p><h3 style="margin-top:12px;">Stack</h3><p class="pd-prose">${esc(d.stackDetails)}</p>`,
      data: `<h3>Data &amp; Governance</h3><p class="pd-prose">${esc(d.dataGovernance)}</p>`,
      security: `<h3>Security &amp; Privacy</h3><div class="safety-box"><strong>Risk Class ${esc(d.riskClass)}:</strong> ${esc(d.safetyNotice)}</div><p class="pd-prose">${esc(d.securityPrivacy)}</p>`,
      testing: `<h3>Testing &amp; Evaluation</h3><p class="pd-prose">${esc(d.testingRequirements)}</p><div class="tag-row" style="margin-top:10px;">${d.evaluationMetrics.map((m) => `<span class="tech-pill">${esc(m)}</span>`).join('')}</div>`,
      repo: `<h3>Repository Structure (Template)</h3><pre class="export-box">${esc(d.architecture.repoStructure)}</pre><p class="muted-note">Status: ${esc(d.intelligence.repositoryStatus)}.</p>`,
      activation: `<h3>Activation &amp; Maintenance Criteria</h3><p class="pd-prose">${esc(d.activationCriteria)}</p>`,
      export: `<h3>AI Agent Context Export</h3><p class="muted-note">Allowlisted public context strictly from canonical registry &amp; spec v${esc(d.specVersion)} — zero secrets or private data.</p>
        <div class="inline-row" style="margin:12px 0;">
          <button type="button" class="btn-solid-white sm" id="pd-exp-md">Export Markdown</button>
          <button type="button" class="btn-outline-sm" id="pd-exp-json">Export JSON</button>
        </div><div id="pd-exp-out"></div>`,
    };
    tabBody = `
      <div class="pd-docs-grid">
        <nav class="pd-docs-nav" aria-label="Project documentation sections">
          ${DOC_CATS.map(([k, lbl]) => `<button type="button" class="side-link ${docCat === k ? 'active' : ''}" data-pd-doc="${k}">${esc(lbl)}</button>`).join('')}
        </nav>
        <div class="surface-card pd-docs-body">${docPanels[docCat] || docPanels.overview}</div>
      </div>`;
  } else if (tab === 'activity') {
    const types = ['ALL', 'TASKS', 'CONTRIBUTIONS', 'ADRS', 'PRS'];
    tabBody = `
      <div class="surface-card">
        <div class="section-head" style="margin-bottom:10px;">
          <h2>Project Activity (${filteredActivity.length})</h2>
          <div class="journey-tabs" style="margin:0;">
            ${types.map((t) => `<button type="button" class="j-tab ${activityFilter === t ? 'active' : ''}" data-pd-act="${t}">${t}</button>`).join('')}
          </div>
        </div>
        ${filteredActivity.length ? `<div class="timeline-rail">${filteredActivity.map((a) => `<div class="tl-item"><span><span class="pill" style="margin-right:8px;">${esc(a.type)}</span>${esc(a.label)}</span><span class="activity-time">${esc(relativeTime(a.ts))}</span></div>`).join('')}</div>`
          : '<div class="k-empty">No real events recorded for this filter yet. Zero fabricated activity.</div>'}
      </div>`;
  }

  const prevSearch = container.querySelector('#pd-task-search');
  const restoreSearchCaret = prevSearch && document.activeElement === prevSearch ? prevSearch.selectionStart : null;

  container.innerHTML = `
    <div class="pd-crumb">
      <button type="button" class="inline-link-btn" id="pd-back">&larr; All 17 Projects</button>
      <span class="muted-note">/</span>
      <span class="mono" style="font-family:var(--mono);font-size:12px;">#${String(d.number).padStart(2, '0')} ${esc(d.slug)}</span>
    </div>

    <header class="pd-header">
      <div class="pd-header-art" aria-hidden="true">
        <img src="${vis.img}" alt="" decoding="async" />
        <div class="pd-header-scrim"></div>
      </div>
      <div class="pd-header-inner">
        <div class="pd-id-row">
          <span class="pill">PROJECT #${String(d.number).padStart(2, '0')}</span>
          ${lifecycleBadge(d.lifecycle.governance)}
          <span class="pill risk-${esc(d.riskClass.toLowerCase())}">${esc(d.riskClass)}</span>
          <span class="pill">${esc(d.category)}</span>
        </div>
        <h1>${esc(d.name)}</h1>
        <p class="pd-tagline">${esc(d.tagline)}</p>
        <p class="pd-short">${esc(d.shortDescription)}</p>
        <div class="tag-row" style="margin:10px 0 14px;">${d.techStack.map((t) => `<span class="tech-pill">${esc(t)}</span>`).join('')}</div>
        <div class="pd-header-actions">
          ${isMember ? '<span class="pill ok-pill">✓ Joined</span>' : '<button type="button" class="btn-solid-white sm" id="pd-join">Join Project</button>'}
          <button type="button" class="btn-outline-sm ${followed ? 'ok-txt' : ''}" id="pd-follow">${followed ? '✓ Following' : 'Follow'}</button>
          <button type="button" class="btn-outline-sm" id="pd-share">Share</button>
          <button type="button" class="btn-outline-sm" data-pd-tab="docs">Docs</button>
          ${repoBtn}
          ${demoBtn}
        </div>
      </div>
    </header>

    <section class="pd-glance" aria-label="Project at a glance">
      <div class="pd-glance-item"><span>Domain</span><strong>${esc(d.category)}</strong></div>
      <div class="pd-glance-item"><span>Lifecycle</span><strong>${esc(d.lifecycle.governance)} / ${esc(d.lifecycle.development)}</strong></div>
      <div class="pd-glance-item"><span>Repository</span><strong>${d.links.githubRepo ? 'Provisioned' : 'Not provisioned'}</strong></div>
      <div class="pd-glance-item"><span>Current Milestone</span><strong title="${esc(d.milestones[0]?.title || 'TBD')}">${esc(d.milestones[0]?.title || 'TBD')}</strong></div>
    </section>

    <nav class="pd-tabs" role="tablist" aria-label="Project sections">
      ${TABS.map(([k, lbl]) => `<button type="button" class="pd-tab ${tab === k ? 'active' : ''}" role="tab" aria-selected="${tab === k}" data-pd-tab="${k}">${lbl}</button>`).join('')}
    </nav>

    <div class="pd-tab-panel">${tabBody}</div>
  `;

  container.querySelector('#pd-back').onclick = onBack;
  container.querySelectorAll('[data-pd-tab]').forEach((b) => b.onclick = () => onTab(b.dataset.pdTab));
  container.querySelectorAll('[data-pd-doc]').forEach((b) => b.onclick = () => onDocCat(b.dataset.pdDoc));
  container.querySelectorAll('[data-pd-tview]').forEach((b) => b.onclick = () => onTaskView(b.dataset.pdTview));
  container.querySelectorAll('[data-pd-act]').forEach((b) => b.onclick = () => onActivityFilter(b.dataset.pdAct));
  container.querySelector('#pd-task-search')?.addEventListener('input', (e) => onTaskFilter(e.target.value));
  if (restoreSearchCaret !== null) {
    const nextSearch = container.querySelector('#pd-task-search');
    if (nextSearch) { nextSearch.focus(); nextSearch.setSelectionRange(restoreSearchCaret, restoreSearchCaret); }
  }

  container.querySelector('#pd-join')?.addEventListener('click', () => (signedIn ? onJoin(d.id) : onOpenAuth()));
  container.querySelector('#pd-follow')?.addEventListener('click', (e) => {
    const now = toggleFollow(d.id);
    e.currentTarget.textContent = now ? '✓ Following' : 'Follow';
    e.currentTarget.classList.toggle('ok-txt', now);
    showStatus(now ? `Following ${d.name} (saved locally in this browser).` : `Unfollowed ${d.name}.`);
  });
  container.querySelector('#pd-share')?.addEventListener('click', async () => {
    const url = `${window.location.origin}/#project/${encodeURIComponent(d.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      showStatus(`Copied link: ${url}`);
    } catch {
      showStatus(`Share link: ${url}`);
    }
  });

  // Live task claim / release / create / ADR / Export wiring
  container.querySelectorAll('[data-pd-claim]').forEach((b) => b.onclick = async () => {
    try {
      await api(`/api/issues/${encodeURIComponent(b.dataset.pdClaim)}/claim`, { method: 'POST', body: '{}' });
      showStatus('Task claimed successfully.');
      onRefresh();
    } catch (err) { showStatus(err.message, true); }
  });
  container.querySelectorAll('[data-pd-release]').forEach((b) => b.onclick = async () => {
    try {
      await api(`/api/issues/${encodeURIComponent(b.dataset.pdRelease)}/release`, { method: 'POST', body: '{}' });
      showStatus('Task claim released.');
      onRefresh();
    } catch (err) { showStatus(err.message, true); }
  });
  container.querySelector('#pd-new-issue-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api(`/api/projects/${encodeURIComponent(d.id)}/issues`, {
        method: 'POST',
        body: JSON.stringify({
          title: container.querySelector('#pd-iss-title').value,
          problemStatement: container.querySelector('#pd-iss-prob').value,
          moduleSlug: container.querySelector('#pd-iss-mod').value,
        }),
      });
      showStatus('Task created successfully.');
      onRefresh();
    } catch (err) { showStatus(err.message, true); }
  });
  container.querySelector('#pd-adr-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api(`/api/projects/${encodeURIComponent(d.id)}/adrs`, {
        method: 'POST',
        body: JSON.stringify({
          adrCode: container.querySelector('#pd-adr-code').value,
          title: container.querySelector('#pd-adr-title').value,
          context: container.querySelector('#pd-adr-ctx').value,
          problem: container.querySelector('#pd-adr-prob').value,
          decision: container.querySelector('#pd-adr-dec').value,
        }),
      });
      showStatus('ADR proposed successfully.');
      onRefresh();
    } catch (err) { showStatus(err.message, true); }
  });

  const doExport = async (fmt) => {
    const out = container.querySelector('#pd-exp-out');
    if (!out) return;
    try {
      const exp = await api(`/api/projects/${encodeURIComponent(d.id)}/export?format=${fmt}`);
      out.innerHTML = `<div class="section-head" style="margin:6px 0;"><span class="pill ok-pill">${esc(fmt)} &middot; SHA-256 ${esc(exp.contentHash.slice(0, 12))}</span><button type="button" class="btn-outline-sm" id="pd-copy-exp">Copy</button></div><pre class="export-box">${esc(exp.content)}</pre>`;
      out.querySelector('#pd-copy-exp').onclick = async () => {
        try { await navigator.clipboard.writeText(exp.content); showStatus('Context export copied.'); } catch { showStatus('Copy blocked — select text manually.', true); }
      };
    } catch (err) { showStatus(`Export failed: ${err.message}`, true); }
  };
  container.querySelector('#pd-exp-md')?.addEventListener('click', () => doExport('MARKDOWN'));
  container.querySelector('#pd-exp-json')?.addEventListener('click', () => doExport('JSON'));
}

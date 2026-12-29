const state = {
  projects: [],
  token: sessionStorage.getItem('unbound_token') || null,
  me: null,
  authMode: 'login',
  categoriesLoaded: false,
};

const esc = (s) => String(s ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

function showStatus(msg, isError = false) {
  let banner = document.getElementById('status-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'status-banner';
    banner.setAttribute('role', isError ? 'alert' : 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.className = 'safety-box';
    document.getElementById('main-content').prepend(banner);
  }
  banner.textContent = msg;
  banner.classList.remove('hidden');
}

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(path, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || data.error || `HTTP ${res.status}`);
  return data;
}

function switchView(name) {
  for (const v of ['catalogue', 'community', 'portal', 'governance']) {
    document.getElementById(`view-${v}`).classList.toggle('hidden', v !== name);
  }
  document.querySelectorAll('.nav-btn[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === name);
  });
  if (name === 'community') renderCommunity();
  if (name === 'portal') renderPortal();
  if (name === 'governance') renderGovernance();
}

async function loadHealth() {
  const h = await api('/api/health');
  document.getElementById('stat-projects').textContent = String(h.counts.projects);
  document.getElementById('stat-contributors').textContent = String(h.counts.contributors);
  document.getElementById('stat-ai').textContent = h.aiEnabled ? h.aiProvider.toUpperCase() : 'OPTIONAL/OFF';
  document.getElementById('stat-dlq').textContent = String(h.counts.deadLetterJobs);
}

async function loadProjects() {
  const params = new URLSearchParams();
  const q = document.getElementById('search-input').value.trim();
  const category = document.getElementById('category-filter').value;
  const risk = document.getElementById('risk-filter').value;
  const status = document.getElementById('status-filter').value;
  if (q) params.set('q', q);
  if (category) params.set('category', category);
  if (risk) params.set('risk', risk);
  if (status) params.set('status', status);

  const data = await api(`/api/projects?${params.toString()}`);
  state.projects = data.items;

  // Populate categories from authoritative full list returned by API (never restricted by search query).
  const catSel = document.getElementById('category-filter');
  if (!state.categoriesLoaded && Array.isArray(data.categories)) {
    for (const c of data.categories) {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = c;
      catSel.appendChild(opt);
    }
    state.categoriesLoaded = true;
  }
  renderProjects(data.items);
}

function renderProjects(items) {
  const grid = document.getElementById('project-grid');
  if (items.length === 0) {
    grid.innerHTML = '<div class="panel"><p class="mono-list">No projects match the current filters.</p></div>';
    return;
  }
  grid.innerHTML = items.map((p) => `
    <article class="card">
      <div class="card-head">
        <h3>${esc(p.name)}</h3>
        <span class="card-num">#${String(p.project_number).padStart(2, '0')}</span>
      </div>
      <div class="badges">
        <span class="badge dark">${esc(p.participation_status)}</span>
        <span class="badge">${esc(p.governance_status)}</span>
        <span class="badge">RISK:${esc(p.risk_class)}</span>
        <span class="badge">v${esc(p.spec_version)}</span>
      </div>
      <p class="card-desc">${esc(p.description)}</p>
      <div class="card-meta">
        <span>MEMBERS: ${p.contributor_count}</span>
        <span>ISSUES: ${p.issue_counts.open} open / ${p.issue_counts.claimed} claimed</span>
      </div>
      <div class="card-actions">
        <button type="button" data-open="${esc(p.id)}">Inspect &amp; Spec</button>
        <button type="button" data-join="${esc(p.id)}">${isMemberOf(p.id) ? 'Joined' : 'Join Project'}</button>
      </div>
    </article>
  `).join('');

  grid.querySelectorAll('[data-open]').forEach((btn) => btn.addEventListener('click', () => openProjectDetail(btn.dataset.open)));
  grid.querySelectorAll('[data-join]').forEach((btn) => btn.addEventListener('click', () => handleJoin(btn.dataset.join)));
}

function isMemberOf(projectId) {
  return Boolean(state.me?.memberships?.some((m) => m.project_id === projectId && m.state === 'ACTIVE'));
}

async function openProjectDetail(projectId) {
  state.lastTriggerProjectId = projectId;
  const data = await api(`/api/projects/${encodeURIComponent(projectId)}`);
  const p = data.project;
  const member = isMemberOf(p.id);
  document.getElementById('modal-title').textContent = `[#${String(p.project_number).padStart(2, '0')}] ${p.name}`;
  const body = document.getElementById('modal-body');
  body.innerHTML = `
    <p><strong>Problem:</strong> ${esc(p.problem)}</p>
    <div class="safety-box"><strong>SAFETY NOTICE (RISK: ${esc(p.risk_class)}):</strong> ${esc(p.safety_notice)}</div>
    <table class="lifecycle-table">
      <thead><tr><th>Governance</th><th>Development</th><th>Release</th><th>Deployment</th><th>Maintenance</th><th>Participation</th></tr></thead>
      <tbody><tr>
        <td>${esc(p.governance_status)}</td><td>${esc(p.development_status)}</td>
        <td>${esc(p.release_status)}</td><td>${esc(p.deployment_status)}</td>
        <td>${esc(p.maintenance_status)}</td><td>${esc(p.participation_status)}</td>
      </tr></tbody>
    </table>
    <p><strong>Spec:</strong> <code>${esc(p.spec_path)}</code> (v${esc(p.spec_version)}) &middot; Drift: <strong>${data.specDrift.drifted ? esc(data.specDrift.reason) : 'NONE'}</strong></p>
    <p><strong>GitHub Repo:</strong> ${p.github_repo ? esc(p.github_repo) : 'Not provisioned yet (awaiting approval &amp; approved spec)'}</p>
    <p><strong>Modules:</strong> ${data.modules.map((m) => `<code>${esc(m.slug)}</code>`).join(', ')}</p>
    <div class="card-actions" style="margin:12px 0; flex-wrap:wrap;">
      <button type="button" id="btn-export-md">Export Markdown</button>
      <button type="button" id="btn-export-json">Export JSON</button>
      <button type="button" id="btn-export-prompt">Starter Prompt</button>
      ${member ? '' : `<button type="button" class="btn-primary" id="btn-modal-join">Join Project</button>`}
    </div>
    <div id="export-output"></div>
    <div id="modal-status" class="error-text" role="alert"></div>

    <h3>Issues (${data.issues.length})</h3>
    ${data.issues.length ? `<ul class="mono-list">${data.issues.map((i) => `
      <li>[${esc(i.status)}] ${esc(i.title)} (<code>${esc(i.id)}</code>)
        ${member && i.status === 'OPEN' ? `<button type="button" data-claim="${esc(i.id)}">Claim</button>` : ''}
        ${member && i.active_claim_count > 0 ? `<button type="button" data-collab="${esc(i.id)}">Collaborate</button>` : ''}
      </li>`).join('')}</ul>` : '<p class="honest-note">No issues created yet.</p>'}

    ${member ? `
      <details style="margin-top:12px;">
        <summary><strong>Create Issue</strong></summary>
        <form id="new-issue-form" class="stack-form" style="margin-top:8px;">
          <label for="iss-title">Title</label>
          <input id="iss-title" required minlength="4" maxlength="180" />
          <label for="iss-problem">Problem Statement</label>
          <textarea id="iss-problem" required minlength="8" rows="2"></textarea>
          <label for="iss-module">Module</label>
          <select id="iss-module">${data.modules.map((m) => `<option value="${esc(m.slug)}">${esc(m.slug)}</option>`).join('')}</select>
          <button type="submit" class="btn-primary">Create Issue</button>
        </form>
      </details>
      <details style="margin-top:8px;">
        <summary><strong>Propose ADR</strong></summary>
        <form id="new-adr-form" class="stack-form" style="margin-top:8px;">
          <label for="adr-code">ADR Code (e.g. ADR-001)</label>
          <input id="adr-code" required minlength="3" maxlength="32" />
          <label for="adr-title">Title</label>
          <input id="adr-title" required minlength="4" />
          <label for="adr-ctx">Context</label>
          <textarea id="adr-ctx" required minlength="4" rows="2"></textarea>
          <label for="adr-prob">Problem</label>
          <textarea id="adr-prob" required minlength="4" rows="2"></textarea>
          <label for="adr-dec">Decision</label>
          <textarea id="adr-dec" required minlength="4" rows="2"></textarea>
          <button type="submit" class="btn-primary">Propose ADR</button>
        </form>
      </details>
      <details style="margin-top:8px;">
        <summary><strong>Log Contribution</strong></summary>
        <form id="new-contrib-form" class="stack-form" style="margin-top:8px;">
          <label for="ctr-kind">Kind</label>
          <select id="ctr-kind">
            <option>CODE</option><option>DOCUMENTATION</option><option>TESTING</option>
            <option>REVIEW</option><option>RESEARCH</option><option>DESIGN</option>
            <option>ARCHITECTURE</option><option>BUG_REPORT</option><option>MENTORING</option>
          </select>
          <label for="ctr-summary">Summary</label>
          <input id="ctr-summary" required minlength="4" maxlength="500" />
          <button type="submit" class="btn-primary">Record Contribution</button>
        </form>
      </details>
    ` : '<p class="honest-note">Join this project to create issues, propose ADRs, or log contributions.</p>'}

    <h3>ADRs (${data.adrs.length})</h3>
    ${data.adrs.length ? `<ul class="mono-list">${data.adrs.map((a) => `<li>[${esc(a.status)}] ${esc(a.adr_code)}: ${esc(a.title)}</li>`).join('')}</ul>` : '<p class="honest-note">No ADRs yet.</p>'}
    <h3>Recent Contributions (${data.contributions.length})</h3>
    ${data.contributions.length ? `<ul class="mono-list">${data.contributions.map((c) => `<li>[${esc(c.kind)}] ${esc(c.summary)}</li>`).join('')}</ul>` : '<p class="honest-note">No contributions recorded yet.</p>'}
  `;

  const setModalErr = (m) => { document.getElementById('modal-status').textContent = m; };
  const runExport = async (fmt) => {
    try {
      const exp = await api(`/api/projects/${encodeURIComponent(p.id)}/export?format=${fmt}`);
      document.getElementById('export-output').innerHTML = `
        <p class="honest-note">Export SHA-256: <code>${esc(exp.contentHash.slice(0, 16))}</code> &middot; Stale/Incomplete: <strong>${exp.manifest.isStale ? 'YES' : 'NO'}</strong> ${esc(exp.manifest.warnings.join(' | '))} <button type="button" id="btn-copy-export">Copy</button></p>
        <pre class="export-box" id="export-pre">${esc(exp.content)}</pre>`;
      document.getElementById('btn-copy-export').onclick = async () => {
        try {
          await navigator.clipboard.writeText(exp.content);
          setModalErr('Export copied to clipboard.');
        } catch {
          setModalErr('Copy blocked by browser permissions — select text manually.');
        }
      };
    } catch (err) {
      setModalErr(err.message);
    }
  };
  document.getElementById('btn-export-md').onclick = () => runExport('MARKDOWN');
  document.getElementById('btn-export-json').onclick = () => runExport('JSON');
  document.getElementById('btn-export-prompt').onclick = () => runExport('STARTER_PROMPT');
  const joinBtn = document.getElementById('btn-modal-join');
  if (joinBtn) joinBtn.onclick = async () => { await handleJoin(p.id); if (state.token) openProjectDetail(p.id); };

  body.querySelectorAll('[data-claim]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api(`/api/issues/${encodeURIComponent(btn.dataset.claim)}/claim`, { method: 'POST', body: '{}' });
        await Promise.all([loadMe(), loadProjects()]);
        await openProjectDetail(p.id);
      } catch (err) { setModalErr(err.message); }
    };
  });
  body.querySelectorAll('[data-collab]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api(`/api/issues/${encodeURIComponent(btn.dataset.collab)}/collaborators`, { method: 'POST', body: '{}' });
        setModalErr('Added to collaboration group.');
      } catch (err) { setModalErr(err.message); }
    };
  });

  const issueForm = document.getElementById('new-issue-form');
  if (issueForm) {
    issueForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const res = await api(`/api/projects/${encodeURIComponent(p.id)}/issues`, {
          method: 'POST',
          body: JSON.stringify({
            title: document.getElementById('iss-title').value,
            problemStatement: document.getElementById('iss-problem').value,
            moduleSlug: document.getElementById('iss-module').value,
          }),
        });
        await loadProjects();
        await openProjectDetail(p.id);
        if (res.possibleOverlaps?.length) {
          showStatus(`Issue created with ${res.possibleOverlaps.length} advisory overlap match(es).`);
        }
      } catch (err) { setModalErr(err.message); }
    };
  }
  const adrForm = document.getElementById('new-adr-form');
  if (adrForm) {
    adrForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api(`/api/projects/${encodeURIComponent(p.id)}/adrs`, {
          method: 'POST',
          body: JSON.stringify({
            adrCode: document.getElementById('adr-code').value,
            title: document.getElementById('adr-title').value,
            context: document.getElementById('adr-ctx').value,
            problem: document.getElementById('adr-prob').value,
            decision: document.getElementById('adr-dec').value,
          }),
        });
        await openProjectDetail(p.id);
      } catch (err) { setModalErr(err.message); }
    };
  }
  const contribForm = document.getElementById('new-contrib-form');
  if (contribForm) {
    contribForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api(`/api/projects/${encodeURIComponent(p.id)}/contributions`, {
          method: 'POST',
          body: JSON.stringify({
            kind: document.getElementById('ctr-kind').value,
            summary: document.getElementById('ctr-summary').value,
          }),
        });
        await Promise.all([loadMe(), openProjectDetail(p.id)]);
      } catch (err) { setModalErr(err.message); }
    };
  }

  const dlg = document.getElementById('project-modal');
  if (!dlg.open) dlg.showModal();
}

async function handleJoin(projectId) {
  if (!state.token) {
    openAuthModal('register');
    return;
  }
  try {
    await api(`/api/projects/${encodeURIComponent(projectId)}/join`, { method: 'POST', body: '{}' });
    // Refresh memberships BEFORE re-rendering catalogue so card buttons flip to "Joined" immediately.
    await loadMe();
    await loadProjects();
    showStatus(`Joined ${projectId}.`);
  } catch (err) {
    showStatus(err.message, true);
  }
}

async function loadMe() {
  if (!state.token) {
    state.me = null;
    document.getElementById('auth-toggle-btn').textContent = 'Sign In / Join';
    return;
  }
  try {
    state.me = await api('/api/me');
    document.getElementById('auth-toggle-btn').textContent = `Account: ${state.me.profile?.display_name || state.me.user.email}`;
  } catch {
    state.token = null;
    state.me = null;
    sessionStorage.removeItem('unbound_token');
    document.getElementById('auth-toggle-btn').textContent = 'Sign In / Join';
  }
}

async function renderCommunity() {
  const el = document.getElementById('community-content');
  const [showcase, proposals] = await Promise.all([
    api('/api/showcase').catch(() => ({ items: [] })),
    api('/api/proposals').catch(() => ({ governancePrinciple: '', items: [] })),
  ]);
  const verified = Boolean(state.me?.user?.email_verified);
  el.innerHTML = `
    <div class="safety-box"><strong>GOVERNANCE PRINCIPLE:</strong> ${esc(proposals.governancePrinciple || 'Community votes guide roadmap review, but popularity is never the sole measure of technical value. Removal/archive proposals always include a fair improvement window.')}</div>
    <div class="panel">
      <h2>Community Project Showcase (${showcase.items.length})</h2>
      ${showcase.items.length ? `<ul class="mono-list">${showcase.items.map((s) => `<li><strong>${esc(s.title)}</strong> [${esc(s.status)}] &mdash; ${esc(s.summary)}</li>`).join('')}</ul>` : '<p class="honest-note">No featured showcase projects yet. Submit yours below!</p>'}
      ${state.token ? `
        <details style="margin-top:10px;"><summary><strong>Submit Project to Showcase</strong></summary>
          <form id="showcase-form" class="stack-form" style="margin-top:8px;">
            <label for="shw-title">Title</label><input id="shw-title" required minlength="3" maxlength="140" />
            <label for="shw-cat">Category</label><input id="shw-cat" required minlength="2" maxlength="80" />
            <label for="shw-repo">Repository URL (https://)</label><input id="shw-repo" required type="url" />
            <label for="shw-summary">Summary</label><textarea id="shw-summary" required minlength="10" rows="2"></textarea>
            <button type="submit" class="btn-primary">Submit Showcase Entry</button>
          </form>
        </details>` : '<p class="honest-note">Sign in to submit a project to the showcase.</p>'}
    </div>
    <div class="panel">
      <h2>Idea Pitching &amp; Roadmap Proposals (${proposals.items.length})</h2>
      ${proposals.items.length ? proposals.items.map((p) => `
        <article class="card" style="margin-bottom:10px;">
          <div class="card-head"><h3>${esc(p.title)}</h3><span class="badge">${esc(p.proposal_type)}</span></div>
          <div class="badges"><span class="badge dark">${esc(p.status)}</span>${p.target_project_id ? `<span class="badge">${esc(p.target_project_id)}</span>` : ''}<span class="badge">SUPPORT:${p.tally.SUPPORT} IMPROVE:${p.tally.IMPROVE} CONCERN:${p.tally.CONCERN} ABSTAIN:${p.tally.ABSTAIN}</span></div>
          <p class="card-desc"><strong>Problem:</strong> ${esc(p.problem_statement)}<br/><strong>Technical Value:</strong> ${esc(p.technical_value_rationale)}</p>
          ${p.improvement_window_ends_at ? `<p class="honest-note">Fair improvement window open until: ${esc(p.improvement_window_ends_at)}</p>` : ''}
          ${state.token && ['OPEN', 'IMPROVEMENT_WINDOW', 'UNDER_REVIEW'].includes(p.status) ? `
            <div class="card-actions" style="flex-wrap:wrap;">
              ${verified ? ['SUPPORT', 'IMPROVE', 'CONCERN', 'ABSTAIN'].map((v) => `<button type="button" data-vote="${esc(p.id)}" data-choice="${v}">${v}</button>`).join('') : '<span class="honest-note">Verify your email in Contributor Portal to vote.</span>'}
            </div>` : ''}
        </article>`).join('') : '<p class="honest-note">No proposals yet — pitch the first idea or roadmap proposal below!</p>'}
      ${state.token ? `
        <details style="margin-top:10px;"><summary><strong>Pitch an Idea / Roadmap Proposal</strong></summary>
          <form id="proposal-form" class="stack-form" style="margin-top:8px;">
            <label for="prp-type">Proposal Type</label>
            <select id="prp-type"><option>NEW_PROJECT</option><option>FEATURE</option><option>RESEARCH_TRACK</option><option>IMPROVEMENT</option><option>RETAIN</option><option>PAUSE</option><option>ARCHIVE</option><option>REMOVAL_REVIEW</option></select>
            <label for="prp-target">Target Project ID (optional for NEW_PROJECT)</label><input id="prp-target" placeholder="e.g. fine-print-assassin" />
            <label for="prp-title">Title</label><input id="prp-title" required minlength="4" maxlength="180" />
            <label for="prp-prob">Problem Statement</label><textarea id="prp-prob" required minlength="8" rows="2"></textarea>
            <label for="prp-sol">Proposed Solution</label><textarea id="prp-sol" required minlength="8" rows="2"></textarea>
            <label for="prp-val">Technical Value Rationale (why it matters beyond popularity)</label><textarea id="prp-val" required minlength="8" rows="2"></textarea>
            <button type="submit" class="btn-primary">Submit Proposal</button>
          </form>
        </details>` : '<p class="honest-note">Sign in to pitch a proposal.</p>'}
    </div>
  `;
  el.querySelectorAll('[data-vote]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api(`/api/proposals/${encodeURIComponent(btn.dataset.vote)}/vote`, { method: 'POST', body: JSON.stringify({ vote: btn.dataset.choice }) });
        showStatus(`Recorded vote: ${btn.dataset.choice}.`);
        renderCommunity();
      } catch (err) { showStatus(err.message, true); }
    };
  });
  const shwForm = document.getElementById('showcase-form');
  if (shwForm) {
    shwForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/api/showcase', {
          method: 'POST',
          body: JSON.stringify({
            title: document.getElementById('shw-title').value,
            category: document.getElementById('shw-cat').value,
            repoUrl: document.getElementById('shw-repo').value,
            summary: document.getElementById('shw-summary').value,
          }),
        });
        showStatus('Showcase entry submitted for review.');
        renderCommunity();
      } catch (err) { showStatus(err.message, true); }
    };
  }
  const prpForm = document.getElementById('proposal-form');
  if (prpForm) {
    prpForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/api/proposals', {
          method: 'POST',
          body: JSON.stringify({
            proposalType: document.getElementById('prp-type').value,
            targetProjectId: document.getElementById('prp-target').value.trim() || null,
            title: document.getElementById('prp-title').value,
            problemStatement: document.getElementById('prp-prob').value,
            proposedSolution: document.getElementById('prp-sol').value,
            technicalValueRationale: document.getElementById('prp-val').value,
          }),
        });
        showStatus('Proposal submitted.');
        renderCommunity();
      } catch (err) { showStatus(err.message, true); }
    };
  }
}

async function renderPortal() {
  const el = document.getElementById('portal-content');
  if (!state.me) {
    el.innerHTML = `<div class="panel"><h2>Contributor Portal</h2><p>Ordinary contribution is open to eligible builders without competitive shortlisting.</p><button type="button" class="btn-primary" id="portal-signin">Sign In / Register</button></div>`;
    document.getElementById('portal-signin').onclick = () => openAuthModal('register');
    return;
  }
  const opp = await api('/api/opportunities').catch(() => ({ items: [] }));
  const byKind = state.me.contributionSummary || {};
  const kindBadges = Object.entries(byKind).map(([k, v]) => `<span class="badge">${esc(k)}:${v}</span>`).join(' ');
  const activeMemberships = state.me.memberships.filter((m) => m.state === 'ACTIVE');
  el.innerHTML = `
    <div class="panel">
      <h2>${esc(state.me.profile?.display_name || state.me.user.email)}</h2>
      <p class="honest-note">ID: <code>${esc(state.me.user.id)}</code> &middot; Email Verified: ${state.me.user.email_verified ? 'YES' : 'NO (pending OAuth/email)'} &middot; External Links: ${(state.me.externalIdentities || []).length}</p>
      <div class="card-actions" style="flex-wrap:wrap;">
        <button type="button" id="logout-btn">Sign Out (Revoke Session)</button>
        ${state.me.user.email_verified ? '' : '<button type="button" id="verify-email-btn">Request Email Verification</button>'}
      </div>
      <details style="margin-top:10px;">
        <summary><strong>Edit Profile</strong></summary>
        <form id="profile-form" class="stack-form" style="margin-top:8px;">
          <label for="prof-name">Display Name</label>
          <input id="prof-name" required minlength="2" maxlength="100" value="${esc(state.me.profile?.display_name || '')}" />
          <label for="prof-bio">Bio</label>
          <textarea id="prof-bio" maxlength="500" rows="2">${esc(state.me.profile?.bio || '')}</textarea>
          <label for="prof-tz">Timezone</label>
          <input id="prof-tz" value="${esc(state.me.profile?.timezone || 'UTC')}" />
          <button type="submit" class="btn-primary">Save Profile</button>
        </form>
      </details>
    </div>
    <div class="panel">
      <h3>Joined Projects (${activeMemberships.length} active / ${state.me.memberships.length} total)</h3>
      ${state.me.memberships.length ? `<ul class="mono-list">${state.me.memberships.map((m) => `<li>${esc(m.project_name)} [${esc(m.state)}] ${m.state === 'ACTIVE' ? `<button type="button" data-leave="${esc(m.project_id)}">Leave</button>` : ''}</li>`).join('')}</ul>` : '<p class="honest-note">You have not joined any project yet.</p>'}
    </div>
    <div class="panel">
      <h3>Open Opportunities (${opp.items.length})</h3>
      ${opp.items.length ? `<ul class="mono-list">${opp.items.slice(0, 15).map((o) => `<li>[${esc(o.project_name)}] ${esc(o.title)} <button type="button" data-open-opp="${esc(o.project_id)}">Inspect</button></li>`).join('')}</ul>` : '<p class="honest-note">No open issues posted yet — join any project and propose the first task.</p>'}
    </div>
    <div class="panel">
      <h3>Active Claimed Issues (${state.me.activeClaims.length})</h3>
      ${state.me.activeClaims.length ? `<ul class="mono-list">${state.me.activeClaims.map((c) => `<li>${esc(c.title)} (<code>${esc(c.issue_id)}</code>) <button type="button" data-release="${esc(c.issue_id)}">Release</button></li>`).join('')}</ul>` : '<p class="honest-note">No active issue claims.</p>'}
    </div>
    <div class="panel">
      <h3>Collaboration Groups (${(state.me.collaborations || []).length})</h3>
      ${(state.me.collaborations || []).length ? `<ul class="mono-list">${state.me.collaborations.map((c) => `<li>${esc(c.title)} [${esc(c.issue_status)}]</li>`).join('')}</ul>` : '<p class="honest-note">Not in any collaboration group yet.</p>'}
    </div>
    <div class="panel">
      <h3>Contribution Recognition (${state.me.contributions.length})</h3>
      <div class="badges" style="margin-bottom:8px;">${kindBadges || '<span class="honest-note">No contributions recorded yet.</span>'}</div>
      ${state.me.contributions.length ? `<ul class="mono-list">${state.me.contributions.map((c) => `<li>[${esc(c.kind)}] ${esc(c.summary)}</li>`).join('')}</ul>` : ''}
    </div>
    <div class="panel">
      <h3>Notifications (${state.me.notifications.length})</h3>
      ${state.me.notifications.length ? `<ul class="mono-list">${state.me.notifications.map((n) => `<li><strong>${esc(n.title)}</strong>: ${esc(n.body)}</li>`).join('')}</ul>` : '<p class="honest-note">No notifications.</p>'}
    </div>
  `;
  el.querySelectorAll('[data-open-opp]').forEach((btn) => { btn.onclick = () => openProjectDetail(btn.dataset.openOpp); });
  el.querySelectorAll('[data-leave]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api(`/api/projects/${encodeURIComponent(btn.dataset.leave)}/leave`, { method: 'POST', body: '{}' });
        await Promise.all([loadMe(), loadProjects()]);
        renderPortal();
        showStatus('Left project — contribution history preserved.');
      } catch (err) { showStatus(err.message, true); }
    };
  });
  el.querySelectorAll('[data-release]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api(`/api/issues/${encodeURIComponent(btn.dataset.release)}/release`, { method: 'POST', body: '{}' });
        await Promise.all([loadMe(), loadProjects()]);
        renderPortal();
        showStatus('Issue claim released.');
      } catch (err) { showStatus(err.message, true); }
    };
  });
  document.getElementById('profile-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/me/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName: document.getElementById('prof-name').value,
          bio: document.getElementById('prof-bio').value,
          timezone: document.getElementById('prof-tz').value,
        }),
      });
      await loadMe();
      renderPortal();
      showStatus('Profile updated.');
    } catch (err) { showStatus(err.message, true); }
  };
  const verBtn = document.getElementById('verify-email-btn');
  if (verBtn) {
    verBtn.onclick = async () => {
      try {
        const res = await api('/api/auth/request-verification', { method: 'POST', body: '{}' });
        showStatus(res.emailConfigured ? 'Verification email queued.' : 'Dev mode: no email provider configured; check notification/dev token flow.');
      } catch (err) { showStatus(err.message, true); }
    };
  }
  document.getElementById('logout-btn').onclick = async () => {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore if already expired */ }
    state.token = null;
    state.me = null;
    sessionStorage.removeItem('unbound_token');
    document.getElementById('auth-toggle-btn').textContent = 'Sign In / Join';
    renderPortal();
    showStatus('Signed out and session revoked.');
  };
}

async function renderGovernance() {
  const adminPanel = document.getElementById('admin-overview-panel');
  if (!state.token) {
    adminPanel.classList.add('hidden');
    return;
  }
  try {
    const overview = await api('/api/admin/overview');
    adminPanel.classList.remove('hidden');
    adminPanel.innerHTML = `
      <h2>Maintainer / Org Admin Dashboard</h2>
      <div class="stats-grid" style="margin-bottom:12px;">
        <div class="stat-box"><span class="stat-label">OPEN INCIDENTS</span><strong>${overview.openIncidents.length}</strong></div>
        <div class="stat-box"><span class="stat-label">OPEN DISPUTES</span><strong>${overview.openDisputes.length}</strong></div>
        <div class="stat-box"><span class="stat-label">STALE CLAIMS (&gt;7d)</span><strong>${overview.staleClaimsCount ?? 0}</strong></div>
        <div class="stat-box"><span class="stat-label">PR BACKLOG</span><strong>${overview.prBacklogCount ?? 0}</strong></div>
        <div class="stat-box"><span class="stat-label">BLOCKED DEPS</span><strong>${overview.blockedDependenciesCount ?? 0}</strong></div>
        <div class="stat-box"><span class="stat-label">DLQ / NEEDS APPROVAL</span><strong>${overview.deadLetterJobs.length}</strong></div>
      </div>
      <p class="honest-note">Pending Jobs: ${overview.pendingJobs} &middot; Unpublished Outbox: ${overview.unpublishedOutbox} &middot; Expired Unswept Roles: ${overview.expiredRolesCount ?? 0}</p>
      <button type="button" id="btn-run-jobs">Run Automation Sweep (Outbox + Jobs + Stale Claims + Expired Roles)</button>
    `;
    document.getElementById('btn-run-jobs').onclick = async () => {
      const res = await api('/api/admin/jobs/run', { method: 'POST' });
      showStatus(`Outbox: ${res.outbox.dispatched} | Jobs: ${res.jobs.processed} | Stale reminded/expired: ${res.staleClaims.reminded}/${res.staleClaims.expired} | Roles expired: ${res.expiredRoles.expiredCount}`);
      renderGovernance();
    };
  } catch {
    adminPanel.classList.add('hidden');
  }
}

function openAuthModal(mode = 'login') {
  state.authMode = mode;
  document.getElementById('register-only').classList.toggle('hidden', mode !== 'register');
  document.getElementById('auth-name').required = mode === 'register';
  document.getElementById('auth-submit').textContent = mode === 'register' ? 'Create Account' : 'Sign In';
  document.getElementById('auth-error').textContent = '';
  document.querySelectorAll('.tab-btn').forEach((t) => {
    const active = t.dataset.authTab === mode;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const modal = document.getElementById('auth-modal');
  if (!modal.open) modal.showModal();
}

document.querySelectorAll('.nav-btn[data-view]').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));
document.getElementById('auth-toggle-btn').addEventListener('click', () => (state.me ? switchView('portal') : openAuthModal('login')));
document.getElementById('modal-close').addEventListener('click', () => document.getElementById('project-modal').close());
document.getElementById('project-modal').addEventListener('close', () => {
  const id = state.lastTriggerProjectId;
  if (id) document.querySelector(`[data-open="${CSS.escape(id)}"]`)?.focus?.();
});
document.getElementById('auth-close').addEventListener('click', () => document.getElementById('auth-modal').close());
document.querySelectorAll('.tab-btn').forEach((t) => t.addEventListener('click', () => openAuthModal(t.dataset.authTab)));

let searchTimer;
document.getElementById('search-input').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadProjects(), 150);
});
for (const id of ['category-filter', 'risk-filter', 'status-filter']) {
  document.getElementById(id).addEventListener('change', () => loadProjects());
}
document.getElementById('reset-filters-btn').addEventListener('click', () => {
  for (const id of ['search-input', 'category-filter', 'risk-filter', 'status-filter']) {
    document.getElementById(id).value = '';
  }
  loadProjects();
});

document.getElementById('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('auth-error');
  errEl.textContent = '';
  const email = document.getElementById('auth-email').value;
  const password = document.getElementById('auth-password').value;
  try {
    if (state.authMode === 'register') {
      const displayName = document.getElementById('auth-name').value;
      await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ email, password, displayName }) });
    }
    const session = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    state.token = session.token;
    sessionStorage.setItem('unbound_token', state.token);
    await Promise.all([loadMe(), loadHealth()]);
    document.getElementById('auth-modal').close();
    switchView('portal');
  } catch (err) {
    errEl.textContent = err.message;
  }
});

await Promise.all([loadHealth(), loadProjects(), loadMe()]);

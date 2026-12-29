const state = {
  projects: [],
  token: sessionStorage.getItem('unbound_token') || null,
  me: null,
  authMode: 'login',
  categoriesLoaded: false,
  pendingVerifyToken: '',
  pendingResetToken: '',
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
    document.getElementById('main-content').prepend(banner);
  }
  banner.className = isError ? 'status-banner error' : 'status-banner';
  banner.setAttribute('role', isError ? 'alert' : 'status');
  banner.setAttribute('aria-live', isError ? 'assertive' : 'polite');
  banner.innerHTML = `<span>${esc(msg)}</span><button type="button" id="status-dismiss" aria-label="Dismiss message">&times;</button>`;
  document.getElementById('status-dismiss').onclick = () => banner.classList.add('hidden');
  banner.classList.remove('hidden');
}

async function withBusy(btn, label, fn) {
  if (!btn) return fn();
  const prev = btn.textContent;
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  btn.textContent = label;
  try {
    return await fn();
  } finally {
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
    btn.textContent = prev;
  }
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

const ROLE_ORDER = ['VISITOR', 'CONTRIBUTOR', 'TRUSTED_CONTRIBUTOR', 'MODULE_COORDINATOR', 'REVIEWER', 'PROJECT_LEAD', 'MAINTAINER', 'ORG_ADMIN'];
function hasRoleClient(scopeType, projectId, minRole) {
  const roles = state.me?.roles || [];
  const need = ROLE_ORDER.indexOf(minRole);
  return roles.some((r) => {
    const lvl = ROLE_ORDER.indexOf(r.role);
    if (r.scope_type === 'org' && r.role === 'ORG_ADMIN') return true;
    if (scopeType === 'org') return r.scope_type === 'org' && lvl >= need;
    return r.scope_type === 'project' && r.project_id === projectId && lvl >= need;
  });
}

function isMemberOf(projectId) {
  return Boolean(state.me?.memberships?.some((m) => m.project_id === projectId && m.state === 'ACTIVE'));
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
  try {
    const h = await api('/api/health');
    document.getElementById('stat-projects').textContent = String(h.counts.projects);
    document.getElementById('stat-contributors').textContent = String(h.counts.contributors);
    document.getElementById('stat-ai').textContent = h.aiEnabled ? h.aiProvider.toUpperCase() : 'OPTIONAL/OFF';
    document.getElementById('stat-dlq').textContent = String(h.counts.deadLetterJobs);
  } catch (err) {
    showStatus(`Failed to load platform health: ${err.message}`, true);
  }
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

  try {
    const data = await api(`/api/projects?${params.toString()}`);
    state.projects = data.items;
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
  } catch (err) {
    showStatus(`Failed to load projects: ${err.message}`, true);
  }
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
  grid.querySelectorAll('[data-join]').forEach((btn) => btn.addEventListener('click', () => handleJoin(btn.dataset.join, btn)));
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

async function openProjectDetail(projectId) {
  state.lastTriggerProjectId = projectId;
  const dlg = document.getElementById('project-modal');
  const body = document.getElementById('modal-body');
  let data;
  try {
    data = await api(`/api/projects/${encodeURIComponent(projectId)}`);
  } catch (err) {
    showStatus(`Failed to open project: ${err.message}`, true);
    return;
  }
  const p = data.project;
  const member = isMemberOf(p.id);
  const canApproveAdr = hasRoleClient('project', p.id, 'PROJECT_LEAD');
  const canReviewPr = hasRoleClient('project', p.id, 'REVIEWER');
  const myClaims = new Set((state.me?.activeClaims || []).map((c) => c.issue_id));

  const [prsRes, uploadsRes, disputesRes, incidentsRes] = await Promise.all([
    api(`/api/projects/${encodeURIComponent(p.id)}/prs`).catch(() => ({ items: [], overlaps: [] })),
    member ? api(`/api/projects/${encodeURIComponent(p.id)}/uploads`).catch(() => ({ items: [] })) : Promise.resolve({ items: [] }),
    member ? api(`/api/projects/${encodeURIComponent(p.id)}/disputes`).catch(() => ({ items: [] })) : Promise.resolve({ items: [] }),
    member ? api(`/api/projects/${encodeURIComponent(p.id)}/incidents`).catch(() => ({ items: [] })) : Promise.resolve({ items: [] }),
  ]);

  document.getElementById('modal-title').textContent = `[#${String(p.project_number).padStart(2, '0')}] ${p.name}`;
  body.innerHTML = `
    <p><strong>Problem:</strong> ${esc(p.problem)}</p>
    <div class="safety-box"><strong>SAFETY NOTICE (RISK: ${esc(p.risk_class)}):</strong> ${esc(p.safety_notice)}</div>
    <div class="table-scroll">
      <table class="lifecycle-table">
        <thead><tr><th>Governance</th><th>Development</th><th>Release</th><th>Deployment</th><th>Maintenance</th><th>Participation</th></tr></thead>
        <tbody><tr>
          <td>${esc(p.governance_status)}</td><td>${esc(p.development_status)}</td>
          <td>${esc(p.release_status)}</td><td>${esc(p.deployment_status)}</td>
          <td>${esc(p.maintenance_status)}</td><td>${esc(p.participation_status)}</td>
        </tr></tbody>
      </table>
    </div>
    <p><strong>Spec:</strong> <code>${esc(p.spec_path)}</code> (v${esc(p.spec_version)}) &middot; Drift: <strong>${data.specDrift.drifted ? esc(data.specDrift.reason) : 'NONE'}</strong></p>
    <p><strong>GitHub Repo:</strong> ${p.github_repo ? esc(p.github_repo) : 'Not provisioned yet (awaiting approval &amp; approved spec)'}</p>
    <p><strong>Modules:</strong> ${data.modules.map((m) => `<code>${esc(m.slug)}</code>`).join(', ')}</p>
    <div class="card-actions" style="margin:12px 0; flex-wrap:wrap;">
      <button type="button" id="btn-view-spec">View Spec</button>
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
        ${member && myClaims.has(i.id) ? `<button type="button" data-modal-release="${esc(i.id)}">Release</button>` : ''}
        ${member && i.active_claim_count > 0 ? `<button type="button" data-collab="${esc(i.id)}">Collaborate</button>` : ''}
      </li>`).join('')}</ul>` : '<p class="honest-note">No issues created yet.</p>'}

    ${member ? `
      <details style="margin-top:8px;">
        <summary><strong>Create Issue / Check Overlaps</strong></summary>
        <form id="new-issue-form" class="stack-form" style="margin-top:8px;">
          <label for="iss-title">Title</label>
          <input id="iss-title" required minlength="4" maxlength="180" />
          <label for="iss-problem">Problem Statement</label>
          <textarea id="iss-problem" required minlength="8" rows="2"></textarea>
          <label for="iss-module">Module</label>
          <select id="iss-module">${data.modules.map((m) => `<option value="${esc(m.slug)}">${esc(m.slug)}</option>`).join('')}</select>
          <div class="inline-row">
            <button type="submit" class="btn-primary">Create Issue</button>
            <button type="button" id="btn-check-overlap">Check Overlaps</button>
          </div>
        </form>
        <div id="overlap-output"></div>
      </details>
      ${data.issues.length >= 2 ? `
        <details style="margin-top:8px;">
          <summary><strong>Link Issue Dependency</strong></summary>
          <form id="dep-form" class="inline-row" style="margin-top:8px;">
            <select id="dep-issue">${data.issues.map((i) => `<option value="${esc(i.id)}">${esc(i.title.slice(0, 32))}</option>`).join('')}</select>
            <span>depends on</span>
            <select id="dep-target">${data.issues.map((i) => `<option value="${esc(i.id)}">${esc(i.title.slice(0, 32))}</option>`).join('')}</select>
            <select id="dep-rel"><option>BLOCKS</option><option>RELATES_TO</option></select>
            <button type="submit">Add Dependency</button>
          </form>
        </details>` : ''}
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
    ` : '<p class="honest-note">Join this project to create issues, propose ADRs, upload files, or log contributions.</p>'}

    <h3>ADRs (${data.adrs.length})</h3>
    ${data.adrs.length ? `<ul class="mono-list">${data.adrs.map((a) => `<li>[${esc(a.status)}] ${esc(a.adr_code)}: ${esc(a.title)} ${canApproveAdr && a.status === 'PROPOSED' ? `<button type="button" data-approve-adr="${esc(a.id)}">Approve</button>` : ''}</li>`).join('')}</ul>` : '<p class="honest-note">No ADRs yet.</p>'}

    <h3>Pull Requests (${prsRes.items.length})</h3>
    ${prsRes.overlaps?.length ? `<div class="safety-box"><strong>FILE OVERLAPS DETECTED:</strong> ${prsRes.overlaps.map((o) => `${esc(o.prA)} &harr; ${esc(o.prB)} (${esc(o.sharedFiles.join(', '))})`).join(' | ')}</div>` : ''}
    ${prsRes.items.length ? `<ul class="mono-list">${prsRes.items.map((pr) => `
      <li>#${esc(pr.pr_number)} [${esc(pr.state)}] ${esc(pr.title)} (${pr.reviews.length} review(s))
        ${canReviewPr ? `<form class="inline-row" data-review-pr="${esc(pr.id)}">
          <select name="verdict"><option>COMMENT</option><option>APPROVE</option><option>CHANGES_REQUESTED</option></select>
          <input name="summary" placeholder="Review note" maxlength="300" />
          <button type="submit">Submit Review</button>
        </form>` : ''}
      </li>`).join('')}</ul>` : '<p class="honest-note">No synced pull requests yet (GitHub repository not provisioned).</p>'}

    <h3>Recent Contributions (${data.contributions.length})</h3>
    ${data.contributions.length ? `<ul class="mono-list">${data.contributions.map((c) => `<li>[${esc(c.kind)}] ${esc(c.summary)}</li>`).join('')}</ul>` : '<p class="honest-note">No contributions recorded yet.</p>'}

    ${member ? `
      <hr class="divider" />
      <h3>Private Uploads (${uploadsRes.items.length})</h3>
      <p class="honest-note">Allowed: PDF, PNG, JPEG (EXIF/metadata stripped), CSV, TXT, JSON. Status is <code>BASIC_CHECKED</code> — no AV malware scanner is active yet (<code>GAP-009</code>).</p>
      ${uploadsRes.items.length ? `<ul class="mono-list">${uploadsRes.items.map((u) => `<li>${esc(u.original_name)} (${esc(u.mime_type)}, ${u.size_bytes} B, ${esc(u.scan_status)}) <button type="button" data-dl-upload="${esc(u.id)}" data-dl-name="${esc(u.original_name)}">Download</button></li>`).join('')}</ul>` : ''}
      <form id="upload-form" class="inline-row">
        <input id="upload-file" type="file" accept=".pdf,.png,.jpg,.jpeg,.csv,.txt,.json" required />
        <button type="submit">Upload Private File</button>
      </form>

      <h3>Disputes (${disputesRes.items.length}) &amp; Incidents (${incidentsRes.items.length})</h3>
      ${disputesRes.items.length ? `<ul class="mono-list">${disputesRes.items.map((d) => `<li>[DISPUTE:${esc(d.status)}] ${esc(d.reason.slice(0, 100))}</li>`).join('')}</ul>` : ''}
      ${incidentsRes.items.length ? `<ul class="mono-list">${incidentsRes.items.map((inc) => `<li>[INC:${esc(inc.severity)}:${esc(inc.state)}] ${esc(inc.title)}</li>`).join('')}</ul>` : ''}
      <details style="margin-top:6px;"><summary><strong>Report Attribution Dispute</strong></summary>
        <form id="proj-dispute-form" class="stack-form" style="margin-top:6px;">
          <label for="dsp-reason">Reason</label><textarea id="dsp-reason" required minlength="8" rows="2"></textarea>
          <label for="dsp-evidence">Evidence URL or notes (optional)</label><input id="dsp-evidence" />
          <button type="submit">Open Dispute</button>
        </form>
      </details>
      <details style="margin-top:6px;"><summary><strong>Report Project Incident</strong></summary>
        <form id="proj-incident-form" class="stack-form" style="margin-top:6px;">
          <label for="inc-sev">Severity</label><select id="inc-sev"><option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>CRITICAL</option></select>
          <label for="inc-title">Title</label><input id="inc-title" required minlength="4" maxlength="200" />
          <button type="submit">Open Incident</button>
        </form>
      </details>
    ` : ''}
  `;

  const setModalErr = (m) => { document.getElementById('modal-status').textContent = m; };
  const runExport = async (fmt, btn) => withBusy(btn, 'Exporting...', async () => {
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
    } catch (err) { setModalErr(err.message); }
  });

  document.getElementById('btn-view-spec').onclick = (e) => withBusy(e.target, 'Loading...', async () => {
    try {
      const sp = await api(`/api/projects/${encodeURIComponent(p.id)}/spec`);
      document.getElementById('export-output').innerHTML = `
        <p class="honest-note">Spec file: <code>${esc(sp.specPath)}</code> (v${esc(sp.specVersion)})</p>
        <pre class="export-box">${esc(sp.content)}</pre>`;
    } catch (err) { setModalErr(err.message); }
  });
  document.getElementById('btn-export-md').onclick = (e) => runExport('MARKDOWN', e.target);
  document.getElementById('btn-export-json').onclick = (e) => runExport('JSON', e.target);
  document.getElementById('btn-export-prompt').onclick = (e) => runExport('STARTER_PROMPT', e.target);

  const joinBtn = document.getElementById('btn-modal-join');
  if (joinBtn) joinBtn.onclick = async () => { await handleJoin(p.id, joinBtn); if (state.token) openProjectDetail(p.id); };

  body.querySelectorAll('[data-claim]').forEach((btn) => {
    btn.onclick = () => withBusy(btn, 'Claiming...', async () => {
      try {
        await api(`/api/issues/${encodeURIComponent(btn.dataset.claim)}/claim`, { method: 'POST', body: '{}' });
        await Promise.all([loadMe(), loadProjects()]);
        await openProjectDetail(p.id);
      } catch (err) { setModalErr(err.message); }
    });
  });
  body.querySelectorAll('[data-modal-release]').forEach((btn) => {
    btn.onclick = () => withBusy(btn, 'Releasing...', async () => {
      try {
        await api(`/api/issues/${encodeURIComponent(btn.dataset.modalRelease)}/release`, { method: 'POST', body: '{}' });
        await Promise.all([loadMe(), loadProjects()]);
        await openProjectDetail(p.id);
      } catch (err) { setModalErr(err.message); }
    });
  });
  body.querySelectorAll('[data-collab]').forEach((btn) => {
    btn.onclick = () => withBusy(btn, 'Joining...', async () => {
      try {
        await api(`/api/issues/${encodeURIComponent(btn.dataset.collab)}/collaborators`, { method: 'POST', body: '{}' });
        setModalErr('Added to collaboration group.');
      } catch (err) { setModalErr(err.message); }
    });
  });
  body.querySelectorAll('[data-approve-adr]').forEach((btn) => {
    btn.onclick = () => withBusy(btn, 'Approving...', async () => {
      try {
        await api(`/api/adrs/${encodeURIComponent(btn.dataset.approveAdr)}/approve`, { method: 'POST', body: '{}' });
        await openProjectDetail(p.id);
      } catch (err) { setModalErr(err.message); }
    });
  });
  body.querySelectorAll('[data-review-pr]').forEach((form) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api(`/api/projects/${encodeURIComponent(p.id)}/prs/${encodeURIComponent(form.dataset.reviewPr)}/reviews`, {
          method: 'POST',
          body: JSON.stringify({ verdict: form.verdict.value, summary: form.summary.value }),
        });
        await openProjectDetail(p.id);
      } catch (err) { setModalErr(err.message); }
    };
  });
  body.querySelectorAll('[data-dl-upload]').forEach((btn) => {
    btn.onclick = () => withBusy(btn, 'Fetching...', async () => {
      try {
        const res = await fetch(`/api/projects/${encodeURIComponent(p.id)}/uploads/${encodeURIComponent(btn.dataset.dlUpload)}/download`, {
          headers: state.token ? { Authorization: `Bearer ${state.token}` } : {},
        });
        if (!res.ok) throw new Error(`Download failed (HTTP ${res.status})`);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = btn.dataset.dlName || 'download.bin';
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) { setModalErr(err.message); }
    });
  });

  const overlapBtn = document.getElementById('btn-check-overlap');
  if (overlapBtn) {
    overlapBtn.onclick = () => withBusy(overlapBtn, 'Checking...', async () => {
      const qTitle = document.getElementById('iss-title').value.trim();
      if (!qTitle) { setModalErr('Enter an issue title first to check overlaps.'); return; }
      try {
        const ov = await api(`/api/projects/${encodeURIComponent(p.id)}/issues/overlaps?title=${encodeURIComponent(qTitle)}`);
        document.getElementById('overlap-output').innerHTML = ov.items?.length
          ? `<div class="safety-box">Possible overlaps: ${ov.items.map((x) => `${esc(x.title)} (${esc(x.status)})`).join(' | ')}</div>`
          : '<p class="honest-note">No overlapping open issues found.</p>';
      } catch (err) { setModalErr(err.message); }
    });
  }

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
  const depForm = document.getElementById('dep-form');
  if (depForm) {
    depForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api(`/api/issues/${encodeURIComponent(document.getElementById('dep-issue').value)}/dependencies`, {
          method: 'POST',
          body: JSON.stringify({
            dependsOnIssueId: document.getElementById('dep-target').value,
            relation: document.getElementById('dep-rel').value,
          }),
        });
        setModalErr('Issue dependency added.');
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
  const uploadForm = document.getElementById('upload-form');
  if (uploadForm) {
    uploadForm.onsubmit = async (e) => {
      e.preventDefault();
      const file = document.getElementById('upload-file').files?.[0];
      if (!file) return;
      try {
        const contentBase64 = await fileToBase64(file);
        await api(`/api/projects/${encodeURIComponent(p.id)}/uploads`, {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, mimeType: file.type || undefined, contentBase64 }),
        });
        await openProjectDetail(p.id);
        showStatus(`Uploaded private file ${file.name}.`);
      } catch (err) { setModalErr(err.message); }
    };
  }
  const dspForm = document.getElementById('proj-dispute-form');
  if (dspForm) {
    dspForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/api/disputes', {
          method: 'POST',
          body: JSON.stringify({
            projectId: p.id,
            reason: document.getElementById('dsp-reason').value,
            evidence: document.getElementById('dsp-evidence').value,
          }),
        });
        await openProjectDetail(p.id);
        showStatus('Dispute opened for independent review.');
      } catch (err) { setModalErr(err.message); }
    };
  }
  const incForm = document.getElementById('proj-incident-form');
  if (incForm) {
    incForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/api/incidents', {
          method: 'POST',
          body: JSON.stringify({
            projectId: p.id,
            severity: document.getElementById('inc-sev').value,
            title: document.getElementById('inc-title').value,
          }),
        });
        await openProjectDetail(p.id);
        showStatus('Project incident recorded.');
      } catch (err) { setModalErr(err.message); }
    };
  }

  if (!dlg.open) dlg.showModal();
}

async function handleJoin(projectId, btn) {
  if (!state.token) {
    openAuthModal('register');
    return;
  }
  await withBusy(btn, 'Joining...', async () => {
    try {
      await api(`/api/projects/${encodeURIComponent(projectId)}/join`, { method: 'POST', body: '{}' });
      await loadMe();
      await loadProjects();
      showStatus(`Joined ${projectId}.`);
    } catch (err) {
      showStatus(err.message, true);
    }
  });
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
  el.innerHTML = '<div class="panel"><p class="honest-note">Loading community showcase &amp; proposals...</p></div>';
  const [showcase, proposals] = await Promise.all([
    api('/api/showcase').catch(() => ({ items: [] })),
    api('/api/proposals').catch(() => ({ governancePrinciple: '', items: [] })),
  ]);
  const verified = Boolean(state.me?.user?.email_verified);
  const canReviewShowcase = hasRoleClient('org', null, 'MAINTAINER');
  const canDecideProposal = hasRoleClient('org', null, 'ORG_ADMIN');

  el.innerHTML = `
    <div class="safety-box"><strong>GOVERNANCE PRINCIPLE:</strong> ${esc(proposals.governancePrinciple || 'Community votes guide roadmap review, but popularity is never the sole measure of technical value. Removal/archive proposals always include a fair improvement window.')}</div>
    <div class="panel">
      <h2>Community Project Showcase (${showcase.items.length})</h2>
      <p class="honest-note">Public feed (FEATURED only, zero internal IDs): <a href="/api/public/showcase.json" target="_blank" rel="noopener noreferrer">/api/public/showcase.json</a></p>
      ${showcase.items.length ? `<ul class="mono-list">${showcase.items.map((s) => `
        <li><strong>${esc(s.title)}</strong> [${esc(s.status)}] &mdash; ${esc(s.summary)}
          ${canReviewShowcase ? `<form class="inline-row" data-review-showcase="${esc(s.id)}">
            <select name="status"><option>FEATURED</option><option>UNDER_REVIEW</option><option>CHANGES_REQUESTED</option><option>ARCHIVED</option></select>
            <input name="reviewNote" placeholder="Review note" maxlength="300" />
            <button type="submit">Apply</button>
          </form>` : ''}
        </li>`).join('')}</ul>` : '<p class="honest-note">No featured showcase projects yet. Submit yours below!</p>'}
      ${state.token ? `
        <details style="margin-top:10px;"><summary><strong>Submit Project to Showcase</strong></summary>
          <form id="showcase-form" class="stack-form" style="margin-top:8px;">
            <label for="shw-title">Title</label><input id="shw-title" required minlength="3" maxlength="140" />
            <label for="shw-cat">Category</label><input id="shw-cat" required minlength="2" maxlength="80" />
            <label for="shw-repo">Repository URL (https://)</label><input id="shw-repo" required type="url" />
            <label for="shw-safety">Safety / Limitation Notes</label><input id="shw-safety" maxlength="1000" />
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
          <div class="badges">
            <span class="badge dark">${esc(p.status)}</span>
            <span class="badge">NON-BINDING FEEDBACK</span>
            <span class="badge">QUORUM: ${p.totalVotes}/${p.quorum?.required ?? 3} ${p.quorum?.met ? '(MET)' : ''}</span>
            ${p.target_project_id ? `<span class="badge">${esc(p.target_project_id)}</span>` : ''}
            <span class="badge">SUPPORT:${p.tally.SUPPORT} IMPROVE:${p.tally.IMPROVE} CONCERN:${p.tally.CONCERN} ABSTAIN:${p.tally.ABSTAIN}</span>
          </div>
          <p class="card-desc"><strong>Problem:</strong> ${esc(p.problem_statement)}<br/><strong>Technical Value:</strong> ${esc(p.technical_value_rationale)}</p>
          ${p.improvement_window_ends_at ? `<p class="honest-note">Fair improvement window open until: ${esc(p.improvement_window_ends_at)}</p>` : ''}
          ${p.decision_note ? `<p class="honest-note"><strong>Decision note:</strong> ${esc(p.decision_note)}</p>` : ''}
          ${state.token && ['OPEN', 'IMPROVEMENT_WINDOW', 'UNDER_REVIEW'].includes(p.status) ? (verified ? `
            <div class="inline-row">
              <input id="rat-${esc(p.id)}" placeholder="Brief rationale (optional)" maxlength="1000" />
              ${['SUPPORT', 'IMPROVE', 'CONCERN', 'ABSTAIN'].map((v) => `<button type="button" data-vote="${esc(p.id)}" data-choice="${v}">${v}</button>`).join('')}
            </div>` : '<p class="honest-note">Verify your email in Contributor Portal to vote.</p>') : ''}
          ${canDecideProposal ? `
            <form class="inline-row" data-decide-proposal="${esc(p.id)}">
              <select name="status"><option>UNDER_REVIEW</option><option>APPROVED</option><option>DEFERRED</option><option>REJECTED</option><option>ARCHIVED</option></select>
              <input name="decisionNote" required minlength="8" placeholder="Written decision note (min 8 chars)" />
              <button type="submit">Record Decision</button>
            </form>` : ''}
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
    btn.onclick = () => withBusy(btn, 'Saving...', async () => {
      const rationale = document.getElementById(`rat-${btn.dataset.vote}`)?.value ?? '';
      try {
        await api(`/api/proposals/${encodeURIComponent(btn.dataset.vote)}/vote`, {
          method: 'POST',
          body: JSON.stringify({ vote: btn.dataset.choice, rationale }),
        });
        showStatus(`Recorded non-binding vote: ${btn.dataset.choice}.`);
        renderCommunity();
      } catch (err) { showStatus(err.message, true); }
    });
  });
  el.querySelectorAll('[data-review-showcase]').forEach((form) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api(`/api/showcase/${encodeURIComponent(form.dataset.reviewShowcase)}/review`, {
          method: 'POST',
          body: JSON.stringify({ status: form.status.value, reviewNote: form.reviewNote.value }),
        });
        showStatus('Showcase review updated.');
        renderCommunity();
      } catch (err) { showStatus(err.message, true); }
    };
  });
  el.querySelectorAll('[data-decide-proposal]').forEach((form) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api(`/api/proposals/${encodeURIComponent(form.dataset.decideProposal)}/decide`, {
          method: 'POST',
          body: JSON.stringify({ status: form.status.value, decisionNote: form.decisionNote.value }),
        });
        showStatus('Governance decision recorded.');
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
            safetyNotes: document.getElementById('shw-safety').value,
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
  el.innerHTML = '<div class="panel"><p class="honest-note">Loading contributor portal...</p></div>';
  const [opp, ghStatus] = await Promise.all([
    api('/api/opportunities').catch(() => ({ items: [] })),
    api('/api/auth/github/status').catch(() => ({ configured: false })),
  ]);
  const byKind = state.me.contributionSummary || {};
  const kindBadges = Object.entries(byKind).map(([k, v]) => `<span class="badge">${esc(k)}:${v}</span>`).join(' ');
  const roleBadges = (state.me.roles || []).map((r) => `<span class="badge">${esc(r.scope_type)}:${esc(r.project_id || 'org')}:${esc(r.role)}</span>`).join(' ');
  const activeMemberships = state.me.memberships.filter((m) => m.state === 'ACTIVE');

  el.innerHTML = `
    <div class="panel">
      <h2>${esc(state.me.profile?.display_name || state.me.user.email)}</h2>
      <p class="honest-note">ID: <code>${esc(state.me.user.id)}</code> &middot; Email Verified: ${state.me.user.email_verified ? 'YES' : 'NO'} &middot; External Links: ${(state.me.externalIdentities || []).length}</p>
      <div class="badges" style="margin:8px 0;">${roleBadges || '<span class="badge">VISITOR / OPEN</span>'}</div>
      <div class="card-actions" style="flex-wrap:wrap;">
        <button type="button" id="logout-btn">Sign Out (Revoke Session)</button>
        ${state.me.user.email_verified ? '' : '<button type="button" id="verify-email-btn">Request Email Verification</button>'}
        ${ghStatus.configured ? '<button type="button" id="gh-link-btn">Link GitHub (OAuth)</button>' : '<span class="honest-note">GitHub OAuth: optional — not configured until hosted callback exists.</span>'}
      </div>
      ${state.me.user.email_verified ? '' : `
        <form id="verify-token-form" class="inline-row" style="margin-top:8px;">
          <input id="verify-token-input" placeholder="Paste email verification token" value="${esc(state.pendingVerifyToken)}" required />
          <button type="submit">Verify Email</button>
        </form>`}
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
      ${state.me.notifications.length ? `<ul class="mono-list">${state.me.notifications.map((n) => `<li class="${n.read_at ? '' : 'unread-item'}"><strong>${esc(n.title)}</strong>: ${esc(n.body)} ${n.read_at ? '' : `<button type="button" data-read-ntf="${esc(n.id)}">Mark Read</button>`}</li>`).join('')}</ul>` : '<p class="honest-note">No notifications.</p>'}
    </div>
    <div class="panel">
      <h3>Optional AI Advisory Helper (Read-Only)</h3>
      <p class="honest-note">AI is optional and never approves merges or permissions. Falls back deterministically when disabled.</p>
      <form id="ai-form" class="stack-form">
        <label for="ai-input">Notes / Summary Draft</label>
        <textarea id="ai-input" rows="2" maxlength="4000" placeholder="Enter non-sensitive text..."></textarea>
        <button type="submit">Run Advisory Check</button>
      </form>
      <div id="ai-output"></div>
    </div>
  `;

  el.querySelectorAll('[data-open-opp]').forEach((btn) => { btn.onclick = () => openProjectDetail(btn.dataset.openOpp); });
  el.querySelectorAll('[data-leave]').forEach((btn) => {
    btn.onclick = () => withBusy(btn, 'Leaving...', async () => {
      try {
        await api(`/api/projects/${encodeURIComponent(btn.dataset.leave)}/leave`, { method: 'POST', body: '{}' });
        await Promise.all([loadMe(), loadProjects()]);
        renderPortal();
        showStatus('Left project — contribution history preserved.');
      } catch (err) { showStatus(err.message, true); }
    });
  });
  el.querySelectorAll('[data-release]').forEach((btn) => {
    btn.onclick = () => withBusy(btn, 'Releasing...', async () => {
      try {
        await api(`/api/issues/${encodeURIComponent(btn.dataset.release)}/release`, { method: 'POST', body: '{}' });
        await Promise.all([loadMe(), loadProjects()]);
        renderPortal();
        showStatus('Issue claim released.');
      } catch (err) { showStatus(err.message, true); }
    });
  });
  el.querySelectorAll('[data-read-ntf]').forEach((btn) => {
    btn.onclick = () => withBusy(btn, 'Updating...', async () => {
      try {
        await api(`/api/notifications/${encodeURIComponent(btn.dataset.readNtf)}/read`, { method: 'POST', body: '{}' });
        await loadMe();
        renderPortal();
      } catch (err) { showStatus(err.message, true); }
    });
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
    verBtn.onclick = () => withBusy(verBtn, 'Sending...', async () => {
      try {
        const res = await api('/api/auth/request-verification', { method: 'POST', body: '{}' });
        if (res.devToken) {
          state.pendingVerifyToken = res.devToken;
          const inp = document.getElementById('verify-token-input');
          if (inp) inp.value = res.devToken;
          showStatus('Dev mode only: verification token issued and prefilled below (suppressed in production).');
        } else {
          showStatus(res.emailConfigured ? (res.delivered ? 'Verification email sent.' : 'Verification email failed to send; please retry later.') : 'Email provider not configured; notification preserved in-app.');
        }
      } catch (err) { showStatus(err.message, true); }
    });
  }
  const verForm = document.getElementById('verify-token-form');
  if (verForm) {
    verForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/api/auth/verify-email', {
          method: 'POST',
          body: JSON.stringify({ token: document.getElementById('verify-token-input').value.trim() }),
        });
        state.pendingVerifyToken = '';
        await loadMe();
        renderPortal();
        showStatus('Email verified.');
      } catch (err) { showStatus(err.message, true); }
    };
  }
  const ghBtn = document.getElementById('gh-link-btn');
  if (ghBtn) {
    ghBtn.onclick = () => withBusy(ghBtn, 'Starting...', async () => {
      try {
        const start = await api('/api/auth/github/start');
        window.open(start.authorizeUrl, '_blank', 'noopener,noreferrer');
      } catch (err) { showStatus(err.message, true); }
    });
  }
  document.getElementById('ai-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/ai/advise', {
        method: 'POST',
        body: JSON.stringify({ task: 'portal_summary', inputText: document.getElementById('ai-input').value }),
      });
      document.getElementById('ai-output').innerHTML = `<div class="safety-box"><strong>[${esc(res.mode)}]</strong> ${esc(res.summary)}</div>`;
    } catch (err) { showStatus(err.message, true); }
  };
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
    const [overview, mon, runs] = await Promise.all([
      api('/api/admin/overview'),
      api('/api/admin/monitoring').catch(() => null),
      api('/api/admin/scheduled-runs').catch(() => ({ items: [] })),
    ]);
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
      ${mon ? `<div class="safety-box">
        <strong>MONITORING (${esc(mon.status.toUpperCase())}):</strong>
        ENV=<code>${esc(mon.nodeEnv)}</code> &middot; DB integrity=<code>${esc(mon.db.integrity)}</code> (${mon.db.migrationsCount} migrations) &middot;
        Backups=<code>${mon.backups.count}</code> &middot; Email=<code>${esc(mon.integrations.emailProvider)}/${mon.integrations.emailConfigured ? 'ready' : 'unconfigured'}</code> &middot;
        AI=<code>${mon.integrations.aiEnabled ? esc(mon.integrations.aiProvider) : 'off'}</code> &middot; OAuth=<code>${mon.integrations.githubOAuthConfigured ? 'ready' : 'optional/off'}</code> &middot;
        Failed Notifs=<code>${mon.notifications.failed}</code>
      </div>` : ''}
      <div class="card-actions" style="flex-wrap:wrap; margin-bottom:12px;">
        <button type="button" id="btn-run-maint">Run Full Maintenance</button>
        <button type="button" id="btn-run-jobs">Run Automation Sweep</button>
        <button type="button" id="btn-retry-ntfs">Retry Notifications</button>
        <button type="button" id="btn-load-audit">View Audit Log</button>
      </div>
      <div id="audit-output"></div>

      <h3>Open Incidents (${overview.openIncidents.length})</h3>
      ${overview.openIncidents.length ? overview.openIncidents.map((inc) => `
        <div class="inline-row">
          <span>[<strong>${esc(inc.severity)}</strong>:${esc(inc.state)}] ${esc(inc.title)}</span>
          <form class="inline-row" data-inc-trans="${esc(inc.id)}">
            <select name="state"><option>TRIAGED</option><option>CONTAINED</option><option>INVESTIGATING</option><option>RESOLVING</option><option>VERIFYING</option><option>RESOLVED</option><option>FALSE_POSITIVE</option></select>
            <input name="note" placeholder="Note / resolution" maxlength="300" />
            <button type="submit">Update</button>
          </form>
        </div>`).join('') : '<p class="honest-note">No open incidents.</p>'}
      <form id="org-incident-form" class="inline-row" style="margin-bottom:12px;">
        <select id="org-inc-sev"><option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>CRITICAL</option></select>
        <input id="org-inc-title" required minlength="4" placeholder="New org incident title" />
        <button type="submit">Open Org Incident</button>
      </form>

      <h3>Open Disputes (${overview.openDisputes.length})</h3>
      ${overview.openDisputes.length ? overview.openDisputes.map((d) => `
        <form class="inline-row" data-resolve-dsp="${esc(d.id)}">
          <span>[${esc(d.project_id)}] ${esc(d.reason.slice(0, 70))}</span>
          <select name="status"><option>RESOLVED</option><option>DISMISSED</option></select>
          <input name="resolution" required minlength="8" placeholder="Written resolution (min 8 chars)" />
          <button type="submit">Close</button>
        </form>`).join('') : '<p class="honest-note">No open disputes.</p>'}

      <h3>Recent Scheduled Runs (${runs.items.length})</h3>
      ${runs.items.length ? `<ul class="mono-list">${runs.items.slice(0, 10).map((r) => `<li>[${esc(r.state)}] ${esc(r.job_name)} (${esc(r.window_key)})</li>`).join('')}</ul>` : '<p class="honest-note">No scheduled runs recorded yet.</p>'}
    `;

    document.getElementById('btn-run-maint').onclick = (e) => withBusy(e.target, 'Running...', async () => {
      try {
        await api('/api/admin/maintenance/run', { method: 'POST' });
        showStatus('Full scheduled maintenance run completed.');
        renderGovernance();
      } catch (err) { showStatus(err.message, true); }
    });
    document.getElementById('btn-run-jobs').onclick = (e) => withBusy(e.target, 'Running...', async () => {
      try {
        const res = await api('/api/admin/jobs/run', { method: 'POST' });
        showStatus(`Outbox: ${res.outbox.dispatched} | Jobs: ${res.jobs.processed} | Stale reminded/expired: ${res.staleClaims.reminded}/${res.staleClaims.expired} | Roles expired: ${res.expiredRoles.expiredCount}`);
        renderGovernance();
      } catch (err) { showStatus(err.message, true); }
    });
    document.getElementById('btn-retry-ntfs').onclick = (e) => withBusy(e.target, 'Retrying...', async () => {
      try {
        const res = await api('/api/admin/notifications/retry', { method: 'POST' });
        showStatus(`Checked: ${res.checked} | Sent: ${res.sent} | Failed: ${res.failed} | Deferred: ${res.deferred}`);
        renderGovernance();
      } catch (err) { showStatus(err.message, true); }
    });
    document.getElementById('btn-load-audit').onclick = (e) => withBusy(e.target, 'Loading...', async () => {
      try {
        const aud = await api('/api/admin/audit?limit=20');
        document.getElementById('audit-output').innerHTML = `<pre class="export-box">${esc(aud.items.map((a) => `${a.created_at} [${a.result}] ${a.action} ${a.resource_type}:${a.resource_id}`).join('\n') || 'No audit events.')}</pre>`;
      } catch (err) { showStatus(err.message, true); }
    });
    document.getElementById('org-incident-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/api/incidents', {
          method: 'POST',
          body: JSON.stringify({ severity: document.getElementById('org-inc-sev').value, title: document.getElementById('org-inc-title').value }),
        });
        showStatus('Org incident created.');
        renderGovernance();
      } catch (err) { showStatus(err.message, true); }
    };
    adminPanel.querySelectorAll('[data-inc-trans]').forEach((form) => {
      form.onsubmit = async (e) => {
        e.preventDefault();
        try {
          await api(`/api/incidents/${encodeURIComponent(form.dataset.incTrans)}/transition`, {
            method: 'POST',
            body: JSON.stringify({ state: form.state.value, note: form.note.value, resolution: form.state.value === 'RESOLVED' ? form.note.value : undefined }),
          });
          showStatus('Incident updated.');
          renderGovernance();
        } catch (err) { showStatus(err.message, true); }
      };
    });
    adminPanel.querySelectorAll('[data-resolve-dsp]').forEach((form) => {
      form.onsubmit = async (e) => {
        e.preventDefault();
        try {
          await api(`/api/disputes/${encodeURIComponent(form.dataset.resolveDsp)}/resolve`, {
            method: 'POST',
            body: JSON.stringify({ status: form.status.value, resolution: form.resolution.value }),
          });
          showStatus('Dispute closed.');
          renderGovernance();
        } catch (err) { showStatus(err.message, true); }
      };
    });
  } catch {
    adminPanel.classList.add('hidden');
  }
}

function openAuthModal(mode = 'login') {
  state.authMode = mode;
  document.getElementById('register-only').classList.toggle('hidden', mode !== 'register');
  document.getElementById('reset-only').classList.toggle('hidden', mode !== 'reset');
  document.getElementById('auth-name').required = mode === 'register';
  document.getElementById('auth-password').required = mode !== 'reset';
  document.getElementById('auth-password-label').textContent = mode === 'reset' ? 'New Password (only when submitting token)' : 'Password (min 8 chars)';
  if (mode === 'reset' && state.pendingResetToken) {
    document.getElementById('auth-reset-token').value = state.pendingResetToken;
  }
  document.getElementById('auth-submit').textContent = mode === 'register' ? 'Create Account' : mode === 'reset' ? 'Request / Complete Reset' : 'Sign In';
  document.getElementById('auth-error').textContent = '';
  document.getElementById('auth-success').classList.add('hidden');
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
  const okEl = document.getElementById('auth-success');
  errEl.textContent = '';
  okEl.classList.add('hidden');
  const email = document.getElementById('auth-email').value;
  const password = document.getElementById('auth-password').value;
  const submitBtn = document.getElementById('auth-submit');

  await withBusy(submitBtn, 'Submitting...', async () => {
    try {
      if (state.authMode === 'reset') {
        const token = document.getElementById('auth-reset-token').value.trim();
        if (!token) {
          const res = await api('/api/auth/request-password-reset', { method: 'POST', body: JSON.stringify({ email }) });
          if (res.devToken) document.getElementById('auth-reset-token').value = res.devToken;
          okEl.textContent = res.devToken ? 'Dev mode only: reset token issued and prefilled above.' : res.message;
          okEl.classList.remove('hidden');
          return;
        }
        await api('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, newPassword: password }) });
        state.pendingResetToken = '';
        okEl.textContent = 'Password reset complete. You can now sign in.';
        okEl.classList.remove('hidden');
        return;
      }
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
});

// Handle email-link token handoffs cleanly without leaving secrets in browser history.
const initParams = new URLSearchParams(window.location.search);
const linkToken = initParams.get('token');
if (linkToken) {
  if (window.location.pathname.includes('verify-email')) {
    state.pendingVerifyToken = linkToken;
  } else if (window.location.pathname.includes('reset-password')) {
    state.pendingResetToken = linkToken;
  }
  window.history.replaceState({}, document.title, '/');
}

await Promise.all([loadHealth(), loadProjects(), loadMe()]);
if (state.pendingResetToken) openAuthModal('reset');
if (state.pendingVerifyToken && state.me) switchView('portal');

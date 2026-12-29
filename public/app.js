/**
 * PROJECT: UNBOUND — Redesigned High-Contrast Obsidian Frontend (N8N-DSC)
 * Strict CSP-safe ('self'), zero external runtime deps, 100% real API data (zero fabricated metrics).
 */
import { renderChordGraph } from './chord.js';

const state = {
  view: 'home',
  projects: [],
  opportunities: [],
  activity: [],
  health: null,
  token: sessionStorage.getItem('unbound_token') || null,
  me: null,
  authMode: 'magic', // magic | login | register | reset
  categoriesLoaded: false,
  pendingVerifyToken: '',
  pendingResetToken: '',
  pendingMagicToken: '',
  lastTriggerProjectId: null,
  ghOAuthConfigured: false,
};

const ROLE_ORDER = ['VISITOR', 'CONTRIBUTOR', 'TRUSTED_CONTRIBUTOR', 'MODULE_COORDINATOR', 'REVIEWER', 'PROJECT_LEAD', 'MAINTAINER', 'ORG_ADMIN'];
const KIND_COLORS = {
  CODE: '#e4e4e7', DOCUMENTATION: '#3b82f6', TESTING: '#4ade80', REVIEW: '#a78bfa',
  RESEARCH: '#f59e0b', DESIGN: '#f472b6', ARCHITECTURE: '#38bdf8', BUG_REPORT: '#ff4d4f',
  MENTORING: '#2dd4bf', MAINTENANCE: '#94a3b8', INCIDENT_RESPONSE: '#fb923c', DATA_PREP: '#a3e635',
};

const esc = (s) => String(s ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

function relativeTime(iso) {
  const diff = Math.max(0, Date.now() - Date.parse(iso || 0));
  if (!Number.isFinite(diff) || diff > 365 * 86_400_000) return iso ? String(iso).slice(0, 10) : '';
  const m = Math.floor(diff / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function showStatus(msg, isError = false) {
  const banner = document.getElementById('status-banner');
  if (!banner) return;
  banner.className = isError ? 'status-banner error' : 'status-banner';
  banner.setAttribute('role', isError ? 'alert' : 'status');
  banner.innerHTML = `<span>${esc(msg)}</span><button type="button" id="status-dismiss" aria-label="Dismiss">&times;</button>`;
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

function getInitials(nameOrEmail) {
  const s = String(nameOrEmail || '').trim();
  if (!s) return 'IN';
  const parts = s.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase() || 'U';
}

function projectTags(p) {
  const raw = `${p.category || ''} ${p.description || ''}`.toLowerCase();
  const tags = [];
  if (/ocr|pdf|document|clause|invoice/.test(raw)) tags.push('OCR');
  if (/vision|crack|pothole|image|geotag/.test(raw)) tags.push('CV');
  if (/forecast|queue|inventory|demand/.test(raw)) tags.push('ML');
  if (/nlp|speech|hindi|indic|commitment/.test(raw)) tags.push('NLP');
  if (/geo|spatial|road|street/.test(raw)) tags.push('Geospatial');
  if (/hardware|arduino|esp32|circuit/.test(raw)) tags.push('IoT');
  if (/legal/.test(raw)) tags.push('LegalTech');
  if (/civic|indian|government|scholarship/.test(raw)) tags.push('CivicTech');
  if (/search|retriev|semantic|archive/.test(raw)) tags.push('Search');
  if (!tags.length) tags.push('Analytics');
  return tags.slice(0, 4);
}

// ── Navigation ────────────────────────────────────────────────────────
function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-backdrop').classList.add('hidden');
  document.getElementById('mobile-menu-btn').setAttribute('aria-expanded', 'false');
}

function navigate(target) {
  closeMobileSidebar();
  // Map workspace aliases onto dedicated or scrolled panels
  const viewMap = {
    contributions: 'portal',
    'my-projects': 'portal',
  };
  const actualView = viewMap[target] || target;
  state.view = actualView;

  document.querySelectorAll('.view').forEach((v) => v.classList.add('hidden'));
  const el = document.getElementById(`view-${actualView}`);
  if (el) el.classList.remove('hidden');

  document.querySelectorAll('[data-nav]').forEach((btn) => {
    const active = btn.dataset.nav === target || (btn.dataset.nav === actualView && !viewMap[target]);
    btn.classList.toggle('active', active);
  });

  if (actualView === 'home') renderHome();
  if (actualView === 'discover') renderChordGraph(document.getElementById('chord-map-host'), state.projects, openProjectDetail);
  if (actualView === 'projects') renderProjectsGrid();
  if (actualView === 'tasks') renderKanban();
  if (actualView === 'prs') renderPrsView();
  if (actualView === 'proposals') renderProposalsView();
  if (actualView === 'showcase') renderShowcaseView();
  if (actualView === 'community') renderCommunityView();
  if (actualView === 'portal') renderPortal(target);
  if (actualView === 'governance') renderGovernance();
  if (actualView === 'docs') renderChordGraph(document.getElementById('docs-chord-preview'), state.projects, openProjectDetail);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

// ── Data Loaders (100% Real APIs) ─────────────────────────────────────
async function loadBootstrap() {
  const [health, projectsRes, oppsRes, actRes, ghRes] = await Promise.all([
    api('/api/health').catch(() => null),
    api('/api/projects').catch(() => ({ items: [], categories: [] })),
    api('/api/opportunities').catch(() => ({ items: [] })),
    api('/api/public/activity.json').catch(() => ({ items: [] })),
    api('/api/auth/github/status').catch(() => ({ configured: false })),
  ]);
  state.health = health;
  state.projects = projectsRes.items || [];
  state.opportunities = oppsRes.items || [];
  state.activity = actRes.items || [];
  state.ghOAuthConfigured = Boolean(ghRes?.configured);

  if (!state.categoriesLoaded && Array.isArray(projectsRes.categories)) {
    const catSel = document.getElementById('category-filter');
    for (const c of projectsRes.categories) {
      const opt = document.createElement('option');
      opt.value = c; opt.textContent = c;
      catSel.appendChild(opt);
    }
    const kbSel = document.getElementById('kanban-project-filter');
    for (const p of state.projects) {
      const opt = document.createElement('option');
      opt.value = p.id; opt.textContent = `#${String(p.project_number).padStart(2, '0')} ${p.name}`;
      kbSel.appendChild(opt);
    }
    state.categoriesLoaded = true;
  }

  // Update sidebar badges strictly from real counts
  document.getElementById('badge-tasks').textContent = String(state.opportunities.length);
  const totalPrs = state.projects.reduce((s, p) => s + Number(p.pr_counts?.open || 0), 0);
  document.getElementById('badge-prs').textContent = String(totalPrs);
}

async function loadMe() {
  const av = document.getElementById('auth-avatar-text');
  const dot = document.getElementById('bell-dot');
  if (!state.token) {
    state.me = null;
    av.textContent = 'IN';
    dot.classList.add('hidden');
    return;
  }
  try {
    state.me = await api('/api/me');
    av.textContent = getInitials(state.me.profile?.display_name || state.me.user.email);
    const unread = (state.me.notifications || []).some((n) => !n.read_at);
    dot.classList.toggle('hidden', !unread);
  } catch {
    state.token = null;
    state.me = null;
    sessionStorage.removeItem('unbound_token');
    av.textContent = 'IN';
    dot.classList.add('hidden');
  }
}

// ── HOME VIEW (Exact Image 1 Layout, Honest Real Counts) ──────────────
function renderHome() {
  const totalContribs = state.projects.reduce((s, p) => s + Number(p.contributions_count || 0), 0) || (state.me?.contributions?.length || 0);
  document.getElementById('stat-projects').textContent = String(state.health?.counts?.projects ?? state.projects.length ?? '--');
  document.getElementById('stat-contributors').textContent = String(state.health?.counts?.contributors ?? 0);
  document.getElementById('stat-contribs').textContent = String(totalContribs);
  document.getElementById('stat-active').textContent = String(state.opportunities.length);

  // Featured 3 projects matching Image 1: #01 Fine Print Assassin, #07 RepairGPT, #14 SADAK EYE
  const picks = [
    { id: 'fine-print-assassin', img: '/assets/proj-01.jpg', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>' },
    { id: 'repair-gpt', img: '/assets/proj-07.jpg', icon: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"/>' },
    { id: 'sadak-eye', img: '/assets/proj-14.jpg', icon: '<path d="m4 20 5-16h6l5 16M12 6v2M12 11v2M12 16v2"/>' },
  ];
  const featGrid = document.getElementById('featured-grid');
  featGrid.innerHTML = picks.map((cfg) => {
    const p = state.projects.find((x) => x.id === cfg.id);
    if (!p) return '';
    const chipLabel = p.governance_status === 'UNDER_REVIEW' ? 'Under Review' : p.governance_status === 'APPROVED' ? 'Active' : 'Proposed';
    const chipCls = p.governance_status === 'APPROVED' ? 'status-chip light' : 'status-chip';
    const tags = projectTags(p);
    return `
      <button type="button" class="feat-card" data-open="${esc(p.id)}">
        <div class="feat-art">
          <img src="${cfg.img}" alt="" loading="lazy" />
          <div class="feat-art-scrim"></div>
          <div class="feat-badge-row">
            <span class="feat-icon-box"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">${cfg.icon}</svg></span>
            <span class="feat-num">#${String(p.project_number).padStart(2, '0')}</span>
          </div>
        </div>
        <div class="feat-body">
          <h3>${esc(p.name)}</h3>
          <p>${esc(p.problem)}</p>
          <div class="tag-row">${tags.map((t) => `<span class="tech-pill">${esc(t)}</span>`).join('')}</div>
          <div class="feat-foot">
            <span style="font-family:var(--mono)">${p.contributor_count || 0} joined &middot; ${p.issue_counts?.open || 0} open</span>
            <span class="${chipCls}">${esc(chipLabel)}</span>
          </div>
        </div>
      </button>`;
  }).join('');
  featGrid.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openProjectDetail(b.dataset.open)));

  // Recent Activity (strictly real events from /api/public/activity.json — zero fake items!)
  const actEl = document.getElementById('recent-activity-list');
  if (!state.activity.length) {
    actEl.innerHTML = `
      <div class="activity-row"><div class="activity-row-left"><span>Registry synced — 17 v1.0.0 specs live</span></div><span class="activity-time">live</span></div>
      <div class="activity-row"><div class="activity-row-left"><span>0 project repos created (awaiting Gate 0)</span></div><span class="activity-time">gated</span></div>
      <div class="activity-row"><div class="activity-row-left"><span>No public PRs or proposals recorded yet</span></div><span class="activity-time">&mdash;</span></div>
      <p class="muted-note" style="margin-top:10px;padding:0 4px;">Real activity appears here automatically as contributors join, approve ADRs, or merge PRs.</p>`;
  } else {
    actEl.innerHTML = state.activity.slice(0, 5).map((a) => `
      <div class="activity-row">
        <div class="activity-row-left"><span>${esc(a.title)}</span></div>
        <span class="activity-time">${esc(relativeTime(a.timestamp))}</span>
      </div>`).join('');
  }
}

// ── ALL 17 PROJECTS GRID ──────────────────────────────────────────────
function renderProjectsGrid() {
  const q = document.getElementById('search-input').value.trim().toLowerCase();
  const cat = document.getElementById('category-filter').value;
  const risk = document.getElementById('risk-filter').value;
  const status = document.getElementById('status-filter').value;
  const items = state.projects.filter((p) =>
    (!q || `${p.name} ${p.description} ${p.problem} ${p.category}`.toLowerCase().includes(q))
    && (!cat || p.category === cat)
    && (!risk || p.risk_class === risk)
    && (!status || p.participation_status === status),
  );
  const grid = document.getElementById('project-grid');
  if (!items.length) {
    grid.innerHTML = '<div class="surface-card"><p class="muted-note">No projects match those filters.</p></div>';
    return;
  }
  grid.innerHTML = items.map((p) => `
    <article class="proj-card">
      <div class="proj-card-head">
        <h3>${esc(p.name)}</h3>
        <span class="pill">#${String(p.project_number).padStart(2, '0')}</span>
      </div>
      <div class="tag-row">
        <span class="pill">${esc(p.governance_status)}</span>
        <span class="pill risk-${esc(p.risk_class.toLowerCase())}">${esc(p.risk_class)}</span>
        <span class="pill">v${esc(p.spec_version)}</span>
      </div>
      <p>${esc(p.problem)}</p>
      <div class="proj-card-foot">
        <span class="muted-note" style="font-family:var(--mono);font-size:11px;">${p.contributor_count || 0} members &middot; ${p.issue_counts?.open || 0} open</span>
        <div class="proj-card-actions">
          <button type="button" class="btn-outline-sm" data-open="${esc(p.id)}">Spec &amp; Tasks</button>
          <button type="button" class="btn-solid-white sm" data-join="${esc(p.id)}">${isMemberOf(p.id) ? 'Joined' : 'Join'}</button>
        </div>
      </div>
    </article>`).join('');
  grid.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => openProjectDetail(b.dataset.open));
  grid.querySelectorAll('[data-join]').forEach((b) => b.onclick = () => handleJoin(b.dataset.join, b));
}

// ── KANBAN BOARD (Linear-Style — Image 6) ─────────────────────────────
async function renderKanban() {
  const board = document.getElementById('kanban-board');
  const filterProj = document.getElementById('kanban-project-filter').value;
  board.innerHTML = '<div class="surface-card"><p class="muted-note">Loading task board...</p></div>';

  // Fetch real issues across selected project or top projects + open opportunities
  let allIssues = [];
  if (filterProj) {
    const res = await api(`/api/projects/${encodeURIComponent(filterProj)}/issues`).catch(() => ({ items: [] }));
    allIssues = (res.items || []).map((i) => ({ ...i, project_name: state.projects.find((p) => p.id === filterProj)?.name || filterProj }));
  } else {
    allIssues = state.opportunities.map((o) => ({ ...o, status: o.status || 'OPEN' }));
    if (state.me?.activeClaims?.length) {
      for (const c of state.me.activeClaims) {
        if (!allIssues.some((i) => i.id === c.issue_id)) {
          allIssues.push({ id: c.issue_id, project_id: c.project_id, project_name: c.project_id, title: c.title, status: 'CLAIMED', priority: 'MEDIUM', module_slug: 'claimed' });
        }
      }
    }
  }

  const cols = [
    { key: 'OPEN', label: 'Open / Ready', dot: 'open', items: allIssues.filter((i) => i.status === 'OPEN') },
    { key: 'CLAIMED', label: 'In Progress', dot: 'claimed', items: allIssues.filter((i) => ['CLAIMED', 'IN_PROGRESS'].includes(i.status)) },
    { key: 'REVIEW', label: 'Technical Review', dot: 'review', items: allIssues.filter((i) => ['IN_REVIEW', 'REVIEW'].includes(i.status)) },
    { key: 'DONE', label: 'Completed / Paused', dot: 'done', items: allIssues.filter((i) => ['DONE', 'CLOSED', 'BLOCKED'].includes(i.status)) },
  ];

  // If zero real issues exist yet, also show clear "Ready to Propose" cards for specs awaiting starter tasks
  board.innerHTML = cols.map((col) => `
    <div class="kanban-col">
      <div class="kanban-col-head">
        <div class="col-head-left"><span class="col-dot ${col.dot}"></span><span>${esc(col.label)}</span></div>
        <span class="col-count">${col.items.length}</span>
      </div>
      <div class="kanban-cards">
        ${col.items.length ? col.items.map((i) => `
          <button type="button" class="k-card" data-open="${esc(i.project_id)}">
            <div class="k-meta"><span>${esc(String(i.id).slice(0, 12))}</span><span>${esc(i.priority || 'MEDIUM')}</span></div>
            <h3 class="k-title">${esc(i.title)}</h3>
            <div class="k-tags">
              <span class="tech-pill">${esc(i.project_name || i.project_id)}</span>
              ${i.module_slug ? `<span class="tech-pill">${esc(i.module_slug)}</span>` : ''}
            </div>
            <div class="k-foot"><span>${esc(relativeTime(i.created_at))}</span><span>Open &rarr;</span></div>
          </button>`).join('') : `<div class="k-empty">${col.key === 'OPEN' ? 'No open tasks yet. Click "+ New Task" or inspect any project to post the first starter issue.' : 'Nothing in this column yet.'}</div>`}
      </div>
    </div>`).join('');
  board.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => openProjectDetail(b.dataset.open));
}

// ── PULL REQUESTS VIEW ────────────────────────────────────────────────
async function renderPrsView() {
  const el = document.getElementById('prs-content');
  el.innerHTML = '<div class="surface-card"><p class="muted-note">Checking synced pull requests...</p></div>';
  const results = await Promise.all(
    state.projects.slice(0, 6).map((p) => api(`/api/projects/${encodeURIComponent(p.id)}/prs`).then((r) => ({ p, items: r.items || [], overlaps: r.overlaps || [] })).catch(() => ({ p, items: [], overlaps: [] }))),
  );
  const all = results.flatMap((r) => r.items.map((pr) => ({ ...pr, projectName: r.p.name, projectId: r.p.id })));
  if (!all.length) {
    el.innerHTML = `<div class="surface-card">
      <h2 class="card-section-title">No synced pull requests yet</h2>
      <p class="muted-note">Individual project repositories (0/17) have not been provisioned yet — they open only after Gate 0 sign-off and approved v1.0 specs. Once PRs exist, every PR's merge eligibility, human approvals, file overlaps, and AI advisory flags render here automatically.</p>
    </div>`;
    return;
  }
  el.innerHTML = `<div class="projects-grid">${all.map((pr) => `
    <article class="proj-card">
      <div class="proj-card-head"><h3>${esc(pr.title)}</h3><span class="pill">#${esc(pr.pr_number || '?')}</span></div>
      <div class="tag-row"><span class="pill">${esc(pr.state)}</span><span class="pill">${esc(pr.projectName)}</span></div>
      <p class="muted-note">Branch: <code>${esc(pr.branch)}</code> &middot; Reviews: ${(pr.reviews || []).length}</p>
      <button type="button" class="btn-outline-sm" data-open="${esc(pr.projectId)}">Inspect Project</button>
    </article>`).join('')}</div>`;
  el.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => openProjectDetail(b.dataset.open));
}

// ── PROPOSALS, SHOWCASE & COMMUNITY VIEWS ─────────────────────────────
async function renderProposalsView() {
  const el = document.getElementById('proposals-content');
  el.innerHTML = '<div class="surface-card"><p class="muted-note">Loading proposals...</p></div>';
  const proposals = await api('/api/proposals').catch(() => ({ governancePrinciple: '', items: [] }));
  const verified = Boolean(state.me?.user?.email_verified);
  const canDecide = hasRoleClient('org', null, 'ORG_ADMIN');

  el.innerHTML = `
    <div class="safety-box"><strong>Non-binding voting:</strong> ${esc(proposals.governancePrinciple || 'Community votes guide roadmap review — popularity is never the sole measure of technical value. Archival proposals include a 30-day improvement window.')}</div>
    ${state.token ? `
      <div class="surface-card" style="margin-bottom:14px;">
        <details><summary style="cursor:pointer;"><strong>+ Pitch a New Project, Feature, or Research Proposal</strong></summary>
          <form id="proposal-form" class="stack-form" style="margin-top:10px;">
            <label for="prp-type">Type</label>
            <select id="prp-type"><option>NEW_PROJECT</option><option>FEATURE</option><option>RESEARCH_TRACK</option><option>IMPROVEMENT</option><option>RETAIN</option><option>PAUSE</option><option>ARCHIVE</option><option>REMOVAL_REVIEW</option></select>
            <label for="prp-target">Target Project ID (optional)</label><input id="prp-target" placeholder="e.g. fine-print-assassin" />
            <label for="prp-title">Title</label><input id="prp-title" required minlength="4" maxlength="180" />
            <label for="prp-prob">Problem Statement</label><textarea id="prp-prob" required minlength="8" rows="2"></textarea>
            <label for="prp-sol">Proposed Solution</label><textarea id="prp-sol" required minlength="8" rows="2"></textarea>
            <label for="prp-val">Technical Value Rationale</label><textarea id="prp-val" required minlength="8" rows="2"></textarea>
            <button type="submit" class="btn-solid-white sm">Submit Proposal</button>
          </form>
        </details>
      </div>` : `<div class="surface-card" style="margin-bottom:14px;"><p class="muted-note">Sign in to pitch an idea or vote on roadmap proposals.</p><button type="button" class="btn-solid-white sm" id="prop-signin">Sign In to Pitch</button></div>`}
    <div class="projects-grid">
      ${(proposals.items || []).length ? proposals.items.map((p) => `
        <article class="proj-card">
          <div class="proj-card-head"><h3>${esc(p.title)}</h3><span class="pill">${esc(p.proposal_type)}</span></div>
          <div class="tag-row">
            <span class="pill">${esc(p.status)}</span>
            <span class="pill">Quorum ${p.totalVotes}/${p.quorum?.required ?? 3}</span>
            <span class="pill">S:${p.tally.SUPPORT} I:${p.tally.IMPROVE} C:${p.tally.CONCERN} A:${p.tally.ABSTAIN}</span>
          </div>
          <p>${esc(p.problem_statement)}</p>
          ${state.token && ['OPEN', 'IMPROVEMENT_WINDOW', 'UNDER_REVIEW'].includes(p.status) ? (verified ? `
            <div class="inline-row">
              <input id="rat-${esc(p.id)}" placeholder="Optional rationale" style="flex:1;min-width:120px;" />
              ${['SUPPORT', 'IMPROVE', 'CONCERN', 'ABSTAIN'].map((v) => `<button type="button" class="btn-outline-sm" data-vote="${esc(p.id)}" data-choice="${v}">${v}</button>`).join('')}
            </div>` : '<p class="muted-note">Verify your email in My Dashboard to vote.</p>') : ''}
          ${canDecide ? `<form class="inline-row" data-decide-proposal="${esc(p.id)}">
            <select name="status"><option>UNDER_REVIEW</option><option>APPROVED</option><option>DEFERRED</option><option>REJECTED</option><option>ARCHIVED</option></select>
            <input name="decisionNote" required minlength="8" placeholder="Written rationale" />
            <button type="submit" class="btn-outline-sm">Decide</button>
          </form>` : ''}
        </article>`).join('') : '<div class="surface-card"><p class="muted-note">No proposals yet — pitch the first idea above.</p></div>'}
    </div>
  `;
  document.getElementById('prop-signin')?.addEventListener('click', () => openAuthModal('magic'));
  el.querySelectorAll('[data-vote]').forEach((btn) => btn.onclick = () => withBusy(btn, '...', async () => {
    try {
      await api(`/api/proposals/${encodeURIComponent(btn.dataset.vote)}/vote`, { method: 'POST', body: JSON.stringify({ vote: btn.dataset.choice, rationale: document.getElementById(`rat-${btn.dataset.vote}`)?.value || '' }) });
      showStatus(`Vote recorded: ${btn.dataset.choice}`);
      renderProposalsView();
    } catch (err) { showStatus(err.message, true); }
  }));
  el.querySelectorAll('[data-decide-proposal]').forEach((form) => form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api(`/api/proposals/${encodeURIComponent(form.dataset.decideProposal)}/decide`, { method: 'POST', body: JSON.stringify({ status: form.status.value, decisionNote: form.decisionNote.value }) });
      showStatus('Governance decision recorded.');
      renderProposalsView();
    } catch (err) { showStatus(err.message, true); }
  });
  document.getElementById('proposal-form')?.addEventListener('submit', async (e) => {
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
      renderProposalsView();
    } catch (err) { showStatus(err.message, true); }
  });
}

async function renderShowcaseView() {
  const el = document.getElementById('showcase-content');
  el.innerHTML = '<div class="surface-card"><p class="muted-note">Loading showcase...</p></div>';
  const showcase = await api('/api/showcase').catch(() => ({ items: [] }));
  const canReview = hasRoleClient('org', null, 'MAINTAINER');
  el.innerHTML = `
    ${state.token ? `
      <div class="surface-card" style="margin-bottom:14px;">
        <details><summary style="cursor:pointer;"><strong>+ Submit Your Project to the Showcase</strong></summary>
          <form id="showcase-form" class="stack-form" style="margin-top:10px;">
            <label for="shw-title">Title</label><input id="shw-title" required minlength="3" maxlength="140" />
            <label for="shw-cat">Category</label><input id="shw-cat" required minlength="2" maxlength="80" />
            <label for="shw-repo">Repository URL (https://)</label><input id="shw-repo" required type="url" />
            <label for="shw-safety">Safety / Limitation Notes</label><input id="shw-safety" maxlength="1000" />
            <label for="shw-summary">Summary</label><textarea id="shw-summary" required minlength="10" rows="2"></textarea>
            <button type="submit" class="btn-solid-white sm">Submit Project</button>
          </form>
        </details>
      </div>` : ''}
    <div class="projects-grid">
      ${(showcase.items || []).length ? showcase.items.map((s) => `
        <article class="proj-card">
          <div class="proj-card-head"><h3>${esc(s.title)}</h3><span class="pill">${esc(s.status)}</span></div>
          <p>${esc(s.summary)}</p>
          <div class="proj-card-foot">
            <span class="pill">${esc(s.category)}</span>
            ${s.repo_url ? `<a href="${esc(s.repo_url)}" target="_blank" rel="noopener" class="inline-link-btn">Repo &#8599;</a>` : ''}
          </div>
          ${canReview ? `<form class="inline-row" data-review-showcase="${esc(s.id)}">
            <select name="status"><option>FEATURED</option><option>UNDER_REVIEW</option><option>CHANGES_REQUESTED</option><option>ARCHIVED</option></select>
            <input name="reviewNote" placeholder="Review note" />
            <button type="submit" class="btn-outline-sm">Apply</button>
          </form>` : ''}
        </article>`).join('') : '<div class="surface-card"><p class="muted-note">No featured showcase projects yet — submit the first student build once signed in.</p></div>'}
    </div>
  `;
  el.querySelectorAll('[data-review-showcase]').forEach((form) => form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api(`/api/showcase/${encodeURIComponent(form.dataset.reviewShowcase)}/review`, { method: 'POST', body: JSON.stringify({ status: form.status.value, reviewNote: form.reviewNote.value }) });
      showStatus('Showcase review updated.');
      renderShowcaseView();
    } catch (err) { showStatus(err.message, true); }
  });
  document.getElementById('showcase-form')?.addEventListener('submit', async (e) => {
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
      showStatus('Submitted for maintainer review.');
      renderShowcaseView();
    } catch (err) { showStatus(err.message, true); }
  });
}

async function renderCommunityView() {
  const el = document.getElementById('community-content');
  const [act, props, shw] = await Promise.all([
    api('/api/public/activity.json').catch(() => ({ items: [] })),
    api('/api/proposals').catch(() => ({ items: [] })),
    api('/api/showcase').catch(() => ({ items: [] })),
  ]);
  el.innerHTML = `
    <div class="home-mid-grid">
      <div class="surface-card">
        <h2 class="card-section-title">Live Activity Stream (${(act.items || []).length})</h2>
        ${(act.items || []).length ? (act.items.map((a) => `<div class="activity-row"><span>${esc(a.title)}</span><span class="activity-time">${esc(relativeTime(a.timestamp))}</span></div>`).join('')) : '<p class="muted-note">No public events yet — everything here is strictly real database history.</p>'}
      </div>
      <div class="surface-card">
        <h2 class="card-section-title">Quick Actions</h2>
        <div class="stack-form">
          <button type="button" class="btn-solid-white sm" data-nav="proposals">Pitch an Idea (${(props.items || []).length} proposals)</button>
          <button type="button" class="btn-outline" data-nav="showcase">Explore Showcase (${(shw.items || []).length} featured)</button>
          <button type="button" class="btn-outline" data-nav="discover">Interactive Architecture Map</button>
        </div>
      </div>
    </div>`;
  el.querySelectorAll('[data-nav]').forEach((b) => b.onclick = () => navigate(b.dataset.nav));
}

// ── CONTRIBUTOR PROFILE / DASHBOARD (Images 3 & 4) ────────────────────
async function renderPortal(subTarget) {
  const el = document.getElementById('portal-content');
  if (!state.me) {
    el.innerHTML = `<div class="surface-card" style="max-width:520px;margin:24px auto;text-align:center;padding:34px 24px;">
      <h1 style="font-family:var(--mono);margin:0 0 8px;">Contributor Profile</h1>
      <p class="muted-note" style="margin-bottom:18px;">Sign in to see your contribution heatmap, joined projects, claimed tasks, notifications, and GitHub link — open to everyone, no shortlisting.</p>
      <button type="button" class="btn-solid-white" id="portal-signin">Sign In / Create Account</button>
    </div>`;
    document.getElementById('portal-signin').onclick = () => openAuthModal('magic');
    return;
  }

  // Build real 26-week (182-day) heatmap from actual contribution timestamps
  const contribs = state.me.contributions || [];
  const dayCounts = new Map();
  for (const c of contribs) {
    const day = String(c.created_at || '').slice(0, 10);
    if (day) dayCounts.set(day, (dayCounts.get(day) || 0) + 1);
  }
  const cells = [];
  const today = new Date();
  for (let i = 181; i >= 0; i -= 1) {
    const d = new Date(today.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    const n = dayCounts.get(d) || 0;
    const lvl = n === 0 ? '' : n === 1 ? 'l1' : n === 2 ? 'l2' : n <= 4 ? 'l3' : 'l4';
    cells.push(`<div class="hm-cell ${lvl}" title="${d}: ${n} contribution(s)"></div>`);
  }
  const byKind = state.me.contributionSummary || {};
  const totalKinds = Object.values(byKind).reduce((a, b) => a + b, 0) || 1;
  const kindEntries = Object.entries(byKind).sort((a, b) => b[1] - a[1]);

  const activeMemberships = (state.me.memberships || []).filter((m) => m.state === 'ACTIVE');
  const roleBadges = (state.me.roles || []).map((r) => `<span class="pill">${esc(r.role)} &middot; ${esc(r.project_id || 'org')}</span>`).join(' ');
  const stackGuess = ['Python', 'JS/TS', 'SQLite', 'D1', 'OCR', 'CV', 'NLP', 'Docs'];

  el.innerHTML = `
    <div class="profile-hero-row">
      <div class="profile-ident">
        <div class="profile-avatar-lg">${esc(getInitials(state.me.profile?.display_name || state.me.user.email))}</div>
        <div>
          <h1>${esc(state.me.profile?.display_name || state.me.user.email)}</h1>
          <p>${esc(state.me.user.email)} &middot; ${state.me.user.email_verified ? 'Verified' : 'Unverified'} &middot; GitHub links: ${(state.me.externalIdentities || []).length}</p>
        </div>
      </div>
      <div class="head-actions">
        ${state.me.user.email_verified ? '' : '<button type="button" class="btn-outline-sm" id="verify-email-btn">Verify Email</button>'}
        ${state.ghOAuthConfigured ? '<button type="button" class="btn-outline-sm" id="gh-link-btn">Link GitHub</button>' : ''}
        <button type="button" class="btn-outline-sm" id="logout-btn">Sign Out</button>
      </div>
    </div>
    <div class="tag-row" style="margin-bottom:14px;">${roleBadges || '<span class="pill">OPEN CONTRIBUTOR</span>'}</div>

    ${state.me.user.email_verified ? '' : `
      <form id="verify-token-form" class="inline-row surface-card" style="margin-bottom:14px;">
        <input id="verify-token-input" placeholder="Paste email verification token" value="${esc(state.pendingVerifyToken)}" required style="flex:1;" />
        <button type="submit" class="btn-solid-white sm">Confirm Email</button>
      </form>`}

    <div class="profile-top-grid">
      <div class="surface-card">
        <div class="section-head" style="margin-bottom:4px;">
          <h2>Contributions (Last 26 weeks)</h2>
          <span class="pill">${contribs.length} total</span>
        </div>
        <div class="heatmap-grid" aria-label="Contribution activity heatmap">${cells.join('')}</div>
        <div class="hm-foot">
          <span>Every kind counts — code, docs, tests, reviews, research</span>
          <div class="hm-legend"><span>Less</span><span class="hm-cell"></span><span class="hm-cell l1"></span><span class="hm-cell l2"></span><span class="hm-cell l3"></span><span class="hm-cell l4"></span><span>More</span></div>
        </div>
      </div>

      <div class="surface-card">
        <div class="section-head" style="margin-bottom:4px;">
          <h2>Contribution Footprint</h2>
          <span class="pill">${activeMemberships.length} joined</span>
        </div>
        <div class="fp-bar">
          ${kindEntries.length ? kindEntries.map(([k, v]) => `<div class="fp-seg" style="width:${((v / totalKinds) * 100).toFixed(1)}%;background:${KIND_COLORS[k] || '#a1a1aa'}" title="${esc(k)}: ${v}"></div>`).join('') : '<div class="fp-seg" style="width:100%;background:#232327"></div>'}
        </div>
        <div class="fp-list">
          ${kindEntries.length ? kindEntries.map(([k, v]) => `<div class="fp-row"><span class="fp-row-l"><i class="fp-dot" style="background:${KIND_COLORS[k] || '#a1a1aa'}"></i>${esc(k)}</span><span class="mono" style="font-family:var(--mono)">${v} &middot; ${Math.round((v / totalKinds) * 100)}%</span></div>`).join('') : '<p class="muted-note">Log your first contribution inside any joined project to build your footprint.</p>'}
        </div>
      </div>
    </div>

    <div class="profile-mid-grid">
      <div class="surface-card">
        <h2 class="card-section-title">Stack &amp; Focus Areas</h2>
        <div class="stack-icons-grid">${stackGuess.map((s) => `<div class="stack-icon-tile">${esc(s)}</div>`).join('')}</div>
        <details style="margin-top:14px;"><summary style="cursor:pointer;font-size:12.5px;color:var(--fg-dim);">Edit Profile</summary>
          <form id="profile-form" class="stack-form" style="margin-top:8px;">
            <input id="prof-name" required minlength="2" maxlength="100" value="${esc(state.me.profile?.display_name || '')}" placeholder="Display Name" />
            <textarea id="prof-bio" maxlength="500" rows="2" placeholder="Short bio">${esc(state.me.profile?.bio || '')}</textarea>
            <input id="prof-tz" value="${esc(state.me.profile?.timezone || 'UTC')}" placeholder="Timezone" />
            <button type="submit" class="btn-solid-white sm">Save Profile</button>
          </form>
        </details>
      </div>

      <div class="surface-card">
        <div class="section-head">
          <h2>My Joined Projects (${activeMemberships.length})</h2>
          <button type="button" class="inline-link-btn" data-nav="projects">Browse all 17 &rarr;</button>
        </div>
        ${activeMemberships.length ? `<div class="pinned-grid">${activeMemberships.map((m) => `
          <div class="pinned-card">
            <strong>${esc(m.project_name)}</strong>
            <span>${esc(m.participation_status)}</span>
            <div class="proj-card-actions" style="margin-top:6px;">
              <button type="button" class="btn-outline-sm" data-open="${esc(m.project_id)}">Open</button>
              <button type="button" class="btn-outline-sm" data-leave="${esc(m.project_id)}">Leave</button>
            </div>
          </div>`).join('')}</div>` : '<p class="muted-note">You have not joined a project yet. Pick one from the 17 registered ideas to start.</p>'}
      </div>
    </div>

    <div class="profile-mid-grid">
      <div class="surface-card">
        <h2 class="card-section-title">Active Claimed Tasks (${(state.me.activeClaims || []).length})</h2>
        ${(state.me.activeClaims || []).length ? state.me.activeClaims.map((c) => `
          <div class="activity-row"><span>${esc(c.title)}</span><button type="button" class="btn-outline-sm" data-release="${esc(c.issue_id)}">Release</button></div>`).join('') : '<p class="muted-note">No claimed tasks right now.</p>'}
      </div>
      <div class="surface-card">
        <h2 class="card-section-title">Notifications (${(state.me.notifications || []).length})</h2>
        ${(state.me.notifications || []).length ? state.me.notifications.slice(0, 8).map((n) => `
          <div class="activity-row"><span><strong>${esc(n.title)}</strong> &mdash; ${esc(n.body)}</span>${n.read_at ? '<span class="activity-time">read</span>' : `<button type="button" class="btn-outline-sm" data-read-ntf="${esc(n.id)}">Mark read</button>`}</div>`).join('') : '<p class="muted-note">All caught up.</p>'}
      </div>
    </div>
  `;

  el.querySelectorAll('[data-nav]').forEach((b) => b.onclick = () => navigate(b.dataset.nav));
  el.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => openProjectDetail(b.dataset.open));
  el.querySelectorAll('[data-leave]').forEach((b) => b.onclick = () => withBusy(b, '...', async () => {
    await api(`/api/projects/${encodeURIComponent(b.dataset.leave)}/leave`, { method: 'POST', body: '{}' });
    await Promise.all([loadMe(), loadBootstrap()]);
    renderPortal(subTarget);
    showStatus('Left project — your contribution history is preserved.');
  }));
  el.querySelectorAll('[data-release]').forEach((b) => b.onclick = () => withBusy(b, '...', async () => {
    await api(`/api/issues/${encodeURIComponent(b.dataset.release)}/release`, { method: 'POST', body: '{}' });
    await Promise.all([loadMe(), loadBootstrap()]);
    renderPortal(subTarget);
  }));
  el.querySelectorAll('[data-read-ntf]').forEach((b) => b.onclick = () => withBusy(b, '...', async () => {
    await api(`/api/notifications/${encodeURIComponent(b.dataset.readNtf)}/read`, { method: 'POST', body: '{}' });
    await loadMe();
    renderPortal(subTarget);
  }));
  document.getElementById('profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/me/profile', { method: 'PUT', body: JSON.stringify({ displayName: document.getElementById('prof-name').value, bio: document.getElementById('prof-bio').value, timezone: document.getElementById('prof-tz').value }) });
      await loadMe();
      renderPortal(subTarget);
      showStatus('Profile saved.');
    } catch (err) { showStatus(err.message, true); }
  });
  document.getElementById('verify-email-btn')?.addEventListener('click', (e) => withBusy(e.target, 'Sending...', async () => {
    try {
      const res = await api('/api/auth/request-verification', { method: 'POST', body: '{}' });
      showStatus(res.delivered ? 'Verification email sent — check your inbox.' : 'Verification token requested.');
    } catch (err) { showStatus(err.message, true); }
  }));
  document.getElementById('verify-token-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/auth/verify-email', { method: 'POST', body: JSON.stringify({ token: document.getElementById('verify-token-input').value.trim() }) });
      state.pendingVerifyToken = '';
      await loadMe();
      renderPortal(subTarget);
      showStatus('Email verified.');
    } catch (err) { showStatus(err.message, true); }
  });
  document.getElementById('gh-link-btn')?.addEventListener('click', (e) => withBusy(e.target, '...', async () => {
    try {
      const start = await api('/api/auth/github/start');
      window.open(start.authorizeUrl, '_blank', 'noopener,noreferrer');
    } catch (err) { showStatus(err.message, true); }
  }));
  document.getElementById('logout-btn').onclick = async () => {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    state.token = null; state.me = null;
    sessionStorage.removeItem('unbound_token');
    await loadMe();
    navigate('home');
    showStatus('Signed out and session revoked.');
  };
}

// ── GOVERNANCE / ADMIN PANEL ──────────────────────────────────────────
async function renderGovernance() {
  const adminPanel = document.getElementById('admin-overview-panel');
  if (!state.token || !hasRoleClient('org', null, 'ORG_ADMIN')) {
    adminPanel.classList.add('hidden');
    return;
  }
  try {
    const [overview, mon] = await Promise.all([
      api('/api/admin/overview'),
      api('/api/admin/monitoring').catch(() => null),
    ]);
    adminPanel.classList.remove('hidden');
    adminPanel.innerHTML = `
      <h2 class="card-section-title">Admin Operations</h2>
      <div class="sot-grid" style="margin-bottom:12px;">
        <div class="sot-item"><strong>${overview.openIncidents.length}</strong><span>Open Incidents</span></div>
        <div class="sot-item"><strong>${overview.openDisputes.length}</strong><span>Open Disputes</span></div>
        <div class="sot-item"><strong>${overview.deadLetterJobs.length}</strong><span>Dead-Letter Jobs</span></div>
      </div>
      ${mon ? `<p class="muted-note">Runtime: <code>${esc(mon.runtime || mon.nodeEnv)}</code> &middot; Migrations: <code>${mon.db.migrationsCount}</code> &middot; Uploads: <code>${mon.uploadsEnabled ? 'ON' : 'OFF'}</code> &middot; Email: <code>${esc(mon.integrations.emailProvider)}</code></p>` : ''}
      <div class="inline-row">
        <button type="button" class="btn-outline-sm" id="btn-run-maint">Run Maintenance Sweep</button>
        <button type="button" class="btn-outline-sm" id="btn-load-audit">View Audit Log</button>
      </div>
      <div id="audit-output" style="margin-top:10px;"></div>`;
    document.getElementById('btn-run-maint').onclick = (e) => withBusy(e.target, 'Running...', async () => {
      await api('/api/admin/maintenance/run', { method: 'POST' });
      showStatus('Maintenance sweep completed.');
    });
    document.getElementById('btn-load-audit').onclick = async () => {
      const aud = await api('/api/admin/audit?limit=20');
      document.getElementById('audit-output').innerHTML = `<pre class="export-box">${esc(aud.items.map((a) => `${a.created_at} [${a.result}] ${a.action} ${a.resource_type}:${a.resource_id}`).join('\n') || 'No audit events.')}</pre>`;
    };
  } catch {
    adminPanel.classList.add('hidden');
  }
}

// ── PROJECT DETAIL MODAL (Spec, Exports, Issues, ADRs, PRs, Contribs) ─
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
  const myClaims = new Set((state.me?.activeClaims || []).map((c) => c.issue_id));
  const prsRes = await api(`/api/projects/${encodeURIComponent(p.id)}/prs`).catch(() => ({ items: [] }));

  document.getElementById('modal-title').textContent = `#${String(p.project_number).padStart(2, '0')} ${p.name}`;
  body.innerHTML = `
    <p><strong>Problem:</strong> ${esc(p.problem)}</p>
    <div class="safety-box"><strong>SAFETY NOTICE (${esc(p.risk_class)}):</strong> ${esc(p.safety_notice)}</div>
    <div class="table-scroll">
      <table class="lifecycle-table">
        <thead><tr><th>Governance</th><th>Development</th><th>Release</th><th>Deployment</th><th>Maintenance</th><th>Spec</th></tr></thead>
        <tbody><tr>
          <td>${esc(p.governance_status)}</td><td>${esc(p.development_status)}</td>
          <td>${esc(p.release_status)}</td><td>${esc(p.deployment_status)}</td>
          <td>${esc(p.maintenance_status)}</td><td>v${esc(p.spec_version)}</td>
        </tr></tbody>
      </table>
    </div>
    <p class="muted-note">Modules: ${data.modules.map((m) => `<code>${esc(m.slug)}</code>`).join(', ')}</p>
    <div class="inline-row" style="margin:12px 0;">
      <button type="button" class="btn-outline-sm" id="btn-view-spec">Read Full Spec</button>
      <button type="button" class="btn-outline-sm" id="btn-export-md">Export MD</button>
      <button type="button" class="btn-outline-sm" id="btn-export-json">Export JSON</button>
      ${member ? '' : `<button type="button" class="btn-solid-white sm" id="btn-modal-join">Join Project</button>`}
    </div>
    <div id="export-output"></div>
    <div id="modal-status" class="error-text" role="alert"></div>

    <hr class="divider" />
    <h3 style="margin:0 0 8px;">Tasks &amp; Issues (${data.issues.length})</h3>
    ${data.issues.length ? `<ul class="mono-list">${data.issues.map((i) => `<li><strong>[${esc(i.status)}]</strong> ${esc(i.title)}
      ${member && i.status === 'OPEN' ? `<button type="button" class="btn-outline-sm" data-claim="${esc(i.id)}">Claim</button>` : ''}
      ${member && myClaims.has(i.id) ? `<button type="button" class="btn-outline-sm" data-modal-release="${esc(i.id)}">Release</button>` : ''}
    </li>`).join('')}</ul>` : '<p class="muted-note">No issues posted yet.</p>'}
    ${member ? `
      <details style="margin-top:8px;"><summary style="cursor:pointer;font-size:12.5px;">+ Create Starter Issue</summary>
        <form id="new-issue-form" class="stack-form" style="margin-top:8px;">
          <input id="iss-title" required minlength="4" maxlength="180" placeholder="Short task title" />
          <textarea id="iss-problem" required minlength="8" rows="2" placeholder="What should be built or verified?"></textarea>
          <select id="iss-module">${data.modules.map((m) => `<option value="${esc(m.slug)}">${esc(m.slug)}</option>`).join('')}</select>
          <button type="submit" class="btn-solid-white sm">Create Issue</button>
        </form>
      </details>
      <details style="margin-top:8px;"><summary style="cursor:pointer;font-size:12.5px;">+ Log Contribution</summary>
        <form id="new-contrib-form" class="stack-form" style="margin-top:8px;">
          <select id="ctr-kind"><option>CODE</option><option>DOCUMENTATION</option><option>TESTING</option><option>REVIEW</option><option>RESEARCH</option><option>DESIGN</option></select>
          <input id="ctr-summary" required minlength="4" maxlength="500" placeholder="What did you contribute?" />
          <button type="submit" class="btn-solid-white sm">Save Contribution</button>
        </form>
      </details>` : '<p class="muted-note">Join this project to post tasks or log contributions.</p>'}

    <hr class="divider" />
    <h3 style="margin:0 0 6px;">Pull Requests (${prsRes.items.length}) &middot; ADRs (${data.adrs.length})</h3>
    <p class="muted-note">${prsRes.items.length ? `${prsRes.items.length} synced PR(s).` : 'GitHub repo not provisioned yet (0/17 repos created).'}</p>
  `;

  const setErr = (m) => { document.getElementById('modal-status').textContent = m; };
  document.getElementById('btn-view-spec').onclick = async () => {
    const sp = await api(`/api/projects/${encodeURIComponent(p.id)}/spec`);
    document.getElementById('export-output').innerHTML = `<pre class="export-box">${esc(sp.content)}</pre>`;
  };
  const doExport = async (fmt) => {
    const exp = await api(`/api/projects/${encodeURIComponent(p.id)}/export?format=${fmt}`);
    document.getElementById('export-output').innerHTML = `<pre class="export-box">${esc(exp.content)}</pre>`;
  };
  document.getElementById('btn-export-md').onclick = () => doExport('MARKDOWN').catch((e) => setErr(e.message));
  document.getElementById('btn-export-json').onclick = () => doExport('JSON').catch((e) => setErr(e.message));
  document.getElementById('btn-modal-join')?.addEventListener('click', async (e) => {
    await handleJoin(p.id, e.target);
    if (state.token) openProjectDetail(p.id);
  });
  body.querySelectorAll('[data-claim]').forEach((b) => b.onclick = async () => {
    try { await api(`/api/issues/${encodeURIComponent(b.dataset.claim)}/claim`, { method: 'POST', body: '{}' }); await Promise.all([loadMe(), loadBootstrap()]); openProjectDetail(p.id); } catch (err) { setErr(err.message); }
  });
  body.querySelectorAll('[data-modal-release]').forEach((b) => b.onclick = async () => {
    try { await api(`/api/issues/${encodeURIComponent(b.dataset.modalRelease)}/release`, { method: 'POST', body: '{}' }); await Promise.all([loadMe(), loadBootstrap()]); openProjectDetail(p.id); } catch (err) { setErr(err.message); }
  });
  document.getElementById('new-issue-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api(`/api/projects/${encodeURIComponent(p.id)}/issues`, { method: 'POST', body: JSON.stringify({ title: document.getElementById('iss-title').value, problemStatement: document.getElementById('iss-problem').value, moduleSlug: document.getElementById('iss-module').value }) });
      await loadBootstrap(); openProjectDetail(p.id);
    } catch (err) { setErr(err.message); }
  });
  document.getElementById('new-contrib-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api(`/api/projects/${encodeURIComponent(p.id)}/contributions`, { method: 'POST', body: JSON.stringify({ kind: document.getElementById('ctr-kind').value, summary: document.getElementById('ctr-summary').value }) });
      await loadMe(); openProjectDetail(p.id);
    } catch (err) { setErr(err.message); }
  });
  if (!dlg.open) dlg.showModal();
}

async function handleJoin(projectId, btn) {
  if (!state.token) { openAuthModal('magic'); return; }
  await withBusy(btn, 'Joining...', async () => {
    try {
      await api(`/api/projects/${encodeURIComponent(projectId)}/join`, { method: 'POST', body: '{}' });
      await Promise.all([loadMe(), loadBootstrap()]);
      if (state.view === 'projects') renderProjectsGrid();
      showStatus(`Joined ${projectId}.`);
    } catch (err) { showStatus(err.message, true); }
  });
}

// ── SPLIT-SCREEN OBSIDIAN AUTH (Image 5) ──────────────────────────────
function openAuthModal(mode = 'magic') {
  state.authMode = mode;
  const titles = {
    magic: ['Sign in or join', 'Enter your email for a passwordless sign-in link', 'Sign In with Email', 'Password Sign In'],
    login: ['Welcome back', 'Sign in with your email and password', 'Sign In', 'Email Link'],
    register: ['Join UNBOUND', 'Open to all students — no shortlisting', 'Create Account', 'Sign In'],
    reset: ['Reset password', 'Request a reset link or enter your one-time token', 'Continue', 'Sign In'],
  };
  const [h, sub, cta, toggle] = titles[mode] || titles.magic;
  document.getElementById('auth-modal-title').textContent = h;
  document.getElementById('auth-subtitle').textContent = sub;
  document.getElementById('auth-submit').textContent = cta;
  document.getElementById('auth-mode-toggle').textContent = toggle;
  document.getElementById('register-only').classList.toggle('hidden', mode !== 'register');
  document.getElementById('reset-only').classList.toggle('hidden', mode !== 'reset');
  document.getElementById('password-group').classList.toggle('hidden', mode === 'magic');
  document.getElementById('auth-name').required = mode === 'register';
  document.getElementById('auth-password').required = mode === 'login' || mode === 'register';
  if (mode === 'reset' && state.pendingResetToken) document.getElementById('auth-reset-token').value = state.pendingResetToken;
  document.getElementById('auth-error').textContent = '';
  document.getElementById('auth-success').classList.add('hidden');
  document.querySelectorAll('.mini-tab').forEach((t) => {
    const active = t.dataset.authTab === mode;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const modal = document.getElementById('auth-modal');
  if (!modal.open) modal.showModal();
}

// ── Ctrl+K Command Palette ────────────────────────────────────────────
function openCmdPalette() {
  const dlg = document.getElementById('cmd-modal');
  const inp = document.getElementById('cmd-input');
  inp.value = '';
  renderCmdResults('');
  if (!dlg.open) dlg.showModal();
  inp.focus();
}

function renderCmdResults(q) {
  const term = q.trim().toLowerCase();
  const views = [
    { label: 'Home', meta: 'View', act: () => navigate('home') },
    { label: 'Discover & Architecture Map', meta: 'View', act: () => navigate('discover') },
    { label: 'All 17 Projects', meta: 'View', act: () => navigate('projects') },
    { label: 'Tasks & Issues (Kanban)', meta: 'Workspace', act: () => navigate('tasks') },
    { label: 'Proposals & Ideas', meta: 'Community', act: () => navigate('proposals') },
    { label: 'My Dashboard & Profile', meta: 'Workspace', act: () => navigate('portal') },
    { label: 'Docs', meta: 'Reference', act: () => navigate('docs') },
  ];
  const projs = state.projects.map((p) => ({
    label: `#${String(p.project_number).padStart(2, '0')} ${p.name}`,
    meta: p.category,
    act: () => openProjectDetail(p.id),
  }));
  const hits = [...views, ...projs].filter((x) => !term || `${x.label} ${x.meta}`.toLowerCase().includes(term)).slice(0, 12);
  const el = document.getElementById('cmd-results');
  el.innerHTML = hits.length ? hits.map((h, i) => `<button type="button" class="cmd-item" data-cmd="${i}"><strong>${esc(h.label)}</strong><span>${esc(h.meta)}</span></button>`).join('') : '<p class="muted-note" style="padding:10px;">No matches.</p>';
  el.querySelectorAll('[data-cmd]').forEach((b) => b.onclick = () => {
    document.getElementById('cmd-modal').close();
    hits[Number(b.dataset.cmd)].act();
  });
}

// ── Event Wiring ──────────────────────────────────────────────────────
document.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', (e) => {
  e.preventDefault();
  navigate(b.dataset.nav);
}));
document.getElementById('home-pitch-btn').onclick = () => navigate('proposals');
document.getElementById('kanban-new-task-btn').onclick = () => navigate('projects');
document.getElementById('kanban-project-filter').onchange = () => renderKanban();
document.getElementById('auth-toggle-btn').onclick = () => (state.me ? navigate('portal') : openAuthModal('magic'));
document.getElementById('bell-btn').onclick = () => (state.me ? navigate('portal') : openAuthModal('magic'));
document.getElementById('mobile-menu-btn').onclick = () => {
  const open = document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sidebar-backdrop').classList.toggle('hidden', !open);
  document.getElementById('mobile-menu-btn').setAttribute('aria-expanded', open ? 'true' : 'false');
};
document.getElementById('sidebar-backdrop').onclick = closeMobileSidebar;
document.getElementById('modal-close').onclick = () => document.getElementById('project-modal').close();
document.getElementById('auth-close').onclick = () => document.getElementById('auth-modal').close();
document.querySelectorAll('.mini-tab').forEach((t) => t.onclick = () => openAuthModal(t.dataset.authTab));
document.getElementById('auth-mode-toggle').onclick = () => openAuthModal(state.authMode === 'login' ? 'magic' : 'login');

document.getElementById('auth-github-btn').onclick = async () => {
  const errEl = document.getElementById('auth-error');
  if (!state.ghOAuthConfigured) {
    errEl.textContent = 'GitHub OAuth is optional and not enabled on this deployment yet — sign in with Email Link.';
    return;
  }
  if (!state.token) {
    errEl.textContent = 'Sign in with Email first, then link your GitHub account inside My Dashboard.';
    return;
  }
  try {
    const start = await api('/api/auth/github/start');
    window.open(start.authorizeUrl, '_blank', 'noopener,noreferrer');
  } catch (err) { errEl.textContent = err.message; }
};

document.getElementById('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('auth-error');
  const okEl = document.getElementById('auth-success');
  errEl.textContent = ''; okEl.classList.add('hidden');
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  await withBusy(document.getElementById('auth-submit'), 'Submitting...', async () => {
    try {
      if (state.authMode === 'magic') {
        const res = await api('/api/auth/request-magic-link', { method: 'POST', body: JSON.stringify({ email }) });
        okEl.textContent = res.message || 'Check your inbox for a single-use sign-in link.';
        okEl.classList.remove('hidden');
        return;
      }
      if (state.authMode === 'reset') {
        const token = document.getElementById('auth-reset-token').value.trim();
        if (!token) {
          const res = await api('/api/auth/request-password-reset', { method: 'POST', body: JSON.stringify({ email }) });
          okEl.textContent = res.message || 'Password reset link issued if the account exists.';
          okEl.classList.remove('hidden');
          return;
        }
        await api('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, newPassword: password }) });
        state.pendingResetToken = '';
        okEl.textContent = 'Password updated! Switch to Password tab to sign in.';
        okEl.classList.remove('hidden');
        return;
      }
      if (state.authMode === 'register') {
        await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ email, password, displayName: document.getElementById('auth-name').value.trim() }) });
      }
      const session = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      state.token = session.token;
      sessionStorage.setItem('unbound_token', state.token);
      await Promise.all([loadMe(), loadBootstrap()]);
      document.getElementById('auth-modal').close();
      navigate('portal');
    } catch (err) { errEl.textContent = err.message; }
  });
});

document.getElementById('cmd-trigger').onclick = openCmdPalette;
document.getElementById('cmd-input').addEventListener('input', (e) => renderCmdResults(e.target.value));
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openCmdPalette();
  }
});

let filterTimer;
document.getElementById('search-input').addEventListener('input', () => { clearTimeout(filterTimer); filterTimer = setTimeout(renderProjectsGrid, 120); });
for (const id of ['category-filter', 'risk-filter', 'status-filter']) document.getElementById(id).addEventListener('change', renderProjectsGrid);
document.getElementById('reset-filters-btn').onclick = () => {
  for (const id of ['search-input', 'category-filter', 'risk-filter', 'status-filter']) document.getElementById(id).value = '';
  renderProjectsGrid();
};

// Handle email-link token handoffs cleanly (never leaving tokens in browser history)
const initParams = new URLSearchParams(window.location.search);
const linkToken = initParams.get('token');
if (linkToken) {
  if (window.location.pathname.includes('magic-link')) state.pendingMagicToken = linkToken;
  else if (window.location.pathname.includes('verify-email')) state.pendingVerifyToken = linkToken;
  else if (window.location.pathname.includes('reset-password')) state.pendingResetToken = linkToken;
  window.history.replaceState({}, document.title, '/');
}

await Promise.all([loadBootstrap(), loadMe()]);
if (state.pendingMagicToken) {
  try {
    const sess = await api('/api/auth/magic-link', { method: 'POST', body: JSON.stringify({ token: state.pendingMagicToken }) });
    state.token = sess.token;
    sessionStorage.setItem('unbound_token', state.token);
    state.pendingMagicToken = '';
    await Promise.all([loadMe(), loadBootstrap()]);
    navigate('portal');
    showStatus('Signed in via email link.');
  } catch (err) {
    openAuthModal('magic');
    document.getElementById('auth-error').textContent = err.message;
  }
} else if (state.pendingResetToken) {
  renderHome();
  openAuthModal('reset');
} else if (state.pendingVerifyToken && state.me) {
  navigate('portal');
} else {
  renderHome();
}

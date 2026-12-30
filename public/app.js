/**
 * PROJECT: UNBOUND — High-Contrast Obsidian Frontend (N8N-DSC)
 * Strict CSP-safe ('self'), zero external runtime deps, 100% real API data.
 * Global semantic color rule: green (#4ade80) for completion/success, red (#ff6b6b) for failure/errors.
 */
import { renderChordGraph } from './chord.js';
import { mountHeroFx } from './hero-fx.js';
import { renderProjectDetailView } from './project-detail.js';

const state = {
  view: 'home',
  projects: [],
  detailsById: null,
  catalogueMode: 'grid',
  pdState: { id: null, tab: 'overview', docCat: 'overview', taskView: 'list', taskFilter: '', activityFilter: 'ALL', live: null },
  opportunities: [],
  activity: [],
  health: null,
  token: sessionStorage.getItem('unbound_token') || null,
  me: null,
  authMode: 'login',
  categoriesLoaded: false,
  pendingVerifyToken: '',
  pendingResetToken: '',
  pendingMagicToken: '',
  pendingGhCode: '',
  pendingGhState: '',
  contribFilter: 'ALL',
  cache: { proposals: null, showcase: null, prs: null },
  lastTriggerProjectId: null,
  ghOAuthConfigured: false,
  journeyTab: 'discover',
  heroFx: null,
};

const ROLE_ORDER = ['VISITOR', 'CONTRIBUTOR', 'TRUSTED_CONTRIBUTOR', 'MODULE_COORDINATOR', 'REVIEWER', 'PROJECT_LEAD', 'MAINTAINER', 'ORG_ADMIN'];
const KIND_COLORS = {
  CODE: '#e4e4e7', DOCUMENTATION: '#3b82f6', TESTING: '#4ade80', REVIEW: '#a78bfa',
  RESEARCH: '#f59e0b', DESIGN: '#f472b6', ARCHITECTURE: '#38bdf8', BUG_REPORT: '#ff4d4f',
  MENTORING: '#2dd4bf', MAINTENANCE: '#94a3b8', INCIDENT_RESPONSE: '#fb923c', DATA_PREP: '#a3e635',
};
const ALL_CONTRIB_KINDS = Object.keys(KIND_COLORS);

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

let statusTimer;
function showStatus(msg, isError = false) {
  const banner = document.getElementById('status-banner');
  if (!banner) return;
  clearTimeout(statusTimer);
  banner.className = isError ? 'status-banner error' : 'status-banner';
  banner.setAttribute('role', isError ? 'alert' : 'status');
  banner.innerHTML = `<span>${isError ? '&#10006; ' : '&#10003; '}${esc(msg)}</span><button type="button" id="status-dismiss" aria-label="Dismiss">&times;</button>`;
  document.getElementById('status-dismiss').onclick = () => banner.classList.add('hidden');
  banner.classList.remove('hidden');
  if (!isError) statusTimer = setTimeout(() => banner.classList.add('hidden'), 4500);
}

async function withBusy(btn, label, fn) {
  if (!btn) return fn();
  const prev = btn.textContent;
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  btn.textContent = label;
  try { return await fn(); } finally {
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
  if (/geo|spatial|road|street/.test(raw)) tags.push('Geo');
  if (/hardware|arduino|esp32|circuit/.test(raw)) tags.push('IoT');
  if (/legal/.test(raw)) tags.push('Legal');
  if (/civic|indian|government|scholarship/.test(raw)) tags.push('Civic');
  if (/search|retriev|semantic|archive/.test(raw)) tags.push('Search');
  if (!tags.length) tags.push('Data');
  return tags.slice(0, 4);
}

// Curated monochrome editorial header + icon mapping across ALL 17 projects
function projectVisual(p) {
  const cat = `${p.id} ${p.category || ''}`.toLowerCase();
  if (p.id === 'fine-print-assassin') return { img: '/assets/proj-01.webp', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>' };
  if (p.id === 'repair-gpt') return { img: '/assets/proj-07.webp', icon: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"/>' };
  if (p.id === 'sadak-eye' || p.id === 'silent-infrastructure-detector') return { img: '/assets/proj-14.webp', icon: '<path d="m4 20 5-16h6l5 16M12 6v2M12 11v2M12 16v2"/>' };
  if (/document|legal|insurance|kaagaz|bureaucracy|ghostwriter/.test(cat)) return { img: '/assets/proj-01.webp', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/>' };
  if (/vision|reality|hardware|jugaad/.test(cat)) return { img: '/assets/proj-07.webp', icon: '<rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="12" cy="12" r="3"/>' };
  return { img: '/assets/proj-analytics.webp', icon: '<path d="M3 3v18h18"/><path d="m7 14 4-4 4 4 5-6"/>' };
}

function lifecycleChip(gov) {
  if (gov === 'APPROVED') return { label: 'Active', cls: 'status-chip ok' };
  if (gov === 'UNDER_REVIEW') return { label: 'Under Review', cls: 'status-chip warn-pill' };
  return { label: 'Proposed', cls: 'status-chip' };
}

// SINGLE unified card renderer used identically on Home, Projects, and My Projects!
function renderUnifiedProjectCard(p, { showJoin = false, showLeave = false } = {}) {
  const vis = projectVisual(p);
  const { label: chipLabel, cls: chipCls } = lifecycleChip(p.governance_status);
  const tags = projectTags(p);
  const joined = isMemberOf(p.id);

  return `
    <article class="feat-card">
      <button type="button" data-open="${esc(p.id)}" style="display:flex;flex-direction:column;flex:1;text-align:left;width:100%;">
        <div class="feat-art">
          <img src="${vis.img}" alt="" loading="lazy" decoding="async" />
          <div class="feat-art-scrim"></div>
          <div class="feat-badge-row">
            <span class="feat-icon-box"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">${vis.icon}</svg></span>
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
      </button>
      ${(showJoin || showLeave) ? `<div class="feat-card-actions">
        <button type="button" class="btn-outline-sm" data-open="${esc(p.id)}" style="flex:1;">View Project</button>
        ${showJoin ? `<button type="button" class="${joined ? 'btn-outline-sm ok-txt' : 'btn-solid-white sm'}" data-join="${esc(p.id)}" style="flex:1;">${joined ? '✓ Joined' : 'Join'}</button>` : ''}
        ${showLeave ? `<button type="button" class="btn-outline-sm err-txt" data-leave="${esc(p.id)}">Leave</button>` : ''}
      </div>` : ''}
    </article>`;
}

// ── Navigation ────────────────────────────────────────────────────────
function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-backdrop').classList.add('hidden');
  document.getElementById('mobile-menu-btn').setAttribute('aria-expanded', 'false');
}

function navigate(target) {
  closeMobileSidebar();
  if (target !== 'project-detail' && window.location.hash.startsWith('#project/')) {
    window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
  }
  state.view = target;
  document.querySelectorAll('.view').forEach((v) => v.classList.add('hidden'));
  document.getElementById(`view-${target}`)?.classList.remove('hidden');
  document.querySelectorAll('[data-nav]').forEach((btn) => btn.classList.toggle('active', btn.dataset.nav === target));

  // Pause hero animation canvas whenever away from Home (zero lag on other pages!)
  if (state.heroFx) {
    if (target === 'home') state.heroFx.resume();
    else state.heroFx.pause();
  }

  if (target === 'home') renderHome();
  if (target === 'discover') renderChordGraph(document.getElementById('chord-map-host'), state.projects, openProjectDetail);
  if (target === 'projects') renderProjectsGrid();
  if (target === 'project-detail' && state.pdState.id) renderCurrentProjectDetail();
  if (target === 'tasks') renderKanban();
  if (target === 'prs') renderPrsView();
  if (target === 'proposals') renderProposalsView();
  if (target === 'showcase') renderShowcaseView();
  if (target === 'community') renderCommunityView();
  if (target === 'portal') renderDashboardPage();
  if (target === 'contributions') renderContributionsPage();
  if (target === 'my-projects') renderMyProjectsPage();
  if (target === 'governance') renderGovernance();
  if (target === 'docs') renderChordGraph(document.getElementById('docs-chord-preview'), state.projects, openProjectDetail);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

// ── Data Loaders ──────────────────────────────────────────────────────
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
      const opt = document.createElement('option'); opt.value = c; opt.textContent = c;
      catSel.appendChild(opt);
    }
    const techSel = document.getElementById('tech-filter');
    const techSet = new Set();
    for (const p of state.projects) for (const t of projectTags(p)) techSet.add(t);
    for (const t of [...techSet].sort()) {
      const opt = document.createElement('option'); opt.value = t; opt.textContent = t;
      techSel.appendChild(opt);
    }
    const kbSel = document.getElementById('kanban-project-filter');
    for (const p of state.projects) {
      const opt = document.createElement('option'); opt.value = p.id; opt.textContent = `#${String(p.project_number).padStart(2, '0')} ${p.name}`;
      kbSel.appendChild(opt);
    }
    state.categoriesLoaded = true;
  }

  document.getElementById('badge-tasks').textContent = String(state.opportunities.length);
  document.getElementById('badge-prs').textContent = String(state.projects.reduce((s, p) => s + Number(p.pr_counts?.open || 0), 0));
}

async function loadMe() {
  const av = document.getElementById('auth-avatar-text');
  const avBtn = document.getElementById('auth-toggle-btn');
  const dot = document.getElementById('bell-dot');
  if (!state.token) {
    state.me = null;
    av.textContent = 'IN';
    avBtn?.setAttribute('aria-label', 'Sign in or create account');
    avBtn?.setAttribute('title', 'Sign in or create account');
    dot.classList.add('hidden');
    return;
  }
  try {
    state.me = await api('/api/me');
    const name = state.me.profile?.display_name || state.me.user.email;
    av.textContent = getInitials(name);
    avBtn?.setAttribute('aria-label', `My Dashboard (${name})`);
    avBtn?.setAttribute('title', `My Dashboard (${name})`);
    dot.classList.toggle('hidden', !(state.me.notifications || []).some((n) => !n.read_at));
  } catch {
    state.token = null; state.me = null;
    sessionStorage.removeItem('unbound_token');
    av.textContent = 'IN';
    avBtn?.setAttribute('aria-label', 'Sign in or create account');
    avBtn?.setAttribute('title', 'Sign in or create account');
    dot.classList.add('hidden');
  }
}

// ── HOME ──────────────────────────────────────────────────────────────
function renderHome() {
  if (!state.heroFx) {
    state.heroFx = mountHeroFx(document.getElementById('hero-fx'));
  } else {
    state.heroFx.resume();
  }
  const totalContribs = state.projects.reduce((s, p) => s + Number(p.contributions_count || 0), 0) || (state.me?.contributions?.length || 0);
  document.getElementById('stat-projects').textContent = String(state.health?.counts?.projects ?? state.projects.length ?? '--');
  document.getElementById('stat-contributors').textContent = String(state.health?.counts?.contributors ?? 0);
  document.getElementById('stat-contribs').textContent = String(totalContribs);
  document.getElementById('stat-active').textContent = String(state.opportunities.length);

  const featuredIds = ['fine-print-assassin', 'repair-gpt', 'sadak-eye'];
  const featured = featuredIds.map((id) => state.projects.find((p) => p.id === id)).filter(Boolean);
  const featGrid = document.getElementById('featured-grid');
  featGrid.innerHTML = featured.map((p) => renderUnifiedProjectCard(p)).join('');
  featGrid.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => openProjectDetail(b.dataset.open));

  const actEl = document.getElementById('recent-activity-list');
  if (!state.activity.length) {
    actEl.innerHTML = `
      <div class="activity-row"><div class="activity-row-left"><span class="ok-txt">&#9679;</span><span>Registry synced — 17 v1.0.0 specs live</span></div><span class="activity-time ok-txt">live</span></div>
      <div class="activity-row"><div class="activity-row-left"><span>0 project repos created (awaiting Gate 0)</span></div><span class="activity-time">gated</span></div>
      <div class="activity-row"><div class="activity-row-left"><span>No public PRs or proposals yet</span></div><span class="activity-time">&mdash;</span></div>
      <p class="muted-note" style="margin-top:10px;padding:0 4px;">Real activity appears automatically as contributors join, approve ADRs, or merge PRs.</p>`;
  } else {
    actEl.innerHTML = state.activity.slice(0, 5).map((a) => `
      <div class="activity-row"><div class="activity-row-left"><span>${esc(a.title)}</span></div><span class="activity-time">${esc(relativeTime(a.timestamp))}</span></div>`).join('');
  }
}

// ── ALL 17 PROJECTS (Search, Category, Tech, Risk, Lifecycle, Opportunity, Sort, Grid/List) ─
function renderProjectsGrid() {
  const q = document.getElementById('search-input').value.trim().toLowerCase();
  const cat = document.getElementById('category-filter').value;
  const tech = document.getElementById('tech-filter')?.value || '';
  const risk = document.getElementById('risk-filter').value;
  const gov = document.getElementById('status-filter').value;
  const opp = document.getElementById('opp-filter')?.value || '';
  const sort = document.getElementById('sort-filter')?.value || 'number';
  const riskRank = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };

  const items = state.projects
    .filter((p) => {
      const tags = projectTags(p);
      return (!q || `${p.name} ${p.description} ${p.problem} ${p.category} ${tags.join(' ')}`.toLowerCase().includes(q))
        && (!cat || p.category === cat)
        && (!tech || tags.includes(tech))
        && (!risk || p.risk_class === risk)
        && (!gov || p.governance_status === gov)
        && (!opp || (opp === 'HAS_TASKS' ? (p.issue_counts?.open || 0) > 0 : p.participation_status === opp));
    })
    .sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'risk') return (riskRank[b.risk_class] || 0) - (riskRank[a.risk_class] || 0) || a.project_number - b.project_number;
      if (sort === 'tasks') return (b.issue_counts?.open || 0) - (a.issue_counts?.open || 0) || a.project_number - b.project_number;
      return a.project_number - b.project_number;
    });

  document.getElementById('projects-count-pill').textContent = `${items.length} / ${state.projects.length} projects`;
  const grid = document.getElementById('project-grid');
  grid.className = state.catalogueMode === 'list' ? 'cat-list-view' : 'featured-grid full-catalog-grid';
  if (!items.length) {
    grid.innerHTML = '<div class="surface-card"><p class="err-txt">No projects match those filters.</p></div>';
    return;
  }
  if (state.catalogueMode === 'list') {
    grid.innerHTML = items.map((p) => {
      const vis = projectVisual(p);
      const tags = projectTags(p);
      const { label: chipLabel, cls: chipCls } = lifecycleChip(p.governance_status);
      return `<article class="proj-list-row">
        <img src="${vis.img}" alt="" class="proj-list-thumb" loading="lazy" decoding="async" />
        <div>
          <div class="proj-list-title"><span class="pill">#${String(p.project_number).padStart(2, '0')}</span><strong>${esc(p.name)}</strong><span class="pill risk-${esc(p.risk_class.toLowerCase())}">${esc(p.risk_class)}</span></div>
          <p>${esc(p.problem)}</p>
        </div>
        <div class="tag-row">${tags.map((t) => `<span class="tech-pill">${esc(t)}</span>`).join('')}<span class="${chipCls}">${esc(chipLabel)}</span></div>
        <div class="head-actions">
          <button type="button" class="btn-outline-sm" data-open="${esc(p.id)}">View Project</button>
          <button type="button" class="${isMemberOf(p.id) ? 'btn-outline-sm ok-txt' : 'btn-solid-white sm'}" data-join="${esc(p.id)}">${isMemberOf(p.id) ? '✓ Joined' : 'Join'}</button>
        </div>
      </article>`;
    }).join('');
  } else {
    grid.innerHTML = items.map((p) => renderUnifiedProjectCard(p, { showJoin: true })).join('');
  }
  grid.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => openProjectDetail(b.dataset.open));
  grid.querySelectorAll('[data-join]').forEach((b) => b.onclick = () => handleJoin(b.dataset.join, b));
}

// ── KANBAN ────────────────────────────────────────────────────────────
async function renderKanban() {
  const board = document.getElementById('kanban-board');
  const filterProj = document.getElementById('kanban-project-filter').value;
  board.innerHTML = '<div class="surface-card"><p class="muted-note">Loading task board...</p></div>';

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
  board.innerHTML = cols.map((col) => `
    <div class="kanban-col">
      <div class="kanban-col-head"><div class="col-head-left"><span class="col-dot ${col.dot}"></span><span>${esc(col.label)}</span></div><span class="col-count">${col.items.length}</span></div>
      <div class="kanban-cards">
        ${col.items.length ? col.items.map((i) => `
          <button type="button" class="k-card" data-open="${esc(i.project_id)}">
            <div class="k-meta"><span>${esc(String(i.id).slice(0, 12))}</span><span>${esc(i.priority || 'MEDIUM')}</span></div>
            <h3 class="k-title">${esc(i.title)}</h3>
            <div class="k-tags"><span class="tech-pill">${esc(i.project_name || i.project_id)}</span>${i.module_slug ? `<span class="tech-pill">${esc(i.module_slug)}</span>` : ''}</div>
            <div class="k-foot"><span>${esc(relativeTime(i.created_at))}</span><span>Open &rarr;</span></div>
          </button>`).join('') : `<div class="k-empty">${col.key === 'OPEN' ? 'No open tasks yet. Click "+ New Task" or inspect any project to post the first task.' : 'Nothing here yet.'}</div>`}
      </div>
    </div>`).join('');
  board.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => openProjectDetail(b.dataset.open));
}

// ── COMMUNITY (Hero-Grade Interactive Overview of N8N-DSC & UNBOUND) ──
const JOURNEY_STEPS = {
  discover: { title: '01 · Discover a real problem worth solving', body: 'Browse 17 distinct real-world projects — from consumer document audits and Indic speech to civic vision and safe embedded hardware. No vague toy apps, and zero paywalls.', cta: 'Explore 17 Projects →', nav: 'projects' },
  collaborate: { title: '02 · Join openly & claim one bite-sized task', body: 'No competitive shortlisting or gatekeeping. Atomic issue claiming ensures two students never accidentally duplicate the same work, and collaboration groups let teammates co-build cleanly.', cta: 'Open Tasks Board →', nav: 'tasks' },
  ship: { title: '03 · Build, pass checks & earn human-reviewed credit', body: 'Pull requests are linked to issues, validated automatically, and reviewed by humans — AI advisory reviews can never approve or merge code on their own.', cta: 'View Pull Requests →', nav: 'prs' },
  grow: { title: '04 · Track every contribution — not just commits', body: 'Docs, research, design, testing, reviews, mentoring, bug reports, and maintenance all appear on your heatmap and stay preserved even if you leave a project.', cta: 'View My Contributions →', nav: 'contributions' },
};

async function renderCommunityView() {
  const el = document.getElementById('community-content');
  const paint = (actItems, propItems, shwItems) => {
    const j = JOURNEY_STEPS[state.journeyTab] || JOURNEY_STEPS.discover;
    el.innerHTML = `
      <div class="comm-hero">
        <div class="comm-hero-bg" aria-hidden="true"><img src="/assets/hero-eclipse.webp" alt="" decoding="async" /><div class="comm-hero-scrim"></div></div>
        <div class="comm-hero-inner">
          <div class="hero-kicker">[&nbsp;&nbsp;N8N-DSC &middot; COMMUNITY&nbsp;&nbsp;]</div>
          <h1>One shared vision. Many contributors.</h1>
          <p><strong>N8N-DSC</strong> is a student-led data science &amp; open engineering community. <strong>PROJECT: UNBOUND</strong> is our home for building real, recoverable, ₹0/month software and AI/ML systems — in parallel, with transparent governance and credit for every kind of work.</p>
          <div class="hero-actions">
            <button type="button" class="btn-solid-white" data-nav="projects">Explore 17 Projects &rarr;</button>
            <button type="button" class="btn-outline" data-nav="proposals">Pitch an Idea (${propItems.length})</button>
            <button type="button" class="btn-outline" data-nav="showcase">Showcase (${shwItems.length})</button>
          </div>
        </div>
      </div>

      <div class="surface-card" style="margin-bottom:16px;">
        <h2 class="card-section-title">How PROJECT: UNBOUND Works</h2>
        <div class="journey-tabs" role="tablist" aria-label="Contributor journey">
          ${Object.entries(JOURNEY_STEPS).map(([k, v]) => `<button type="button" class="j-tab ${state.journeyTab === k ? 'active' : ''}" data-jtab="${k}">${esc(v.title.split('·')[0].trim())} ${esc(k.toUpperCase())}</button>`).join('')}
        </div>
        <div class="safety-box" style="margin:0;">
          <strong>${esc(j.title)}</strong>
          <p style="margin:6px 0 10px;color:var(--fg-dim);">${esc(j.body)}</p>
          <button type="button" class="btn-solid-white sm" data-nav="${esc(j.nav)}">${esc(j.cta)}</button>
        </div>
      </div>

      <div class="surface-card" style="margin-bottom:16px;">
        <h2 class="card-section-title">12 Recognized Ways to Contribute (Never Commit Count Alone)</h2>
        <div class="credit-grid">
          ${ALL_CONTRIB_KINDS.map((k) => `<div class="credit-tile"><i class="fp-dot" style="background:${KIND_COLORS[k]}"></i><span>${esc(k.replaceAll('_', ' '))}</span></div>`).join('')}
        </div>
      </div>

      <div class="home-mid-grid">
        <div class="surface-card">
          <h2 class="card-section-title">Student FAQ</h2>
          <div class="faq-grid" style="margin-top:8px;">
            <div class="faq-card"><h3>Do I need to be an expert?</h3><p>No. Start with docs, synthetic test data, UI polish, or small issues. Participation is open without competitive shortlisting.</p></div>
            <div class="faq-card"><h3>Does it cost anything?</h3><p>₹0/month target. Free tiers only — no credit card required, no auto-billing, and AI is strictly optional.</p></div>
            <div class="faq-card"><h3>Why are there 0 repos right now?</h3><p>We refuse to create 17 empty repos prematurely. Each repo provisions cleanly only after its spec &amp; Gate 0 review are approved.</p></div>
            <div class="faq-card"><h3>Can AI approve my PR?</h3><p>Never. AI can give read-only suggestions, but humans approve merges, roles, and governance decisions.</p></div>
          </div>
        </div>
        <div class="surface-card">
          <h2 class="card-section-title">Live Community Activity (${actItems.length})</h2>
          ${actItems.length ? actItems.map((a) => `<div class="activity-row"><span>${esc(a.title)}</span><span class="activity-time">${esc(relativeTime(a.timestamp))}</span></div>`).join('') : '<p class="muted-note">No public PRs, showcase items, or approved ADRs yet — zero fabricated events. Everything here pulls straight from D1.</p>'}
        </div>
      </div>`;
    el.querySelectorAll('[data-nav]').forEach((b) => b.onclick = () => navigate(b.dataset.nav));
    el.querySelectorAll('[data-jtab]').forEach((b) => b.onclick = () => {
      state.journeyTab = b.dataset.jtab;
      paint(state.activity, state.cache.proposals?.items || [], state.cache.showcase?.items || []);
    });
  };

  // Paint INSTANTLY from cache, refresh silently in background (zero lag!)
  paint(state.activity, state.cache.proposals?.items || [], state.cache.showcase?.items || []);
  const [act, props, shw] = await Promise.all([
    api('/api/public/activity.json').catch(() => ({ items: state.activity })),
    api('/api/proposals').catch(() => state.cache.proposals || { items: [] }),
    api('/api/showcase').catch(() => state.cache.showcase || { items: [] }),
  ]);
  state.activity = act.items || [];
  state.cache.proposals = props;
  state.cache.showcase = shw;
  if (state.view === 'community') paint(state.activity, props.items || [], shw.items || []);
}

// ── 1) MY DASHBOARD (Dedicated Command Center) ────────────────────────
function renderSignedOutCard(title, desc) {
  return `<div class="surface-card" style="max-width:520px;margin:28px auto;text-align:center;padding:36px 26px;">
    <h1 style="font-family:var(--mono);margin:0 0 8px;">${esc(title)}</h1>
    <p class="muted-note" style="margin-bottom:18px;">${esc(desc)}</p>
    <button type="button" class="btn-solid-white" id="gate-signin-btn">Sign In / Create Account</button>
  </div>`;
}

async function renderDashboardPage() {
  const el = document.getElementById('portal-content');
  if (!state.me) {
    el.innerHTML = renderSignedOutCard('My Dashboard', 'Your personal command center for claims, roles, notifications, and profile settings.');
    document.getElementById('gate-signin-btn').onclick = () => openAuthModal('login');
    return;
  }
  const activeMemberships = (state.me.memberships || []).filter((m) => m.state === 'ACTIVE');
  const verified = Boolean(state.me.user.email_verified);
  const roleBadges = (state.me.roles || []).map((r) => `<span class="pill">${esc(r.role)} &middot; ${esc(r.project_id || 'org')}</span>`).join(' ');
  const unread = (state.me.notifications || []).filter((n) => !n.read_at).length;

  el.innerHTML = `
    <div class="dash-hero-card">
      <div class="profile-ident">
        <div class="profile-avatar-lg">${esc(getInitials(state.me.profile?.display_name || state.me.user.email))}</div>
        <div>
          <h1>${esc(state.me.profile?.display_name || state.me.user.email)}</h1>
          <p>${esc(state.me.user.email)} &middot; <span class="${verified ? 'ok-txt' : 'err-txt'}">${verified ? '✓ Email Verified' : '✕ Unverified'}</span> &middot; GitHub links: ${(state.me.externalIdentities || []).length}</p>
        </div>
      </div>
      <div class="head-actions">
        ${verified ? '' : '<button type="button" class="btn-outline-sm ok-txt" id="verify-email-btn">Verify Email</button>'}
        ${state.ghOAuthConfigured ? '<button type="button" class="btn-outline-sm" id="gh-link-btn">Link GitHub</button>' : ''}
        <button type="button" class="btn-outline-sm err-txt" id="logout-btn">Sign Out</button>
      </div>
    </div>
    <div class="tag-row" style="margin-bottom:14px;">${roleBadges || '<span class="pill ok-pill">OPEN CONTRIBUTOR</span>'}</div>

    ${verified ? '' : `
      <form id="verify-token-form" class="inline-row surface-card" style="margin-bottom:14px;">
        <input id="verify-token-input" placeholder="Paste email verification token" value="${esc(state.pendingVerifyToken)}" required style="flex:1;" />
        <button type="submit" class="btn-solid-white sm">Confirm Email</button>
      </form>`}

    <div class="stats-4">
      <div class="stat-tile"><div><strong>${activeMemberships.length}</strong><span>Joined Projects</span></div></div>
      <div class="stat-tile"><div><strong>${(state.me.contributions || []).length}</strong><span>Contributions</span></div></div>
      <div class="stat-tile"><div><strong>${(state.me.activeClaims || []).length}</strong><span>Claimed Tasks</span></div></div>
      <div class="stat-tile"><div><strong class="${unread ? 'ok-txt' : ''}">${unread}</strong><span>Unread Alerts</span></div></div>
    </div>

    <div class="profile-mid-grid">
      <div class="surface-card">
        <h2 class="card-section-title">Active Claimed Tasks (${(state.me.activeClaims || []).length})</h2>
        ${(state.me.activeClaims || []).length ? state.me.activeClaims.map((c) => `
          <div class="activity-row"><span>${esc(c.title)}</span><button type="button" class="btn-outline-sm err-txt" data-release="${esc(c.issue_id)}">Release</button></div>`).join('') : '<p class="muted-note">No active claims. Open the Tasks board to claim a starter issue.</p>'}
        <div class="inline-row" style="margin-top:12px;">
          <button type="button" class="btn-solid-white sm" data-nav="contributions">Open My Contributions &rarr;</button>
          <button type="button" class="btn-outline-sm" data-nav="my-projects">Open My Projects &rarr;</button>
        </div>
      </div>

      <div class="surface-card">
        <h2 class="card-section-title">Edit Profile</h2>
        <form id="profile-form" class="stack-form">
          <input id="prof-name" required minlength="2" maxlength="100" value="${esc(state.me.profile?.display_name || '')}" placeholder="Display Name" />
          <textarea id="prof-bio" maxlength="500" rows="2" placeholder="Short bio">${esc(state.me.profile?.bio || '')}</textarea>
          <input id="prof-tz" value="${esc(state.me.profile?.timezone || 'UTC')}" placeholder="Timezone" />
          <button type="submit" class="btn-solid-white sm">Save Profile</button>
        </form>
      </div>
    </div>

    <div class="surface-card">
      <h2 class="card-section-title">Notifications (${(state.me.notifications || []).length})</h2>
      ${(state.me.notifications || []).length ? state.me.notifications.slice(0, 10).map((n) => `
        <div class="activity-row"><span><strong>${esc(n.title)}</strong> &mdash; ${esc(n.body)}</span>${n.read_at ? '<span class="pill ok-pill">read</span>' : `<button type="button" class="btn-outline-sm" data-read-ntf="${esc(n.id)}">Mark read</button>`}</div>`).join('') : '<p class="muted-note">All caught up.</p>'}
    </div>`;

  el.querySelectorAll('[data-nav]').forEach((b) => b.onclick = () => navigate(b.dataset.nav));
  el.querySelectorAll('[data-release]').forEach((b) => b.onclick = () => withBusy(b, '...', async () => {
    await api(`/api/issues/${encodeURIComponent(b.dataset.release)}/release`, { method: 'POST', body: '{}' });
    await Promise.all([loadMe(), loadBootstrap()]);
    showStatus('Task claim released.');
    renderDashboardPage();
  }));
  el.querySelectorAll('[data-read-ntf]').forEach((b) => b.onclick = () => withBusy(b, '...', async () => {
    await api(`/api/notifications/${encodeURIComponent(b.dataset.readNtf)}/read`, { method: 'POST', body: '{}' });
    await loadMe();
    showStatus('Notification marked as read.');
    renderDashboardPage();
  }));
  document.getElementById('profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/me/profile', { method: 'PUT', body: JSON.stringify({ displayName: document.getElementById('prof-name').value, bio: document.getElementById('prof-bio').value, timezone: document.getElementById('prof-tz').value }) });
      await loadMe();
      showStatus('Profile saved successfully.');
      renderDashboardPage();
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
      showStatus('Email verified successfully.');
      renderDashboardPage();
    } catch (err) { showStatus(err.message, true); }
  });
  document.getElementById('gh-link-btn')?.addEventListener('click', (e) => withBusy(e.target, '...', async () => {
    try {
      const start = await api('/api/auth/github/start');
      // Stay in the same tab so sessionStorage.unbound_token survives the OAuth callback round-trip.
      window.location.assign(start.authorizeUrl);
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

// ── 2) MY CONTRIBUTIONS (Enhanced Obsidian Contribution Studio) ───────
async function renderContributionsPage() {
  const el = document.getElementById('contributions-content');
  if (!state.me) {
    el.innerHTML = renderSignedOutCard('My Contributions', 'Track your 26-week activity heatmap, streaks, and impact across all 12 contribution kinds.');
    document.getElementById('gate-signin-btn').onclick = () => openAuthModal('login');
    return;
  }
  const contribs = state.me.contributions || [];
  const dayCounts = new Map();
  for (const c of contribs) {
    const day = String(c.created_at || '').slice(0, 10);
    if (day) dayCounts.set(day, (dayCounts.get(day) || 0) + 1);
  }
  // Build 26 aligned weeks (Sunday -> Saturday) with month labels
  const today = new Date();
  const startOffset = 25 * 7 + today.getUTCDay();
  const startDay = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - startOffset));
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthLabels = [];
  const cells = [];
  let prevMonth = -1;
  let streak = 0;
  let longest = 0;
  let cur = 0;

  for (let w = 0; w < 26; w += 1) {
    const wDate = new Date(startDay.getTime() + w * 7 * 86_400_000);
    const m = wDate.getUTCMonth();
    monthLabels.push(`<span>${m !== prevMonth ? monthNames[m] : ''}</span>`);
    prevMonth = m;
    for (let d = 0; d < 7; d += 1) {
      const cellDate = new Date(startDay.getTime() + (w * 7 + d) * 86_400_000);
      const iso = cellDate.toISOString().slice(0, 10);
      const isFuture = cellDate > today;
      const n = isFuture ? 0 : (dayCounts.get(iso) || 0);
      if (!isFuture) {
        if (n > 0) { cur += 1; longest = Math.max(longest, cur); } else { cur = 0; }
        if (iso === today.toISOString().slice(0, 10)) streak = cur;
      }
      const lvl = n === 0 ? '' : n === 1 ? 'l1' : n === 2 ? 'l2' : n <= 4 ? 'l3' : 'l4';
      cells.push(`<div class="hm-cell ${lvl}" style="${isFuture ? 'opacity:0.25' : ''}" title="${iso}: ${n} contribution${n === 1 ? '' : 's'}"></div>`);
    }
  }

  const byKind = state.me.contributionSummary || {};
  const maxKind = Math.max(1, ...Object.values(byKind));
  const totalKinds = Object.values(byKind).reduce((a, b) => a + b, 0) || 1;
  const activeKindsCount = Object.keys(byKind).length;
  const activeMemberships = (state.me.memberships || []).filter((m) => m.state === 'ACTIVE');
  const filteredContribs = state.contribFilter === 'ALL' ? contribs : contribs.filter((c) => c.kind === state.contribFilter);

  el.innerHTML = `
    <div class="contrib-hero">
      <div>
        <div class="hero-kicker">[&nbsp;&nbsp;CONTRIBUTION STUDIO&nbsp;&nbsp;]</div>
        <h1>My Contributions</h1>
        <p>Verified, multi-kind credit ledger — code, research, docs, tests, design, reviews, and mentoring all count equally.</p>
      </div>
      <div class="head-actions">
        <span class="pill ok-pill">✓ ${contribs.length} verified record${contribs.length === 1 ? '' : 's'}</span>
      </div>
    </div>

    <div class="stats-4">
      <div class="stat-tile kpi-accent"><div><strong>${contribs.length}</strong><span>Total Contributions</span></div></div>
      <div class="stat-tile kpi-accent"><div><strong class="ok-txt">${streak}d</strong><span>Current Streak</span></div></div>
      <div class="stat-tile kpi-accent neutral"><div><strong>${longest}d</strong><span>Longest Streak</span></div></div>
      <div class="stat-tile kpi-accent neutral"><div><strong>${activeKindsCount}<span style="font-size:13px;color:var(--fg-muted)">/12</span></strong><span>Kinds Active</span></div></div>
    </div>

    <div class="surface-card" style="margin-bottom:14px;">
      <div class="section-head" style="margin-bottom:10px;">
        <h2>Activity Matrix (Last 26 Weeks)</h2>
        <span class="pill">${dayCounts.size} active day${dayCounts.size === 1 ? '' : 's'}</span>
      </div>
      <div class="hm-wrap">
        <div class="hm-months">${monthLabels.join('')}</div>
        <div class="hm-body">
          <div class="hm-days"><span></span><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span></div>
          <div class="hm-cols">${cells.join('')}</div>
        </div>
      </div>
      <div class="hm-foot" style="margin-top:10px;">
        <span>Real UTC timestamps from your UNBOUND ledger</span>
        <div class="hm-legend"><span>Less</span><span class="hm-cell"></span><span class="hm-cell l1"></span><span class="hm-cell l2"></span><span class="hm-cell l3"></span><span class="hm-cell l4"></span><span>More</span></div>
      </div>
    </div>

    <div class="profile-top-grid">
      <div class="surface-card">
        <h2 class="card-section-title">12-Kind Impact Breakdown</h2>
        <div class="kind-bars">
          ${ALL_CONTRIB_KINDS.map((k) => {
            const v = byKind[k] || 0;
            const pct = v ? Math.max(4, Math.round((v / maxKind) * 100)) : 0;
            return `<div class="kb-row">
              <span class="kb-label"><i class="fp-dot" style="background:${KIND_COLORS[k]}"></i>${esc(k.replaceAll('_', ' '))}</span>
              <div class="kb-track"><div class="kb-fill" style="width:${pct}%;background:${KIND_COLORS[k]}"></div></div>
              <span class="kb-val">${v} <span style="color:var(--fg-muted)">${v ? `${Math.round((v / totalKinds) * 100)}%` : ''}</span></span>
            </div>`;
          }).join('')}
        </div>
      </div>

      <div class="surface-card">
        <h2 class="card-section-title">Log a Contribution</h2>
        ${activeMemberships.length ? `<form id="direct-contrib-form" class="stack-form">
          <label for="dc-proj">Project</label>
          <select id="dc-proj">${activeMemberships.map((m) => `<option value="${esc(m.project_id)}">${esc(m.project_name)}</option>`).join('')}</select>
          <label for="dc-kind">Contribution Kind</label>
          <select id="dc-kind">${ALL_CONTRIB_KINDS.map((k) => `<option>${k}</option>`).join('')}</select>
          <label for="dc-summary">Evidence-backed Summary</label>
          <textarea id="dc-summary" required minlength="4" maxlength="500" rows="3" placeholder="What concrete outcome did you ship or review?"></textarea>
          <button type="submit" class="btn-solid-white sm">Record Contribution</button>
        </form>` : '<p class="muted-note">Join any project inside <strong>My Projects</strong> to start logging contributions.</p>'}
      </div>
    </div>

    <div class="surface-card">
      <div class="section-head" style="margin-bottom:10px;">
        <h2>Contribution Timeline (${filteredContribs.length})</h2>
        <select id="contrib-kind-filter" aria-label="Filter timeline by kind">
          <option value="ALL" ${state.contribFilter === 'ALL' ? 'selected' : ''}>All kinds</option>
          ${ALL_CONTRIB_KINDS.map((k) => `<option value="${k}" ${state.contribFilter === k ? 'selected' : ''}>${esc(k.replaceAll('_', ' '))}</option>`).join('')}
        </select>
      </div>
      ${filteredContribs.length ? `<div class="timeline-rail">${filteredContribs.map((c) => `
        <div class="tl-item" style="--tl-color:${KIND_COLORS[c.kind] || '#3fb950'}">
          <span><span class="pill" style="margin-right:8px;">${esc(c.kind)}</span>${esc(c.summary)}</span>
          <span class="activity-time">${esc(relativeTime(c.created_at))}</span>
        </div>`).join('')}</div>` : '<p class="muted-note">No matching contributions yet — record your first entry above.</p>'}
    </div>`;

  document.getElementById('contrib-kind-filter')?.addEventListener('change', (e) => {
    state.contribFilter = e.target.value;
    renderContributionsPage();
  });
  document.getElementById('direct-contrib-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const pid = document.getElementById('dc-proj').value;
      await api(`/api/projects/${encodeURIComponent(pid)}/contributions`, { method: 'POST', body: JSON.stringify({ kind: document.getElementById('dc-kind').value, summary: document.getElementById('dc-summary').value }) });
      await Promise.all([loadMe(), loadBootstrap()]);
      showStatus('Contribution recorded successfully.');
      renderContributionsPage();
    } catch (err) { showStatus(err.message, true); }
  });
}

// ── 3) MY PROJECTS (Dedicated Joined Projects Workspace Page) ─────────
async function renderMyProjectsPage() {
  const el = document.getElementById('my-projects-content');
  if (!state.me) {
    el.innerHTML = renderSignedOutCard('My Projects', 'Manage every project you joined, jump into specs, or pick another build from the 17 concepts.');
    document.getElementById('gate-signin-btn').onclick = () => openAuthModal('login');
    return;
  }
  const activeIds = new Set((state.me.memberships || []).filter((m) => m.state === 'ACTIVE').map((m) => m.project_id));
  const joined = state.projects.filter((p) => activeIds.has(p.id));
  const suggested = state.projects.filter((p) => !activeIds.has(p.id)).slice(0, 3);

  el.innerHTML = `
    <div class="page-head row-head">
      <div><h1>My Projects</h1><p>Your active project workspaces — same rich cards, quick spec access, and instant leave/join.</p></div>
      <span class="pill ok-pill">${joined.length} joined</span>
    </div>
    ${joined.length
      ? `<div class="featured-grid full-catalog-grid" style="margin-bottom:24px;">${joined.map((p) => renderUnifiedProjectCard(p, { showLeave: true })).join('')}</div>`
      : `<div class="surface-card" style="margin-bottom:22px;"><p class="muted-note">You haven't joined any projects yet. Pick one below to get started — zero shortlisting.</p></div>`}

    <div class="section-head"><h2>Discover More Projects</h2><button type="button" class="inline-link-btn" data-nav="projects">View all 17 &rarr;</button></div>
    <div class="featured-grid full-catalog-grid">${suggested.map((p) => renderUnifiedProjectCard(p, { showJoin: true })).join('')}</div>`;

  el.querySelectorAll('[data-nav]').forEach((b) => b.onclick = () => navigate(b.dataset.nav));
  el.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => openProjectDetail(b.dataset.open));
  el.querySelectorAll('[data-join]').forEach((b) => b.onclick = () => handleJoin(b.dataset.join, b));
  el.querySelectorAll('[data-leave]').forEach((b) => b.onclick = () => withBusy(b, '...', async () => {
    try {
      await api(`/api/projects/${encodeURIComponent(b.dataset.leave)}/leave`, { method: 'POST', body: '{}' });
      await Promise.all([loadMe(), loadBootstrap()]);
      showStatus('Left project — your contribution history is preserved.');
      renderMyProjectsPage();
    } catch (err) { showStatus(err.message, true); }
  }));
}

// ── PULL REQUESTS, PROPOSALS, SHOWCASE ────────────────────────────────
async function renderPrsView() {
  const el = document.getElementById('prs-content');
  el.innerHTML = '<div class="surface-card"><p class="muted-note">Checking synced pull requests...</p></div>';
  const results = await Promise.all(
    state.projects.slice(0, 6).map((p) => api(`/api/projects/${encodeURIComponent(p.id)}/prs`).then((r) => ({ p, items: r.items || [] })).catch(() => ({ p, items: [] }))),
  );
  const all = results.flatMap((r) => r.items.map((pr) => ({ ...pr, projectName: r.p.name, projectId: r.p.id })));
  if (!all.length) {
    el.innerHTML = `<div class="surface-card"><h2 class="card-section-title">No synced pull requests yet</h2><p class="muted-note">Individual project repositories (0/17) have not been provisioned yet. Once Gate 0 closes and repos open, every PR's merge eligibility, human approvals, file overlaps, and AI advisory flags appear here.</p></div>`;
    return;
  }
  el.innerHTML = `<div class="projects-grid">${all.map((pr) => `<article class="proj-card"><div class="proj-card-head"><h3>${esc(pr.title)}</h3><span class="pill">#${esc(pr.pr_number || '?')}</span></div><div class="tag-row"><span class="pill">${esc(pr.state)}</span><span class="pill">${esc(pr.projectName)}</span></div><p class="muted-note">Branch: <code>${esc(pr.branch)}</code></p><button type="button" class="btn-outline-sm" data-open="${esc(pr.projectId)}">Inspect Project</button></article>`).join('')}</div>`;
  el.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => openProjectDetail(b.dataset.open));
}

async function renderProposalsView() {
  const el = document.getElementById('proposals-content');
  const proposals = await api('/api/proposals').catch(() => ({ governancePrinciple: '', items: [] }));
  const verified = Boolean(state.me?.user?.email_verified);
  const canDecide = hasRoleClient('org', null, 'ORG_ADMIN');
  el.innerHTML = `
    <div class="safety-box"><strong>Non-binding voting:</strong> ${esc(proposals.governancePrinciple || 'Community votes guide roadmap review — archival proposals include a 30-day improvement window.')}</div>
    ${state.token ? `<div class="surface-card" style="margin-bottom:14px;"><details><summary style="cursor:pointer;"><strong>+ Pitch a New Project, Feature, or Research Proposal</strong></summary>
      <form id="proposal-form" class="stack-form" style="margin-top:10px;">
        <select id="prp-type"><option>NEW_PROJECT</option><option>FEATURE</option><option>RESEARCH_TRACK</option><option>IMPROVEMENT</option><option>RETAIN</option><option>PAUSE</option><option>ARCHIVE</option><option>REMOVAL_REVIEW</option></select>
        <input id="prp-target" placeholder="Target Project ID (optional)" />
        <input id="prp-title" required minlength="4" maxlength="180" placeholder="Proposal title" />
        <textarea id="prp-prob" required minlength="8" rows="2" placeholder="Problem statement"></textarea>
        <textarea id="prp-sol" required minlength="8" rows="2" placeholder="Proposed solution"></textarea>
        <textarea id="prp-val" required minlength="8" rows="2" placeholder="Technical value rationale"></textarea>
        <button type="submit" class="btn-solid-white sm">Submit Proposal</button>
      </form></details></div>` : `<div class="surface-card" style="margin-bottom:14px;"><p class="muted-note">Sign in to pitch an idea or vote.</p><button type="button" class="btn-solid-white sm" id="prop-signin">Sign In to Pitch</button></div>`}
    <div class="projects-grid">${(proposals.items || []).length ? proposals.items.map((p) => `
      <article class="proj-card">
        <div class="proj-card-head"><h3>${esc(p.title)}</h3><span class="pill">${esc(p.proposal_type)}</span></div>
        <div class="tag-row"><span class="pill">${esc(p.status)}</span><span class="pill">Quorum ${p.totalVotes}/${p.quorum?.required ?? 3}</span><span class="pill">S:${p.tally.SUPPORT} I:${p.tally.IMPROVE} C:${p.tally.CONCERN} A:${p.tally.ABSTAIN}</span></div>
        <p>${esc(p.problem_statement)}</p>
        ${state.token && ['OPEN', 'IMPROVEMENT_WINDOW', 'UNDER_REVIEW'].includes(p.status) ? (verified ? `<div class="inline-row"><input id="rat-${esc(p.id)}" placeholder="Optional rationale" style="flex:1;" />${['SUPPORT', 'IMPROVE', 'CONCERN', 'ABSTAIN'].map((v) => `<button type="button" class="btn-outline-sm" data-vote="${esc(p.id)}" data-choice="${v}">${v}</button>`).join('')}</div>` : '<p class="err-txt">Verify your email in My Dashboard to vote.</p>') : ''}
        ${canDecide ? `<form class="inline-row" data-decide-proposal="${esc(p.id)}"><select name="status"><option>UNDER_REVIEW</option><option>APPROVED</option><option>DEFERRED</option><option>REJECTED</option><option>ARCHIVED</option></select><input name="decisionNote" required minlength="8" placeholder="Written rationale" /><button type="submit" class="btn-outline-sm">Decide</button></form>` : ''}
      </article>`).join('') : '<div class="surface-card"><p class="muted-note">No proposals yet — pitch the first idea above.</p></div>'}</div>`;
  document.getElementById('prop-signin')?.addEventListener('click', () => openAuthModal('login'));
  el.querySelectorAll('[data-vote]').forEach((b) => b.onclick = () => withBusy(b, '...', async () => {
    try {
      await api(`/api/proposals/${encodeURIComponent(b.dataset.vote)}/vote`, { method: 'POST', body: JSON.stringify({ vote: b.dataset.choice, rationale: document.getElementById(`rat-${b.dataset.vote}`)?.value || '' }) });
      showStatus(`Vote recorded: ${b.dataset.choice}`);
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
      await api('/api/proposals', { method: 'POST', body: JSON.stringify({ proposalType: document.getElementById('prp-type').value, targetProjectId: document.getElementById('prp-target').value.trim() || null, title: document.getElementById('prp-title').value, problemStatement: document.getElementById('prp-prob').value, proposedSolution: document.getElementById('prp-sol').value, technicalValueRationale: document.getElementById('prp-val').value }) });
      showStatus('Proposal submitted successfully.');
      renderProposalsView();
    } catch (err) { showStatus(err.message, true); }
  });
}

async function renderShowcaseView() {
  const el = document.getElementById('showcase-content');
  const showcase = await api('/api/showcase').catch(() => ({ items: [] }));
  const canReview = hasRoleClient('org', null, 'MAINTAINER');
  el.innerHTML = `
    ${state.token ? `<div class="surface-card" style="margin-bottom:14px;"><details><summary style="cursor:pointer;"><strong>+ Submit Your Project to the Showcase</strong></summary>
      <form id="showcase-form" class="stack-form" style="margin-top:10px;">
        <input id="shw-title" required minlength="3" maxlength="140" placeholder="Project title" />
        <input id="shw-cat" required minlength="2" maxlength="80" placeholder="Category" />
        <input id="shw-repo" required type="url" placeholder="https://github.com/..." />
        <input id="shw-safety" maxlength="1000" placeholder="Safety / limitation notes" />
        <textarea id="shw-summary" required minlength="10" rows="2" placeholder="What does it solve?"></textarea>
        <button type="submit" class="btn-solid-white sm">Submit Project</button>
      </form></details></div>` : ''}
    <div class="projects-grid">${(showcase.items || []).length ? showcase.items.map((s) => `<article class="proj-card"><div class="proj-card-head"><h3>${esc(s.title)}</h3><span class="pill ok-pill">${esc(s.status)}</span></div><p>${esc(s.summary)}</p><div class="proj-card-foot"><span class="pill">${esc(s.category)}</span>${s.repo_url ? `<a href="${esc(s.repo_url)}" target="_blank" rel="noopener" class="inline-link-btn">Repo &#8599;</a>` : ''}</div>${canReview ? `<form class="inline-row" data-review-showcase="${esc(s.id)}"><select name="status"><option>FEATURED</option><option>UNDER_REVIEW</option><option>CHANGES_REQUESTED</option><option>ARCHIVED</option></select><input name="reviewNote" placeholder="Review note" /><button type="submit" class="btn-outline-sm">Apply</button></form>` : ''}</article>`).join('') : '<div class="surface-card"><p class="muted-note">No featured showcase projects yet — submit the first student build once signed in.</p></div>'}</div>`;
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
      await api('/api/showcase', { method: 'POST', body: JSON.stringify({ title: document.getElementById('shw-title').value, category: document.getElementById('shw-cat').value, repoUrl: document.getElementById('shw-repo').value, safetyNotes: document.getElementById('shw-safety').value, summary: document.getElementById('shw-summary').value }) });
      showStatus('Showcase entry submitted for review.');
      renderShowcaseView();
    } catch (err) { showStatus(err.message, true); }
  });
}

// ── GOVERNANCE + LIVE FEED INSPECTOR ──────────────────────────────────
const PUBLIC_FEEDS = [
  { url: '/api/public/catalogue.json', name: 'catalogue.json', desc: 'All 17 projects, lifecycle states & v1.0.0 specs.' },
  { url: '/api/public/roadmap.json', name: 'roadmap.json', desc: 'Milestones & independent status across all 17 projects.' },
  { url: '/api/public/activity.json', name: 'activity.json', desc: 'Real public events (featured showcase, approved ADRs, PRs).' },
  { url: '/api/public/showcase.json', name: 'showcase.json', desc: 'Allowlisted featured independent community builds.' },
];

async function renderGovernanceFeeds() {
  const grid = document.getElementById('feeds-grid');
  const preview = document.getElementById('feed-preview');
  grid.innerHTML = PUBLIC_FEEDS.map((f) => `<div class="feed-card"><div class="feed-top"><strong>${esc(f.name)}</strong><span class="pill" data-feed-status="${esc(f.name)}">checking...</span></div><p>${esc(f.desc)}</p><div class="feed-actions"><button type="button" class="btn-outline-sm" data-inspect-feed="${esc(f.url)}">Inspect</button><a class="btn-outline-sm" style="display:inline-flex;align-items:center;" href="${esc(f.url)}" target="_blank" rel="noopener">Raw &#8599;</a></div></div>`).join('');

  await Promise.all(PUBLIC_FEEDS.map(async (f) => {
    const badge = grid.querySelector(`[data-feed-status="${CSS.escape(f.name)}"]`);
    try {
      const r = await fetch(f.url);
      badge.textContent = r.ok ? `✓ ${r.status} OK` : `✕ ${r.status}`;
      badge.className = `pill ${r.ok ? 'ok-pill' : 'err-pill'}`;
    } catch {
      badge.textContent = '✕ Error';
      badge.className = 'pill err-pill';
    }
  }));

  grid.querySelectorAll('[data-inspect-feed]').forEach((b) => b.onclick = async () => {
    try {
      const data = await api(b.dataset.inspectFeed);
      preview.classList.remove('hidden');
      preview.innerHTML = `<div class="section-head" style="margin-bottom:6px;"><span class="pill ok-pill">✓ 200 OK &middot; ${esc(b.dataset.inspectFeed)}</span><button type="button" class="btn-outline-sm" id="close-feed-preview">Hide</button></div><pre class="export-box">${esc(JSON.stringify(data, null, 2).slice(0, 4000))}</pre>`;
      document.getElementById('close-feed-preview').onclick = () => preview.classList.add('hidden');
    } catch (err) { showStatus(`Feed check failed: ${err.message}`, true); }
  });
}

async function renderGovernance() {
  renderGovernanceFeeds();
  const adminPanel = document.getElementById('admin-overview-panel');
  if (!state.token || !hasRoleClient('org', null, 'ORG_ADMIN')) {
    adminPanel.classList.add('hidden');
    return;
  }
  try {
    const [overview, mon] = await Promise.all([api('/api/admin/overview'), api('/api/admin/monitoring').catch(() => null)]);
    adminPanel.classList.remove('hidden');
    adminPanel.innerHTML = `<h2 class="card-section-title">Admin Operations</h2>
      <div class="sot-grid" style="margin-bottom:12px;">
        <div class="sot-item"><strong>${overview.openIncidents.length}</strong><span>Open Incidents</span></div>
        <div class="sot-item"><strong>${overview.openDisputes.length}</strong><span>Open Disputes</span></div>
        <div class="sot-item"><strong>${overview.deadLetterJobs.length}</strong><span>Dead-Letter Jobs</span></div>
      </div>
      ${mon ? `<p class="muted-note">Runtime: <code>${esc(mon.runtime || mon.nodeEnv)}</code> &middot; Migrations: <code>${mon.db.migrationsCount}</code> &middot; Uploads: <code>${mon.uploadsEnabled ? 'ON' : 'OFF'}</code></p>` : ''}
      <div class="inline-row"><button type="button" class="btn-outline-sm" id="btn-run-maint">Run Maintenance Sweep</button><button type="button" class="btn-outline-sm" id="btn-load-audit">View Audit Log</button></div>
      <div id="audit-output" style="margin-top:10px;"></div>`;
    document.getElementById('btn-run-maint').onclick = (e) => withBusy(e.target, 'Running...', async () => {
      await api('/api/admin/maintenance/run', { method: 'POST' });
      showStatus('Maintenance sweep completed successfully.');
    });
    document.getElementById('btn-load-audit').onclick = async () => {
      const aud = await api('/api/admin/audit?limit=20');
      document.getElementById('audit-output').innerHTML = `<pre class="export-box">${esc(aud.items.map((a) => `${a.created_at} [${a.result}] ${a.action} ${a.resource_type}:${a.resource_id}`).join('\n') || 'No audit events.')}</pre>`;
    };
  } catch { adminPanel.classList.add('hidden'); }
}

// ── REUSABLE FULL-PAGE PROJECT DETAIL WORKSPACE ───────────────────────
async function ensureDetailsLoaded() {
  if (state.detailsById) return state.detailsById;
  try {
    const res = await fetch('/data/projects-detail.json');
    const data = await res.json();
    state.detailsById = Object.fromEntries((data.projects || []).map((p) => [p.id, p]));
  } catch {
    state.detailsById = {};
  }
  return state.detailsById;
}

async function renderCurrentProjectDetail() {
  const host = document.getElementById('project-detail-host');
  const id = state.pdState.id;
  if (!id || !host) return;
  const details = await ensureDetailsLoaded();
  const detail = details[id];
  const baseProj = state.projects.find((p) => p.id === id) || { id, category: detail?.category || '' };
  await renderProjectDetailView(host, {
    projectId: id,
    detail,
    liveProject: state.pdState.live,
    tab: state.pdState.tab,
    docCat: state.pdState.docCat,
    taskView: state.pdState.taskView,
    taskFilter: state.pdState.taskFilter,
    activityFilter: state.pdState.activityFilter,
    vis: projectVisual(baseProj),
    isMember: isMemberOf(id),
    myClaims: new Set((state.me?.activeClaims || []).map((c) => c.issue_id)),
    signedIn: Boolean(state.token),
    proposals: state.cache.proposals?.items || [],
    onBack: () => { window.history.replaceState({}, document.title, '/'); navigate('projects'); },
    onTab: (t) => { state.pdState.tab = t; renderCurrentProjectDetail(); },
    onDocCat: (c) => { state.pdState.docCat = c; renderCurrentProjectDetail(); },
    onTaskView: (v) => { state.pdState.taskView = v; renderCurrentProjectDetail(); },
    onTaskFilter: (q) => { state.pdState.taskFilter = q; renderCurrentProjectDetail(); },
    onActivityFilter: (f) => { state.pdState.activityFilter = f; renderCurrentProjectDetail(); },
    onJoin: async (pid) => { await handleJoin(pid); await openProjectDetail(pid, state.pdState.tab); },
    onOpenAuth: () => openAuthModal('login'),
    onRefresh: async () => { await Promise.all([loadMe(), loadBootstrap()]); await openProjectDetail(id, state.pdState.tab); },
    api,
    showStatus,
    relativeTime,
  });
}

async function openProjectDetail(projectId, initialTab = 'overview') {
  state.lastTriggerProjectId = projectId;
  if (state.pdState.id !== projectId) {
    state.pdState = { id: projectId, tab: initialTab, docCat: 'overview', taskView: 'list', taskFilter: '', activityFilter: 'ALL', live: null };
  } else if (initialTab) {
    state.pdState.tab = initialTab;
  }
  window.history.replaceState({}, document.title, `/#project/${encodeURIComponent(projectId)}`);
  navigate('project-detail');
  // Fetch live project + PRs + proposals in parallel and re-render immediately when ready
  const [live, prsRes, propsRes] = await Promise.all([
    api(`/api/projects/${encodeURIComponent(projectId)}`).catch(() => null),
    api(`/api/projects/${encodeURIComponent(projectId)}/prs`).catch(() => ({ items: [] })),
    state.cache.proposals ? Promise.resolve(state.cache.proposals) : api('/api/proposals').catch(() => ({ items: [] })),
  ]);
  state.cache.proposals = propsRes;
  if (state.pdState.id === projectId) {
    state.pdState.live = live ? { ...live, prs: prsRes.items || [] } : { prs: prsRes.items || [] };
    if (state.view === 'project-detail') renderCurrentProjectDetail();
  }
}

async function handleJoin(projectId, btn) {
  if (!state.token) { openAuthModal('login'); return; }
  await withBusy(btn, 'Joining...', async () => {
    try {
      await api(`/api/projects/${encodeURIComponent(projectId)}/join`, { method: 'POST', body: '{}' });
      await Promise.all([loadMe(), loadBootstrap()]);
      if (state.view === 'projects') renderProjectsGrid();
      if (state.view === 'my-projects') renderMyProjectsPage();
      showStatus(`Joined ${projectId} successfully.`);
    } catch (err) { showStatus(err.message, true); }
  });
}

// ── SPLIT-SCREEN AUTH ─────────────────────────────────────────────────
function openAuthModal(mode = 'login') {
  if (state.me) {
    const dlg = document.getElementById('auth-modal');
    if (dlg?.open) dlg.close();
    navigate('portal');
    return;
  }
  state.authMode = mode;
  const titles = {
    login: ['Sign in to UNBOUND', 'Enter your email and password.', 'Sign In →', 'New here? Create an account →'],
    register: ['Create your account', 'Open to all students — no shortlisting.', 'Create Account →', 'Already have an account? Sign in'],
    magic: ['Email sign-in link', 'Already have an account? Get a one-click link.', 'Send Sign-In Link →', '← Back to password sign in'],
    reset: ['Reset password', 'Leave token blank to receive a reset link.', 'Continue →', '← Back to password sign in'],
  };
  const [h, sub, cta, toggle] = titles[mode] || titles.login;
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

// ── Ctrl+K Palette ────────────────────────────────────────────────────
function openCmdPalette() {
  const dlg = document.getElementById('cmd-modal');
  const inp = document.getElementById('cmd-input');
  inp.value = ''; renderCmdResults('');
  if (!dlg.open) dlg.showModal();
  inp.focus();
}
function renderCmdResults(q) {
  const term = q.trim().toLowerCase();
  const views = [
    { label: 'Home', meta: 'View', act: () => navigate('home') },
    { label: 'Discover & Wireframe Map', meta: 'View', act: () => navigate('discover') },
    { label: 'All 17 Projects', meta: 'View', act: () => navigate('projects') },
    { label: 'Tasks & Issues (Kanban)', meta: 'Workspace', act: () => navigate('tasks') },
    { label: 'Community & Story', meta: 'Community', act: () => navigate('community') },
    { label: 'My Dashboard', meta: 'Workspace', act: () => navigate('portal') },
    { label: 'My Contributions', meta: 'Workspace', act: () => navigate('contributions') },
    { label: 'My Projects', meta: 'Workspace', act: () => navigate('my-projects') },
    { label: 'Governance & Live Feeds', meta: 'Status', act: () => navigate('governance') },
    { label: 'Docs', meta: 'Reference', act: () => navigate('docs') },
  ];
  const projs = state.projects.map((p) => ({ label: `#${String(p.project_number).padStart(2, '0')} ${p.name}`, meta: p.category, act: () => openProjectDetail(p.id) }));
  const hits = [...views, ...projs].filter((x) => !term || `${x.label} ${x.meta}`.toLowerCase().includes(term)).slice(0, 14);
  const el = document.getElementById('cmd-results');
  el.innerHTML = hits.length ? hits.map((h, i) => `<button type="button" class="cmd-item" data-cmd="${i}"><strong>${esc(h.label)}</strong><span>${esc(h.meta)}</span></button>`).join('') : '<p class="muted-note" style="padding:10px;">No matches.</p>';
  el.querySelectorAll('[data-cmd]').forEach((b) => b.onclick = () => { document.getElementById('cmd-modal').close(); hits[Number(b.dataset.cmd)].act(); });
}

// ── Wiring ────────────────────────────────────────────────────────────
document.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); navigate(b.dataset.nav); }));
document.getElementById('home-pitch-btn').onclick = () => navigate('proposals');
document.getElementById('kanban-new-task-btn').onclick = () => navigate('projects');
document.getElementById('kanban-project-filter').onchange = () => renderKanban();
document.getElementById('btn-test-feeds').onclick = () => renderGovernanceFeeds();
document.getElementById('copy-cli-btn').onclick = async (e) => {
  try { await navigator.clipboard.writeText(document.getElementById('cli-snippet').textContent); showStatus('Commands copied to clipboard.'); e.target.textContent = '✓ Copied'; setTimeout(() => { e.target.textContent = 'Copy'; }, 1800); } catch { showStatus('Could not copy automatically — select text manually.', true); }
};
document.getElementById('auth-toggle-btn').onclick = () => (state.me ? navigate('portal') : openAuthModal('login'));
document.getElementById('bell-btn').onclick = () => (state.me ? navigate('portal') : openAuthModal('login'));
document.getElementById('mobile-menu-btn').onclick = () => {
  const open = document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sidebar-backdrop').classList.toggle('hidden', !open);
  document.getElementById('mobile-menu-btn').setAttribute('aria-expanded', open ? 'true' : 'false');
};
document.getElementById('sidebar-backdrop').onclick = closeMobileSidebar;
document.getElementById('modal-close').onclick = () => document.getElementById('project-modal').close();
document.getElementById('auth-close').onclick = () => document.getElementById('auth-modal').close();
document.querySelectorAll('.mini-tab').forEach((t) => t.onclick = () => openAuthModal(t.dataset.authTab));
document.getElementById('auth-mode-toggle').onclick = () => openAuthModal(state.authMode === 'login' ? 'register' : 'login');

document.getElementById('auth-github-btn').onclick = async () => {
  const errEl = document.getElementById('auth-error');
  if (!state.ghOAuthConfigured) { errEl.textContent = 'GitHub OAuth is optional and not enabled here yet — use Register or Email Link.'; return; }
  if (!state.token) { errEl.textContent = 'Create an account or sign in with Email first, then link GitHub inside My Dashboard.'; return; }
  try { const start = await api('/api/auth/github/start'); window.location.assign(start.authorizeUrl); } catch (err) { errEl.textContent = err.message; }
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
        okEl.textContent = `✓ ${res.message || 'Check your inbox for a single-use sign-in link.'} New here? Switch to the Register tab above.`;
        okEl.classList.remove('hidden'); return;
      }
      if (state.authMode === 'reset') {
        const token = document.getElementById('auth-reset-token').value.trim();
        if (!token) {
          const res = await api('/api/auth/request-password-reset', { method: 'POST', body: JSON.stringify({ email }) });
          okEl.textContent = `✓ ${res.message || 'Password reset link issued if the account exists.'}`;
          okEl.classList.remove('hidden'); return;
        }
        await api('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, newPassword: password }) });
        state.pendingResetToken = '';
        okEl.textContent = '✓ Password updated! Switch to Password tab to sign in.';
        okEl.classList.remove('hidden'); return;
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
      showStatus('Signed in successfully.');
    } catch (err) { errEl.textContent = `✕ ${err.message}`; }
  });
});

document.getElementById('cmd-trigger').onclick = openCmdPalette;
document.getElementById('cmd-input').addEventListener('input', (e) => renderCmdResults(e.target.value));
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCmdPalette(); }
});
let filterTimer;
document.getElementById('search-input').addEventListener('input', () => { clearTimeout(filterTimer); filterTimer = setTimeout(renderProjectsGrid, 120); });
for (const id of ['category-filter', 'tech-filter', 'risk-filter', 'status-filter', 'opp-filter', 'sort-filter']) {
  document.getElementById(id)?.addEventListener('change', renderProjectsGrid);
}
document.querySelectorAll('[data-cat-view]').forEach((btn) => btn.addEventListener('click', () => {
  state.catalogueMode = btn.dataset.catView;
  document.querySelectorAll('[data-cat-view]').forEach((b) => b.classList.toggle('active', b === btn));
  renderProjectsGrid();
}));
document.getElementById('reset-filters-btn').onclick = () => {
  for (const id of ['search-input', 'category-filter', 'tech-filter', 'risk-filter', 'status-filter', 'opp-filter']) {
    const el = document.getElementById(id);
    if (el) el.value = '';
  }
  const sortEl = document.getElementById('sort-filter');
  if (sortEl) sortEl.value = 'number';
  renderProjectsGrid();
};

const initParams = new URLSearchParams(window.location.search);
const linkToken = initParams.get('token');
const ghCode = initParams.get('gh_code');
const ghState = initParams.get('gh_state');
if (ghCode && ghState) {
  state.pendingGhCode = ghCode;
  state.pendingGhState = ghState;
  window.history.replaceState({}, document.title, '/');
} else if (linkToken) {
  if (window.location.pathname.includes('magic-link')) state.pendingMagicToken = linkToken;
  else if (window.location.pathname.includes('verify-email')) state.pendingVerifyToken = linkToken;
  else if (window.location.pathname.includes('reset-password')) state.pendingResetToken = linkToken;
  window.history.replaceState({}, document.title, '/');
}

await Promise.all([loadBootstrap(), loadMe()]);
if (state.pendingGhCode && state.pendingGhState) {
  if (state.token) {
    try {
      const res = await api('/api/me/github-link', { method: 'POST', body: JSON.stringify({ code: state.pendingGhCode, state: state.pendingGhState }) });
      await loadMe();
      navigate('portal');
      showStatus(`GitHub account @${res.username || 'linked'} connected successfully.`);
    } catch (err) {
      navigate('portal');
      showStatus(`GitHub link failed: ${err.message}`, true);
    }
  } else {
    renderHome();
    showStatus('Sign in first, then click Link GitHub again.', true);
  }
} else if (state.pendingMagicToken) {
  try {
    const sess = await api('/api/auth/magic-link', { method: 'POST', body: JSON.stringify({ token: state.pendingMagicToken }) });
    state.token = sess.token;
    sessionStorage.setItem('unbound_token', state.token);
    state.pendingMagicToken = '';
    await Promise.all([loadMe(), loadBootstrap()]);
    navigate('portal');
    showStatus('Signed in via email link successfully.');
  } catch (err) {
    renderHome();
    openAuthModal('magic');
    document.getElementById('auth-error').textContent = `✕ ${err.message}`;
  }
} else if (state.pendingResetToken) {
  renderHome(); openAuthModal('reset');
} else if (state.pendingVerifyToken && state.me) {
  navigate('portal');
} else if (window.location.hash.startsWith('#project/')) {
  const pid = decodeURIComponent(window.location.hash.slice('#project/'.length));
  openProjectDetail(pid);
} else {
  renderHome();
}

window.addEventListener('hashchange', () => {
  if (window.location.hash.startsWith('#project/')) {
    openProjectDetail(decodeURIComponent(window.location.hash.slice('#project/'.length)));
  }
});

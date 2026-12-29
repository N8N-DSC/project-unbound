/**
 * Zero-clip, buttery-smooth Architecture Map for PROJECT: UNBOUND.
 * - Full Radial Map: crisp overview of all 17 projects, shared capability hubs, and interfaces.
 * - Click ANY node -> switches smoothly into a HUGE, horizontal, 100% readable Ego-Focus view
 *   (no broken CSS transform clipping, no upside-down rotated text!).
 * - Summary Mode: clean 3x3 capability grid + documented interface list.
 * Fixed regex word-boundary bug: "invoice" no longer falsely links to "speech-nlp".
 */

const esc = (s) => String(s ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

function parseStack(project) {
  const txt = `${project.category} ${project.description} ${project.problem}`.toLowerCase();
  const tags = [];
  if (/\b(ocr|pdf|document|documents|clause|invoice|invoices|form|forms|marksheet|legal)\b/.test(txt)) tags.push('docs-ocr');
  if (/\b(vision|image|images|crack|cracks|pothole|potholes|geotag|geotagged|leak|leaks|photo|photos)\b/.test(txt)) tags.push('cv-media');
  if (/\b(forecast|forecasting|queue|inventory|demand|stock|waiting-time|expiry)\b/.test(txt)) tags.push('forecasting');
  if (/\b(speech|voice|audio|hindi|indic|asr|diarisation|diarization|dialect)\b/.test(txt)) tags.push('speech-nlp');
  if (/\b(geo|geospatial|spatial|street|road|map|location|geolocation)\b/.test(txt)) tags.push('geospatial');
  if (/\b(search|retrieval|retrieve|semantic|citation|archive|eligibility)\b/.test(txt)) tags.push('retrieval');
  if (/\b(hardware|arduino|esp32|circuit|sensor|repair|appliance|equipment)\b/.test(txt)) tags.push('hardware');
  if (/\b(civic|indian|government|scholarship|scholarships|legal|municipal)\b/.test(txt)) tags.push('civic-india');
  if (!tags.length) tags.push('analytics');
  return tags;
}

const INTERFACE_PAIRS = [
  ['kaagaz-os', 'bureaucracy-autopilot', 'Evidence graph → Form checklists'],
  ['boli-bridge', 'ghostwriter-for-reality', 'Transcripts → Commitment ledger'],
  ['silent-infrastructure-detector', 'sadak-eye', 'Masked events → Visual memory'],
  ['reverse-insurance', 'fine-print-assassin', 'Policy clauses → Hidden-fee audits'],
  ['lost-opportunity-radar', 'bureaucracy-autopilot', 'Eligibility → Application readiness'],
  ['reality-check', 'repair-gpt', 'Defect mask → Fault diagnostics'],
  ['kaagaz-os', 'nyay-trace', 'Layout OCR → Case timeline vault'],
];

export function renderChordGraph(container, projects, onSelectProject) {
  if (!container) return;
  if (!Array.isArray(projects) || projects.length === 0) {
    container.innerHTML = '<p class="muted-note">Load projects to inspect the architecture map.</p>';
    return;
  }
  if (container.dataset.chordCount === String(projects.length)) return;
  container.dataset.chordCount = String(projects.length);

  const hubMap = new Map();
  const links = [];
  const projNodes = projects.map((p) => {
    const tags = parseStack(p);
    for (const t of tags) {
      if (!hubMap.has(t)) hubMap.set(t, { id: `hub:${t}`, label: t, kind: 'hub', count: 0, members: [] });
      hubMap.get(t).count += 1;
      hubMap.get(t).members.push(p.name);
      links.push({ from: p.id, to: `hub:${t}`, type: 'dep' });
    }
    return {
      id: p.id,
      label: `#${String(p.project_number).padStart(2, '0')} ${p.name}`,
      kind: 'project',
      risk: p.risk_class,
      project: p,
      tags,
    };
  });

  const ids = new Set(projNodes.map((n) => n.id));
  for (const [src, dst, desc] of INTERFACE_PAIRS) {
    if (ids.has(src) && ids.has(dst)) links.push({ from: src, to: dst, type: 'export', label: desc });
  }

  const hubNodes = [...hubMap.values()].sort((a, b) => a.label.localeCompare(b.label));
  const nodes = [...projNodes, ...hubNodes];
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const total = nodes.length;
  const cx = 360;
  const cy = 360;
  const r = 205;
  const labelR = 222;

  const pos = new Map();
  nodes.forEach((n, i) => {
    const angle = (i / total) * Math.PI * 2 - Math.PI / 2;
    const deg = (angle * 180) / Math.PI;
    pos.set(n.id, {
      angle,
      deg,
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
      lx: cx + Math.cos(angle) * labelR,
      ly: cy + Math.sin(angle) * labelR,
      node: n,
    });
  });

  const pathsHtml = links.map((l) => {
    const a = pos.get(l.from);
    const b = pos.get(l.to);
    if (!a || !b) return '';
    const pull = l.type === 'export' ? 0.14 : 0.3;
    const ctrlX = cx + ((a.x + b.x) / 2 - cx) * pull;
    const ctrlY = cy + ((a.y + b.y) / 2 - cy) * pull;
    return `<path class="chord-edge ${l.type === 'export' ? 'export' : 'dep'}" data-from="${esc(l.from)}" data-to="${esc(l.to)}" data-type="${l.type}" d="M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${ctrlX.toFixed(1)},${ctrlY.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}" />`;
  }).join('');

  const labelsHtml = nodes.map((n) => {
    const p = pos.get(n.id);
    const flip = p.deg > 90 || p.deg < -90;
    const rot = flip ? p.deg + 180 : p.deg;
    const anchor = flip ? 'end' : 'start';
    return `
      <g class="chord-node" data-node="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(n.label)}">
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${n.kind === 'hub' ? 3.5 : 4.2}" class="chord-dot ${n.kind}" />
        <text x="${p.lx.toFixed(1)}" y="${p.ly.toFixed(1)}" transform="rotate(${rot.toFixed(1)} ${p.lx.toFixed(1)} ${p.ly.toFixed(1)})" text-anchor="${anchor}" dominant-baseline="middle" class="chord-label ${n.kind}">${esc(n.label)}</text>
      </g>`;
  }).join('');

  const summaryRows = hubNodes.map((h) => `
    <div class="wf-sum-card">
      <div class="wf-sum-top"><strong>${esc(h.label)}</strong><span class="pill">${h.count} ${h.count === 1 ? 'project' : 'projects'}</span></div>
      <p>${h.members.map((m) => esc(m)).join(' · ')}</p>
    </div>`).join('');

  container.innerHTML = `
    <div class="chord-shell">
      <div class="chord-toolbar">
        <div class="chord-title"><span class="mono-dim">&gt;</span> wireframe <span class="chord-sub">Click any node for crystal-clear Focus View</span></div>
        <div class="chord-mode-group" role="tablist" aria-label="Wireframe view mode">
          <button type="button" class="wf-mode-btn" data-wf-mode="summary">Summary</button>
          <button type="button" class="wf-mode-btn active" data-wf-mode="wireframe">Wireframe</button>
        </div>
      </div>

      <div class="chord-subbar">
        <div class="chord-legend">
          <button type="button" class="wf-filter active" data-wf-edge="dep"><i class="swatch dep"></i>Shared Domains</button>
          <button type="button" class="wf-filter active" data-wf-edge="export"><i class="swatch exp"></i>Cross-Project Interfaces</button>
        </div>
        <button type="button" class="btn-icon-sm hidden" data-wf-back>&larr; Full Radial Map</button>
      </div>

      <div class="chord-stage" data-wf-panel="wireframe">
        <svg viewBox="-195 -135 1110 990" class="chord-svg" role="img" aria-label="Radial dependency map of PROJECT: UNBOUND projects">
          <g class="chord-edges">${pathsHtml}</g>
          <g class="chord-nodes">${labelsHtml}</g>
        </svg>
        <div class="ego-view hidden" data-ego-host aria-live="polite"></div>
      </div>

      <div class="wf-summary hidden" data-wf-panel="summary">
        <h3 class="card-section-title" style="margin-bottom:10px;">Capability Clusters Across All 17 Projects</h3>
        <div class="wf-sum-grid">${summaryRows}</div>
        <h3 class="card-section-title" style="margin:18px 0 10px;">Documented Cross-Project Interfaces</h3>
        <div class="wf-if-list">
          ${INTERFACE_PAIRS.map(([a, b, desc]) => `<div class="activity-row"><span><code>${esc(a)}</code> <span class="blue-txt">&rarr;</span> <code>${esc(b)}</code></span><span class="activity-time">${esc(desc)}</span></div>`).join('')}
        </div>
      </div>
    </div>
  `;

  const svg = container.querySelector('.chord-svg');
  const ego = container.querySelector('[data-ego-host]');
  const backBtn = container.querySelector('[data-wf-back]');
  const allEdges = [...container.querySelectorAll('.chord-edge')];
  const allNodes = [...container.querySelectorAll('.chord-node')];
  const activeTypes = new Set(['dep', 'export']);
  let focusedId = null;

  const hoverHighlight = (id) => {
    if (!id) {
      svg.classList.remove('has-focus');
      allEdges.forEach((e) => e.classList.remove('active'));
      allNodes.forEach((n) => n.classList.remove('active', 'connected'));
      return;
    }
    svg.classList.add('has-focus');
    const conn = new Set([id]);
    allEdges.forEach((e) => {
      const hit = activeTypes.has(e.dataset.type) && (e.dataset.from === id || e.dataset.to === id);
      e.classList.toggle('active', hit);
      if (hit) { conn.add(e.dataset.from); conn.add(e.dataset.to); }
    });
    allNodes.forEach((n) => {
      n.classList.toggle('active', n.dataset.node === id);
      n.classList.toggle('connected', conn.has(n.dataset.node) && n.dataset.node !== id);
    });
  };

  // Horizontal, crystal-clear, ZERO-CLIP Ego-Focus Zoom View when a node is clicked
  const openEgoView = (id) => {
    focusedId = id;
    const meta = nodeById.get(id);
    if (!meta) return;
    const hits = links.filter((l) => activeTypes.has(l.type) && (l.from === id || l.to === id));
    const depItems = hits.filter((l) => l.type === 'dep').map((l) => nodeById.get(l.from === id ? l.to : l.from)).filter(Boolean);
    const expItems = hits.filter((l) => l.type === 'export').map((l) => ({
      node: nodeById.get(l.from === id ? l.to : l.from),
      label: l.label,
    })).filter((x) => x.node);

    svg.classList.add('hidden');
    ego.classList.remove('hidden');
    backBtn.classList.remove('hidden');

    ego.innerHTML = `
      <div class="ego-grid">
        <div class="ego-col">
          <div class="ego-col-head"><i class="swatch dep"></i>Shared Domains (${depItems.length})</div>
          ${depItems.length ? depItems.map((n) => `
            <button type="button" class="ego-node dep" data-ego-jump="${esc(n.id)}">
              <strong>${esc(n.label)}</strong>
              <span>${n.kind === 'hub' ? `${n.count} projects` : esc(n.risk)}</span>
            </button>`).join('') : '<p class="muted-note">No domain links shown.</p>'}
        </div>

        <div class="ego-center">
          <span class="pill ${meta.kind === 'project' ? `risk-${String(meta.risk || '').toLowerCase()}` : 'ok-pill'}">${meta.kind === 'project' ? `RISK: ${esc(meta.risk)}` : 'CAPABILITY HUB'}</span>
          <h2>${esc(meta.label)}</h2>
          <p>${meta.kind === 'project' ? esc(meta.project.problem) : `Shared across ${meta.count} ${meta.count === 1 ? 'project' : 'projects'}. Click any project pill to inspect it.`}</p>
          <div class="ego-actions">
            ${meta.kind === 'project' ? `<button type="button" class="btn-solid-white sm" data-ego-open="${esc(meta.id)}">Open Spec &amp; Tasks &rarr;</button>` : ''}
            <button type="button" class="btn-outline-sm" data-ego-back>&larr; Full Map</button>
          </div>
        </div>

        <div class="ego-col">
          <div class="ego-col-head"><i class="swatch exp"></i>Cross-Project Interfaces (${expItems.length})</div>
          ${expItems.length ? expItems.map(({ node, label }) => `
            <button type="button" class="ego-node exp" data-ego-jump="${esc(node.id)}">
              <strong>${esc(node.label)}</strong>
              <span>${esc(label || '')}</span>
            </button>`).join('') : '<p class="muted-note">Standalone — no documented cross-project interfaces.</p>'}
        </div>
      </div>
    `;
    ego.querySelector('[data-ego-open]')?.addEventListener('click', () => onSelectProject?.(meta.id));
    ego.querySelector('[data-ego-back]')?.addEventListener('click', closeEgoView);
    ego.querySelectorAll('[data-ego-jump]').forEach((b) => b.addEventListener('click', () => openEgoView(b.dataset.egoJump)));
  };

  const closeEgoView = () => {
    focusedId = null;
    ego.classList.add('hidden');
    backBtn.classList.add('hidden');
    svg.classList.remove('hidden');
    hoverHighlight(null);
  };

  allNodes.forEach((g) => {
    const id = g.dataset.node;
    g.addEventListener('mouseenter', () => hoverHighlight(id));
    g.addEventListener('focus', () => hoverHighlight(id));
    g.addEventListener('mouseleave', () => hoverHighlight(null));
    g.addEventListener('click', () => openEgoView(id));
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEgoView(id); }
    });
  });

  backBtn?.addEventListener('click', closeEgoView);

  container.querySelectorAll('[data-wf-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.wfMode;
      container.querySelectorAll('[data-wf-mode]').forEach((b) => b.classList.toggle('active', b === btn));
      container.querySelectorAll('[data-wf-panel]').forEach((p) => p.classList.toggle('hidden', p.dataset.wfPanel !== mode));
      container.querySelector('.chord-subbar')?.classList.toggle('hidden', mode === 'summary');
    });
  });

  container.querySelectorAll('[data-wf-edge]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.dataset.wfEdge;
      if (activeTypes.has(t)) activeTypes.delete(t);
      else activeTypes.add(t);
      btn.classList.toggle('active', activeTypes.has(t));
      allEdges.forEach((e) => e.classList.toggle('hidden-edge', !activeTypes.has(e.dataset.type)));
      if (focusedId) openEgoView(focusedId);
    });
  });
}

/**
 * Upgraded Interactive Radial Chord Dependency Wireframe (Image 2 inspired).
 * Includes Summary / Wireframe mode switch, edge filters, live side inspector,
 * zoom/reset controls, and generous viewBox padding (zero clipped labels).
 * Visualises REAL relationships across all 17 PROJECT: UNBOUND projects.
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
  if (/(ocr|pdf|document|clause|invoice|form|marksheet|legal)/.test(txt)) tags.push('docs-ocr');
  if (/(vision|image|crack|pothole|geotag|street|leak|repair)/.test(txt)) tags.push('cv-media');
  if (/(forecast|queue|inventory|demand|stock|time)/.test(txt)) tags.push('forecasting');
  if (/(speech|voice|audio|hindi|indic|asr|diaris)/.test(txt)) tags.push('speech-nlp');
  if (/(geo|spatial|street|map|location|road)/.test(txt)) tags.push('geospatial');
  if (/(search|retriev|semantic|citation|archive|eligib)/.test(txt)) tags.push('retrieval');
  if (/(hardware|arduino|esp32|circuit|sensor|repair)/.test(txt)) tags.push('hardware');
  if (/(civic|indian|government|scholarship|legal|municipal)/.test(txt)) tags.push('civic-india');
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
  if (!container || !Array.isArray(projects) || projects.length === 0) {
    if (container) container.innerHTML = '<p class="muted-note">Load projects to inspect the architecture map.</p>';
    return;
  }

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
  const total = nodes.length;
  const cx = 360;
  const cy = 360;
  const r = 225;
  const labelR = 239;

  const pos = new Map();
  nodes.forEach((n, i) => {
    const angle = (i / total) * Math.PI * 2 - Math.PI / 2;
    pos.set(n.id, {
      angle,
      deg: (angle * 180) / Math.PI,
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
      lx: cx + Math.cos(angle) * labelR,
      ly: cy + Math.sin(angle) * labelR,
      node: n,
    });
  });

  const pathsHtml = links.map((l, idx) => {
    const a = pos.get(l.from);
    const b = pos.get(l.to);
    if (!a || !b) return '';
    const pull = l.type === 'export' ? 0.12 : 0.27;
    const ctrlX = cx + ((a.x + b.x) / 2 - cx) * pull;
    const ctrlY = cy + ((a.y + b.y) / 2 - cy) * pull;
    const cls = l.type === 'export' ? 'chord-edge export' : 'chord-edge dep';
    return `<path class="${cls}" data-from="${esc(l.from)}" data-to="${esc(l.to)}" data-type="${l.type}" data-idx="${idx}" d="M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${ctrlX.toFixed(1)},${ctrlY.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}" />`;
  }).join('');

  const labelsHtml = nodes.map((n) => {
    const p = pos.get(n.id);
    const flip = p.deg > 90 || p.deg < -90;
    const rot = flip ? p.deg + 180 : p.deg;
    const anchor = flip ? 'end' : 'start';
    const cls = n.kind === 'hub' ? 'chord-label hub' : 'chord-label project';
    return `
      <g class="chord-node" data-node="${esc(n.id)}" data-kind="${n.kind}" tabindex="0" role="button" aria-label="${esc(n.label)}">
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${n.kind === 'hub' ? 3.2 : 3.8}" class="chord-dot ${n.kind}" />
        <text x="${p.lx.toFixed(1)}" y="${p.ly.toFixed(1)}" transform="rotate(${rot.toFixed(1)} ${p.lx.toFixed(1)} ${p.ly.toFixed(1)})" text-anchor="${anchor}" dominant-baseline="middle" class="${cls}">${esc(n.label)}</text>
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
        <div class="chord-title"><span class="mono-dim">&gt;</span> wireframe <span class="chord-sub">17 projects · ${hubNodes.length} capabilities · ${INTERFACE_PAIRS.length} interfaces</span></div>
        <div class="chord-mode-group" role="tablist" aria-label="Wireframe view mode">
          <button type="button" class="wf-mode-btn" data-wf-mode="summary">Summary</button>
          <button type="button" class="wf-mode-btn active" data-wf-mode="wireframe">Wireframe</button>
        </div>
      </div>

      <div class="chord-subbar">
        <div class="chord-legend">
          <button type="button" class="wf-filter active" data-wf-edge="dep"><i class="swatch dep"></i>Shared Domains / Deps</button>
          <button type="button" class="wf-filter active" data-wf-edge="export"><i class="swatch exp"></i>Cross-Project Interfaces</button>
        </div>
        <div class="chord-actions">
          <button type="button" class="btn-icon-sm" data-wf-action="reset" title="Reset highlight">Reset</button>
          <button type="button" class="btn-icon-sm" data-wf-action="zoom" title="Toggle zoom">+</button>
        </div>
      </div>

      <div class="chord-body-grid" data-wf-panel="wireframe">
        <div class="chord-stage">
          <svg viewBox="-145 -105 1010 930" class="chord-svg" role="img" aria-label="Radial dependency map of PROJECT: UNBOUND projects and shared capabilities">
            <g class="chord-edges">${pathsHtml}</g>
            <g class="chord-nodes">${labelsHtml}</g>
          </svg>
        </div>
        <aside class="chord-side" aria-live="polite">
          <span class="pill">INSPECTOR</span>
          <h3>Trace real connections</h3>
          <p class="muted-note">Hover or focus any project or capability hub to highlight its crimson domain links and blue cross-project interfaces.</p>
          <div class="wf-kv">
            <div><strong>${projects.length}</strong><span>Projects</span></div>
            <div><strong>${hubNodes.length}</strong><span>Capabilities</span></div>
            <div><strong>${INTERFACE_PAIRS.length}</strong><span>Interfaces</span></div>
          </div>
          <p class="muted-note" style="margin-top:8px;">Click any project node to inspect its full v1.0.0 spec &amp; tasks.</p>
        </aside>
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
  const stage = container.querySelector('.chord-stage');
  const side = container.querySelector('.chord-side');
  const allEdges = [...container.querySelectorAll('.chord-edge')];
  const allNodes = [...container.querySelectorAll('.chord-node')];
  const activeTypes = new Set(['dep', 'export']);
  let lockedId = null;
  let zoomed = false;

  const renderSide = (id) => {
    const meta = id ? pos.get(id)?.node : null;
    if (!meta) {
      side.innerHTML = `<span class="pill">INSPECTOR</span><h3>Trace real connections</h3><p class="muted-note">Hover or click any project or capability hub to highlight its crimson domain links and blue cross-project interfaces.</p><div class="wf-kv"><div><strong>${projects.length}</strong><span>Projects</span></div><div><strong>${hubNodes.length}</strong><span>Capabilities</span></div><div><strong>${INTERFACE_PAIRS.length}</strong><span>Interfaces</span></div></div>`;
      return;
    }
    const hits = links.filter((l) => activeTypes.has(l.type) && (l.from === id || l.to === id));
    const depCount = hits.filter((l) => l.type === 'dep').length;
    const expCount = hits.filter((l) => l.type === 'export').length;
    const connList = hits.slice(0, 7).map((l) => {
      const otherId = l.from === id ? l.to : l.from;
      const other = pos.get(otherId)?.node;
      return `<li><span class="${l.type === 'export' ? 'blue-txt' : 'red-txt'}">&bull;</span> ${esc(other?.label || otherId)}${l.label ? ` <em class="muted-note">(${esc(l.label)})</em>` : ''}</li>`;
    }).join('');

    side.innerHTML = `
      <span class="pill ${meta.kind === 'project' ? `risk-${String(meta.risk || '').toLowerCase()}` : ''}">${meta.kind === 'project' ? esc(meta.risk) : 'CAPABILITY HUB'}</span>
      <h3>${esc(meta.label)}</h3>
      ${meta.kind === 'project' ? `<p class="muted-note">${esc(meta.project.problem)}</p>` : `<p class="muted-note">Shared by ${meta.count} registered projects.</p>`}
      <div class="wf-kv">
        <div><strong class="red-txt">${depCount}</strong><span>Domain links</span></div>
        <div><strong class="blue-txt">${expCount}</strong><span>Interfaces</span></div>
      </div>
      <ul class="wf-conn-list">${connList || '<li class="muted-note">No visible links for active filter.</li>'}</ul>
      ${meta.kind === 'project' ? `<button type="button" class="btn-solid-white sm full" data-wf-open="${esc(meta.id)}">Open Spec &amp; Tasks &rarr;</button>` : ''}
    `;
    side.querySelector('[data-wf-open]')?.addEventListener('click', () => onSelectProject?.(meta.id));
  };

  const applyFocus = (id) => {
    if (!id) {
      svg.classList.remove('has-focus');
      allEdges.forEach((e) => e.classList.remove('active'));
      allNodes.forEach((n) => n.classList.remove('active', 'connected'));
      renderSide(null);
      return;
    }
    svg.classList.add('has-focus');
    const connected = new Set([id]);
    allEdges.forEach((e) => {
      const visible = activeTypes.has(e.dataset.type);
      const hit = visible && (e.dataset.from === id || e.dataset.to === id);
      e.classList.toggle('active', hit);
      if (hit) {
        connected.add(e.dataset.from);
        connected.add(e.dataset.to);
      }
    });
    allNodes.forEach((n) => {
      n.classList.toggle('active', n.dataset.node === id);
      n.classList.toggle('connected', connected.has(n.dataset.node) && n.dataset.node !== id);
    });
    renderSide(id);
  };

  allNodes.forEach((g) => {
    const id = g.dataset.node;
    g.addEventListener('mouseenter', () => { if (!lockedId) applyFocus(id); });
    g.addEventListener('focus', () => applyFocus(id));
    g.addEventListener('mouseleave', () => { if (!lockedId) applyFocus(null); });
    g.addEventListener('click', () => {
      lockedId = lockedId === id ? null : id;
      applyFocus(lockedId);
    });
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        lockedId = lockedId === id ? null : id;
        applyFocus(lockedId);
      }
    });
  });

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
      applyFocus(lockedId);
    });
  });

  container.querySelector('[data-wf-action="reset"]')?.addEventListener('click', () => {
    lockedId = null;
    applyFocus(null);
  });
  container.querySelector('[data-wf-action="zoom"]')?.addEventListener('click', (e) => {
    zoomed = !zoomed;
    stage.classList.toggle('zoomed', zoomed);
    e.currentTarget.textContent = zoomed ? '−' : '+';
  });
}

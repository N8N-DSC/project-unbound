/**
 * Ultra-lightweight ambient starlight + cursor spotlight layer for the Hero banner.
 * Lets hero-eclipse.webp shine cleanly (zero clashing duplicate dots or misaligned arcs).
 * Uses ResizeObserver + delta-time so 60Hz/144Hz monitors run identically, and auto-pauses off-Home.
 */
export function mountHeroFx(canvas) {
  if (!canvas || !canvas.getContext) return { pause() {}, resume() {}, destroy() {} };
  const ctx = canvas.getContext('2d');
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const host = canvas.closest('.hero-card') || canvas.parentElement;

  let w = 0;
  let h = 0;
  let raf = 0;
  let lastTs = 0;
  let running = false;
  let destroyed = false;
  const mouse = { x: 0.72, y: 0.5, tx: 0.72, ty: 0.5, active: false };

  // Pre-seeded tiny ambient motes (allocated once, zero GC churn)
  const motes = Array.from({ length: 28 }, (_, i) => ({
    x: ((i * 73) % 100) / 100 * 0.72 + 0.28,
    y: ((i * 41) % 100) / 100,
    vx: (((i % 5) - 2) * 0.0022) + 0.001,
    vy: -0.004 - (i % 4) * 0.0025,
    r: 0.8 + (i % 3) * 0.45,
    phase: i * 0.9,
  }));

  const resize = () => {
    const rect = host.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = Math.round(rect.width);
    h = Math.round(rect.height);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  };

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(host);

  const onMove = (e) => {
    const r = host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    mouse.tx = (e.clientX - r.left) / r.width;
    mouse.ty = (e.clientY - r.top) / r.height;
    mouse.active = true;
  };
  const onLeave = () => { mouse.active = false; };
  host.addEventListener('pointermove', onMove, { passive: true });
  host.addEventListener('pointerleave', onLeave, { passive: true });

  const drawFrame = (dt, elapsed) => {
    if (!w || !h) resize();
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);

    // Smooth cursor spotlight ease
    const ease = 1 - Math.exp(-dt * 6);
    mouse.x += ((mouse.active ? mouse.tx : 0.7) - mouse.x) * ease;
    mouse.y += ((mouse.active ? mouse.ty : 0.48) - mouse.y) * ease;

    if (mouse.active) {
      const gx = mouse.x * w;
      const gy = mouse.y * h;
      const gr = ctx.createRadialGradient(gx, gy, 0, gx, gy, 220);
      gr.addColorStop(0, 'rgba(255,255,255,0.09)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(Math.max(0, gx - 220), Math.max(0, gy - 220), 440, 440);
    }

    // Subtle rising dust/starlight motes over right two-thirds
    for (let i = 0; i < motes.length; i += 1) {
      const m = motes[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < -0.02) { m.y = 1.02; m.x = 0.28 + Math.random() * 0.7; }
      if (m.x > 1.02) m.x = 0.3;
      if (m.x < 0.24) m.x = 0.98;
      const twinkle = 0.22 + 0.38 * (0.5 + 0.5 * Math.sin(elapsed * 1.4 + m.phase));
      ctx.fillStyle = `rgba(255,255,255,${twinkle.toFixed(3)})`;
      ctx.fillRect(m.x * w, m.y * h, m.r * 1.7, m.r * 1.7);
    }
  };

  let elapsed = 0;
  const tick = (ts) => {
    if (!running || destroyed || document.hidden) { running = false; return; }
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    elapsed += dt;
    drawFrame(dt, elapsed);
    raf = window.requestAnimationFrame(tick);
  };

  const resume = () => {
    if (destroyed) return;
    resize();
    if (reduced) { drawFrame(0.016, 0); return; }
    if (!running) { lastTs = 0; running = true; raf = window.requestAnimationFrame(tick); }
  };
  const pause = () => {
    running = false;
    window.cancelAnimationFrame(raf);
  };
  const onVis = () => {
    if (document.hidden) pause();
    else if (!host.closest('#view-home')?.classList.contains('hidden')) resume();
  };
  document.addEventListener('visibilitychange', onVis);

  resize();
  resume();
  return {
    pause,
    resume,
    destroy() {
      destroyed = true;
      pause();
      ro?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
    },
  };
}

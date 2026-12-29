/**
 * Lightweight, mouse-reactive Canvas 2D layer for the Hero Eclipse banner.
 * Automatically pauses when Home view is hidden or tab is inactive (zero drag on other pages).
 * Honors prefers-reduced-motion. Zero external dependencies.
 */
export function mountHeroFx(canvas) {
  if (!canvas || !canvas.getContext) return { pause() {}, resume() {}, destroy() {} };
  const ctx = canvas.getContext('2d');
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  let w = 0;
  let h = 0;
  let raf = 0;
  let t = 0;
  let running = false;
  let destroyed = false;
  const mouse = { x: -9999, y: -9999, active: false };

  const resize = () => {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5); // Cap DPR at 1.5 for silky perf
    w = Math.max(320, Math.floor(rect.width));
    h = Math.max(220, Math.floor(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const host = canvas.closest('.hero-card') || canvas.parentElement;
  const onMove = (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
    mouse.active = true;
  };
  const onLeave = () => { mouse.active = false; };
  host.addEventListener('pointermove', onMove, { passive: true });
  host.addEventListener('pointerleave', onLeave, { passive: true });
  window.addEventListener('resize', resize, { passive: true });

  const drawFrame = () => {
    if (!w || !h) resize();
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);

    // 1. Subtle breathing solar corona light around right-side eclipse ring
    const ex = w * 0.695;
    const ey = h * 0.48;
    const er = Math.min(w, h) * 0.36;
    const pulse = 0.88 + Math.sin(t * 1.1) * 0.12;
    const grad = ctx.createRadialGradient(ex, ey, er * 0.82, ex, ey, er * 1.65);
    grad.addColorStop(0, `rgba(255,255,255,${(0.18 * pulse).toFixed(3)})`);
    grad.addColorStop(0.28, `rgba(255,255,255,${(0.08 * pulse).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(ex, ey, er * 1.65, 0, Math.PI * 2);
    ctx.fill();

    // Sweeping shimmer arc orbiting the eclipse rim
    const ang = t * 0.42;
    ctx.strokeStyle = `rgba(255,255,255,${(0.45 * pulse).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(ex, ey, er * 0.99, ang, ang + Math.PI * 0.36);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(ex, ey, er * 1.03, ang + Math.PI, ang + Math.PI * 1.24);
    ctx.stroke();

    // 2. Interactive flowing white-dot topographic waves (optimized stride for 60fps)
    const rows = 7;
    const cols = Math.max(28, Math.floor(w / 24));
    for (let r = 0; r < rows; r += 1) {
      const baseY = h * 0.63 + r * (h * 0.054);
      const rowPhase = r * 0.55;
      for (let c = 0; c < cols; c += 1) {
        const nx = c / (cols - 1);
        const x = nx * w;
        const fadeX = Math.max(0, Math.min(1, (nx - 0.16) / 0.42));
        if (fadeX <= 0.02) continue;

        let y = baseY
          + Math.sin(nx * 9.5 + t * 0.9 + rowPhase) * (10 + r * 1.2)
          + Math.cos(nx * 17 - t * 0.55 + rowPhase * 0.7) * 4.2;

        let boost = 0;
        if (mouse.active) {
          const dx = x - mouse.x;
          const dy = y - mouse.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < 16900) {
            const k = 1 - Math.sqrt(distSq) / 130;
            y -= k * k * 18;
            boost = k;
          }
        }
        const alpha = Math.min(0.95, fadeX * (0.28 + (r / rows) * 0.24 + boost * 0.52));
        const rad = 0.95 + (r / rows) * 0.6 + boost * 1.35;
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  const tick = () => {
    if (!running || destroyed || document.hidden) { running = false; return; }
    drawFrame();
    t += 0.016;
    raf = window.requestAnimationFrame(tick);
  };

  const resume = () => {
    if (destroyed) return;
    resize();
    if (reduced) { drawFrame(); return; }
    if (!running) { running = true; raf = window.requestAnimationFrame(tick); }
  };
  const pause = () => {
    running = false;
    window.cancelAnimationFrame(raf);
  };
  const onVis = () => { if (document.hidden) pause(); else if (!canvas.closest('#view-home')?.classList.contains('hidden')) resume(); };
  document.addEventListener('visibilitychange', onVis);

  resize();
  resume();
  return {
    pause,
    resume,
    destroy() {
      destroyed = true;
      pause();
      document.removeEventListener('visibilitychange', onVis);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('resize', resize);
    },
  };
}

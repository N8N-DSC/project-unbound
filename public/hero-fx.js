/**
 * Subtle, interactive 60fps monochrome Canvas 2D layer for the Hero Eclipse banner.
 * Adds breathing eclipse corona light + mouse-reactive flowing particle wave dots.
 * Honors prefers-reduced-motion and pauses when tab is hidden. Zero dependencies.
 */
export function mountHeroFx(canvas) {
  if (!canvas || !canvas.getContext) return () => {};
  const ctx = canvas.getContext('2d');
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  let w = 0;
  let h = 0;
  let raf = 0;
  let t = 0;
  const mouse = { x: -9999, y: -9999, active: false };

  const resize = () => {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
  resize();

  const drawFrame = () => {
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
    ctx.save();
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
    ctx.restore();

    // 2. Interactive flowing white-dot topographic waves across bottom half
    const rows = 9;
    const cols = Math.max(36, Math.floor(w / 18));
    for (let r = 0; r < rows; r += 1) {
      const baseY = h * 0.62 + r * (h * 0.045);
      const rowPhase = r * 0.55;
      for (let c = 0; c < cols; c += 1) {
        const nx = c / (cols - 1);
        const x = nx * w;
        const fadeX = Math.max(0, Math.min(1, (nx - 0.16) / 0.42));
        if (fadeX <= 0.02) continue;

        let y = baseY
          + Math.sin(nx * 9.5 + t * 0.9 + rowPhase) * (10 + r * 1.2)
          + Math.cos(nx * 17 - t * 0.55 + rowPhase * 0.7) * 4.5;

        let boost = 0;
        if (mouse.active) {
          const dx = x - mouse.x;
          const dy = y - mouse.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 130) {
            const k = (1 - dist / 130);
            y -= k * k * 18;
            boost = k;
          }
        }
        const alpha = Math.min(0.95, fadeX * (0.26 + (r / rows) * 0.25 + boost * 0.55));
        const rad = 0.9 + (r / rows) * 0.65 + boost * 1.4;
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (!reduced && !document.hidden) {
      t += 0.016;
      raf = window.requestAnimationFrame(drawFrame);
    }
  };

  drawFrame();
  return () => {
    window.cancelAnimationFrame(raf);
    host.removeEventListener('pointermove', onMove);
    host.removeEventListener('pointerleave', onLeave);
    window.removeEventListener('resize', resize);
  };
}

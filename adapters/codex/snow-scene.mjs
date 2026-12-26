// A single click-through canvas covers the Codex viewport in every season.
export function installSnowScene(fx, card, createWorld) {
  const world = createWorld();
  const canvas = document.createElement('canvas');
  canvas.className = 'st-codex-seasonal';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;pointer-events:none!important;z-index:9998!important;';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let raf = 0, last = 0, dpr = 0, w = 0, h = 0, drag = null, enabled = false, frames = 0, cleared = 0;
  fx.skyEl.style.visibility = 'hidden';
  const layout = () => {
    const nextDpr = Math.min(devicePixelRatio || 1, 1.5);
    if (w !== innerWidth || h !== innerHeight || dpr !== nextDpr) {
      w = innerWidth; h = innerHeight; dpr = nextDpr;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    const r = card.getBoundingClientRect();
    const style = getComputedStyle(card);
    const corner = (value) => value.endsWith('%') ? parseFloat(value) * r.width / 100 : parseFloat(value) || 0;
    world.setBounds(w, h, r.width > 30 && r.height > 10 && r.top > 0 && r.top < h ? { left: r.left, right: r.right, top: r.top, radiusLeft: corner(style.borderTopLeftRadius), radiusRight: corner(style.borderTopRightRadius) } : null);
  };
  const rgba = (rgb, alpha) => `rgba(${rgb},${alpha})`;
  function circle(x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); }
  function paintParticle(p, dark) {
    const alpha = p.opacity * (dark ? 1 : 0.76);
    if (world.season === 'winter') {
      circle(p.x, p.y, p.r, rgba(fx.pal.flake, alpha));
    } else if (world.season === 'summer') {
      const pulse = alpha * (0.45 + 0.55 * (1 + Math.sin(p.phase * 2.2)) / 2);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 5.5);
      glow.addColorStop(0, rgba(fx.pal.flake, pulse * 0.75)); glow.addColorStop(1, rgba(fx.pal.flake, 0));
      circle(p.x, p.y, p.r * 5.5, glow); circle(p.x, p.y, p.r * 0.75, rgba(fx.pal.flake, pulse));
    } else {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rotation); ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.cos(p.phase)));
      ctx.globalAlpha = alpha;
      if (world.season === 'spring') {
        const colors = dark ? ['255,205,225','255,225,238','245,170,204','255,238,220'] : ['236,132,176','249,171,201','218,112,165','248,184,205'];
        ctx.fillStyle = `rgb(${colors[p.hue]})`; ctx.beginPath(); ctx.ellipse(0, 0, p.r * 1.35, p.r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
      } else {
        const colors = dark ? ['240,160,62','246,192,89','204,105,46','244,128,66'] : ['196,96,34','210,141,42','175,75,41','225,125,50'];
        const r = p.r;
        ctx.fillStyle = `rgb(${colors[p.hue]})`; ctx.beginPath(); ctx.moveTo(0, -r);
        ctx.bezierCurveTo(r * 0.85, -r * 0.35, r * 0.7, r * 0.55, 0, r);
        ctx.bezierCurveTo(-r * 0.7, r * 0.55, -r * 0.85, -r * 0.35, 0, -r); ctx.fill();
        ctx.strokeStyle = 'rgba(60,30,10,.55)'; ctx.lineWidth = Math.max(0.4, r * 0.09); ctx.beginPath(); ctx.moveTo(0, -r * 0.9); ctx.lineTo(0, r * 1.2); ctx.stroke();
      }
      ctx.restore();
    }
  }
  function paintPile(pile, left, right, base, surface, top, bottom) {
    if (!pile.length) return;
    ctx.beginPath(); ctx.moveTo(left, surface(left));
    for (let i = 0; i < pile.length; i++) {
      const x = Math.min(right, left + i * world.columnWidth + 1.5);
      ctx.lineTo(x, surface(x));
    }
    ctx.lineTo(right, surface(right)); ctx.lineTo(right, base(right));
    for (let i = pile.length - 1; i >= 0; i--) {
      const x = Math.min(right, left + i * world.columnWidth + 1.5);
      ctx.lineTo(x, base(x));
    }
    ctx.lineTo(left, base(left)); ctx.closePath();
    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    gradient.addColorStop(0, `rgba(${fx.pal.driftTop.join(',')})`);
    gradient.addColorStop(1, `rgba(${fx.pal.driftBottom.join(',')})`);
    ctx.fillStyle = gradient; ctx.fill();
  }
  function paint() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const dark = fx.themeName === 'dark';
    for (const p of world.particles) paintParticle(p, dark);
    const ledge = world.ledge;
    if (ledge && world.season !== 'summer') paintPile(world.h, ledge.left, ledge.right, world.baseY, world.surface,
      ledge.top - world.maxHeight, ledge.top + Math.max(ledge.radiusLeft, ledge.radiusRight));
    if (world.season === 'winter') paintPile(world.bottom, 0, w, () => h, world.bottomSurface, h - world.bottomMaxHeight, h);
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const next = !fx.hidden;
    if (next !== enabled) { enabled = next; canvas.style.visibility = enabled ? 'visible' : 'hidden'; }
    if (!enabled || document.hidden) { last = now; return; }
    if (now - last < 32) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.033;
    last = now; world.setSeason(fx.kind.name); layout();
    world.step(fx.reduced ? 0 : dt, fx.o.intensity);
    paint(); frames++;
  }
  // Passively observe the mouse. Clicking, selecting text, scrolling and other
  // Codex controls retain their normal event handling, even under snowfall.
  const down = (e) => {
    if (fx.hidden || e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    cleared += world.sweep(drag.x, drag.y, drag.x, drag.y, 34);
  };
  const move = (e) => {
    if (fx.hidden || !(e.buttons & 1)) { drag = null; return; }
    if (!drag || drag.id !== e.pointerId) drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    cleared += world.sweep(drag.x, drag.y, e.clientX, e.clientY, 27);
    drag.x = e.clientX; drag.y = e.clientY;
  };
  const up = () => { drag = null; };
  const listen = { capture: true, passive: true };
  window.addEventListener('pointerdown', down, listen); window.addEventListener('pointermove', move, listen);
  window.addEventListener('pointerup', up, listen); window.addEventListener('pointercancel', up, listen); window.addEventListener('blur', up);
  raf = requestAnimationFrame(loop);
  const sum = (pile) => pile.reduce((total, n) => total + n, 0);
  return {
    get state() { return { enabled, season: world.season, frames, width: w, height: h, particles: world.particles.length,
      particleBounds: world.particles.length ? { minY: Math.min(...world.particles.map(p => p.y)), maxY: Math.max(...world.particles.map(p => p.y)) } : null,
      columns: world.h.length, maxHeight: Math.max(0, ...world.h), ridgeTotal: sum(world.h),
      bottomColumns: world.bottom.length, bottomMaxHeight: Math.max(0, ...world.bottom), bottomTotal: sum(world.bottom), cleared }; },
    destroy() { cancelAnimationFrame(raf); window.removeEventListener('pointerdown', down, true); window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); window.removeEventListener('blur', up); canvas.remove(); fx.skyEl.style.visibility = ''; },
  };
}

// The viewport canvas never receives clicks. Only a hit on the snow itself
// begins a drag; all ordinary Codex controls remain usable.
export function installSnowScene(fx, card, createWorld) {
  const world = createWorld();
  const canvas = document.createElement('canvas');
  canvas.className = 'st-codex-winter';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;pointer-events:none!important;z-index:9998!important;';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let raf = 0, last = 0, dpr = 0, w = 0, h = 0, drag = null, enabled = false, frames = 0;
  const active = () => fx.kind.name === 'winter' && !fx.hidden;
  const reduce = () => fx.reduced;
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
  function circle(x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); }
  function snowball(ball, fill) {
    ctx.beginPath();
    for (let i = 0; i <= 64; i++) {
      const a = i / 64 * Math.PI * 2;
      const phase = a - ball.angle;
      const bump = 1 + 0.045 * Math.sin(phase * 3 + ball.id) + 0.022 * Math.cos(phase * 7 + ball.id * 2) + 0.012 * Math.sin(phase * 11);
      const x = ball.x + Math.cos(a) * ball.r * bump, y = ball.y + Math.sin(a) * ball.r * bump;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  }
  function line(x1, y1, x2, y2, color, width) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.stroke(); }
  function paint() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const dark = fx.themeName === 'dark';
    const snow = dark ? '231,245,255' : '112,165,216';
    for (const p of world.particles) circle(p.x, p.y, p.r, `rgba(${snow},${p.opacity * (dark ? 0.94 : 0.67)})`);
    const ledge = world.ledge;
    if (ledge && world.h.length) {
      ctx.beginPath(); ctx.moveTo(ledge.left, world.surface(ledge.left));
      for (let i = 0; i < world.h.length; i++) {
        const x = Math.min(ledge.right, ledge.left + i * world.columnWidth + 1.5);
        ctx.lineTo(x, world.surface(x));
      }
      ctx.lineTo(ledge.right, world.surface(ledge.right));
      ctx.lineTo(ledge.right, world.baseY(ledge.right));
      for (let i = world.h.length - 1; i >= 0; i--) {
        const x = Math.min(ledge.right, ledge.left + i * world.columnWidth + 1.5);
        ctx.lineTo(x, world.baseY(x));
      }
      ctx.lineTo(ledge.left, world.baseY(ledge.left)); ctx.closePath();
      const gradient = ctx.createLinearGradient(0, ledge.top - world.maxHeight, 0, ledge.top + Math.max(ledge.radiusLeft, ledge.radiusRight));
      gradient.addColorStop(0, dark ? '#f5fbff' : '#e8f5ff'); gradient.addColorStop(1, dark ? '#91b7d7' : '#a4c7e6');
      ctx.fillStyle = gradient; ctx.fill();
    }
    for (const ball of world.balls) {
      const { x, y, r, angle } = ball;
      const gradient = ctx.createRadialGradient(x - r * 0.36, y - r * 0.42, r * 0.06, x, y, r);
      gradient.addColorStop(0, '#ffffff'); gradient.addColorStop(0.68, '#ebf6ff'); gradient.addColorStop(1, '#a8c6df');
      snowball(ball, gradient);
      ctx.strokeStyle = dark ? '#91aec7' : '#97b7d3'; ctx.lineWidth = 0.7; ctx.stroke();
      const role = world.role(ball);
      if (role === 'head') {
        circle(x - r * 0.3, y - r * 0.16, Math.max(0.9, r * 0.12), '#23384a');
        circle(x + r * 0.3, y - r * 0.16, Math.max(0.9, r * 0.12), '#23384a');
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + r * 0.76, y + r * 0.13); ctx.lineTo(x, y + r * 0.25); ctx.closePath(); ctx.fillStyle = '#ea8b3b'; ctx.fill();
        ctx.beginPath(); ctx.moveTo(x - r * 0.3, y + r * 0.38); ctx.quadraticCurveTo(x, y + r * 0.62, x + r * 0.3, y + r * 0.38); ctx.strokeStyle = '#42586d'; ctx.lineWidth = 0.9; ctx.stroke();
      } else if (role === 'body' || role === 'base') {
        if (role === 'body') for (const side of [-1, 1]) {
          const end = x + side * r * 1.75;
          line(x + side * r * 0.7, y - r * 0.12, end, y - r * 0.85, '#80644f', 1.6);
          line(end - side * r * 0.15, y - r * 0.72, end + side * r * 0.12, y - r * 1.15, '#80644f', 1);
        }
        circle(x, y - r * 0.2, 1.2, '#50667b'); circle(x, y + r * 0.25, 1.2, '#50667b');
      } else {
        // Small marks make the ball's rotation perceptible during rolling.
        circle(x + Math.cos(angle) * r * 0.58, y + Math.sin(angle) * r * 0.58, Math.max(0.8, r * 0.12), '#c6deed');
      }
    }
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const next = active();
    if (next !== enabled) { enabled = next; canvas.style.visibility = enabled ? 'visible' : 'hidden'; }
    fx.skyEl.style.visibility = fx.kind.name === 'winter' ? 'hidden' : '';
    if (!enabled || document.hidden || now - last < 32) { if (!enabled) last = now; return; }
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.033;
    last = now; layout();
    if (!reduce() || frames === 0 || drag) world.step(reduce() ? 0 : dt, fx.o.intensity);
    paint(); frames++;
  }
  const consume = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const down = (e) => {
    if (!active() || e.button !== 0 || (e.target instanceof Element && e.target.closest('.st-st-settings,.st-st-menu,.st-st-gear,.st-st-hide,.st-st-chip'))) return;
    if (!world.grab(e.clientX, e.clientY)) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, time: performance.now(), vx: 0, vy: 0 };
    consume(e);
  };
  const move = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const now = performance.now(), dt = Math.max(0.012, (now - drag.time) / 1000);
    drag.vx = drag.vx * 0.25 + (e.clientX - drag.x) / dt * 0.75;
    drag.vy = drag.vy * 0.25 + (e.clientY - drag.y) / dt * 0.75;
    world.move(e.clientX, e.clientY, drag.vx, drag.vy);
    Object.assign(drag, { x: e.clientX, y: e.clientY, time: now }); consume(e);
  };
  const up = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const stopped = performance.now() - drag.time > 100;
    world.release(stopped || e.type === 'pointercancel' ? 0 : drag.vx, stopped || e.type === 'pointercancel' ? 0 : drag.vy);
    drag = null; consume(e);
  };
  const blur = () => { if (drag) { world.release(0, 0); drag = null; } };
  window.addEventListener('pointerdown', down, true); window.addEventListener('pointermove', move, true);
  window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true); window.addEventListener('blur', blur);
  raf = requestAnimationFrame(loop);
  return {
    get state() { return { enabled, frames, width: w, height: h, particles: world.particles.length, columns: world.h.length, maxHeight: Math.max(0, ...world.h), balls: world.balls.map(({ id, x, y, r, angle, settled, support }) => ({ id, x, y, r, angle, settled, support })), held: world.held?.id || null }; },
    destroy() { cancelAnimationFrame(raf); window.removeEventListener('pointerdown', down, true); window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); window.removeEventListener('blur', blur); canvas.remove(); fx.skyEl.style.visibility = ''; },
  };
}

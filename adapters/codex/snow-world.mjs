// All coordinates are CSS pixels. The simulation is independent of the DOM.
export function createSnowWorld(random = Math.random) {
  const columnWidth = 3;
  const maxHeight = 16;
  const maxRadius = 30;
  const particles = [];
  const balls = [];
  let width = 1, height = 1, ledge = null, h = new Float32Array(0);
  let held = null, nextId = 1, seeded = false;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const column = (x) => Math.floor((x - ledge.left) / columnWidth);
  const onLedge = (x) => ledge && x >= ledge.left && x < ledge.right;
  const baseY = (x) => {
    const leftDistance = x - ledge.left, rightDistance = ledge.right - x;
    const radius = leftDistance < ledge.radiusLeft ? ledge.radiusLeft : rightDistance < ledge.radiusRight ? ledge.radiusRight : 0;
    if (!radius) return ledge.top;
    const distance = clamp(radius === ledge.radiusLeft && leftDistance < radius ? leftDistance : rightDistance, 0, radius);
    return ledge.top + radius - Math.sqrt(Math.max(0, radius * radius - (radius - distance) ** 2));
  };
  const surface = (x) => baseY(x) - (h[clamp(column(x), 0, h.length - 1)] || 0);
  // Find the highest contact under the ball, including its irregular outline.
  function contactY(x, r) {
    let maxY = Infinity;
    const edge = r * 1.08;
    for (let offset = -edge; offset <= edge; offset += Math.max(1, edge / 10)) {
      const sample = x + offset;
      if (onLedge(sample)) maxY = Math.min(maxY, surface(sample) - Math.sqrt(Math.max(0, edge * edge - offset * offset)));
    }
    if (onLedge(x)) maxY = Math.min(maxY, surface(x) - edge);
    return maxY;
  }
  function smooth(index) {
    for (let pass = 0; pass < 7; pass++) {
      for (let i = Math.max(0, index - 16); i < Math.min(h.length - 1, index + 16); i++) {
        const diff = h[i] - h[i + 1];
        if (Math.abs(diff) > 1.2) {
          const transfer = (Math.abs(diff) - 1.2) * 0.35 * Math.sign(diff);
          h[i] -= transfer;
          h[i + 1] += transfer;
        }
      }
    }
  }
  function deposit(x, area) {
    if (!onLedge(x)) return 0;
    const i = column(x);
    const before = h[i];
    h[i] = Math.min(maxHeight, before + area / columnWidth);
    const added = (h[i] - before) * columnWidth;
    smooth(i);
    return added;
  }
  function setBounds(w, vh, nextLedge) {
    width = Math.max(1, w); height = Math.max(1, vh);
    if (!nextLedge || nextLedge.right - nextLedge.left < 15) { ledge = null; return; }
    const old = ledge;
    const half = (nextLedge.right - nextLedge.left) / 2;
    ledge = { ...nextLedge, radiusLeft: clamp(nextLedge.radiusLeft || 0, 0, half), radiusRight: clamp(nextLedge.radiusRight || 0, 0, half) };
    const count = Math.ceil((ledge.right - ledge.left) / columnWidth);
    if (h.length !== count) {
      const previous = h;
      h = new Float32Array(count);
      for (let i = 0; i < count; i++) h[i] = previous.length ? previous[Math.min(previous.length - 1, Math.floor(i * previous.length / count))] : 2 + Math.sin(i * 0.24) * 0.6;
    }
    if (old) for (const ball of balls) {
      if (ball.settled && ball.onLedge) { ball.x += ledge.right - old.right; ball.y += ledge.top - old.top; }
    }
    if (!seeded) {
      const x = ledge.right - 28;
      const base = newBall(x, contactY(x, 13), 13);
      base.settled = base.onLedge = true;
      const head = newBall(x, base.y - 21, 8);
      head.settled = head.onLedge = true; head.support = base.id;
      seeded = true;
    }
  }
  function newBall(x, y, r) {
    const ball = { id: nextId++, x, y, r, vx: 0, vy: 0, angle: 0, settled: false, onLedge: false, support: null };
    balls.push(ball);
    return ball;
  }
  function takeSnow(x, radius, limit) {
    if (!ledge || limit <= 0) return 0;
    const a = Math.max(0, column(x - radius));
    const b = Math.min(h.length - 1, column(x + radius));
    let area = 0;
    for (let i = a; i <= b && area < limit; i++) {
      const amount = Math.min(h[i], 2.4, (limit - area) / columnWidth);
      h[i] -= amount;
      area += amount * columnWidth;
    }
    return area;
  }
  function scoop(ball, x) {
    const limit = Math.PI * (maxRadius * maxRadius - ball.r * ball.r);
    const area = takeSnow(x, Math.max(10, ball.r * 1.15), limit);
    ball.r = Math.sqrt(ball.r * ball.r + area / Math.PI);
    return area;
  }
  function freeSupported(id) {
    for (const other of balls) if (other.support === id) { other.support = null; other.settled = false; freeSupported(other.id); }
  }
  function hit(x, y) {
    return [...balls].reverse().find((b) => Math.hypot(x - b.x, y - b.y) <= b.r + 4) || null;
  }
  function role(ball) {
    const child = balls.find((b) => b.support === ball.id && b.settled);
    if (!child) return ball.settled && ball.support ? 'head' : 'loose';
    return balls.some((b) => b.support === child.id && b.settled) ? 'base' : 'body';
  }
  function canGrab(x, y) { return !!hit(x, y) || (onLedge(x) && y <= baseY(x) + 1 && y >= surface(x) - 12); }
  function grab(x, y) {
    if (held || !canGrab(x, y)) return false;
    held = hit(x, y);
    if (!held) { held = newBall(x, y, 2.5); scoop(held, x); }
    freeSupported(held.id);
    held.support = null; held.settled = held.onLedge = false; held.vx = held.vy = 0;
    held.y = Math.min(held.y, contactY(held.x, held.r));
    return true;
  }
  function move(x, y, vx, vy) {
    if (!held || !ledge) return;
    x = clamp(x, Math.max(held.r, ledge.left - held.r), Math.min(width - held.r, ledge.right + held.r));
    const dx = x - held.x;
    if (onLedge(x) && y >= surface(x) - held.r - 18) {
      const count = Math.min(48, Math.max(1, Math.ceil(Math.abs(dx) / 3.5)));
      for (let i = 1; i <= count; i++) scoop(held, held.x + dx * i / count);
    }
    held.angle += dx / Math.max(held.r, 1);
    held.x = x;
    const ceiling = Math.max(held.r, ledge.top - 180 - held.r);
    const floor = Math.min(contactY(x, held.r), ledge.top + Math.max(ledge.radiusLeft, ledge.radiusRight));
    held.y = Math.min(Math.max(y, ceiling), floor);
    held.vx = clamp(vx, -1500, 1500); held.vy = clamp(vy, -1500, 1500);
  }
  function release(vx, vy) {
    if (!held) return false;
    if (Number.isFinite(vx)) held.vx = clamp(vx, -1500, 1500);
    if (Number.isFinite(vy)) held.vy = clamp(vy, -1500, 1500);
    const ball = held;
    held = null;
    if (!onLedge(ball.x)) removeBall(ball);
    return true;
  }
  function spawn(initial = false) {
    return { x: random() * width, y: initial ? random() * height : -5, r: 0.65 + random() * 1.65,
      vx: (random() - 0.5) * 15, vy: 25 + random() * 45, phase: random() * Math.PI * 2, opacity: 0.28 + random() * 0.55 };
  }
  function removeBall(ball) {
    freeSupported(ball.id);
    const index = balls.indexOf(ball);
    if (index >= 0) balls.splice(index, 1);
  }
  function shatter(ball, onSnow) {
    if (onSnow) for (let i = -4; i <= 4; i++) deposit(ball.x + i * columnWidth, Math.PI * ball.r * ball.r * (5 - Math.abs(i)) / 65);
    const count = Math.min(36, Math.max(8, Math.round(ball.r * 1.6)));
    for (let i = 0; i < count; i++) {
      const p = spawn(); p.x = ball.x; p.y = ball.y; p.vx = (random() - 0.5) * 200; p.vy = -random() * 100; p.fragment = true; particles.push(p);
    }
    removeBall(ball);
  }
  function step(dt, intensity = 1) {
    dt = clamp(dt, 0, 0.05);
    const desired = Math.round(clamp(width * height / 8600 * intensity, 35, 220));
    while (particles.length < desired) particles.push(spawn(true));
    if (particles.length > desired + 100) particles.length = desired + 100;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i], oldY = p.y;
      p.phase += dt * 1.4;
      if (p.fragment) p.vy += 220 * dt;
      p.x += (p.vx + Math.sin(p.phase) * 9) * dt; p.y += p.vy * dt;
      if (p.x < -5) p.x = width + 5;
      if (p.x > width + 5) p.x = -5;
      if (onLedge(p.x) && oldY + p.r <= surface(p.x) && p.y + p.r >= surface(p.x)) {
        deposit(p.x, Math.PI * p.r * p.r * 0.9); particles[i] = spawn();
      } else if (p.y > height + 10) particles[i] = spawn();
    }
    for (const ball of [...balls]) {
      if (ball === held) continue;
      if (!onLedge(ball.x)) { removeBall(ball); continue; }
      const support = balls.find((b) => b.id === ball.support);
      if (ball.settled) {
        if (support && support.settled) { ball.x = support.x; ball.y = support.y - support.r - ball.r; }
        else if (ball.onLedge && onLedge(ball.x)) ball.y = contactY(ball.x, ball.r);
        else if (ball.onLedge || ball.support) { ball.settled = false; ball.support = null; }
        continue;
      }
      const oldY = ball.y;
      ball.vy += 680 * dt;
      ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.angle += ball.vx * dt / ball.r;
      ball.vx *= Math.pow(0.98, dt * 30);
      if (!onLedge(ball.x)) { removeBall(ball); continue; }
      const lower = balls.filter((b) => b !== ball && b.settled && b.r >= ball.r && Math.abs(b.x - ball.x) < Math.min(b.r * 0.55, 12) && oldY + ball.r <= b.y - b.r + 2 && ball.y + ball.r >= b.y - b.r).sort((a, b) => a.y - a.r - (b.y - b.r))[0];
      const ground = contactY(ball.x, ball.r);
      if (lower || ball.y >= ground) {
        if (Math.hypot(ball.vx, ball.vy) > 470 || ball.r < 4) { shatter(ball, true); continue; }
        ball.settled = true; ball.onLedge = true;
        ball.support = lower?.id || null;
        if (lower) ball.x = lower.x;
        ball.y = lower ? lower.y - lower.r - ball.r : ground;
        ball.vx = ball.vy = 0;
      }
    }
  }
  return { setBounds, step, deposit, grab, move, release, canGrab, baseY, surface, contactY, role, get particles() { return particles; }, get balls() { return balls; }, get h() { return h; }, get ledge() { return ledge; }, get held() { return held; }, columnWidth, maxHeight };
}

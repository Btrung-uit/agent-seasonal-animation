// CSS-pixel simulation shared by all four viewport seasons; no DOM dependency.
export function createSnowWorld(random = Math.random) {
  const columnWidth = 3;
  const maxHeight = 16;
  const bottomMaxHeight = 20;
  const presets = {
    winter: { density: 8600, radii: [0.65, 2.3], speed: [25, 70], sway: 9 },
    spring: { density: 14500, radii: [2, 4.5], speed: [16, 42], sway: 20 },
    summer: { density: 18500, radii: [0.9, 2.2], speed: [-8, 8], sway: 17 },
    autumn: { density: 16000, radii: [3, 6.5], speed: [24, 55], sway: 25 },
  };
  const particles = [];
  let width = 1, height = 1, ledge = null, season = 'winter';
  let h = new Float32Array(0), bottom = new Float32Array(0);
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const column = (x, left) => Math.floor((x - left) / columnWidth);
  const onLedge = (x) => ledge && x >= ledge.left && x < ledge.right;
  function baseY(x) {
    const leftDistance = x - ledge.left, rightDistance = ledge.right - x;
    const isLeft = leftDistance < ledge.radiusLeft;
    const radius = isLeft ? ledge.radiusLeft : rightDistance < ledge.radiusRight ? ledge.radiusRight : 0;
    if (!radius) return ledge.top;
    const distance = clamp(isLeft ? leftDistance : rightDistance, 0, radius);
    return ledge.top + radius - Math.sqrt(Math.max(0, radius * radius - (radius - distance) ** 2));
  }
  const surface = (x) => baseY(x) - (h[clamp(column(x, ledge.left), 0, h.length - 1)] || 0);
  const bottomSurface = (x) => height - (bottom[clamp(column(x, 0), 0, bottom.length - 1)] || 0);
  function resizePile(previous, count, initial) {
    if (previous.length === count) return previous;
    return Float32Array.from({ length: count }, (_, i) => previous.length ? previous[Math.min(previous.length - 1, Math.floor(i * previous.length / count))] : initial(i));
  }
  function setBounds(w, vh, nextLedge) {
    width = Math.max(1, w); height = Math.max(1, vh);
    bottom = resizePile(bottom, Math.ceil(width / columnWidth), (i) => season === 'winter' ? 1.5 + Math.sin(i * 0.12) * 0.5 : 0);
    if (!nextLedge || nextLedge.right - nextLedge.left < 15) { ledge = null; return; }
    const half = (nextLedge.right - nextLedge.left) / 2;
    ledge = { ...nextLedge, radiusLeft: clamp(nextLedge.radiusLeft || 0, 0, half), radiusRight: clamp(nextLedge.radiusRight || 0, 0, half) };
    h = resizePile(h, Math.ceil((ledge.right - ledge.left) / columnWidth), (i) => season === 'summer' ? 0 : 2 + Math.sin(i * 0.24) * 0.6);
  }
  function setSeason(next) {
    if (!presets[next] || next === season) return;
    season = next;
    particles.length = 0;
    h = new Float32Array(0); bottom = new Float32Array(0);
    setBounds(width, height, ledge);
  }
  function smooth(pile, index) {
    for (let pass = 0; pass < 7; pass++) {
      for (let i = Math.max(0, index - 16); i < Math.min(pile.length - 1, index + 16); i++) {
        const diff = pile[i] - pile[i + 1];
        if (Math.abs(diff) > 1.2) {
          const transfer = (Math.abs(diff) - 1.2) * 0.35 * Math.sign(diff);
          pile[i] -= transfer; pile[i + 1] += transfer;
        }
      }
    }
  }
  function deposit(x, area, edge = 'ledge') {
    if (edge === 'ledge' ? !onLedge(x) : x < 0 || x >= width) return 0;
    const pile = edge === 'ledge' ? h : bottom;
    const i = column(x, edge === 'ledge' ? ledge.left : 0);
    const before = pile[i];
    pile[i] = Math.min(edge === 'ledge' ? maxHeight : bottomMaxHeight, before + area / columnWidth);
    const added = (pile[i] - before) * columnWidth;
    smooth(pile, i);
    return added;
  }
  function spawn(initial = false) {
    const preset = presets[season];
    const between = ([lo, hi]) => lo + random() * (hi - lo);
    return { x: random() * width, y: initial || season === 'summer' ? random() * height : -8,
      r: between(preset.radii), vx: (random() - 0.5) * 15, vy: between(preset.speed),
      phase: random() * Math.PI * 2, rotation: random() * Math.PI * 2, spin: (random() - 0.5) * 1.6,
      hue: Math.floor(random() * 4), opacity: 0.35 + random() * 0.55 };
  }
  function step(dt, intensity = 1) {
    dt = clamp(dt, 0, 0.05);
    const preset = presets[season];
    const desired = Math.round(clamp(width * height / preset.density * intensity, 20, 230));
    while (particles.length < desired) particles.push(spawn(true));
    if (particles.length > desired) particles.length = desired;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i], oldY = p.y;
      p.phase += dt * 1.4; p.rotation += p.spin * dt;
      p.x += (p.vx + Math.sin(p.phase) * preset.sway) * dt;
      p.y += (p.vy + (season === 'summer' ? Math.cos(p.phase * 0.7) * 15 : 0)) * dt;
      if (p.x < -8) p.x = width + 8;
      if (p.x > width + 8) p.x = -8;
      if (season === 'summer') {
        if (p.y < -8) p.y = height + 8;
        if (p.y > height + 8) p.y = -8;
      } else if (onLedge(p.x) && oldY + p.r <= surface(p.x) && p.y + p.r >= surface(p.x)) {
        deposit(p.x, Math.PI * p.r * p.r * 0.9); particles[i] = spawn();
      } else if (season === 'winter' && p.x >= 0 && p.x < width && p.y + p.r >= bottomSurface(p.x)) {
        deposit(p.x, Math.PI * p.r * p.r * 1.5, 'bottom'); particles[i] = spawn();
      } else if (p.y > height + 10) particles[i] = spawn();
    }
  }
  // Distance to the complete mouse segment avoids gaps even with fast drags.
  function sweep(x1, y1, x2, y2, radius = 26) {
    const dx = x2 - x1, dy = y2 - y1, lengthSquared = dx * dx + dy * dy;
    const distance = (x, y) => {
      const t = lengthSquared ? clamp(((x - x1) * dx + (y - y1) * dy) / lengthSquared, 0, 1) : 0;
      return Math.hypot(x - x1 - dx * t, y - y1 - dy * t);
    };
    let cleared = 0;
    for (let i = 0; i < particles.length; i++) {
      if (distance(particles[i].x, particles[i].y) <= radius) { particles[i] = spawn(); cleared++; }
    }
    const clearPile = (pile, left, top) => {
      const start = Math.max(0, column(Math.min(x1, x2) - radius, left));
      const end = Math.min(pile.length - 1, column(Math.max(x1, x2) + radius, left));
      for (let i = start; i <= end; i++) {
        if (!pile[i]) continue;
        const x = left + i * columnWidth + columnWidth / 2;
        const d = distance(x, top(x) - pile[i] / 2);
        if (d < radius) {
          const before = pile[i];
          pile[i] *= clamp((d / radius - 0.65) / 0.35, 0, 1);
          cleared += before - pile[i];
        }
      }
    };
    if (ledge && season !== 'summer') clearPile(h, ledge.left, baseY);
    if (season === 'winter') clearPile(bottom, 0, () => height);
    return cleared;
  }
  return { setBounds, setSeason, step, deposit, sweep, baseY, surface, bottomSurface,
    get season() { return season; }, get particles() { return particles; }, get h() { return h; }, get bottom() { return bottom; }, get ledge() { return ledge; }, columnWidth, maxHeight, bottomMaxHeight };
}

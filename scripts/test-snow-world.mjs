import assert from 'node:assert/strict';
import { createSnowWorld } from '../adapters/codex/snow-world.mjs';

let seed = 124;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const world = createSnowWorld(random);
const ledge = { left: 300, right: 1000, top: 670, radiusLeft: 22, radiusRight: 28 };
world.setBounds(1280, 800, ledge);
assert.equal(world.h.length, Math.ceil(700 / world.columnWidth));
assert.equal(world.bottom.length, Math.ceil(1280 / world.columnWidth));
assert.equal(world.baseY(300), 692);
assert.equal(world.baseY(1000), 698);
assert.equal(world.baseY(350), 670);
const beforeCorner = world.h[0];
world.particles.push({ x: 301, y: world.surface(301) - 3, r: 1, vx: 0, vy: 120, phase: 0, spin: 0, rotation: 0 });
world.step(0.05);
assert.ok(world.h[0] > beforeCorner);
const bottomIndex = 10;
const bottomX = bottomIndex * world.columnWidth + 1;
const beforeBottom = world.bottom[bottomIndex];
world.particles[0] = { x: bottomX, y: world.bottomSurface(bottomX) - 3, r: 1, vx: 0, vy: 120, phase: 0, spin: 0, rotation: 0 };
world.step(0.05);
assert.ok(world.bottom[bottomIndex] > beforeBottom);
for (let i = 0; i < 20; i++) { world.deposit(500, 20); world.deposit(500, 30, 'bottom'); }
assert.ok(Math.max(...world.h) <= world.maxHeight);
assert.ok(Math.max(...world.bottom) <= world.bottomMaxHeight);
for (let i = 1; i < world.h.length; i++) assert.ok(Math.abs(world.h[i] - world.h[i - 1]) < 4);
console.log('PASS: rounded composer and bottom-edge collision, accumulation and height caps');

const total = p => p.reduce((a,b) => a + b, 0);
const beforeRidge = total(world.h), priorBottom = total(world.bottom);
assert.ok(world.sweep(500, 665, 500, 665, 34) > 0);
assert.ok(total(world.h) < beforeRidge);
assert.equal(world.h[Math.floor((500-300)/world.columnWidth)], 0);
assert.ok(world.sweep(350, 798, 650, 798, 27) > 0);
assert.ok(total(world.bottom) < priorBottom);
assert.equal(world.bottom[Math.floor(500/world.columnWidth)], 0);
world.particles[0].x = 400; world.particles[0].y = 300;
world.sweep(300, 300, 600, 300, 20);
assert.ok(world.particles[0].y < 0);
assert.equal('balls' in world, false);
console.log('PASS: click clears ridge, drag clears bottom and flying particles without snowballs');

for (const season of ['spring','summer','autumn','winter']) {
  world.setSeason(season); world.step(0.016);
  assert.equal(world.season, season);
  assert.ok(world.particles.length >= 20);
  assert.ok(world.particles.some(p => p.y < 100));
  assert.ok(world.particles.some(p => p.y > 650));
  if (season !== 'winter') assert.equal(total(world.bottom), 0);
}
world.setBounds(640, 400, {left:100,right:600,top:300});
assert.equal(world.bottom.length, Math.ceil(640/world.columnWidth));
console.log('PASS: all four seasons spawn across the viewport and resize correctly');

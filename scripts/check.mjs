#!/usr/bin/env node
// Behavioural checks against the demo page in headless Edge/Chrome.
// Usage: node scripts/check.mjs [--browser <path>]
// Exits non-zero if any assertion fails.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Cdp } from '../tools/cdp.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const browserPath =
  opt('browser', '') ||
  [
    process.env.EDGE_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ].find((p) => p && fs.existsSync(p));
if (!browserPath) {
  console.error('No Chromium browser found. Pass --browser <path>.');
  process.exit(2);
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'st-check-'));
const proc = spawn(
  browserPath,
  ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1440,900', '--disable-gpu', '--no-sandbox', 'about:blank'],
  { stdio: 'ignore' },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function endpoint() {
  const file = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 120; i++) {
    if (fs.existsSync(file)) {
      const [port, wsPath] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
      if (port && wsPath) return `ws://127.0.0.1:${port}${wsPath}`;
    }
    await sleep(150);
  }
  throw new Error('browser did not expose a DevTools endpoint');
}

const results = [];
const errors = [];
let failed = 0;
function check(name, ok, detail = '') {
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
}

let cdp;
try {
  cdp = await new Cdp(await endpoint()).connect();
  const page = (await cdp.targets()).find((t) => t.type === 'page');
  const s = await cdp.attach(page.targetId);
  await s.send('Page.enable');
  await s.send('Runtime.enable');
  cdp.on('Runtime.exceptionThrown', (p) => errors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception'));
  await s.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  const url = `${pathToFileURL(path.join(root, 'demo', 'index.html')).href}?season=winter&warm=8&persist=0&panel=0`;
  await s.send('Page.navigate', { url });
  await sleep(1200);

  const st = () => s.eval('window.fx.state');
  const type = (text) =>
    s.eval(`(() => {
      const el = document.getElementById('composer');
      el.textContent = ${JSON.stringify(text)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);

  const s0 = await st();
  check('mounts with winter season', s0.season === 'winter', JSON.stringify(s0));
  check('has particles and a ridge', s0.particles > 10 && s0.ridgePx > 200, `particles=${s0.particles} ridge=${s0.ridgePx}`);
  check('frost fully grown when empty', s0.grow === 1, `grow=${s0.grow}`);

  // --- frame pacing -------------------------------------------------------
  const f0 = (await st()).stats.frames || 0;
  await sleep(1000);
  const fps = (await st()).stats.frames - f0;
  check('renders at display rate (>= 45 fps)', fps >= 45, `measured ${fps} fps`);

  await type('hello there');
  await sleep(700);
  const s1 = await st();
  check('typing melts the frost', s1.growTarget < 0.7 && s1.grow < 0.75, `target=${s1.growTarget} grow=${s1.grow}`);
  check('typing thins the ridge', s1.ridgeAvg < s0.ridgeAvg * 0.95, `${s0.ridgeAvg} -> ${s1.ridgeAvg}`);

  await type('');
  await sleep(250);
  const s2 = await st();
  check('clearing blows the ridge away', s2.ridgeAvg < s1.ridgeAvg * 0.5, `${s1.ridgeAvg} -> ${s2.ridgeAvg}`);
  check('clearing throws puffs', s2.puffs > 0 || s1.puffs > 0, `puffs=${s2.puffs}`);

  await s.eval('(window.fx.setSeason("spring"), true)');
  await sleep(300);
  const s3 = await st();
  check('season switch works', s3.season === 'spring', s3.season);
  const explicit = await s.eval('window.fx.o.season');
  check('setSeason records the explicit choice (hosts must not revert it)', explicit === 'spring', String(explicit));

  await s.eval('(window.fx.burst(200, 40), true)');
  await sleep(120);
  const s4 = await st();
  check('burst spawns particles/puffs', s4.particles > s3.particles || s4.puffs > 0, `particles=${s4.particles} puffs=${s4.puffs}`);

  // --- particle sizes (spring / autumn must stay small) --------------------
  for (const [season, maxR] of [['spring', 3.3], ['autumn', 5.1]]) {
    await s.eval(`(window.fx.setSeason(${JSON.stringify(season)}), true)`);
    await sleep(200);
    const r = await s.eval('Math.max(...window.fx.parts.map((p) => p.r))');
    check(`${season} particles stay small`, r <= maxR, `max r=${r.toFixed(2)}px (cap ${maxR})`);
  }

  // --- pointer gust must stay bounded -------------------------------------
  await s.eval('(window.fx.setSeason("autumn"), true)');
  await sleep(250);
  const rect = await s.eval(`(() => { const r = document.querySelector('#antigravity').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  for (let i = 0; i < 14; i++) {
    await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x + 40 + i * 45, y: rect.y - 30, button: 'none', buttons: 0 });
    await sleep(16);
  }
  const gust = await s.eval(`(() => { let m = 0; for (const p of window.fx.parts) m = Math.max(m, Math.hypot(p.ox, p.oy)); return m; })()`);
  check('pointer gust is bounded', gust > 0 && gust <= 115, `max extra speed=${gust.toFixed(1)}px/s`);

  // --- hide / show and the hide button -----------------------------------
  const btn = () => s.eval(`(() => { const b = document.querySelector('.st-st-hide'); const c = document.querySelector('.st-st-chip'); return { btn: b && b.dataset.show, chip: c && c.dataset.show }; })()`);
  const before = await btn();
  check('hide button is revealed right after mount', before.btn === '1', JSON.stringify(before));
  check('no Show button is created', (await s.eval(`document.querySelectorAll('.st-st-chip').length`)) === 0);

  await s.eval('(window.fx.hide(), true)');
  await sleep(150);
  const hidden = await s.eval(`(() => { const c = document.querySelector('.st-st-sky canvas'); return getComputedStyle(c.parentElement).display; })()`);
  check('hide() removes the sky layer', hidden === 'none', hidden);
  const afterHide = await btn();
  check('nothing is shown while hidden (no Show pill)', afterHide.btn === '0' && afterHide.chip === null, JSON.stringify(afterHide));

  await s.eval('(window.fx.show(), true)');
  await sleep(150);
  const shown = await s.eval(`(() => { const c = document.querySelector('.st-st-sky canvas'); return getComputedStyle(c.parentElement).display; })()`);
  check('show() restores the sky layer', shown !== 'none', shown);
  const afterShow = await btn();
  check('hide button comes back after re-enabling', afterShow.btn === '1', JSON.stringify(afterShow));

  // A real dismissal (the Hide pill / context menu) is permanent: no Show pill,
  // and the pill does not return on the second enable.
  await s.eval('(window.fx._dismiss(), true)');
  await sleep(200);
  const dismissed = await st();
  check('dismissing records the dismissed state', dismissed.dismissed === true && dismissed.hidden === true, JSON.stringify([dismissed.dismissed, dismissed.hidden]));
  await s.eval('(window.fx.show(), true)');
  await sleep(250);
  const second = await btn();
  check('the hide pill stays gone after the second enable', second.btn === '0' && second.chip === null, JSON.stringify(second));
  await s.eval('(window.fx.resetDismissed(), true)');
  await sleep(200);
  const restored = await btn();
  check('resetDismissed() brings the pill back', restored.btn === '1', JSON.stringify(restored));

  // Park the pointer outside the composer, then let the reveal window expire.
  await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 40, y: 40, button: 'none', buttons: 0 });
  await sleep(4300);
  const idle = await btn();
  check('hide button hides again once the reveal window ends', idle.btn === '0', JSON.stringify(idle));

  await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x + rect.w * 0.5, y: rect.y - 40, button: 'none', buttons: 0 });
  await sleep(200);
  const hovered = await btn();
  check('hover reveals the hide button', hovered.btn === '1', JSON.stringify(hovered));

  // A host editor that swallows pointer events must not break the hover…
  await s.eval(`(() => {
    const el = document.getElementById('composer');
    el.addEventListener('pointermove', (e) => e.stopPropagation());
    return true;
  })()`);
  await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x + rect.w * 0.5, y: rect.y - 40, button: 'none', buttons: 0 });
  await sleep(250);
  const overSky = await btn();
  check('hover over the effect area still works when the editor swallows events', overSky.btn === '1', JSON.stringify(overSky));

  // …but the input box itself must not reveal the pill.
  await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x + rect.w * 0.5, y: rect.y + rect.h * 0.4, button: 'none', buttons: 0 });
  await sleep(250);
  const overCard = await btn();
  check('hovering the input box does not reveal the button', overCard.btn === '0', JSON.stringify(overCard));

  // --- corner radius override ------------------------------------------------
  await s.eval('(window.fx.setCornerRadius(30), true)');
  await sleep(250);
  const r1 = await st();
  check('corner radius override applies', r1.cornerRadius === 30 && r1.effectiveRadius[0] === 30 && r1.effectiveRadius[1] === 30, JSON.stringify([r1.cornerRadius, r1.effectiveRadius]));
  await s.eval('(window.fx.setCornerRadius(null), true)');
  await sleep(250);
  const r2 = await st();
  check('corner radius falls back to the card radius', r2.cornerRadius === 'auto' && r2.effectiveRadius[0] > 0, JSON.stringify([r2.cornerRadius, r2.effectiveRadius]));

  // The frost lives inside the card, so it must keep the card's own radius even
  // when the drift is overridden.
  await s.eval('(window.fx.setCornerRadius(48), true)');
  await sleep(250);
  const r48 = await st();
  check('frost keeps the card radius while the drift is overridden', r48.cornerRadius === 48 && r48.frostRadius && r48.frostRadius[0] === r48.frostRadius[1] && r48.frostRadius[0] !== 48, JSON.stringify([r48.cornerRadius, r48.frostRadius]));
  await s.eval('(window.fx.setCornerRadius(null), true)');
  await sleep(200);

  // --- layer priority --------------------------------------------------------
  await s.eval('(window.fx.setZIndex(-1), true)');
  await sleep(200);
  const zLow = await s.eval(`(() => {
    const sky = getComputedStyle(document.querySelector('.st-st-sky'));
    const pill = getComputedStyle(document.querySelector('.st-st-hide'));
    const host = getComputedStyle(document.querySelector('#antigravity'));
    return { sky: sky.zIndex, pill: pill.zIndex, isolation: host.isolation, state: window.fx.state.zIndex };
  })()`);
  check('negative layer priority tucks the sky under host panels', zLow.sky === '-1' && zLow.isolation === 'isolate' && Number(zLow.pill) > -1 && zLow.state === -1, JSON.stringify(zLow));
  await s.eval('(window.fx.setZIndex(2), true)');
  await sleep(200);
  const zHigh = await s.eval(`(() => {
    const sky = getComputedStyle(document.querySelector('.st-st-sky'));
    const host = getComputedStyle(document.querySelector('#antigravity'));
    return { sky: sky.zIndex, isolation: host.isolation };
  })()`);
  check('layer priority can go back above the host', zHigh.sky === '2' && zHigh.isolation !== 'isolate', JSON.stringify(zHigh));

  // --- settings popover ------------------------------------------------------
  await s.eval(`(() => { document.querySelector('.st-st-gear').click(); return true; })()`);
  await sleep(200);
  const popover = await s.eval(`(() => {
    const p = document.querySelector('.st-st-settings');
    return p ? { rows: p.querySelectorAll('.st-st-row').length, buttons: [...p.querySelectorAll('button')].map((b) => b.textContent), ranges: p.querySelectorAll('input[type=range]').length } : null;
  })()`);
  check('settings popover opens with every control', !!popover && popover.rows === 10 && popover.ranges === 6 && popover.buttons.includes('春'), JSON.stringify(popover));

  // A hostile host stylesheet must not be able to break the pills (this is what
  // turned the gear into a full-width bar inside DSH).
  await s.eval(`(() => {
    const st = document.createElement('style');
    st.textContent = 'button{position:static !important;background:#888 !important;width:auto !important;height:auto !important;padding:20px !important;opacity:1 !important}';
    document.head.appendChild(st);
    return true;
  })()`);
  await sleep(150);
  const hostile = await s.eval(`(() => {
    const g = document.querySelector('.st-st-gear');
    const b = document.querySelector('.st-st-hide');
    const cg = getComputedStyle(g);
    const cb = getComputedStyle(b);
    return { gear: [cg.position, cg.height, cg.backgroundColor], hide: [cb.position, cb.height] };
  })()`);
  check('pills survive a hostile host stylesheet', hostile.gear[0] === 'absolute' && hostile.hide[0] === 'absolute' && hostile.gear[1] === '24px' && hostile.hide[1] === '24px', JSON.stringify(hostile));

  // The frost must stay inside the card's rounded shape even if the host tries
  // to un-clip it (this is what let the frost spill past the corner in DSH).
  await s.eval(`(() => {
    const st = document.createElement('style');
    st.textContent = '[data-composer-card] > div, .surface-composer-card > div { overflow: visible !important; border-radius: 0 !important; clip-path: none !important }';
    document.head.appendChild(st);
    return true;
  })()`);
  await sleep(150);
  const frostClip = await s.eval(`(() => {
    const wrap = document.querySelector('.st-st-card');
    const card = wrap.parentElement;
    const cw = getComputedStyle(wrap);
    const cc = getComputedStyle(card);
    return { overflow: cw.overflow, radius: cw.borderRadius, clip: cw.clipPath, cardRadius: cc.borderTopLeftRadius };
  })()`);
  check('frost stays clipped to the card radius', frostClip.overflow === 'hidden' && frostClip.radius !== '0px' && frostClip.clip !== 'none', JSON.stringify(frostClip));

  await s.eval(`(() => {
    const p = document.querySelector('.st-st-settings');
    const r = [...p.querySelectorAll('input[type=range]')][1];
    r.value = '36';
    r.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await sleep(200);
  const r3 = await st();
  check('the radius slider in the popover applies live', r3.cornerRadius === 36, String(r3.cornerRadius));

  await s.eval(`(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return true; })()`);
  await sleep(150);
  const closed = await s.eval(`document.querySelectorAll('.st-st-settings').length`);
  check('Escape closes the popover', closed === 0, `panels=${closed}`);

  const overlay = await s.eval(`(() => { const c = document.querySelector('.st-st-card canvas'); return c ? [c.width, c.height] : null; })()`);
  check('card overlay canvas exists', !!overlay && overlay[0] > 100, JSON.stringify(overlay));

  await s.eval('(window.fx.destroy(), true)');
  await sleep(100);
  const left = await s.eval(`document.querySelectorAll('.st-st-sky, .st-st-card, .st-st-hide, .st-st-ridge-hit').length`);
  check('destroy() cleans up DOM', left === 0, `left=${left}`);

  check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('script completed', false, e.message);
} finally {
  if (cdp) cdp.close();
  proc.kill();
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch {}
}

console.log(results.join('\n'));
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);

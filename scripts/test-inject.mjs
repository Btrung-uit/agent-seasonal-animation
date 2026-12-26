#!/usr/bin/env node
// End-to-end check of adapters/cdp-inject.mjs against a bare host page in headless Edge/Chrome.
// Usage: node scripts/test-inject.mjs [--browser <path>] [--out docs/screenshots]

import { spawn, spawnSync } from 'node:child_process';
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

const outDir = path.resolve(root, opt('out', 'docs/screenshots'));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'st-inject-'));
const page = pathToFileURL(path.join(root, 'demo', 'host-test.html')).href;
const proc = spawn(
  browserPath,
  ['--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1100,620', '--disable-gpu', '--no-sandbox', page],
  { stdio: 'ignore' },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function endpoint() {
  const file = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 120; i++) {
    if (fs.existsSync(file)) {
      const [p, wsPath] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
      if (p && wsPath) return `ws://127.0.0.1:${p}${wsPath}`;
    }
    await sleep(150);
  }
  throw new Error('browser did not expose a DevTools endpoint');
}

function runInjector(extra) {
  const res = spawnSync(
    process.execPath,
    [path.join(root, 'adapters', 'cdp-inject.mjs'), '--app', 'generic', '--user-data-dir', profile, '--page-match', page, '--attach', ...extra],
    { encoding: 'utf8' },
  );
  return { code: res.status, out: (res.stdout || '') + (res.stderr || '') };
}

let failed = 0;
const log = (ok, name, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};

let cdp;
try {
  cdp = await new Cdp(await endpoint()).connect();
  let fixture;
  for (let i = 0; i < 80 && !fixture; i++) {
    fixture = (await cdp.targets()).find((t) => t.type === 'page' && t.url === page);
    if (!fixture) await sleep(150);
  }
  if (!fixture) throw new Error('fixture page did not open');
  const session = await cdp.attach(fixture.targetId);
  for (let i = 0; i < 80 && !await session.eval(`!!document.querySelector('#composer')`); i++) await sleep(150);
  const before = await session.eval(
    `document.querySelectorAll('.st-st-sky').length`,
  );
  log(before === 0, 'host page starts without the effect', `layers=${before}`);

  const inject = runInjector(['--selector', '#composer', '--card', 'auto', '--season', 'winter']);
  log(inject.code === 0 && /mounted:winter/.test(inject.out), 'injector mounts the effect', inject.out.trim().split('\n')[0]);

  await session.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 620, deviceScaleFactor: 2, mobile: false });
  await sleep(400);
  await session.eval('(window.__seasonalTouches.fx.warmup(10), true)');
  await sleep(300);
  const state = await session.eval('window.__seasonalTouches.fx.state');
  log(state.season === 'winter' && state.particles > 5, 'effect is live after injection', JSON.stringify(state));

  fs.mkdirSync(outDir, { recursive: true });
  const shot = path.join(outDir, 'injected-host.png');
  await session.screenshot(shot);
  console.log(`      screenshot -> ${path.relative(root, shot)}`);

  const again = runInjector(['--selector', '#composer', '--card', 'auto']);
  const layers = await session.eval(`document.querySelectorAll('.st-st-sky').length`);
  log(layers === 1, 're-injection is idempotent', `layers=${layers}`);

  const uninject = runInjector(['--selector', '#composer', '--uninject']);
  const after = await session.eval(`document.querySelectorAll('.st-st-sky, .st-st-card, .st-st-hide').length`);
  const leftovers = after ? await session.eval(`[...document.querySelectorAll('.st-st-sky, .st-st-card, .st-st-hide, .st-st-ridge-hit, .st-st-chip')].map(e => e.className).join(', ')`) : '';
  log(/uninjected/.test(uninject.out) && after === 0, 'uninject removes everything', `left=${after} ${leftovers} | ${uninject.out.trim().split('\n')[0]}`);
} catch (e) {
  log(false, 'script completed', e.message);
} finally {
  if (cdp) cdp.close();
  proc.kill();
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch {}
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);

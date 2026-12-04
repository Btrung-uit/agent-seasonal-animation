#!/usr/bin/env node
// Render the demo in headless Edge/Chrome and save screenshots.
// Usage:
//   node scripts/shot.mjs                      # default scenario set -> docs/screenshots
//   node scripts/shot.mjs --only winter-dark   # one scenario
//   node scripts/shot.mjs --out some/dir --query "season=spring&warm=6" --name my-shot
// Requires Node >= 22 (global WebSocket) and a Chromium browser; no npm packages.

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
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ].find((p) => p && fs.existsSync(p));

if (!browserPath) {
  console.error('No Chromium browser found. Pass --browser <path>.');
  process.exit(2);
}

const outDir = path.resolve(root, opt('out', 'docs/screenshots'));
const only = opt('only', '');
const customQuery = opt('query', '');
const customName = opt('name', 'custom');
const width = Number(opt('width', 1440));
const height = Number(opt('height', 900));
const scale = Number(opt('scale', 2));
const settle = Number(opt('settle', 1400));

const scenarios = [
  { name: 'winter-dark', query: 'season=winter&warm=12&persist=0' },
  { name: 'winter-dark-hover', query: 'season=winter&warm=12&persist=0', hover: true },
  { name: 'winter-light', query: 'season=winter&warm=12&persist=0&theme=light' },
  { name: 'winter-typing', query: 'season=winter&warm=12&persist=0&text=Hello%20world%20%E2%80%94%20typing%20melts%20the%20frost' },
  { name: 'spring-dark', query: 'season=spring&warm=14&persist=0' },
  { name: 'summer-dark', query: 'season=summer&warm=14&persist=0' },
  { name: 'autumn-dark', query: 'season=autumn&warm=14&persist=0' },
  { name: 'autumn-light', query: 'season=autumn&warm=14&persist=0&theme=light' },
];
if (customQuery) scenarios.push({ name: customName, query: customQuery });

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'st-shots-'));
const proc = spawn(
  browserPath,
  [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`,
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-gpu',
    // Headless render of a local file only; required when this script runs inside a sandbox.
    '--no-sandbox',
    'about:blank',
  ],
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

const errors = [];
let cdp;
try {
  cdp = await new Cdp(await endpoint()).connect();
  const targets = await cdp.targets();
  const page = targets.find((t) => t.type === 'page');
  const s = await cdp.attach(page.targetId);
  await s.send('Page.enable');
  await s.send('Runtime.enable');
  await s.send('Log.enable');
  cdp.on('Runtime.exceptionThrown', (p) => {
    const d = p.exceptionDetails || {};
    const where = d.stackTrace?.callFrames?.slice(0, 4).map((f) => `${f.functionName || '(anon)'}@${f.url.split('/').pop()}:${f.lineNumber + 1}`).join(' < ');
    errors.push(`${d.exception?.description || d.text || 'exception'}${where ? `\n      at ${where}` : ''}`);
  });
  cdp.on('Log.entryAdded', (p) => {
    if (p.entry.level === 'error') errors.push(`${p.entry.text} ${p.entry.url || ''}`);
  });
  await s.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });

  fs.mkdirSync(outDir, { recursive: true });
  const base = pathToFileURL(path.join(root, 'demo', 'index.html')).href;

  for (const sc of scenarios) {
    if (only && sc.name !== only) continue;
    const url = `${base}?${sc.query}`;
    await s.send('Page.navigate', { url });
    await sleep(settle);
    if (sc.hover) {
      const r = await s.eval(`(() => { const b = document.querySelector('#antigravity').getBoundingClientRect(); return { x: b.left + b.width * 0.72, y: b.top - 40 }; })()`);
      await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y, button: 'none', buttons: 0 });
      await sleep(500);
    }
    const state = await s.eval('window.fx ? window.fx.state : null');
    const full = path.join(outDir, `${sc.name}.png`);
    await s.screenshot(full);
    const rect = await s.eval(`(() => { const b = document.querySelector('#antigravity').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
    const clip = {
      x: Math.max(0, rect.x - 40),
      y: Math.max(0, rect.y - 130),
      width: Math.min(width - Math.max(0, rect.x - 40), rect.w + 80),
      height: rect.h + 170,
      scale: 1,
    };
    const { data } = await s.send('Page.captureScreenshot', { format: 'png', clip });
    fs.writeFileSync(path.join(outDir, `${sc.name}-composer.png`), Buffer.from(data, 'base64'));
    console.log(`${sc.name.padEnd(20)} ${JSON.stringify(state)}`);
  }
  if (errors.length) {
    console.log('\nconsole errors:');
    for (const e of [...new Set(errors)].slice(0, 20)) console.log('  ' + e);
  } else {
    console.log('\nno console errors');
  }
} finally {
  if (cdp) cdp.close();
  proc.kill();
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch {}
}

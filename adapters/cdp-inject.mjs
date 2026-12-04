#!/usr/bin/env node
/**
 * Inject Seasonal Touches into a running Chromium/Electron agent client over the
 * DevTools protocol. Nothing is written into the host app's files: the effect is
 * mounted at runtime and disappears when the app restarts (or with --uninject).
 *
 *   node adapters/cdp-inject.mjs --app antigravity --attach
 *   node adapters/cdp-inject.mjs --app codex --launch          # needs Codex fully quit first
 *   node adapters/cdp-inject.mjs --app antigravity --attach --season spring --persist
 *   node adapters/cdp-inject.mjs --app antigravity --attach --uninject
 *   node adapters/cdp-inject.mjs --exe "C:\path\App.exe" --user-data-dir "%APPDATA%\App" \
 *        --selector "#composer" --card auto --launch
 *
 * Flags: --attach | --launch | --port <n> | --user-data-dir <dir> | --exe <path>
 *        --selector <css> | --card <css|auto> | --input <css> | --page-match <substr>
 *        --season auto|winter|spring|summer|autumn | --theme auto|dark|light
 *        --above <px> | --intensity <n> | --no-hide-button | --no-menu | --no-overlay
 *        --persist | --uninject | --dry-run | --list
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Cdp } from '../tools/cdp.mjs';
import { PRESETS, resolvePreset } from './presets.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const bundlePath = path.resolve(here, '..', 'dist', 'seasonal-touches.iife.js');
const args = process.argv.slice(2);
const has = (name) => args.includes(`--${name}`);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};

if (has('list')) {
  for (const [name, p] of Object.entries(PRESETS)) {
    console.log(`${name.padEnd(12)} ${p.label}`);
    console.log(`             target: ${p.target}`);
    console.log(`             ${p.verified}`);
  }
  process.exit(0);
}

const appName = opt('app', 'generic');
const preset = resolvePreset(appName);
const userDataDir = opt('user-data-dir', preset.userDataDir);
const exe = opt('exe', preset.exe.find((p) => p && fs.existsSync(p)) || preset.exe[0] || '');
const port = opt('port', '');
const mode = has('launch') ? 'launch' : 'attach';
const dryRun = has('dry-run');

const options = {
  season: opt('season', 'auto'),
  theme: opt('theme', 'auto'),
  intensity: Number(opt('intensity', 1)),
  above: Number(opt('above', preset.options.above)),
  sidePad: Number(opt('sidePad', preset.options.sidePad)),
  hideButton: !has('no-hide-button'),
  contextMenu: !has('no-menu'),
  overlay: !has('no-overlay'),
  storageKey: 'seasonal-touches.injected.hidden',
};

const config = {
  app: appName,
  target: opt('selector', preset.target),
  card: opt('card', preset.card),
  input: opt('input', preset.input),
  suppressCss: opt('suppress-css', preset.suppressCss),
  options,
};

const bootstrap = `(() => {
  const CFG = ${JSON.stringify(config)};
  const ST = window.SeasonalTouches;
  if (!ST) return 'no-bundle';
  const KEY = 'seasonal-touches.injected.disabled';
  const UNINJECT = ${JSON.stringify(has('uninject'))};
  const S = (window.__seasonalTouches = window.__seasonalTouches || { fx: null, target: null });
  S.config = CFG;
  if (S.stop) S.stop();
  let timer = 0;
  let interval = 0;
  let mo = null;
  let stopped = false;
  S.stop = () => {
    stopped = true;
    if (mo) mo.disconnect();
    mo = null;
    clearInterval(interval);
    clearTimeout(timer);
    interval = 0;
    timer = 0;
  };
  if (CFG.suppressCss && !document.getElementById('st-native-suppress')) {
    const st = document.createElement('style');
    st.id = 'st-native-suppress';
    st.textContent = CFG.suppressCss;
    (document.head || document.documentElement).appendChild(st);
  }
  const find = () => { try { return document.querySelector(CFG.target); } catch { return null; } };
  S.mount = () => {
    if (stopped) return false;
    const el = find();
    if (!el) return false;
    if (S.fx && S.target === el && el.isConnected) return true;
    if (S.fx) { try { S.fx.destroy(); } catch {} }
    S.fx = ST.mount(el, Object.assign({ card: CFG.card, input: CFG.input }, CFG.options));
    S.target = el;
    return true;
  };
  S.unmount = () => {
    if (S.fx) { try { S.fx.destroy(); } catch {} }
    S.fx = null;
    S.target = null;
    const st = document.getElementById('st-native-suppress');
    if (st) st.remove();
  };
  try { localStorage.setItem(KEY, UNINJECT ? '1' : '0'); } catch {}
  if (UNINJECT) { S.unmount(); S.stop(); return 'uninjected'; }
  try { if (localStorage.getItem(KEY) === '1') return 'disabled'; } catch {}
  S.mount();
  const schedule = () => { if (!timer) timer = setTimeout(() => { timer = 0; S.mount(); }, 250); };
  mo = new MutationObserver(schedule);
  mo.observe(document.documentElement, { childList: true, subtree: true });
  interval = setInterval(() => { if (!S.fx || !S.target || !S.target.isConnected) S.mount(); }, 1500);
  return S.fx ? 'mounted:' + S.fx.state.season : 'waiting-for-target';
})()`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForEndpoint() {
  const file = userDataDir ? path.join(userDataDir, 'DevToolsActivePort') : '';
  for (let i = 0; i < 200; i++) {
    if (file && fs.existsSync(file)) {
      const [p, wsPath] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
      if (p && wsPath) return `ws://127.0.0.1:${p}${wsPath}`;
    }
    await sleep(150);
  }
  throw new Error(`no DevTools endpoint found${file ? ` (${file})` : ''}`);
}

async function endpoint() {
  if (port) return `ws://127.0.0.1:${port}/devtools/browser`;
  return waitForEndpoint();
}

if (dryRun) {
  console.log('dry run — nothing will be launched or injected');
  console.log(JSON.stringify({ mode, exe, userDataDir, config }, null, 2));
  process.exit(0);
}

if (mode === 'launch') {
  if (!exe) {
    console.error('No executable for this preset. Pass --exe <path>.');
    process.exit(2);
  }
  console.log(`launching ${exe} with --remote-debugging-port=${port || 0}`);
  const child = spawn(exe, [`--remote-debugging-port=${port || 0}`], { detached: true, stdio: 'ignore' });
  child.unref();
  await sleep(1500);
}

const bundle = fs.readFileSync(bundlePath, 'utf8');
const cdp = await new Cdp(await endpoint()).connect();
let injected = 0;
try {
  const targets = (await cdp.targets()).filter((t) => t.type === 'page' && !t.url.startsWith('devtools://'));
  const match = opt('page-match', preset.pageMatch);
  const pages = match ? targets.filter((t) => t.url.includes(match)) : targets;
  if (!pages.length) {
    console.error(`no page target matched${match ? ` "${match}"` : ''}. Targets:`);
    for (const t of targets) console.error(`  ${t.type} ${t.url.slice(0, 120)}`);
    process.exitCode = 1;
  }
  for (const page of pages) {
    const s = await cdp.attach(page.targetId);
    await s.send('Runtime.enable');
    if (has('persist')) {
      await s.send('Page.enable');
      await s.send('Page.addScriptToEvaluateOnNewDocument', { source: `${bundle}\n${bootstrap}` });
    }
    await s.eval(bundle);
    const result = await s.eval(bootstrap);
    injected += 1;
    console.log(`${result.padEnd(22)} ${page.url.slice(0, 90)}`);
    if (result.startsWith('mounted')) {
      const state = await s.eval('window.__seasonalTouches.fx.state');
      console.log(`  ${JSON.stringify(state)}`);
    } else if (result === 'waiting-for-target') {
      console.log(`  target "${config.target}" not in the DOM yet; it will mount as soon as it appears.`);
    }
  }
} finally {
  cdp.close();
}

console.log(`\n${injected} page(s) processed. The effect lives until the app restarts.`);
console.log('Re-run with --uninject to remove it, or --persist to survive page reloads.');

#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { Cdp } from '../../tools/cdp.mjs';
import { installCodexEffects } from './renderer.mjs';
import { installSnowScene } from './snow-scene.mjs';
import { createSnowWorld } from './snow-world.mjs';

const args = process.argv.slice(2);
const has = (name) => args.includes(`--${name}`);
const option = (name) => args[args.indexOf(`--${name}`) + 1];
const get = (name, fallback) => has(name) ? option(name) : fallback;
const mode = args[0] || 'attach';
if (!['attach', 'launch', 'watch', 'remove', 'status'].includes(mode) || has('help')) {
  console.log('Usage: npm run codex -- <launch|attach|watch|remove|status> [--season winter|spring|summer|autumn|auto] [--theme dark|light|auto] [--intensity 0.3..3]');
  process.exit(mode === '--help' || has('help') ? 0 : 1);
}
const settings = {};
for (const [name, values] of [['season', ['auto', 'winter', 'spring', 'summer', 'autumn']], ['theme', ['auto', 'dark', 'light']]]) {
  if (has(name)) {
    if (!values.includes(option(name))) throw new Error(`Invalid ${name}`);
    settings[name] = option(name);
  }
}
if (has('intensity')) {
  settings.intensity = Number(option('intensity'));
  if (!(settings.intensity >= 0.3 && settings.intensity <= 3)) throw new Error('Intensity must be between 0.3 and 3');
}
const profiles = has('user-data-dir') ? [option('user-data-dir')] : ['Codex', 'chatgpt-desktop'].map((name) => path.join(process.env.APPDATA || '', 'Codex', 'web', name));
const bundle = await fs.readFile(new URL('../../dist/seasonal-touches.iife.js', import.meta.url), 'utf8');

async function connectProfile(profile) {
  const [port, wsPath] = (await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).trim().split(/\r?\n/);
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535 || !/^\/devtools\/browser\/[\w-]+$/.test(wsPath || '')) {
    throw new Error('Invalid DevTools endpoint');
  }
  const base = `http://127.0.0.1:${port}`;
  const version = await fetch(`${base}/json/version`, { signal: AbortSignal.timeout(2000), redirect: 'error' });
  const info = await version.json();
  if (new URL(info.webSocketDebuggerUrl).pathname !== wsPath) throw new Error('Stale DevTools endpoint');
  return new Cdp(`ws://127.0.0.1:${port}${wsPath}`).connect();
}

async function connect() {
  for (const profile of profiles) {
    try { return await connectProfile(profile); } catch { /* missing or stale endpoint */ }
  }
  throw new Error('No active Codex DevTools endpoint');
}

let cdp;
try { cdp = await connect(); } catch { /* Codex may not have debugging enabled */ }
if (!cdp && mode === 'launch') {
  const exe = get('exe', path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'chatgpt-desktop.exe'));
  const child = spawn(exe, ['--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', `--user-data-dir=${profiles[0]}`], { detached: true, stdio: 'ignore' });
  child.on('error', (e) => console.error(`Launch failed: ${e.message}`));
  child.unref();
  for (let i = 0; i < 30 && !cdp; i++) {
    await delay(1000);
    try { cdp = await connect(); } catch { /* wait for the renderer */ }
  }
}
if (!cdp) {
  console.error('Codex debugging endpoint unavailable. Fully exit Codex, then run npm run codex -- launch from a separate terminal.');
  process.exit(1);
}

const watch = mode === 'launch' || mode === 'watch';
const seen = new Set();
const sessions = new Map();
let running = true;
let enabledThisRun = false;
process.on('SIGINT', () => { running = false; });
process.on('SIGTERM', () => { running = false; });

async function scan() {
  const pages = (await cdp.targets()).filter((t) => t.type === 'page' && !t.url.startsWith('devtools://'));
  const ids = new Set(pages.map((page) => page.targetId));
  for (const id of sessions.keys()) if (!ids.has(id)) { sessions.delete(id); seen.delete(id); }
  let count = 0;
  for (const page of pages) {
    try {
      const session = sessions.get(page.targetId) || await cdp.attach(page.targetId);
      sessions.set(page.targetId, session);
      // Read only the marker and controller status, never composer content.
      const probe = await session.eval(`(() => { let disabled = false; try { disabled = localStorage.getItem('codex-seasonal-touches.disabled') === '1'; } catch {} return { composer: !!document.querySelector('[data-codex-composer-root]'), status: window.__codexSeasonalTouches?.status ?? null, disabled }; })()`);
      if (!probe.composer && !probe.status) continue;
      count++;
      if (mode === 'status') { console.log(`Composer detected; effect: ${probe.status || (probe.disabled ? 'disabled' : 'not installed')}`); continue; }
      if (mode === 'remove') {
        await session.eval(`(() => { try { localStorage.setItem('codex-seasonal-touches.disabled', '1'); } catch {} window.__codexSeasonalTouches?.destroy(true); return true; })()`);
        console.log('Seasonal Touches removed.');
        continue;
      }
      const enable = !enabledThisRun && !has('respect-disabled');
      if (!enable && (probe.disabled || (probe.status && seen.has(page.targetId)))) continue;
      await session.eval(bundle);
      const result = await session.eval(`(${installCodexEffects.toString()})(${JSON.stringify({ enable, settings: enable ? settings : {} })}, (${installSnowScene.toString()}), (${createSnowWorld.toString()}))`);
      enabledThisRun = true;
      seen.add(page.targetId);
      console.log(`Seasonal Touches: ${result}`);
    } catch (error) {
      sessions.delete(page.targetId);
      console.error(`Could not inspect renderer: ${error.message}`);
    }
  }
  return count;
}

try {
  do {
    const count = await scan();
    if (!watch && !count) { console.error('No Codex composer detected. Open a chat and try again.'); process.exitCode = 1; }
    if (watch && running) await delay(1500);
  } while (watch && running);
} catch (error) {
  if (running) { console.error(error.message); process.exitCode = 1; }
} finally {
  cdp.close();
}

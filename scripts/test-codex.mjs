#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { Cdp, resolveEndpoint } from '../tools/cdp.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = [process.env.EDGE_PATH, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/chromium', '/usr/bin/google-chrome'].find((p) => p && fs.existsSync(p));
if (!browser) throw new Error('Set EDGE_PATH to a Chromium browser executable');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'st-codex-'));
const fixture = pathToFileURL(path.join(root, 'demo', 'host-test.html')).href;
const proc = spawn(browser, ['--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--disable-gpu', fixture], { stdio: 'ignore' });
const cli = (...args) => {
  const result = spawnSync(process.execPath, [path.join(root, 'adapters/codex/cli.mjs'), ...args, '--user-data-dir', profile], { encoding: 'utf8', timeout: 10000 });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout;
};
let cdp;
let watcher;
try {
  for (let i = 0; i < 80 && !fs.existsSync(path.join(profile, 'DevToolsActivePort')); i++) await delay(150);
  cdp = await new Cdp(await resolveEndpoint({ userDataDir: profile })).connect();
  let host;
  for (let i = 0; i < 80 && !host; i++) {
    host = (await cdp.targets()).find((t) => t.type === 'page' && t.url === fixture);
    if (!host) await delay(150);
  }
  assert.ok(host, 'fixture page did not open');
  const session = await cdp.attach(host.targetId);
  for (let i = 0; i < 80 && !await session.eval(`!!document.querySelector('#composer')`); i++) await delay(150);
  await session.eval(`(() => { const card = document.querySelector('#composer'); card.parentElement.setAttribute('data-codex-composer-root', ''); card.setAttribute('data-codex-composer-root', ''); card.style.overflow = 'auto'; return true; })()`);
  const unrelated = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const other = await cdp.attach(unrelated.targetId);
  const layers = () => session.eval(`document.querySelectorAll('.st-st-sky').length`);
  assert.match(cli('attach', '--season', 'winter'), /mounted/);
  assert.equal(await layers(), 1);
  assert.equal(await other.eval('typeof window.SeasonalTouches'), 'undefined');
  await cdp.send('Target.activateTarget', { targetId: host.targetId });
  console.log('PASS: only marked composer pages get the engine');

  const state = () => session.eval('window.__codexSeasonalTouches.state');
  const sceneState = () => session.eval('window.__codexSeasonalTouches.seasonalState');
  assert.equal((await state()).season, 'winter');
  assert.equal((await state()).theme, 'dark');
  assert.equal((await state()).effectiveRadius[0], 24);
  assert.equal(await session.eval(`document.querySelector('.st-st-sky').parentElement === document.querySelector('#composer').parentElement`), true);
  assert.equal(await session.eval(`document.querySelector('.st-st-card').parentElement === document.querySelector('#composer')`), true);
  assert.equal(await session.eval(`getComputedStyle(document.querySelector('#composer')).overflowY`), 'auto');
  assert.match(cli('status'), /mounted/);
  cli('attach');
  assert.equal(await layers(), 1);
  console.log('PASS: nested composer roots mount a single effect with correct radius');

  await session.eval(`(() => { const editor = document.querySelector('[contenteditable]'); editor.textContent = 'test message'; editor.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  assert.equal((await state()).textLength, 12);
  await session.eval(`(() => { const old = document.querySelector('#composer'); const replacement = old.cloneNode(true); replacement.querySelectorAll('[class^="st-st-"]').forEach(el => el.remove()); old.replaceWith(replacement); return true; })()`);
  for (let i = 0; i < 20 && !await session.eval(`document.querySelector('.st-st-card')?.parentElement === document.querySelector('#composer')`); i++) await delay(150);
  assert.equal(await session.eval(`document.querySelector('.st-st-card')?.parentElement === document.querySelector('#composer')`), true);
  assert.equal(await layers(), 1);
  assert.equal((await state()).textLength, 12);
  console.log('PASS: text interaction and composer replacement');

  await session.eval(`(() => { document.querySelector('.st-st-hide').click(); return true; })()`);
  assert.equal((await state()).hidden, true);
  await session.eval(`(() => { document.querySelector('.st-st-chip').click(); return true; })()`);
  assert.equal((await state()).hidden, false);
  await session.eval(`(() => { document.querySelector('.st-st-gear').click(); return true; })()`);
  assert.match(await session.eval(`document.querySelector('.st-st-settings').textContent`), /Season.*Intensity/);
  await session.eval(`(() => { [...document.querySelectorAll('.st-st-settings button')].find(b => b.textContent === 'Spring').click(); return true; })()`);
  assert.equal((await state()).season, 'spring');
  cli('attach');
  assert.equal((await state()).season, 'spring');
  await session.eval(`(() => { document.querySelector('.st-st-gear').click(); const panel = document.querySelector('.st-st-settings'); [...panel.querySelectorAll('button')].find(b => b.textContent === 'Auto').click(); return true; })()`);
  assert.equal(await session.eval(`JSON.parse(localStorage.getItem('codex-seasonal-touches.settings')).season`), 'auto');
  await session.eval(`document.querySelector('.st-st-settings [aria-label="Close settings"]').click()`);
  assert.equal(await session.eval(`!!document.querySelector('.st-st-settings')`), false);
  console.log('PASS: hide, restore, English settings and preferences');

  for (const season of ['spring', 'summer', 'autumn', 'winter']) {
    cli('attach', '--season', season);
    for (let i = 0; i < 40 && !(await sceneState())?.particles; i++) await delay(100);
    const scene = await sceneState();
    assert.equal(scene.season, season);
    assert.ok(scene.particles > 0);
    assert.equal(await session.eval(`(() => { const c=document.querySelector('.st-codex-seasonal'); return c.clientWidth===innerWidth && c.clientHeight===innerHeight && getComputedStyle(c).pointerEvents==='none'; })()`), true);
    assert.equal(await session.eval(`getComputedStyle(document.querySelector('.st-st-sky canvas')).visibility`), 'hidden');
  }
  const beforeClear = await sceneState();
  await session.eval(`(() => { const card=document.querySelector('#composer'),r=card.getBoundingClientRect(); let received=false; card.addEventListener('pointerdown',()=>{received=true},{once:true}); const event=new PointerEvent('pointerdown',{pointerId:99,button:0,buttons:1,clientX:r.left+60,clientY:r.top-2,bubbles:true,cancelable:true}); card.dispatchEvent(event); window.dispatchEvent(new PointerEvent('pointermove',{pointerId:99,buttons:1,clientX:r.right-60,clientY:r.top-2,bubbles:true})); window.dispatchEvent(new PointerEvent('pointerup',{pointerId:99,button:0,buttons:0,bubbles:true})); return received&&!event.defaultPrevented; })()`).then(result=>assert.equal(result,true));
  const afterClear = await sceneState();
  assert.ok(afterClear.ridgeTotal < beforeClear.ridgeTotal);
  assert.ok(afterClear.cleared > beforeClear.cleared);
  console.log('PASS: full-viewport canvas in all seasons and mouse clearing passes through to host');

  cli('remove');
  assert.equal(await layers(), 0);
  assert.equal(await session.eval(`document.querySelectorAll('.st-codex-seasonal').length`), 0);
  assert.match(cli('status'), /disabled/);
  cli('attach', '--season', 'winter');
  assert.equal((await state()).season, 'winter');
  cli('remove');
  assert.equal(await layers(), 0);
  console.log('PASS: remove, explicit re-enable and clean teardown');

  watcher = spawn(process.execPath, [path.join(root, 'adapters/codex/cli.mjs'), 'watch', '--user-data-dir', profile], { stdio: 'ignore' });
  for (let i = 0; i < 30 && await layers() !== 1; i++) await delay(200);
  assert.equal(await layers(), 1);
  await session.send('Page.reload');
  await delay(500);
  await session.eval(`document.querySelector('#composer').setAttribute('data-codex-composer-root', '')`);
  for (let i = 0; i < 30 && await layers() !== 1; i++) await delay(200);
  assert.equal(await layers(), 1);
  cli('remove');
  await delay(2000);
  assert.equal(await layers(), 0);
  console.log('PASS: watcher restores after reload and respects removal');
} finally {
  watcher?.kill();
  cdp?.close();
  proc.kill();
  await delay(500);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* browser still exiting */ }
}

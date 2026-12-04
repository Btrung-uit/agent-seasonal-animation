#!/usr/bin/env node
// Read-only: check that a preset's selectors resolve in a running app.
// Usage: node tools/verify-preset.mjs --app antigravity [--user-data-dir <dir>] [--port <n>]
// Nothing is injected; it only queries the DOM.

import { Cdp, resolveEndpoint } from './cdp.mjs';
import { resolvePreset } from '../adapters/presets.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const preset = resolvePreset(opt('app', 'generic'));
const port = opt('port', '');
const userDataDir = opt('user-data-dir', preset.userDataDir);
const match = opt('page-match', preset.pageMatch);

const cdp = await new Cdp(await resolveEndpoint({ port, userDataDir })).connect();
try {
  const targets = (await cdp.targets()).filter((t) => t.type === 'page');
  const pages = match ? targets.filter((t) => t.url.includes(match)) : targets;
  if (!pages.length) throw new Error(`no page target${match ? ` matching "${match}"` : ''}`);
  const probe = `(() => {
    const q = (sel) => {
      if (!sel) return null;
      const list = [...document.querySelectorAll(sel)];
      return { count: list.length, rects: list.slice(0, 3).map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; }) };
    };
    const suppress = ${JSON.stringify(preset.suppressCss || '')};
    const suppressSelectors = suppress ? suppress.split('}').map((x) => x.split('{')[0].trim()).filter(Boolean) : [];
    const anchor = document.querySelector(${JSON.stringify(preset.card === 'auto' ? preset.target : preset.card)}) || document.querySelector(${JSON.stringify(preset.target)});
    const chain = [];
    let n = anchor;
    while (n && chain.length < 6) {
      chain.push({ tag: n.tagName.toLowerCase(), id: n.id || null, cls: typeof n.className === 'string' ? n.className : null, radius: getComputedStyle(n).borderTopLeftRadius });
      n = n.parentElement;
    }
    return {
      url: location.href,
      viewport: [innerWidth, innerHeight],
      target: q(${JSON.stringify(preset.target)}),
      card: q(${JSON.stringify(preset.card === 'auto' ? '' : preset.card)}),
      input: q(${JSON.stringify(preset.input || '')}),
      native: suppressSelectors.map((sel) => ({ sel, ...q(sel) })),
      chain,
    };
  })()`;

  console.log(`${preset.label}`);
  let ok = false;
  for (const page of pages) {
    const s = await cdp.attach(page.targetId);
    const result = await s.eval(probe);
    const hit = result.target && result.target.count > 0;
    ok = ok || hit;
    console.log(`\n  page      ${result.url.slice(0, 110)}  ${hit ? '← target found' : ''}`);
    console.log(`  viewport  ${result.viewport.join(' x ')}`);
    for (const key of ['target', 'card', 'input']) {
      const v = result[key];
      console.log(`  ${key.padEnd(9)} ${v ? `${v.count} match(es) ${JSON.stringify(v.rects)}` : '(not applicable)'}`);
    }
    for (const n of result.native) console.log(`  native    ${n.sel} -> ${n.count}`);
    if (result.chain.length) {
      console.log('  ancestors of the card (use these to build a selector):');
      for (const c of result.chain) console.log(`    ${c.tag}${c.id ? `[id="${c.id}"]` : ''}${c.cls ? '.' + c.cls.trim().split(/\s+/).join('.') : ''}  radius=${c.radius}`);
    }
  }
  console.log(ok ? '\nOK: target selector resolves on at least one page.' : '\nFAIL: target selector does not resolve in this app.');
  process.exitCode = ok ? 0 : 1;
} finally {
  cdp.close();
}

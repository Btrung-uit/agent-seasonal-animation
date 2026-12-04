#!/usr/bin/env node
// Read-only DOM probe for a running Chromium/Electron app (Antigravity, Codex Desktop, ...).
// Usage:
//   node tools/inspect-host.mjs --user-data-dir "%APPDATA%\Antigravity" [--match <url-substr>] [--probe <name>]
//   node tools/inspect-host.mjs --port 9150 --probe snow
// Probes: targets | snow | composer | scripts | all

import { Cdp, resolveEndpoint } from './cdp.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const probe = opt('probe', 'targets');
const match = opt('match', '');
const port = opt('port', '');
const userDataDir = opt('user-data-dir', '');

const PROBES = {
  snow: `(() => {
    const kw = /snow|seasonal|frost|winter|holiday|flake/i;
    const out = [];
    for (const el of document.querySelectorAll('*')) {
      const cls = typeof el.className === 'string' ? el.className : (el.className && el.className.baseVal) || '';
      const attrs = [...el.attributes].map(a => a.name + '=' + a.value).join(' ');
      const hit = kw.test(cls) || kw.test(el.id || '') || kw.test(attrs);
      const txt = (el.childElementCount === 0 ? (el.textContent || '').trim() : '');
      const textHit = txt.length > 0 && txt.length < 40 && /snow|seasonal|frost|winter/i.test(txt);
      if (hit || textHit) {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        out.push({
          tag: el.tagName.toLowerCase(),
          id: el.id || undefined,
          cls: String(cls).slice(0, 200) || undefined,
          attrs: attrs.slice(0, 300),
          text: txt.slice(0, 60) || undefined,
          rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
          pos: cs.position, z: cs.zIndex, pe: cs.pointerEvents, op: cs.opacity, disp: cs.display,
          html: el.outerHTML.slice(0, 400),
          parents: (() => { const p = []; let n = el.parentElement, i = 0; while (n && i < 6) { p.push(n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\\s+/).slice(0,3).join('.') : '')); n = n.parentElement; i++; } return p; })(),
        });
      }
    }
    return { url: location.href, title: document.title, count: out.length, items: out.slice(0, 60) };
  })()`,

  composer: `(() => {
    const cands = [...document.querySelectorAll('textarea, [contenteditable="true"], [contenteditable=""], [role="textbox"], [data-composer-input], input[type="text"]')];
    const desc = (el) => {
      const r = el.getBoundingClientRect();
      const path = [];
      let n = el;
      while (n && n !== document.documentElement && path.length < 12) {
        let seg = n.tagName.toLowerCase();
        if (n.id) seg += '#' + n.id;
        const cls = typeof n.className === 'string' ? n.className.trim().split(/\\s+/).filter(Boolean).slice(0, 3) : [];
        if (cls.length) seg += '.' + cls.join('.');
        path.push(seg);
        n = n.parentElement;
      }
      const cs = getComputedStyle(el);
      return {
        path: path.join(' < '),
        rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
        radius: cs.borderRadius,
        bg: cs.backgroundColor,
        border: cs.border,
        attrs: [...el.attributes].map(a => a.name + '=' + a.value.slice(0, 80)).join(' ').slice(0, 400),
        placeholder: el.getAttribute('data-placeholder') || el.getAttribute('placeholder') || undefined,
        visible: r.width > 40 && r.height > 10,
      };
    };
    const vis = cands.filter(el => { const r = el.getBoundingClientRect(); return r.width > 40 && r.height > 10; });
    return {
      url: location.href,
      viewport: [innerWidth, innerHeight],
      dpr: devicePixelRatio,
      theme: { html: document.documentElement.getAttribute('data-theme'), body: document.body.className.slice(0, 120), colorScheme: getComputedStyle(document.documentElement).colorScheme, bg: getComputedStyle(document.body).backgroundColor },
      candidates: vis.map(desc).slice(0, 20),
    };
  })()`,

  scripts: `(() => {
    const scripts = [...document.querySelectorAll('script[src]')].map(s => s.src);
    const links = [...document.querySelectorAll('link[rel="stylesheet"]')].map(l => l.href);
    const styles = [...document.querySelectorAll('style')].map(s => (s.textContent || '').length);
    const snowCss = [];
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of rules) {
        const t = rule.cssText || '';
        if (/snow|seasonal|frost/i.test(t)) snowCss.push({ href: sheet.href, text: t.slice(0, 600) });
      }
    }
    return { url: location.href, scripts: scripts.slice(0, 60), links: links.slice(0, 60), inlineStyleBytes: styles, snowCss: snowCss.slice(0, 40) };
  })()`,
};

const cdp = await new Cdp(await resolveEndpoint({ port, userDataDir })).connect();
try {
  const targets = await cdp.targets();
  if (probe === 'targets') {
    for (const t of targets) {
      console.log(`${t.type}\t${t.url.slice(0, 160)}\t${t.title.slice(0, 60)}`);
    }
  } else {
    const pages = targets.filter((t) => t.type === 'page');
    const page = pages.find((t) => (match ? t.url.includes(match) : true)) || pages[0];
    if (!page) throw new Error('no page target');
    const s = await cdp.attach(page.targetId);
    const names = probe === 'all' ? Object.keys(PROBES) : [probe];
    for (const name of names) {
      const value = await s.eval(PROBES[name]);
      console.log(`\n===== ${name} =====`);
      console.log(JSON.stringify(value, null, 2));
    }
  }
} finally {
  cdp.close();
}

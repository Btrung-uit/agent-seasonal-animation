#!/usr/bin/env node
// Read-only: locate the JS chunk(s) of a running Chromium/Electron app that contain a keyword,
// then dump a bounded region around each match for behavioural reference.
// Usage:
//   node tools/fetch-chunk.mjs --user-data-dir "%APPDATA%\Antigravity" --match 127.0.0.1:9152 \
//        --keyword holiday-snow --before 400 --after 9000 --out "$env:TEMP\ref"
// Nothing from the host app is written into the repo unless you point --out at it.

import fs from 'node:fs';
import path from 'node:path';
import { Cdp, resolveEndpoint } from './cdp.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const keyword = opt('keyword', 'holiday-snow');
const before = Number(opt('before', 400));
const after = Number(opt('after', 9000));
const outDir = opt('out', '');
const maxChunks = Number(opt('max-chunks', 6));
const port = opt('port', '');
const userDataDir = opt('user-data-dir', '');
const match = opt('match', '');

const cdp = await new Cdp(await resolveEndpoint({ port, userDataDir })).connect();
try {
  const targets = await cdp.targets();
  const pages = targets.filter((t) => t.type === 'page');
  const page = pages.find((t) => (match ? t.url.includes(match) : true)) || pages[0];
  const s = await cdp.attach(page.targetId);

  const result = await s.eval(`(async () => {
    const keyword = ${JSON.stringify(keyword)};
    const urls = [...document.querySelectorAll('script[src]')].map(x => x.src);
    const found = [];
    for (const url of urls) {
      let text;
      try { text = await (await fetch(url)).text(); } catch (e) { continue; }
      const idxs = [];
      let i = -1;
      while ((i = text.indexOf(keyword, i + 1)) !== -1 && idxs.length < 200) idxs.push(i);
      if (idxs.length) found.push({ url, length: text.length, hits: idxs.length, idxs, text });
    }
    return found;
  })()`);

  console.log(`scripts scanned; chunks containing "${keyword}": ${result.length}`);
  let n = 0;
  for (const chunk of result) {
    n += 1;
    console.log(`\n### ${chunk.url}\n    length=${chunk.length} hits=${chunk.hits} first=${chunk.idxs[0]}`);
    if (outDir) {
      fs.mkdirSync(outDir, { recursive: true });
      const file = path.join(outDir, `chunk-${n}.js`);
      fs.writeFileSync(file, chunk.text, 'utf8');
      console.log(`    saved -> ${file}`);
    }
    const first = chunk.idxs[0];
    const region = chunk.text.slice(Math.max(0, first - before), Math.min(chunk.text.length, first + after));
    console.log(`    --- region [${Math.max(0, first - before)} .. ${Math.min(chunk.text.length, first + after)}] ---`);
    console.log(region);
    if (n >= maxChunks) break;
  }
} finally {
  cdp.close();
}

#!/usr/bin/env node
// Read-only helper: print a density map of keyword hits in a large bundled JS file,
// and optionally dump a bounded region to stdout.
// Usage:
//   node tools/ref-locate.mjs <file> map  [regex]
//   node tools/ref-locate.mjs <file> slice <start> <end>
//   node tools/ref-locate.mjs <file> hits <regex> [ctx] [max] [start] [end]
import fs from 'node:fs';

const [file, mode = 'map', a, b, c, d, e] = process.argv.slice(2);
const text = fs.readFileSync(file, 'utf8');

if (mode === 'map') {
  const re = new RegExp(a || 'holiday|snow|frost|flake|ridge|icy|blizzard', 'gi');
  const buckets = new Map();
  let m;
  let total = 0;
  let min = Infinity;
  let max = -1;
  while ((m = re.exec(text))) {
    total += 1;
    if (m.index < min) min = m.index;
    if (m.index > max) max = m.index;
    const key = Math.floor(m.index / 2000);
    buckets.set(key, (buckets.get(key) || 0) + 1);
    if (m[0].length === 0) re.lastIndex += 1;
  }
  console.log(`length=${text.length} total=${total} min=${min} max=${max}`);
  const rows = [...buckets.entries()].filter(([, c]) => c >= 3).sort((x, y) => x[0] - y[0]);
  for (const [key, count] of rows) console.log(`${String(key * 2000).padStart(10)}  ${count}`);
} else if (mode === 'slice') {
  const start = Number(a);
  const end = Number(b);
  process.stdout.write(text.slice(start, end));
  console.log(`\n[slice ${start}..${end} of ${text.length}]`);
} else if (mode === 'hits') {
  const re = new RegExp(a, 'gi');
  const ctx = Number(b || 220);
  const max = Number(c || 25);
  const start = Number(d || 0);
  const end = Number(e || text.length);
  const seen = new Set();
  let n = 0;
  re.lastIndex = start;
  let m;
  while ((m = re.exec(text)) && m.index < end && n < max) {
    const s = Math.max(0, m.index - ctx);
    const t = Math.min(text.length, m.index + m[0].length + ctx);
    const snippet = text.slice(s, t).replace(/\s+/g, ' ');
    const key = snippet.slice(0, 120);
    if (!seen.has(key)) {
      seen.add(key);
      n += 1;
      console.log(`\n@${m.index} [${m[0]}]\n${snippet}`);
    }
    if (m[0].length === 0) re.lastIndex += 1;
  }
  console.log(`\n[${n} unique windows]`);
} else {
  console.error('unknown mode');
  process.exit(2);
}

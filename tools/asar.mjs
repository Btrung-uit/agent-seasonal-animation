#!/usr/bin/env node
// Zero-dependency reader/searcher for Electron .asar archives.
// Usage:
//   node tools/asar.mjs list  <archive.asar> [--depth 2]
//   node tools/asar.mjs files <archive.asar> [--ext .js,.css] [--top 30] [--match <substr>]
//   node tools/asar.mjs read  <archive.asar> <entry/path>
//   node tools/asar.mjs grep  <archive.asar> <regex> [--ctx 160] [--max 40] [--ext .js,.css] [--top 20] [--path <substr>]
// Read-only: nothing is written unless you redirect stdout yourself.

import fs from 'node:fs';

const [, , cmd, archive, ...rest] = process.argv;

if (!cmd || !archive) {
  console.error('usage: asar.mjs <list|read|grep> <archive.asar> [...]');
  process.exit(2);
}

function openArchive(file) {
  const fd = fs.openSync(file, 'r');
  const head = Buffer.alloc(16);
  fs.readSync(fd, head, 0, 16, 0);
  // [0..3]  pickle payload size of the size record (always 4)
  // [4..7]  size of the header pickle buffer
  // [8..11] pickle payload size of the header record
  // [12..15] length of the JSON header string
  const headerSize = head.readUInt32LE(4);
  const jsonLen = head.readUInt32LE(12);
  const jsonBuf = Buffer.alloc(jsonLen);
  fs.readSync(fd, jsonBuf, 0, jsonLen, 16);
  const header = JSON.parse(jsonBuf.toString('utf8'));
  const dataStart = 8 + headerSize;
  return { fd, header, dataStart, file };
}

function walk(node, prefix, out) {
  if (!node || !node.files) return out;
  for (const [name, child] of Object.entries(node.files)) {
    const p = prefix ? `${prefix}/${name}` : name;
    if (child.files) walk(child, p, out);
    else out.push({ path: p, size: child.size, offset: Number(child.offset), unpacked: !!child.unpacked });
  }
  return out;
}

function readEntry(arc, entry) {
  const buf = Buffer.alloc(entry.size);
  if (entry.size > 0) fs.readSync(arc.fd, buf, 0, entry.size, arc.dataStart + entry.offset);
  return buf;
}

const arc = openArchive(archive);
const entries = walk(arc.header, '', []);

if (cmd === 'list') {
  const depthIdx = rest.indexOf('--depth');
  const depth = depthIdx >= 0 ? Number(rest[depthIdx + 1]) : 2;
  const groups = new Map();
  for (const e of entries) {
    const key = e.path.split('/').slice(0, depth).join('/');
    const g = groups.get(key) || { count: 0, bytes: 0 };
    g.count += 1;
    g.bytes += e.size;
    groups.set(key, g);
  }
  const rows = [...groups.entries()].sort((a, b) => b[1].bytes - a[1].bytes);
  for (const [key, g] of rows) {
    console.log(`${String(g.count).padStart(5)} files ${String(g.bytes).padStart(10)} B  ${key}`);
  }
} else if (cmd === 'files') {
  const flag = (name, dflt) => {
    const i = rest.indexOf(name);
    return i >= 0 ? rest[i + 1] : dflt;
  };
  const exts = flag('--ext', '').split(',').filter(Boolean);
  const match = flag('--match', '');
  const top = Number(flag('--top', 30));
  const rows = entries
    .filter((e) => !e.unpacked)
    .filter((e) => (exts.length ? exts.some((x) => e.path.endsWith(x)) : true))
    .filter((e) => (match ? e.path.includes(match) : true))
    .sort((a, b) => b.size - a.size)
    .slice(0, top);
  for (const e of rows) console.log(`${String(e.size).padStart(10)} B  ${e.path}`);
} else if (cmd === 'read') {
  const target = rest[0];
  const entry = entries.find((e) => e.path === target);
  if (!entry) {
    console.error(`not found: ${target}`);
    process.exit(1);
  }
  process.stdout.write(readEntry(arc, entry));
} else if (cmd === 'grep') {
  const pattern = rest[0];
  const flag = (name, dflt) => {
    const i = rest.indexOf(name);
    return i >= 0 ? rest[i + 1] : dflt;
  };
  const ctx = Number(flag('--ctx', 160));
  const max = Number(flag('--max', 40));
  const exts = flag('--ext', '.js,.mjs,.cjs,.css,.html,.json').split(',');
  const re = new RegExp(pattern, 'gi');
  let hits = 0;
  const topIdx = rest.indexOf('--top');
  const pathIdx = rest.indexOf('--path');
  const pathFilter = pathIdx >= 0 ? rest[pathIdx + 1] : '';
  let pool = entries.filter((e) => !e.unpacked && exts.some((x) => e.path.endsWith(x)));
  if (pathFilter) pool = pool.filter((e) => e.path.includes(pathFilter));
  if (topIdx >= 0) {
    const top = Number(rest[topIdx + 1]);
    pool = pool.sort((a, b) => b.size - a.size).slice(0, top);
  }
  for (const e of pool) {
    let text;
    try {
      text = readEntry(arc, e).toString('utf8');
    } catch {
      continue;
    }
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const start = Math.max(0, m.index - ctx);
      const end = Math.min(text.length, m.index + m[0].length + ctx);
      const snippet = text.slice(start, end).replace(/\s+/g, ' ');
      console.log(`\n### ${e.path} @${m.index} (${m[0]})\n${snippet}`);
      hits += 1;
      if (hits >= max) {
        console.log(`\n[stopped at --max ${max}]`);
        process.exit(0);
      }
      if (re.lastIndex === m.index) re.lastIndex += 1;
    }
  }
  console.log(`\n[total hits: ${hits}]`);
} else {
  console.error(`unknown command: ${cmd}`);
  process.exit(2);
}

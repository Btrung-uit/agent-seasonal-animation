#!/usr/bin/env node
// Build the DeepSeek Harness plugin bundle in adapters/dsh.
//
//   adapters/dsh/lib/index.js   host half (copied from src/index.js)
//   adapters/dsh/lib/client.js  browser half, in the DSH client module system format:
//       window.__ModuleLoader__.load({ id: <package name>, factory: (require) => { ... } })
//     `react` stays external (platform seed table); the engine is inlined.
//
// This is the same contract tsdown's `clientBundle` preset produces (see
// adapters/dsh/tsdown.client.config.ts); it is done by hand here so the repo
// needs no dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dsh = path.join(root, 'adapters', 'dsh');
const pkg = JSON.parse(fs.readFileSync(path.join(dsh, 'package.json'), 'utf8'));
const engine = fs.readFileSync(path.join(root, 'src', 'seasonal-touches.js'), 'utf8');
const client = fs.readFileSync(path.join(dsh, 'src', 'client.cjs.js'), 'utf8');

const exported = [...engine.matchAll(/^export\s+(?:const|function|class)\s+([A-Za-z0-9_$]+)/gm)].map((m) => m[1]);
const stripped = engine
  .replace(/^export\s+default\s+[A-Za-z0-9_$]+;?\s*$/m, '')
  .replace(/^export\s+(?=(const|function|class)\s)/gm, '');

const engineInline = `const SeasonalTouches = (function () {
  'use strict';
${stripped}
  return { ${exported.join(', ')} };
})();`;

const bundle = `/*! ${pkg.name} v${pkg.version} — client bundle for the DSH client module system */
window.__ModuleLoader__.load({ id: ${JSON.stringify(pkg.name)}, factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
${engineInline}
${client}
return module.exports; } });
`;

const lib = path.join(dsh, 'lib');
fs.mkdirSync(lib, { recursive: true });
fs.writeFileSync(path.join(lib, 'client.js'), bundle, 'utf8');
fs.copyFileSync(path.join(dsh, 'src', 'index.js'), path.join(lib, 'index.js'));

for (const f of ['index.js', 'client.js']) {
  console.log(`adapters/dsh/lib/${f}  ${(fs.statSync(path.join(lib, f)).size / 1024).toFixed(1)} KB`);
}
console.log(`module id: ${pkg.name}`);

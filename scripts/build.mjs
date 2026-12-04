#!/usr/bin/env node
// Build the single-file bundles from src/seasonal-touches.js.
//   dist/seasonal-touches.esm.js   ES module (browser / bundlers / DSH plugin)
//   dist/seasonal-touches.iife.js  classic script, exposes window.SeasonalTouches
// No dependencies: the source is one module with no imports, so a wrapper is enough.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcPath = path.join(root, 'src', 'seasonal-touches.js');
const outDir = path.join(root, 'dist');
const src = fs.readFileSync(srcPath, 'utf8');

const exported = [...src.matchAll(/^export\s+(?:const|function|class)\s+([A-Za-z0-9_$]+)/gm)].map((m) => m[1]);
const stripped = src
  .replace(/^export\s+default\s+[A-Za-z0-9_$]+;?\s*$/m, '')
  .replace(/^export\s+(?=(const|function|class)\s)/gm, '');

const iife = `/*! seasonal-touches v1.0.0 — zero-dependency seasonal composer animation */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SeasonalTouches = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
${stripped}
  return { ${exported.join(', ')} };
});
`;

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'seasonal-touches.esm.js'), src, 'utf8');
fs.writeFileSync(path.join(outDir, 'seasonal-touches.iife.js'), iife, 'utf8');

for (const f of ['seasonal-touches.esm.js', 'seasonal-touches.iife.js']) {
  const size = fs.statSync(path.join(outDir, f)).size;
  console.log(`dist/${f}  ${(size / 1024).toFixed(1)} KB`);
}
console.log(`exports: ${exported.join(', ')}`);

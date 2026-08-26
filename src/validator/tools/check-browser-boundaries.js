#!/usr/bin/env node
'use strict';

const { readFile } = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const assetRoot = path.join(root, 'resources/assets/js/validator');
const entries = [
  { file: 'src/runtime/browser/index.mjs', boundary: root },
  { file: 'src/runtime/browser/boot.mjs', boundary: root },
  { file: 'src/runtime/browser/worker.mjs', boundary: root },
  { file: 'resources/assets/js/validator/index.js', boundary: assetRoot },
  { file: 'resources/assets/js/validator/boot.js', boundary: assetRoot },
  { file: 'resources/assets/js/validator/workers/validator-worker.js', boundary: assetRoot },
];
const visited = new Set();
const failures = [];
const importPattern = /(?:\bimport\s*(?:[^'"()]*?\sfrom\s*)?|\bexport\s+[^'"]*?\sfrom\s*|\bimport\s*\()\s*['"]([^'"]+)['"]/g;
const forbidden = [
  { code: 'NODE_IMPORT', pattern: /(?:from\s*|import\s*\()\s*['"]node:/ },
  { code: 'REQUIRE', pattern: /\brequire\s*\(/ },
  { code: 'PROCESS', pattern: /\bprocess\.(?:env|versions|pid|cwd|nextTick|hrtime)\b/ },
  { code: 'BUFFER', pattern: /\bBuffer\.(?:from|alloc|byteLength|isBuffer|concat)\b/ },
  { code: 'COMMONJS', pattern: /\bmodule\.exports\b|\bexports\.[A-Za-z_$]/ },
];
function inside(boundary, candidate) {
  const relative = path.relative(boundary, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

async function visit(relative, boundary) {
  const absolute = path.resolve(root, relative);
  const key = `${boundary}\0${absolute}`;
  if (visited.has(key)) return;
  visited.add(key);
  if (!inside(boundary, absolute)) {
    failures.push(`IMPORT_OUTSIDE_BROWSER_BOUNDARY: ${path.relative(root, absolute)} (boundary ${path.relative(root, boundary) || '.'})`);
    return;
  }
  const source = await readFile(absolute, 'utf8');
  for (const rule of forbidden) if (rule.pattern.test(source)) failures.push(`${rule.code}: ${path.relative(root, absolute)}`);
  for (const match of source.matchAll(importPattern)) {
    const specifier = match[1];
    if (specifier.startsWith('node:')) { failures.push(`NODE_IMPORT: ${path.relative(root, absolute)} -> ${specifier}`); continue; }
    if (!specifier.startsWith('.')) continue;
    let target = path.resolve(path.dirname(absolute), specifier);
    if (!path.extname(target)) target += '.mjs';
    if (!inside(boundary, target)) {
      failures.push(`IMPORT_OUTSIDE_BROWSER_BOUNDARY: ${path.relative(root, absolute)} -> ${specifier}`);
      continue;
    }
    await visit(path.relative(root, target), boundary);
  }
}

async function main() {
  for (const entry of entries) await visit(entry.file, entry.boundary);
  if (failures.length) {
    for (const failure of [...new Set(failures)]) process.stderr.write(`${failure}\n`);
    process.exitCode = 1;
  } else process.stdout.write(`Browser boundary: ${visited.size} reachable modules are Node-free; RawNode browser assets are self-contained\n`);
}
main().catch((error) => { process.stderr.write(`${error.stack || error}\n`); process.exitCode = 1; });

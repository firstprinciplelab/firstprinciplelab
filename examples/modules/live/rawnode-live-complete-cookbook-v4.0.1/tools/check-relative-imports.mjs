#!/usr/bin/env node
'use strict';

import { access, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(process.argv[2] || process.cwd());
const ignoredNames = new Set(['.git', '.rawnode', 'node_modules', 'reference']);
const ignoredPrefixes = [
  path.join(root, 'vendor/app/resources/assets/js/reactive'),
];

async function walk(directory, output = []) {
  if (ignoredPrefixes.some((prefix) => directory === prefix || directory.startsWith(`${prefix}${path.sep}`))) return output;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignoredNames.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (ignoredPrefixes.some((prefix) => absolute === prefix || absolute.startsWith(`${prefix}${path.sep}`))) continue;
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && /\.(?:js|mjs)$/.test(entry.name)) output.push(absolute);
  }
  return output;
}

async function exists(file) {
  try { await access(file); return true; }
  catch { return false; }
}

function candidates(specifier, directory) {
  const base = path.resolve(directory, specifier);
  return path.extname(base)
    ? [base]
    : [base, `${base}.js`, `${base}.mjs`, path.join(base, 'index.js')];
}

const files = await walk(root);
const missing = [];
let imports = 0;

for (const file of files) {
  const source = await readFile(file, 'utf8');
  const expressions = [
    /(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"](\.[^'"]+)['"]/g,
    /import\(\s*['"](\.[^'"]+)['"]\s*\)/g,
  ];
  for (const expression of expressions) {
    for (const match of source.matchAll(expression)) {
      imports++;
      const possible = candidates(match[1], path.dirname(file));
      if (!(await Promise.all(possible.map(exists))).some(Boolean)) {
        missing.push({
          file: path.relative(root, file),
          specifier: match[1],
          candidates: possible.map((entry) => path.relative(root, entry)),
        });
      }
    }
  }
}

if (missing.length) {
  process.stderr.write(`${JSON.stringify({ ok: false, files: files.length, imports, missing }, null, 2)}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`${JSON.stringify({ ok: true, files: files.length, imports, excluded: ['vendor/app/resources/assets/js/reactive/**'] })}\n`);
}

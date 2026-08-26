#!/usr/bin/env node
'use strict';

(async () => {

const { readdir, access, readFile } = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const ignored = new Set(['node_modules', '.git', 'coverage', 'dist']);
const patterns = [
  /\b(?:import|export)\s+(?:[^'";]*?\s+from\s+)?["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
];

async function walk(directory, files = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, files);
    else if (entry.isFile() && /\.(?:js|cjs|mjs)$/.test(entry.name)) files.push(absolute);
  }
  return files;
}
async function exists(file) { try { await access(file); return true; } catch { return false; } }
async function resolveRelative(from, specifier) {
  const base = path.resolve(path.dirname(from), specifier);
  const candidates = path.extname(base)
    ? [base]
    : [base, `${base}.js`, `${base}.cjs`, `${base}.mjs`, path.join(base, 'index.js'), path.join(base, 'index.cjs'), path.join(base, 'index.mjs')];
  for (const candidate of candidates) if (await exists(candidate)) return candidate;
  return null;
}

const failures = [];
let references = 0;
for (const file of await walk(root)) {
  const relative = path.relative(root, file);
  if (relative.startsWith(`tests${path.sep}`) || relative.startsWith(`tools${path.sep}`)) continue;
  const source = await readFile(file, 'utf8');
  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(source))) {
      const specifier = match[1];
      if (!specifier.startsWith('.')) continue;
      references++;
      if (!await resolveRelative(file, specifier)) failures.push({ file, specifier });
    }
  }
}
if (failures.length) {
  for (const failure of failures) process.stderr.write(`${path.relative(root, failure.file)} -> ${failure.specifier}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Checked ${references} relative imports: OK\n`);
}

})().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});

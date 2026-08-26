#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { access, readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const roots = ['index.js', 'index.cjs', 'index.mjs', 'bin', 'src'].map((item) => path.join(root, item));
const excluded = new Set(['submodules']); // Archived v0 source is not part of the public runtime graph.
const extensions = ['.js', '.mjs', '.cjs', '.json'];

async function exists(file) { try { await access(file); return true; } catch { return false; } }
async function walk(target, output = []) {
  let entries;
  try { entries = await readdir(target, { withFileTypes: true }); }
  catch {
    if (/\.(?:js|mjs|cjs)$/.test(target)) output.push(target);
    return output;
  }
  for (const entry of entries) {
    if (entry.isDirectory() && excluded.has(entry.name)) continue;
    const absolute = path.join(target, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && /\.(?:js|mjs|cjs)$/.test(entry.name)) output.push(absolute);
  }
  return output;
}

function literals(source) {
  const output = new Set();
  const patterns = [
    /\b(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(source))) output.add(match[1]);
  }
  return Array.from(output);
}

async function resolveRelative(from, specifier) {
  const base = path.resolve(path.dirname(from), specifier);
  const candidates = [base];
  if (!path.extname(base)) {
    for (const extension of extensions) candidates.push(`${base}${extension}`);
    for (const extension of extensions) candidates.push(path.join(base, `index${extension}`));
  }
  for (const candidate of candidates) if (await exists(candidate)) return candidate;
  return null;
}

const files = [];
for (const item of roots) await walk(item, files);
const failures = [];
for (const file of files) {
  const source = await readFile(file, 'utf8');
  for (const specifier of literals(source)) {
    if (!specifier.startsWith('.')) continue;
    const resolved = await resolveRelative(file, specifier);
    if (!resolved) failures.push({ file, specifier });
  }
}

if (failures.length) {
  for (const failure of failures) process.stderr.write(`${path.relative(root, failure.file)} -> ${failure.specifier}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Import graph gate: ${files.length} public-runtime files have resolvable relative imports.\n`);
}

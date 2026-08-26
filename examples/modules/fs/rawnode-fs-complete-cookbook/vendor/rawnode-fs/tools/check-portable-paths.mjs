#!/usr/bin/env node
'use strict';

import { readdir } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const ignored = new Set(['node_modules', '.git', 'coverage', '.rawnode']);

async function walk(directory, output = []) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error?.code === 'ENOENT') return output; throw error; }
  entries.sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() || entry.isSymbolicLink()) {
      output.push(path.relative(root, absolute).split(path.sep).join('/'));
    }
  }
  return output;
}

function folded(value, form) {
  return String(value).replace(/\\/g, '/').normalize(form).toLocaleLowerCase('en-US');
}

function findCollisions(files, form) {
  const seen = new Map();
  const collisions = [];
  for (const file of files) {
    const key = folded(file, form);
    const previous = seen.get(key);
    if (previous && previous !== file) collisions.push([previous, file]);
    else seen.set(key, file);
  }
  return collisions;
}

const files = await walk(root);
const collisions = [...findCollisions(files, 'NFC'), ...findCollisions(files, 'NFD')];
const unique = [];
const keys = new Set();
for (const pair of collisions) {
  const sorted = pair.slice().sort();
  const key = sorted.join('\0');
  if (!keys.has(key)) { keys.add(key); unique.push(sorted); }
}

if (unique.length) {
  process.stderr.write('Filesystem portability collisions detected:\n');
  for (const [left, right] of unique) process.stderr.write(`  ${left}\n  ${right}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Portable path validation: ${files.length} files; no case-fold or Unicode-normalization collisions: OK\n`);
}

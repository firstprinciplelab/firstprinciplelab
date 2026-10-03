#!/usr/bin/env node
'use strict';

import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const missing = [];
let checked = 0;

async function visit(value, exportName, condition = 'default') {
  if (typeof value === 'string') {
    if (!value.startsWith('./')) return;
    checked++;
    const file = path.join(root, value.slice(2));
    try {
      if (!(await stat(file)).isFile()) missing.push({ exportName, condition, target: value, reason: 'not a file' });
    } catch (error) {
      missing.push({ exportName, condition, target: value, reason: error.code || error.message });
    }
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, target] of Object.entries(value)) await visit(target, exportName, key);
}

for (const [name, value] of Object.entries(pkg.exports || {})) await visit(value, name);
if (pkg.types) await visit(pkg.types, 'types', 'types');
for (const [name, target] of Object.entries(pkg.bin || {})) await visit(target, `bin.${name}`, 'bin');

if (missing.length) {
  for (const item of missing) process.stderr.write(`${item.exportName} (${item.condition}) -> ${item.target}: ${item.reason}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Checked ${checked} package export/type targets: OK\n`);
}

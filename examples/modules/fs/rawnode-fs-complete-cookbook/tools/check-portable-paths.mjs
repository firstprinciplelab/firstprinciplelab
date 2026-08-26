#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { readdir } from 'node:fs/promises';

const root = process.cwd();
const ignored = new Set(['node_modules', '.git']);
const seen = new Map();
const failures = [];
function portable(relative) {
  return relative.split('/').map((segment) => segment.normalize('NFC').replace(/[ .]+$/g, '').toLocaleLowerCase('en-US')).join('/');
}
async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    const relative = path.relative(root, absolute).split(path.sep).join('/');
    const key = portable(relative);
    const existing = seen.get(key);
    if (existing && existing !== relative) failures.push(`${existing} <-> ${relative}`);
    else seen.set(key, relative);
    if (entry.isDirectory()) await walk(absolute);
  }
}
await walk(root);
if (failures.length) {
  failures.forEach((failure) => process.stderr.write(`Portable path collision: ${failure}\n`));
  process.exitCode = 1;
} else process.stdout.write(`Validated ${seen.size} paths with case-fold, Unicode NFC, and Windows trailing-dot/space rules: OK\n`);

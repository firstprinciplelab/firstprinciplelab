#!/usr/bin/env node
'use strict';

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(process.argv[2] || process.cwd());
const ignored = new Set(['node_modules', '.git', 'coverage']);
const pattern = /(?:import\s+(?:[^'";]*?\s+from\s+)?|export\s+[^'";]*?\s+from\s+|import\s*\()\s*['"]([^'"]+)['"]/g;
const violations = [];
let checked = 0;

async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute);
    else if (entry.isFile() && (entry.name.endsWith('.js') || entry.name.endsWith('.mjs'))) {
      checked++;
      const source = await readFile(absolute, 'utf8');
      for (const match of source.matchAll(pattern)) {
        const specifier = match[1];
        if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:') || specifier.startsWith('#')) continue;
        violations.push({ file: path.relative(root, absolute), specifier });
      }
    }
  }
}
await walk(root);
if (violations.length) {
  for (const violation of violations) process.stderr.write(`${violation.file}: external import ${violation.specifier}\n`);
  process.exitCode = 1;
} else process.stdout.write(`Zero external runtime dependencies across ${checked} source files: OK\n`);

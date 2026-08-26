#!/usr/bin/env node
'use strict';

import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const excludedDirectories = new Set(['.git', 'node_modules', 'tests', 'benchmarks', 'tools']);
const excludedFiles = new Set([
  'bin/index.js',
  'bin/rawnode-hash.js',
  'runtime/kdf-worker.js',
  'workers/hash-worker.js',
  'workers/index.js',
  'workers/kdf-worker.js',
]);

async function walk(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    const relative = path.relative(root, absolute).replaceAll(path.sep, '/');
    if (entry.isDirectory()) {
      if (!excludedDirectories.has(entry.name)) await walk(absolute, output);
    } else if (entry.isFile() && entry.name.endsWith('.js') && !excludedFiles.has(relative)) {
      output.push({ absolute, relative });
    }
  }
  return output;
}

const failures = [];
const files = await walk(root);
for (const file of files) {
  try {
    await import(`${pathToFileURL(file.absolute).href}?check=${Date.now()}-${Math.random()}`);
  } catch (error) {
    failures.push({ file: file.relative, error });
  }
}

try {
  const rootModule = await import(`${pathToFileURL(path.join(root, 'index.js')).href}?cleanup=1`);
  await rootModule.default?.dispose?.({ drain: false });
} catch {}

if (failures.length) {
  for (const failure of failures) process.stderr.write(`${failure.file}\n${failure.error?.stack || failure.error}\n\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Imported ${files.length} JavaScript modules: OK\n`);
}

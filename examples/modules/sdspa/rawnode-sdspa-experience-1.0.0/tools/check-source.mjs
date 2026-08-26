#!/usr/bin/env node
'use strict';

import { readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const roots = [
  'payload',
  'examples',
  'tests',
  'tools',
];
const files = [];
for (const relative of roots) {
  await walk(path.join(root, relative), files);
}
files.push(path.join(root, 'install.mjs'), path.join(root, 'rollback.mjs'));

const concurrency = Math.max(1, Math.min(8, Number(process.env.CHECK_CONCURRENCY) || 4));
const failures = [];
let cursor = 0;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < files.length) {
    const file = files[cursor++];
    const result = await check(file);
    if (!result.ok) failures.push(result);
  }
}));

if (failures.length) {
  for (const failure of failures) {
    process.stderr.write(`${path.relative(root, failure.file)}\n${failure.stderr}\n`);
  }
  process.exitCode = 1;
} else {
  process.stdout.write(`Checked ${files.length} JavaScript files: OK\n`);
}

async function walk(directory, output) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && /\.(?:c?m?js)$/i.test(entry.name)) output.push(absolute);
  }
}

function check(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += String(chunk); });
    child.on('close', (code) => resolve({ file, ok: code === 0, stderr }));
  });
}

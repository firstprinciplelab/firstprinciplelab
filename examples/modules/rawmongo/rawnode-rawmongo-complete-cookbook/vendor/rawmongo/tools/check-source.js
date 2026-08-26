#!/usr/bin/env node
'use strict';

import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = path.resolve(process.argv[2] || process.cwd());
const ignored = new Set(['node_modules', '.git', 'coverage']);

async function walk(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && (entry.name.endsWith('.js') || entry.name.endsWith('.mjs'))) output.push(absolute);
  }
  return output;
}

function check(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code, stderr }));
  });
}

const files = (await walk(root)).sort();
const concurrency = Math.max(1, Math.min(16, Number(process.env.CHECK_CONCURRENCY) || 8));
const failures = [];
let cursor = 0;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < files.length) {
    const result = await check(files[cursor++]);
    if (result.code !== 0) failures.push(result);
  }
}));
if (failures.length) {
  for (const failure of failures) process.stderr.write(`${path.relative(root, failure.file)}\n${failure.stderr}\n`);
  process.exitCode = 1;
} else process.stdout.write(`Checked ${files.length} JavaScript/ESM files: OK\n`);

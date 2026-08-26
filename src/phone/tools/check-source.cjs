#!/usr/bin/env node
'use strict';

(async () => {

const { readdir } = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const ignored = new Set(['node_modules', '.git', 'coverage', 'dist']);

async function walk(directory, files = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, files);
    else if (entry.isFile() && /\.(?:js|cjs|mjs)$/.test(entry.name)) files.push(absolute);
  }
  return files;
}

function check(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code, stderr }));
  });
}

const files = await walk(root);
const concurrency = Math.max(1, Math.min(12, Number(process.env.CHECK_CONCURRENCY || 6)));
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
} else {
  process.stdout.write(`Checked ${files.length} JavaScript files: OK\n`);
}

})().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});

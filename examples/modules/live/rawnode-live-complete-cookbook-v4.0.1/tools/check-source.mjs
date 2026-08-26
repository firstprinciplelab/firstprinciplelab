#!/usr/bin/env node
'use strict';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = path.resolve(process.argv[2] || process.cwd());
const ignored = new Set(['.git', '.rawnode', 'node_modules']);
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
    const child = spawn(process.execPath, ['--check', file], { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code, stderr }));
  });
}
const files = await walk(root);
const concurrency = 12;
const failures = [];
let cursor = 0;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < files.length) {
    const file = files[cursor++];
    const result = await check(file);
    if (result.code !== 0) failures.push(result);
  }
}));
if (failures.length) {
  for (const failure of failures) process.stderr.write(`${path.relative(root, failure.file)}\n${failure.stderr}\n`);
  process.exitCode = 1;
} else process.stdout.write(JSON.stringify({ ok: true, files: files.length }) + '\n');

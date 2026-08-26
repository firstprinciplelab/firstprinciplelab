#!/usr/bin/env node
'use strict';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

async function walk(root, files = []) {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const absolute = path.join(root, entry.name);
    if (entry.isDirectory()) await walk(absolute, files);
    else if (entry.isFile() && entry.name.endsWith('.js')) files.push(absolute);
  }
  return files;
}
function check(file) { return new Promise((resolve) => { const child = spawn(process.execPath, ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'] }); let stderr = ''; child.stderr.on('data', (chunk) => { stderr += chunk; }); child.on('close', (code) => resolve({ file, code, stderr })); }); }
const root = process.cwd();
const files = await walk(root);
const failures = [];
let cursor = 0;
const concurrency = Math.max(1, Math.min(8, Number(process.env.CHECK_CONCURRENCY) || 4));
await Promise.all(Array.from({ length: concurrency }, async () => { while (cursor < files.length) { const result = await check(files[cursor++]); if (result.code !== 0) failures.push(result); } }));
if (failures.length) { for (const failure of failures) process.stderr.write(`${path.relative(root, failure.file)}\n${failure.stderr}\n`); process.exitCode = 1; }
else process.stdout.write(`Checked ${files.length} JavaScript files: OK\n`);

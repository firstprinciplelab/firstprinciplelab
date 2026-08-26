#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { readdir, readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const excludedDirectories = new Set(['.git', 'node_modules', 'coverage', 'reports', '.rawnode-test']);
const extensions = new Set(['.js', '.mjs', '.cjs']);

async function walk(directory, output = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && excludedDirectories.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && extensions.has(path.extname(entry.name))) output.push(absolute);
  }
  return output;
}

function check(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', (error) => resolve({ file, code: 1, stderr: error.stack || error.message }));
    child.once('close', (code) => resolve({ file, code: code ?? 1, stderr }));
  });
}

const files = await walk(root);
const concurrency = Math.max(1, Math.min(16, Number(process.env.RNT_CHECK_CONCURRENCY) || 8));
const failures = [];
let cursor = 0;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < files.length) {
    const index = cursor++;
    const result = await check(files[index]);
    if (result.code !== 0) failures.push(result);
  }
}));

for (const executable of ['bin/rnt', 'bin/rawnode-test', 'bin/index.js']) {
  const source = await readFile(path.join(root, executable), 'utf8');
  if (!source.startsWith('#!/usr/bin/env node\n')) failures.push({ file: executable, stderr: 'The shebang must be the first bytes of the executable.' });
}

if (failures.length) {
  for (const failure of failures) process.stderr.write(`${path.relative(root, failure.file)}\n${failure.stderr || 'Syntax check failed.'}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Source gate: ${files.length} JavaScript files parsed successfully.\n`);
}

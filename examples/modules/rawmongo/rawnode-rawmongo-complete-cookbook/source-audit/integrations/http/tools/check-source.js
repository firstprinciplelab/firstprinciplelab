#!/usr/bin/env node
'use strict';

import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

async function walk(root, out = []) {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const absolute = path.join(root, entry.name);
    if (entry.isDirectory()) await walk(absolute, out);
    else if (entry.isFile() && entry.name.endsWith('.js')) out.push(absolute);
  }
  return out;
}

function syntaxCheck(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code, stderr }));
  });
}

async function isFile(file) {
  try { return (await stat(file)).isFile(); }
  catch { return false; }
}

async function checkRelativeImports(file) {
  const source = await readFile(file, 'utf8');
  const pattern = /(?:import\s+(?:[^'\"]*?\s+from\s+)?|export\s+[^'\"]*?\s+from\s+|import\s*\()\s*['\"](\.{1,2}\/[^'\"]+)['\"]/g;
  const missing = [];
  let match;
  while ((match = pattern.exec(source))) {
    const specifier = match[1];
    const base = path.resolve(path.dirname(file), specifier);
    const candidates = [base, `${base}.js`, path.join(base, 'index.js')];
    if (!(await Promise.any(candidates.map(async (candidate) => {
      if (await isFile(candidate)) return true;
      throw new Error('missing');
    })).catch(() => false))) {
      missing.push(specifier);
    }
  }
  return missing;
}

const root = process.cwd();
const files = await walk(root);
const failures = [];
let cursor = 0;
const workers = Math.max(1, Math.min(8, Number(process.env.CHECK_CONCURRENCY) || 4));
await Promise.all(Array.from({ length: workers }, async () => {
  while (cursor < files.length) {
    const file = files[cursor++];
    const result = await syntaxCheck(file);
    if (result.code !== 0) {
      failures.push({ file, message: result.stderr });
      continue;
    }
    const missing = await checkRelativeImports(file);
    if (missing.length) failures.push({ file, message: `Missing relative imports: ${missing.join(', ')}` });
  }
}));

if (failures.length) {
  for (const failure of failures) {
    process.stderr.write(`${path.relative(root, failure.file)}\n${failure.message}\n`);
  }
  process.exitCode = 1;
} else {
  process.stdout.write(`Checked ${files.length} JavaScript files and relative imports: OK\n`);
}

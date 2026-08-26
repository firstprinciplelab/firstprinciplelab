#!/usr/bin/env node
'use strict';

import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import process from 'node:process';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const ignoredDirectories = new Set(['.git', 'node_modules']);
const evidenceOnlyPrefixes = Object.freeze(['source-audit/integrations/']);
const extensions = new Set(['.js', '.mjs', '.cjs']);

async function walk(directory, files = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignoredDirectories.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    const relative = path.relative(root, absolute).split(path.sep).join('/');
    if (evidenceOnlyPrefixes.some((prefix) => relative === prefix.slice(0, -1) || relative.startsWith(prefix))) continue;
    if (entry.isDirectory()) await walk(absolute, files);
    else if (entry.isFile() && extensions.has(path.extname(entry.name))) files.push(absolute);
  }
  return files;
}

function check(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code: code ?? 1, stderr }));
  });
}

const files = (await walk(root)).sort();
const concurrency = Math.max(1, Math.min(12, Number(process.env.CHECK_CONCURRENCY) || 6));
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
  for (const failure of failures) {
    process.stderr.write(`${path.relative(root, failure.file)}\n${failure.stderr}\n`);
  }
  process.exitCode = 1;
} else {
  process.stdout.write(`Source syntax: OK (${files.length} active JavaScript modules; retained integration evidence excluded)\n`);
}

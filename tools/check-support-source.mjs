#!/usr/bin/env node
'use strict';

import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = path.resolve(process.argv[2] || process.cwd());
const source = path.join(root, 'src', 'support');
async function walk(directory, files = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, files);
    else if (entry.isFile() && entry.name.endsWith('.js')) files.push(absolute);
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
const files = await walk(source);
const results = await Promise.all(files.map(check));
const failed = results.filter((entry) => entry.code !== 0);
if (failed.length) {
  for (const entry of failed) process.stderr.write(`${entry.file}\n${entry.stderr}\n`);
  process.exitCode = 1;
} else process.stdout.write(`RawNode Support source syntax: OK (${files.length} files)\n`);

#!/usr/bin/env node
'use strict';

import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

async function walk(root, files = []) {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const absolute = path.join(root, entry.name);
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

const root = path.resolve(new URL('..', import.meta.url).pathname);
const files = await walk(path.join(root, 'src'));
const results = await Promise.all(files.map(check));
const failed = results.filter((result) => result.code !== 0);
if (failed.length) {
  for (const result of failed) process.stderr.write(`${result.file}\n${result.stderr}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Checked ${files.length} JavaScript files: OK\n`);
}

#!/usr/bin/env node
'use strict';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const targets = ['index.js', 'config', 'src', 'testing', 'database', 'tests', 'tools', 'bench'].map((value) => path.join(root, value));
async function walk(entry, files = []) {
  let info;
  try { info = await import('node:fs/promises').then(({ stat }) => stat(entry)); } catch { return files; }
  if (info.isFile()) { if (entry.endsWith('.js') || entry.endsWith('.mjs')) files.push(entry); return files; }
  for (const item of await readdir(entry, { withFileTypes: true })) {
    if (item.name === 'node_modules' || item.name === 'coverage') continue;
    const absolute = path.join(entry, item.name);
    if (item.isDirectory()) await walk(absolute, files);
    else if (item.isFile() && (item.name.endsWith('.js') || item.name.endsWith('.mjs'))) files.push(absolute);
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
const files = [];
for (const target of targets) await walk(target, files);
const results = await Promise.all(files.map(check));
const failed = results.filter((result) => result.code !== 0);
if (failed.length) {
  for (const result of failed) process.stderr.write(`${path.relative(root, result.file)}\n${result.stderr}\n`);
  process.exitCode = 1;
} else process.stdout.write(`Checked ${files.length} JavaScript files: OK\n`);

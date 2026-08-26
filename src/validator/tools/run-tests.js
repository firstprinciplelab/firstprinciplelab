#!/usr/bin/env node
'use strict';
const { readdir } = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
async function walk(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && entry.name.endsWith('.test.js')) output.push(path.relative(root, absolute));
  }
  return output;
}
async function main() {
  const requested = process.argv.slice(2);
  const directories = requested.length ? requested : ['tests'];
  const files = [];
  for (const value of directories) await walk(path.resolve(root, value), files);
  files.sort();
  if (!files.length) throw new Error('No test files found.');
  const child = spawn(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit' });
  child.once('close', (code, signal) => { if (signal) process.kill(process.pid, signal); else process.exitCode = code ?? 1; });
}
main().catch((error) => { process.stderr.write(`${error.stack || error}\n`); process.exitCode = 1; });

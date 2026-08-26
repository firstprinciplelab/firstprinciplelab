#!/usr/bin/env node
'use strict';

const { readdir } = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const roots = ['contract', 'unit', 'security', 'stream', 'integration', 'rawmongo', 'worker', 'workers'];

async function collect(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await collect(absolute, output);
    else if (entry.isFile() && entry.name.endsWith('.test.js')) output.push(absolute);
  }
  return output;
}

async function main() {
  const files = [];
  for (const root of roots) await collect(path.join(process.cwd(), 'tests', root), files);
  files.sort();
  if (!files.length) throw new Error('No BSON test files were discovered');

  const child = spawn(process.execPath, ['--test', ...files], { stdio: 'inherit' });
  child.once('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exitCode = code ?? 1;
  });
}

main().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});

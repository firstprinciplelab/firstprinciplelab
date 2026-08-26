#!/usr/bin/env node
'use strict';

(async () => {

const { readdir } = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const scope = String(process.argv[2] || 'all').toLowerCase();
const directories = scope === 'all'
  ? ['contract', 'unit', 'integration', 'e2e', 'smoke']
  : [scope];

async function walk(directory, files = []) {
  let entries = [];
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return files; throw error; }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, files);
    else if (entry.isFile() && /\.test\.(?:cjs|mjs|js)$/.test(entry.name)) files.push(absolute);
  }
  return files;
}

const files = [];
for (const directory of directories) await walk(path.join(root, 'tests', directory), files);
if (!files.length) {
  process.stderr.write(`[rawnode-phone] no tests found for scope: ${scope}\n`);
  process.exitCode = 2;
} else {
  const child = spawn(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit' });
  child.once('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exitCode = code ?? 1;
  });
}

})().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});

#!/usr/bin/env node
'use strict';

const { readdir } = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const roots = ['bin', 'config', 'src', 'resources/assets/js/validator', 'tools', 'tests', 'benchmarks'];
const extensions = new Set(['.js', '.mjs', '.cjs']);
const ignored = new Set(['node_modules', '.git', 'coverage', 'dist']);

async function walk(directory, output = []) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return output; throw error; }
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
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
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code, stderr }));
  });
}

async function main() {
  const files = [];
  for (const directory of roots) await walk(path.join(root, directory), files);
  const concurrency = Math.max(1, Math.min(16, Number(process.env.CHECK_CONCURRENCY || 8)));
  const results = [];
  let cursor = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (cursor < files.length) {
      const index = cursor++;
      results[index] = await check(files[index]);
    }
  }));
  const failures = results.filter((entry) => entry.code !== 0);
  if (failures.length) {
    for (const failure of failures) process.stderr.write(`${path.relative(root, failure.file)}\n${failure.stderr}\n`);
    process.exitCode = 1;
  } else process.stdout.write(`Source syntax: ${files.length} JavaScript modules OK\n`);
}
main().catch((error) => { process.stderr.write(`${error.stack || error}\n`); process.exitCode = 1; });

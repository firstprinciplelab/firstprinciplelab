#!/usr/bin/env node
'use strict';

const { readdir } = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = process.cwd();
const ignored = new Set(['node_modules', '.git', 'coverage', '.nyc_output']);
const ignoredRelativePrefixes = ['src/compat/v1/package/'];
const extensions = new Set(['.js', '.cjs', '.mjs']);

async function walk(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && extensions.has(path.extname(entry.name))) output.push(absolute);
  }
  return output;
}

function check(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code, stderr }));
  });
}

async function main() {
  const files = (await walk(root))
    .filter((file) => !ignoredRelativePrefixes.some((prefix) => path.relative(root, file).split(path.sep).join('/').startsWith(prefix)))
    .sort();
  const failures = [];
  let cursor = 0;
  const concurrency = Math.max(1, Math.min(8, Number(process.env.CHECK_CONCURRENCY) || 4));
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (cursor < files.length) {
      const result = await check(files[cursor++]);
      if (result.code !== 0) failures.push(result);
    }
  }));

  if (failures.length) {
    for (const failure of failures) {
      process.stderr.write(`${path.relative(root, failure.file)}\n${failure.stderr}\n`);
    }
    process.exitCode = 1;
  } else {
    process.stdout.write(`Checked ${files.length} JavaScript files: OK\n`);
  }
}

main().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});

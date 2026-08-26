#!/usr/bin/env node
'use strict';

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function walk(directory, output = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile()) output.push(absolute);
  }
  return output;
}

function checkSyntax(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code, stderr }));
  });
}

const all = await walk(root);
const javascript = all.filter((file) => file.endsWith('.js') || file.endsWith('.mjs'));
const results = await Promise.all(javascript.map(checkSyntax));
const failures = results.filter((result) => result.code !== 0);

if (failures.length) {
  for (const failure of failures) {
    process.stderr.write(`${path.relative(root, failure.file)}\n${failure.stderr}\n`);
  }
  process.exitCode = 1;
} else {
  process.stdout.write(`JavaScript syntax: ${javascript.length} files OK\n`);
}

const layoutPath = path.join(root, 'resources/views/layouts/rmvc.rnv');
const layout = await readFile(layoutPath, 'utf8');
const checks = [
  ['import map', layout.includes('@importmap')],
  ['MVC marker', layout.includes('data-rmvc="1"')],
  ['router outlet', layout.includes('data-router-outlet')],
  ['app module', layout.includes("js/rmvc/app.js")],
  ['no SDSPA body marker', !layout.includes('data-sdspa="1"')],
  ['no SDSPA owner script', !layout.includes('rawnode-sdspa.js')],
];

for (const [name, ok] of checks) {
  process.stdout.write(`${ok ? 'OK' : 'FAIL'} ${name}\n`);
  if (!ok) process.exitCode = 1;
}

const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
  const count = Object.keys(packageJson[field] || {}).length;
  process.stdout.write(`${field}: ${count}\n`);
  if (count) process.exitCode = 1;
}

#!/usr/bin/env node
'use strict';

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const roots = ['src/routes', 'src/foundation/providers/RouteServiceProvider.js', 'config/routes.js', 'app', 'routes', 'examples', 'tests/routes', 'bench/routes', 'tools'];
const files = [];

async function walk(target) {
  let entries;
  try { entries = await readdir(target, { withFileTypes: true }); }
  catch (error) {
    if (error.code === 'ENOTDIR') { if (target.endsWith('.js')) files.push(target); return; }
    if (error.code === 'ENOENT') return;
    throw error;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const absolute = path.join(target, entry.name);
    if (entry.isDirectory()) await walk(absolute);
    else if (entry.isFile() && entry.name.endsWith('.js')) files.push(absolute);
  }
}

for (const item of roots) await walk(path.join(root, item));
files.sort();

function check(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code, stderr }));
  });
}

const concurrency = Math.max(1, Math.min(8, Number(process.env.CHECK_CONCURRENCY) || 4));
const failures = [];
let cursor = 0;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < files.length) {
    const result = await check(files[cursor++]);
    if (result.code !== 0) failures.push(result);
  }
}));

const runtimeFiles = files.filter((file) => file.includes(`${path.sep}src${path.sep}routes${path.sep}`) && !file.includes(`${path.sep}src${path.sep}routes${path.sep}http${path.sep}`));
const syncFs = [];
const thirdParty = [];
const importPattern = /(?:from\s+|import\s*\()\s*['"]([^'"]+)['"]/g;
for (const file of runtimeFiles) {
  const source = await readFile(file, 'utf8');
  if (/\b(?:readFileSync|writeFileSync|readdirSync|statSync|lstatSync|accessSync|mkdirSync|rmSync|unlinkSync)\s*\(/.test(source)) syncFs.push(file);
  let match;
  importPattern.lastIndex = 0;
  while ((match = importPattern.exec(source))) {
    const value = match[1];
    if (!value.startsWith('.') && !value.startsWith('#') && !value.startsWith('node:')) thirdParty.push({ file, value });
  }
}

const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const dependencyFields = ['dependencies', 'optionalDependencies', 'peerDependencies'];
const dependencies = dependencyFields.flatMap((field) => Object.keys(pkg[field] || {}).map((name) => ({ field, name })));

if (failures.length || syncFs.length || thirdParty.length || dependencies.length) {
  for (const failure of failures) process.stderr.write(`${path.relative(root, failure.file)}\n${failure.stderr}\n`);
  for (const file of syncFs) process.stderr.write(`Synchronous filesystem call: ${path.relative(root, file)}\n`);
  for (const item of thirdParty) process.stderr.write(`External runtime import ${item.value}: ${path.relative(root, item.file)}\n`);
  for (const item of dependencies) process.stderr.write(`Dependency ${item.field}.${item.name}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(JSON.stringify({ ok: true, syntaxFiles: files.length, runtimeFiles: runtimeFiles.length, syncFilesystemCalls: 0, externalRuntimeImports: 0, dependencies: 0 }, null, 2) + '\n');
}

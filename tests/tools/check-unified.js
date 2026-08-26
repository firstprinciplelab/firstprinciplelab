#!/usr/bin/env node
'use strict';

import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const roots = [
  'src/unified',
  'src/tcp/core',
  'src/tcp/security',
  'src/udp/core',
  'src/udp/skins/router',
  'src/ws/engine',
  'src/ws/skins/events',
  'src/http-server/src/server',
  'src/foundation/providers',
  'src/console/commands',
  'bench/unified',
  'examples/unified',
  'tests/unified',
];
const ignored = new Set(['node_modules', '.git']);

async function walk(directory, files = []) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return files; throw error; }
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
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

const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const dependencyFields = ['dependencies', 'optionalDependencies', 'peerDependencies'];
const dependencyViolations = dependencyFields.filter((field) => packageJson[field] && Object.keys(packageJson[field]).length);
const requiredImports = ['#rawnode-unified', '#unified', '#unified/*', '#http-server'];
const requiredExports = ['./unified', './unified/console', './unified/config'];
const failures = [];

for (const name of requiredImports) if (!(name in (packageJson.imports || {}))) failures.push(`missing package import: ${name}`);
for (const name of requiredExports) if (!(name in (packageJson.exports || {}))) failures.push(`missing package export: ${name}`);
if (dependencyViolations.length) failures.push(`zero-dependency violation: ${dependencyViolations.join(', ')}`);

const files = [];
for (const directory of roots) await walk(path.join(root, directory), files);
const results = await Promise.all(files.sort().map(check));
for (const result of results) if (result.code !== 0) failures.push(`${path.relative(root, result.file)}\n${result.stderr}`);

for (const target of [
  'src/unified/index.js',
  'config/unified.js',
  'types/unified/index.d.ts',
  'src/foundation/providers/UnifiedServerServiceProvider.js',
]) {
  try { await access(path.join(root, target)); }
  catch { failures.push(`missing required file: ${target}`); }
}

try {
  const module = await import(pathToFileURL(path.join(root, 'src/unified/index.js')).href);
  const Unified = module.default;
  if (typeof Unified !== 'function') failures.push('Unified default export is not callable');
  for (const helper of ['json', 'urlencoded', 'text', 'raw', 'ndjson', 'multipart', 'static', 'compress']) {
    if (typeof Unified?.[helper] !== 'function') failures.push(`Unified.${helper} is missing`);
  }
} catch (error) {
  failures.push(`unified import failed: ${error?.stack || error}`);
}

if (failures.length) {
  for (const failure of failures) process.stderr.write(`${failure}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`RawNode Unified check passed: ${files.length} JavaScript files, package aliases/exports, static HTTP helpers, and zero-dependency contract.\n`);
}

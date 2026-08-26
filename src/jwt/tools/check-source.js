#!/usr/bin/env node
'use strict';

import { access, readFile, readdir } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const roots = ['src', 'config', 'bin', 'benchmarks', 'tools'];
const ignored = new Set(['node_modules', '.git', 'coverage']);
const targetOnlyImports = new Set([
  // This overlay is copied into the full RawNode framework, where the existing
  // cache module is present. The standalone public entry intentionally avoids it.
  'src/jwt/index.js|../cache/index.js',
]);
const importPattern = /(?:\bimport\s*(?:[^'"()]*?\sfrom\s*)?|\bexport\s+[^'"]*?\sfrom\s*|\bimport\s*\()\s*['"]([^'"]+)['"]/g;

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

function syntaxCheck(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code, stderr }));
  });
}

async function exists(file) {
  try { await access(file, fsConstants.F_OK); return true; }
  catch { return false; }
}

async function resolveRelativeImport(source, specifier) {
  const base = path.resolve(path.dirname(source), specifier);
  const candidates = path.extname(base)
    ? [base]
    : [base, `${base}.js`, path.join(base, 'index.js')];
  for (const candidate of candidates) if (await exists(candidate)) return candidate;
  return null;
}

const files = [];
for (const directory of roots) await walk(path.join(root, directory), files);
files.sort();

const concurrency = Math.max(1, Math.min(8, Number(process.env.CHECK_CONCURRENCY) || 4));
const syntaxFailures = [];
let cursor = 0;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < files.length) {
    const result = await syntaxCheck(files[cursor++]);
    if (result.code !== 0) syntaxFailures.push(result);
  }
}));

const importFailures = [];
for (const file of files) {
  const source = await readFile(file, 'utf8');
  importPattern.lastIndex = 0;
  let match;
  while ((match = importPattern.exec(source))) {
    const specifier = match[1];
    if (!specifier.startsWith('.')) continue;
    const targetOnlyKey = `${path.relative(root, file).split(path.sep).join('/')}|${specifier}`;
    if (targetOnlyImports.has(targetOnlyKey)) continue;
    if (!await resolveRelativeImport(file, specifier)) {
      importFailures.push({ file, specifier });
    }
  }
}

const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const dependencyGroups = ['dependencies', 'optionalDependencies', 'peerDependencies'];
const dependencyFailures = dependencyGroups.filter((name) => pkg[name] && Object.keys(pkg[name]).length > 0);
const exportFailures = [];
for (const [name, entry] of Object.entries(pkg.exports || {})) {
  const paths = typeof entry === 'string' ? [entry] : Object.values(entry || {}).filter((value) => typeof value === 'string');
  for (const target of paths) {
    if (!await exists(path.resolve(root, target))) exportFailures.push({ name, target });
  }
}

const entrypoints = [
  './src/jwt/public.js',
  './src/jwt/runtime/JwtRuntime.js',
  './src/jwt/middleware/auth.js',
  './src/jwt/jwe/index.js',
  './src/jwt/oauth/dpop.js',
  './src/jwt/console/index.js',
  './src/foundation/providers/JwtServiceProvider.js',
  './config/jwt.js',
];
const loadFailures = [];
for (const entrypoint of entrypoints) {
  try { await import(pathToFileURL(path.resolve(root, entrypoint))); }
  catch (error) { loadFailures.push({ entrypoint, error }); }
}

if (syntaxFailures.length || importFailures.length || dependencyFailures.length || exportFailures.length || loadFailures.length) {
  for (const failure of syntaxFailures) process.stderr.write(`Syntax: ${path.relative(root, failure.file)}\n${failure.stderr}\n`);
  for (const failure of importFailures) process.stderr.write(`Import: ${path.relative(root, failure.file)} -> ${failure.specifier}\n`);
  if (dependencyFailures.length) process.stderr.write(`Zero-dependency violation: ${dependencyFailures.join(', ')}\n`);
  for (const failure of exportFailures) process.stderr.write(`Export: ${failure.name} -> ${failure.target} does not exist\n`);
  for (const failure of loadFailures) process.stderr.write(`Load: ${failure.entrypoint}\n${failure.error?.stack || failure.error}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Checked ${files.length} JavaScript files, relative imports, package exports, entrypoints, and zero-dependency contract: OK\n`);
}

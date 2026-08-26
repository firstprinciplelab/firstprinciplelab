#!/usr/bin/env node
'use strict';

import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const scanRoots = ['src', 'config', 'bin', 'benchmarks', 'tools'];
const ignored = new Set(['node_modules', '.git', 'coverage', '.rawnode']);
const extensions = new Set(['.js', '.mjs', '.cjs']);
const importPattern = /(?:\bimport\s*(?:[^'"()]*?\sfrom\s*)?|\bexport\s+[^'"]*?\sfrom\s*|\bimport\s*\()\s*['"]([^'"]+)['"]/g;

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

function syntax(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code, stderr }));
  });
}

function portablePathKey(value) {
  return String(value)
    .split(/[\\/]+/)
    .map((segment) => segment.normalize('NFKC').toLowerCase().replace(/[ .]+$/g, ''))
    .join('/');
}

async function exists(file) { try { await access(file); return true; } catch { return false; } }
async function resolveRelative(importer, specifier) {
  if (!specifier.startsWith('.')) return true;
  const base = path.resolve(path.dirname(importer), specifier);
  const candidates = path.extname(base)
    ? [base]
    : [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, path.join(base, 'index.js'), path.join(base, 'index.mjs')];
  for (const candidate of candidates) if (await exists(candidate)) return true;
  return false;
}

const files = [];
for (const directory of scanRoots) await walk(path.join(root, directory), files);
files.sort();
const failures = [];
const portablePaths = new Map();
for (const file of files) {
  const relative = path.relative(root, file).split(path.sep).join('/');
  const key = portablePathKey(relative);
  const prior = portablePaths.get(key);
  if (prior && prior !== relative) failures.push({ type: 'portable-path-collision', file, prior, relative });
  else portablePaths.set(key, relative);
}

let cursor = 0;
const concurrency = Math.max(1, Math.min(8, Number(process.env.CHECK_CONCURRENCY) || 4));
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < files.length) {
    const result = await syntax(files[cursor++]);
    if (result.code !== 0) failures.push({ type: 'syntax', ...result });
  }
}));

for (const file of files) {
  const source = await readFile(file, 'utf8');
  importPattern.lastIndex = 0;
  for (let match; (match = importPattern.exec(source));) {
    if (!(await resolveRelative(file, match[1]))) failures.push({ type: 'import', file, specifier: match[1] });
  }
}

if (failures.length) {
  for (const failure of failures) {
    if (failure.type === 'portable-path-collision') {
      process.stderr.write(`portable-path-collision: ${failure.prior} <=> ${failure.relative}\n`);
      continue;
    }
    process.stderr.write(`${failure.type}: ${path.relative(root, failure.file)}${failure.specifier ? ` -> ${failure.specifier}` : ''}\n${failure.stderr || ''}`);
  }
  process.exitCode = 1;
} else process.stdout.write(`Checked ${files.length} JavaScript files, all relative imports, and portable path uniqueness: OK\n`);

#!/usr/bin/env node
'use strict';

import { access, readFile, readdir } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const scanRoots = ['src', 'bin', 'scripts', 'tools', 'benchmarks', 'config'];
const executableRoots = ['bin', 'scripts', 'tools', 'benchmarks'];
const ignored = new Set(['node_modules', '.git', 'coverage']);
const extensions = new Set(['.js', '.mjs', '.cjs']);
const importPattern = /(?:\bimport\s*(?:[^'"()]*?\sfrom\s*)?|\bexport\s+[^'"]*?\sfrom\s*|\bimport\s*\()\s*['"]([^'"]+)['"]/g;

async function walk(directory, output = []) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return output;
    throw error;
  }

  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile() && extensions.has(path.extname(entry.name))) output.push(absolute);
  }
  return output;
}

function syntaxCheck(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code, stderr }));
  });
}

async function exists(file) {
  try {
    await access(file, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function resolveRelative(importer, specifier) {
  const base = path.resolve(path.dirname(importer), specifier);
  const candidates = path.extname(base)
    ? [base]
    : [
        base,
        `${base}.js`,
        `${base}.mjs`,
        `${base}.cjs`,
        path.join(base, 'index.js'),
        path.join(base, 'index.mjs'),
        path.join(base, 'index.cjs'),
      ];

  for (const candidate of candidates) {
    if (await exists(candidate)) return path.normalize(candidate);
  }
  return null;
}

function exportTargets(definition, output = []) {
  if (typeof definition === 'string') {
    if (definition.startsWith('.')) output.push(definition);
    return output;
  }
  if (!definition || typeof definition !== 'object') return output;
  for (const value of Object.values(definition)) exportTargets(value, output);
  return output;
}

async function discoverEntryPoints(packageJson) {
  const entries = new Set();
  const add = async (target) => {
    if (typeof target !== 'string' || !target.startsWith('.')) return;
    const absolute = path.resolve(root, target);
    if (extensions.has(path.extname(absolute)) && await exists(absolute)) entries.add(absolute);
  };

  await add(packageJson.main);
  await add(packageJson.module);
  for (const definition of Object.values(packageJson.exports || {})) {
    for (const target of exportTargets(definition)) await add(target);
  }
  for (const target of Object.values(packageJson.bin || {})) await add(target);

  for (const directory of executableRoots) {
    for (const file of await walk(path.join(root, directory))) entries.add(file);
  }

  return Array.from(entries).sort();
}

async function validateReachableGraph(entryPoints) {
  const failures = [];
  const reachable = new Set();
  const queue = [...entryPoints];

  while (queue.length) {
    const file = path.normalize(queue.shift());
    if (reachable.has(file)) continue;
    reachable.add(file);

    let source;
    try {
      source = await readFile(file, 'utf8');
    } catch (error) {
      failures.push({ type: 'entry', file, error });
      continue;
    }

    importPattern.lastIndex = 0;
    for (let match; (match = importPattern.exec(source));) {
      const specifier = match[1];
      if (!specifier.startsWith('.')) continue;
      const target = await resolveRelative(file, specifier);
      if (!target) {
        failures.push({ type: 'import', file, specifier });
        continue;
      }
      if (extensions.has(path.extname(target)) && !reachable.has(target)) queue.push(target);
    }
  }

  return { failures, reachable };
}

const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const files = [];
for (const directory of scanRoots) await walk(path.join(root, directory), files);
files.sort();

const failures = [];
let cursor = 0;
const concurrency = Math.max(1, Math.min(8, Number(process.env.CHECK_CONCURRENCY) || 4));
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < files.length) {
    const result = await syntaxCheck(files[cursor++]);
    if (result.code !== 0) failures.push({ type: 'syntax', ...result });
  }
}));

const entryPoints = await discoverEntryPoints(packageJson);
const graph = await validateReachableGraph(entryPoints);
failures.push(...graph.failures);

if (failures.length) {
  for (const failure of failures) {
    const relative = path.relative(root, failure.file || root);
    process.stderr.write(
      `${failure.type}: ${relative}${failure.specifier ? ` -> ${failure.specifier}` : ''}\n${failure.stderr || failure.error?.stack || ''}`,
    );
  }
  process.exitCode = 1;
} else {
  const retained = files.length - graph.reachable.size;
  process.stdout.write(
    `Checked ${files.length} JavaScript files for syntax and ${graph.reachable.size} files in the public/executable import graph: OK (${retained} retained non-public files).\n`,
  );
}

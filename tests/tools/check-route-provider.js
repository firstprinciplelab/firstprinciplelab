#!/usr/bin/env node
'use strict';

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const sourceRoots = ['src/routes', 'src/foundation/providers', 'config'];
const ignored = new Set(['node_modules', '.git', 'reports']);
const importPattern = /(?:\bimport\s*(?:[^'"()]*?\sfrom\s*)?|\bexport\s+[^'"]*?\sfrom\s*|\bimport\s*\()\s*['"]([^'"]+)['"]/g;
const syncFsPattern = /\b(?:readFileSync|writeFileSync|statSync|lstatSync|readdirSync|accessSync|existsSync|mkdirSync|rmSync|unlinkSync|openSync)\b/;

async function walk(directory, files = []) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error?.code === 'ENOENT') return files; throw error; }
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, files);
    else if (entry.isFile() && entry.name.endsWith('.js')) files.push(absolute);
  }
  return files;
}

function syntax(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ file, code, stderr }));
  });
}

const files = [];
for (const directory of sourceRoots) await walk(path.join(root, directory), files);
files.sort();

const concurrency = Math.max(1, Math.min(8, Number(process.env.CHECK_CONCURRENCY) || 4));
const syntaxFailures = [];
let cursor = 0;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < files.length) {
    const result = await syntax(files[cursor++]);
    if (result.code !== 0) syntaxFailures.push(result);
  }
}));

const externalImports = [];
const syncFsViolations = [];
for (const file of files) {
  const source = await readFile(file, 'utf8');
  importPattern.lastIndex = 0;
  let match;
  while ((match = importPattern.exec(source))) {
    const specifier = match[1];
    if (specifier.startsWith('.') || specifier.startsWith('node:') || specifier.startsWith('#')) continue;
    externalImports.push({ file: path.relative(root, file), specifier });
  }
  if (file.includes(`${path.sep}src${path.sep}routes${path.sep}`) && syncFsPattern.test(source)) {
    syncFsViolations.push(path.relative(root, file));
  }
}

const failures = [];
for (const result of syntaxFailures) failures.push(`${path.relative(root, result.file)}\n${result.stderr}`);
for (const item of externalImports) failures.push(`External runtime import: ${item.file} -> ${item.specifier}`);
for (const file of syncFsViolations) failures.push(`Synchronous filesystem API in route runtime: ${file}`);

if (failures.length) {
  process.stderr.write(`${failures.join('\n')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write([
    `Route provider source check: OK`,
    `JavaScript files checked: ${files.length}`,
    `External runtime dependencies: 0`,
    `Synchronous route-runtime filesystem calls: 0`,
  ].join('\n') + '\n');
}

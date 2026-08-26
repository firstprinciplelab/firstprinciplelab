#!/usr/bin/env node
'use strict';

import { access, readFile } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { walk } from './lib/files.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scanRoots = ['overlay', 'tools', 'tests', 'source-baseline'];
const extensions = new Set(['.js', '.mjs']);
const importPattern = /(?:\bimport\s*(?:[^'"()]*?\sfrom\s*)?|\bexport\s+[^'"]*?\sfrom\s*|\bimport\s*\()\s*['"]([^'"]+)['"]/g;
const targetOnlyImports = new Set([
  'overlay/src/console/commands/LiveBenchCommand.js|../../live/src/testing/LiveTestCase.js',
  'overlay/src/console/commands/LiveTestCommand.js|../../live/src/testing/LiveTestCase.js',
]);
const failures = [];
const files = [];

for (const directory of scanRoots) {
  files.push(...await walk(path.join(root, directory), {
    optional: true,
    filter: (file) => extensions.has(path.extname(file)),
  }));
}
files.sort();

let cursor = 0;
const concurrency = Math.max(1, Math.min(8, Number(process.env.CHECK_CONCURRENCY) || 4));
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < files.length) {
    const file = files[cursor++];
    const result = await syntaxCheck(file);
    if (result.code !== 0) failures.push({ type: 'syntax', file, message: result.stderr });
  }
}));

for (const file of files) {
  // The immutable baseline is validated for syntax only. Some relative imports
  // intentionally resolve only after it is placed under a full RawNode root.
  if (file.startsWith(path.join(root, 'source-baseline'))) continue;
  const source = await readFile(file, 'utf8');
  importPattern.lastIndex = 0;
  for (let match; (match = importPattern.exec(source));) {
    const specifier = match[1];
    if (!specifier.startsWith('.')) continue;
    const key = `${path.relative(root, file).split(path.sep).join('/')}|${specifier}`;
    if (targetOnlyImports.has(key)) continue;
    if (!(await resolveRelative(file, specifier))) failures.push({ type: 'import', file, specifier, message: 'Relative import target does not exist.' });
  }
}

const consoleFiles = files.filter((file) => file.startsWith(path.join(root, 'overlay', 'src', 'console')));
const syncPattern = /\b(?:readFileSync|writeFileSync|appendFileSync|readdirSync|statSync|lstatSync|existsSync|mkdirSync|rmSync|unlinkSync|copyFileSync|renameSync)\b/;
const hardExitPattern = /\bprocess\.exit\s*\(/;
for (const file of consoleFiles) {
  const source = await readFile(file, 'utf8');
  if (syncPattern.test(source)) failures.push({ type: 'non-blocking', file, message: 'Synchronous filesystem API found in console runtime.' });
  if (hardExitPattern.test(source)) failures.push({ type: 'lifecycle', file, message: 'Direct process.exit() found in console runtime.' });
}

const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
for (const group of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
  if (pkg[group] && Object.keys(pkg[group]).length) failures.push({ type: 'zero-dependency', file: path.join(root, 'package.json'), message: `${group} must remain empty.` });
}

try {
  const api = await import(`${pathToFileURL(path.join(root, 'overlay', 'src', 'console', 'index.js')).href}?check=${Date.now()}`);
  const baseline = JSON.parse(await readFile(path.join(root, 'contracts', 'v1-public-manifest.json'), 'utf8'));
  for (const name of baseline.namedExports || []) {
    if (!(name in api)) failures.push({ type: 'compatibility', file: path.join(root, 'overlay', 'src', 'console', 'index.js'), message: `Missing V1 export: ${name}` });
  }
} catch (error) {
  failures.push({ type: 'public-load', file: path.join(root, 'overlay', 'src', 'console', 'index.js'), message: error?.stack || String(error) });
}

if (failures.length) {
  for (const failure of failures) {
    process.stderr.write(`${failure.type}: ${path.relative(root, failure.file)}${failure.specifier ? ` -> ${failure.specifier}` : ''}\n${failure.message || ''}\n`);
  }
  process.exitCode = 1;
} else {
  process.stdout.write(`Checked ${files.length} JavaScript modules, relative imports, public load, V1 exports, non-blocking console paths, lifecycle ownership, and zero-dependency contract: OK\n`);
}

function syntaxCheck(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('close', (code) => resolve({ code, stderr }));
  });
}
async function resolveRelative(importer, specifier) {
  const base = path.resolve(path.dirname(importer), specifier);
  const candidates = path.extname(base)
    ? [base]
    : [base, `${base}.js`, `${base}.mjs`, path.join(base, 'index.js'), path.join(base, 'index.mjs')];
  for (const candidate of candidates) {
    try { await access(candidate, fsConstants.F_OK); return candidate; } catch {}
  }
  return null;
}

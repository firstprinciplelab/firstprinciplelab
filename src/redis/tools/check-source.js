#!/usr/bin/env node
'use strict';

import { builtinModules } from 'node:module';
import { spawn } from 'node:child_process';
import { access, readFile, readdir, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const SKIP_DIRS = new Set(['.git', 'node_modules', 'coverage', 'dist']);
const RUNTIME_DIRS = new Set([
  'commands', 'compatibility', 'config', 'core', 'dispatch', 'doctor', 'features', 'observability',
  'pool', 'protocol', 'public', 'security', 'skins', 'topology', 'utils',
]);
const BUILTINS = new Set([
  ...builtinModules,
  ...builtinModules.map((name) => `node:${name}`),
]);
const IMPORT_PATTERN = /(?:\bimport\s+(?:[^'";]*?\s+from\s*)?|\bexport\s+[^'";]*?\s+from\s*|\bimport\s*\()\s*['"]([^'"]+)['"]/g;
const SYNC_FS_PATTERN = /\b(?:readFileSync|writeFileSync|appendFileSync|openSync|closeSync|statSync|lstatSync|readdirSync|mkdirSync|rmSync|rmdirSync|renameSync|copyFileSync|accessSync|existsSync|realpathSync|createWriteStream\s*\([^)]*\{[^}]*flags\s*:\s*['"](?:as|rs\+?)['"])/g;

function relative(file) {
  return path.relative(ROOT, file) || '.';
}

async function walk(directory, output = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(absolute, output);
    else if (entry.isFile()) output.push(absolute);
  }
  return output;
}

function runNodeCheck(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--check', file], {
      cwd: ROOT,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => resolve({ file, ok: false, error }));
    child.on('close', (code) => resolve({ file, ok: code === 0, stderr }));
  });
}

async function syntaxCheck(files) {
  const jsFiles = files.filter((file) => file.endsWith('.js'));
  const concurrency = Math.max(1, Math.min(8, Number(process.env.CHECK_CONCURRENCY) || os.availableParallelism?.() || 4));
  const failures = [];
  let cursor = 0;

  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (cursor < jsFiles.length) {
      const index = cursor++;
      const result = await runNodeCheck(jsFiles[index]);
      if (!result.ok) failures.push(result);
    }
  }));

  return { checked: jsFiles.length, failures };
}

function exportTarget(entry) {
  if (typeof entry === 'string') return entry;
  if (!entry || typeof entry !== 'object') return null;
  return entry.import || entry.default || null;
}

async function packageContract(pkg) {
  const failures = [];
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    const names = Object.keys(pkg[field] || {});
    if (names.length) failures.push(`Zero-dependency contract violated by ${field}: ${names.join(', ')}`);
  }

  if (pkg.type !== 'module') failures.push('package.json must use "type": "module".');
  if (!pkg.engines?.node) failures.push('package.json must declare engines.node.');

  const importTargets = [];
  for (const [specifier, entry] of Object.entries(pkg.exports || {})) {
    const target = exportTarget(entry);
    if (!target) {
      failures.push(`Export ${specifier} does not declare an import/default target.`);
      continue;
    }
    const targetPath = path.resolve(ROOT, target);
    try { await access(targetPath); }
    catch { failures.push(`Export ${specifier} points to missing target ${target}.`); continue; }

    if (target.endsWith('.js')) importTargets.push({ specifier, targetPath });

    if (entry && typeof entry === 'object' && entry.types) {
      try { await access(path.resolve(ROOT, entry.types)); }
      catch { failures.push(`Export ${specifier} points to missing declaration ${entry.types}.`); }
    }
  }

  if (pkg.types) {
    try { await access(path.resolve(ROOT, pkg.types)); }
    catch { failures.push(`Package root types file is missing: ${pkg.types}.`); }
  }

  for (const [name, target] of Object.entries(pkg.bin || {})) {
    const absolute = path.resolve(ROOT, target);
    try {
      const details = await stat(absolute);
      if (!details.isFile()) failures.push(`Binary ${name} is not a file: ${target}.`);
      const head = (await readFile(absolute, 'utf8')).slice(0, 64);
      if (!head.startsWith('#!/usr/bin/env node')) failures.push(`Binary ${name} is missing a Node shebang.`);
    } catch {
      failures.push(`Binary ${name} is missing: ${target}.`);
    }
  }

  for (const { specifier, targetPath } of importTargets) {
    try {
      await import(`${pathToFileURL(targetPath).href}?check=${Date.now()}-${encodeURIComponent(specifier)}`);
    } catch (error) {
      failures.push(`Export ${specifier} failed to import: ${error?.stack || error}`);
    }
  }

  return { failures, importTargets: importTargets.length };
}

async function importAndHotPathChecks(files, packageName) {
  const failures = [];
  let scanned = 0;
  for (const file of files) {
    if (!file.endsWith('.js')) continue;
    const rel = relative(file);
    if (rel.startsWith('tests/') || rel.startsWith('benchmarks/') || rel.startsWith('tools/')) continue;
    scanned++;
    const source = await readFile(file, 'utf8');

    IMPORT_PATTERN.lastIndex = 0;
    let match;
    while ((match = IMPORT_PATTERN.exec(source))) {
      const specifier = match[1];
      if (
        specifier.startsWith('./') ||
        specifier.startsWith('../') ||
        specifier.startsWith('node:') ||
        BUILTINS.has(specifier) ||
        specifier === packageName ||
        specifier.startsWith(`${packageName}/`)
      ) continue;
      failures.push(`${rel} imports external package "${specifier}".`);
    }

    const top = rel.split(path.sep)[0];
    const runtime = rel === 'client.js' || rel === 'index.js' || RUNTIME_DIRS.has(top);
    if (runtime) {
      SYNC_FS_PATTERN.lastIndex = 0;
      const syncMatches = source.match(SYNC_FS_PATTERN);
      if (syncMatches?.length) failures.push(`${rel} uses synchronous filesystem API(s): ${Array.from(new Set(syncMatches)).join(', ')}.`);
    }
  }
  return { scanned, failures };
}

async function main() {
  const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  const files = await walk(ROOT);
  const syntax = await syntaxCheck(files);
  const contract = await packageContract(pkg);
  const source = await importAndHotPathChecks(files, pkg.name);

  const failures = [
    ...syntax.failures.map((item) => `${relative(item.file)}\n${item.stderr || item.error?.stack || item.error}`),
    ...contract.failures,
    ...source.failures,
  ];

  if (failures.length) {
    process.stderr.write(`RawNode Redis source check failed (${failures.length} issue${failures.length === 1 ? '' : 's'}):\n\n`);
    for (const failure of failures) process.stderr.write(`- ${failure}\n`);
    process.exitCode = 1;
    return;
  }

  process.stdout.write([
    'RawNode Redis source check: OK',
    `  JavaScript syntax: ${syntax.checked} files`,
    `  Runtime import scan: ${source.scanned} files`,
    `  Public exports imported: ${contract.importTargets}`,
    '  Zero external dependencies: enforced',
    '  Synchronous filesystem APIs in runtime hot paths: none',
    '',
  ].join('\n'));
}

await main();

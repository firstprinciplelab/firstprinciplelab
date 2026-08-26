#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flags = new Set(args.filter((value) => value.startsWith('--')));
const positional = args.filter((value) => !value.startsWith('--'));
const projectRoot = path.resolve(positional[0] || process.cwd());
const dryRun = flags.has('--dry-run');
const withTests = flags.has('--with-tests');
const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupRoot = path.join(projectRoot, 'storage', 'framework', 'patch-backups', `RawNode-Performance-Hotfix-1.0.0-${timestamp}`);

const runtimeFiles = Object.freeze([
  'src/access/AccessManager.js',
  'src/foundation/providers/ViewServiceProvider.js',
  'src/view/index.js',
  'src/view/fs/loader.js',
  'src/view/cache/ViewCacheManager.js',
  'src/rawmongo/operations/executor.js',
  'src/foundation/providers/MongoServiceProvider.js',
  'config/rawmongo.js',
]);

const testFiles = Object.freeze([
  'tests/performance/AccessManagerHotPath.test.js',
  'tests/performance/RawMongoObservabilityHotPath.test.js',
  'tests/performance/ViewAccessMemoization.test.js',
  'tests/performance/ViewCompiledCache.test.js',
]);

async function exists(file) {
  try { return (await stat(file)).isFile(); } catch { return false; }
}

async function sha256(file) {
  return createHash('sha256').update(await readFile(file)).digest('hex');
}

async function assertProjectRoot() {
  const expected = [
    path.join(projectRoot, 'src'),
    path.join(projectRoot, 'config'),
  ];
  for (const directory of expected) {
    try {
      if (!(await stat(directory)).isDirectory()) throw new Error();
    } catch {
      throw new Error(`Project root is invalid; expected directory: ${directory}`);
    }
  }
}

async function installFile(relative) {
  const source = path.join(packageRoot, relative);
  const target = path.join(projectRoot, relative);
  if (!await exists(source)) throw new Error(`Hotfix payload is missing: ${relative}`);

  const existed = await exists(target);
  const before = existed ? await sha256(target) : null;
  const after = await sha256(source);
  const unchanged = before === after;

  if (!dryRun && !unchanged) {
    if (existed) {
      const backup = path.join(backupRoot, relative);
      await mkdir(path.dirname(backup), { recursive: true });
      await copyFile(target, backup);
    }
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(source, target);
  }

  return { relative, existed, unchanged, before, after };
}

await assertProjectRoot();
const selected = withTests ? [...runtimeFiles, ...testFiles] : [...runtimeFiles];
const files = [];
for (const relative of selected) files.push(await installFile(relative));

if (!dryRun) {
  await mkdir(backupRoot, { recursive: true });
  await writeFile(path.join(backupRoot, 'installation.json'), `${JSON.stringify({
    hotfix: 'RawNode-Performance-Hotfix-1.0.0',
    installedAt: new Date().toISOString(),
    projectRoot,
    files,
  }, null, 2)}\n`);
}

process.stdout.write(`${JSON.stringify({
  ok: true,
  hotfix: 'RawNode-Performance-Hotfix-1.0.0',
  projectRoot,
  dryRun,
  withTests,
  changed: files.filter((file) => !file.unchanged).length,
  unchanged: files.filter((file) => file.unchanged).length,
  backupRoot: dryRun ? null : backupRoot,
  environmentMerged: false,
  next: 'Merge performance.env.example into one canonical .env block, restart Node, and load the same page twice.',
}, null, 2)}\n`);
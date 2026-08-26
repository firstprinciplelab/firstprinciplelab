#!/usr/bin/env node
'use strict';

import { access, copyFile, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const targetRoot = path.resolve(process.argv[2] || process.cwd());
const backupSuffix = `.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;

const files = [
  'config/importmap.js',
  'src/foundation/providers/ViewServiceProvider.js',
  'src/view/index.js',
  'src/view/ViewServiceProvider.js',
  'src/view/importmap/ImportMapCommands.js',
  'src/view/importmap/ImportMapError.js',
  'src/view/importmap/ImportMapManager.js',
  'src/view/importmap/ImportMapPolicy.js',
  'src/view/importmap/index.js',
  'src/view/importmap/index.d.ts',
  'tests/importmap.test.js',
  'docs/browser-import-maps.md',
];

async function exists(file) {
  try { await access(file); return true; }
  catch { return false; }
}

const rootStat = await stat(targetRoot).catch(() => null);
if (!rootStat?.isDirectory()) throw new Error(`Target is not a directory: ${targetRoot}`);

const installed = [];
const backups = [];

for (const relative of files) {
  const source = path.join(packageRoot, relative);
  const target = path.join(targetRoot, relative);
  await mkdir(path.dirname(target), { recursive: true });

  if (await exists(target)) {
    const backup = `${target}${backupSuffix}`;
    await copyFile(target, backup);
    backups.push(path.relative(targetRoot, backup));
  }

  await copyFile(source, target);
  installed.push(relative);
}

process.stdout.write(`${JSON.stringify({
  ok: true,
  targetRoot,
  installed,
  backups,
}, null, 2)}\n`);

#!/usr/bin/env node
'use strict';

import { access, copyFile, mkdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const targetRoot = path.resolve(process.argv[2] || process.cwd());
const dryRun = process.argv.includes('--dry-run');
const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupRoot = path.join(targetRoot, 'storage', 'backups', 'rawnode-rmvc-vuexy', timestamp);

const files = [
  'config/importmap.rmvc.additions.js',
  'routes/rmvc.example.js',
  'resources/views/layouts/rmvc.rnv',
  'resources/views/rmvc/index.rnv',
  'resources/assets/css/rmvc.css',
  'tests/rmvc-core.test.js',
];

async function walk(directory, prefix = '') {
  const output = [];
  const entries = await import('node:fs/promises').then(({ readdir }) => readdir(directory, { withFileTypes: true }));
  for (const entry of entries) {
    const relative = path.join(prefix, entry.name);
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) output.push(...await walk(absolute, relative));
    else if (entry.isFile()) output.push(relative);
  }
  return output;
}

files.push(...(await walk(path.join(sourceRoot, 'resources', 'assets', 'js', 'rmvc'), 'resources/assets/js/rmvc')));

async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

let copied = 0;
let backedUp = 0;

for (const relative of files) {
  const source = path.join(sourceRoot, relative);
  const target = path.join(targetRoot, relative);

  if (!(await exists(source))) throw new Error(`Installer source file is missing: ${relative}`);

  if (await exists(target)) {
    const backup = path.join(backupRoot, relative);
    process.stdout.write(`${dryRun ? '[dry-run] ' : ''}backup ${relative}\n`);
    if (!dryRun) {
      await mkdir(path.dirname(backup), { recursive: true });
      await copyFile(target, backup);
    }
    backedUp++;
  }

  process.stdout.write(`${dryRun ? '[dry-run] ' : ''}install ${relative}\n`);
  if (!dryRun) {
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(source, target);
  }
  copied++;
}

if (!dryRun) {
  const layout = await readFile(path.join(targetRoot, 'resources/views/layouts/rmvc.rnv'), 'utf8');
  if (!layout.includes('@importmap') || !layout.includes('data-router-outlet')) {
    throw new Error('Post-install layout validation failed.');
  }
}

process.stdout.write(`\nRawNode RMVC example ${dryRun ? 'previewed' : 'installed'}: ${copied} files, ${backedUp} backups.\n`);
process.stdout.write('Next: merge config/importmap.rmvc.additions.js into config/importmap.js and register routes/rmvc.example.js.\n');
``
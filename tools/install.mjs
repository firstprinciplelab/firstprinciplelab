#!/usr/bin/env node
'use strict';

import { access, copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const positional = process.argv.slice(2).find((value) => !value.startsWith('--'));
const targetRoot = path.resolve(positional || process.cwd());
const dryRun = process.argv.includes('--dry-run');
const skipTest = process.argv.includes('--skip-test');
const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupRoot = path.join(
  targetRoot,
  'storage',
  'backups',
  'rawnode-rmvc-reactive-loop-fix',
  timestamp,
);

const files = Object.freeze([
  'resources/assets/js/reactive/libs/create-cache.js',
  'resources/assets/js/reactive/libs/reactive-map.js',
  'resources/assets/js/reactive/core/Store.js',
  'resources/assets/js/rmvc/controllers/DashboardController.js',
  'resources/assets/js/rmvc/controllers/ProjectController.js',
  'tests/rmvc-reactive-loop.test.js',
  'tools/validate.mjs',
]);

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd || targetRoot,
      env: { ...process.env, ...(options.env || {}) },
      stdio: 'inherit',
      windowsHide: true,
    });

    child.once('error', reject);
    child.once('close', (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }

      const suffix = signal ? ` (signal ${signal})` : '';
      reject(new Error(`${command} ${args.join(' ')} failed with exit code ${code}${suffix}`));
    });
  });
}

let copied = 0;
let backedUp = 0;

for (const relative of files) {
  const source = path.join(sourceRoot, relative);
  const target = path.join(targetRoot, relative);

  if (!(await exists(source))) {
    throw new Error(`Installer source file is missing: ${relative}`);
  }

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

if (!dryRun && !skipTest) {
  process.stdout.write('\nRunning the RMVC reactive-loop regression test…\n');
  await run(process.execPath, ['--test', 'tests/rmvc-reactive-loop.test.js']);
}

process.stdout.write(
  `\nRawNode RMVC reactive-loop fix ${dryRun ? 'previewed' : 'installed'}: ` +
  `${copied} files, ${backedUp} backups.\n`,
);

if (!dryRun) {
  process.stdout.write(`Backups: ${backupRoot}\n`);
  if (skipTest) {
    process.stdout.write('Regression test skipped by --skip-test.\n');
  } else {
    process.stdout.write('Reactive-loop regression test: OK\n');
  }
}

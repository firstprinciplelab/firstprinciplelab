#!/usr/bin/env node
'use strict';

import fsp from 'node:fs/promises';
import path from 'node:path';

import {
  assertInside,
  comparisonReport,
  exists,
  loadSnapshot,
  parseFlags,
  printJson,
} from './migration-lib.mjs';

const { options } = parseFlags();
const root = path.resolve(options.root || process.cwd());
const manifestPath = path.join(root, '.rawnode-env-install.json');
let original = options.original ? path.resolve(root, options.original) : null;

if (!original && await exists(manifestPath)) {
  const manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8'));
  if (manifest.backupRoot) original = path.join(path.resolve(manifest.backupRoot), '.env');
}

if (!original) {
  const candidates = [
    path.join(root, '.env.monolithic.backup'),
    path.join(root, '.env.backup'),
  ];
  for (const candidate of candidates) {
    if (await exists(candidate)) { original = candidate; break; }
  }
}

if (!original || !await exists(original)) {
  throw new Error('Original monolithic .env was not found. Pass --original <path> or run after the installer created its backup manifest.');
}

assertInside(root, path.join(root, '.env'), 'active environment');
const before = await loadSnapshot(original, { monolithic: true });
const active = await loadSnapshot(root);
const report = comparisonReport(before, active);

let secretMode = null;
const secretFile = path.join(root, '.env.secrets.local');
if (await exists(secretFile)) {
  const fileStat = await fsp.stat(secretFile);
  secretMode = `0${(fileStat.mode & 0o777).toString(8)}`;
}

const output = {
  ...report,
  original,
  root,
  secretFileMode: secretMode,
  secretFilePermissionsOk: secretMode === null || secretMode === '0600',
};
output.ok = output.equal && output.unresolved.length === 0 && output.cycles.length === 0 && output.secretFilePermissionsOk;

printJson(output);
if (!output.ok) process.exitCode = 2;

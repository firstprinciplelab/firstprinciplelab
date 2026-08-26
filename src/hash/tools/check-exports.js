#!/usr/bin/env node
'use strict';

import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const expectations = Object.freeze({
  '.': ['default', 'Hash', 'HashManager', 'LegacyHash', 'HashRuntime', 'KdfScheduler', 'KdfWorkerPool', 'HashPolicy', 'PepperKeyring', 'HashCalibrator', 'HashMigrationPlanner'],
  './core': ['default', 'password', 'sum', 'hmac'],
  './hash': ['default', 'Hash', 'HashManager'],
  './legacy': ['default', 'LegacyHash'],
  './integrations': ['HashServiceProvider', 'AuthHasherAdapter', 'HashDoctorCommand', 'HashMigrationPlanCommand'],
  './operations': ['HashCalibrator', 'HashBenchmarker', 'HashMigrationPlanner'],
  './console': ['HashDoctorCommand', 'HashBenchmarkCommand', 'HashMigrationPlanCommand'],
  './testing': ['createTestHash', 'MemoryPepperResolver', 'FIXED_SALT'],
  './config': ['default', 'validateHashConfig', 'assertHashConfig'],
  './errors': ['HashError', 'HashConfigurationError', 'HashWorkerError'],
});

let checked = 0;
for (const [subpath, entry] of Object.entries(pkg.exports || {})) {
  if (subpath === './package.json') continue;
  const importPath = typeof entry === 'string' ? entry : entry?.import;
  if (!importPath) throw new Error(`${subpath} has no import target`);
  const absolute = path.join(root, importPath.replace(/^\.\//, ''));
  if (!(await stat(absolute)).isFile()) throw new Error(`Missing export target: ${importPath}`);
  const module = await import(`${pathToFileURL(absolute).href}?exports=${checked}`);
  for (const name of expectations[subpath] || []) {
    if (!(name in module)) throw new Error(`${subpath} should export ${name}`);
  }
  const typesPath = typeof entry === 'object' ? entry.types : null;
  if (typesPath) {
    const types = path.join(root, typesPath.replace(/^\.\//, ''));
    if (!(await stat(types)).isFile()) throw new Error(`Missing declaration target: ${typesPath}`);
  }
  checked++;
}

const rootModule = await import(`${pathToFileURL(path.join(root, 'index.js')).href}?cleanup=exports`);
await rootModule.default?.dispose?.({ drain: false });
process.stdout.write(`Checked ${checked} package exports and declarations: OK\n`);

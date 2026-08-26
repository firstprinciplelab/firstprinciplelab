#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { access, readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const failures = [];

async function checkTarget(subpath, condition, relative) {
  const file = path.resolve(root, relative);
  try { if (!(await stat(file)).isFile()) throw new Error('not a file'); }
  catch { failures.push(`${subpath} (${condition}) points to missing ${relative}`); return; }
  try {
    if (condition === 'import') await import(`${pathToFileURL(file).href}?check=${Date.now()}`);
    else if (condition === 'require' && subpath !== './register') require(file);
  } catch (error) {
    failures.push(`${subpath} (${condition}) failed to load ${relative}: ${error?.stack || error}`);
  }
}

for (const [subpath, entry] of Object.entries(pkg.exports || {})) {
  if (typeof entry === 'string') { await checkTarget(subpath, 'default', entry); continue; }
  for (const condition of ['types', 'import', 'require', 'default']) {
    if (typeof entry?.[condition] !== 'string') continue;
    if (condition === 'types') {
      try { await access(path.resolve(root, entry[condition])); }
      catch { failures.push(`${subpath} (types) points to missing ${entry[condition]}`); }
    } else await checkTarget(subpath, condition, entry[condition]);
  }
}

for (const [name, relative] of Object.entries(pkg.bin || {})) {
  const file = path.resolve(root, relative);
  try {
    const source = await readFile(file, 'utf8');
    const info = await stat(file);
    if (!source.startsWith('#!/usr/bin/env node\n')) failures.push(`bin ${name} has no first-byte Node shebang`);
    if ((info.mode & 0o111) === 0) failures.push(`bin ${name} is not executable`);
  } catch { failures.push(`bin ${name} points to missing ${relative}`); }
}

for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
  if (Object.keys(pkg[field] || {}).length) failures.push(`${field} violates the zero-dependency contract`);
}

try {
  const esm = await import(`${pathToFileURL(path.join(root, 'index.mjs')).href}?surface=${Date.now()}`);
  const cjs = require(path.join(root, 'index.cjs'));
  const required = ['describe', 'test', 'it', 'expect', 'mock', 'run', 'runRegistered', 'defineConfig', 'HttpHarness', 'SnapshotManager'];
  for (const name of required) {
    if (!(name in esm)) failures.push(`ESM root is missing ${name}`);
    if (!(name in cjs) && !['HttpHarness', 'SnapshotManager'].includes(name)) failures.push(`CJS compatibility root is missing ${name}`);
  }
} catch (error) { failures.push(`Root surface failed to load: ${error?.stack || error}`); }

if (failures.length) {
  for (const failure of failures) process.stderr.write(`${failure}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Package gate: ${Object.keys(pkg.exports).length} export paths and ${Object.keys(pkg.bin).length} executables are valid.\n`);
}

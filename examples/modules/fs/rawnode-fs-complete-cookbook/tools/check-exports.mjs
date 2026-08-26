#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { access, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const packageRoot = path.join(root, 'vendor/rawnode-fs');
const pkg = JSON.parse(await readFile(path.join(packageRoot, 'package.json'), 'utf8'));
const failures = [];
let imported = 0;

for (const [subpath, definition] of Object.entries(pkg.exports || {})) {
  const target = typeof definition === 'string' ? definition : definition?.import;
  const types = typeof definition === 'object' ? definition?.types : null;
  if (subpath === './package.json') {
    try { await access(path.join(packageRoot, target)); } catch { failures.push(`${subpath}: missing ${target}`); }
    continue;
  }
  if (!target) { failures.push(`${subpath}: import target missing`); continue; }
  try { await import(pathToFileURL(path.resolve(packageRoot, target)).href); imported++; }
  catch (error) { failures.push(`${subpath} -> ${target}: ${error?.stack || error}`); }
  if (types) try { await access(path.resolve(packageRoot, types)); } catch { failures.push(`${subpath}: declaration missing ${types}`); }
}

const fsModule = await import(pathToFileURL(path.join(packageRoot, 'src/fs/index.js')).href);
for (const name of ['RNFS','createRNFS','RNFSServiceProvider','FileSystemServiceProvider','Storage','Files','FileSystem','PolicyEngine','Metrics','AuditLogger','MemoryMetadata','RawMongoMetadata']) {
  if (!(name in fsModule)) failures.push(`root export missing: ${name}`);
}
if (fsModule.HttpReadOnlyDriver !== fsModule.HttpReadonlyDriver) failures.push('HTTP compatibility aliases do not resolve to one implementation');

if (failures.length) {
  failures.forEach((failure) => process.stderr.write(`${failure}\n`));
  process.exitCode = 1;
} else process.stdout.write(`Validated ${imported} RNFS JavaScript export targets, ${Object.keys(pkg.exports).length} package entries, and compatibility aliases: OK\n`);

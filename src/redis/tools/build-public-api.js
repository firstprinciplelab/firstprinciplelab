#!/usr/bin/env node
'use strict';

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const subpaths = {};

for (const [subpath, definition] of Object.entries(pkg.exports || {})) {
  const target = typeof definition === 'string' ? definition : definition?.import || definition?.default;
  if (!target || !target.endsWith('.js')) continue;
  const module = await import(`${pathToFileURL(path.resolve(root, target)).href}?public-api=build`);
  const names = Object.keys(module).sort();
  const prototypes = {};
  for (const name of names) {
    const value = module[name];
    if (typeof value !== 'function' || !value.prototype) continue;
    const methods = Object.getOwnPropertyNames(value.prototype)
      .filter((method) => method !== 'constructor')
      .sort();
    if (methods.length) prototypes[name] = methods;
  }
  subpaths[subpath] = { target, exports: names, prototypes };
}

const manifest = {
  schemaVersion: 1,
  package: pkg.name,
  sourceRevision: 'rawnode-redis@2026-08-28/batch-1',
  subpaths,
};
await writeFile(path.join(root, 'PUBLIC_API.json'), `${JSON.stringify(manifest, null, 2)}\n`);
process.stdout.write(`Public API manifest written: ${Object.keys(subpaths).length} subpaths\n`);

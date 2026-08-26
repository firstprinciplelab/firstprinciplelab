#!/usr/bin/env node
'use strict';

import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import process from 'node:process';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const failures = [];
const imported = [];

async function importOne(relative) {
  try {
    const namespace = await import(pathToFileURL(path.join(root, relative)).href);
    imported.push({ relative, exports: Object.keys(namespace).length });
  } catch (error) {
    failures.push({ relative, error });
  }
}

const publicTargets = [
  'vendor/rawmongo/index.js',
  'vendor/rawmongo/public/core.js',
  'vendor/rawmongo/public/driver.js',
  'vendor/rawmongo/public/orm.js',
  'vendor/rawmongo/public/enterprise.js',
  'vendor/rawmongo/public/migrations.js',
  'vendor/rawmongo/public/gridfs.js',
  'vendor/rawmongo/public/observability.js',
  'vendor/rawmongo/public/extensions.js',
  'vendor/rawmongo/public/integrations.js',
  'vendor/rawmongo/public/testing.js',
  'vendor/rawmongo/public/config.js',
  'vendor/rawmongo/public/console.js',
  'vendor/rawmongo/public/compat.js',
  'vendor/rawmongo/studio/index.js',
  'vendor/adapters/bson-root.mjs',
  'vendor/adapters/bson-ejson.mjs',
  'vendor/adapters/bson-document.mjs',
  'vendor/adapters/bson-stream.mjs',
  'vendor/adapters/bson-rawmongo.mjs',
  'vendor/adapters/bson-security.mjs',
  'vendor/adapters/bson-memory.mjs',
  'vendor/adapters/bson-workers.mjs',
  'vendor/adapters/bson-testing.mjs',
];

for (const target of publicTargets) await importOne(target);

const exampleRoot = path.join(root, 'examples');
for (const entry of (await readdir(exampleRoot, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
  if (!entry.isDirectory() || !/^\d{3}-/.test(entry.name)) continue;
  const relative = `examples/${entry.name}/index.js`;
  try { if ((await stat(path.join(root, relative))).isFile()) await importOne(relative); }
  catch {}
}

for (const application of ['article-platform', 'multi-tenant-commerce', 'enterprise-operations']) {
  const target = `applications/${application}/src/index.js`;
  try { if ((await stat(path.join(root, target))).isFile()) await importOne(target); }
  catch {}
}

if (failures.length) {
  for (const failure of failures) process.stderr.write(`${failure.relative}: ${failure.error?.stack || failure.error}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Module imports: OK (${imported.length} entrypoints/examples/applications)\n`);
}

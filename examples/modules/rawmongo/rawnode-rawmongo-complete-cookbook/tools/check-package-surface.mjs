#!/usr/bin/env node
'use strict';

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import process from 'node:process';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const expected = JSON.parse(await readFile(path.join(root, 'source-audit/rawmongo-export-surface.json'), 'utf8'));
const failures = [];

for (const [relative, descriptor] of Object.entries(expected)) {
  const names = Array.isArray(descriptor) ? descriptor : descriptor?.exports || [];
  try {
    const module = await import(pathToFileURL(path.join(root, 'vendor/rawmongo', relative)).href);
    for (const name of names) assert.ok(name in module, `${relative} is missing export ${name}`);
  } catch (error) {
    failures.push({ relative, error });
  }
}

const requiredAliases = [
  '#rawmongo', '#rawmongo/core', '#rawmongo/driver', '#rawmongo/orm',
  '#rawmongo/enterprise', '#rawmongo/migrations', '#rawmongo/gridfs',
  '#rawmongo/observability', '#rawmongo/extensions', '#rawmongo/integrations',
  '#rawmongo/testing', '#rawmongo/config', '#rawmongo/console', '#rawmongo/compat',
  '#rawmongo/studio', '#bson', '#bson/ejson', '#bson/document', '#bson/stream',
  '#bson/rawmongo', '#bson/security', '#bson/memory', '#bson/workers', '#bson/testing',
];
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
for (const name of requiredAliases) {
  if (!Object.prototype.hasOwnProperty.call(pkg.imports || {}, name)) {
    failures.push({ relative: 'package.json', error: new Error(`Missing import map alias ${name}`) });
  }
}

if (failures.length) {
  for (const failure of failures) process.stderr.write(`${failure.relative}: ${failure.error?.stack || failure.error}\n`);
  process.exitCode = 1;
} else {
  const expectedExports = Object.values(expected).reduce((sum, descriptor) => sum + (Array.isArray(descriptor) ? descriptor.length : descriptor?.exports?.length || 0), 0);
  process.stdout.write(`Public surface: OK (${Object.keys(expected).length} entrypoints, ${expectedExports} declared exports)\n`);
}

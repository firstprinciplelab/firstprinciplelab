'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('package keeps the zero-dependency contract and publishes declarations', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.dependencies, {});
  assert.deepEqual(pkg.optionalDependencies, {});
  assert.deepEqual(pkg.peerDependencies, {});
  for (const definition of Object.values(pkg.exports)) {
    if (!definition || typeof definition !== 'object' || !definition.types) continue;
    assert.equal((await stat(path.resolve(root, definition.types))).isFile(), true, `missing declaration ${definition.types}`);
  }
  assert.ok(pkg.files.includes('examples'));
  assert.equal((await stat(path.join(root, 'examples/environment.enterprise.example'))).isFile(), true);
  assert.equal((await stat(path.join(root, 'examples/config-env.schema.json'))).isFile(), true);
});

test('CLI shebang is first byte and executable', async () => {
  const file = path.join(root, 'bin/rawnode-config.js');
  const source = await readFile(file, 'utf8');
  const information = await stat(file);
  assert.equal(source.startsWith('#!/usr/bin/env node\n'), true);
  assert.notEqual(information.mode & 0o111, 0);
});

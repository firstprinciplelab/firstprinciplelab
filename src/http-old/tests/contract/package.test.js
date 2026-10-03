'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('package runtime remains dependency-free', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.dependencies || {}, {});
  assert.deepEqual(pkg.optionalDependencies || {}, {});
  assert.deepEqual(pkg.peerDependencies || {}, {});
});

test('all declared package export, declaration and CLI targets exist', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const targets = [];
  const collect = (value) => {
    if (typeof value === 'string') targets.push(value);
    else if (value && typeof value === 'object') Object.values(value).forEach(collect);
  };
  Object.values(pkg.exports || {}).forEach(collect);
  collect(pkg.types);
  Object.values(pkg.bin || {}).forEach(collect);
  for (const target of new Set(targets)) {
    assert.equal((await stat(path.join(root, target.replace(/^\.\//, '')))).isFile(), true, target);
  }
});

test('every typed package subpath imports successfully', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  for (const [subpath, target] of Object.entries(pkg.exports || {})) {
    if (subpath === './package.json') continue;
    const runtime = typeof target === 'string' ? target : target.import;
    assert.ok(runtime, `missing import target for ${subpath}`);
    const module = await import(new URL(`../../${runtime.replace(/^\.\//, '')}`, import.meta.url));
    assert.ok(module && typeof module === 'object', subpath);
  }
});

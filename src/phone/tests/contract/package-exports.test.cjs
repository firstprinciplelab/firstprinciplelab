'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFile, stat } = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '../..');

test('package publishes compatible CommonJS and native ESM entry points', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'phone');
  assert.equal(pkg.type, 'commonjs');
  assert.equal(pkg.dependencies && Object.keys(pkg.dependencies).length, 0);
  assert.equal(pkg.optionalDependencies && Object.keys(pkg.optionalDependencies).length, 0);
  assert.equal(pkg.peerDependencies && Object.keys(pkg.peerDependencies).length, 0);

  for (const relative of ['./index.cjs', './index.mjs', './types/index.d.ts']) {
    assert.equal((await stat(path.join(root, relative))).isFile(), true, `${relative} should exist`);
  }

  const cjs = require('../../index.cjs');
  const esm = await import(pathToFileURL(path.join(root, 'index.mjs')).href);
  assert.equal(typeof cjs, 'function');
  assert.equal(typeof esm.default, 'function');
  assert.equal(typeof esm.PhoneManager, 'function');
  assert.equal(typeof cjs.RedisIdempotencyStore, 'function');
  assert.equal(typeof cjs.RawMongoIdempotencyStore, 'function');
  assert.equal(typeof esm.RedisIdempotencyStore, 'function');
  assert.equal(typeof esm.RawMongoIdempotencyStore, 'function');

  const cjsReliability = require('../../reliability.cjs');
  const esmReliability = await import(pathToFileURL(path.join(root, 'reliability.mjs')).href);
  assert.equal(typeof cjsReliability.RedisIdempotencyStore, 'function');
  assert.equal(typeof esmReliability.RawMongoIdempotencyStore, 'function');
});

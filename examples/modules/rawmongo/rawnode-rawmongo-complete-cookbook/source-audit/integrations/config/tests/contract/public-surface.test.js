'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import configDefault, {
  config, createConfig, Config, ConfigKernel, ConfigService, SchemaManager,
  SchemaRegistry, PatchKeyRing, SecretRegistry, HttpService, PubSubService,
  comparePublicSurface, V1_COMPATIBILITY_MANIFEST,
} from '../../index.js';

test('root keeps callable v1 facade and exposes enterprise surface additively', async () => {
  assert.equal(typeof configDefault, 'function');
  assert.equal(typeof config, 'function');
  assert.equal(typeof createConfig, 'function');
  assert.equal(typeof Config, 'function');
  assert.equal(typeof ConfigKernel, 'function');
  assert.equal(typeof ConfigService, 'function');
  assert.equal(typeof SchemaManager, 'function');
  assert.equal(typeof SchemaRegistry, 'function');
  assert.equal(typeof PatchKeyRing, 'function');
  assert.equal(typeof SecretRegistry, 'function');
  assert.equal(typeof HttpService, 'object');
  assert.equal(typeof PubSubService, 'function');

  const comparison = comparePublicSurface(config, V1_COMPATIBILITY_MANIFEST);
  assert.equal(comparison.ok, true, JSON.stringify(comparison));
  assert.deepEqual(comparison.missing, []);
  assert.deepEqual(comparison.changed, []);
});

test('root and src entrypoints have equivalent named exports', async () => {
  const root = await import('../../index.js');
  const src = await import('../../src/index.js');
  assert.deepEqual(Object.keys(src).sort(), Object.keys(root).sort());
  assert.equal(typeof src.default, 'function');
});

test('every supported package subpath can be imported directly', async () => {
  const imports = [
    '../../src/submodules/core/index.js',
    '../../src/enterprise/index.js',
    '../../src/enterprise/schema/index.js',
    '../../src/enterprise/security/index.js',
    '../../src/enterprise/testing/index.js',
    '../../src/submodules/config-manager/index.js',
    '../../src/submodules/services/http-service/index.js',
    '../../src/submodules/services/pub-sub-service/index.js',
    '../../src/submodules/plugins/index.js',
  ];
  for (const specifier of imports) assert.ok(await import(specifier));
});

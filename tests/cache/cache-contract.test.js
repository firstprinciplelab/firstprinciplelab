'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import CacheDefault, * as CacheModule from '../../src/cache/index.js';

const manifest = JSON.parse(await readFile(new URL('./fixtures/v1-public-manifest.json', import.meta.url), 'utf8'));

test('the complete V1 cache export and own-prototype surface remains available', () => {
  for (const name of manifest.exports) {
    assert.ok(name in CacheModule, `Missing V1 export: ${name}`);
    const expected = manifest.symbols[name];
    assert.equal(typeof CacheModule[name], expected.type, `${name} changed type`);
    if (expected.type !== 'function') continue;
    const currentMethods = new Set(Object.getOwnPropertyNames(CacheModule[name].prototype || {}));
    for (const method of expected.prototype || []) {
      assert.equal(currentMethods.has(method), true, `${name}.${method} is missing from the own prototype`);
    }
  }
});

test('canonical cache entrypoint exposes RawNodeCache as its default constructor', () => {
  assert.equal(CacheDefault, CacheModule.RawNodeCache);
  assert.equal(CacheModule.default, CacheModule.RawNodeCache);
});

test('V1 synchronous L1 behavior and legacy return values remain stable', async () => {
  const cache = new CacheModule.RawNodeCache({ profile: 'compat', checkperiod: 0, ttlEngine: 'heap' });
  try {
    assert.equal(cache.set('a', 1, 60), true);
    assert.equal(cache.get('a'), 1);
    assert.equal(cache.has('a'), true);
    assert.equal(cache.increment('a', 2), 3);
    assert.equal(cache.decrement('a', 1), 2);
    assert.equal(cache.touch('a', 60), true);
    assert.equal(cache.persist('a'), true);
    assert.equal(cache.ttlOf('a'), -1);
    assert.equal(cache.pull('a'), 2);
    assert.equal(cache.get('a'), undefined);
    assert.equal(cache.del('missing'), false);
    assert.equal(cache.putMany({ x: 1, y: 2 }, 60), 2);
    const bulk = await cache.many(['x', 'y', 'z']);
    assert.equal(Object.getPrototypeOf(bulk), null);
    assert.deepEqual({ ...bulk }, { x: 1, y: 2, z: undefined });
    assert.equal(cache.delMany(['x', 'y']), 2);
  } finally {
    await cache.close();
  }
});

test('repository contexts remain immutable and preserve V1 fluent semantics', async () => {
  const manager = new CacheModule.CacheManager(null, {
    config: { default: 'app', keyVersioning: { enabled: false }, stores: { app: { profile: 'compat', checkperiod: 0, redis: false } } },
  });
  try {
    const base = manager.repository();
    const scoped = base.tenant('acme').namespace('users').tags(['active']).ttl('1m');
    assert.notEqual(scoped, base);
    assert.equal(base.context.tenant, null);
    assert.equal(scoped.context.tenant, 'acme');
    assert.equal(Object.isFrozen(scoped), true);
    assert.equal(Object.isFrozen(scoped.context), true);
    assert.equal(await scoped.put('ids', ['u1']), true);
    assert.deepEqual(await scoped.get('ids'), ['u1']);
    assert.equal(await base.get('ids'), undefined);
  } finally {
    await manager.close();
  }
});

'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { CacheServiceProvider } from '../../src/foundation/providers/CacheServiceProvider.js';
import { RawNodeCache, CacheRepository } from '../../src/cache/index.js';

function deepGet(value, path) {
  let cursor = value;
  for (const part of String(path || '').split('.').filter(Boolean)) {
    if (cursor == null) return undefined;
    cursor = cursor[part];
  }
  return cursor;
}

class FakeApplication {
  constructor(cacheConfig) {
    this.container = this;
    this.factories = new Map();
    this.instances = new Map();
    this.tags = new Map();
    this.instance('config', {
      get: (path) => path === 'cache' ? cacheConfig : deepGet({ cache: cacheConfig }, path),
    });
  }

  has(key) { return this.instances.has(key) || this.factories.has(key); }
  instance(key, value) { this.instances.set(key, value); return this; }
  singleton(key, factory) { this.factories.set(key, factory); return this; }
  bind(key, factory) { return this.singleton(key, factory); }
  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    const factory = this.factories.get(key);
    if (!factory) return undefined;
    const value = factory(this);
    this.instances.set(key, value);
    return value;
  }
  tag(key, ...names) {
    for (const name of names.flat()) {
      const values = this.tags.get(name) || new Set();
      values.add(key);
      this.tags.set(name, values);
    }
    return this;
  }
  keysTagged(name) { return Array.from(this.tags.get(name) || []); }
}

test('CacheServiceProvider preserves existing helpers and exposes the enterprise service graph', async () => {
  const app = new FakeApplication({
    profile: 'enterprise',
    default: 'app',
    invalidation: { enabled: false },
    boot: { eagerDefault: true, failFast: true },
    stores: {
      app: { checkperiod: 0, ttlEngine: 'heap', redis: false },
      views: { checkperiod: 0, ttlEngine: 'heap', redis: false },
    },
  });
  const existingCacheHelper = () => 'application-owned-cache-helper';
  app.cache = existingCacheHelper;
  const provider = new CacheServiceProvider(app);

  try {
    provider.register();
    assert.equal(app.cache, existingCacheHelper);
    assert.equal(app.cache(), 'application-owned-cache-helper');
    assert.equal(typeof app.cacheManager, 'function');
    assert.equal(typeof app.cacheStore, 'function');
    assert.equal(typeof app.cacheRepo, 'function');

    const primitive = app.resolve('cache');
    const repository = app.resolve('cache.repository');
    assert.ok(primitive instanceof RawNodeCache);
    assert.ok(repository instanceof CacheRepository);
    assert.equal(app.resolve('cache.store.app'), primitive);
    assert.ok(app.resolve('cache.repository.views') instanceof CacheRepository);

    const testing = app.resolve('cache.testing');
    assert.equal(typeof testing.CacheHarness, 'function');
    assert.equal(typeof testing.MemoryRedis, 'function');
    assert.equal(typeof app.resolve('cache.health.check'), 'function');
    assert.equal(typeof app.resolve('cache.metrics'), 'function');
    assert.equal(app.keysTagged('console.command').length, 16);
    assert.ok(app.keysTagged('health.check').includes('cache.health.check'));

    await provider.boot();
    const diagnostics = provider.diagnostics();
    assert.equal(diagnostics.ok, true);
    assert.equal(diagnostics.provider.booted, true);
    assert.equal(diagnostics.stores.some((entry) => entry.name === 'app'), true);
  } finally {
    await provider.teardown();
  }
});

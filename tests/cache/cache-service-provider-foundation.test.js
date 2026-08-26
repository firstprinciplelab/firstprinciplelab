'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

import ServiceContainer from '../../src/foundation/ServiceContainer.js';
import { CacheServiceProvider, CACHE_PROVIDER_STATES } from '../../src/foundation/providers/CacheServiceProvider.js';
import { RawNodeCache, CacheRepository } from '../../src/cache/index.js';

class Events extends EventEmitter {
  dispatch(name, payload) { this.emit(name, payload); return true; }
}

class Config {
  constructor(value) { this.value = value; }
  get(path, fallback = undefined) {
    let cursor = this.value;
    for (const part of String(path || '').split('.').filter(Boolean)) {
      if (cursor == null) return fallback;
      cursor = cursor[part];
    }
    return cursor === undefined ? fallback : cursor;
  }
}

class Readiness {
  constructor() { this.checks = new Map(); }
  register(name, check, options = {}) { this.checks.set(name, { check, options }); return this; }
  unregister(name) { return this.checks.delete(name); }
}

test('CacheServiceProvider integrates with the current enterprise ServiceContainer', async () => {
  const previous = Object.fromEntries(Object.keys(process.env).filter((key) => key.startsWith('CACHE_')).map((key) => [key, process.env[key]]));
  for (const key of Object.keys(process.env)) if (key.startsWith('CACHE_')) delete process.env[key];

  const container = new ServiceContainer(null, { info() {}, warn() {}, error() {}, debug() {} }, { profile: 'v1' });
  const app = {
    container,
    environment: 'development',
    singleton(key, factory) { container.singletonFactory(key, factory); return this; },
    instance(key, value) { container.bindValue(key, value); return this; },
    bind(key, factory) { container.singletonFactory(key, factory); return this; },
    resolve(key) { return container.resolve(key); },
    tryResolve(key, fallback = null) { return container.tryResolve(key, fallback); },
    bound(key) { return container.bound(key); },
    alias(alias, original) { container.alias(alias, original); return this; },
    tag(key, ...tags) { container.tag(key, ...tags); return this; },
  };
  app.cache = (name = 'cache') => app.resolve(name);
  const originalCache = app.cache;

  container.bindValue('app', app);
  container.bindValue('config', new Config({
    app: { name: 'Foundation Provider Test', env: 'development' },
    cache: {
      profile: 'enterprise',
      default: 'app',
      redis: { enabled: false, required: false },
      invalidation: { enabled: false },
      boot: { eagerDefault: true, requiredStores: ['app'], healthCheckOnBoot: true, failFast: true },
      instrumentation: { logErrors: false, bootSummary: false },
      view: { enabled: false },
      route: { enabled: false },
      model: { enabled: false },
      stores: { app: { ttl: '1m', checkperiod: 0, ttlEngine: 'heap', maxItems: 100, redis: false } },
    },
  }));
  container.bindValue('logger', { info() {}, warn() {}, error() {}, debug() {}, log() {} });
  container.bindValue('events', new Events());
  const readiness = new Readiness();
  container.bindValue('app.readiness', readiness);

  const provider = new CacheServiceProvider(app);
  try {
    provider.register();
    assert.equal(app.cache, originalCache);
    assert.ok(app.resolve('cache') instanceof RawNodeCache);
    assert.ok(app.resolve('cache.repository') instanceof CacheRepository);
    assert.equal(container.keysTagged('console.command').filter((key) => String(key).startsWith('command.cache.')).length, 18);
    assert.ok(container.keysTagged('health.check').includes('cache.health.check'));
    await provider.boot();
    assert.equal(provider.state, CACHE_PROVIDER_STATES.READY);
    assert.equal((await provider.readiness({ instantiate: true })).ok, true);
  } finally {
    await provider.teardown();
    for (const key of Object.keys(process.env)) if (key.startsWith('CACHE_')) delete process.env[key];
    for (const [key, value] of Object.entries(previous)) process.env[key] = value;
  }
});

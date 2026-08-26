'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

import {
  CacheServiceProvider,
  CACHE_PROVIDER_STATES,
  CacheProviderError,
} from '../../src/foundation/providers/CacheServiceProvider.js';
import {
  RawNodeCache,
  CacheManager,
  CacheRepository,
  MemoryRedis,
} from '../../src/cache/index.js';

const CACHE_ENV_KEYS = Object.keys(process.env).filter((key) => key.startsWith('CACHE_'));
const CACHE_ENV_BASELINE = Object.fromEntries(CACHE_ENV_KEYS.map((key) => [key, process.env[key]]));

function resetCacheEnv(overrides = {}) {
  for (const key of Object.keys(process.env)) if (key.startsWith('CACHE_')) delete process.env[key];
  for (const [key, value] of Object.entries(CACHE_ENV_BASELINE)) process.env[key] = value;
  for (const [key, value] of Object.entries(overrides)) {
    if (value == null) delete process.env[key];
    else process.env[key] = String(value);
  }
}

class ConfigRepository {
  constructor(value) { this.value = value; }
  get(path, fallback = undefined) {
    if (!path) return this.value;
    let cursor = this.value;
    for (const part of String(path).split('.')) {
      if (cursor == null) return fallback;
      cursor = cursor[part];
    }
    return cursor === undefined ? fallback : cursor;
  }
}

class TestContainer {
  constructor() {
    this.bindings = new Map();
    this.aliases = new Map();
    this.tagMap = new Map();
  }

  _canonical(key) {
    let current = key;
    const seen = new Set();
    while (this.aliases.has(current) && !seen.has(current)) {
      seen.add(current);
      current = this.aliases.get(current);
    }
    return current;
  }

  bindValue(key, value, options = {}) {
    this.bindings.set(key, { kind: 'value', value, resolved: true });
    for (const name of options.tags || []) this.tag(key, name);
    return this;
  }

  singletonFactory(key, factory, options = {}) {
    this.bindings.set(key, { kind: 'factory', factory, singleton: true, resolved: false, value: undefined });
    for (const name of options.tags || []) this.tag(key, name);
    return this;
  }

  singleton(key, factory) { return this.singletonFactory(key, factory); }
  instance(key, value) { return this.bindValue(key, value); }
  bind(key, factory) { return this.singletonFactory(key, factory); }
  has(key) { return this.bindings.has(this._canonical(key)); }
  bound(key) { return this.has(key); }
  alias(aliasKey, originalKey) { this.aliases.set(aliasKey, originalKey); return this; }

  resolve(key) {
    const canonical = this._canonical(key);
    const entry = this.bindings.get(canonical);
    if (!entry) throw Object.assign(new Error(`Unbound service [${String(key)}].`), { code: 'TEST_UNBOUND' });
    if (entry.kind === 'value') return entry.value;
    if (!entry.resolved) {
      entry.value = entry.factory(this);
      entry.resolved = true;
    }
    return entry.value;
  }

  tryResolve(key, fallback = null) {
    try { return this.resolve(key); } catch { return fallback; }
  }

  tag(key, ...names) {
    for (const name of names.flat()) {
      if (!this.tagMap.has(name)) this.tagMap.set(name, new Set());
      this.tagMap.get(name).add(key);
    }
    return this;
  }

  keysTagged(name) { return Array.from(this.tagMap.get(name) || []); }
  tagged(name) { return this.keysTagged(name).map((key) => this.resolve(key)); }
}

class ReadinessRegistry {
  constructor() { this.checks = new Map(); }
  register(name, check, options = {}) { this.checks.set(String(name), { check, options }); return this; }
  unregister(name) { return this.checks.delete(String(name)); }
  async check(name) { return this.checks.get(String(name))?.check?.(); }
}

class Events extends EventEmitter {
  dispatch(name, payload) { this.emit(name, payload); return true; }
}

class TestView {
  constructor() { this.helpers = new Map(); this.directives = new Map(); }
  helper(name, callback) { this.helpers.set(name, callback); return this; }
  directive(name, callback) { this.directives.set(name, callback); return this; }
}

class TestApp {
  constructor(config, options = {}) {
    this.container = new TestContainer();
    this.environment = options.environment || 'development';
    this.events = new Events();
    this.logger = { debug() {}, info() {}, warn() {}, error() {}, log() {} };
    this.readiness = new ReadinessRegistry();
    this.router = options.router || {};
    this.view = options.view || new TestView();
    this.container.bindValue('app', this);
    this.container.bindValue('config', new ConfigRepository(config));
    this.container.bindValue('events', this.events);
    this.container.bindValue('logger', this.logger);
    this.container.bindValue('app.readiness', this.readiness);
    if (options.router !== false) this.container.bindValue('router', this.router);
    if (options.view !== false) this.container.bindValue('view', this.view);
    if (options.redis) {
      this.container.bindValue('redis', options.redis);
      this.container.bindValue('redis.client', options.redis);
      this.container.bindValue('redis.cache', options.redis);
      this.container.bindValue('redis.publisher', options.publisher || options.redis);
      this.container.bindValue('redis.subscriber', options.subscriber || options.redis);
    }

    const app = this;
    this.cache = function cache(name = 'cache') { return app.resolve(name); };
  }

  singleton(key, factory) { this.container.singletonFactory(key, factory); return this; }
  instance(key, value) { this.container.bindValue(key, value); return this; }
  bind(key, factory) { this.container.singletonFactory(key, factory); return this; }
  resolve(key) { return this.container.resolve(key); }
  tryResolve(key, fallback = null) { return this.container.tryResolve(key, fallback); }
  bound(key) { return this.container.bound(key); }
  alias(aliasKey, originalKey) { this.container.alias(aliasKey, originalKey); return this; }
  tag(key, ...names) { this.container.tag(key, ...names); return this; }
}

function baseConfiguration(overrides = {}) {
  return {
    app: { env: 'development', name: 'Provider Test' },
    cache: {
      profile: 'enterprise',
      default: 'app',
      keyPrefix: 'provider-test',
      redis: { enabled: false, required: false, reuse: true, binding: 'redis.cache' },
      invalidation: { enabled: false, required: false },
      instrumentation: { emitEvents: true, logErrors: false, bootSummary: false },
      ttlEngine: 'heap',
      checkperiod: 0,
      lifecycle: { closeTimeoutMs: 2_000 },
      boot: {
        eagerDefault: true,
        requiredStores: ['app'],
        healthCheckOnBoot: true,
        failFast: false,
        closeTimeoutMs: 2_000,
        storeConcurrency: 2,
      },
      health: { enabled: true, critical: true, timeoutMs: 1_000 },
      commands: { enabled: true },
      view: { enabled: true, fragments: { ttl: '1m', directives: true } },
      route: { enabled: true, ttl: '30s' },
      model: { enabled: false },
      stores: {
        app: {
          profile: 'enterprise',
          ttl: '1m',
          checkperiod: 0,
          ttlEngine: 'heap',
          maxItems: 100,
          maxSize: 1024 * 1024,
          redis: false,
        },
        views: {
          ttl: 0,
          checkperiod: 0,
          ttlEngine: 'heap',
          maxItems: 50,
          redis: false,
        },
      },
      ...overrides,
    },
  };
}

test.after(() => resetCacheEnv());

test('register preserves the primitive cache contract and adds the fluent enterprise surface', async () => {
  resetCacheEnv();
  const app = new TestApp(baseConfiguration());
  const originalCacheHelper = app.cache;
  const provider = new CacheServiceProvider(app);
  provider.register();

  assert.equal(provider.state, CACHE_PROVIDER_STATES.REGISTERED);
  assert.equal(app.cache, originalCacheHelper, 'Application.cache() must not be replaced');
  assert.equal(app.resolve('cache.provider'), provider);
  assert.ok(app.resolve('cache.manager') instanceof CacheManager);
  assert.ok(app.resolve('cache') instanceof RawNodeCache);
  assert.equal(app.resolve('cache'), app.resolve('cache.default'));
  assert.ok(app.resolve('cache.repository') instanceof CacheRepository);
  assert.equal(app.cache(), app.resolve('cache'));
  assert.equal(app.cacheRepository(), app.resolve('cache.repository'));
  assert.equal(app.cacheRepo(), app.resolve('cache.repository'));
  assert.equal(app.resolve('cache.engine'), app.resolve('cache'));
  assert.equal(app.resolve('RawNodeCache'), RawNodeCache);

  const invalidation = app.resolve('cache.invalidation');
  assert.equal(invalidation.started, false);
  assert.equal(invalidation.snapshot().started, false);
  assert.equal(typeof invalidation.start, 'function');
  assert.equal(typeof invalidation.publish, 'function');

  const commandKeys = app.container.keysTagged('console.command').filter((name) => name.startsWith('command.cache.'));
  assert.equal(commandKeys.length, 18);
  assert.ok(commandKeys.includes('command.cache.health'));
  assert.ok(commandKeys.includes('command.cache.provider'));

  await provider.teardown();
});

test('boot is idempotent, starts required memory stores, wires integrations and restores owned helpers on shutdown', async () => {
  resetCacheEnv();
  const app = new TestApp(baseConfiguration());
  const originalCacheHelper = app.cache;
  const provider = new CacheServiceProvider(app);
  provider.register();

  const first = provider.boot();
  const second = provider.boot();
  assert.equal(first, second, 'concurrent boot calls should share one promise');
  await first;

  assert.equal(provider.state, CACHE_PROVIDER_STATES.READY);
  assert.deepEqual(provider.manager().instantiatedStores(), ['app']);
  assert.equal(provider.store('app').useRedis, false);
  assert.equal(typeof app.router.cacheMiddleware, 'function');
  assert.equal(typeof app.router.routeCache, 'function');
  assert.equal(app.view.helpers.has('cache_fragment'), true);
  assert.equal(app.view.directives.has('cache'), true);
  assert.equal(app.readiness.checks.has('cache'), true);
  assert.equal(app.readiness.checks.has('cache.liveness'), true);

  const readiness = await provider.readiness({ instantiate: true });
  assert.equal(readiness.ok, true, JSON.stringify(readiness, null, 2));
  const registeredReadiness = await app.readiness.check('cache');
  assert.equal(registeredReadiness.ok, true);

  const storeHealth = await provider.health('app');
  assert.equal(storeHealth.ok, true);
  assert.match(provider.prometheus(), /rawnode_cache_provider_state/);

  const closed = await provider.teardown();
  assert.equal(closed.state, CACHE_PROVIDER_STATES.CLOSED);
  assert.equal(provider.state, CACHE_PROVIDER_STATES.CLOSED);
  assert.equal(app.cache, originalCacheHelper);
  assert.equal('cacheRepository' in app, false);
  assert.equal('cacheRepo' in app, false);
  assert.equal('cacheMiddleware' in app.router, false);
  assert.equal('routeCache' in app.router, false);
  assert.equal(app.readiness.checks.has('cache'), false);
  assert.equal(app.readiness.checks.has('cache.liveness'), false);

  const secondClose = await provider.teardown();
  assert.equal(secondClose.state, CACHE_PROVIDER_STATES.CLOSED);
});

test('env overrides are compiled into the same effective configuration used by CacheManager and stores', async () => {
  resetCacheEnv({ CACHE_PROFILE: 'strict', CACHE_EAGER_DEFAULT: 'true', CACHE_INVALIDATION: 'false' });
  const config = baseConfiguration();
  config.cache.profile = 'compat';
  config.cache.stores.app.profile = 'compat';
  const app = new TestApp(config);
  const provider = new CacheServiceProvider(app);
  provider.register();

  assert.equal(provider.settings.profile, 'strict');
  assert.equal(provider.settings.cacheConfig.profile, 'strict');
  assert.equal(provider.manager().configSnapshot.cacheConfig.profile, 'strict');
  assert.equal(provider.store().configuration.get('profile'), 'strict');
  assert.equal(provider.settings.invalidation.enabled, false);

  await provider.teardown();
  resetCacheEnv();
});

test('required boot stores may be memory-only, while Redis-required consistency is rejected', async () => {
  resetCacheEnv();
  const memoryApp = new TestApp(baseConfiguration());
  const memoryProvider = new CacheServiceProvider(memoryApp);
  memoryProvider.register();
  await memoryProvider.boot();
  assert.equal(memoryProvider.state, CACHE_PROVIDER_STATES.READY);
  await memoryProvider.teardown();

  const shared = new MemoryRedis();
  const mixed = baseConfiguration({
    redis: { enabled: true, required: true, reuse: true, binding: 'redis.cache' },
    invalidation: { enabled: false, required: false },
    boot: {
      eagerDefault: true,
      eagerStores: ['views'],
      requiredStores: ['app'],
      healthCheckOnBoot: true,
      failFast: true,
      closeTimeoutMs: 2_000,
    },
    stores: {
      app: {
        profile: 'enterprise',
        ttl: '1m',
        checkperiod: 0,
        ttlEngine: 'heap',
        maxItems: 100,
        consistency: 'write-through',
        redis: { enabled: true, required: true, reuse: true, binding: 'redis.cache' },
      },
      views: {
        profile: 'enterprise',
        ttl: 0,
        checkperiod: 0,
        ttlEngine: 'heap',
        maxItems: 50,
        consistency: 'eventual',
        redis: { enabled: false },
      },
    },
  });
  const mixedProvider = new CacheServiceProvider(new TestApp(mixed, { redis: shared }));
  mixedProvider.register();
  await mixedProvider.boot();
  assert.equal(mixedProvider.state, CACHE_PROVIDER_STATES.READY);
  assert.equal(mixedProvider.store('views').useRedis, false);
  await mixedProvider.teardown();
  await shared.quit();

  const invalid = baseConfiguration();
  invalid.cache.stores.app = {
    ...invalid.cache.stores.app,
    consistency: 'l2-required',
    redis: false,
  };
  const invalidProvider = new CacheServiceProvider(new TestApp(invalid));
  invalidProvider.register();
  await assert.rejects(
    () => invalidProvider.boot(),
    (error) => error instanceof CacheProviderError && error.code === 'CACHE_PROVIDER_CONFIGURATION_INVALID',
  );
  assert.equal(invalidProvider.state, CACHE_PROVIDER_STATES.FAILED);
  await assert.rejects(
    () => invalidProvider.boot(),
    (error) => error?.code === 'CACHE_PROVIDER_FAILED',
  );
  await invalidProvider.teardown();
});

test('preflight failures remain fatal even when global failFast is false', async () => {
  resetCacheEnv();
  const config = baseConfiguration({
    invalidation: { enabled: true, required: false },
    redis: { enabled: false, required: false },
  });
  const provider = new CacheServiceProvider(new TestApp(config));
  provider.register();

  await assert.rejects(
    () => provider.boot(),
    (error) => error?.code === 'CACHE_PROVIDER_CONFIGURATION_INVALID',
  );
  assert.equal(provider.state, CACHE_PROVIDER_STATES.FAILED);
  assert.equal(provider.lastBootReport.steps.some((step) => step.name === 'configuration-preflight' && step.ok === false), true);
  await provider.teardown();
});

test('shared Redis clients are injected into L2 and invalidation without provider-owned shutdown', async () => {
  resetCacheEnv();
  const shared = new MemoryRedis();
  let quitCalls = 0;
  const originalQuit = shared.quit.bind(shared);
  shared.quit = async (...args) => { quitCalls++; return originalQuit(...args); };

  const config = baseConfiguration({
    redis: { enabled: true, required: true, reuse: true, binding: 'redis.cache' },
    invalidation: { enabled: true, required: true, channel: 'provider:test:invalidate' },
    boot: {
      eagerDefault: true,
      requiredStores: ['app'],
      healthCheckOnBoot: true,
      failFast: true,
      closeTimeoutMs: 2_000,
    },
    stores: {
      app: {
        profile: 'enterprise',
        ttl: '1m',
        checkperiod: 0,
        ttlEngine: 'heap',
        maxItems: 100,
        consistency: 'write-through',
        redis: { enabled: true, required: true, reuse: true, binding: 'redis.cache' },
      },
    },
    model: { enabled: false },
  });
  const app = new TestApp(config, { redis: shared, publisher: shared, subscriber: shared });
  const provider = new CacheServiceProvider(app);
  provider.register();
  await provider.boot();

  const cache = provider.store('app');
  assert.equal(cache.redis, shared);
  assert.equal(cache.ownsRedis, false);
  assert.equal(provider.manager()._bus.publisher, shared);
  assert.equal(provider.manager()._bus.subscriber, shared);
  assert.equal(provider.manager()._bus.ownsPublisher, false);
  assert.equal(provider.manager()._bus.ownsSubscriber, false);
  assert.equal((await provider.readiness({ instantiate: true })).ok, true);

  await provider.repository().put('redis-key', { ok: true }, '1m');
  assert.deepEqual(await provider.repository().get('redis-key'), { ok: true });
  await provider.teardown();
  assert.equal(quitCalls, 0, 'provider must not close a Redis client owned by RedisServiceProvider');
  await originalQuit();
});

test('optional integration failures degrade boot without destroying the cache manager', async () => {
  resetCacheEnv();
  const config = baseConfiguration({
    route: { enabled: true, required: false },
    view: { enabled: false },
    model: { enabled: false },
  });
  const app = new TestApp(config, { router: false, view: false });
  const provider = new CacheServiceProvider(app);
  provider.register();
  await provider.boot();

  assert.equal(provider.state, CACHE_PROVIDER_STATES.READY, 'an unavailable optional router is a clean skip, not a failure');
  assert.ok(provider.manager() instanceof CacheManager);
  await provider.teardown();
});

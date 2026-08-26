'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import SessionServiceProvider, {
  SESSION_PROVIDER_BINDINGS,
  SessionStoreManager,
} from '../../src/foundation/providers/SessionServiceProvider.js';
import { NativeStore } from '../../src/session/store-native.js';
import { FakeRedis } from '../fixtures/FakeRedis.js';
import { FakeRawMongo } from '../fixtures/FakeRawMongo.js';

class TestContainer {
  constructor() {
    this.bindings = new Map();
    this.aliases = new Map();
    this.tags = new Map();
  }

  instance(key, value) {
    this.bindings.set(key, { value, resolved: true, factory: null });
    return this;
  }

  singleton(key, factory) {
    this.bindings.set(key, { value: undefined, resolved: false, factory });
    return this;
  }

  bind(key, factory) { return this.singleton(key, factory); }
  requestScope(key, factory) { return this.singleton(key, factory); }

  alias(alias, original) {
    this.aliases.set(alias, original);
    return this;
  }

  unalias(alias) { return this.aliases.delete(alias); }

  forget(key) {
    this.aliases.delete(key);
    return this.bindings.delete(key);
  }

  has(key) {
    return this.bindings.has(key) || this.aliases.has(key);
  }

  resolve(key) {
    const canonical = this._canonical(key);
    const binding = this.bindings.get(canonical);
    if (!binding) throw Object.assign(new Error(`Missing binding: ${String(key)}`), { code: 'TEST_BINDING_MISSING' });
    if (!binding.resolved) {
      binding.value = typeof binding.factory === 'function'
        ? binding.factory(this)
        : binding.factory;
      binding.resolved = true;
    }
    return binding.value;
  }

  _canonical(key) {
    const seen = new Set();
    let current = key;
    while (this.aliases.has(current)) {
      if (seen.has(current)) throw new Error(`Alias cycle: ${String(key)}`);
      seen.add(current);
      current = this.aliases.get(current);
    }
    return current;
  }

  tag(key, ...names) {
    for (const name of names.flat()) {
      if (!this.tags.has(name)) this.tags.set(name, new Set());
      this.tags.get(name).add(key);
    }
    return this;
  }

  tagged(name) {
    return [...(this.tags.get(name) || [])].map((key) => this.resolve(key));
  }

  keysTagged(name) { return [...(this.tags.get(name) || [])]; }
}

class TestApplication {
  constructor(sessionConfig, services = {}) {
    this.container = new TestContainer();
    this.container.instance('app', this);
    this.container.instance('application', this);
    this.container.instance('container', this.container);
    this.container.instance('config', {
      get: (key, fallback) => key === 'session' ? sessionConfig : fallback,
    });
    this.container.instance('logger', services.logger || silentLogger());
    this.container.instance('events', services.events || { dispatch() {}, emit() {} });
    for (const [key, value] of Object.entries(services)) {
      if (key !== 'logger' && key !== 'events') this.container.instance(key, value);
    }
  }

  instance(...args) { this.container.instance(...args); return this; }
  singleton(...args) { this.container.singleton(...args); return this; }
  bind(...args) { this.container.bind(...args); return this; }
  requestScope(...args) { this.container.requestScope(...args); return this; }
  resolve(key) { return this.container.resolve(key); }
  has(key) { return this.container.has(key); }
}

function silentLogger() {
  return { debug() {}, info() {}, warn() {}, error() {}, log() {} };
}

function strongSecret() {
  return Buffer.alloc(64, 0x5a).toString('base64');
}

function memoryCache() {
  const values = new Map();
  return {
    values,
    get(key) { return values.get(String(key)); },
    set(key, value) { values.set(String(key), value); return true; },
    del(key) { return values.delete(String(key)) ? 1 : 0; },
    touch(key) { return values.has(String(key)); },
    stats() { return { items: values.size }; },
  };
}

function viewRuntime() {
  return {
    helpers: Object.create(null),
    directives: Object.create(null),
    helper(name, callback) { this.helpers[name] = callback; return this; },
    directive(name, callback) { this.directives[name] = callback; return this; },
  };
}

function baseConfig(overrides = {}) {
  return {
    profile: 'test',
    production: false,
    failFast: false,
    secret: strongSecret(),
    driver: 'native',
    conflict: 'last-write-wins',
    cookieOptions: { secure: false, sameSite: 'Lax' },
    native: { binding: 'cache.store.sessions' },
    revocation: { enabled: false, driver: 'memory' },
    invalidation: { enabled: false },
    provider: {
      bootSummary: false,
      doctorOnBoot: true,
      healthCheckOnBoot: true,
      failFast: true,
      viewIntegration: true,
      syncConsole: true,
    },
    ...overrides,
  };
}

test('canonical provider preserves V1 bindings while exposing the enterprise runtime', async () => {
  const cache = memoryCache();
  const view = viewRuntime();
  const consoleRegistry = {
    synced: false,
    async syncFromContainer(app) {
      this.synced = true;
      this.commands = app.container.tagged('console.command');
    },
  };
  const app = new TestApplication(baseConfig(), {
    'cache.store.sessions': cache,
    view,
    'console.registry': consoleRegistry,
  });
  const provider = new SessionServiceProvider(app);

  assert.equal(provider.register(), provider);
  assert.equal(provider.register(), provider, 'registration must be idempotent');
  assert.equal(SessionServiceProvider.priority, 20);
  assert.ok(SESSION_PROVIDER_BINDINGS.includes('session.manager'));
  assert.equal(typeof SessionStoreManager, 'function');

  const manager = app.resolve('session');
  assert.equal(manager, app.resolve('session.manager'));
  assert.equal(app.resolve('session.store') instanceof NativeStore, true);
  assert.equal(app.resolve('session.store').cache, cache, 'the named RawNode Cache sessions store must be injected');
  assert.equal(app.resolve('middleware.session'), app.resolve('session.middleware'));
  assert.equal(app.resolve('session.csrf'), app.resolve('session.csrf.middleware'));
  assert.equal(app.resolve('session.doctor'), app.resolve('command.session.doctor'));

  const health = app.resolve('session.health');
  assert.equal(typeof health, 'function', 'V1 callable session.health binding must remain available');
  assert.equal(typeof health.check, 'function');
  assert.equal(typeof app.resolve('session.health.service').check, 'function');
  assert.equal((await health()).ok, true);

  assert.equal(typeof app.session, 'function');
  assert.equal(app.session(), manager);
  assert.equal(app.sessionStore(), app.resolve('session.store'));
  assert.equal(typeof app.sessionHealth, 'function');
  assert.equal((await app.sessionHealth()).ok, true);
  assert.equal(typeof app.sessionHealthService().check, 'function');

  const booted = await provider.boot();
  assert.equal(booted, manager);
  assert.equal(provider.state().state, 'ready');
  assert.equal(provider.bootReport().ok, true);
  assert.equal(consoleRegistry.synced, true);
  assert.equal(consoleRegistry.commands.length, 7);
  assert.equal(app.container.keysTagged('console.command').length, 7);

  assert.equal(typeof view.helpers.csrf_token, 'function');
  assert.equal(typeof view.helpers.session, 'function');
  assert.equal(typeof view.helpers.old, 'function');
  assert.equal(typeof view.helpers.flash, 'function');
  assert.equal(view.directives.csrf("'checkout'"), "_out += csrf_field('checkout');");
  assert.equal(view.directives.csrfMeta(''), '_out += csrf_meta();');
  assert.match(view.directives.method("'PATCH'"), /name="_method"/);

  const diagnostics = await provider.diagnostics();
  assert.equal(diagnostics.ok, true);
  assert.equal(diagnostics.storeManager.default, 'native');
  assert.equal(diagnostics.configuration.secret, '[redacted]');

  const stopped = await provider.teardown();
  assert.equal(stopped.ok, true);
  assert.equal(provider.state().state, 'stopped');
  assert.equal('session' in app, false, 'provider-owned application helpers must be restored');
  assert.equal((await provider.teardown()).state, 'stopped', 'teardown must be idempotent');
});

test('disabled CSRF resolves to a callable no-op middleware', async () => {
  const app = new TestApplication(baseConfig({
    csrf: { enabled: false },
    provider: { bootSummary: false, doctorOnBoot: false, healthCheckOnBoot: false },
  }), { 'cache.store.sessions': memoryCache() });
  const provider = new SessionServiceProvider(app).register();
  const middleware = app.resolve('session.csrf.middleware');
  let nextCalls = 0;
  await middleware({}, {}, () => { nextCalls++; });
  assert.equal(nextCalls, 1);
  assert.equal(middleware.disabled, true);
  await provider.teardown();
});

test('compat flushConfig remains callable after resolution without mutating the active manager', async () => {
  const app = new TestApplication(baseConfig({
    profile: 'compat',
    provider: { bootSummary: false, doctorOnBoot: false, healthCheckOnBoot: false },
  }), { 'cache.store.sessions': memoryCache() });
  const provider = new SessionServiceProvider(app).register();
  const manager = app.resolve('session');
  assert.equal(provider.flushConfig(), provider);
  assert.equal(app.resolve('session'), manager);
  await provider.teardown();
});

test('exported SessionStoreManager retains the V1 provider constructor and operational methods', async () => {
  const cache = memoryCache();
  const app = new TestApplication(baseConfig(), { 'cache.store.sessions': cache });
  const provider = new SessionServiceProvider(app).register();
  const stores = new SessionStoreManager(provider);
  const store = stores.store();
  assert.equal(store instanceof NativeStore, true);
  assert.equal(store.cache, cache);
  assert.equal(stores.customDrivers, stores.factories);
  assert.equal(typeof stores.stats, 'function');
  assert.equal((await stores.health()).ok, true);
  await stores.close();
  await provider.teardown();
});

test('production fail-fast policy rejects placeholder session secrets before publishing bindings', () => {
  const app = new TestApplication(baseConfig({
    profile: 'production',
    production: true,
    failFast: true,
    secret: 'rawnode-dev-secret-change-before-production',
    driver: 'stateless',
    cookieOptions: { secure: true, sameSite: 'Lax', prefixPolicy: 'host', path: '/' },
    provider: {
      bootSummary: false,
      failFast: true,
      strictSecretPlaceholders: true,
      doctorOnBoot: false,
      healthCheckOnBoot: false,
    },
  }));

  assert.throws(
    () => new SessionServiceProvider(app).register(),
    (error) => error?.code === 'SESSION_PROVIDER_POLICY_FAILED'
      && error?.details?.failed?.includes('SESSION_SECRET_PLACEHOLDER'),
  );
  assert.equal(app.container.has('session.manager'), false);
});

test('provider wires authenticated Redis invalidation without taking ownership of shared clients', async () => {
  const redis = new FakeRedis();
  const app = new TestApplication(baseConfig({
    driver: 'memory',
    invalidation: {
      enabled: true,
      requireAuthentication: true,
      channel: 'test:session:invalidate',
      publisherBinding: 'redis.publisher',
      subscriberBinding: 'redis.subscriber',
      nodeId: 'provider-node-a',
    },
    provider: {
      bootSummary: false,
      doctorOnBoot: true,
      healthCheckOnBoot: true,
      failFast: true,
      viewIntegration: false,
      syncConsole: false,
    },
  }), {
    'redis.publisher': redis,
    'redis.subscriber': redis,
  });
  const provider = new SessionServiceProvider(app).register();
  await provider.boot();
  const bus = app.resolve('session.invalidation');
  assert.equal(bus.started, true);
  assert.equal((await bus.health()).authenticated, true);
  await provider.teardown();
  assert.equal(redis.quitCalls, 0, 'injected Redis clients must remain application-owned');
});

test('production Mongo topology satisfies durable store, registry, and revocation policy', async () => {
  const mongo = new FakeRawMongo();
  const app = new TestApplication(baseConfig({
    profile: 'production',
    production: true,
    failFast: true,
    driver: 'mongo',
    conflict: 'reject',
    cookieOptions: { secure: true, sameSite: 'Lax', prefixPolicy: 'host', path: '/' },
    mongo: { binding: 'database', collection: 'sessions' },
    registry: { enabled: true, driver: 'mongo', binding: 'database', collection: 'session_registry' },
    revocation: { enabled: true, driver: 'mongo', binding: 'database', collection: 'session_revocation_epochs' },
    invalidation: { enabled: false },
    provider: {
      bootSummary: false,
      doctorOnBoot: true,
      healthCheckOnBoot: true,
      failFast: true,
      requireDurableStore: true,
      requireDistributedRegistry: true,
      requireDistributedRevocation: true,
      viewIntegration: false,
      syncConsole: false,
    },
  }), { database: mongo });
  const provider = new SessionServiceProvider(app).register();
  await provider.boot();
  const report = provider.bootReport();
  assert.equal(report.ok, true);
  assert.equal(report.capabilities.durable, true);
  assert.equal(app.resolve('session.configuration').get('token.writeVersion'), 3, 'production profile must not inherit compat token v2');
  assert.equal(app.resolve('session.store').name, 'mongo');
  assert.equal(app.resolve('session.registry').name, 'session-registry');
  assert.equal(app.resolve('session.revocation').enabled, true);
  await provider.teardown();
  assert.equal(mongo.closeCalls, 0, 'injected RawMongo connection must remain application-owned');
});

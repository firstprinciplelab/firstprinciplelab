'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { FakeRedisServer } from '#redis/testing/FakeRedisServer.js';
import ServiceContainer from '#foundation/ServiceContainer.js';
import {
  RedisServiceProvider,
  RedisManager,
  RedisProviderError,
  RedisProviderConfigurationError,
} from '#providers/RedisServiceProvider.js';

class Container {
  constructor() {
    this.bindings = new Map();
    this.instances = new Map();
    this.tags = new Map();
  }
  singleton(key, factory) { this.bindings.set(key, factory); return this; }
  has(key) { return this.instances.has(key) || this.bindings.has(key); }
  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    if (!this.bindings.has(key)) throw new Error(`Missing binding: ${key}`);
    const value = this.bindings.get(key)(this);
    this.instances.set(key, value);
    return value;
  }
  tag(key, tag) {
    const list = this.tags.get(tag) || new Set();
    list.add(key);
    this.tags.set(tag, list);
    return this;
  }
}

class AppEvents extends EventEmitter {
  constructor() { super(); this.history = []; }
  dispatch(name, payload) { this.history.push({ name, payload }); this.emit(name, payload); }
}

class Config {
  constructor(redis) { this.redis = redis; }
  get(key) {
    const parts = String(key).split('.');
    let current = { redis: this.redis };
    for (const part of parts) {
      if (current == null) return undefined;
      current = current[part];
    }
    return current;
  }
}

function createApp(redisConfig) {
  const container = new Container();
  const events = new AppEvents();
  const logger = { debug() {}, info() {}, warn() {}, error() {}, log() {} };
  container.instances.set('app', null);
  container.instances.set('config', new Config(redisConfig));
  container.instances.set('events', events);
  container.instances.set('logger', logger);
  const app = {
    name: 'Provider Test',
    container,
    singleton: (...args) => container.singleton(...args),
    resolve: (key) => container.resolve(key),
  };
  container.instances.set('app', app);
  return { app, container, events };
}

function baseConfig(address, overrides = {}) {
  return {
    enabled: true,
    profile: 'enterprise',
    eagerConnect: false,
    failFast: true,
    bootSummary: false,
    strictConnections: true,
    healthCheckOnBoot: false,
    readyTimeoutMs: 2_000,
    healthTimeoutMs: 1_000,
    shutdownTimeoutMs: 2_000,
    defaultConnection: 'default',
    subscriberConnection: 'subscriber',
    publisherConnection: 'publisher',
    cacheConnection: 'cache',
    commandPolicy: { mode: 'strict', dangerous: 'deny', unknownClusterKeys: 'reject' },
    observability: { enabled: true, metrics: true },
    connections: {
      default: {
        driver: 'standalone',
        host: address.host,
        port: address.port,
        protocol: 2,
        autoConnect: true,
        bootstrap: { setInfo: true, ignoreUnsupported: true },
      },
      cache: {
        driver: 'standalone',
        host: address.host,
        port: address.port,
        db: 1,
        protocol: 2,
      },
    },
    ...overrides,
  };
}

test('provider registers a lazy enterprise manager and application helpers without opening sockets', async (t) => {
  const server = new FakeRedisServer();
  const address = await server.listen();
  t.after(() => server.close());

  const { app, events } = createApp(baseConfig(address));
  const provider = new RedisServiceProvider(app);
  provider.register();

  const manager = app.resolve('redis.manager');
  assert.ok(manager instanceof RedisManager);
  assert.equal(typeof app.redis, 'function');
  assert.deepEqual(manager.createdNames(), []);
  assert.equal(manager.snapshot().defaultConnection, 'default');
  assert.equal(manager.snapshot().readyTimeoutMs, 2_000);
  assert.equal(manager.snapshot().connections.cache.database, 1);
  assert.equal(server.connections.size, 0);
  assert.equal(app.resolve('redis.settings').connections.default.password, undefined);

  const client = app.redis();
  assert.equal(manager.createdNames().includes('default'), true);
  await manager.ready('default', { timeoutMs: 2_000 });
  assert.equal(await manager.ping('default'), 'PONG');
  assert.equal(client.isReady(), true);

  const health = await manager.health('default', { ping: true });
  assert.equal(health.ok, true);
  assert.equal(health.connection, 'default');

  const namespace = app.resolve('redis.namespace')('tenant:42');
  await namespace.set('profile', 'ok');
  const raw = await client.get('tenant:42:profile');
  assert.equal(Buffer.isBuffer(raw) ? raw.toString() : raw, 'ok');

  assert.ok(events.history.some((entry) => entry.name === 'redis:connection:created'));
  assert.ok(events.history.some((entry) => entry.name === 'redis:connection:ready'));

  await provider.teardown();
  assert.deepEqual(manager.createdNames(), []);
});

test('eager boot connects and health-checks required connections', async (t) => {
  const server = new FakeRedisServer();
  const address = await server.listen();
  t.after(() => server.close());

  const config = baseConfig(address, {
    eagerConnect: true,
    eagerConnections: ['default'],
    requiredConnections: ['default'],
    healthConnections: ['default'],
    healthCheckOnBoot: true,
    healthPing: true,
  });
  const { app, events } = createApp(config);
  const provider = new RedisServiceProvider(app);
  provider.register();
  await provider.boot();

  const manager = app.resolve('redis.manager');
  assert.equal(manager.hasClient('default'), true);
  assert.equal((await manager.healthAll({ names: ['default'], ping: true })).ok, true);
  assert.ok(events.history.some((entry) => entry.name === 'redis:provider:ready'));

  const report = await manager.doctor('default', { timeoutMs: 1_000 });
  assert.equal(report.ok, true);
  assert.equal(report.driver, 'standalone');

  await provider.teardown();
});

test('strict connection lookup rejects unknown names and cache remains separately configured', async (t) => {
  const server = new FakeRedisServer();
  const address = await server.listen();
  t.after(() => server.close());

  const { app } = createApp(baseConfig(address));
  const provider = new RedisServiceProvider(app);
  provider.register();
  const manager = app.resolve('redis.manager');

  assert.throws(() => manager.connection('missing'), RedisProviderConfigurationError);
  const cache = manager.cache();
  await manager.ready('cache', { timeoutMs: 2_000 });
  assert.equal(cache.options.database, 1);
  await provider.teardown();
});

test('public settings redact credentials', async () => {
  const { app } = createApp({
    enabled: true,
    profile: 'compat',
    strictConnections: true,
    connections: {
      default: {
        url: 'redis://user:super-secret@127.0.0.1:6379/0',
        autoConnect: false,
      },
    },
  });
  const provider = new RedisServiceProvider(app);
  provider.register();
  const settings = app.resolve('redis.settings');
  assert.equal(settings.connections.default.password, '[redacted]');
  assert.equal(settings.connections.default.url, '[redacted-url]');
  await provider.teardown();
});

test('enterprise config file and environment overrides integrate with the provider', async (t) => {
  const server = new FakeRedisServer();
  const address = await server.listen();
  t.after(async () => {
    await server.close();
    for (const key of [
      'APP_ENV', 'NODE_ENV', 'REDIS_ENABLED', 'REDIS_PROFILE', 'REDIS_DRIVER',
      'REDIS_HOST', 'REDIS_PORT', 'REDIS_EAGER_CONNECT', 'REDIS_HEALTH_CHECK_ON_BOOT',
      'REDIS_FAIL_FAST', 'REDIS_REQUIRE_TLS_FOR_PASSWORD', 'REDIS_ROLE_POOLS',
    ]) delete process.env[key];
  });

  Object.assign(process.env, {
    APP_ENV: 'test',
    NODE_ENV: 'test',
    REDIS_ENABLED: 'true',
    REDIS_PROFILE: 'enterprise',
    REDIS_DRIVER: 'standalone',
    REDIS_HOST: address.host,
    REDIS_PORT: String(address.port),
    REDIS_EAGER_CONNECT: 'true',
    REDIS_HEALTH_CHECK_ON_BOOT: 'true',
    REDIS_FAIL_FAST: 'true',
    REDIS_REQUIRE_TLS_FOR_PASSWORD: 'false',
    REDIS_ROLE_POOLS: 'true',
  });

  const { default: redisConfig } = await import(`../../config/redis.js?test=${Date.now()}`);
  const { app } = createApp(redisConfig);
  const provider = new RedisServiceProvider(app);
  provider.register();
  await provider.boot();

  const manager = app.resolve('redis.manager');
  const settings = manager.config();
  assert.equal(settings.profile, 'enterprise');
  assert.equal(settings.connections.default.port, address.port);
  assert.equal(settings.connections.default.commandPolicy.dangerous, 'deny');
  assert.equal((await manager.health('default', { ping: true })).ok, true);

  await provider.teardown();
});

test('cluster and sentinel topology configuration is validated before client creation', async () => {
  {
    const { app } = createApp({
      enabled: true,
      profile: 'enterprise',
      connections: { default: { driver: 'cluster', db: 0, nodes: [] } },
    });
    const provider = new RedisServiceProvider(app);
    assert.throws(() => provider.register(), /requires at least one startup node/i);
  }

  {
    const { app } = createApp({
      enabled: true,
      profile: 'enterprise',
      connections: { default: { driver: 'sentinel', sentinels: ['127.0.0.1:26379'] } },
    });
    const provider = new RedisServiceProvider(app);
    assert.throws(() => provider.register(), /requires masterName/i);
  }

  {
    const { app } = createApp({
      enabled: false,
      profile: 'enterprise',
      connections: { default: { driver: 'cluster', nodes: [] } },
    });
    const provider = new RedisServiceProvider(app);
    assert.doesNotThrow(() => provider.register());
    await provider.boot();
    await provider.teardown();
  }
});

test('manager resolves application events lazily when EventServiceProvider registers later', async (t) => {
  const server = new FakeRedisServer();
  const address = await server.listen();
  t.after(() => server.close());

  const container = new Container();
  const logger = { debug() {}, info() {}, warn() {}, error() {}, log() {} };
  container.instances.set('config', new Config(baseConfig(address)));
  container.instances.set('logger', logger);
  const app = {
    name: 'Late Events',
    container,
    singleton: (...args) => container.singleton(...args),
    resolve: (key) => container.resolve(key),
  };
  container.instances.set('app', app);

  const provider = new RedisServiceProvider(app);
  provider.register();
  const manager = app.resolve('redis.manager');
  const events = new AppEvents();
  container.instances.set('events', events);

  await manager.ready('default', { timeoutMs: 2_000 });
  assert.ok(events.history.some((entry) => entry.name === 'redis:connection:ready'));
  await provider.teardown();
});

test('global Redis helper remains opt-in', async () => {
  const previous = globalThis.redis;
  try {
    delete globalThis.redis;
    const { app } = createApp({
      enabled: false,
      exposeGlobal: false,
      connections: { default: { driver: 'standalone' } },
    });
    const provider = new RedisServiceProvider(app);
    provider.register();
    assert.equal(globalThis.redis, undefined);
    await provider.teardown();
  } finally {
    if (previous !== undefined) globalThis.redis = previous;
    else delete globalThis.redis;
  }
});

test('existing config/redis.js shape remains backward compatible', async (t) => {
  const server = new FakeRedisServer();
  const address = await server.listen();
  t.after(async () => {
    await server.close();
    for (const key of ['APP_ENV', 'NODE_ENV', 'REDIS_HOST', 'REDIS_PORT', 'REDIS_PASSWORD', 'REDIS_DB', 'REDIS_DRIVER', 'REDIS_RESP3']) delete process.env[key];
  });

  Object.assign(process.env, {
    APP_ENV: 'test',
    NODE_ENV: 'test',
    REDIS_HOST: address.host,
    REDIS_PORT: String(address.port),
    REDIS_DRIVER: 'standalone',
    REDIS_DB: '0',
    REDIS_RESP3: 'false',
  });

  const currentConfig = {
    eagerConnect: false,
    readyTimeoutMs: 15_000,
    shutdownTimeoutMs: 5_000,
    defaultConnection: 'default',
    subscriberConnection: 'subscriber',
    publisherConnection: 'publisher',
    driver: 'standalone',
    host: address.host,
    port: address.port,
    db: 0,
    parser: {
      protocol: 'RESP2',
      maxBufferedBytes: 64 * 1024 * 1024,
      maxReplyBytes: 64 * 1024 * 1024,
      maxBulkBytes: 32 * 1024 * 1024,
      maxArrayLength: 1_000_000,
      maxLineBytes: 1024 * 1024,
      maxDepth: 256,
      returnBuffers: true,
      bigint: false,
      metrics: false,
      resetOnProtocolError: true,
    },
    connections: {
      default: { driver: 'standalone', host: address.host, port: address.port, db: 0 },
      cache: { driver: 'standalone', host: address.host, port: address.port, db: 1 },
      subscriber: { driver: 'standalone', host: address.host, port: address.port, db: 0 },
      publisher: { driver: 'standalone', host: address.host, port: address.port, db: 0 },
    },
  };
  const { app } = createApp(currentConfig);
  const provider = new RedisServiceProvider(app);
  provider.register();
  const manager = app.resolve('redis.manager');
  await manager.ready('default', { timeoutMs: 2_000 });
  assert.equal(await manager.ping(), 'PONG');
  assert.equal(manager.config().connections.default.parserOptions.protocol, 'RESP2');
  assert.equal(manager.config().connections.cache.database, 1);
  await provider.teardown();
});

test('REDIS_URL remains authoritative over lower-precedence host, port, authentication, and database defaults', async (t) => {
  const server = new FakeRedisServer();
  const address = await server.listen();
  t.after(async () => {
    await server.close();
    for (const key of [
      'APP_ENV', 'NODE_ENV', 'REDIS_ENABLED', 'REDIS_PROFILE', 'REDIS_DRIVER',
      'REDIS_URL', 'REDIS_HOST', 'REDIS_PORT', 'REDIS_USERNAME', 'REDIS_PASSWORD',
      'REDIS_DB', 'REDIS_DATABASE', 'REDIS_EAGER_CONNECT', 'REDIS_HEALTH_CHECK_ON_BOOT',
      'REDIS_FAIL_FAST', 'REDIS_REQUIRE_TLS_FOR_PASSWORD',
    ]) delete process.env[key];
  });

  Object.assign(process.env, {
    APP_ENV: 'test',
    NODE_ENV: 'test',
    REDIS_ENABLED: 'true',
    REDIS_PROFILE: 'enterprise',
    REDIS_DRIVER: 'standalone',
    REDIS_URL: `redis://${address.host}:${address.port}/2`,
    REDIS_EAGER_CONNECT: 'false',
    REDIS_HEALTH_CHECK_ON_BOOT: 'false',
    REDIS_FAIL_FAST: 'true',
    REDIS_REQUIRE_TLS_FOR_PASSWORD: 'false',
  });

  const { default: redisConfig } = await import(`../../config/redis.js?url=${Date.now()}`);
  // These simulate lower-precedence conventional defaults which must not replace
  // values encoded by the more specific URL.
  redisConfig.host = '127.0.0.9';
  redisConfig.port = 6399;
  redisConfig.db = 0;

  const { app } = createApp(redisConfig);
  const provider = new RedisServiceProvider(app);
  provider.register();

  const manager = app.resolve('redis.manager');
  const client = manager.connection('default');
  await manager.ready('default', { timeoutMs: 2_000 });

  assert.equal(await manager.ping('default'), 'PONG');
  assert.equal(client.options.host, address.host);
  assert.equal(client.options.port, address.port);
  assert.equal(client.options.database, 2);
  assert.equal(manager.config().connections.subscriber.database, 2);
  assert.equal(manager.config().connections.publisher.database, 2);
  assert.equal(manager.config().connections.cache.database, 1);

  await provider.teardown();
});

test('provider integrates with the real RawNode ServiceContainer contracts and service tags', async (t) => {
  const server = new FakeRedisServer();
  const address = await server.listen();
  t.after(() => server.close());

  const container = new ServiceContainer((key) => key, { debug() {}, info() {}, warn() {}, error() {}, log() {} });
  const logger = { debug() {}, info() {}, warn() {}, error() {}, log() {} };
  const events = new AppEvents();
  const app = {
    name: 'RawNode Container Test',
    container,
    singleton: (...args) => container.singleton(...args),
    resolve: (key) => container.resolve(key),
  };

  container.instance('app', app);
  container.instance('config', new Config(baseConfig(address)));
  container.instance('events', events);
  container.instance('logger', logger);

  const provider = new RedisServiceProvider(app);
  provider.register();

  assert.equal(container.has('redis.manager'), true);
  assert.equal(container.has('redis.health.all'), true);
  assert.ok(container.keysTagged('redis.service').includes('redis.manager'));
  assert.ok(container.keysTagged('health.check').includes('redis.health.all'));

  const manager = container.resolve('redis.manager');
  await container.resolve('redis.ready')('default', { timeoutMs: 2_000 });
  assert.equal(await manager.ping('default'), 'PONG');
  assert.equal(container.resolve('redis.connection.names').default, 'default');
  assert.equal(container.resolve('RedisManager'), RedisManager);
  assert.equal(container.resolve('redis.RedisManager'), RedisManager);

  await provider.teardown();
});

test('compat development profile preserves the legacy global helper while enterprise remains opt-out by default', async (t) => {
  const previous = globalThis.redis;
  const previousAppEnv = process.env.APP_ENV;
  const previousNodeEnv = process.env.NODE_ENV;
  t.after(() => {
    if (previous === undefined) delete globalThis.redis;
    else globalThis.redis = previous;
    if (previousAppEnv === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = previousAppEnv;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  });

  delete globalThis.redis;
  process.env.APP_ENV = 'development';
  process.env.NODE_ENV = 'development';

  const { app } = createApp({
    enabled: false,
    profile: 'compat',
    connections: { default: { driver: 'standalone' } },
  });
  const provider = new RedisServiceProvider(app);
  provider.register();
  assert.equal(globalThis.redis, app.redis);
  await provider.teardown();
  assert.equal(globalThis.redis, undefined);
});

test('compat profile can defer topology strictness until connection creation', async () => {
  const { app } = createApp({
    enabled: true,
    profile: 'compat',
    strictConfig: false,
    connections: { default: { driver: 'cluster', db: 0, nodes: [] } },
  });
  const provider = new RedisServiceProvider(app);
  assert.doesNotThrow(() => provider.register());
  assert.throws(() => app.resolve('redis.manager').connection(), /requires nodes|requires at least one startup node/i);
  await provider.teardown();
});

test('event bridge autostart and teardown remain idempotent and lifecycle-owned', async (t) => {
  const previousAppEnv = process.env.APP_ENV;
  const previousNodeEnv = process.env.NODE_ENV;
  t.after(() => {
    if (previousAppEnv === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = previousAppEnv;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  });
  process.env.APP_ENV = 'development';
  process.env.NODE_ENV = 'development';

  const redis = {
    enabled: true,
    profile: 'compat',
    exposeGlobal: false,
    eagerConnect: false,
    healthCheckOnBoot: false,
    connections: { default: { driver: 'standalone', autoConnect: false } },
  };
  const root = {
    redis,
    events: { bridge: { redis: { enabled: true, autoStart: true } } },
  };
  const config = {
    get(key) {
      let current = root;
      for (const part of String(key).split('.')) current = current?.[part];
      return current;
    },
  };

  const container = new Container();
  const events = new AppEvents();
  const logger = { debug() {}, info() {}, warn() {}, error() {}, log() {} };
  const bridge = {
    starts: 0,
    stops: 0,
    async start() { this.starts++; return true; },
    async stop() { this.stops++; return true; },
  };
  const app = {
    name: 'Bridge Test',
    container,
    singleton: (...args) => container.singleton(...args),
    resolve: (key) => container.resolve(key),
  };
  container.instances.set('app', app);
  container.instances.set('config', config);
  container.instances.set('events', events);
  container.instances.set('logger', logger);
  container.instances.set('events.bridge.redis', bridge);

  const provider = new RedisServiceProvider(app);
  provider.register();
  await provider.boot();
  assert.equal(bridge.starts, 1);
  await provider.boot();
  assert.equal(bridge.starts, 1, 'provider boot remains idempotent');
  await provider.teardown();
  assert.equal(bridge.stops, 1);
});

test('legacy root-level default, cache, subscriber, and publisher connection maps remain supported', async (t) => {
  const server = new FakeRedisServer();
  const address = await server.listen();
  t.after(() => server.close());

  const legacy = {
    profile: 'compat',
    strictConnections: false,
    defaultConnection: 'default',
    subscriberConnection: 'subscriber',
    publisherConnection: 'publisher',
    default: { driver: 'standalone', host: address.host, port: address.port, db: 0, protocol: 2 },
    cache: { driver: 'standalone', host: address.host, port: address.port, db: 1, protocol: 2 },
    subscriber: { driver: 'standalone', host: address.host, port: address.port, db: 2, protocol: 2 },
    publisher: { driver: 'standalone', host: address.host, port: address.port, db: 3, protocol: 2 },
  };

  const { app } = createApp(legacy);
  const provider = new RedisServiceProvider(app);
  provider.register();
  const manager = app.resolve('redis.manager');

  assert.deepEqual(manager.configuredNames().sort(), ['cache', 'default', 'publisher', 'subscriber']);
  assert.equal(manager.config().connections.default.database, 0);
  assert.equal(manager.config().connections.cache.database, 1);
  assert.equal(manager.config().connections.subscriber.database, 2);
  assert.equal(manager.config().connections.publisher.database, 3);
  await manager.ready('default', { timeoutMs: 2_000 });
  assert.equal(await manager.ping('default'), 'PONG');
  await provider.teardown();
});

test('degraded or pressured client health is not reported as healthy', async (t) => {
  const server = new FakeRedisServer();
  const address = await server.listen();
  t.after(() => server.close());

  const { app } = createApp(baseConfig(address));
  const provider = new RedisServiceProvider(app);
  provider.register();
  const manager = app.resolve('redis.manager');
  const client = await manager.ready('default', { timeoutMs: 2_000 });
  const originalHealth = client.health.bind(client);
  client.health = () => ({ ...originalHealth(), status: 'degraded' });

  const health = await manager.health('default', { ping: false });
  assert.equal(health.ok, false);
  assert.equal(health.status, 'degraded');
  await provider.teardown();
});

test('unsupported topology features fail with structured provider errors', async () => {
  const { app } = createApp({
    enabled: true,
    profile: 'enterprise',
    strictConfig: true,
    connections: {
      default: {
        driver: 'cluster',
        nodes: ['127.0.0.1:7000'],
        db: 0,
        autoConnect: false,
        lazyConnect: true,
      },
    },
  });
  const provider = new RedisServiceProvider(app);
  provider.register();
  const manager = app.resolve('redis.manager');
  assert.throws(
    () => manager.tracking('default'),
    (error) => error instanceof RedisProviderError && error.code === 'REDIS_TRACKING_UNSUPPORTED',
  );
  await provider.teardown();
});

test('liveness, readiness, and dependency probes expose distinct orchestration semantics', async (t) => {
  const server = new FakeRedisServer();
  const address = await server.listen();
  t.after(() => server.close());

  const { app } = createApp(baseConfig(address));
  const provider = new RedisServiceProvider(app);
  provider.register();
  const manager = app.resolve('redis.manager');

  assert.equal(manager.liveness('default').status, 'up');
  assert.equal(manager.liveness('default').created, false);

  const readiness = await manager.readiness('default', { timeoutMs: 2_000 });
  assert.equal(readiness.ready, true);
  assert.equal(readiness.status, 'ready');

  const dependency = await manager.dependency('default', { connect: false, ping: true, timeoutMs: 2_000 });
  assert.equal(dependency.available, true);
  assert.equal(dependency.status, 'available');

  const all = await app.resolve('redis.readiness.all')({ names: ['default'], timeoutMs: 2_000 });
  assert.equal(all.ready, true);
  await provider.teardown();
});
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawMongoServiceProvider } from '../../integrations/RawMongoServiceProvider.js';

class FakeApplication {
  constructor(configuration) {
    this.configuration = configuration;
    this.factories = new Map();
    this.instances = new Map();
    this.container = this;
    this.singleton('config', () => ({
      get: (key) => key.split('.').reduce((value, segment) => value?.[segment], this.configuration),
    }));
    this.singleton('logger', () => ({ info() {}, error() {} }));
  }
  singleton(key, factory) { this.factories.set(key, factory); return this; }
  bind(key, factory) { return this.singleton(key, factory); }
  has(key) { return this.factories.has(key) || this.instances.has(key); }
  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    const factory = this.factories.get(key);
    if (!factory) return null;
    const value = factory(this);
    this.instances.set(key, value);
    return value;
  }
  tag() {}
}

class FakeClient {
  constructor(uri, options) {
    this.url = uri;
    this.options = options;
    this.s = { defaultDb: /\/([^/?]+)(?:\?|$)/.exec(uri)?.[1] || 'rawnode', connected: false };
    this.connected = false;
    this.connectCalls = 0;
    this.closeCalls = 0;
    this._globalModelBinding = options.globalModelBinding !== false;
    this.resourceBudgets = { snapshot: () => ({ used: 0 }) };
    this.commandDescriptors = { snapshot: () => ({ count: 1 }) };
    this.tracer = { snapshot: () => ({ enabled: true }) };
    this.flightRecorder = { snapshot: () => ({ items: [] }) };
    this.metricsCollector = { snapshot: () => ({}) };
  }
  db(name) {
    const databaseName = name || this.s.defaultDb;
    return {
      client: this,
      databaseName,
      collection: (collectionName) => ({ client: this, dbName: databaseName, collectionName }),
    };
  }
  async connect() { this.connectCalls++; this.connected = true; this.s.connected = true; return this; }
  async close() { this.closeCalls++; this.connected = false; this.s.connected = false; return { closed: true }; }
  diagnostics() { return { state: this.connected ? 'ready' : 'idle' }; }
  health() { return { ok: true }; }
  setQueryCache(cache) { this.queryCache = cache; return this; }
}

test('provider maps enterprise configuration and manages named connections without global client leakage', async () => {
  const created = [];
  const app = new FakeApplication({
    rawmongo: {
      enabled: true,
      default: 'mongodb',
      database: 'primary_db',
      profile: 'enterprise',
      eagerConnect: true,
      eagerConnections: ['analytics'],
      bootConcurrency: 2,
      commands: { enabled: false },
      cache: { enabled: false },
      topology: { engine: 'sdam', heartbeatFrequencyMS: 2_500, localThresholdMS: 9 },
      pool: { minPoolSize: 0, maxPoolSize: 77, maxConnecting: 4 },
      retry: { retryReads: true, retryWrites: true, retries: 2 },
      transport: { segmentedWire: true, segmentedThresholdBytes: 32_768 },
      memory: { clientMemoryLimitBytes: 64 * 1024 * 1024, poolMemoryLimitBytes: 16 * 1024 * 1024 },
      limits: { verifyChecksum: true, strictFlags: true, maxInFlightPerConnection: 321 },
      execution: { globalModelBinding: false, postCommitPolicy: 'propagate' },
      connections: {
        analytics: {
          uri: 'mongodb://analytics.test:27017/analytics_db',
          database: 'analytics_db',
          pool: { maxPoolSize: 12 },
          eagerConnect: true,
        },
      },
    },
    database: {
      connections: {
        mongodb: { uri: 'mongodb://primary.test:27017/primary_db', database: 'primary_db' },
      },
    },
  });

  const provider = new RawMongoServiceProvider(app, {
    clientFactory(uri, options) {
      const client = new FakeClient(uri, options);
      created.push(client);
      return client;
    },
  });
  provider.register();

  assert.equal(created.length, 1, 'default connection is created during registration');
  assert.equal(created[0].options.topologyEngine, 'sdam');
  assert.equal(created[0].options.heartbeatFrequencyMS, 2_500);
  assert.equal(created[0].options.localThresholdMS, 9);
  assert.equal(created[0].options.maxPoolSize, 77);
  assert.equal(created[0].options.segmentedWire, true);
  assert.equal(created[0].options.verifyChecksum, true);
  assert.equal(created[0].options.maxInFlightPerConnection, 321);
  assert.equal(created[0].options.globalModelBinding, false);

  const manager = app.resolve('rawmongo.manager');
  assert.equal(manager.has('mongodb'), true);
  assert.equal(manager.has('analytics'), true);
  assert.equal(typeof app.resolve('rawmongo.connection'), 'function');
  assert.equal(typeof app.resolve('rawmongo.db'), 'function');
  assert.equal(typeof app.resolve('rawmongo.model'), 'function');

  await provider.boot();
  assert.equal(created.length, 2, 'named connection factory is lazy until boot/connect');
  assert.equal(created[0].connectCalls, 1);
  assert.equal(created[1].connectCalls, 1);
  assert.equal(created[1].options.maxPoolSize, 12);
  assert.equal(manager.client('analytics'), created[1]);
  assert.equal((await manager.db('analytics')).databaseName, 'analytics_db');

  await provider.teardown();
  assert.equal(created[0].closeCalls, 1, 'provider closes its owned default client');
  assert.equal(created[1].closeCalls, 1, 'manager closes owned named clients');
});


test('provider exposes transaction-safe audit, outbox, unit-of-work, and type-generation services', async () => {
  const app = new FakeApplication({
    rawmongo: {
      enabled: true,
      database: 'audit_db',
      profile: 'enterprise',
      eagerConnect: false,
      commands: { enabled: false },
      cache: { enabled: false },
      orm: {
        audit: {
          enabled: true,
          required: true,
          secret: '0123456789abcdef0123456789abcdef',
          keyId: 'audit-primary',
          stream: 'application',
        },
        outbox: { enabled: true, collection: 'domain_outbox' },
      },
      types: { output: 'types/models.d.ts' },
    },
    database: { connections: { mongodb: { uri: 'mongodb://audit.test:27017/audit_db' } } },
  });
  const provider = new RawMongoServiceProvider(app, { clientFactory: (uri, options) => new FakeClient(uri, options) });
  provider.register();

  assert.equal(app.resolve('rawmongo.audit.chain').snapshot().keyId, 'audit-primary');
  assert.equal(app.resolve('rawmongo.audit.ledger').snapshot().requireTransaction, true);
  assert.equal(app.resolve('rawmongo.audit').snapshot().ledger.requireTransaction, true);
  assert.equal(typeof app.resolve('rawmongo.unitOfWork'), 'function');
  assert.equal(typeof app.resolve('rawmongo.outbox.dispatcher'), 'function');
  assert.equal(typeof app.resolve('rawmongo.types.generator').generate, 'function');

  await provider.teardown();
});

test('provider fails registration when tamper-evident audit is required without a purpose-specific key', () => {
  const app = new FakeApplication({
    rawmongo: {
      enabled: true,
      commands: { enabled: false },
      orm: { audit: { enabled: true, required: true } },
    },
    database: { connections: { mongodb: { uri: 'mongodb://audit.test:27017/audit_db' } } },
  });
  const provider = new RawMongoServiceProvider(app, { clientFactory: (uri, options) => new FakeClient(uri, options) });
  assert.throws(() => provider.register(), (error) => error.code === 'RAWMONGO_AUDIT_KEY_REQUIRED');
});

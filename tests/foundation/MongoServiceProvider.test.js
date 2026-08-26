'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

import {
  MongoServiceProvider,
  RAWMONGO_CONNECTION_STATES,
} from '../../../src/foundation/providers/MongoServiceProvider.js';
import { Schema, Model, Mongo } from '#rawmongo';

class TestContainer {
  constructor() {
    this.instances = new Map();
    this.bindings = new Map();
    this.tags = new Map();
  }

  has(key) { return this.instances.has(key) || this.bindings.has(key); }

  instance(key, value) {
    this.instances.set(key, value);
    this.bindings.delete(key);
    return this;
  }

  singleton(key, factory) {
    this.bindings.set(key, { factory, resolved: false, value: undefined });
    this.instances.delete(key);
    return this;
  }

  bind(key, factory) { return this.singleton(key, factory); }

  tag(key, ...tags) {
    for (const tag of tags.flat()) {
      const keys = this.tags.get(tag) || new Set();
      keys.add(key);
      this.tags.set(tag, keys);
    }
    return this;
  }

  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    const entry = this.bindings.get(key);
    if (!entry) throw new Error(`Missing test binding: ${String(key)}`);
    if (!entry.resolved) {
      entry.value = typeof entry.factory === 'function' ? entry.factory() : entry.factory;
      entry.resolved = true;
    }
    return entry.value;
  }
}

class TestApplication {
  constructor(configuration) {
    this.container = new TestContainer();
    this.container.instance('config', {
      get(path) {
        return String(path).split('.').reduce((value, part) => value?.[part], configuration);
      },
    });
    this.events = [];
    this.container.instance('events', {
      dispatch: (name, payload) => this.events.push({ name, payload }),
    });
    this.logs = [];
    this.container.instance('logger', {
      debug: (...args) => this.logs.push(['debug', ...args]),
      info: (...args) => this.logs.push(['info', ...args]),
      warn: (...args) => this.logs.push(['warn', ...args]),
      error: (...args) => this.logs.push(['error', ...args]),
    });
  }

  has(key) { return this.container.has(key); }
  resolve(key) { return this.container.resolve(key); }
  instance(key, value) { return this.container.instance(key, value); }
  singleton(key, factory) { return this.container.singleton(key, factory); }
  bind(key, factory) { return this.container.bind(key, factory); }
}

class TestRegistry {
  constructor() { this.valuesByName = new Map(); }
  has(name) { return this.valuesByName.has(name); }
  get(name) { return this.valuesByName.get(name); }
  register(name, value) { this.valuesByName.set(name, value); return this; }
  unregister(name) { return this.valuesByName.delete(name); }
  values() { return this.valuesByName.values(); }
}

class TestDb {
  constructor(client, databaseName) {
    this.client = client;
    this.databaseName = databaseName;
  }
  collection(name, options = {}) { return { name, options, db: this }; }
}

class TestClient extends EventEmitter {
  constructor(uri, options, behavior = {}) {
    super();
    this.url = uri;
    this.options = options;
    this.rawOptions = options;
    this.behavior = behavior;
    this.s = { connected: false, defaultDb: 'test' };
    this.connected = false;
    this.calls = [];
    this.queryCache = null;
    this.extensions = {
      validators: new TestRegistry(),
      register: (kind, name, value) => {
        this.extensions[kind] ||= new TestRegistry();
        this.extensions[kind].register(name, value);
      },
      freeze: () => { this.extensions.frozen = true; },
    };
  }

  async connect() {
    this.calls.push('connect');
    if (this.behavior.connectError) throw this.behavior.connectError;
    this.connected = true;
    this.s.connected = true;
    this.emit('connected', { ok: true });
    return this;
  }

  async close() {
    this.calls.push('close');
    this.connected = false;
    this.s.connected = false;
    this.emit('closed');
  }

  db(name) { return new TestDb(this, name || 'test'); }
  executeCommand(database, command) { return Promise.resolve({ ok: 1, database, command }); }
  health() { return Promise.resolve({ ok: this.connected, connected: this.connected }); }
  metrics() { return { commands: this.calls.filter((call) => call === 'command').length }; }
  diagnostics() { return { fake: true }; }
  exportPrometheus() { return 'rawnode_mongo_test 1'; }
  capabilities() { return { sessions: true, transactions: true }; }
  startSession(options = {}) {
    const session = {
      options,
      ended: false,
      async endSession() { this.ended = true; },
    };
    this.calls.push(['startSession', options]);
    return session;
  }
  async withSession(callback, options = {}) {
    const session = this.startSession(options);
    this.calls.push(['withSession', options]);
    try { return await callback(session); }
    finally { await session.endSession(); }
  }
  async withTransaction(callback, options = {}) {
    const session = this.startSession(options);
    this.calls.push(['withTransaction', options]);
    try { return await callback(session); }
    finally { await session.endSession(); }
  }
  watch(pipeline = [], options = {}) {
    const stream = { pipeline, options, client: this };
    this.calls.push(['watch', pipeline, options]);
    return stream;
  }
  useCommandMiddleware() { return this; }
  setQueryCache(cache) { this.queryCache = cache; return this; }
  registerExtension(kind, name, value) {
    this.extensions[kind] ||= new TestRegistry();
    this.extensions[kind].register(name, value);
    return this;
  }
  freezeExtensions() { this.extensions.frozen = true; return this; }
  rotateCredentials() { return Promise.resolve(this); }
  rotateTlsContext() { return Promise.resolve(this); }
}

function configuration(overrides = {}) {
  return {
    database: {
      default: 'mongodb',
      connections: {
        mongodb: {
          driver: 'mongodb',
          host: '127.0.0.1',
          port: 27017,
          database: 'application',
          ...overrides.mongodb,
        },
        analytics: {
          driver: 'mongodb',
          host: '127.0.0.1',
          port: 27018,
          database: 'analytics',
          required: false,
          ...overrides.analytics,
        },
      },
    },
    rawmongo: {
      profile: 'compat',
      eagerConnections: ['mongodb', 'analytics'],
      failFast: true,
      bootSummary: false,
      cache: { enabled: false },
      validation: { enabled: false },
      commands: { enabled: true },
      extensions: { freezeOnBoot: false },
      ...overrides.rawmongo,
    },
  };
}

function createProvider(config, behaviors = {}) {
  const app = new TestApplication(config);
  const clients = new Map();
  const provider = new MongoServiceProvider(app, {
    clientFactory(uri, options, settings) {
      const client = new TestClient(uri, options, behaviors[settings.name] || {});
      clients.set(settings.name, client);
      return client;
    },
  });
  return { app, provider, clients };
}

test('register preserves V1 services while adding named enterprise connections', async () => {
  const { app, provider } = createProvider(configuration());
  provider.register();

  const manager = app.resolve('mongo');
  const settings = app.resolve('mongo.settings');

  assert.equal(manager.size, 2);
  assert.equal(manager.settings.connectionName, 'mongodb');
  assert.equal(manager.settings.database, 'application');
  assert.equal(settings.connectionName, 'mongodb');
  assert.equal(settings.database, 'application');
  assert.equal(settings.url.includes('application'), true);
  assert.equal(manager.schema(), Schema);
  assert.equal(typeof manager.schemaManager().create, 'function');
  assert.equal(app.resolve('mongoClient'), manager.client());
  assert.equal(app.resolve('db').databaseName, 'application');
  assert.equal(app.resolve('middleware.mongo'), app.resolve('mongo.middleware.context'));
  assert.equal(app.container.tags.get('console.command').has('command.mongo.ping'), true);

  await provider.teardown();
});

test('boot, request context, health, metrics, and teardown are deterministic', async () => {
  const { app, provider, clients } = createProvider(configuration());
  provider.register();
  await provider.boot();

  const manager = app.resolve('mongo');
  assert.equal(manager.isConnected(), true);
  assert.equal(manager.connection('mongodb').state, RAWMONGO_CONNECTION_STATES.READY);
  assert.equal(manager.connection('analytics').state, RAWMONGO_CONNECTION_STATES.READY);
  assert.equal(Model._client, manager.client('mongodb'));
  assert.equal(Mongo._client, manager.client('mongodb'));
  assert.equal((await manager.healthAll()).ok, true);
  assert.match(manager.prometheus(), /rawnode_mongo_test/);
  assert.equal(manager.diagnostics().manager.connectionName, 'mongodb');
  assert.deepEqual(manager.names(), ['mongodb', 'analytics']);

  await manager.using('analytics', async () => {
    assert.equal(manager.currentConnectionName(), 'analytics');
    assert.equal(manager.db().databaseName, 'analytics');
  });

  await provider.teardown();
  assert.deepEqual(clients.get('mongodb').calls, ['connect', 'close']);
  assert.deepEqual(clients.get('analytics').calls, ['connect', 'close']);
});

test('lazy connections remain unconnected until ready()', async () => {
  const config = configuration({
    rawmongo: { eagerConnections: [], eagerConnect: false, failFast: false },
    analytics: { eagerConnect: false },
  });
  const { app, provider, clients } = createProvider(config);
  provider.register();
  await provider.boot();

  const manager = app.resolve('mongo');
  assert.equal(manager.isConnected(), false);
  assert.equal(clients.get('mongodb').calls.length, 0);

  await manager.ready();
  assert.equal(manager.isConnected(), true);
  await provider.teardown();
});

test('fail-fast boot closes connections that became ready before another required connection failed', async () => {
  const config = configuration({ analytics: { required: true } });
  const failure = Object.assign(new Error('analytics unavailable'), { code: 'TEST_CONNECT_FAILURE' });
  const { provider, clients } = createProvider(config, {
    analytics: { connectError: failure },
  });
  provider.register();

  await assert.rejects(() => provider.boot(), /analytics unavailable/);
  assert.equal(clients.get('mongodb').calls.includes('close'), true);
  assert.equal(clients.get('analytics').calls.includes('close'), true);
});


test('late-registered events, cache, and validator services are discovered during boot', async () => {
  const config = configuration({
    rawmongo: {
      eagerConnections: ['mongodb'],
      cache: { enabled: true, binding: 'cache' },
      validation: { enabled: true, binding: 'validator.manager', extensionName: 'rawnode' },
    },
  });
  const { app, provider, clients } = createProvider(config);

  // Mongo registers before Events/Cache/Validator in the framework provider
  // order. These bindings intentionally appear after Mongo.register().
  app.container.instances.delete('events');
  provider.register();

  const dispatched = [];
  app.instance('events', { dispatch: (name, payload) => dispatched.push({ name, payload }) });

  const cacheData = new Map();
  app.instance('cache', {
    async get(key) { return cacheData.get(key); },
    async set(key, value) { cacheData.set(key, value); return true; },
    async delete(key) { return cacheData.delete(key); },
  });
  app.instance('validator.manager', {
    validate(document) { return { ok: true, value: document }; },
  });

  await provider.boot();

  const client = clients.get('mongodb');
  assert.ok(client.queryCache);
  assert.equal(client.extensions.validators.has('rawnode'), true);
  assert.equal(dispatched.some((entry) => entry.name === 'mongo:provider:booting'), true);
  assert.equal(dispatched.some((entry) => entry.name === 'mongo:provider:ready'), true);

  await provider.teardown();
});


test('context middleware propagates trusted application context without trusting headers by default', async () => {
  const { app, provider } = createProvider(configuration());
  provider.register();
  await provider.boot();

  const middleware = app.resolve('mongo.middleware.context');
  const request = {
    id: 'request-1',
    tenant: { id: 'tenant-1' },
    headers: {
      'x-mongo-connection': 'analytics',
      'x-request-id': 'untrusted-header-request',
    },
  };

  await middleware.handle(request, null, async () => {
    const manager = app.resolve('mongo');
    assert.equal(manager.currentConnectionName(), 'mongodb');
    assert.equal(manager.getContext().requestId, 'request-1');
    assert.equal(manager.getContext().tenantId, 'tenant-1');
    assert.equal(request.db.databaseName, 'application');
  });

  await provider.teardown();
});

test('public settings and events never expose URI credentials', async () => {
  const config = configuration({
    mongodb: {
      uri: 'mongodb://private-user:private-password@127.0.0.1:27017/application',
    },
    rawmongo: { eagerConnections: [] },
  });
  const { app, provider } = createProvider(config);
  provider.register();

  const serializedSettings = JSON.stringify(app.resolve('mongo.settings'));
  const serializedEvents = JSON.stringify(app.events);
  assert.equal(serializedSettings.includes('private-password'), false);
  assert.equal(serializedSettings.includes('private-user'), false);
  assert.equal(serializedEvents.includes('private-password'), false);
  assert.equal(serializedEvents.includes('private-user'), false);

  await provider.teardown();
});


test('session, transaction, watch, and named-connection helpers preserve context and routing', async () => {
  const { app, provider, clients } = createProvider(configuration());
  provider.register();
  await provider.boot();

  const manager = app.resolve('mongo');
  const sessionResult = await manager.withSession(async (session, connection) => {
    assert.equal(connection.name, 'mongodb');
    assert.equal(manager.getContext().session, session);
    return 'session-ok';
  });
  assert.equal(sessionResult, 'session-ok');

  const transactionResult = await app.mongoTransaction(async (session, connection) => {
    assert.equal(connection.name, 'mongodb');
    assert.equal(manager.getContext().session, session);
    return 'transaction-ok';
  }, { timeoutMS: 5000 });
  assert.equal(transactionResult, 'transaction-ok');

  const analyticsSession = manager.startSession({ connection: 'analytics', causalConsistency: true });
  assert.equal(analyticsSession.options.causalConsistency, true);
  assert.equal(clients.get('analytics').calls.some((entry) => Array.isArray(entry) && entry[0] === 'startSession'), true);

  const stream = manager.watch([{ $match: { operationType: 'insert' } }], { connection: 'analytics', fullDocument: 'updateLookup' });
  assert.equal(stream.client, clients.get('analytics'));
  assert.deepEqual(stream.pipeline, [{ $match: { operationType: 'insert' } }]);
  assert.equal(stream.options.fullDocument, 'updateLookup');

  await provider.teardown();
});
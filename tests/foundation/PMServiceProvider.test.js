'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PMServiceProvider } from '../../../src/foundation/providers/PMServiceProvider.js';

class FakeEvents extends EventEmitter {
  dispatch(name, ...args) { this.emit(name, ...args); }
}

class FakeReadinessRegistry {
  constructor() { this.checks = new Map(); }
  register(name, check, options = {}) { this.checks.set(name, { check, options }); return this; }
  unregister(name) { return this.checks.delete(name); }
}

class FakeContainer {
  constructor() {
    this.bindings = new Map();
    this.aliases = new Map();
    this.tags = new Map();
  }

  singleton(key, factory) { this.bindings.set(key, { factory, resolved: false, value: undefined }); }
  instance(key, value) { this.bindings.set(key, { resolved: true, value }); }
  alias(alias, original) { this.aliases.set(alias, original); }
  tag(key, ...tags) {
    for (const tag of tags) {
      if (!this.tags.has(tag)) this.tags.set(tag, new Set());
      this.tags.get(tag).add(key);
    }
  }
  bound(key) { return this.bindings.has(key) || this.aliases.has(key); }
  has(key) { return this.bound(key); }
  resolve(key) {
    const actual = this.aliases.get(key) || key;
    const record = this.bindings.get(actual);
    if (!record) throw new Error(`Missing binding: ${String(actual)}`);
    if (!record.resolved) {
      record.value = record.factory(this);
      record.resolved = true;
    }
    return record.value;
  }
}

function deepGet(object, key, fallback) {
  let current = object;
  for (const part of String(key).split('.')) {
    if (current == null || typeof current !== 'object') return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

class FakeApplication {
  constructor(pmConfig = {}) {
    this.rootPath = process.cwd();
    this.environment = 'development';
    this.applicationProfile = 'full';
    this.container = new FakeContainer();
    this.config = { get: (key, fallback) => deepGet({ pm: pmConfig }, key, fallback) };

    this.container.instance('app', this);
    this.container.instance('config', this.config);
    this.container.instance('logger', { info() {}, warn() {}, error() {}, debug() {} });
    this.container.instance('events', new FakeEvents());
    this.container.instance('app.readiness', new FakeReadinessRegistry());
    this.container.instance('console.registry', { async syncFromContainer() {} });
  }

  singleton(...args) { return this.container.singleton(...args); }
  instance(...args) { return this.container.instance(...args); }
  alias(...args) { return this.container.alias(...args); }
  tag(...args) { return this.container.tag(...args); }
  bound(...args) { return this.container.bound(...args); }
  resolve(...args) { return this.container.resolve(...args); }
  tryResolve(key, fallback = null) { try { return this.resolve(key); } catch { return fallback; } }
}

function preserveEnvironment(keys) {
  const old = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  return () => {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

test('PMServiceProvider binds enterprise services, helpers, aliases, and tagged commands', async () => {
  const restore = preserveEnvironment(['RAWNODE_PM_MANAGED']);
  delete process.env.RAWNODE_PM_MANAGED;
  const app = new FakeApplication();
  const provider = new PMServiceProvider(app);

  try {
    provider.register();
    assert.equal(app.bound('pm.manager'), true);
    assert.equal(app.bound('pm.runtime'), true);
    assert.equal(app.bound('runtime.pm'), true);
    assert.equal(app.bound('pm.control.client'), true);
    assert.equal(typeof app.pm, 'function');
    assert.equal(typeof app.pmReady, 'function');
    assert.equal(typeof app.pmTrackServer, 'function');
    assert.equal(app.container.tags.get('console.command').size, 7);

    await provider.boot();
    assert.equal(app.pm().snapshot().runtime.started, false);
  } finally {
    await provider.teardown();
    restore();
  }
});

test('managed runtime starts lazily, remains unready until explicitly declared, and closes cleanly', async () => {
  const restore = preserveEnvironment([
    'RAWNODE_PM_MANAGED',
    'RAWNODE_PM_CONTROL_PING_ON_BOOT',
  ]);
  process.env.RAWNODE_PM_MANAGED = '1';
  process.env.RAWNODE_PM_CONTROL_PING_ON_BOOT = 'false';

  const app = new FakeApplication({ runtime: { autoReadyAfterBoot: false } });
  const provider = new PMServiceProvider(app);

  try {
    provider.register();
    await provider.boot();
    const manager = app.pm();

    assert.equal(manager.snapshot().runtime.started, true);
    assert.equal((await manager.readiness()).ready, false);

    manager.ready({ source: 'test' });
    const readiness = await manager.readiness();
    assert.equal(readiness.ok, true);
    assert.equal(readiness.ready, true);
  } finally {
    await provider.teardown();
    restore();
  }
});

test('optional dependency failures are degraded without making the worker unhealthy', async () => {
  const restore = preserveEnvironment(['RAWNODE_PM_MANAGED', 'RAWNODE_PM_CONTROL_PING_ON_BOOT']);
  process.env.RAWNODE_PM_MANAGED = '1';
  process.env.RAWNODE_PM_CONTROL_PING_ON_BOOT = 'false';

  const app = new FakeApplication({
    runtime: {
      resources: { enabled: true, include: ['mongo'], required: [] },
    },
  });
  app.singleton('mongo.health', () => async () => ({ ok: false, error: 'offline' }));
  app.singleton('mongo.metrics', () => () => ({ queries: 0 }));

  const provider = new PMServiceProvider(app);
  try {
    provider.register();
    await provider.boot();
    app.pmReady({ source: 'test' });

    const health = await app.pmHealth();
    assert.equal(health.ok, true);
    assert.equal(health.resources['rawnode.mongo'].degraded, true);
    assert.equal(health.resources['rawnode.mongo'].dependencyOk, false);
  } finally {
    await provider.teardown();
    restore();
  }
});

test('required dependency failures make runtime readiness fail', async () => {
  const restore = preserveEnvironment(['RAWNODE_PM_MANAGED', 'RAWNODE_PM_CONTROL_PING_ON_BOOT']);
  process.env.RAWNODE_PM_MANAGED = '1';
  process.env.RAWNODE_PM_CONTROL_PING_ON_BOOT = 'false';

  const app = new FakeApplication({
    runtime: {
      resources: { enabled: true, include: ['mongo'], required: ['mongo'] },
    },
  });
  app.singleton('mongo.health', () => async () => ({ ok: false, error: 'offline' }));

  const provider = new PMServiceProvider(app);
  try {
    provider.register();
    await provider.boot();
    app.pmReady({ source: 'test' });

    const readiness = await app.resolve('pm.readiness')();
    assert.equal(readiness.ok, false);
  } finally {
    await provider.teardown();
    restore();
  }
});

test('readiness metadata is bounded and IPC-safe for circular values, BigInt, accessors, and binary data', async () => {
  const restore = preserveEnvironment(['RAWNODE_PM_MANAGED', 'RAWNODE_PM_CONTROL_PING_ON_BOOT']);
  process.env.RAWNODE_PM_MANAGED = '1';
  process.env.RAWNODE_PM_CONTROL_PING_ON_BOOT = 'false';

  const app = new FakeApplication({ runtime: { autoReadyAfterBoot: false } });
  const provider = new PMServiceProvider(app);

  try {
    provider.register();
    await provider.boot();

    const metadata = { id: 1n, binary: Buffer.alloc(1024, 7), password: 'must-not-leak' };
    metadata.self = metadata;
    Object.defineProperty(metadata, 'computed', {
      enumerable: true,
      get() { throw new Error('getter must not execute'); },
    });

    let readyPacket = null;
    app.pmRuntime().once('packet', (packet) => {
      if (packet.type === 'runtime:ready') readyPacket = packet;
    });

    assert.doesNotThrow(() => app.pmReady(metadata));
    assert.ok(readyPacket);
    assert.doesNotThrow(() => JSON.stringify(readyPacket));
    assert.equal(readyPacket.payload.id, '1n');
    assert.equal(readyPacket.payload.self, '[Circular]');
    assert.equal(readyPacket.payload.computed, '[Accessor]');
    assert.equal(readyPacket.payload.binary.type, 'Buffer');
    assert.equal(readyPacket.payload.binary.truncated, true);
    assert.equal(readyPacket.payload.password, '[redacted]');
  } finally {
    await provider.teardown();
    restore();
  }
});

test('disabled PM remains lazy and teardown is idempotent', async () => {
  const restore = preserveEnvironment(['RAWNODE_PM_MANAGED', 'RAWNODE_PM_ENABLED']);
  delete process.env.RAWNODE_PM_MANAGED;
  process.env.RAWNODE_PM_ENABLED = 'false';

  const app = new FakeApplication();
  const provider = new PMServiceProvider(app);

  try {
    provider.register();
    await provider.boot();
    assert.equal(app.pm().snapshot().runtime.instantiated, false);
    await provider.teardown();
    await provider.teardown();
  } finally {
    restore();
  }
});

test('protocol readiness gate publishes ready only after every required protocol is available', async () => {
  const restore = preserveEnvironment(['RAWNODE_PM_MANAGED', 'RAWNODE_PM_CONTROL_PING_ON_BOOT']);
  process.env.RAWNODE_PM_MANAGED = '1';
  process.env.RAWNODE_PM_CONTROL_PING_ON_BOOT = 'false';

  const app = new FakeApplication({
    runtime: {
      autoReadyAfterBoot: false,
      autoReadyOnProtocols: true,
      requiredProtocols: ['http', 'websocket', 'tcp', 'udp'],
    },
  });
  const provider = new PMServiceProvider(app);

  try {
    provider.register();
    await provider.boot();
    const manager = app.pm();

    app.pmProtocolReady('http', { port: 3000 });
    app.pmProtocolReady('websocket');
    app.pmProtocolReady('tcp');
    assert.equal((await manager.readiness()).ready, false);

    app.pmProtocolReady('udp');
    assert.equal((await manager.readiness()).ready, true);
  } finally {
    await provider.teardown();
    restore();
  }
});

test('server tracking is deduplicated and public settings never expose the token path', async () => {
  const restore = preserveEnvironment(['RAWNODE_PM_MANAGED']);
  process.env.RAWNODE_PM_MANAGED = '1';

  const app = new FakeApplication({ control: { pingOnBoot: false } });
  const provider = new PMServiceProvider(app);
  const server = new EventEmitter();
  server.close = (callback) => callback?.();

  try {
    provider.register();
    await provider.boot();
    app.pmTrackServer(server, { name: 'hybrid' });
    app.pmTrackServer(server, { name: 'hybrid-again' });

    assert.equal(app.pm().snapshot().trackedServers, 1);
    assert.equal(app.resolve('pm.settings').paths.token, '[private-token-file]');
    assert.notEqual(app.resolve('pm.paths').token, '[private-token-file]');
  } finally {
    await provider.teardown();
    restore();
  }
});
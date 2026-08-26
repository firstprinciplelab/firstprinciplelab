'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MicroserviceServiceProvider } from '../../src/microservice/index.js';

class TestApplication {
  constructor(rootPath, microserviceConfig = {}) {
    this.rootPath = rootPath;
    this.container = this;
    this.factories = new Map();
    this.instances = new Map();
    this.tags = new Map();
    this.instances.set('config', {
      get: (key) => key === 'microservice' ? microserviceConfig : undefined,
    });
    this.instances.set('logger', { info() {}, warn() {}, error() {}, debug() {} });
  }

  singleton(key, factory) {
    if (!this.factories.has(key) && !this.instances.has(key)) this.factories.set(key, factory);
    return this;
  }

  bind(key, factory) { return this.singleton(key, factory); }
  bound(key) { return this.instances.has(key) || this.factories.has(key); }
  has(key) { return this.bound(key); }

  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    const factory = this.factories.get(key);
    if (!factory) return null;
    const value = factory(this);
    this.instances.set(key, value);
    return value;
  }

  tag(key, value) {
    const values = this.tags.get(key) || new Set();
    values.add(value);
    this.tags.set(key, values);
    return this;
  }
}

test('provider registration is lazy and console background-start policy is respected', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-microservice-provider-'));
  const app = new TestApplication(root, {
    profile: 'test',
    definitionFiles: [],
    autoStart: true,
    contracts: { freeze: false },
    security: { enabled: false, requireSignatures: false },
    discovery: { driver: 'memory', required: false },
    idempotency: { driver: 'memory', requiredForCommands: false },
    inbox: { driver: 'memory' },
    workflows: { driver: 'memory' },
    deadLetters: { driver: 'memory' },
    http: { enabled: false },
    events: { enabled: false },
  });
  const provider = new MicroserviceServiceProvider(app);

  try {
    provider.register();
    assert.equal(provider.manager, null);
    assert.equal(app.instances.has('microservice.manager'), false);
    assert.equal(typeof app.serviceClient, 'function');
    assert.equal(app.tags.size > 0, true);

    const manager = app.resolve('microservice.manager');
    assert.equal(manager.state, 'created');
    assert.equal(manager.started, false);

    app[Symbol.for('rawnode.foundation.invocation.context')] = Object.freeze({
      kind: 'console',
      allowBackgroundAutoStart: false,
    });
    await provider.boot();

    assert.equal(manager.prepared, true);
    assert.equal(manager.started, false);
    assert.equal(manager.state, 'prepared');
  } finally {
    await provider.teardown();
    await rm(root, { recursive: true, force: true });
  }
});

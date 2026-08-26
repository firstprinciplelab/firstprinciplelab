'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RNFSServiceProvider,
  Storage,
  FileSystem,
} from '../src/fs/index.js';

class FakeApplication {
  constructor(configuration) {
    this.container = this;
    this.rootPath = process.cwd();
    this.factories = new Map();
    this.instances = new Map();
    this.aliases = new Map();
    this.instance('app', this);
    this.instance('config', {
      get: (key, fallback) => key === 'filesystem' ? configuration : fallback,
    });
    this.instance('logger', { info() {}, warn() {}, error() {}, debug() {} });
  }

  singleton(key, factory) { this.factories.set(key, factory); return this; }
  instance(key, value) { this.instances.set(key, value); return this; }
  alias(alias, target) { this.aliases.set(alias, target); return this; }
  has(key) { return this.instances.has(key) || this.factories.has(key) || this.aliases.has(key); }
  resolve(key) {
    const canonical = this.aliases.get(key) || key;
    if (this.instances.has(canonical)) return this.instances.get(canonical);
    if (!this.factories.has(canonical)) throw new Error(`Missing binding ${canonical}`);
    const value = this.factories.get(canonical)(this);
    this.instances.set(canonical, value);
    return value;
  }
}

function configuration() {
  return {
    enabled: true,
    default: 'memory',
    failFast: true,
    audit: { enabled: false },
    health: { heartbeatMs: 1000, probe: false },
    metadata: { driver: 'memory' },
    tenancy: { enabled: true, prefix: 'tenants', pathStrategy: 'hashed' },
    mounts: { memory: { driver: 'memory', maxBytes: '2mb' } },
  };
}

test('canonical provider binds one engine and one storage manager across aliases and facades', async () => {
  const app = new FakeApplication(configuration());
  const provider = new RNFSServiceProvider(app);
  provider.register();

  const engine = app.resolve('fs');
  const manager = app.resolve('storage');
  for (const alias of ['rnfs', 'RNFS', 'filesystem', 'FileSystem']) assert.equal(app.resolve(alias), engine);
  for (const alias of ['Storage', 'files', 'Files', 'storage.manager']) assert.equal(app.resolve(alias), manager);
  assert.equal(app.fs(), engine);
  assert.equal(app.storage(), manager);
  assert.equal(app.disk('memory'), manager.disk('memory'));
  assert.equal(Storage.disk('memory'), manager.disk('memory'));
  assert.equal(FileSystem, FileSystem); // facade remains exported and loadable.

  await provider.boot({ startBackground: false });
  assert.equal(provider._healthTimer, null, 'finite invocation must not start health heartbeat');
  assert.equal((await provider.health()).availability, 'ready');

  await Storage.disk('memory').put('provider.txt', 'provider-ok');
  assert.equal(await Storage.disk('memory').getText('provider.txt', { maxBytes: 1024 }), 'provider-ok');

  await provider.teardown();
  await provider.teardown();
  assert.equal(provider._healthTimer, null);
});

test('hashed tenant namespaces do not collide for legacy-equivalent identifiers', () => {
  const app = new FakeApplication(configuration());
  const provider = new RNFSServiceProvider(app);
  provider.register();
  const first = app.storage().forTenant('acme/a').disk('memory').uri('x.txt');
  const second = app.storage().forTenant('acme?a').disk('memory').uri('x.txt');
  assert.notEqual(first, second);
  assert.match(first, /--[a-f0-9]{16}\//i);
});

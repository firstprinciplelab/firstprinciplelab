'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import BSON from '#bson';
import { MongoServiceProvider } from '../../../src/foundation/providers/MongoServiceProvider.js';

class TestContainer {
  constructor() { this.entries = new Map(); this.tags = new Map(); }
  has(key) { return this.entries.has(key); }
  instance(key, value) { this.entries.set(key, { value, resolved: true }); return this; }
  singleton(key, factory) { this.entries.set(key, { factory, value: undefined, resolved: false }); return this; }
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
    const entry = this.entries.get(key);
    if (!entry) throw new Error(`Missing test binding: ${String(key)}`);
    if (!entry.resolved) {
      entry.value = typeof entry.factory === 'function' ? entry.factory() : entry.factory;
      entry.resolved = true;
    }
    return entry.value;
  }
}

function makeApp(configuration) {
  const container = new TestContainer();
  const app = {
    container,
    has: (key) => container.has(key),
    resolve: (key) => container.resolve(key),
    instance: (key, value) => container.instance(key, value),
    singleton: (key, factory) => container.singleton(key, factory),
    bind: (key, factory) => container.bind(key, factory),
  };

  container.instance('config', {
    get(path) {
      return String(path).split('.').reduce((value, part) => value?.[part], configuration);
    },
  });
  container.instance('logger', { debug() {}, info() {}, warn() {}, error() {} });
  return app;
}

test('provider constructs the canonical MongoClient with genuine binary BSON in lazy mode', async () => {
  const bytes = BSON.serialize({ __rawnode_provider_probe__: 731_911 });
  const buffer = Buffer.isBuffer(bytes)
    ? bytes
    : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  assert.ok(buffer.length >= 8);
  assert.equal(buffer.readInt32LE(0), buffer.length);
  assert.equal(buffer[buffer.length - 1], 0);
  assert.equal(BSON.deserialize(buffer).__rawnode_provider_probe__, 731_911);

  const app = makeApp({
    database: {
      default: 'mongodb',
      connections: {
        mongodb: {
          driver: 'mongodb',
          host: '127.0.0.1',
          port: 27017,
          database: 'provider_binary_probe',
        },
      },
    },
    rawmongo: {
      eagerConnect: false,
      eagerConnections: [],
      bootSummary: false,
      cache: { enabled: false },
      validation: { enabled: false },
      commands: { enabled: false },
      extensions: { freezeOnBoot: false },
    },
  });

  const provider = new MongoServiceProvider(app);
  provider.register();
  await provider.boot();

  const manager = app.resolve('mongo');
  assert.equal(manager.client().constructor.name, 'MongoClient');
  assert.equal(manager.isConnected(), false);

  await provider.teardown();
});
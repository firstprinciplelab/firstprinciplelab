'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { EditorServiceProvider } from '../../src/editor/EditorServiceProvider.js';
import { rawMongoRuntimeDiagnostics } from '../../src/editor/storage/RawMongoRuntime.js';

class InjectedMongo {
  static collection(name) { return { name }; }
  static async ping() { return { ok: 1 }; }
  static async transaction(callback) { return callback({ id: 'session' }); }
}

class TestApplication {
  constructor() {
    this.container = this;
    this.instances = new Map([
      ['Mongo', InjectedMongo],
      ['config', {
        get(key, fallback) {
          if (key === 'editor') {
            return {
              profile: 'compat',
              realtime: { enabled: false },
              outbox: { enabled: false },
            };
          }
          return fallback;
        },
      }],
    ]);
    this.bindings = new Map();
  }

  singleton(key, factory) {
    this.bindings.set(key, { factory, resolved: false, value: undefined });
  }

  bind(key, factory) { this.singleton(key, factory); }
  instance(key, value) { this.instances.set(key, value); }
  has(key) { return this.instances.has(key) || this.bindings.has(key); }
  tag() {}
  tagged() { return []; }

  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    const entry = this.bindings.get(key);
    if (!entry) throw new Error(`Missing test binding: ${key}`);
    if (!entry.resolved) {
      entry.value = entry.factory(this);
      entry.resolved = true;
    }
    return entry.value;
  }
}

test('editor module provider bridges the container Mongo facade before repository resolution', async () => {
  const app = new TestApplication();
  const provider = new EditorServiceProvider(app);
  provider.register();

  const diagnostics = rawMongoRuntimeDiagnostics();
  assert.equal(diagnostics.available, true);
  assert.equal(diagnostics.source, 'container:Mongo');

  const health = await app.resolve('editor.repository').health();
  assert.deepEqual(health, {
    ok: true,
    driver: 'rawmongo',
    collection: 'editor_documents',
    database: null,
  });
});

'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorServiceProvider, createEditorConfig } from 'rawnode/editor';

class App {
  constructor() { this.factories = new Map(); this.instances = new Map(); }
  singleton(key, factory) { this.factories.set(key, factory); }
  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    const factory = this.factories.get(key);
    if (!factory) return null;
    const value = factory();
    this.instances.set(key, value);
    return value;
  }
  tag() {}
}

test('module provider registers the canonical Core bindings without starting background work', async () => {
  const app = new App();
  const provider = new EditorServiceProvider(app, {
    config: createEditorConfig({ profile: 'testing', realtime: { enabled: false }, outbox: { enabled: false, worker: false } }),
    prevalidated: true,
  });
  provider.register();
  for (const key of ['editor.config', 'editor.schema', 'editor.repository', 'editor.manager', 'editor.protocol']) {
    assert.equal(app.factories.has(key), true, `Missing binding ${key}`);
  }
  assert.equal(typeof app.editor, 'function');
  await provider.teardown();
});

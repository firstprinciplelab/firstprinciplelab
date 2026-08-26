'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Session, SessionServiceProvider } from '../../index.js';

class FakeContainer {
  constructor() { this.entries = new Map(); this.aliases = new Map(); this.tags = new Map(); }
  has(key) { return this.entries.has(key) || this.aliases.has(key); }
  singleton(key, factory) { this.entries.set(key, { factory, resolved: false, value: undefined }); }
  bind(key, factory) { this.singleton(key, factory); }
  alias(alias, target) { this.aliases.set(alias, target); }
  tag(key, tag) { const set = this.tags.get(tag) || new Set(); set.add(key); this.tags.set(tag, set); }
  resolve(key) {
    const target = this.aliases.get(key) || key;
    const entry = this.entries.get(target);
    if (!entry) return null;
    if (!entry.resolved) { entry.value = entry.factory(); entry.resolved = true; }
    return entry.value;
  }
}
class FakeApp extends FakeContainer {
  constructor(sessionConfig) {
    super(); this.container = this;
    this.singleton('config', () => ({ get: (key) => key === 'session' ? sessionConfig : undefined }));
    this.singleton('logger', () => ({ info() {}, warn() {}, error() {}, debug() {} }));
  }
}

test('canonical provider binds manager, middleware, operations, and commands once', async () => {
  const app = new FakeApp({ profile: 'test', secret: 'p'.repeat(64), driver: 'memory', failFast: false });
  const provider = new SessionServiceProvider(app);
  provider.register();
  await provider.boot();
  try {
    assert.equal(app.resolve('session'), app.resolve('session.manager'));
    assert.equal(typeof app.resolve('session.middleware'), 'function');
    assert.equal(typeof app.resolve('session.csrf.middleware'), 'function');
    assert.equal(typeof app.session, 'function');
    assert.equal(typeof app.sessionStore, 'function');
    assert.equal(app.resolve('session.manager').store.name, 'memory');
    assert.equal(Session.application(), app);
    assert.ok(app.tags.get('console.command').size >= 7);
  } finally {
    await provider.teardown();
    assert.equal(Session.application(), null);
  }
});

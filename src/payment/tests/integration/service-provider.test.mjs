'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { PaymentServiceProvider } from '../../index.mjs';

class MiniApp {
  constructor() { this.bindings = new Map(); this.aliases = new Map(); this.tags = new Map(); }
  singleton(key, factory) { this.bindings.set(key, { factory, instance: undefined }); }
  alias(target, alias) { this.aliases.set(alias, target); }
  tag(key, tag) { const values = this.tags.get(tag) || []; values.push(key); this.tags.set(tag, values); }
  resolve(key) {
    key = this.aliases.get(key) || key;
    if (key === 'config') return { get: (name) => name === 'payment' ? { profile: 'strict', default: 'fake', providers: { fake: { enabled: true } } } : undefined };
    const entry = this.bindings.get(key);
    if (!entry) return null;
    if (entry.instance === undefined) entry.instance = entry.factory();
    return entry.instance;
  }
}

test('PaymentServiceProvider binds manager, facade aliases, subsystem services, and commands', async () => {
  const app = new MiniApp();
  const provider = new PaymentServiceProvider(app);
  provider.register();
  const payment = app.resolve('payment');
  try {
    assert.equal(payment, app.resolve('payment.manager'));
    assert.equal(app.resolve('payment.providers'), payment.registry);
    assert.equal(app.resolve('payment.ledger'), payment.ledger);
    assert.ok((app.tags.get('console.command') || []).length >= 5);
    assert.equal((await provider.boot()).profile, 'strict');
  } finally {
    await provider.terminate();
  }
});

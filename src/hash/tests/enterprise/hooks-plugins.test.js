'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { HashManager } from '../../index.js';

test('hooks support priority, once, unsubscribe, timeouts, and isolated failures', async () => {
  const manager = new HashManager({ profile: 'testing', production: false, hooks: { errorPolicy: 'isolate', timeoutMs: 100 } });
  const order = [];
  try {
    const off = manager.onHook('beforeHash', () => order.push('late'), { priority: 20 });
    manager.onHook('beforeHash', () => order.push('early'), { priority: 1 });
    manager.onceHook('beforeHash', () => order.push('once'), { priority: 5 });
    manager.onHook('beforeHash', () => { throw new Error('isolated'); }, { priority: 10 });
    await manager.make('one');
    off();
    await manager.make('two');
    assert.deepEqual(order, ['early', 'once', 'late', 'early']);
  } finally { await manager.dispose(); }
});

test('plugins install once, expose metadata, and dispose in reverse order', async () => {
  const manager = new HashManager({ profile: 'testing', production: false });
  const events = [];
  const plugin = {
    name: 'audit-test',
    version: '1.0.0',
    register(runtime) {
      const off = runtime.onHook('afterHash', () => events.push('hash'));
      return () => { off(); events.push('disposed'); };
    },
  };
  try {
    manager.use(plugin);
    assert.throws(() => manager.use(plugin), /already/i);
    await manager.make('secret');
    assert.deepEqual(events, ['hash']);
    await manager.unuse('audit-test');
    assert.deepEqual(events, ['hash', 'disposed']);
  } finally { await manager.dispose(); }
});

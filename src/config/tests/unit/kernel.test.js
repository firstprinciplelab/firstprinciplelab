'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ConfigKernel } from '../../index.js';

test('strict kernel normalizes through recursive schemas and publishes an immutable snapshot', async () => {
  const kernel = new ConfigKernel({ profile: 'strict', lastKnownGood: false });
  kernel.defineSchema('app', {
    type: 'object',
    unknownKeys: 'reject',
    required: ['port'],
    properties: {
      port: { type: 'port' },
      debug: { type: 'boolean', default: false },
      limits: { type: 'object', properties: { body: { type: 'bytes' }, timeout: { type: 'duration' } } },
    },
  });
  try {
    const result = await kernel.commit({ app: { port: '3000', limits: { body: '2mb', timeout: '5s' } } }, { source: 'test' });
    assert.equal(result.snapshot.value.app.port, 3000);
    assert.equal(result.snapshot.value.app.debug, false);
    assert.equal(result.snapshot.value.app.limits.body, 2 * 1024 * 1024);
    assert.equal(result.snapshot.value.app.limits.timeout, 5000);
    assert.equal(Object.isFrozen(result.snapshot.value), true);
    assert.equal(Object.isFrozen(result.snapshot.value.app), true);
    assert.throws(() => { result.snapshot.value.app.port = 9999; }, TypeError);
  } finally { await kernel.close(); }
});

test('kernel transaction is copy-on-write, observable, and rollback-capable', async () => {
  const kernel = new ConfigKernel({ profile: 'strict', initial: { app: { name: 'one' }, unchanged: { stable: true } }, lastKnownGood: false });
  const events = [];
  const unsubscribe = kernel.subscribe('app.**', (value, context) => events.push({ value, context }));
  try {
    const previousUnchanged = kernel.current().unchanged;
    const tx = kernel.transaction({ source: 'test' });
    tx.set('app.name', 'two').merge({ count: 2 }, 'app');
    const dry = tx.dryRun();
    assert.ok(dry.diff.some((change) => change.path === 'app.name'));
    const committed = await tx.commit();
    assert.equal(kernel.get('app.name'), 'two');
    assert.equal(kernel.get('app.count'), 2);
    assert.equal(kernel.current().unchanged, previousUnchanged, 'unchanged branch should be structurally shared');
    assert.equal(committed.snapshot.version, 1);
    assert.ok(events.length >= 1);
    const rollback = await kernel.rollback(0);
    assert.equal(rollback.snapshot.version, 2);
    assert.equal(kernel.get('app.name'), 'one');
  } finally { unsubscribe(); await kernel.close(); }
});

test('kernel history and diagnostics remain bounded', async () => {
  const kernel = new ConfigKernel({ profile: 'strict', history: { maxItems: 3, maxBytes: 64 * 1024 }, diagnostics: { maxEntries: 4 }, lastKnownGood: false });
  try {
    for (let i = 0; i < 10; i++) await kernel.commit({ version: i });
    assert.ok(kernel.cell.history.snapshot().items <= 3);
    assert.ok(kernel.health().history.entries <= 3);
  } finally { await kernel.close(); }
});

'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SessionManager,
  MemoryStore,
  SessionRequestHarness,
  FaultInjectingStore,
} from '../../index.js';

const secret = 'c'.repeat(64);

test('MemoryStore CAS permits exactly one winner for one expected version', async () => {
  const store = new MemoryStore();
  try {
    const created = await store.compareAndSwap('id', { value: 1 }, 60_000, 0);
    const [left, right] = await Promise.all([
      store.compareAndSwap('id', { value: 2 }, 60_000, created.version),
      store.compareAndSwap('id', { value: 3 }, 60_000, created.version),
    ]);
    assert.equal([left, right].filter((result) => result.ok).length, 1);
    assert.equal([left, right].filter((result) => result.conflict).length, 1);
  } finally { await store.close(); }
});

test('parallel requests reject stale writes and invoke conflict hooks once', async () => {
  const store = new MemoryStore();
  const manager = new SessionManager({ profile: 'test', secret, store, ownsStore: false, conflict: 'reject' });
  const harness = new SessionRequestHarness({ manager, writeMode: 'beforeEnd' });
  try {
    await harness.request({}, (session) => session.set('base', true));
    const first = await harness.open();
    const second = await harness.open();
    first.session.set('one', 1);
    second.session.set('two', 2);
    await first.session.commit();
    let conflicts = 0; let errors = 0;
    second.session.onConflict(() => { conflicts++; }).onCommitError(() => { errors++; });
    await assert.rejects(() => second.session.commit(), (error) => error?.code === 'SESSION_CONFLICT');
    assert.equal(conflicts, 1);
    assert.equal(errors, 1);
  } finally { await manager.close(); }
});

test('merge policy preserves non-overlapping changes from concurrent requests', async () => {
  const store = new MemoryStore();
  const manager = new SessionManager({ profile: 'test', secret, store, ownsStore: false, conflict: 'merge' });
  const harness = new SessionRequestHarness({ manager, writeMode: 'beforeEnd' });
  try {
    await harness.request({}, (session) => session.set('base', true));
    const first = await harness.open();
    const second = await harness.open();
    first.session.set('left', 1);
    second.session.set('right', 2);
    await first.session.commit();
    const merged = await second.session.commit();
    assert.equal(merged.merged, true);
    const record = await store.getWithMeta(second.session.id);
    assert.deepEqual(record.data, { base: true, left: 1, right: 2 });
  } finally { await manager.close(); }
});

test('mutations made while persistence is awaiting I/O are saved in a later pass', async () => {
  const underlying = new MemoryStore();
  const store = new FaultInjectingStore(underlying, { rules: { compareAndSwap: { delayMs: 20 } } });
  const manager = new SessionManager({ profile: 'test', secret, store, ownsStore: false, conflict: 'reject' });
  const harness = new SessionRequestHarness({ manager, writeMode: 'beforeEnd' });
  try {
    const request = await harness.open();
    request.session.set('first', 1);
    const commit = request.session.commit();
    await new Promise((resolve) => setTimeout(resolve, 2));
    request.session.set('second', 2);
    await commit;
    const record = await underlying.getWithMeta(request.session.id);
    assert.deepEqual(record.data, { first: 1, second: 2 });
  } finally { await manager.close(); }
});

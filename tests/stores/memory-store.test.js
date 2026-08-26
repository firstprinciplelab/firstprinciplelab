'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore, EncryptedStore, runSessionStoreContractSuite } from '../../index.js';

test('MemoryStore satisfies the shared enterprise store contract', async () => {
  const report = await runSessionStoreContractSuite(() => new MemoryStore());
  assert.equal(report.ok, true);
});

test('MemoryStore applies item and byte admission bounds', async () => {
  const store = new MemoryStore({ maxItems: 2, maxBytes: 1_000 });
  try {
    await store.set('a', { value: 'a'.repeat(100) }, 60_000);
    await store.set('b', { value: 'b'.repeat(100) }, 60_000);
    await store.set('c', { value: 'c'.repeat(100) }, 60_000);
    assert.ok(store.stats().size <= 2);
    assert.ok(store.stats().bytes <= 1_000);
  } finally { await store.close(); }
});

test('EncryptedStore never silently downgrades CAS guarantees', async () => {
  const base = new MemoryStore();
  const encrypted = new EncryptedStore(base, 'e'.repeat(64), { owned: false });
  try {
    const created = await encrypted.compareAndSwap('id', { secret: 'value' }, 60_000, 0);
    assert.equal(created.ok, true);
    const raw = await base.getWithMeta('id');
    assert.notDeepEqual(raw.data, { secret: 'value' });
    assert.deepEqual((await encrypted.getWithMeta('id')).data, { secret: 'value' });
    const conflict = await encrypted.compareAndSwap('id', { secret: 'next' }, 60_000, 0);
    assert.equal(conflict.conflict, true);
  } finally { await base.close(); }
});

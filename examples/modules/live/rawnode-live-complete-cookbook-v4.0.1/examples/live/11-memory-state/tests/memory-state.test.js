'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryLiveStateStore } from '#live';

test('memory state supports compare-and-swap, history, destroy and idempotent close', async () => {
  const store = new MemoryLiveStateStore({ maxHistory: 3 });
  const first = await store.put('counter', { count: 1 });
  assert.equal(first.rev, 1);
  const next = await store.compareAndSwap('counter', { count: 2 }, { expectedRev: 1 });
  assert.equal(next.ok, true);
  assert.equal(next.rev, 2);
  const conflict = await store.compareAndSwap('counter', { count: 3 }, { expectedRev: 1 });
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.actualRev, 2);
  assert.equal((await store.history('counter')).length, 1);
  assert.equal(await store.destroy('counter'), true);
  await store.close();
  await store.close();
});

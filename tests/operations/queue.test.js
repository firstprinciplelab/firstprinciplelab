'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { SessionCommitQueue } from '../../index.js';

test('commit queue bounds in-flight work and drains admitted tasks', async () => {
  const queue = new SessionCommitQueue({ maxInFlight: 1, maxQueued: 4, maxQueuedBytes: 100, overflow: 'reject' });
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const first = queue.submit(async () => { await gate; return 1; }, { bytes: 10 });
  const second = queue.submit(async () => 2, { bytes: 10 });
  assert.equal(queue.stats().inFlight, 1);
  assert.equal(queue.stats().queued, 1);
  release();
  assert.deepEqual(await Promise.all([first, second]), [1, 2]);
  assert.equal(await queue.close({ timeoutMs: 1_000 }), true);
});

test('nonessential touches may be dropped while essential writes are rejected explicitly', async () => {
  const queue = new SessionCommitQueue({ maxInFlight: 1, maxQueued: 0, maxQueuedBytes: 1, overflow: 'drop-touch' });
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const first = queue.submit(() => gate, { essential: true });
  const dropped = await queue.submit(async () => true, { essential: false, kind: 'touch' });
  assert.equal(dropped.dropped, true);
  await assert.rejects(() => queue.submit(async () => true, { essential: true }), (error) => error?.code === 'SESSION_BACKPRESSURE');
  release(); await first; await queue.close();
});

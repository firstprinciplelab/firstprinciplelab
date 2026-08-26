'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryPaymentQueue, QueueOverloadedError } from '../../index.mjs';

test('memory queue applies bounded backpressure and drains cleanly', async () => {
  const queue = new MemoryPaymentQueue({ concurrency: 1, maxPending: 1, maxPendingBytes: 1_024, defaultTimeoutMs: 1_000 });
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const first = queue.enqueue(async () => { await gate; return 'first'; }, { payload: { id: 1 } });
  await new Promise((resolve) => setImmediate(resolve));
  const second = queue.enqueue(async () => 'second', { payload: { id: 2 } });
  await assert.rejects(queue.enqueue(async () => 'third', { payload: { id: 3 } }), QueueOverloadedError);
  release();
  assert.equal(await first, 'first');
  assert.equal(await second, 'second');
  await queue.close({ drain: true, timeoutMs: 1_000 });
  assert.equal(queue.snapshot().closed, true);
});

test('queued jobs honor AbortSignal before execution', async () => {
  const queue = new MemoryPaymentQueue({ concurrency: 1, maxPending: 5, defaultTimeoutMs: 1_000 });
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const active = queue.enqueue(async () => gate);
  await new Promise((resolve) => setImmediate(resolve));
  const controller = new AbortController();
  const pending = queue.enqueue(async () => 'never', { signal: controller.signal });
  controller.abort(new Error('cancelled by test'));
  await assert.rejects(pending, /cancelled by test/);
  release('done');
  assert.equal(await active, 'done');
  await queue.close({ drain: true, timeoutMs: 1_000 });
});

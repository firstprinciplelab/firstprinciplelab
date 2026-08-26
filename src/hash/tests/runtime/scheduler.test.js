'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { KdfScheduler } from '../../index.js';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('scheduler bounds queue capacity and drains cleanly', async () => {
  const scheduler = new KdfScheduler({ concurrency: 1, maxQueue: 1, maxQueuedBytes: 10, operationTimeoutMs: 1000 });
  const first = scheduler.run(async () => { await delay(30); return 1; }, { bytes: 5 });
  const second = scheduler.run(async () => 2, { bytes: 5 });
  await assert.rejects(() => scheduler.run(async () => 3, { bytes: 5 }), /queue is full/i);
  assert.deepEqual(await Promise.all([first, second]), [1, 2]);
  await scheduler.close({ drain: true });
  assert.equal(scheduler.snapshot().closed, true);
});

test('queued jobs honor AbortSignal without running', async () => {
  const scheduler = new KdfScheduler({ concurrency: 1, maxQueue: 4 });
  let ran = false;
  const first = scheduler.run(async () => { await delay(30); }, {});
  const controller = new AbortController();
  const second = scheduler.run(async () => { ran = true; }, { signal: controller.signal });
  controller.abort();
  await assert.rejects(() => second, /aborted/i);
  await first;
  assert.equal(ran, false);
  await scheduler.close();
});

test('per-tenant admission prevents one tenant from taking all active slots', async () => {
  const scheduler = new KdfScheduler({ concurrency: 2, maxActivePerTenant: 1, maxQueue: 8 });
  let activeA = 0;
  let maxA = 0;
  const taskA = () => scheduler.run(async () => { activeA++; maxA = Math.max(maxA, activeA); await delay(15); activeA--; }, { tenantId: 'A' });
  await Promise.all([taskA(), taskA(), scheduler.run(async () => delay(5), { tenantId: 'B' })]);
  assert.equal(maxA, 1);
  await scheduler.close();
});

'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { LiveActionScheduler } from '../../src/live/src/vnext/delivery/LiveActionScheduler.js';

test('scheduler serializes one component key while allowing other keys', async () => {
  const scheduler = new LiveActionScheduler({ maxConcurrent: 4, maxQueued: 16 });
  const activeByKey = new Map();
  let crossKeyMax = 0;
  let globalActive = 0;
  const order = [];

  const task = (key, id, delay) => scheduler.schedule(key, async () => {
    const active = (activeByKey.get(key) || 0) + 1;
    activeByKey.set(key, active);
    assert.equal(active, 1, `key ${key} executed concurrently`);
    globalActive++;
    crossKeyMax = Math.max(crossKeyMax, globalActive);
    order.push(`start:${id}`);
    await sleep(delay);
    order.push(`end:${id}`);
    globalActive--;
    activeByKey.set(key, active - 1);
    return id;
  });

  const values = await Promise.all([
    task('component-a', 'a1', 20),
    task('component-a', 'a2', 1),
    task('component-b', 'b1', 10),
  ]);

  assert.deepEqual(values, ['a1', 'a2', 'b1']);
  assert.ok(order.indexOf('start:a2') > order.indexOf('end:a1'));
  assert.ok(crossKeyMax >= 2);
  scheduler.close();
});

test('queued scheduler work can be cancelled', async () => {
  const scheduler = new LiveActionScheduler({ maxConcurrent: 1, maxQueued: 4 });
  const hold = scheduler.schedule('a', async () => sleep(30));
  const controller = new AbortController();
  const queued = scheduler.schedule('b', async () => 'never', { signal: controller.signal });
  controller.abort(new Error('cancelled-for-test'));
  await assert.rejects(queued, /cancelled-for-test/);
  await hold;
  assert.equal(scheduler.snapshot().stats.cancelled, 1);
  scheduler.close();
});

test('zero queue capacity still permits work that can start immediately', async () => {
  const scheduler = new LiveActionScheduler({ maxConcurrent: 1, maxQueued: 0, maxQueuedPerKey: 1 });
  let release;
  const running = scheduler.schedule('a', () => new Promise((resolve) => { release = resolve; }));
  await Promise.resolve();
  await assert.rejects(
    scheduler.schedule('a', () => 'should-not-run'),
    (error) => error?.code === 'LIVE_QUEUE_FULL',
  );
  release('done');
  assert.equal(await running, 'done');
  scheduler.close();
});

test('execution timeout rejects even when a task ignores AbortSignal', async () => {
  const scheduler = new LiveActionScheduler({ maxConcurrent: 1, defaultTimeoutMs: 10 });
  await assert.rejects(
    scheduler.schedule('timeout', () => new Promise(() => {})),
    (error) => error?.code === 'LIVE_ACTION_TIMEOUT',
  );
  assert.equal(scheduler.snapshot().stats.timedOut, 1);
  scheduler.close();
});

test('close aborts and settles running scheduler work', async () => {
  const scheduler = new LiveActionScheduler({ maxConcurrent: 1, defaultTimeoutMs: 0 });
  const running = scheduler.schedule('close', () => new Promise(() => {}));
  await Promise.resolve();
  scheduler.close();
  await assert.rejects(running, (error) => error?.code === 'LIVE_SCHEDULER_CLOSED');
  await Promise.resolve();
  assert.equal(scheduler.snapshot().running, 0);
});

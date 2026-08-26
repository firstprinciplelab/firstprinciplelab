'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Bulkhead,
  Deadline,
  CircuitBreaker,
  DeadlineScheduler,
  FlightRecorder,
  RetryBudget,
  ServiceDiscovery,
} from '../../src/microservice/index.js';

test('circuit breaker uses bounded rolling buckets under sustained volume', () => {
  const breaker = new CircuitBreaker({
    minimumRequests: 10,
    windowMs: 10_000,
    bucketCount: 16,
    failureThreshold: 0.5,
  });
  const now = Date.now();
  for (let index = 0; index < 100_000; index++) {
    breaker.allow(now);
    breaker.record({ ok: true, durationMs: 1 }, now);
  }
  const snapshot = breaker.snapshot(now);
  assert.equal(snapshot.state, 'closed');
  assert.equal(snapshot.sampleCount, 100_000);
  assert.equal(breaker._requests.length, 16);
  assert.equal('samples' in breaker, false);
});

test('circuit breaker opens and recovers through a half-open probe', () => {
  const breaker = new CircuitBreaker({
    minimumRequests: 4,
    failureThreshold: 0.5,
    openMs: 10,
    windowMs: 1_000,
  });
  const now = Date.now();
  for (let index = 0; index < 4; index++) {
    breaker.allow(now);
    breaker.record({ ok: index >= 2, durationMs: 1 }, now);
  }
  assert.equal(breaker.snapshot(now).state, 'open');
  assert.throws(() => breaker.allow(now + 1), { code: 'MICROSERVICE_CIRCUIT_OPEN' });
  assert.equal(breaker.allow(now + 11), true);
  breaker.record({ ok: true, durationMs: 1 }, now + 11);
  assert.equal(breaker.snapshot(now + 11).state, 'closed');
});

test('deadline scheduler cancels operations without retaining active entries', async () => {
  const scheduler = new DeadlineScheduler();
  let fired = 0;
  const cancels = Array.from({ length: 1_000 }, (_, index) => (
    scheduler.schedule(Date.now() + 10_000 + index, () => { fired++; })
  ));
  for (const cancel of cancels) cancel();
  scheduler.compact();
  assert.equal(scheduler.snapshot().active, 0);
  assert.equal(fired, 0);
  scheduler.close();
});

test('bulkhead uses an O(1) removable FIFO queue under cancellation pressure', async () => {
  const bulkhead = new Bulkhead({ maxConcurrent: 1, maxQueued: 2_000, queueTimeoutMs: 0 });
  const releaseFirst = await bulkhead.acquire();
  const controllers = Array.from({ length: 1_000 }, () => new AbortController());
  const order = [];
  const waits = controllers.map((controller, index) => (
    bulkhead.acquire({ signal: controller.signal }).then((release) => {
      order.push(index);
      release();
      return 'admitted';
    }, () => 'aborted')
  ));
  for (let index = 1; index < controllers.length; index += 2) controllers[index].abort();
  releaseFirst();
  const results = await Promise.all(waits);
  assert.deepEqual(order, Array.from({ length: 500 }, (_, index) => index * 2));
  assert.equal(results.filter((value) => value === 'aborted').length, 500);
  assert.equal(bulkhead.queueLength, 0);
  assert.equal(bulkhead.active, 0);
  assert.equal(bulkhead.head, null);
  assert.equal(bulkhead.tail, null);
  assert.equal(Array.isArray(bulkhead.queue), false);
  bulkhead.close();
});



test('zero-valued resilience and observability policies remain explicit', async () => {
  const bulkhead = new Bulkhead({ maxConcurrent: 1, maxQueued: 0, queueTimeoutMs: 0 });
  const release = await bulkhead.acquire();
  await assert.rejects(() => bulkhead.acquire(), { code: 'MICROSERVICE_BULKHEAD_REJECTED' });
  release();
  assert.equal(bulkhead.maxQueued, 0);
  assert.equal(bulkhead.queueTimeoutMs, 0);
  bulkhead.close();

  const budget = new RetryBudget({ capacity: 1, refillPerSecond: 0 });
  assert.equal(budget.take(), true);
  budget.updatedAt -= 60_000;
  assert.equal(budget.take(), false);
  assert.equal(budget.snapshot().refillPerSecond, 0);

  const breaker = new CircuitBreaker({ slowThresholdMs: 0 });
  assert.equal(breaker.slowThresholdMs, 0);

  const recorder = new FlightRecorder({ limit: 0 });
  assert.equal(recorder.limit, 0);
  assert.equal(recorder.record('disabled'), null);
  assert.deepEqual(recorder.recent(), []);
});

test('zero discovery TTL disables positive and negative caching', async () => {
  let lists = 0;
  const registry = {
    async list() { lists++; return []; },
    health() { return { ok: true, ready: true }; },
    async close() {},
  };
  const discovery = new ServiceDiscovery(registry, {
    cacheTtlMs: 0,
    staleWhileRevalidateMs: 0,
    negativeTtlMs: 0,
    required: false,
  });
  await discovery.resolve('missing', { required: false });
  await discovery.resolve('missing', { required: false });
  assert.equal(lists, 2);
  assert.equal(discovery.cacheTtlMs, 0);
  assert.equal(discovery.negativeTtlMs, 0);
  await discovery.close();
});


test('foreground deadline and timeout timers keep awaited operations alive', async () => {
  const scheduler = new DeadlineScheduler();
  assert.equal(scheduler.unref, false);
  await new Promise((resolve) => scheduler.schedule(Date.now() + 5, resolve));
  assert.equal(scheduler.snapshot().stats.fired, 1);
  scheduler.close();

  const deadline = new Deadline({ timeoutMs: 5 });
  await new Promise((resolve) => deadline.signal.addEventListener('abort', resolve, { once: true }));
  assert.equal(deadline.signal.aborted, true);
  assert.equal(deadline.signal.reason?.code, 'MICROSERVICE_DEADLINE_EXCEEDED');
  deadline.close();

  const { withTimeout } = await import('../../src/microservice/support/safe.js');
  await assert.rejects(
    () => withTimeout(() => new Promise(() => {}), 5, { code: 'TEST_TIMEOUT' }),
    { code: 'TEST_TIMEOUT' },
  );

  const bulkhead = new Bulkhead({ maxConcurrent: 1, maxQueued: 1, queueTimeoutMs: 5 });
  const release = await bulkhead.acquire();
  await assert.rejects(
    () => bulkhead.acquire(),
    { code: 'MICROSERVICE_BULKHEAD_REJECTED' },
  );
  release();
  bulkhead.close();
});

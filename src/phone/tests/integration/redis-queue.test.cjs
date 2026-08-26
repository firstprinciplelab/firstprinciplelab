'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { RedisStreamQueueStore } = require('../../queue.cjs');
const { FakeRedis } = require('../fixtures/FakeRedis.cjs');

test('Redis Stream queue promotes delayed jobs without stranding them in a consumer pending list', async () => {
  const redis = new FakeRedis();
  const store = new RedisStreamQueueStore(redis, { maxAttempts: 2, blockMs: 0 });
  const future = Date.now() + 60_000;

  const queued = await store.enqueue({ to: '+15551234567', message: 'later' }, { id: 'job-delayed', availableAt: future });
  assert.equal(queued.delayed, true);
  assert.equal(await redis.zcard(store.scheduleKey), 1);
  assert.deepEqual(await store.claim({ owner: 'worker-a', blockMs: 0 }), []);

  assert.equal(await store.promoteDue({ now: future + 1 }), 1);
  const [job] = await store.claim({ owner: 'worker-a', blockMs: 0 });
  assert.equal(job.id, 'job-delayed');
  assert.equal(job.payload.message, 'later');
  assert.equal(await store.ack(job.streamId), true);
  assert.equal(await store.size(), 0);
});

test('Redis Stream queue reschedules transient failures and dead-letters exhausted jobs with their envelope', async () => {
  const redis = new FakeRedis();
  const store = new RedisStreamQueueStore(redis, { maxAttempts: 2, blockMs: 0 });
  await store.enqueue({ to: '+15551234567', message: 'retry me' }, { id: 'job-retry', availableAt: Date.now() - 1 });

  const [first] = await store.claim({ owner: 'worker-a', blockMs: 0 });
  const retry = await store.fail(first.streamId, Object.assign(new Error('temporary'), { code: 'TEMP' }), { delayMs: 0 });
  assert.equal(retry.deadLettered, false);
  assert.equal(retry.job.attempts, 1);

  const [second] = await store.claim({ owner: 'worker-a', blockMs: 0 });
  assert.equal(second.id, 'job-retry');
  assert.equal(second.attempts, 1);
  const dead = await store.fail(second.streamId, Object.assign(new Error('still failing'), { code: 'TEMP' }), { delayMs: 0 });
  assert.equal(dead.deadLettered, true);
  assert.equal(dead.job.attempts, 2);

  const failed = await store.failed();
  assert.equal(failed.length, 1);
  assert.equal(failed[0].job.id, 'job-retry');
  assert.equal(failed[0].job.payload.message, 'retry me');
  assert.equal(failed[0].error.code, 'TEMP');
});

test('Redis Stream queue reclaims abandoned leases with XAUTOCLAIM semantics', async () => {
  const redis = new FakeRedis();
  const store = new RedisStreamQueueStore(redis, { leaseMs: 1_000, blockMs: 0 });
  await store.enqueue({ message: 'recover' }, { id: 'job-abandoned', availableAt: Date.now() - 1 });

  const [abandoned] = await store.claim({ owner: 'worker-a', leaseMs: 1_000, blockMs: 0 });
  redis.agePending(store.stream, store.group, abandoned.streamId, 2_000);

  const [reclaimed] = await store.claim({ owner: 'worker-b', leaseMs: 1_000, blockMs: 0 });
  assert.equal(reclaimed.id, 'job-abandoned');
  assert.equal(reclaimed.streamId, abandoned.streamId);
  assert.equal(store.snapshot().stats.reclaimed, 1);
  await store.ack(reclaimed.streamId);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { MemoryQueueStore, PhoneQueue, PhoneWorker, PhoneMessage } = require('../../index.cjs');

const security = {
  maxMessageBytes: 64 * 1024,
  maxSegments: 100,
  maxMedia: 10,
  maxMediaUrlBytes: 4096,
  allowedMediaProtocols: ['https:'],
  allowHttpMediaInDevelopment: false,
  blockPrivateMediaHosts: false,
};

test('memory queue schedules, leases, acknowledges, retries, and dead-letters jobs', async () => {
  const store = new MemoryQueueStore({ maxItems: 10, maxAttempts: 2, leaseMs: 100 });
  const queue = new PhoneQueue(store);
  const message = new PhoneMessage({ to: '+15551234567', message: 'queued' }, { strictPhoneNumbers: true, security });
  const queued = await queue.enqueue(message, { availableAt: Date.now() - 1 });
  assert.equal(queued.queued, true);
  assert.equal(await store.size(), 1);

  const [job] = await store.claim({ owner: 'worker-a', limit: 1 });
  assert.equal(job.status, 'processing');
  const retry = await store.fail(job.id, new Error('temporary'), { delayMs: 0 });
  assert.equal(retry.deadLettered, false);

  const [again] = await store.claim({ owner: 'worker-a', limit: 1, now: Date.now() + 1 });
  const dead = await store.fail(again.id, new Error('permanent'), { delayMs: 0 });
  assert.equal(dead.deadLettered, true);
  assert.equal((await store.failed()).length, 1);
  await store.close();
});

test('phone worker dispatches claimed jobs and acknowledges success', async () => {
  const store = new MemoryQueueStore({ maxItems: 10 });
  await store.enqueue({ to: '+15551234567', message: 'work' }, { availableAt: Date.now() - 1 });
  const handled = [];
  const worker = new PhoneWorker(store, async (payload) => { handled.push(payload); }, { concurrency: 2, pollIntervalMs: 1 });
  const count = await worker.runOnce();
  assert.equal(count, 1);
  assert.equal(handled.length, 1);
  assert.equal(await store.size(), 0);
  await store.close();
});

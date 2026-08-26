'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { RedisStreamQueueStore } from '../../queue.mjs';

const require = createRequire(import.meta.url);
const { FakeRedis } = require('../fixtures/FakeRedis.cjs');

test('native ESM Redis queue preserves attempt counts across retry scheduling', async () => {
  const redis = new FakeRedis();
  const store = new RedisStreamQueueStore(redis, { maxAttempts: 3, blockMs: 0 });
  await store.enqueue({ to: '+15551234567', text: 'esm retry' }, { id: 'esm-job', availableAt: Date.now() - 1 });

  const [first] = await store.reserve({ workerId: 'esm-a', blockMs: 0 });
  assert.equal(first.attempts, 1);
  const retried = await store.fail(first, new Error('temporary'), { retryAt: Date.now() - 1 });
  assert.equal(retried.deadLettered, false);

  const [second] = await store.reserve({ workerId: 'esm-b', blockMs: 0 });
  assert.equal(second.attempts, 2);
  assert.equal(second.message.text, 'esm retry');
  assert.equal(await store.ack(second.streamId), 1);
});

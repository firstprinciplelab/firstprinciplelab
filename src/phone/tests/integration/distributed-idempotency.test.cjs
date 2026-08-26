'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Phone = require('../../index.cjs');
const { RedisIdempotencyStore, RawMongoIdempotencyStore } = require('../../reliability.cjs');
const { RecordingProvider, phoneOptions } = require('../helpers.cjs');
const { FakeRedis } = require('../fixtures/FakeRedis.cjs');
const { FakeRawMongoCollection } = require('../fixtures/FakeRawMongoCollection.cjs');

const message = Object.freeze({
  to: '+15551234567',
  message: 'distributed exactly-once delivery',
  idempotencyKey: 'tenant:acme:invoice:42',
});

async function assertCrossManagerDeduplication(storeOptions, expectedType) {
  const provider = new RecordingProvider({ name: 'primary', delayMs: 35 });
  const options = phoneOptions(provider, {
    idempotency: {
      enabled: true,
      required: true,
      prefix: 'test:',
      ttlMs: 30_000,
      leaseMs: 1_000,
      pollMs: 5,
      maxWaitMs: 2_000,
      ...storeOptions,
    },
  });
  const first = new Phone(options);
  const second = new Phone(options);
  try {
    const [one, two] = await Promise.all([
      first.sendDetailed(message),
      second.sendDetailed(message),
    ]);
    assert.equal(provider.calls.length, 1, 'the carrier adapter must be invoked once across managers');
    assert.equal(one.providerMessageId, two.providerMessageId);
    assert.equal(first.manager.idempotency.snapshot().store.type, expectedType);
    assert.equal(second.manager.idempotency.snapshot().store.type, expectedType);
  } finally {
    await Promise.allSettled([first.close(), second.close()]);
  }
}

test('Redis idempotency coordinates independent phone managers', async () => {
  const redis = new FakeRedis();
  await assertCrossManagerDeduplication({ driver: 'redis', client: redis }, 'redis');
});

test('RawMongo idempotency coordinates independent phone managers', async () => {
  const collection = new FakeRawMongoCollection();
  await assertCrossManagerDeduplication({ driver: 'rawmongo', collection }, 'rawmongo');
});

test('distributed idempotency stores are public and enforce their storage contracts', async () => {
  const redis = new FakeRedis();
  const redisStore = new RedisIdempotencyStore(redis, { prefix: 'public:', ttlMs: 5_000, leaseMs: 1_000 });
  const reservation = await redisStore.begin('alpha', 'worker-a', 1_000);
  assert.equal(reservation.acquired, true);
  assert.equal(await redisStore.complete('alpha', 'worker-a', { ok: true }, 5_000), true);
  assert.deepEqual((await redisStore.inspect('alpha')).value, { ok: true });

  const collection = new FakeRawMongoCollection();
  const mongoStore = new RawMongoIdempotencyStore(collection, { ttlMs: 5_000, leaseMs: 1_000 });
  const mongoReservation = await mongoStore.begin('beta', 'worker-b', 1_000);
  assert.equal(mongoReservation.acquired, true);
  assert.equal(await mongoStore.complete('beta', 'worker-b', { ok: true }, 5_000), true);
  assert.deepEqual((await mongoStore.inspect('beta')).value, { ok: true });
});

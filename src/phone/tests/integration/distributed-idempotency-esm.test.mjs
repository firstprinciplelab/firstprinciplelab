'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Phone, { RedisIdempotencyStore, RawMongoIdempotencyStore } from '../../index.mjs';

const require = createRequire(import.meta.url);
const { FakeRedis } = require('../fixtures/FakeRedis.cjs');
const { FakeRawMongoCollection } = require('../fixtures/FakeRawMongoCollection.cjs');

function provider() {
  return {
    name: 'primary',
    calls: [],
    capabilities() { return new Set(['sms', 'unicode', 'idempotency']); },
    supports(capability) { return this.capabilities().has(capability); },
    async send(message) {
      this.calls.push(message);
      await new Promise((resolve) => setTimeout(resolve, 30));
      return {
        ok: true,
        status: 'accepted',
        provider: 'primary',
        providerMessageId: `esm-${this.calls.length}`,
        raw: { id: `esm-${this.calls.length}` },
      };
    },
  };
}

function options(adapter, idempotency) {
  return {
    profile: 'strict',
    defaultProvider: 'primary',
    fallbackProviders: [],
    providers: { primary: {} },
    customProviders: { primary: adapter },
    retryOptions: { attempts: 1, delay: 0 },
    rateLimit: { limit: 100_000, interval: 1_000, maxQueued: 100_000 },
    idempotency: {
      enabled: true,
      required: true,
      prefix: 'esm:test:',
      ttlMs: 30_000,
      leaseMs: 1_000,
      pollMs: 5,
      maxWaitMs: 2_000,
      ...idempotency,
    },
    logging: { enabled: false },
  };
}

async function deduplicate(idempotency, expectedType) {
  const adapter = provider();
  const first = new Phone(options(adapter, idempotency));
  const second = new Phone(options(adapter, idempotency));
  try {
    const input = {
      to: '+15551234567',
      text: 'native ESM distributed idempotency',
      idempotencyKey: 'order:esm:42',
    };
    const [one, two] = await Promise.all([first.sendDetailed(input), second.sendDetailed(input)]);
    assert.equal(adapter.calls.length, 1);
    assert.equal(one.providerMessageId, two.providerMessageId);
    assert.equal(first.manager.idempotency.snapshot().store.type, expectedType);
  } finally {
    await Promise.allSettled([first.close(), second.close()]);
  }
}

test('native ESM auto-selects the Redis idempotency store', async () => {
  const client = new FakeRedis();
  await deduplicate({ driver: 'redis', client }, 'redis');
  assert.equal(typeof RedisIdempotencyStore, 'function');
});

test('native ESM auto-selects the RawMongo idempotency store', async () => {
  const collection = new FakeRawMongoCollection();
  await deduplicate({ driver: 'rawmongo', collection }, 'rawmongo');
  assert.equal(typeof RawMongoIdempotencyStore, 'function');
});

'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { SessionStoreManager } from '../../src/session/store-manager.js';
import { FakeRedis } from '../fixtures/FakeRedis.js';
import { FakeRawMongo } from '../fixtures/FakeRawMongo.js';

test('store manager preserves nested Redis prefix and lock options', async () => {
  const redis = new FakeRedis();
  const manager = new SessionStoreManager({
    config: {
      driver: 'redis',
      ttlMs: 60_000,
      redis: { client: redis, prefix: 'custom:sessions:', lockPrefix: 'custom:locks:' },
    },
  });
  try {
    const store = manager.store();
    assert.equal(store.prefix, 'custom:sessions:');
    assert.equal(store.lockPrefix, 'custom:locks:');
  } finally {
    await manager.close();
  }
});

test('store manager preserves nested Mongo collection option', async () => {
  const mongo = new FakeRawMongo();
  const manager = new SessionStoreManager({
    config: {
      driver: 'mongo',
      ttlMs: 60_000,
      mongo: { client: mongo, collection: 'tenant_sessions' },
    },
  });
  try {
    const store = manager.store();
    assert.equal(store.collection, 'tenant_sessions');
  } finally {
    await manager.close();
  }
});

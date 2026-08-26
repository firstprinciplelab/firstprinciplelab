'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RedisStore,
  MongoStore,
  RedisSessionRegistry,
  MongoSessionRegistry,
  RedisRevocationEpochStore,
  MongoRevocationEpochStore,
  runSessionStoreContractSuite,
} from '../../index.js';
import { FakeRedis } from '../fixtures/FakeRedis.js';
import { FakeRawMongo } from '../fixtures/FakeRawMongo.js';

test('RedisStore satisfies atomic distributed store semantics through one Lua operation', async () => {
  const report = await runSessionStoreContractSuite(() => new RedisStore(new FakeRedis(), { owned: false }));
  assert.equal(report.ok, true);
  assert.ok(report.checks.some((entry) => entry.name === 'atomic_cas_single_winner'));
});

test('MongoStore satisfies atomic conditional-update semantics', async () => {
  const report = await runSessionStoreContractSuite(() => new MongoStore(new FakeRawMongo(), { owned: false }));
  assert.equal(report.ok, true);
});

test('Redis distributed registry and revocation epochs preserve user and tenant scope', async () => {
  const redis = new FakeRedis();
  const registry = new RedisSessionRegistry(redis, { prefix: 'test:registry:' });
  const epochs = new RedisRevocationEpochStore(redis, { prefix: 'test:epochs:' });
  await registry.touch('s1', { userId: 'u1', tenantId: 't1', expiresAt: Date.now() + 60_000 });
  assert.deepEqual(await registry.sessionsForUser('u1'), ['s1']);
  assert.deepEqual(await registry.sessionsForTenant('t1'), ['s1']);
  assert.equal(await epochs.get('user', 'u1'), 0);
  assert.equal(await epochs.bump('user', 'u1'), 1);
  assert.equal(await epochs.get('user', 'u1'), 1);
  await registry.forget('s1');
  assert.deepEqual(await registry.sessionsForUser('u1'), []);
});

test('Mongo distributed registry and revocation epochs preserve user and tenant scope', async () => {
  const mongo = new FakeRawMongo();
  const registry = new MongoSessionRegistry(mongo, { collection: 'registry' });
  const epochs = new MongoRevocationEpochStore(mongo, { collection: 'epochs' });
  await registry.touch('s1', { userId: 'u1', tenantId: 't1', expiresAt: Date.now() + 60_000 });
  assert.deepEqual(await registry.sessionsForUser('u1'), ['s1']);
  assert.deepEqual(await registry.sessionsForTenant('t1'), ['s1']);
  assert.equal(await epochs.bump('tenant', 't1'), 1);
  assert.equal(await epochs.get('tenant', 't1'), 1);
  await registry.forget('s1');
  assert.equal(await registry.meta('s1'), null);
});

test('adapters close only clients they explicitly own', async () => {
  const shared = new FakeRedis();
  const sharedStore = new RedisStore(shared, { owned: false });
  await sharedStore.close();
  assert.equal(shared.quitCalls, 0);

  const owned = new FakeRedis();
  const ownedStore = new RedisStore(owned, { owned: true });
  await ownedStore.close();
  assert.equal(owned.quitCalls, 1);
});

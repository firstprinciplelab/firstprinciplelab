'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MicroserviceManager,
  RawMongoWorkflowStore,
  RedisLeaseRegistry,
  defineService,
} from '../../src/microservice/index.js';

test('operation-level retry disabling permits only one execution attempt', async (t) => {
  const fabric = new MicroserviceManager({
    configuration: {
      profile: 'enterprise',
      autoStart: false,
      definitionFiles: [],
      discovery: { driver: 'memory' },
      contracts: { freeze: false },
      retry: { maxAttempts: 5, baseDelayMs: 0, maxDelayMs: 0 },
    },
  });
  t.after(() => fabric.close());

  let attempts = 0;
  fabric.registerService(defineService('retry-control', {
    operations: {
      execute: {
        kind: 'command',
        idempotent: true,
        retry: { enabled: false },
        idempotency: { required: false },
        transports: ['local'],
      },
    },
  }), {
    execute() {
      attempts++;
      throw Object.assign(new Error('temporary failure'), {
        code: 'ETIMEDOUT',
        retryable: true,
      });
    },
  });

  await fabric.start();
  await assert.rejects(() => fabric.call('retry-control', 'execute', {}, { idempotencyKey: 'retry-control-1' }), { code: 'ETIMEDOUT' });
  assert.equal(attempts, 1);
});

test('RawMongo workflow store persists TTL fields as dates and returns epoch milliseconds', async () => {
  const collection = new FakeCollection();
  const store = new RawMongoWorkflowStore({ collection: () => collection }, { retentionMs: 60_000 });
  const now = Date.now();

  const created = await store.create({
    id: 'workflow-1',
    name: 'example',
    state: 'running',
    revision: 0,
    createdAt: now,
    updatedAt: now,
    expiresAt: now + 60_000,
  });

  assert.equal(typeof created.expiresAt, 'number');
  assert.ok(collection.document.expiresAt instanceof Date);
  assert.ok(collection.document.createdAt instanceof Date);

  const updated = await store.update('workflow-1', { state: 'completed', expiresAt: now + 120_000 }, { expectedRevision: 0 });
  assert.equal(updated.state, 'completed');
  assert.equal(updated.revision, 1);
  assert.equal(typeof updated.updatedAt, 'number');
  assert.ok(collection.document.expiresAt instanceof Date);
});

class FakeCollection {
  document = null;

  async insertOne(value) {
    this.document = structuredClone(value);
    return { insertedId: value.id };
  }

  async findOne(filter) {
    if (!this.document || this.document.id !== filter.id) return null;
    return structuredClone(this.document);
  }

  async findOneAndUpdate(filter, update) {
    if (!this.document || this.document.id !== filter.id) return { value: null };
    if (filter.revision != null && this.document.revision !== filter.revision) return { value: null };
    this.document = {
      ...this.document,
      ...(update.$set || {}),
      revision: this.document.revision + Number(update.$inc?.revision || 0),
    };
    return { value: structuredClone(this.document) };
  }

  find() {
    return {
      sort: () => ({
        limit: () => ({
          toArray: async () => this.document ? [structuredClone(this.document)] : [],
        }),
      }),
    };
  }

  async deleteOne(filter) {
    if (!this.document || this.document.id !== filter.id) return { deletedCount: 0 };
    this.document = null;
    return { deletedCount: 1 };
  }
}


test('Redis discovery subscription startup is deduplicated and close-safe', async () => {
  let subscriptions = 0;
  let unsubscribes = 0;
  const redis = {
    async subscribe() {
      subscriptions++;
      await Promise.resolve();
      return {
        async ready() {},
        async unsubscribe() { unsubscribes++; },
      };
    },
  };
  const registry = new RedisLeaseRegistry(redis);
  await Promise.all([
    registry.ensureSubscription(),
    registry.ensureSubscription(),
    registry.ensureSubscription(),
  ]);
  assert.equal(subscriptions, 1);
  assert.equal(registry.health().subscribed, true);
  await registry.close();
  assert.equal(unsubscribes, 1);
});

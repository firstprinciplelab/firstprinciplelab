'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IdempotencyConflictError,
  MemoryIdempotencyStore,
  MemoryLedgerStore,
  MemoryOutboxStore,
  MemoryWebhookInboxStore,
  OutboxDispatcher,
  PaymentLedger,
  RedisIdempotencyStore,
  WebhookProcessor,
} from '../../index.mjs';
import CreatePaymentEnterpriseCollections from '../../database/migrations/20260716000000_create_payment_enterprise_collections.js';

test('idempotency completion is protected by reservation ownership', async () => {
  const store = new MemoryIdempotencyStore();
  await store.reserve('key-1', 'hash-1', 60_000, { owner: 'worker-a' });

  await assert.rejects(
    Promise.resolve().then(() => store.complete('key-1', 'hash-1', { ok: true }, 60_000, { owner: 'worker-b' })),
    (error) => error instanceof IdempotencyConflictError,
  );

  await store.complete('key-1', 'hash-1', { ok: true }, 60_000, { owner: 'worker-a' });
  assert.deepEqual((await store.reserve('key-1', 'hash-1', 60_000, { owner: 'worker-c' })).value, { ok: true });
});



test('Redis idempotency uses atomic owner-checked completion and preserves bigint results', async () => {
  const redis = new FakeRedisIdempotency();
  const store = new RedisIdempotencyStore(redis);
  await store.reserve('redis-key', 'request-hash', 60_000, { owner: 'redis-a' });

  await assert.rejects(
    store.complete('redis-key', 'request-hash', { amount: 10n }, 60_000, { owner: 'redis-b' }),
    (error) => error instanceof IdempotencyConflictError,
  );

  await store.complete('redis-key', 'request-hash', { amount: 10n }, 60_000, { owner: 'redis-a' });
  const replay = await store.reserve('redis-key', 'request-hash', 60_000, { owner: 'redis-c' });
  assert.equal(replay.status, 'completed');
  assert.equal(replay.value.amount, 10n);
});

test('webhook processing leases prevent concurrent duplicate business effects', async () => {
  const inbox = new MemoryWebhookInboxStore({ processingLeaseMs: 5_000 });
  const queued = [];
  const provider = {
    async verifyWebhook(rawBody) {
      const event = JSON.parse(Buffer.from(rawBody).toString('utf8'));
      return { event, eventId: event.id, type: event.type, timestamp: event.created };
    },
  };
  const providers = { get: () => provider };
  const queue = { async enqueueMessage(message) { queued.push(message); } };
  const first = new WebhookProcessor({ providers, inbox, queue, processAsync: true, workerId: 'worker-a' });
  const second = new WebhookProcessor({ providers, inbox, queue, processAsync: true, workerId: 'worker-b' });

  let effects = 0;
  const handler = async () => {
    await new Promise((resolve) => setTimeout(resolve, 15));
    effects++;
  };
  first.on('charge.succeeded', handler);
  second.on('charge.succeeded', handler);

  const body = Buffer.from(JSON.stringify({ id: 'evt-lease-1', type: 'charge.succeeded', created: 123 }));
  await first.ingest('fake', body);
  assert.equal(queued.length, 1);

  const results = await Promise.all([
    first.process('fake', 'evt-lease-1'),
    second.process('fake', 'evt-lease-1'),
  ]);

  assert.equal(effects, 1);
  assert.equal(results.filter((result) => result.processed === true).length, 1);
  assert.equal((await inbox.get('fake', 'evt-lease-1')).status, 'processed');
});

test('outbox dispatch leases prevent two workers from publishing the same record concurrently', async () => {
  const outbox = new MemoryOutboxStore({ dispatchLeaseMs: 5_000 });
  await outbox.append({ id: 'evt-outbox-1', event: 'payment:captured', payload: { id: 1 } });

  let published = 0;
  const events = {
    async publish() {
      await new Promise((resolve) => setTimeout(resolve, 15));
      published++;
    },
  };
  const a = new OutboxDispatcher({ outbox, events, owner: 'outbox-a', leaseMs: 5_000 });
  const b = new OutboxDispatcher({ outbox, events, owner: 'outbox-b', leaseMs: 5_000 });

  await Promise.all([a.flush(), b.flush()]);
  assert.equal(published, 1);
  assert.equal((await outbox.get('evt-outbox-1')).status, 'published');
});

test('ledger retries optimistic sequence conflicts from another process', async () => {
  class ConflictStore extends MemoryLedgerStore {
    constructor() { super(); this.appendCalls = 0; }
    async append(entry) {
      this.appendCalls++;
      if (this.appendCalls === 1) {
        await super.append(entry);
        const error = new Error('duplicate sequence');
        error.code = 11000;
        throw error;
      }
      return super.append(entry);
    }
  }

  const store = new ConflictStore();
  const ledger = new PaymentLedger(store, { strict: true, maxAppendAttempts: 3 });
  const result = await ledger.append({ tenantId: 'tenant-race', operationId: 'op-race', type: 'charge' });
  assert.equal(result.sequence, 2);
  assert.equal(store.appendCalls, 2);
  assert.equal((await ledger.verify({ tenantId: 'tenant-race' })).ok, true);
});

test('payment migration accepts an injected RawNode Schema facade without package-level framework imports', async () => {
  const calls = [];
  const Schema = {
    async ensureCollection(name) { calls.push(['ensure', name]); },
    async table(name, callback) {
      const indexes = [];
      callback({ index(fields, options) { indexes.push({ fields, options }); } });
      calls.push(['table', name, indexes]);
    },
    async dropIfExists(name) { calls.push(['drop', name]); },
  };

  const migration = new CreatePaymentEnterpriseCollections(Schema);
  await migration.up();
  await migration.down();

  assert.equal(calls.filter(([kind]) => kind === 'ensure').length, 7);
  assert.equal(calls.filter(([kind]) => kind === 'table').length, 7);
  assert.equal(calls.filter(([kind]) => kind === 'drop').length, 7);
});


class FakeRedisIdempotency {
  constructor() { this.values = new Map(); }

  async sendCommand(args) {
    const command = String(args[0]).toUpperCase();
    if (command === 'SET') {
      const key = args[1];
      const value = args[2];
      const nx = args.includes('NX');
      if (nx && this.values.has(key)) return null;
      this.values.set(key, value);
      return 'OK';
    }
    if (command === 'GET') return this.values.get(args[1]) ?? null;
    if (command === 'DEL') return this.values.delete(args[1]) ? 1 : 0;
    if (command === 'PING') return 'PONG';
    if (command === 'EVAL') {
      const script = String(args[1]);
      const key = args[3];
      const record = this.values.has(key) ? JSON.parse(this.values.get(key)) : null;
      const requestHash = args[4];
      const owner = args[5];
      if (!record) return script.includes("redis.call('DEL'") ? 0 : -1;
      if (record.requestHash !== requestHash) return -2;
      if (record.status !== 'in_progress') return script.includes("redis.call('DEL'") ? 0 : -3;
      if (owner && record.owner && record.owner !== owner) return -4;
      if (script.includes("record.status = 'completed'")) {
        record.status = 'completed';
        record.value = JSON.parse(args[6]);
        record.updatedAt = Number(args[7]);
        record.expiresAt = record.updatedAt + Number(args[8]);
        this.values.set(key, JSON.stringify(record));
        return 1;
      }
      this.values.delete(key);
      return 1;
    }
    throw new Error(`Unsupported fake Redis command: ${command}`);
  }
}

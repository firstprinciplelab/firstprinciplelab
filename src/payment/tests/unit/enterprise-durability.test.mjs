'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FakePaymentProvider,
  MemoryOutboxStore,
  MemoryWebhookInboxStore,
  OutboxDispatcher,
  PaymentManager,
  ProviderCapabilityError,
  RedisStreamPaymentQueue,
  WebhookProcessor,
} from '../../index.mjs';

test('provider attempts are independently persisted for ambiguous retries', async () => {
  const provider = new FakePaymentProvider()
    .pushScenario({ type: 'network', ambiguous: true })
    .pushScenario({ type: 'success', providerRequestId: 'req_final' });
  const payment = PaymentManager.fake({
    provider,
    config: { retries: { maxRetries: 2, baseDelayMs: 1, maxDelayMs: 1, jitter: 0 } },
  });

  try {
    const result = await payment.execute('payments.create', { amount: 2500, currency: 'USD' }, {
      provider: 'fake',
      idempotencyKey: 'attempt-audit-1',
    });
    const attempts = await payment.reports.attempts({ operationId: result.operationId, limit: 10 });
    assert.equal(attempts.length, 2);
    assert.equal(attempts[0].status, 'failed');
    assert.equal(attempts[0].ambiguous, true);
    assert.equal(attempts[1].status, 'succeeded');
    assert.equal(attempts[1].providerRequestId, 'req_final');
    assert.equal(Object.hasOwn(attempts[0], 'payload'), false);
  } finally {
    await payment.close({ force: true, flushOutbox: false });
  }
});

test('outbox dispatcher retries bridge failures and marks successful delivery', async () => {
  const outbox = new MemoryOutboxStore();
  await outbox.append({
    id: 'evt-1',
    event: 'payment:test',
    payload: { name: 'payment:test', payload: { id: 1 } },
  });

  let calls = 0;
  const dispatcher = new OutboxDispatcher({
    outbox,
    events: {
      async publish(name, payload) {
        calls++;
        assert.equal(name, 'payment:test');
        assert.deepEqual(payload, { id: 1 });
        if (calls === 1) throw new Error('temporary bridge outage');
      },
    },
    baseDelayMs: 1,
    maxDelayMs: 1,
    maxAttempts: 3,
  });

  const first = await dispatcher.flush();
  assert.equal(first[0].published, false);
  const pending = await outbox.get('evt-1');
  assert.equal(pending.status, 'pending');
  await outbox.update('evt-1', { nextAttemptAt: new Date(0).toISOString() });
  const second = await dispatcher.flush();
  assert.equal(second[0].published, true);
  assert.equal((await outbox.get('evt-1')).status, 'published');
});

test('Redis stream queue serializes durable messages and acknowledges completed work', async () => {
  const redis = new FakeRedisStreams();
  const queue = new RedisStreamPaymentQueue(redis, { stream: 'pay', group: 'workers', blockMs: 0 });
  await queue.enqueueMessage({ kind: 'payment.operation', operation: 'payments.create' }, { tenantId: 't1' });
  const seen = [];
  const results = await queue.processBatch(async (message, meta) => {
    seen.push({ message, meta });
    return 'ok';
  }, { blockMs: 0 });

  assert.equal(results.length, 1);
  assert.equal(results[0].completed, true);
  assert.equal(seen[0].message.kind, 'payment.operation');
  assert.equal(seen[0].meta.tenantId, 't1');
  assert.equal(queue.snapshot().stats.acknowledged, 1);
});

test('durable webhook scheduling emits the canonical queue message contract', async () => {
  const queued = [];
  const inbox = new MemoryWebhookInboxStore();
  const provider = new FakePaymentProvider();
  const providers = { get: () => provider };
  const processor = new WebhookProcessor({
    providers,
    inbox,
    queue: { async enqueueMessage(message, options) { queued.push({ message, options }); } },
    processAsync: true,
  });
  const body = Buffer.from(JSON.stringify({ id: 'evt_q1', type: 'charge.succeeded', created: 100 }));
  const result = await processor.ingest('fake', body);
  assert.equal(result.queued, true);
  assert.equal(queued[0].message.kind, 'payment.webhook');
  assert.equal(queued[0].message.eventId, 'evt_q1');
});

test('strict capability enforcement rejects unsupported provider operations before side effects', async () => {
  const provider = new FakePaymentProvider({ capabilities: ['customers.create'] });
  const payment = PaymentManager.fake({ provider });
  try {
    await assert.rejects(
      payment.execute('payments.create', { amount: 100, currency: 'USD' }, {
        provider: 'fake',
        idempotencyKey: 'unsupported-op-1',
      }),
      (error) => error instanceof ProviderCapabilityError && error.code === 'PAYMENT_CAPABILITY_UNSUPPORTED',
    );
    assert.equal(provider.calls.length, 0);
  } finally {
    await payment.close({ force: true, flushOutbox: false });
  }
});

class FakeRedisStreams {
  constructor() {
    this.streams = new Map();
    this.groups = new Set();
    this.delivered = new Set();
    this.counter = 0;
  }

  async sendCommand(args) {
    const command = String(args[0]).toUpperCase();
    if (command === 'XGROUP') {
      const key = `${args[2]}:${args[3]}`;
      if (this.groups.has(key)) throw new Error('BUSYGROUP Consumer Group name already exists');
      this.groups.add(key);
      this.streams.set(args[2], this.streams.get(args[2]) || []);
      return 'OK';
    }
    if (command === 'XADD') {
      const stream = args[1];
      const marker = args.indexOf('*');
      const fields = args.slice(marker + 1);
      const id = `${++this.counter}-0`;
      const entries = this.streams.get(stream) || [];
      entries.push({ id, fields });
      this.streams.set(stream, entries);
      return id;
    }
    if (command === 'XREADGROUP') {
      const streamIndex = args.indexOf('STREAMS');
      const stream = args[streamIndex + 1];
      const entries = (this.streams.get(stream) || []).filter((entry) => !this.delivered.has(entry.id));
      for (const entry of entries) this.delivered.add(entry.id);
      if (!entries.length) return null;
      return [[stream, entries.map((entry) => [entry.id, entry.fields])]];
    }
    if (command === 'XACK') return args.slice(3).length;
    throw new Error(`Unsupported fake Redis command: ${command}`);
  }
}

# Queues and Transactional Outbox

## Queue stores

### Memory

Fast and bounded, but process-local. Use for tests and local development.

### Redis Stream

The Redis implementation uses:

- A ready stream and consumer group.
- A sorted set plus payload hash for delayed jobs.
- Atomic Lua promotion when the keys share a Redis Cluster hash slot.
- `XAUTOCLAIM` stale-lease recovery.
- Retry rescheduling.
- A dead-letter stream containing the complete job envelope and sanitized error.
- `XACK` and optional `XDEL` after successful processing.

Recommended Redis Cluster keys:

```js
new RedisStreamQueueStore(redis, {
  stream: 'rawnode:phone:{delivery}:ready',
  scheduleKey: 'rawnode:phone:{delivery}:scheduled',
  payloadKey: 'rawnode:phone:{delivery}:payloads',
  deadStream: 'rawnode:phone:{delivery}:dead',
  group: 'rawnode-phone',
});
```

### RawMongo

RawMongo uses atomic `findOneAndUpdate` reservations, priority ordering, lease expiry, retry state, and completion/failure records.

## Worker lifecycle

```js
const worker = phone.createWorker({
  concurrency: 16,
  leaseMs: 60_000,
  pollMs: 250,
});

await worker.start();

// During application shutdown:
await worker.stop({ timeoutMs: 10_000 });
await phone.close();
```

## Delivery guarantee

Queue processing is at-least-once. Idempotency is therefore part of the production design, not an optional afterthought.

## Transactional outbox

Record the message in the same RawMongo transaction as the business change:

```js
await phone.recordOutbox(
  {
    to: customer.phone,
    message: 'Your payment was accepted.',
    idempotencyKey: `payment:${payment.id}:accepted`,
  },
  { transaction: session },
);
```

A separate processor calls `flushOutbox()`, leases pending records, publishes them into the queue, and marks them published. This prevents the database commit/message enqueue split-brain problem.

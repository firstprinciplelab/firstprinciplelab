# Clustering and Distribution

## Same-host workers

`IpcTransport` installs process listeners lazily, validates a namespace and envelope version, limits message bytes, and removes listeners during close. It is suitable for Node cluster workers on the same host.

## Multi-host transient messages

`RedisPubSubTransport` accepts an existing RawNode Redis client. It owns only its subscription, not the client. Incoming bytes are bounded before JSON parsing.

Use Pub/Sub for presence hints, transient room broadcasts, and cache-style invalidation where loss is acceptable.

## Multi-host durable messages

`RedisStreamTransport` provides consumer groups, acknowledgements, expiry checks, retry accounting, and dead-letter streams. It is at-least-once, so handlers must be idempotent.

## Envelopes

Every envelope includes:

- Version
- Namespace
- Type
- Message ID
- Origin node
- Creation time
- Optional expiry
- Optional tenant
- Bounded payload

Consumers reject invalid, expired, oversized, or foreign-namespace envelopes.

## Presence

`DistributedPresence` stores TTL-bound membership, refreshes ownership, and filters expired records. Presence is advisory; authorization must still run when an operation is performed.

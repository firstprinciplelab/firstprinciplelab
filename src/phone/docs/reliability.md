# Reliability

## Delivery pipeline

```text
Normalize → policies → idempotency → routing → admission → circuit/bulkhead
          → classified retry → provider transport → accepted result
          → isolated events/metrics/audit/hooks
```

The acceptance boundary is explicit. Once a provider resolves successfully, downstream callback failures cannot enter fallback.

## Error classes

Errors are classified as:

- Permanent: invalid credentials, destination, content, or unsupported capability.
- Transient: timeouts before a write, connection resets known to be safe, and provider 5xx errors.
- Rate-limited: provider or local admission limit; retry hints are honored.
- Ambiguous: the request may have reached the provider but no definitive response arrived.

Strict and production profiles do not retry or fall back after an ambiguous write unless provider idempotency or an explicit at-least-once policy makes that safe.

## Retry policy

The enhanced policy supports linear, exponential, and decorrelated backoff, jitter, maximum delay, `Retry-After`, total deadlines, and `AbortSignal` propagation.

## Idempotency

```js
await phone
  .to(to)
  .text('Order paid')
  .idempotent(`order:${order.id}:paid`)
  .send();
```

Concurrent calls with the same key share one in-flight result. The in-process promise is published before the first asynchronous store read, so same-process races collapse immediately. In clustered deployments, Redis and RawMongo stores coordinate reservations across independent workers with owner leases, result caching, bounded polling, and explicit lease-loss errors.


### Redis and RawMongo stores

```js
import {
  RedisIdempotencyStore,
  RawMongoIdempotencyStore,
} from 'phone/reliability';

const redis = new RedisIdempotencyStore(rawNodeRedis, {
  prefix: 'rawnode:phone:idempotency:',
  ttlMs: 86_400_000,
  leaseMs: 120_000,
});

const rawMongo = new RawMongoIdempotencyStore(
  database.collection('phone_idempotency'),
  { ttlMs: 86_400_000, leaseMs: 120_000 },
);
```

Redis uses atomic `SET NX PX` reservations and owner-checked Lua transitions. RawMongo uses unique `_id` reservations, owner-qualified updates, and a TTL index on `expires_at`. Both stores cache fulfilled delivery results so another worker returns the same accepted result rather than contacting a carrier again.

## Circuit breaker and bulkhead

Circuit breakers stop repeatedly calling an unhealthy provider. Bulkheads bound concurrent calls and waiting work per provider so one slow gateway cannot exhaust the process.

## Routing

Available strategies include:

- Ordered fallback.
- Weighted distribution.
- Lowest recent latency.
- Highest success rate.
- Cost-aware selection.
- Destination/geo preferences.
- Sticky provider selection by recipient or conversation.

## Rate limiting

Memory admission is suitable for one process. Use the Redis store when multiple workers must share the same provider, tenant, sender, or verification quota.

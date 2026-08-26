# Operations

## Health

```js
const report = await phone.health({ probe: false });
```

Health output includes configuration/profile state, provider capabilities, queue state, transport state, circuit state, metrics, and persistent-store readiness where available.

## Metrics

```js
const snapshot = phone.metricsSnapshot();
const text = phone.prometheus();
```

Core measurements include logical requests, provider attempts, accepted/delivered/failed messages, retries, fallbacks, ambiguous outcomes, queue depth, receipt duplicates, webhook verification failures, and latency.

## CLI

```bash
rawnode-phone doctor --json
rawnode-phone providers --json
rawnode-phone send +15551234567 "Test message" --provider=log
rawnode-phone metrics --json
rawnode-phone metrics --prometheus
```

RawNode Console also discovers `phone:doctor`, `phone:providers`, `phone:send`, and `phone:queue:work` through tagged commands.

## Graceful shutdown

Stop admission, drain workers, release leases, close HTTP agents, and flush observability before the process exits:

```js
process.once('SIGTERM', async () => {
  await phone.close({ timeoutMs: 10_000 });
  process.exit(0);
});
```

## Cluster deployment

Use distributed implementations for rate limits, idempotency, queueing, receipt deduplication, suppressions, and verification. Memory stores are not shared between workers. `RedisIdempotencyStore` and `RawMongoIdempotencyStore` coordinate owner leases and fulfilled results across processes; deploy the supplied `phone_idempotency` TTL migration when RawMongo is selected.


## Idempotency operations

Monitor pending-record age, lease-loss counts, wait timeouts, value-size rejections, and fulfilled-record hit rate. A high pending age normally indicates a worker crash, provider stall, or an undersized delivery deadline. Expired Redis records are removed by key TTL; RawMongo records are removed by the `expires_at` TTL index.

Use a separate Redis key namespace per environment and keep all tenant-specific scoping in the logical `idempotency.prefix`. Do not log complete idempotency keys when they embed user or order identifiers; hash or redact them in operational output.

## Redis Cluster

Delayed promotion uses a multi-key Lua script. Put ready, scheduled, payload, and dead-letter keys in the same hash slot with a shared `{tag}`.

## Dead letters

Dead-letter records include the job envelope and a sanitized error. Replays should be explicit, audited, and idempotent.

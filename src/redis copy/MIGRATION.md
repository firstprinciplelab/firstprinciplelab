# Migration guide

## Compatibility principle

The enterprise upgrade preserves the established RawNode Redis command path and public behaviors by default. New safety behavior is enabled through additive APIs or the `enterprise` profile. Existing imports remain valid, and compatibility re-exports are retained.

## Recommended staged migration

### 1. Upgrade in compat mode

```js
const redis = createClient({
  profile: 'compat',
  ...existingOptions,
});
```

Run the complete application test suite and inspect deprecation-free package exports.

### 2. Make connection lifecycle explicit

Prefer:

```js
const redis = createClient({ autoConnect: false, lazyConnect: true });
await redis.connectAsync();
```

Shutdown with:

```js
await redis.close({ drain: true, timeoutMs: 15_000 });
```

Hard `disconnect()` remains available but may reject in-flight writes as ambiguous.

### 3. Enable observability

```js
const redis = createClient({
  observability: {
    enabled: true,
    historyLimit: 2_048,
    maxSeries: 4_096,
  },
});
```

Review `health()`, `pressure()`, `diagnostics().recent()`, and `prometheus()` before enabling stricter policies.

### 4. Move transactions and blocking commands to isolated roles

The enterprise profile does this automatically. Existing `multi()` and `withTransaction()` calls keep their shape while gaining physical connection affinity.

### 5. Enable enterprise profile

```js
const redis = createClient({
  profile: 'enterprise',
  ...existingOptions,
});
```

Review these intended differences:

- dangerous administrative commands are denied
- role pools are enabled
- command timeouts default to a finite value
- graceful shutdown is enabled
- observability is enabled
- timeout tombstone pressure can trigger a safety reconnect
- unknown Cluster key specifications are rejected unless explicitly routed

Every behavior can be overridden deliberately.

## Offline queue behavior

The old Boolean transport result could not distinguish backpressure, offline admission, and dropped commands. The new internal tracked submission path rejects exactly the command that was dropped and never inserts uncommitted work into the reply FIFO.

Public command methods still return Promises. Applications may now inspect structured fields such as:

```text
error.code
error.delivery
error.ambiguous
error.retryable
```

## Timeouts

A timeout after a command reaches the wire does not remove its FIFO position. RawNode Redis retains a lightweight tombstone until the late reply arrives. Configure limits:

```js
timeouts: {
  defaultMs: 5_000,
  maxTombstones: 10_000,
  maxTombstoneAgeMs: 60_000,
  disconnectOnTombstonePressure: true,
}
```

## Pub/Sub handles

The returned unsubscriber remains callable for compatibility, and it now also exposes:

```js
await subscription.ready();
subscription.pause();
subscription.resume();
await subscription.unsubscribe();
```

Unsubscribing one owner no longer removes unrelated handlers on the same channel.

## Cluster routing

Normal Redis cross-slot errors remain normal. New cross-slot helpers are explicit:

```js
await cluster.mgetAcrossSlots(keys);
await cluster.delAcrossSlots(keys);
```

For custom commands in strict mode:

```js
await cluster.sendCommand(['CUSTOM', key, value], { routeBy: key });
```

## Sentinel

Sentinel now verifies the candidate's `ROLE` before exposing it as the master. If an existing setup used a non-master test endpoint, it must be corrected or provide an accurate test double.

## Package subpaths

Stable ESM subpaths are available:

```text
rawnode-redis
rawnode-redis/client
rawnode-redis/cluster
rawnode-redis/sentinel
rawnode-redis/streams
rawnode-redis/scripts
rawnode-redis/functions
rawnode-redis/observability
rawnode-redis/testing
rawnode-redis/config
rawnode-redis/doctor
```

## TypeScript

First-party `.d.ts` files cover the root and every subpath. No runtime TypeScript dependency is introduced.

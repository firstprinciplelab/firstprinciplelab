# Configuration reference

Configuration is normalized by `RedisConfiguration` and `normalizeRedisOptions()`.

## Core endpoint

```js
{
  url,
  host: '127.0.0.1',
  port: 6379,
  path,
  family,
  username,
  password,
  database: 0,
  name,
  protocol: 2,
  tls,
}
```

## Lifecycle and pressure

```js
{
  autoConnect: true,
  lazyConnect: false,
  connectTimeout: 10_000,
  socketTimeout: 0,
  closeTimeout: 2_000,
  maxOfflineQueue: 1_000,
  maxOfflineQueueBytes: 64 * 1024 * 1024,
  offlineQueueStrategy: 'error',
  maxPendingCommands: 0,
  timeouts: {
    defaultMs: 5_000,
    maxTombstones: 10_000,
    maxTombstoneAgeMs: 60_000,
    disconnectOnTombstonePressure: true,
  },
}
```

## Bootstrap

```js
{
  bootstrap: {
    hello: true,
    setInfo: true,
    ignoreUnsupported: true,
    commands: [],
  },
  clientInfo: {
    libraryName: 'rawnode',
    libraryVersion: '2.0.0-enterprise',
  },
}
```

## Enterprise role pools

```js
{
  roles: {
    enabled: true,
    transaction: { min: 0, max: 8, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 2_048 },
    blocking: { min: 0, max: 16, acquireTimeoutMs: 5_000, idleTimeoutMs: 30_000, maxWaiters: 4_096 },
    monitor: { min: 0, max: 1 },
    topology: { min: 0, max: 2 },
  },
}
```

## Observability

```js
{
  observability: {
    enabled: true,
    metrics: true,
    prometheusPrefix: 'rawnode_redis',
    maxSeries: 4_096,
    historyLimit: 2_048,
    slowCommandMs: 50,
  },
}
```

See source JSDoc and the first-party declarations for the complete additive option surface.

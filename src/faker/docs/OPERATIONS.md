# Operations guide

## Runtime topology

Use one provider-owned faker instance for framework conveniences and isolated instances for tests, workers, tenants, and long seed operations. Never mutate the shared application seed during concurrent work; use `fork()`, `withSeed()`, or `scope()`.

## Capacity controls

The primary memory controls are:

- `cache.maxItems` and `cache.maxBytes`
- `events.historyLimit`, `events.maxHistoryEvents`, `events.maxHistoryBytes`, and `events.maxPayloadBytes`
- `unique.maxItemsPerScope` or a cache/Redis/Bloom adapter
- stream `highWaterMark`, `budgetMs`, and `maxPerSlice`
- factory `chunkSize` and `collect: false`

Large exports and seed runs should always use streams or `createChunked()`. `many()` intentionally enforces a collection ceiling.

## Clustered uniqueness

Set `faker.unique.driver` to `cache` or `redis` in the RawNode provider configuration. The adapter reserves hashed scope/value keys and supports TTLs. Use a tenant-specific prefix and monitor collision counters. Bloom uniqueness is bounded and fast but probabilistic; use exact cache/Redis reservation when duplicates are unacceptable.

## Observability

Use `faker.metrics.snapshot()` for structured diagnostics and `faker.metrics.prometheus()` for text exposition. Monitor generation duration, schema/factory failures, uniqueness collisions, cache evictions, stream records, factory chunks, event replay evictions, and external cache/event errors.

Run `rawnode-faker doctor` at build/deploy time and resolve any failed checks before enabling seed jobs. Benchmark on the same Node version and hardware used in production; compare results only under identical workloads.

## Shutdown

Call `close()` on isolated instances. `FakerServiceProvider.teardown()` closes the application singleton automatically. Abort long streams and chunked seed jobs with `AbortController` during graceful shutdown.

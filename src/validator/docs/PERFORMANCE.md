# Performance and Non-Blocking Guarantees

- Compiled plans are cached with LRU-style recency, entry limits, and byte limits.
- Independent asynchronous work runs through a bounded scheduler.
- Large validation sets yield cooperatively.
- Wildcard paths are generated lazily.
- RawMongo `exists` and `unique` operations support bulk methods and in-flight deduplication.
- Worker queues reject oversized jobs and account for queued and active bytes.
- Metric series and diagnostic histories are cardinality- and byte-bounded.
- No synchronous filesystem or network operation is used in request validation paths.

Use `npm run bench:suite` for current-versus-universal scenarios and event-loop delay measurements.

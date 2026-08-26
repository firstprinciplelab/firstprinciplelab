# Benchmark plan

The harness records throughput, p50/p95/p99 latency, event-loop delay, and process memory deltas for 22 source-backed offline scenarios. It deliberately makes no comparison claim.

Run:

```bash
BENCH_ITERATIONS=2000 node benchmarks/run.mjs
```

Live deployment benchmarks should add separate results for standalone, replica-set, sharded, TLS, authentication, cursor streaming, change streams, GridFS, transactions, and pool saturation. A live result must include URI redaction, topology type, MongoDB version, data shape, connection profile, pool settings, concurrency, duration, hardware, and whether observability was enabled.

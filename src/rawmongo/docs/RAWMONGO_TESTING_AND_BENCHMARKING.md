# RawMongo Enterprise Testing and Benchmarking

## Offline release gates

The supplied tools validate:

```text
tools/check-source.js         JavaScript/ESM syntax
tools/check-zero-deps.js      no non-Node external imports
tools/check-exports.js        public entrypoints and enterprise symbols
tools/check-compatibility.js  additive root surface against baseline
tools/check-types.js          first-party declaration consumers
tools/run-tests.js            contract, fault, lifecycle, ORM, migration,
                              observability, provider, CLI, and integration gates
```

The release-building environment passed 49 offline tests. Two live MongoDB tests were included and skipped because no integration URI/server was available.

## High-value invariants covered

- acknowledged writes cannot re-enter the retry loop;
- committed transactions stay committed when callbacks fail;
- `withTransaction()` does not replay application code after commit;
- session start/end events occur once;
- concurrent cursor reads serialize;
- cursor prefetch is bounded;
- large incomplete frames are not paused into deadlock;
- fragmented reader CRC detects corruption;
- unsafe `OP_MSG` flags and sequence paths are rejected;
- tenant/version identity filters remain centralized;
- security predicates survive user `$or` composition;
- field-protection blind indexes are tenant separated;
- cache invalidation is deferred to commit and discarded on rollback;
- outbox claims are leased and fenced;
- audit mutation/forking is detected;
- migration/backfill state is durable and stale fences fail;
- metric cardinality and flight-recorder retention remain bounded;
- all uploaded baseline root exports remain available.

## Benchmark

Run:

```bash
RAWNODE_BSON_ENTRY=/absolute/path/to/raw-bson/src/index.js \
RAWMONGO_BASELINE_ROOT=/absolute/path/to/rawmongo-baseline \
BENCH_ITERATIONS=20000 \
node --import ./tests/helpers/register-loader.mjs ./bench/enterprise.mjs
```

The benchmark covers:

- contiguous `OP_MSG` encode/decode versus the uploaded baseline;
- segmented document-sequence encoding;
- operation acknowledgement lifecycle;
- Query AST compilation/fingerprinting;
- resource-budget reserve/release.

This is a CPU/memory microbenchmark, not a claim about end-to-end database throughput. Network RTT, MongoDB server execution, TLS, topology, document shape, batch size, and workload mix require separate measurement.

## Performance acceptance

Do not gate only on operations/second. Track:

- p50/p95/p99/p99.9 latency;
- event-loop delay;
- RSS, heap, external Buffer memory, and allocation rate;
- connection-pool wait time;
- server-selection and socket-write time;
- bytes copied per command;
- decode/hydration time;
- cancellation and shutdown latency;
- cache/outbox/audit post-commit time.

The initial hardened implementation double-verified CRC on contiguous buffers and measured roughly 33% behind the baseline microcase. The release fixes that duplicate work and isolates current/baseline measurements in fresh Node processes. Across the final three 20,000-iteration comparison rounds, the hardened path ranged from 4.74% behind to 3.59% ahead, with a median 2.55% ahead. Treat that range as effective microbenchmark parity—not an end-to-end throughput claim. Real workloads should measure segmented large batches, server latency, TLS, pooling, and memory behavior separately.

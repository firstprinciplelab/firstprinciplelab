# RawNode Live Benchmarking Guide

## Principles

Benchmarks must compare equivalent behavior, payloads, security, persistence, and deployment topology. An architectural preference is not a performance result. This package reports only its own source-verified implementation measurements; it makes no cross-framework or production-capacity claim.

## Run the suite

```bash
node --expose-gc benchmarks/run.mjs

# Record the result used by package validation
node --expose-gc benchmarks/run.mjs > validation/benchmarks.json
```

The benchmark runner uses only Node core and the copied RawNode source graphs.

## Environment

- Node: `v22.16.0`
- V8: `12.4.254.21-node.26`
- Platform: `linux 6.12.13 x64`
- CPU: `INTEL(R) XEON(R) PLATINUM 8573C`
- Logical CPUs exposed: 5
- GC exposed: yes

## Methodology

- Timer: performance.now()
- Maximum latency samples per scenario: 1000
- Reported percentiles: p50, p95, p99
- Warmup ceiling: 10 operations; one-shot cold scenarios are not warmed
- Memory: process.memoryUsage().heapUsed; retained deltas are approximate and GC-dependent
- Event loop: node:perf_hooks monitorEventLoopDelay for complete suite

## Recorded implementation results

| Scenario | Layer | Iterations | Duration | Throughput | p50 | p95 | p99 |
|---|---|---:|---:|---:|---:|---:|---:|
| `initial-server-render` | server-render | 1 | 1.980 ms | 505 ops/s | 1.976 ms | 1.976 ms | 1.976 ms |
| `warm-server-render` | server-render | 250 | 16.222 ms | 15,411 ops/s | 0.047 ms | 0.101 ms | 0.411 ms |
| `signed-snapshot-create-and-sign` | security | 10,000 | 115.833 ms | 86,331 ops/s | 0.008 ms | 0.016 ms | 0.039 ms |
| `signed-snapshot-verify` | security | 10,000 | 73.199 ms | 136,614 ops/s | 0.006 ms | 0.011 ms | 0.016 ms |
| `protocol-normalize` | protocol | 100,000 | 47.069 ms | 2,124,535 ops/s | 0.000 ms | 0.001 ms | 0.002 ms |
| `operation-ledger-admit` | delivery | 50,000 | 153.212 ms | 326,344 ops/s | 0.002 ms | 0.004 ms | 0.006 ms |
| `action-scheduler-5000` | scheduler | 5,000 | 39.574 ms | 126,347 ops/s | 19.310 ms | 32.477 ms | 32.789 ms |
| `single-live-action` | server-action | 1 | 2.802 ms | 357 ops/s | 2.794 ms | 2.794 ms | 2.794 ms |
| `sequential-live-actions-100` | server-action | 100 | 19.173 ms | 5,216 ops/s | 0.151 ms | 0.364 ms | 0.418 ms |
| `concurrent-independent-components-100` | server-action | 100 | 12.760 ms | 7,837 ops/s | 9.211 ms | 12.442 ms | 12.456 ms |
| `server-action-batch-32` | batching | 10 | 43.827 ms | 228 batches/s | 3.680 ms | 6.991 ms | 6.991 ms |
| `browser-request-bundler` | batching | 5,000 | 14.520 ms | 344,364 ops/s | — | — | — |
| `stream-append-1000-rows` | streaming | 1 | 147.632 ms | 6,774 rows/s | 147.629 ms | 147.629 ms | 147.629 ms |
| `patch-pipeline-orchestration-1000` | dom-patch | 1,000 | 14.170 ms | 70,571 ops/s | 0.012 ms | 0.024 ms | 0.067 ms |
| `component-discovery-1000` | component-ownership | 1 | 2.685 ms | 372 ops/s | 2.684 ms | 2.684 ms | 2.684 ms |
| `safe-browser-command-execution` | browser-command | 5,000 | 41.565 ms | 120,293 ops/s | 0.006 ms | 0.011 ms | 0.042 ms |
| `memory-state-put-get` | state | 2,000 | 12.116 ms | 165,070 ops/s | 0.005 ms | 0.008 ms | 0.020 ms |
| `redis-state-put-get-fake` | state | 1,000 | 6.472 ms | 154,511 ops/s | 0.006 ms | 0.007 ms | 0.018 ms |
| `room-signal-broadcast` | broadcast | 2,000 | 5.844 ms | 342,253 ops/s | 0.002 ms | 0.004 ms | 0.005 ms |
| `cluster-fanout-fake-pubsub` | cluster | 1,000 | 4.714 ms | 212,128 ops/s | 0.004 ms | 0.007 ms | 0.009 ms |
| `resume-token-issue-resolve` | resume | 5,000 | 63.973 ms | 78,158 ops/s | 0.011 ms | 0.018 ms | 0.043 ms |
| `memory-per-mounted-component` | memory | 5,000 | 24.890 ms | 200,887 ops/s | — | — | — |
| `memory-per-shared-transport-owner` | memory | 1,000 | 16.492 ms | 60,636 ops/s | — | — | — |
| `memory-per-unique-transport-record` | memory | 250 | 11.595 ms | 21,561 ops/s | — | — | — |

### Retained-memory estimates

| Scenario | Units | Heap delta | Approximate bytes/unit | Network opened |
|---|---:|---:|---:|---|
| `memory-per-mounted-component` | 5,000 | 2858.48 KiB | 585 | n/a |
| `memory-per-shared-transport-owner` | 1,000 | 1077.48 KiB | 1,103 | no |
| `memory-per-unique-transport-record` | 250 | 796.76 KiB | 3,264 | no |

Retained-memory values are approximate. V8 allocation strategy, process history, and whether `--expose-gc` is enabled materially affect them.

## Scenario interpretation

- `initial-server-render` is a one-shot signed Live component render.
- `single-live-action` executes the complete in-process signed action path: verification, explicit exposure, scheduling, render, response, and updated signed state.
- `server-action-batch-32` reports batches per second; its row includes `actionsPerBatch` and `totalActions` in the JSON evidence.
- `stream-append-1000-rows` reports one 1,000-operation stream application; `rowsPerSecond` is available in the JSON evidence.
- `patch-pipeline-orchestration-1000` measures sequencing, state capture/restore hooks, ownership scans, and lifecycle orchestration with a fake DOM and stub morph adapter. It is not a native-browser morph benchmark.
- `redis-state-put-get-fake` validates the exact Redis command contract using the source-compatible in-memory FakeRedis. It excludes network and Redis server latency.
- `cluster-fanout-fake-pubsub` validates envelope fanout and duplicate suppression on an in-process fake bus. It excludes process, network, and Redis Pub/Sub latency.
- transport-memory scenarios create canonical RawSocketClient pool records without opening real sockets.

## Validation boundaries

- Native browser DOM timings require Chromium, Firefox, Safari, mobile Safari, and mobile Chrome execution.
- Redis numbers use the source-compatible in-memory FakeRedis and are not network or server latency measurements.
- Cluster numbers use an in-process fake Pub/Sub bus and are not multi-process or multi-node capacity measurements.
- Transport memory numbers instantiate RawSocketClient owners without opening real network sockets.
- No cross-framework comparison or production capacity claim is made by this script.

## Production benchmark matrix

Before publishing capacity or comparative claims, measure:

- initial SSR latency and response bytes under the deployed View compiler and cache profile;
- end-to-end action round-trip p50/p95/p99 through TLS and the production proxy;
- native DOM patch duration, long tasks, focus/selection preservation, and layout shift;
- connected-client and component memory at steady state;
- reconnect storms, acknowledgement expiry, and `outcomeUnknown` reconciliation;
- scheduler queue saturation, timeouts, and cancellation;
- real Redis state, locks, Pub/Sub, failover, and recovery;
- multi-process and multi-node fanout, duplicate rate, ordering, and fencing;
- upload negotiation/finalization and HTTP streaming throughput;
- SDSPA navigation latency, asset reuse, head reconciliation, and accessibility announcements;
- graceful shutdown under active actions, uploads, rooms, and cluster subscriptions.

Use matched hardware, Node version, TLS, compression, state driver, connection count, payloads, security checks, and application behavior. Preserve raw data and exact command lines with every result.

The machine-readable evidence is [`validation/benchmarks.json`](../validation/benchmarks.json).


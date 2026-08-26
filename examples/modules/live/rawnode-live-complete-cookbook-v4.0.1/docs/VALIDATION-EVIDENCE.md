# RawNode Live Cookbook Validation Evidence

## Scope

This evidence applies to `rawnode-live-complete-cookbook` version `4.0.1-cookbook.1`. It validates the self-contained copied RawNode Live v4.0.1 server/browser graphs, recommended package/import-map surfaces, progressive examples, both complete applications, declarations, documentation inventories, asset publication graph, and local benchmark harness.

It does **not** turn source, Node-test, fake-DOM, fake-Redis, or fake-cluster execution into native-browser, real-infrastructure, accessibility, multi-node, or production-capacity certification.

## Executed validation

| Gate | Result |
|---|---:|
| JavaScript syntax files | 664 passed |
| Relative-import files | 226 scanned |
| Relative imports | 276 resolved |
| Active package/import-map aliases | 15 imported |
| TypeScript NodeNext consumer | passed |
| Public server exports inventoried | 51 |
| Public browser exports inventoried | 27 |
| Client-protocol exports inventoried | 8 |
| Provider bindings inventoried | 26 |
| Application helpers inventoried | 4 |
| Browser globals inventoried | 43 |
| Error codes mapped | 134 |
| Lifecycle events mapped | 48 unique / 62 emission sites |
| Live commands mapped | 17 |
| Import-map entries | 122 parsed |
| Required import-map contracts | 9 passed |
| Simulated published browser modules | 45 resolved |
| Handbook sections | 29 present |
| Example/application READMEs | 34 complete |
| Benchmark scenarios | 24 recorded and schema-checked |
| Node tests | 40 |
| Passed | 40 |
| Failed | 0 |
| Skipped | 0 |
| External npm dependencies | 0 |

The exact machine-readable outputs are under [`validation/`](../validation/).

## Active import verification

The consumer check imported these exact recommended surfaces:

```text
#live
#rawnode-live/browser
#rawnode-live-protocol
#ws
#reactivity
#dom
#domx
#directives
#create-cache
#cache-observer
#offline-queue
#persistenceidb
#reactive-live-dom
#reactive/live
#live-testing/LiveTestCase.js
```

The complete preserved Reactive source graph contains historical compatibility and lazy-loader examples. Package-wide relative-import validation therefore excludes that archive and tests the recommended active aliases directly instead of misclassifying every preserved historical path as a current entrypoint.

## API and operations inventories

- [`API-REFERENCE.md`](./API-REFERENCE.md) is checked against `validation/api-inventory.json`.
- [`ERROR-MATRIX.md`](./ERROR-MATRIX.md) is checked against `validation/error-inventory.json`.
- [`EVENTS.md`](./EVENTS.md) is checked against `validation/event-inventory.json`.
- [`COMMANDS.md`](./COMMANDS.md) is checked against `validation/command-inventory.json`.

## Recorded implementation benchmarks

Environment: Node `v22.16.0`, `linux` `x64`, 5 logical CPUs exposed.

| Scenario | Iterations | Duration | Throughput | p50 | p95 | p99 |
|---|---:|---:|---:|---:|---:|---:|
| `initial-server-render` | 1 | 1.980 ms | 505 ops/s | 1.976 ms | 1.976 ms | 1.976 ms |
| `warm-server-render` | 250 | 16.222 ms | 15,411 ops/s | 0.047 ms | 0.101 ms | 0.411 ms |
| `signed-snapshot-create-and-sign` | 10,000 | 115.833 ms | 86,331 ops/s | 0.008 ms | 0.016 ms | 0.039 ms |
| `signed-snapshot-verify` | 10,000 | 73.199 ms | 136,614 ops/s | 0.006 ms | 0.011 ms | 0.016 ms |
| `protocol-normalize` | 100,000 | 47.069 ms | 2,124,535 ops/s | 0.000 ms | 0.001 ms | 0.002 ms |
| `operation-ledger-admit` | 50,000 | 153.212 ms | 326,344 ops/s | 0.002 ms | 0.004 ms | 0.006 ms |
| `action-scheduler-5000` | 5,000 | 39.574 ms | 126,347 ops/s | 19.310 ms | 32.477 ms | 32.789 ms |
| `single-live-action` | 1 | 2.802 ms | 357 ops/s | 2.794 ms | 2.794 ms | 2.794 ms |
| `sequential-live-actions-100` | 100 | 19.173 ms | 5,216 ops/s | 0.151 ms | 0.364 ms | 0.418 ms |
| `concurrent-independent-components-100` | 100 | 12.760 ms | 7,837 ops/s | 9.211 ms | 12.442 ms | 12.456 ms |
| `server-action-batch-32` | 10 | 43.827 ms | 228 batches/s | 3.680 ms | 6.991 ms | 6.991 ms |
| `browser-request-bundler` | 5,000 | 14.520 ms | 344,364 ops/s | — | — | — |
| `stream-append-1000-rows` | 1 | 147.632 ms | 6,774 rows/s | 147.629 ms | 147.629 ms | 147.629 ms |
| `patch-pipeline-orchestration-1000` | 1,000 | 14.170 ms | 70,571 ops/s | 0.012 ms | 0.024 ms | 0.067 ms |
| `component-discovery-1000` | 1 | 2.685 ms | 372 ops/s | 2.684 ms | 2.684 ms | 2.684 ms |
| `safe-browser-command-execution` | 5,000 | 41.565 ms | 120,293 ops/s | 0.006 ms | 0.011 ms | 0.042 ms |
| `memory-state-put-get` | 2,000 | 12.116 ms | 165,070 ops/s | 0.005 ms | 0.008 ms | 0.020 ms |
| `redis-state-put-get-fake` | 1,000 | 6.472 ms | 154,511 ops/s | 0.006 ms | 0.007 ms | 0.018 ms |
| `room-signal-broadcast` | 2,000 | 5.844 ms | 342,253 ops/s | 0.002 ms | 0.004 ms | 0.005 ms |
| `cluster-fanout-fake-pubsub` | 1,000 | 4.714 ms | 212,128 ops/s | 0.004 ms | 0.007 ms | 0.009 ms |
| `resume-token-issue-resolve` | 5,000 | 63.973 ms | 78,158 ops/s | 0.011 ms | 0.018 ms | 0.043 ms |
| `memory-per-mounted-component` | 5,000 | 24.890 ms | 200,887 ops/s | — | — | — |
| `memory-per-shared-transport-owner` | 1,000 | 16.492 ms | 60,636 ops/s | — | — | — |
| `memory-per-unique-transport-record` | 250 | 11.595 ms | 21,561 ops/s | — | — | — |

These are implementation measurements from this machine and run. Fake-DOM, fake-Redis, fake-cluster, and no-network transport scenarios are labeled in `validation/benchmarks.json`. They are not cross-framework results and not production capacity claims.

## Browser and infrastructure boundaries

- Chromium, Firefox, Safari, mobile Safari, and mobile Chrome execution;
- keyboard-only, screen-reader, reduced-motion, zoom, and high-contrast validation;
- IME, `contenteditable`, selection, focus, and scroll stress cases in native browsers;
- multi-hour mount/unmount/navigation/reconnect memory soak;
- real Redis state, lock, Pub/Sub failure, recovery, and cluster fanout;
- real RawMongo, Auth, Access, Session, Validator, and RawNode FS integration;
- multi-process and multi-node ordering, duplicate suppression, fencing, and chaos tests;
- deployment-specific TLS, proxy, origin, timeout, payload, capacity, and graceful-shutdown validation.

Follow [`BROWSER-VALIDATION.md`](./BROWSER-VALIDATION.md), [`BENCHMARKING.md`](./BENCHMARKING.md), and [`PRODUCTION-OPERATIONS.md`](./PRODUCTION-OPERATIONS.md) before making a production certification claim.


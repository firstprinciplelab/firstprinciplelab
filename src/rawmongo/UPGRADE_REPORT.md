# RawMongo Enterprise vNext Upgrade Report

## Result

The uploaded known-good RawMongo source has been upgraded additively rather than rewritten. The release preserves its direct MongoDB wire driver, SDAM topology, sessions/transactions, cursor/change-stream/GridFS surfaces, ORM, migrations, and Data Studio while adding shared enterprise invariants around acknowledgement, retries, memory, model identity, deployment safety, observability, and framework integration.

## Implemented areas

### Wire and resource safety

- complete-frame inbound reservations prevent high-water deadlock;
- fragmented reader CRC-32C verification;
- strict `OP_MSG` required-flag, section, identifier, and sequence limits;
- RawBSON segmented/leased large-sequence path with contiguous fallback;
- client/pool/connection hierarchical byte admission;
- bounded in-flight, wait, and outbound queues;
- duplicate contiguous CRC work removed after benchmark detection.

### Execution correctness

- canonical command descriptors;
- validated operation/delivery lifecycle;
- hard acknowledged/post-ack boundary;
- post-commit cache/codec/observer errors retain `committed: true`;
- committed transaction state becomes authoritative before callbacks;
- session events are emitted once;
- connect/close and cursor operations share active lifecycle promises;
- cursor concurrency, prefetch, idle cleanup, and callable `isClosed()` contracts.

### ORM and application consistency

- immutable compiled `ModelDefinition`;
- structural `QueryAst` with protected security predicates;
- fluent conflict-validating `WritePlan`;
- canonical tenant/version/discriminator/soft-delete identity planner;
- request-scoped relation batching and evidence-backed N+1 diagnostics;
- transaction-aware query-cache invalidation;
- bounded Unit of Work;
- fenced transactional outbox;
- purpose-separated tamper-evident audit chain/ledger;
- optional field protection and tenant-separated blind indexes;
- application-scoped named connection manager;
- deterministic model-aware TypeScript declaration generation.

### Deployment and operations

- signed/diffable schema manifests;
- deployment schema compatibility barriers;
- durable online migration phases;
- adaptive checkpointed/fenced backfills;
- structural explain-plan analysis;
- evidence-aware migration safety classification;
- cardinality-bounded metrics;
- bounded redacted flight recorder;
- first-party traces and layered health;
- enterprise console control plane;
- additive control-plane migration and production rollout documentation.

## Validation evidence

```text
JavaScript/ESM files checked:     231
External runtime dependencies:   0
Public entrypoints checked:       7
Baseline root exports preserved: 237 / 237
Additive root exports:            66
Tests discovered:                 51
Offline tests passed:             49
Tests failed:                     0
Live integration tests skipped:   2
```

The skipped tests require `RAWMONGO_INTEGRATION_URI`. They cover production-profile CRUD, a response larger than the configured inbound high-water mark, deep health, and transaction behavior when the topology supports transactions. No live MongoDB server was available in the build environment, so those checks were authored but not represented as executed.

## Microbenchmark evidence

Current and baseline contiguous checksum-enabled `OP_MSG` encode/decode were measured in separate fresh Node processes to avoid shared JIT/codec warming. Three final rounds of 20,000 iterations produced:

| Round | Hardened vs baseline |
|---|---:|
| 1 | -4.74% |
| 2 | +3.59% |
| 3 | +2.55% |
| **Median** | **+2.55%** |

This establishes microbenchmark parity for the measured in-process message shape. It is not an end-to-end MongoDB throughput claim.

## Compatibility posture

- No existing root export was removed.
- Global model/client behavior remains available in `compat` mode.
- Enterprise and production profiles default toward application-scoped connections.
- Strict policies are opt-in and configuration controlled.
- The overlay performs no deletes.
- The installer verifies payload hashes, detects locally modified baseline files, writes atomically, and backs up replaced files.

## Required production follow-through

Before production activation:

1. apply the overlay to a clean branch and review conflicts;
2. run the application’s existing RawMongo integration suite;
3. execute the included live tests against a disposable/dedicated MongoDB deployment;
4. run the additive control-plane migration;
5. stage `compat → enterprise → production → strict` rather than switching every policy simultaneously;
6. configure independent audit and field-protection secrets before requiring those services;
7. baseline real workload latency, external Buffer memory, pool waits, and MongoDB execution plans.

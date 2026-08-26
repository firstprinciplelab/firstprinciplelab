# RawMongo Enterprise vNext Changelog

## Added

- operation execution ledger and post-acknowledgement coordinator;
- canonical command descriptor registry;
- hierarchical client/pool/connection byte budgets;
- bounded deque and waiter primitives;
- frame-aware inbound admission and in-flight request ceilings;
- live reader CRC-32C verification and strict OP_MSG validation;
- RawBSON segmented/leased large-message path;
- explicit client/pool/connection/cursor lifecycle guards;
- cursor serialization, bounded prefetch, and idle cleanup;
- compiled `ModelDefinition`, `QueryAst`, `WritePlan`, specifications, and relation batching;
- centralized tenant/version/discriminator identity filters;
- application-scoped named `RawMongoManager`;
- field protection and tenant-separated blind indexes;
- bounded Unit of Work, fenced outbox, and transaction-aware cache invalidation;
- tamper-evident transactional audit ledger;
- schema manifests, deployment compatibility barriers, online migrations, and durable backfills;
- structural explain-plan and evidence-based migration analysis;
- cardinality-bounded metrics, tracing, flight recorder, and layered health;
- deterministic model-aware TypeScript generation;
- enterprise console commands and control-plane migration;
- release, compatibility, fault-injection, declaration, and optional live-integration gates.

## Corrected

- acknowledged writes can no longer be retried because post-processing failed;
- committed transactions can no longer be reported as uncommitted because a callback failed;
- duplicate session lifecycle events are removed;
- cursor `isClosed()` method is no longer shadowed by instance state;
- incomplete large incoming frames no longer deadlock at the high-water mark;
- chunked socket CRC verification is enforced;
- contiguous CRC is no longer calculated twice;
- model delete/restore/update operations share tenant/version identity policy;
- metric overflow cannot allocate beyond the configured cardinality ceiling;
- outbox `maxItems` remains hard under concurrent workers;
- model-definition fingerprints exclude compilation timestamps.

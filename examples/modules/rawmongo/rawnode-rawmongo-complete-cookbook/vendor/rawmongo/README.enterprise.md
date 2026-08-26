# RawMongo Enterprise vNext

RawMongo Enterprise vNext is an additive hardening and architecture upgrade for the uploaded known-good RawMongo source. It preserves the existing public API while introducing a shared execution kernel, bounded resource admission, safer transaction and retry boundaries, compiled ORM metadata, an online migration control plane, first-party observability, and framework-scoped connection management.

## Compatibility contract

- Existing root exports are retained.
- Existing `MongoClient`, `Db`, `Collection`, cursor, session, GridFS, model, query-builder, migration, schema, and Studio APIs remain available.
- Compatibility profile behavior remains the fallback contract.
- Enterprise behavior is additive and profile/configuration controlled.
- No external runtime dependencies were added.
- RawBSON remains the wire/BSON implementation behind `#bson`.

## Core enterprise additions

### Correct execution boundaries

Every operation can carry one operation record with a validated lifecycle, delivery state, retry history, selected server, connection, and post-acknowledgement outcome. Database execution and post-acknowledgement work are separate phases: an acknowledged write is never re-executed because cache invalidation, result codecs, tracing, or observers failed afterward.

### Frame-aware wire transport

The connection layer reserves complete incoming MongoDB frames before pausing a socket. A frame larger than the ordinary inbound high-water mark can finish arriving without deadlocking flow control. Reader-based `OP_MSG` parsing verifies CRC-32C on fragmented input, rejects unsafe sequence identifiers and unknown required flags in hardened profiles, and supports RawBSON segmented output for large sequences.

### Hierarchical memory admission

Byte budgets can be enforced at client, pool/server, connection, and operation levels. Reservations are explicit, idempotently released, observable, and checked during shutdown.

### Compiled ORM contract

`ModelDefinition` compiles model metadata into a stable immutable source of truth for persistence, tenancy, scopes, relations, indexes, Studio, generated declarations, and fingerprints. `QueryAst` structurally separates security predicates from application predicates. `WritePlan` validates atomic update paths before I/O.

### Enterprise consistency

RawMongo now includes:

- tenant/version/discriminator-aware model identity planning;
- transaction-aware query-cache invalidation;
- bounded Unit of Work capacity;
- fenced transactional outbox dispatch;
- purpose-separated tamper-evident audit chains;
- optional field protection with randomized encryption and blind indexes;
- deployment schema compatibility barriers;
- durable online migration and backfill state machines.

### Operations and diagnostics

New console surfaces include:

```text
mongo:health
mongo:audit:verify
mongo:outbox:status
mongo:connections
mongo:metrics
mongo:flight
mongo:traces
mongo:resources
mongo:descriptors
mongo:types
```

The existing doctor, migration, schema, and generation commands remain available.

## Public enterprise imports

```js
import MongoClient, {
  CommandDescriptorRegistry,
  DestructiveIntent,
  FieldProtector,
  ModelDefinition,
  OperationExecutionRecord,
  OutboxDispatcher,
  QueryAst,
  RawMongoAuditChain,
  RawMongoAuditLedger,
  RawMongoFlightRecorder,
  RawMongoManager,
  RawMongoResourceBudgets,
  RawMongoTracer,
  RawMongoTypeGenerator,
  ResourceBudget,
  SchemaManifest,
  UnitOfWork,
  WritePlan,
} from './index.js';
```

## Production profile example

```js
const client = new MongoClient(process.env.MONGO_URI, {
  profile: 'production',
  globalModelBinding: false,
  segmentedWire: true,
  verifyChecksum: true,
  strictFlags: true,
  clientMemoryLimitBytes: 1024 * 1024 * 1024,
  poolMemoryLimitBytes: 256 * 1024 * 1024,
  postCommitPolicy: 'propagate',
  destructiveIntentPolicy: 'audit',
  tracingEnabled: true,
  flightRecorderEnabled: true,
});

await client.connect();
```

## Validation status

The release artifact includes syntax, zero-dependency, public-export, compatibility, declaration, invariant, protocol-fault, ORM, migration, observability, provider, and control-plane tests. A real MongoDB integration suite is included but requires `RAWMONGO_INTEGRATION_URI`; it was not executed in the artifact-building environment.

See:

- `docs/RAWMONGO_ENTERPRISE_ARCHITECTURE.md`
- `docs/RAWMONGO_ENTERPRISE_CONFIGURATION.md`
- `docs/RAWMONGO_UPGRADE_AND_ROLLOUT.md`
- `docs/RAWMONGO_TESTING_AND_BENCHMARKING.md`

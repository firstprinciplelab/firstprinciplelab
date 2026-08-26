---
id: "rawmongo-internals-cursor-state-machine"
title: "Cursor State Machine"
description: "Study Cursor State Machine as internal architecture rather than an ordinary public application contract."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "internals"
group: "internals"
pageType: "internal"
layer: "internal"
stability: "internal"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/orm"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Cursor State Machine

Study Cursor State Machine as internal architecture rather than an ordinary public application contract.

> **Book:** Internal Architecture  
> **Section:** Internal Architecture  
> **Layer:** implementation architecture  
> **Page type:** `internal`  
> **Stability:** `internal`

## What it is

Internal architecture pages explain implementation structure, state machines, compilers, and control planes. They are not promises that application code may import private files; public entrypoints remain the compatibility boundary.

Within that architecture, **Cursor State Machine** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this only to understand or maintain RawMongo internals. Application code should continue importing public entrypoints.

Use this page when the application or operator needs to make a deliberate decision about cursor state machine. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { AbstractCursor, Admin, AggregationCursor, AuditTrail, AuthMechanismRegistry, Binary } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `index.js` and is included to show the current contract shape without inventing an API.

````js
export { DestructiveIntent, assertDestructiveIntent, isEmptyMongoFilter } from './operations/destructive-intent.js';
export { OperationPhase, OperationExecutionRecord } from './core/operation-state.js';
export { CommandDescriptor, CommandDescriptorRegistry, registerBuiltInCommandDescriptors, defaultCommandDescriptors } from './core/command-descriptor.js';
export { ResourceReservation, ResourceBudget, RawMongoResourceBudgets } from './core/resource-budget.js';
export { BoundedDeque } from './core/bounded-deque.js';
export { WaitQueue } from './core/wait-queue.js';
export { StateMachine, RawMongoStateTransitionError } from './core/state-machine.js';
export { EXECUTION_OPTION_KEYS, pickExecutionOptions, stripExecutionOptions } from './operations/options.js';
export { kOperationMetadata, attachOperationMetadata, getOperationMetadata } from './operations/metadata.js';
export {
  normalizeBulkOperations,
  planBulkWrite,
  createBulkWriteResult,
  executeBulkPlan,
  finalizeBulkWriteResult,
  assertReplacementDocument,
} from './operations/bulk.js';
export {
  isAcknowledgedWrite,
  attachRawWriteResult,
  assertWriteResult,
  normalizeWriteResult,
  normalizeInsertOneResult,
  normalizeInsertManyResult,
  normalizeUpdateResult,
  normalizeDeleteResult,
} from './results/write_result.js';
export * from './topology/index.js';
export {
  RetryBudget,
  sleep as retrySleep,
  isRetryableMongoError,
  shouldRetryCommand,
} from './retry.js';

// ---------------------------------------------------------------------------
// Fluent ORM and enterprise persistence patterns
// ---------------------------------------------------------------------------
export { Model } from './orm/model.js';
export { Mongo } from './orm/mongo.js';
export { QueryBuilder } from './orm/builder.js';
export { ModelDefinition, compileModelDefinition } from './orm/model-definition.js';
export { ModelIdentityPlanner, buildModelIdentityFilter } from './orm/identity-planner.js';
export { QueryAst, QuerySpecification, defineSpecification } from './orm/query-ast.js';
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`, `ConnectionPool`, `Db`, `Deadline`, `Decimal128`.

The internal file boundaries may change while the public entrypoint remains stable. Treat class names, helper functions, state fields, and file locations here as maintainer information unless they are also exported publicly.

## Correctness guarantees

- Public entrypoint and cleanup contracts remain explicit.
- Topology capabilities are verified rather than inferred from profile names.
- Queues, byte buffers, registries, cursors, and background work remain bounded in production profiles.

## Failure and delivery semantics

Reads, metadata operations, and local compilation can still fail because of cancellation, deadlines, selection, checkout, network, server, decode, validation, configuration, or policy errors. Preserve the RawMongo error code, phase, topology evidence, and cause when translating errors at an application boundary.

## Production considerations

- Set explicit deadlines and propagate `AbortSignal` where the public API accepts it.
- Bound pool, queue, in-flight request, message, cursor, cache, registry, and diagnostic capacities.
- Redact credentials, URIs, commands, protected fields, and tenant-sensitive values before logs or diagnostics leave the process.
- Keep discovery, manifest compilation, source scanning, and file I/O out of request hot paths.
- Close owned clients, sessions, cursors, streams, workers, Studio servers, and change streams during graceful teardown.

## Source-derived operational names

- **Errors:** `RAWMONGO_CLIENT_CLOSED`, `RAWMONGO_IMMUTABLE_FIELD`
- **Events:** `credentialsRotated`, `observerError`, `tlsContextRotated`, `topologyError`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:operations/executor.js` | `OperationExecutor` | `a388feab85b8` |
| `rawmongo:driver/mongo_client.js` | `MongoClient` | `0223323dbdc0` |
| `rawmongo:orm/model.js` | `Model` | `0159a1ed5726` |

## Related pages

- [Post-Acknowledgement Coordinator](/docs/1.x/rawmongo/internals/post-acknowledgement-coordinator)
- [Session and Transaction State](/docs/1.x/rawmongo/internals/session-and-transaction-state)

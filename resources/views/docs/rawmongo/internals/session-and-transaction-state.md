---
id: "rawmongo-internals-session-and-transaction-state"
title: "Session and Transaction State"
description: "Study Session and Transaction State as internal architecture rather than an ordinary public application contract."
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
# Session and Transaction State

Study Session and Transaction State as internal architecture rather than an ordinary public application contract.

> **Book:** Internal Architecture  
> **Section:** Internal Architecture  
> **Layer:** implementation architecture  
> **Page type:** `internal`  
> **Stability:** `internal`

## What it is

Internal architecture pages explain implementation structure, state machines, compilers, and control planes. They are not promises that application code may import private files; public entrypoints remain the compatibility boundary.

Within that architecture, **Session and Transaction State** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this only to understand or maintain RawMongo internals. Application code should continue importing public entrypoints.

Use this page when the application or operator needs to make a deliberate decision about session and transaction state. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
export { MongoClient } from './driver/mongo_client.js';
export { Db } from './driver/db.js';
export { Collection } from './driver/collection.js';
export { Admin } from './driver/admin.js';
export { AbstractCursor, FindCursor, AggregationCursor } from './driver/cursor.js';
export { ChangeStream } from './driver/change_stream.js';
export { ClientSession, TRANSACTION_STATES } from './driver/session.js';

// Wire, connection, URI, operation, and topology primitives.
export { WireProtocol, OP_MSG, OP_MSG_FLAGS, isIovec } from './core/protocol.js';
export { crc32c } from './core/crc32c.js';
export { ScramSHA256, ScramSHA1, MongoX509Auth, PlainAuth, AuthMechanismRegistry, defaultAuthMechanisms, createAuthMechanism, authenticateConnection, escapeScramUsername, normalizeAuthMechanism } from './core/auth.js';
export { Connection, ConnectionPool } from './core/pool.js';
export { MongoTlsPolicy, createMongoTlsPolicy } from './core/tls-policy.js';
export { Deadline, abortableSleep } from './core/deadline.js';
export {
  parseMongoUri,
  resolveMongoUri,
  MongoUri,
} from './core/uri.js';
export {
  createOperationContext,
  classifyCommand,
  commandName as operationCommandName,
} from './core/operation-context.js';
export { ServerSession, ServerSessionPool } from './core/session-pool.js';
export { OperationContext } from './operation/context.js';
export { DeliveryState, writeWasAttempted, withDelivery } from './operation/delivery.js';
export { OperationExecutor } from './operations/executor.js';
export { PostAcknowledgementCoordinator } from './operations/post-ack.js';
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
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`, `ConnectionPool`, `Db`, `Deadline`, `Decimal128`.

The internal file boundaries may change while the public entrypoint remains stable. Treat class names, helper functions, state fields, and file locations here as maintainer information unless they are also exported publicly.

## Correctness guarantees

- A database acknowledgement is authoritative and may not be replayed because later cache, codec, observer, tracing, or callback work failed.
- One operation should consume one absolute deadline and one retry budget across selection, checkout, delivery, server wait, and retry backoff.
- Retry decisions must consult command classification and delivery state, not only an error message.

## Failure and delivery semantics

| State | Meaning for application recovery |
| --- | --- |
| `notAdmitted` | RawMongo did not admit the operation to the connection write path. |
| `queued` | The operation entered an outbound queue but was not yet confirmed written. |
| `written` | Bytes were written to the transport; server execution may still be unknown. |
| `possiblyExecuted` | RawMongo has evidence that execution may have occurred. |
| `serverRejected` | MongoDB returned a rejection rather than an acknowledgement. |
| `acknowledged` | MongoDB acknowledged the operation; the database command must not be replayed because later application work failed. |
| `outcomeUnknown` | RawMongo cannot determine the final database outcome; recovery requires idempotency or reconciliation. |

For `possiblyExecuted` or `outcomeUnknown`, recover through idempotency, reconciliation, a durable operation record, or a domain-specific lookup. Do not translate uncertainty into an automatic duplicate write.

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

- [Cursor State Machine](/docs/1.x/rawmongo/internals/cursor-state-machine)
- [Model Definition Compiler](/docs/1.x/rawmongo/internals/model-definition-compiler)

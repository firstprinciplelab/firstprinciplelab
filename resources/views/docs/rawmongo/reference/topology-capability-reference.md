---
id: "rawmongo-reference-topology-capability-reference"
title: "Topology Capability Reference"
description: "Reference the source-derived RawMongo contracts for Topology Capability Reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "reference"
group: "reference"
pageType: "reference"
layer: "reference"
stability: "generated"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Topology Capability Reference

Reference the source-derived RawMongo contracts for Topology Capability Reference.

> **Book:** Generated Reference  
> **Section:** Generated Reference  
> **Layer:** generated source reference  
> **Page type:** `reference`  
> **Stability:** `generated`

## What it is

Reference pages are source-derived. Exact imports, exports, commands, environment variables, errors, events, metrics, and compatibility notes are generated from the uploaded implementation to minimize documentation drift.

Within that architecture, **Topology Capability Reference** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page for exact source-derived names and shapes. Behavioral guarantees are linked to the corresponding handbook pages.

Use this page when the application or operator needs to make a deliberate decision about topology capability reference. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DELIVERY_STATES, RawMongoAbortError, RawMongoAuthenticationError, RawMongoBackpressureError, RawMongoCacheInvalidationError, RawMongoChangeStreamError } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `errors.js` and is included to show the current contract shape without inventing an API.

````js
name: this.name, message: this.message, code: this.code, mongoCode: this.mongoCode, codeName: this.codeName,
      labels: this.labels.slice(), retryable: this.retryable, commandName: this.commandName, dbName: this.dbName,
      collectionName: this.collectionName, requestId: this.requestId, wireRequestId: this.wireRequestId,
      operationId: this.operationId, correlationId: this.correlationId, traceId: this.traceId, spanId: this.spanId,
      tenantId: this.tenantId, status: this.status, phase: this.phase, delivery: this.delivery, committed: this.committed,
      postCommit: this.postCommit, remediation: this.remediation, server: this.server,
      topologyVersion: this.topologyVersion, retryHistory: this.retryHistory.slice(), details: this.details,
    };
  }
}

export class RawMongoConfigurationError extends RawMongoError {
  constructor(message = 'RawMongo configuration error', options = {}) { super(message, { code: 'RAWMONGO_CONFIGURATION_ERROR', retryable: false, ...options }); }
}
export class RawMongoProtocolError extends RawMongoError {
  constructor(message = 'MongoDB wire protocol error', options = {}) { super(message, { code: 'RAWMONGO_PROTOCOL_ERROR', retryable: false, phase: 'protocol', ...options }); }
}
export class RawMongoNetworkError extends RawMongoError {
  constructor(message = 'MongoDB network error', options = {}) { super(message, { code: 'RAWMONGO_NETWORK_ERROR', retryable: true, ...options }); }
}
export class RawMongoConnectionError extends RawMongoNetworkError {
  constructor(message = 'MongoDB connection error', options = {}) { super(message, { code: 'RAWMONGO_CONNECTION_ERROR', phase: options.phase || 'connect', ...options }); }
}
export class RawMongoAuthenticationError extends RawMongoConnectionError {
  constructor(message = 'MongoDB authentication failed', options = {}) { super(message, { code: 'RAWMONGO_AUTHENTICATION_ERROR', retryable: false, phase: 'authentication', ...options }); }
}
export class RawMongoTimeoutError extends RawMongoError {
  constructor(message = 'MongoDB operation timed out', options = {}) { super(message, { code: 'RAWMONGO_TIMEOUT', retryable: options.retryable !== false, ...options }); }
}
export class RawMongoAbortError extends RawMongoTimeoutError {
  constructor(message = 'MongoDB operation aborted', options = {}) { super(message, { code: 'RAWMONGO_ABORTED', retryable: false, ...options }); }
}
export class RawMongoPoolTimeoutError extends RawMongoTimeoutError {
  constructor(message = 'Connection pool wait queue timeout', options = {}) { super(message, { code: 'RAWMONGO_POOL_TIMEOUT', phase: 'poolCheckout', delivery: 'notAdmitted', ...options }); }
}
export class RawMongoPoolClosedError extends RawMongoError {
  constructor(message = 'Connection pool is closed', options = {}) { super(message, { code: 'RAWMONGO_POOL_CLOSED', retryable: false, phase: 'poolCheckout', delivery: 'notAdmitted', ...options }); }
}
export class RawMongoBackpressureError extends RawMongoError {
  constructor(message = 'MongoDB outbound admission queue is full', options = {}) { super(message, { code: 'RAWMONGO_BACKPRESSURE', retryable: true, phase: 'admission', delivery: 'notAdmitted', ...options }); }
}
export class RawMongoCommandError extends RawMongoError {
  constructor(message = 'MongoDB command failed', options = {}) { super(message, { code: 'RAWMONGO_COMMAND_ERROR', ...options }); }
}
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `DELIVERY_STATES`, `RawMongoAbortError`, `RawMongoAuthenticationError`, `RawMongoBackpressureError`, `RawMongoCacheInvalidationError`, `RawMongoChangeStreamError`, `RawMongoCommandError`, `RawMongoConcurrencyError`, `RawMongoConfigurationError`, `RawMongoConnectionError`, `RawMongoCursorError`, `RawMongoDuplicateKeyError`, `RawMongoError`, `RawMongoIdentityConflictError`, `RawMongoMigrationError`, `RawMongoNetworkError`, `RawMongoObserverError`, `RawMongoOutcomeUnknownError`.

This reference page is regenerated from source. When a name is absent from the detected export set, the documentation must not present it as a public API.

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

- **Errors:** `RAWMONGO_ABORTED`, `RAWMONGO_AUTHENTICATION_ERROR`, `RAWMONGO_BACKPRESSURE`, `RAWMONGO_CACHE_INVALIDATION_ERROR`, `RAWMONGO_CHANGE_STREAM_ERROR`, `RAWMONGO_COMMAND_ERROR`, `RAWMONGO_CONCURRENCY_CONFLICT`, `RAWMONGO_CONFIGURATION_ERROR`, `RAWMONGO_CONNECTION_ERROR`, `RAWMONGO_CURSOR_ERROR`, `RAWMONGO_DUPLICATE_KEY`, `RAWMONGO_ERROR`, `RAWMONGO_IDENTITY_CONFLICT`, `RAWMONGO_MIGRATION_ERROR`, `RAWMONGO_NETWORK_ERROR`, `RAWMONGO_OBSERVER_ERROR`, `RAWMONGO_OUTCOME_UNKNOWN`, `RAWMONGO_POOL_CLOSED`, `RAWMONGO_POOL_TIMEOUT`, `RAWMONGO_POST_COMMIT_AGGREGATE_ERROR`, `RAWMONGO_POST_COMMIT_ERROR`, `RAWMONGO_POST_DELIVERY_ERROR`, `RAWMONGO_PROTOCOL_ERROR`, `RAWMONGO_QUERY_PLAN_ERROR`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:errors.js` | `DELIVERY_STATES`, `RawMongoAbortError`, `RawMongoAuthenticationError`, `RawMongoBackpressureError`, `RawMongoCacheInvalidationError`, `RawMongoChangeStreamError`, `RawMongoCommandError`, `RawMongoConcurrencyError` | `0ca273d4d89b` |
| `rawmongo:compat/manifest.js` | `captureRawMongoSurface`, `compareRawMongoSurface` | `1e0a044357dd` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:public/core.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuthMechanismRegistry`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection` | `d9a5ec8b1659` |

## Related pages

- [Delivery State Reference](/docs/1.x/rawmongo/reference/delivery-state-reference)
- [Compatibility and Deprecation Reference](/docs/1.x/rawmongo/reference/compatibility-and-deprecation-reference)

---
id: "rawmongo-reference-delivery-state-reference"
title: "Delivery State Reference"
description: "Reference the source-derived RawMongo contracts for Delivery State Reference."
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
# Delivery State Reference

Reference the source-derived RawMongo contracts for Delivery State Reference.

> **Book:** Generated Reference  
> **Section:** Generated Reference  
> **Layer:** generated source reference  
> **Page type:** `reference`  
> **Stability:** `generated`

## What it is

Reference pages are source-derived. Exact imports, exports, commands, environment variables, errors, events, metrics, and compatibility notes are generated from the uploaded implementation to minimize documentation drift.

Within that architecture, **Delivery State Reference** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page for exact source-derived names and shapes. Behavioral guarantees are linked to the corresponding handbook pages.

Use this page when the application or operator needs to make a deliberate decision about delivery state reference. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
code: 'RAWMONGO_POST_DELIVERY_ERROR',
      retryable: false,
      phase: 'postAck',
      delivery: options.delivery || 'possiblyExecuted',
      committed: false,
      postCommit: false,
      remediation: 'Inspect the delivery state and retry only the failed local action; never repeat an outcome-sensitive database command automatically.',
      ...options,
    });
    this.result = options.result ?? null;
    this.outcomeUnknown = options.outcomeUnknown !== false;
  }
}

export class RawMongoOutcomeUnknownError extends RawMongoPostDeliveryError {
  constructor(message = 'MongoDB command outcome is unknown', options = {}) {
    super(message, { code: 'RAWMONGO_OUTCOME_UNKNOWN', delivery: 'outcomeUnknown', ...options });
  }
}

export class RawMongoPostCommitError extends RawMongoError {
  constructor(message = 'RawMongo post-commit processing failed', options = {}) {
    super(message, {
      code: 'RAWMONGO_POST_COMMIT_ERROR',
      retryable: false,
      phase: 'postAck',
      delivery: 'acknowledged',
      committed: true,
      postCommit: true,
      remediation: 'Retry only the failed post-commit action; never execute the database command again.',
      ...options,
    });
    this.failures = copyArray(options.failures);
    this.result = options.result ?? null;
  }
}
export class RawMongoCacheInvalidationError extends RawMongoPostCommitError {
  constructor(message = 'RawMongo cache invalidation failed after commit', options = {}) {
    super(message, { code: 'RAWMONGO_CACHE_INVALIDATION_ERROR', ...options });
  }
}
export class RawMongoResultCodecError extends RawMongoPostCommitError {
  constructor(message = 'RawMongo result codec failed after commit', options = {}) {
    super(message, { code: 'RAWMONGO_RESULT_CODEC_ERROR', ...options });
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `DELIVERY_STATES`, `RawMongoAbortError`, `RawMongoAuthenticationError`, `RawMongoBackpressureError`, `RawMongoCacheInvalidationError`, `RawMongoChangeStreamError`, `RawMongoCommandError`, `RawMongoConcurrencyError`, `RawMongoConfigurationError`, `RawMongoConnectionError`, `RawMongoCursorError`, `RawMongoDuplicateKeyError`, `RawMongoError`, `RawMongoIdentityConflictError`, `RawMongoMigrationError`, `RawMongoNetworkError`, `RawMongoObserverError`, `RawMongoOutcomeUnknownError`.

This reference page is regenerated from source. When a name is absent from the detected export set, the documentation must not present it as a public API.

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

- [Error Code Reference](/docs/1.x/rawmongo/reference/error-code-reference)
- [Topology Capability Reference](/docs/1.x/rawmongo/reference/topology-capability-reference)

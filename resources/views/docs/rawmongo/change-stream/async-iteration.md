---
id: "rawmongo-change-stream-async-iteration"
title: "Async Iteration"
description: "Async Iteration module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "driver"
group: "change-stream"
pageType: "module"
layer: "driver"
stability: "public"
contentStatus: published
topology: ["replica-set", "sharded"]
capabilities: ["change-streams"]
imports: ["#rawmongo", "#rawmongo/migrations"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Async Iteration

Async Iteration module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** Change Stream  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Async Iteration** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about async iteration. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `replica-set`, `sharded`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: `change-streams`

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { ChangeStream, isResumableChangeStreamError, RawMongoAuditVerifyCommand, RawMongoCommand, RawMongoConnectionsCommand, RawMongoConsoleServiceProvider } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `driver/change_stream.js` and is included to show the current contract shape without inventing an API.

````js
}

/**
 * Durable, resumable MongoDB change stream.
 *
 * Compatibility is preserved for `cursor`, `isClosed`, `resumeToken`, `next()`,
 * `hasNext()`, event-emitter consumption, and async iteration. New behavior is
 * additive: bounded automatic resume, `tryNext()`, checkpoint stores, resume
 * token events, deterministic disposal, and postBatchResumeToken handling.
 */
export class ChangeStream extends EventEmitter {
  constructor(parent, pipeline = [], options = {}) {
    super();
    this.parent = parent;
    this.pipeline = Array.isArray(pipeline) ? deepClone(pipeline) : [];
    this.options = { ...(options || {}) };
    this.cursor = null;
    this.isClosed = false;
    this.resumeToken = cloneToken(options.resumeAfter || options.startAfter || null);
    this.startAfter = cloneToken(options.startAfter || null);
    this.startAtOperationTime = options.startAtOperationTime || null;
    this._initialResumeAfter = cloneToken(options.resumeAfter || null);
    this._checkpoint = checkpointAdapter(options.checkpointStore);
    this._checkpointKey = String(options.checkpointKey || this._defaultCheckpointKey());
    this._checkpointLoaded = false;
    this._streamPromise = null;
    this._initPromise = null;
    this._closePromise = null;
    this._resumePromise = null;
    this._resumeAttempts = 0;
    this._maxResumeAttempts = Math.max(0, Number(options.maxResumeAttempts ?? options.resumeAttempts ?? this._client()?.options?.changeStreamMaxResumeAttempts ?? 1) | 0);
    this._resumeDelayMS = Math.max(0, Number(options.resumeDelayMS ?? 25) || 0);
    this._lastError = null;
    this._invalidated = false;
    this._invalidatedToken = null;
    this._deadline = Deadline.from(options, options.timeoutMS || this._client()?.options?.timeoutMS || 0);
    this._consumeChain = Promise.resolve();
    this._consuming = false;

    this.on('newListener', (event) => {
      if (event === 'change' && !this.isClosed && !this._streamPromise) {
        queueMicrotask(() => {
          if (this.listenerCount('change') > 0 && !this._streamPromise && !this.isClosed) {
            this._streamPromise = this._streamEvents().finally(() => { this._streamPromise = null; });
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `ChangeStream`, `isResumableChangeStreamError`, `RawMongoAuditVerifyCommand`, `RawMongoCommand`, `RawMongoConnectionsCommand`, `RawMongoConsoleServiceProvider`, `RawMongoDescriptorsCommand`, `RawMongoFlightCommand`, `RawMongoHealthCommand`, `RawMongoMakeMigrationCommand`, `RawMongoMakeSchemaCommand`, `RawMongoMetricsCommand`, `RawMongoMigrateCommand`, `RawMongoMigrationStatusCommand`, `RawMongoMigrationValidateCommand`, `RawMongoOutboxStatusCommand`, `RawMongoRefreshCommand`, `RawMongoResourcesCommand`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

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
- Relevant source-read environment keys: `MONGO_SCHEMA_PATH`.

## Source-derived operational names

- **Errors:** `RAWMONGO_AUDIT_LEDGER_REQUIRED`, `RAWMONGO_CLIENT_REQUIRED`, `RAWMONGO_MIGRATION_NAME_REQUIRED`, `RAWMONGO_SCHEMA_COLLECTION_REQUIRED`, `RAWMONGO_SCHEMA_DEFINITION_REQUIRED`, `RAWMONGO_SCHEMA_DESTRUCTIVE_FLAG_REQUIRED`, `RAWMONGO_SCHEMA_FORCE_REQUIRED`, `RAWMONGO_SCHEMA_NAME_REQUIRED`, `RAWMONGO_SCHEMA_PLAN_STRICT_FAILED`, `RAWMONGO_SCHEMA_RECREATE_REQUIRED`, `RAWMONGO_SCHEMA_REFERENCE_REQUIRED`, `RAWMONGO_SCHEMA_UNSUPPORTED_CHANGE`, `RAWMONGO_TYPE_MODELS_REQUIRED`
- **Events:** `change`, `checkpointError`, `close`, `error`, `init`, `invalidate`, `resume`, `resumeAttempt`, `resumeTokenChanged`, `streamError`
- **Commands:** `mongo:connections`, `mongo:descriptors`, `mongo:resources`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/change_stream.js` | `ChangeStream`, `isResumableChangeStreamError` | `34c7cb632d72` |
| `rawmongo:cli/commands.js` | `RawMongoAuditVerifyCommand`, `RawMongoCommand`, `RawMongoConnectionsCommand`, `RawMongoConsoleServiceProvider`, `RawMongoDescriptorsCommand`, `RawMongoFlightCommand`, `RawMongoHealthCommand`, `RawMongoMakeMigrationCommand` | `db240d551c68` |
| `rawmongo:schema/index.js` | `RawMongoSchemaDefinition`, `SchemaLoader`, `SchemaSynchronizer`, `applyCollectionOptions` | `d5e1e65e1df5` |
| `rawmongo:schema/SchemaSynchronizer.js` | `SchemaSynchronizer` | `4da496eb3534` |

## Related pages

- [Checkpoint Persistence](/docs/1.x/rawmongo/change-stream/checkpoint-persistence)
- [Cancellation and Close](/docs/1.x/rawmongo/change-stream/cancellation-and-close)

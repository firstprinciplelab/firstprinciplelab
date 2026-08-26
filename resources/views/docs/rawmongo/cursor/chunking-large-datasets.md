---
id: "rawmongo-cursor-chunking-large-datasets"
title: "Chunking Large Datasets"
description: "Chunking Large Datasets module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "driver"
group: "cursor"
pageType: "module"
layer: "driver"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Chunking Large Datasets

Chunking Large Datasets module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** Cursor  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Chunking Large Datasets** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about chunking large datasets. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { AbstractCursor, AggregationCursor, CURSOR_STATES, FindCursor, Deadline, abortableSleep } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `driver/cursor.js` and is included to show the current contract shape without inventing an API.

````js
if (this._closed) throw new RawMongoCursorError('Cursor is closed');
    this.executed = true;
    this._state = CURSOR_STATES.INITIALIZING;
    const { dbName } = splitNamespace(this.namespace);
    let command = this.initCommand;
    if (this instanceof FindCursor) command = this._buildFindCommand();
    else if (this instanceof AggregationCursor) command = this._buildAggCommand();
    try {
      this._deadline.throwIfExpired('cursorInitialize');
      const response = await this.client.executeCommand(dbName, command, { ...pickExecutionOptions(this.options), ...this.options, deadline: this._deadline, signal: this._deadline.signal, lazyDocuments: true, server: this._ownerServer });
      const cursor = response?.cursor;
      if (!cursor) throw new RawMongoCursorError('MongoDB cursor response is missing cursor data.', { details: response });
      this.id = cursor.id;
      this._documents = cursor.firstBatch || [];
      this._assertBatchBudget(this._documents, 'cursorInitialize');
      this._batchIndex = 0;
      this.postBatchResumeToken = cursor.postBatchResumeToken || null;
      const metadata = getOperationMetadata(response);
      if (metadata?.server) this._ownerServer = metadata.server;
      this._state = alive(this.id) ? CURSOR_STATES.OPEN : CURSOR_STATES.EXHAUSTED;
      safeEmit(this.client, 'cursorInitialized', { namespace: this.namespace, cursorId: this.id, server: this._ownerServer, batchSize: this._documents.length });
      if (!alive(this.id) && this._documents.length === 0) await this._markClosed(false);
    } catch (error) {
      this.executed = false;
      this._state = CURSOR_STATES.FAILED;
      throw normalizeMongoError(error, { collectionName: splitNamespace(this.namespace).collectionName, dbName, server: this._ownerServer });
    }
  }

  _getMore(options = {}) { return this._serialize('cursorGetMore', () => this._getMoreUnlocked(options)); }

  async _getMoreUnlocked(options = {}) {
    if (this._closed || !alive(this.id)) return;
    this._state = CURSOR_STATES.GETTING_MORE;
    const { dbName, collectionName } = splitNamespace(this.namespace);
    const command = { getMore: this.id, collection: collectionName, batchSize: this.options.batchSize || 1000 };
    if (this.options.maxAwaitTimeMS !== undefined) command.maxTimeMS = this.options.maxAwaitTimeMS;
    if (this.options.comment !== undefined) command.comment = this.options.comment;
    this._deadline.throwIfExpired('cursorGetMore');
    const getMoreDeadline = options.tryNext && this.options.maxAwaitTimeMS
      ? this._deadline.cap(this.options.maxAwaitTimeMS)
      : this._deadline;
    try {
      const response = await this.client.executeCommand(dbName, command, { ...pickExecutionOptions(this.options), deadline: getMoreDeadline, signal: getMoreDeadline.signal, lazyDocuments: true, server: this._ownerServer });
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `AbstractCursor`, `AggregationCursor`, `CURSOR_STATES`, `FindCursor`, `Deadline`, `abortableSleep`, `ChangeStream`, `isResumableChangeStreamError`, `FakeClock`, `MemoryCollection`, `MemoryCursor`, `MemoryDb`, `MemoryMongoClient`, `ScriptedConnection`, `applyUpdate`, `matchesFilter`.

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

## Source-derived operational names

- **Errors:** `RAWMONGO_CURSOR_BUSY`, `RAWMONGO_CURSOR_QUEUE_FULL`, `RAWMONGO_DEADLINE_EXCEEDED`
- **Events:** `change`, `checkpointError`, `close`, `error`, `init`, `invalidate`, `open`, `resume`, `resumeAttempt`, `resumeTokenChanged`, `streamError`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/cursor.js` | `AbstractCursor`, `AggregationCursor`, `CURSOR_STATES`, `FindCursor` | `56244d994eb9` |
| `rawmongo:core/deadline.js` | `Deadline`, `abortableSleep` | `fbcca140f049` |
| `rawmongo:driver/change_stream.js` | `ChangeStream`, `isResumableChangeStreamError` | `34c7cb632d72` |
| `rawmongo:testing/index.js` | `FakeClock`, `MemoryCollection`, `MemoryCursor`, `MemoryDb`, `MemoryMongoClient`, `ScriptedConnection`, `applyUpdate`, `matchesFilter` | `39918a6f58ec` |

## Related pages

- [Pagination Patterns](/docs/1.x/rawmongo/cursor/pagination-patterns)
- [Aggregation Pipelines](/docs/1.x/rawmongo/collection/aggregation/aggregation-pipelines)

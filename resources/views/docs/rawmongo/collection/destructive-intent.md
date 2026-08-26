---
id: "rawmongo-collection-destructive-intent"
title: "Destructive Intent"
description: "Destructive Intent module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "driver"
group: "collection"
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
# Destructive Intent

Destructive Intent module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** Collection  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Destructive Intent** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about destructive intent. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Collection, assertWriteResult, attachRawWriteResult, isAcknowledgedWrite, normalizeDeleteResult, normalizeInsertManyResult } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `driver/collection.js` and is included to show the current contract shape without inventing an API.

````js
client: this.client,
            broad: isEmptyMongoFilter(filter),
            operation: 'deleteMany',
            namespace: `${this.dbName}.${this.collectionName}`,
            intent: options.intent || options.destructiveIntent,
            allowAll: options.allowAll === true,
            policy: options.destructiveIntentPolicy,
        });
        return this._delete(filter, { ...options, limit: 0 });
    }

    /**
     * Deprecated: Removes documents from the collection.
     * Use deleteOne or deleteMany instead.
     */
    async remove(filter, options = {}) {
        const limit = options.justOne ? 1 : 0;
        return this._delete(filter, { ...options, limit });
    }

     async findOneAndDelete(filter, options = {}) {
        const resolvedOptions = this._writeOptions(options);

        const cmd = {
            findAndModify: this.collectionName,
            query: filter,
            remove: true,
        };

        if (resolvedOptions.sort !== undefined) cmd.sort = resolvedOptions.sort;
        assignFindAndModifyProjection(cmd, resolvedOptions);
        assignDefined(cmd, resolvedOptions, FIND_AND_MODIFY_DELETE_OPTION_KEYS);

        const res = assertCommandOk(await this.execute(cmd, resolvedOptions));

        if (resolvedOptions.includeResultMetadata) return res;
        return res.value;
    }

      async _delete(filter, options = {}) {
        const resolvedOptions = this._writeOptions(options);

        const deleteEntry = {
            q: filter,
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `Collection`, `assertWriteResult`, `attachRawWriteResult`, `isAcknowledgedWrite`, `normalizeDeleteResult`, `normalizeInsertManyResult`, `normalizeInsertOneResult`, `normalizeUpdateResult`, `normalizeWriteResult`, `EXECUTION_OPTION_KEYS`, `pickExecutionOptions`, `stripExecutionOptions`, `DestructiveIntent`, `assertDestructiveIntent`, `isEmptyMongoFilter`.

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

- **Errors:** `RAWMONGO_DESTRUCTIVE_ACTOR_REQUIRED`, `RAWMONGO_DESTRUCTIVE_INTENT_EXPIRED`, `RAWMONGO_DESTRUCTIVE_INTENT_REQUIRED`, `RAWMONGO_DESTRUCTIVE_NAMESPACE_MISMATCH`, `RAWMONGO_DESTRUCTIVE_OPERATION_MISMATCH`, `RAWMONGO_DESTRUCTIVE_REASON_REQUIRED`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/collection.js` | `Collection` | `cdcd2373b0a1` |
| `rawmongo:results/write_result.js` | `assertWriteResult`, `attachRawWriteResult`, `isAcknowledgedWrite`, `normalizeDeleteResult`, `normalizeInsertManyResult`, `normalizeInsertOneResult`, `normalizeUpdateResult`, `normalizeWriteResult` | `72cd741f126e` |
| `rawmongo:operations/options.js` | `EXECUTION_OPTION_KEYS`, `pickExecutionOptions`, `stripExecutionOptions` | `e4adeaf5791b` |
| `rawmongo:operations/destructive-intent.js` | `DestructiveIntent`, `assertDestructiveIntent`, `isEmptyMongoFilter` | `ee37a5f8d798` |

## Related pages

- [Watch Collection Changes](/docs/1.x/rawmongo/collection/watch-collection-changes)
- [Write Result Shapes](/docs/1.x/rawmongo/collection/write-result-shapes)

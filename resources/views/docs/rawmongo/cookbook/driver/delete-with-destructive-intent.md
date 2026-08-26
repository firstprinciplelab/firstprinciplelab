---
id: "rawmongo-cookbook-driver-delete-with-destructive-intent"
title: "Delete with destructive intent"
description: "Complete Delete with destructive intent through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-driver"
pageType: "how-to"
layer: "cookbook"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Delete with destructive intent

Complete Delete with destructive intent through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Driver CRUD Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Delete with destructive intent** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about delete with destructive intent. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Collection, AbstractCursor, AggregationCursor, CURSOR_STATES, FindCursor, assertReplacementDocument } from '#rawmongo';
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

The mapped implementation exposes or defines these relevant symbols: `Collection`, `AbstractCursor`, `AggregationCursor`, `CURSOR_STATES`, `FindCursor`, `assertReplacementDocument`, `createBulkWriteResult`, `finalizeBulkWriteResult`, `normalizeBulkOperations`, `planBulkWrite`, `Admin`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Public entrypoint and cleanup contracts remain explicit.
- Topology capabilities are verified rather than inferred from profile names.
- Queues, byte buffers, registries, cursors, and background work remain bounded in production profiles.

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

- **Errors:** `RAWMONGO_CURSOR_BUSY`, `RAWMONGO_CURSOR_QUEUE_FULL`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/collection.js` | `Collection` | `cdcd2373b0a1` |
| `rawmongo:driver/cursor.js` | `AbstractCursor`, `AggregationCursor`, `CURSOR_STATES`, `FindCursor` | `56244d994eb9` |
| `rawmongo:operations/bulk.js` | `assertReplacementDocument`, `createBulkWriteResult`, `finalizeBulkWriteResult`, `normalizeBulkOperations`, `planBulkWrite` | `817c691f4620` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |

## Related pages

- [Upsert safely](/docs/1.x/rawmongo/cookbook/driver/upsert-safely)
- [Paginate with a cursor](/docs/1.x/rawmongo/cookbook/driver/paginate-with-a-cursor)

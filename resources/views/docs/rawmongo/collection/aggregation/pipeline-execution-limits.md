---
id: "rawmongo-collection-aggregation-pipeline-execution-limits"
title: "Pipeline Execution Limits"
description: "Understand Pipeline Execution Limits within Aggregation & Bulk Execution, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "driver"
group: "aggregation-bulk"
pageType: "concept"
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
# Pipeline Execution Limits

Understand Pipeline Execution Limits within Aggregation & Bulk Execution, including topology, correctness, failure, and production behavior.

> **Book:** Native Driver  
> **Section:** Aggregation & Bulk Execution  
> **Layer:** native MongoDB driver  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Pipeline Execution Limits** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about pipeline execution limits. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { assertReplacementDocument, createBulkWriteResult, finalizeBulkWriteResult, normalizeBulkOperations, planBulkWrite, Collection } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `operations/bulk.js` and is included to show the current contract shape without inventing an API.

````js
current = pushEntry(groups, current, operation, limits);
      }
      if (current.entries.length) groups.push(current);
    }
  }

  return Object.freeze({ ordered, limits: Object.freeze(limits), batches: groups });
}

function rawResult(error) {
  return error?.result || error?.details || error?.cause?.result || error?.cause?.details || null;
}
function mappedWriteErrors(result, batch, cause = null) {
  const errors = [];
  for (const item of result?.writeErrors || cause?.writeErrors || []) {
    const relative = Number(item.index) || 0;
    errors.push({ ...item, index: batch.indexes[relative] ?? relative, batchIndex: relative });
  }
  return errors;
}

export function createBulkWriteResult() {
  return {
    acknowledged: true,
    insertedCount: 0,
    matchedCount: 0,
    modifiedCount: 0,
    deletedCount: 0,
    upsertedCount: 0,
    insertedIds: Object.create(null),
    upsertedIds: Object.create(null),
    writeErrors: [],
    writeConcernErrors: [],
    errorLabels: [],
    batches: [],
  };
}

function relativeErrorIndexes(writeErrors = []) {
  const indexes = new Set();
  for (const error of writeErrors) {
    const value = Number(error?.batchIndex ?? error?.index);
    if (Number.isInteger(value) && value >= 0) indexes.add(value);
  }
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `assertReplacementDocument`, `createBulkWriteResult`, `finalizeBulkWriteResult`, `normalizeBulkOperations`, `planBulkWrite`, `Collection`, `AbstractCursor`, `AggregationCursor`, `CURSOR_STATES`, `FindCursor`, `Admin`, `AuthMechanismRegistry`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`.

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

- **Errors:** `RAWMONGO_CURSOR_BUSY`, `RAWMONGO_CURSOR_QUEUE_FULL`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:operations/bulk.js` | `assertReplacementDocument`, `createBulkWriteResult`, `finalizeBulkWriteResult`, `normalizeBulkOperations`, `planBulkWrite` | `817c691f4620` |
| `rawmongo:driver/collection.js` | `Collection` | `cdcd2373b0a1` |
| `rawmongo:driver/cursor.js` | `AbstractCursor`, `AggregationCursor`, `CURSOR_STATES`, `FindCursor` | `56244d994eb9` |
| `rawmongo:public/core.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuthMechanismRegistry`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection` | `d9a5ec8b1659` |

## Related pages

- [Lookup and Unwind](/docs/1.x/rawmongo/collection/aggregation/lookup-and-unwind)
- [Bulk Operation Normalization](/docs/1.x/rawmongo/collection/aggregation/bulk-operation-normalization)

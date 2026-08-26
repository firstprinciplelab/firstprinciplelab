---
id: "rawmongo-collection-bulk-writes"
title: "Bulk Writes"
description: "Bulk Writes module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
# Bulk Writes

Bulk Writes module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** Collection  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Bulk Writes** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about bulk writes. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Collection, assertWriteResult, attachRawWriteResult, isAcknowledgedWrite, normalizeDeleteResult, normalizeInsertManyResult } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer B — Core Mongo Driver

**Topology gate:** Live MongoDB deployment; standalone or better unless the deployment policy says otherwise.

The complete example is installed at `resources/docs/rawmongo/examples/026-bulk-writes/index.js`.

```js
'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { MongoClient } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const collection = db.collection('bulk_writes');
await collection.deleteMany({ cookbook: true });
const result = await collection.bulkWrite([
  { insertOne: { document: { cookbook: true, key: 'a', value: 1 } } },
  { updateOne: { filter: { cookbook: true, key: 'a' }, update: { $inc: { value: 1 } } } },
  { replaceOne: { filter: { cookbook: true, key: 'b' }, replacement: { cookbook: true, key: 'b', value: 3 }, upsert: true } },
], { ordered: true });
assert.equal(result.acknowledged, true);
print('bulk-writes', result);
  }, { label: "bulk-writes", topology: "standalone-or-better" });
}

if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `Collection`, `assertWriteResult`, `attachRawWriteResult`, `isAcknowledgedWrite`, `normalizeDeleteResult`, `normalizeInsertManyResult`, `normalizeInsertOneResult`, `normalizeUpdateResult`, `normalizeWriteResult`, `EXECUTION_OPTION_KEYS`, `pickExecutionOptions`, `stripExecutionOptions`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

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

## Testing

```bash
node --check resources/docs/rawmongo/examples/026-bulk-writes/index.js
node resources/docs/rawmongo/examples/026-bulk-writes/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/collection.js` | `Collection` | `cdcd2373b0a1` |
| `rawmongo:results/write_result.js` | `assertWriteResult`, `attachRawWriteResult`, `isAcknowledgedWrite`, `normalizeDeleteResult`, `normalizeInsertManyResult`, `normalizeInsertOneResult`, `normalizeUpdateResult`, `normalizeWriteResult` | `72cd741f126e` |
| `rawmongo:operations/options.js` | `EXECUTION_OPTION_KEYS`, `pickExecutionOptions`, `stripExecutionOptions` | `e4adeaf5791b` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |

## Related pages

- [Aggregation](/docs/1.x/rawmongo/collection/aggregation)
- [Index Management](/docs/1.x/rawmongo/collection/index-management)

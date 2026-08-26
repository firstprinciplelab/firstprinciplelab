---
id: "rawmongo-cursor-async-iteration"
title: "Async Iteration"
description: "Async Iteration module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
# Async Iteration

Async Iteration module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** Cursor  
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

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { AbstractCursor, AggregationCursor, CURSOR_STATES, FindCursor, Deadline, abortableSleep } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer B — Core Mongo Driver

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/027-cursors/index.js`.

```js
'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';

export async function main() {
    await withMemory(async (_client, db) => {
  const collection = db.collection('cursors');
  await collection.insertMany(Array.from({ length: 5 }, (_, index) => ({ index })));
  const cursor = collection.find({}).sort({ index: 1 }).batchSize(2);
  const values = [];
  while (await cursor.hasNext()) values.push((await cursor.next()).index);
  await cursor.close();
  assert.deepEqual(values, [0, 1, 2, 3, 4]);
  print('cursors', { values, closed: cursor.closed });
});
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `AbstractCursor`, `AggregationCursor`, `CURSOR_STATES`, `FindCursor`, `Deadline`, `abortableSleep`, `ChangeStream`, `isResumableChangeStreamError`, `RawMongoAuditVerifyCommand`, `RawMongoCommand`, `RawMongoConnectionsCommand`, `RawMongoConsoleServiceProvider`, `RawMongoDescriptorsCommand`, `RawMongoFlightCommand`, `RawMongoHealthCommand`, `RawMongoMakeMigrationCommand`, `RawMongoMakeSchemaCommand`, `RawMongoMetricsCommand`.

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

- **Errors:** `RAWMONGO_AUDIT_LEDGER_REQUIRED`, `RAWMONGO_CLIENT_REQUIRED`, `RAWMONGO_CURSOR_BUSY`, `RAWMONGO_CURSOR_QUEUE_FULL`, `RAWMONGO_DEADLINE_EXCEEDED`, `RAWMONGO_MIGRATION_NAME_REQUIRED`, `RAWMONGO_SCHEMA_COLLECTION_REQUIRED`, `RAWMONGO_SCHEMA_NAME_REQUIRED`, `RAWMONGO_SCHEMA_PLAN_STRICT_FAILED`, `RAWMONGO_SCHEMA_REFERENCE_REQUIRED`, `RAWMONGO_TYPE_MODELS_REQUIRED`
- **Events:** `change`, `checkpointError`, `close`, `error`, `init`, `invalidate`, `resume`, `resumeAttempt`, `resumeTokenChanged`, `streamError`
- **Commands:** `mongo:connections`, `mongo:descriptors`, `mongo:resources`

## Testing

```bash
node --check resources/docs/rawmongo/examples/027-cursors/index.js
node resources/docs/rawmongo/examples/027-cursors/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/cursor.js` | `AbstractCursor`, `AggregationCursor`, `CURSOR_STATES`, `FindCursor` | `56244d994eb9` |
| `rawmongo:core/deadline.js` | `Deadline`, `abortableSleep` | `fbcca140f049` |
| `rawmongo:driver/change_stream.js` | `ChangeStream`, `isResumableChangeStreamError` | `34c7cb632d72` |
| `rawmongo:cli/commands.js` | `RawMongoAuditVerifyCommand`, `RawMongoCommand`, `RawMongoConnectionsCommand`, `RawMongoConsoleServiceProvider`, `RawMongoDescriptorsCommand`, `RawMongoFlightCommand`, `RawMongoHealthCommand`, `RawMongoMakeMigrationCommand` | `db240d551c68` |

## Related pages

- [Cursor Lifecycle](/docs/1.x/rawmongo/cursor)
- [`next`, `tryNext`, and `hasNext`](/docs/1.x/rawmongo/cursor/next-try-next-and-has-next)

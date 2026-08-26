---
id: "rawmongo-db-collection-access"
title: "Collection Access"
description: "Collection Access module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "driver"
group: "db"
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
# Collection Access

Collection Access module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** Db  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Collection Access** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about collection access. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Db, AbstractCursor, Admin, AggregationCursor, ChangeStream, ClientSession } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `driver/db.js` and is included to show the current contract shape without inventing an API.

````js
this.readPreference = options.readPreference || 'primary';
    this.readConcern = options.readConcern;
    this.writeConcern = options.writeConcern;
  }

  // ==========================================
  // 1️⃣ Collection Access & Management
  // ==========================================

  /**
   * Get a Collection instance.
   * @param {string} name - The name of the collection
   * @returns {Collection}
   */
  collection(name, options = {}) {
    return new Collection(this, name, options);
  }

  /**
   * Create a collection explicitly.
   * @param {string} name 
   * @param {Object} options 
   */
  async createCollection(name, options = {}) {
    return this.command({ create: name, ...stripExecutionOptions(options) }, pickExecutionOptions(options));
  }

  /**
   * Drop a collection.
   * @param {string} name 
   */
  async dropCollection(name, options = {}) {
    return this.command({ drop: name, ...stripExecutionOptions(options) }, pickExecutionOptions(options));
  }

  /**
   * Rename a collection.
   * Note: This must be run against the 'admin' db effectively.
   * @param {string} fromCollection 
   * @param {string} toCollection 
   * @param {Object} options 
   */
  async renameCollection(fromCollection, toCollection, options = {}) {
    // renameCollection command must be run against the 'admin' database.
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `Db`, `AbstractCursor`, `Admin`, `AggregationCursor`, `ChangeStream`, `ClientSession`, `Collection`, `FindCursor`, `GridFSBucket`, `MongoClient`, `TRANSACTION_STATES`, `assertWriteResult`, `attachRawWriteResult`, `isAcknowledgedWrite`, `normalizeDeleteResult`, `normalizeInsertManyResult`, `normalizeInsertOneResult`, `normalizeUpdateResult`.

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

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/db.js` | `Db` | `4a10f3e0daf9` |
| `rawmongo:public/driver.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `ChangeStream`, `ClientSession`, `Collection`, `Db`, `FindCursor` | `49c536bdfe18` |
| `rawmongo:public/core.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuthMechanismRegistry`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection` | `d9a5ec8b1659` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |

## Related pages

- [Db Overview](/docs/1.x/rawmongo/db)
- [Database Commands](/docs/1.x/rawmongo/db/database-commands)

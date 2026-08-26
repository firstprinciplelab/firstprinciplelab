---
id: "rawmongo-mongo-client"
title: "MongoClient Overview"
description: "MongoClient Overview module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "driver"
group: "mongo-client"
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
# MongoClient Overview

MongoClient Overview module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** MongoClient  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **MongoClient Overview** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about mongoclient overview. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { MongoClient, AbstractCursor, Admin, AggregationCursor, ChangeStream, ClientSession } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `driver/mongo_client.js` and is included to show the current contract shape without inventing an API.

````js
async _executeCommandOnce(dbName, command, options = {}) {
    if (!this._executor) throw new RawMongoConnectionError('Client must be connected before running operations');
    return this._executor.execute(dbName, command, { ...options, retry: false, retries: 0 });
  }

  model(ModelClass, options = {}) {
    if (typeof ModelClass !== 'function') throw new TypeError('MongoClient.model(ModelClass) requires a model class.');
    const Scoped = options.connection && typeof ModelClass.onConnection === 'function'
      ? ModelClass.onConnection(options.connection, { manager: options.manager })
      : class extends ModelClass {};
    Scoped.setClient(this);
    if (options.database || ModelClass.database) Scoped.setDatabase(options.database || ModelClass.database);
    if (this.queryCache) Scoped.setCache(this.queryCache);
    return Scoped;
  }

  createManager(name = 'default', options = {}) {
    const manager = new RawMongoManager({
      defaultConnection: name,
      maxConnections: options.maxConnections,
    });
    manager.add(name, this, {
      owned: options.owned === true,
      database: options.database || this.s.defaultDb,
    });
    return manager;
  }

  registerCommandDescriptor(name, descriptor, options = {}) {
    this.commandDescriptors.register(name, descriptor, options);
    return this;
  }

  startup() { return this._startupReport; }
  flight(options = {}) { return this.flightRecorder.snapshot(options); }
  traces() { return this.tracer.snapshot(); }

  watch(pipeline = [], options = {}) { return new ChangeStream(this, pipeline, options); }
  metrics() {
    for (const server of this.s.topology?.servers?.values?.() || []) {
      this.metricsCollector?.recordPoolSnapshot?.(server.address, server.pool?.snapshot?.() || {});
    }
    this.metricsCollector?.gauge?.('open_cursors', this._openCursors.size);
    this.metricsCollector?.gauge?.('active_sessions', this._activeSessions.size);
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `MongoClient`, `AbstractCursor`, `Admin`, `AggregationCursor`, `ChangeStream`, `ClientSession`, `Collection`, `Db`, `FindCursor`, `GridFSBucket`, `TRANSACTION_STATES`, `assertWriteResult`, `attachRawWriteResult`, `isAcknowledgedWrite`, `normalizeDeleteResult`, `normalizeInsertManyResult`, `normalizeInsertOneResult`, `normalizeUpdateResult`.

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

- **Errors:** `RAWMONGO_CLIENT_CLOSED`
- **Events:** `credentialsRotated`, `observerError`, `tlsContextRotated`, `topologyError`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/mongo_client.js` | `MongoClient` | `0223323dbdc0` |
| `rawmongo:driver/client.js` | `MongoClient` | `d3c529ada2e5` |
| `rawmongo:public/driver.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `ChangeStream`, `ClientSession`, `Collection`, `Db`, `FindCursor` | `49c536bdfe18` |
| `rawmongo:public/core.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuthMechanismRegistry`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection` | `d9a5ec8b1659` |

## Related pages

- [Connection Ownership](/docs/1.x/rawmongo/mongo/connection-ownership)
- [Construct a Client](/docs/1.x/rawmongo/mongo-client/construct-a-client)

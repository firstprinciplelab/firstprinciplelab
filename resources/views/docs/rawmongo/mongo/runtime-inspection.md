---
id: "rawmongo-mongo-runtime-inspection"
title: "Runtime Inspection"
description: "Runtime Inspection module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "driver"
group: "mongo"
pageType: "module"
layer: "driver"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/orm"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Runtime Inspection

Runtime Inspection module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** Mongo  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Runtime Inspection** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about runtime inspection. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Mongo, RAW_DB, createShellDbProxy, RawMongoManager, Factory, FactoryRegistry } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/mongo.js` and is included to show the current contract shape without inventing an API.

````js
SHELL_DB_PROXY_CACHE.set(db.client, perClient);
  }

  perClient.set(db.databaseName, proxy);
}

function createShellDbProxy(db, options = {}) {
  if (!db || typeof db !== 'object') return db;
  if (db[SHELL_PROXY]) return db;
  if (options.proxy === false || options.shell === false || options.raw === true) return db;

  const cached = getCachedShellProxy(db, options);
  if (cached) return cached;

  const collections = new Map();

  const handler = {
    get(target, prop, receiver) {
      if (prop === RAW_DB) return target;
      if (prop === SHELL_PROXY) return true;
      if (prop === Symbol.toStringTag) return 'RawMongoShellDb';

      if (typeof prop === 'symbol') {
        return Reflect.get(target, prop, receiver);
      }

      // Prevent Promise assimilation: await Mongo.db('app') should not hang.
      if (prop === 'then' || prop === 'catch' || prop === 'finally') {
        return undefined;
      }

      if (prop === 'toString') {
        return () => `[RawMongo Db: ${target.databaseName}]`;
      }

      if (prop === 'valueOf') {
        return () => target;
      }

      if (prop === 'toJSON') {
        return () => ({ databaseName: target.databaseName });
      }

      // Keep real Db methods/properties first, so db.stats() means Db.stats(),
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `Mongo`, `RAW_DB`, `createShellDbProxy`, `RawMongoManager`, `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `MongoRepository`, `QueryAst`, `QueryBuilder`, `QueryCacheCoordinator`, `QuerySpecification`, `RawMongoTypeGenerator`, `RawNodeValidatorAdapter`.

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
- Relevant source-read environment keys: `MONGODB_URI`, `MONGO_URI`.

## Source-derived operational names

- **Errors:** `RAWMONGO_CONNECTION_NOT_READY`, `RAWMONGO_CONNECTION_REGISTRY_FULL`, `RAWMONGO_CONNECTION_UNDEFINED`
- **Events:** `closed`, `connectionCloseFailed`, `connectionReady`, `connectionRegistered`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/mongo.js` | `Mongo`, `RAW_DB`, `createShellDbProxy` | `1dec1422be5b` |
| `rawmongo:orm/connection-manager.js` | `RawMongoManager` | `ed452f69fcbf` |
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |

## Related pages

- [Driver Access from the Facade](/docs/1.x/rawmongo/mongo/driver-access-from-the-facade)
- [Connection Ownership](/docs/1.x/rawmongo/mongo/connection-ownership)

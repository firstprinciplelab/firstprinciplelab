---
id: "rawmongo-mongo-driver-access-from-the-facade"
title: "Driver Access from the Facade"
description: "Driver Access from the Facade module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
# Driver Access from the Facade

Driver Access from the Facade module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** Mongo  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Driver Access from the Facade** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about driver access from the facade. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
const proxy = new Proxy(db, handler);
  setCachedShellProxy(db, proxy, options);
  return proxy;
}

/**
 * Pillar 3: Mongo — Native Driver + mongosh Compatibility Facade.
 *
 * Core promises:
 * - `new Mongo('users')` remains an alias for `client.db().collection('users')`.
 * - `Mongo.collection('users')` returns a raw driver Collection.
 * - `Mongo.db('app')` returns a Db-compatible shell proxy: db.users.find(...).
 * - `Mongo.rawDb('app')` returns the unproxied Db for exact driver internals.
 * - No external dependencies. No sync I/O. No hot-path blocking.
 */
export class Mongo {
  static _client = null;
  static _dbName = null;
  static _app = null;

  static BSON = BSON;
  static Collection = Collection;
  static GridFSBucket = GridFSBucket;

  static ObjectId = ObjectId;
  static Decimal128 = Decimal128;
  static Long = Long;
  static Timestamp = Timestamp;
  static Double = Double;
  static Int32 = Int32;
  static MinKey = MinKey;
  static MaxKey = MaxKey;
  static UUID = UUID;
  static Binary = Binary;

  static RAW_DB = RAW_DB;
  static SHELL_PROXY = SHELL_PROXY;

  /**
   * @param {string} collectionName
   * @param {Object} options
   * @returns {Collection}
   */
  constructor(collectionName, options = {}) {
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

- **Errors:** `RAWMONGO_CLIENT_CLOSED`, `RAWMONGO_CONNECTION_NOT_READY`, `RAWMONGO_CONNECTION_REGISTRY_FULL`, `RAWMONGO_CONNECTION_UNDEFINED`
- **Events:** `closed`, `connectionCloseFailed`, `connectionReady`, `connectionRegistered`, `credentialsRotated`, `observerError`, `tlsContextRotated`, `topologyError`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/mongo.js` | `Mongo`, `RAW_DB`, `createShellDbProxy` | `1dec1422be5b` |
| `rawmongo:orm/connection-manager.js` | `RawMongoManager` | `ed452f69fcbf` |
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |
| `rawmongo:driver/mongo_client.js` | `MongoClient` | `0223323dbdc0` |

## Related pages

- [Resolve a Collection](/docs/1.x/rawmongo/mongo/resolve-a-collection)
- [Runtime Inspection](/docs/1.x/rawmongo/mongo/runtime-inspection)

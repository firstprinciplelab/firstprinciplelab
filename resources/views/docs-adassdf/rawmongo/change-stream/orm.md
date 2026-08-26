---
title: ORM
description: CHAPTER 8 — ORM, Factory, and Application-Service Integration
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category: ORM
sourceFile: src/rawmongo/driver/change-stream.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Exists**

`ChangeStream` is implemented in the driver layer, but most application code does not instantiate it directly. In this codebase, the real entry points are `Collection.watch(...)`, `Db.watch(...)`, `MongoClient.watch(...)`, `Model.watch(...)`, and the raw-collection objects returned by `Mongo`. The package root exports the surrounding driver and ORM types, but not `ChangeStream` itself, so understanding the adjacent integration surfaces is part of understanding the module.       

This chapter documents those integration points precisely: how the stream is reached from the raw driver, how the ORM forwards into it, how the `Mongo` factory exposes it, and how the service-provider layer makes those routes available in an application container. The point is not to invent a framework API around change streams, but to show exactly how this module is threaded through the rest of RawMongo.  

---

### **2. Integration Surface at a Glance**

| Access path                                | Exact runtime route                                 | What you get back | Notes                            |
| ------------------------------------------ | --------------------------------------------------- | ----------------- | -------------------------------- |
| `collection.watch(pipeline, options)`      | `new ChangeStream(this, pipeline, options)`         | `ChangeStream`    | Collection scope                 |
| `db.watch(pipeline, options)`              | `new ChangeStream(this, pipeline, options)`         | `ChangeStream`    | Database scope                   |
| `client.watch(pipeline, options)`          | `new ChangeStream(this, pipeline, options)`         | `ChangeStream`    | Cluster scope                    |
| `Model.watch(pipeline, options)`           | `this._collection().watch(pipeline, options)`       | `ChangeStream`    | ORM convenience route            |
| `Model.native().watch(...)`                | raw collection watch                                | `ChangeStream`    | Explicit raw-driver escape hatch |
| `Mongo.collection('users').watch(...)`     | `new Mongo(...)` → raw `Collection` → `.watch(...)` | `ChangeStream`    | Factory path                     |
| `Mongo.db('app').watch(...)`               | returns raw `Db` → `.watch(...)`                    | `ChangeStream`    | Database factory path            |
| `app.resolve('mongo').client().watch(...)` | provider manager → `MongoClient`                    | `ChangeStream`    | App-service route                |
| `app.resolve('mongo').db().watch(...)`     | provider manager → `Db`                             | `ChangeStream`    | App-service route                |

All of those routes are visible in source. `Collection.watch`, `Db.watch`, and `MongoClient.watch` each construct a new `ChangeStream`; `Model.watch` delegates to the model’s raw collection; `Mongo` returns raw driver objects; and the service provider binds manager/client/db entry points rather than a dedicated `ChangeStream` service.      

---

### **3. Raw Driver Integration**

#### **3.1 Collection-level entry point**

`Collection.watch(pipeline = [], options = {})` is the simplest route. It returns `new ChangeStream(this, pipeline, options)`, where `this` is the raw driver `Collection`. When the stream initializes, the collection-shaped branch of `_initCursor()` detects `collectionName && db` and delegates to `parent.aggregate(finalPipeline, this.options)`. That means collection watch is a thin wrapper over the existing collection aggregation cursor path.  

```js picker
const stream = db.collection('users').watch([], {
  fullDocument: 'updateLookup'
});
```

#### **3.2 Database-level entry point**

`Db.watch(...)` also returns `new ChangeStream(this, pipeline, options)`. At initialization time, `ChangeStream` detects the db-shaped parent via `databaseName && client`, dynamically imports `AggregationCursor`, and constructs a db-level aggregate cursor with namespace `${databaseName}.1` plus `aggregate: 1`. The `Db` class separately exposes `aggregate(...)` with the same general aggregate-on-`1` pattern, so the change-stream db path is aligned with the driver’s database-level aggregation design.   

```js picker
const stream = client.db('app').watch([
  { $match: { operationType: 'insert' } }
]);
```

#### **3.3 Cluster-level entry point**

`MongoClient.watch(...)` returns `new ChangeStream(this, pipeline, options)`. The client-shaped branch of `_initCursor()` sets `allChangesForCluster = true` on the `$changeStream` stage, then builds an `AggregationCursor` against `admin.1` with `aggregate: 1`. The adjacent method comment explicitly marks this route as requiring admin privileges.  

```js picker
const stream = client.watch([], {
  batchSize: 100
});
```

> **Warning**
> Cluster watch is not just “db watch from a higher place.” The code makes it a distinct path by forcing `allChangesForCluster = true` and targeting `admin.1`. 

---

### **4. ORM Integration**

#### **4.1 `Model.watch(...)` is a direct delegation**

The ORM does not wrap `ChangeStream` in a model-aware subclass. `Model.watch(pipeline, options)` simply returns `this._collection().watch(pipeline, options)`. Since `ChangeStream.next()` returns raw decoded change documents and only updates `resumeToken` from `change._id`, model watch still yields driver-style change documents, not hydrated `Model` instances.  

```js picker
class User extends Model {}

const stream = User.watch([], {
  fullDocument: 'updateLookup'
});
```

> **Note**
> `Model.watch(...)` is an integration convenience, not an ORM-specific streaming layer. The return type is still the ordinary driver `ChangeStream`.  

#### **4.2 Collection resolution and caching matter**

`Model._collection()` resolves a raw driver collection from the current client and db name, then caches that handle per subclass using a client epoch, client identity, db name, and collection name. `Model.native()` returns that same raw collection as a public escape hatch. `Model.setClient(client)` bumps a shared `_clientEpoch`, which invalidates future cached collection resolutions without scanning subclasses. 

That leads to a useful operational inference: because `ChangeStream` stores its `parent` immediately in the constructor, and because `Model._collection()` caching only affects future collection resolution, changing the model client later affects **future** `Model.watch()` calls but does not retroactively retarget an already-created stream. Existing streams keep the parent collection/client they were constructed with. That follows directly from the stored-parent behavior in `ChangeStream` plus the cache invalidation logic in `Model`.  

#### **4.3 Auto-wiring from `MongoClient.connect()`**

A successful `MongoClient.connect()` auto-links the ORM layer by calling `Model.setClient(this)` and then setting `Model._dbName` from the parsed connection-string path or `'test'`. This is why `Model.watch(...)` becomes immediately usable after a standard driver connection without extra model bootstrap code. 

```js picker
const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const stream = User.watch();
```

If no client has been wired into the model layer, `_resolveClient()` throws `Database client not set. Call Model.setClient(client).` That error belongs to model resolution, not to `ChangeStream` itself. 

---

### **5. `Mongo` Factory Integration**

#### **5.1 The constructor returns a raw collection**

This codebase’s `Mongo` type is a factory, not a long-lived wrapper object. Its constructor resolves a client and db name, then **returns** `client.db(dbName).collection(collectionName)`. In other words, `new Mongo('users')` produces a raw driver `Collection`, not an instance that layers new watch semantics on top. 

> **Warning**
> This is one of the most important integration facts in the ORM layer: `new Mongo('users')` does **not** give you a `Mongo` object in the usual object-oriented sense. It returns a raw `Collection`. That means watch support comes from `Collection.watch(...)`, not from extra methods implemented by `Mongo`.  

#### **5.2 Practical access paths**

Because `Mongo.collection(name)` is just an alias for `new Mongo(name, options)`, and `Mongo.db(name)` returns a raw driver `Db`, change streams are available through both collection and database factory routes. `Mongo.setClient(client)` and `Mongo.setDbName(name)` are also auto-wired by `MongoClient.connect()`, just like the model layer.  

```js picker
const users = Mongo.collection('users');
const stream = users.watch();

const appDbStream = Mongo.db('app').watch();
```

If no client is available, the factory throws `Mongo: Client not connected. Call Mongo.setClient(client) first.` for collection creation and `Mongo: Client not connected.` for `Mongo.db(name)`. Those failures occur before the stream exists, at the factory layer. 

---

### **6. Application-Service Integration**

#### **6.1 What the service provider actually binds**

`RawMongoServiceProvider.register()` constructs a `RawMongoManager`, then binds:

* `'mongo'` → the manager singleton
* `'mongo.settings'` → a redacted settings view
* legacy shortcuts `'mongoClient'` and `'db'`
* helper bindings such as `'mongo.admin'`, `'mongo.schema'`, `'mongo.migrator'`, and `'mongo.gridfs'`
* class bindings like `'MongoClient'`, `'Model'`, `'Collection'`, `'Admin'`, `'Schema'`, `'Migrator'`, and `'Mongo'`

There is **no** dedicated `ChangeStream` binding in that registration code. Streams are reached through the bound manager/client/db objects instead. 

#### **6.2 What the manager exposes**

`RawMongoManager` constructs a `MongoClient` early, caches it in `_client`, and exposes `client()`, `db(dbName)`, `admin(dbName)`, `schema(dbName)`, `migrator(dbName)`, `gridfs(dbName)`, `isConnected()`, `connect()`, `ready()`, and `close()`. The default `db()` call caches `this._client.db(this.settings.database)` for reuse. `ready()` is just an alias for `connect()`. 

That makes these application-level watch routes valid:

```js picker
const manager = app.resolve('mongo');
await manager.ready();

const clusterStream = manager.client().watch();
const dbStream = manager.db().watch();
const collStream = manager.db().collection('users').watch();
```

Those are not special provider-only stream types. They are the normal driver `ChangeStream` objects acquired through container-managed driver handles.    

#### **6.3 Connection timing still matters**

The manager can hand you a `MongoClient` or `Db` object before you start consuming a stream, but actual command execution still depends on a connected client. `ChangeStream` is lazy, so construction alone does not talk to MongoDB; consumption later goes through `MongoClient.executeCommand(...)`, which throws `Client must be connected before running operations` when the pool is absent. In application-service code, `await manager.ready()` or `await manager.connect()` is therefore the safest path before first consumption.   

---

### **7. Ownership and Lifecycle Across Layers**

#### **7.1 Acquisition path does not change ownership**

No matter whether the stream came from the raw driver, the ORM, the `Mongo` factory, or the service provider, the ownership model remains the same: the caller that created the stream owns its lifecycle. `ChangeStream.close()` sets `isClosed = true`, closes the underlying cursor if present, and emits `close`. The adjacent layers do not wrap that into a separate ownership protocol. 

#### **7.2 Closing the client is not the same thing as closing the stream**

`MongoClient.close()` closes the connection pool. `RawMongoManager.close()` in turn closes its managed client and clears cached handles. Those actions are important, but they do not replace the stream’s own close semantics, because the stream keeps its own `isClosed` flag and emits its own `close` event only when `ChangeStream.close()` is called. In practice, close the stream first, then the client or manager.   

#### **7.3 Future handle resolution vs existing stream identity**

Two adjacent layers can change their future resolution targets:

* `Model.setClient(...)` invalidates future collection-handle cache lookups through `_clientEpoch`
* `Mongo.setClient(...)` and `Mongo.setDbName(...)` change what future factory calls resolve

But an already-created `ChangeStream` stores its `parent` directly and does not re-resolve that parent later. Existing streams therefore keep the driver object they were created from; only future acquisition paths shift when the model/factory wiring changes. That is a code-based inference and matches the explicit constructor storage behavior.   

---

### **8. Applied Integration Recipes**

#### **8.1 ORM-first application code**

```js picker
import { MongoClient, Model } from '#rawmongo';

class User extends Model {}

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const stream = User.watch([], {
  fullDocument: 'updateLookup'
});

stream.on('change', (change) => {
  console.log(change.operationType, change.fullDocument);
});
```

This works because `MongoClient.connect()` auto-wires `Model` to the connected client and default db, and `Model.watch(...)` delegates to the raw collection watch path.  

#### **8.2 Raw factory route without a model class**

```js picker
import { MongoClient, Mongo } from '#rawmongo';

await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const stream = Mongo.collection('users').watch();
```

At runtime, `Mongo.collection('users')` returns a raw `Collection`, so this is functionally the same as getting the collection from `client.db(...).collection(...)` and then calling `.watch()`.   

#### **8.3 Service-container route**

```js picker
const manager = app.resolve('mongo');
await manager.ready();

const stream = manager.db().collection('users').watch([], {
  batchSize: 100
});
```

This uses the provider’s manager as an acquisition layer only. The actual stream remains the standard driver `ChangeStream`.   

#### **8.4 Explicit raw escape hatch from a model**

```js picker
class User extends Model {}

const rawUsers = User.native();
const stream = rawUsers.watch();
```

Use this when you want the model’s configured collection target but prefer to be explicit that you are now on the raw driver surface.  

---

### **9. What Is Not Integrated**

`change_stream.js` does not import or emit to the global `observer` singleton used elsewhere for driver monitoring/logging utilities. The observer exists as an exported `EventEmitter`, but this module never references it. Any monitoring of change-stream lifecycle is therefore done through the stream’s own events, not through that global observer.  

The RawMongo package root also does not export `ChangeStream` directly. It exports `MongoClient`, `Db`, `Collection`, `Admin`, `Model`, `Mongo`, `QueryBuilder`, `Validator`, `Schema`, `Migrator`, BSON types, and `GridFSBucket`, but not `ChangeStream`. The intended public acquisition pattern in this snapshot is therefore “obtain a stream through an adjacent `.watch(...)` surface,” not “import `ChangeStream` from `#rawmongo`.” 

The service-provider layer similarly does not bind a standalone change-stream service. It binds the manager, driver entry points, and helper classes. Stream creation remains the responsibility of code that chooses a client, db, or collection surface and then calls `.watch(...)`. 

---

### **10. Summary**

`ChangeStream` remains a narrow driver primitive even when it is used through higher-level APIs. `Collection.watch(...)`, `Db.watch(...)`, and `MongoClient.watch(...)` are the direct driver routes; `Model.watch(...)` is a thin ORM delegation; `Mongo.collection(...)` and `Mongo.db(...)` expose raw driver objects that already know how to watch; and the service provider gives application code managed access to those same entry points without introducing a new stream abstraction. The main architectural lesson is simple: **the acquisition surface may change, but the stream contract does not**. It stays the same lazy, cursor-backed, raw-driver `ChangeStream` throughout the stack.  
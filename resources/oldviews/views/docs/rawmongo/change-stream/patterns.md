---
title: Applied Production Patterns
description: CHAPTER 15 — Applied Production Patterns & Anti-Patterns
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category: Applied Production Patterns
sourceFile: src/rawmongo/driver/change-stream.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter turns the source-level contract into production-facing guidance: which acquisition path to choose for common workloads, which patterns fit the implementation best, and which habits create subtle bugs because they conflict with how `ChangeStream` actually works. The goal is not to add new API surface. It is to help you pick the right watch scope, the right ownership model, and the right shutdown sequence based on the code that exists today.    

`ChangeStream` remains the same object regardless of how you acquire it: a lazy `EventEmitter` wrapper that stores `parent`, `pipeline`, `options`, `cursor`, `isClosed`, and `resumeToken`, then delegates actual command work to the cursor and client layers. That consistency is what makes the patterns below reliable across raw-driver, ORM, factory, and provider-managed code.   

---

### **2. Pattern Selection Matrix**

| Use case                              | Best route                                                       | Why it fits this implementation                                                 | Avoid when                                         |
| ------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------- |
| One domain collection                 | `collection.watch(...)`                                          | Smallest blast radius; collection branch delegates directly to `aggregate(...)` | You need multi-collection visibility               |
| One database, many collections        | `db.watch(...)`                                                  | One stream for one db; db branch constructs an aggregate-on-`1` cursor          | You only need one collection                       |
| Whole-cluster operational monitoring  | `client.watch(...)`                                              | Client branch sets `allChangesForCluster = true` and targets `admin.1`          | You do not need cluster scope or admin-level reach |
| ORM-centered application code         | `Model.watch(...)`                                               | Thin delegation to the model’s raw collection                                   | You need a route independent of ORM wiring         |
| Container-managed application service | `app.resolve('mongo').db().watch(...)` or `.client().watch(...)` | Keeps connection timing centralized in the provider manager                     | You are not using the service container            |

This table is fully source-backed. `Collection.watch`, `Db.watch`, and `MongoClient.watch` each return `new ChangeStream(...)`; `Model.watch(...)` delegates to `_collection().watch(...)`; and the service provider exposes manager/client/db access, not a special stream service.     

---

### **3. Pattern 1 — Collection-Scoped Domain Observer**

This is the best default for application features tied to one collection: order processors, user-profile change handlers, cache invalidators, or per-collection audit trails. The collection route is the simplest because `Collection.watch(...)` constructs the stream directly, and the collection-shaped `_initCursor()` branch delegates to `parent.aggregate(finalPipeline, this.options)`.  

```js
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const orders = client.db('app').collection('orders');

const stream = orders.watch(
  [{ $match: { operationType: 'insert' } }],
  { fullDocument: 'updateLookup', batchSize: 100 }
);

try {
  for await (const change of stream) {
    console.log(change.operationType, change.fullDocument);
    // persist stream.resumeToken after successful handling
  }
} finally {
  await stream.close();
  await client.close();
}
```

Why this pattern fits the code well:

* lazy construction means the stream is cheap to create before first use,
* collection scope uses the most direct aggregate cursor path,
* `next()` updates `stream.resumeToken` from `change._id`,
* explicit `close()` gives you a clean end-state before client shutdown.   

> **Tip**
> For domain code, start with collection scope and expand outward only when the code truly needs broader visibility.

---

### **4. Pattern 2 — Database-Scoped Cross-Collection Worker**

Use database scope when one worker needs to observe several related collections inside the same db: for example, rebuilding derived read models, tracking multiple domain aggregates, or maintaining search projections. `Db.watch(...)` constructs `ChangeStream`, and the db branch of `_initCursor()` creates an `AggregationCursor` over `${databaseName}.1` with `aggregate: 1`.   

```js
const db = client.db('app');

const stream = db.watch(
  [{ $match: { operationType: { $in: ['insert', 'update', 'delete'] } } }],
  { batchSize: 200 }
);

try {
  while (await stream.hasNext()) {
    const change = await stream.next();
    console.log(change.ns, change.operationType);
  }
} finally {
  await stream.close();
}
```

This pattern is a strong fit when you want one long-lived worker per database rather than one per collection. It is still narrower than cluster scope, but broader than collection scope. The code also aligns database watch with the driver’s database-level aggregation strategy, since `Db.aggregate(...)` uses the same conceptual `aggregate: 1` approach.  

> **Warning**
> Database watch in this implementation uses the namespace ending in `.1`. That is an internal mechanism, not a user-facing contract to build external tooling around.  

---

### **5. Pattern 3 — Cluster-Scoped Platform Monitor**

Choose cluster scope for infrastructure-level observability, compliance monitoring, or cross-database operational tooling. `MongoClient.watch(...)` returns `new ChangeStream(this, ...)`, and the client-shaped `_initCursor()` branch sets `$changeStream.allChangesForCluster = true` and builds an `AggregationCursor` over `admin.1`. The adjacent driver comment explicitly marks this route as requiring admin privileges.  

```js
const stream = client.watch(
  [{ $match: { operationType: 'delete' } }],
  { batchSize: 100 }
);

stream.on('error', (err) => {
  console.error('cluster stream error:', err);
});

stream.on('change', (change) => {
  console.log(change.ns, change.operationType);
});
```

This is the right pattern for platform services, not ordinary application features. The implementation makes cluster watch materially different from db watch, not just broader in concept. It injects `allChangesForCluster = true` and uses the admin database route.  

---

### **6. Pattern 4 — ORM-Centered Domain Streams**

When your codebase is model-oriented, `Model.watch(...)` is the cleanest acquisition path. It delegates directly to `this._collection().watch(pipeline, options)`, and `Model.native()` gives you the same raw collection when you want to cross the abstraction boundary explicitly. `MongoClient.connect()` automatically wires the connected client and default database into both `Model` and `Mongo`, which is why this route works immediately after a standard client connection.   

```js
import { MongoClient } from '#rawmongo';
import { Model } from './model.js';

class User extends Model {}

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const stream = User.watch([], { fullDocument: 'updateLookup' });

try {
  const change = await stream.next();
  console.log(change);
} finally {
  await stream.close();
  await client.close();
}
```

This pattern is ideal when you want stream acquisition to live next to the rest of your model-centric code. It is not a different stream implementation; it is only a different way to obtain the same driver `ChangeStream`.  

If model wiring is missing, the failure happens at the model layer, not inside `ChangeStream`: `_resolveClient()` throws `Database client not set. Call Model.setClient(client).` That is useful when diagnosing why a model-centered watch route failed before the stream ever started. 

---

### **7. Pattern 5 — Provider-Managed Long-Lived Service**

In application-container code, the best pattern is to let the provider-managed manager own connection timing and handle selection, while your service still owns the stream itself. `RawMongoServiceProvider` binds a `mongo` manager; `RawMongoManager.ready()` aliases `connect()`; `db()` and `client()` return standard driver handles; and `close()` tears down the managed client plus cached helper handles. It does not create a custom change-stream abstraction. 

```js
const mongo = app.resolve('mongo');
await mongo.ready();

const stream = mongo.db().collection('users').watch([], {
  batchSize: 100
});

try {
  for await (const change of stream) {
    console.log(change.operationType);
  }
} finally {
  await stream.close();
  await mongo.close();
}
```

This pattern works well for background jobs, queue workers, and boot-time application services. The important ownership rule stays the same: the manager owns connection lifecycle, but your service still owns stream lifecycle.  

---

### **8. Anti-Patterns to Avoid**

#### **8.1 Anti-pattern matrix**

| Anti-pattern                                                                | Why it conflicts with the implementation                                    | Safer replacement                                           |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Importing `ChangeStream` from package root                                  | `index.js` does not export it in this snapshot                              | Use `.watch(...)` routes or direct file import              |
| Mixing `stream.on('change')` with `next()` / `for await...of` on one stream | Both modes drain the same `this.cursor`                                     | Use one consumption style per instance                      |
| Treating `startAfter` as distinct from `resumeAfter`                        | Both are collapsed into `resumeToken`, then written back as `resumeAfter`   | Use `resumeAfter` explicitly when matching runtime behavior |
| Mutating `pipeline` or `options` after construction                         | They are stored by reference, and startup is lazy                           | Treat both inputs as immutable                              |
| Ending a session instead of closing the stream                              | `endSession()` and `stream.close()` are separate lifecycles                 | Close the stream first, then end the session                |
| Waiting for the global `observer` to tell you stream state                  | `observer` exists, but `change_stream.js` does not use it                   | Observe `change`, `error`, `close`, and client events       |
| Closing only the client or manager and assuming the stream is closed        | Only `ChangeStream.close()` sets stream `isClosed` and emits stream `close` | Close the stream explicitly before outer shutdown           |

Each row above is source-proven. The package root export list omits `ChangeStream`; event and iterator APIs share one `this.cursor`; `resumeToken` is seeded from `resumeAfter || startAfter`; `options` and `pipeline` are stored directly; `ClientSession.endSession()` is independent of `ChangeStream.close()`; the `observer` singleton is not imported by `change_stream.js`; and stream closure is separate from client or manager shutdown.     

#### **8.2 A bad example and a corrected example**

Bad:

```js
const stream = client.db('app').collection('users').watch();
stream.on('change', console.log);
const first = await stream.next(); // mixed consumption
await client.close();              // stream not explicitly closed
```

Better:

```js
const stream = client.db('app').collection('users').watch();

try {
  for await (const change of stream) {
    console.log(change);
  }
} finally {
  await stream.close();
  await client.close();
}
```

The corrected version matches the actual ownership and consumption model of the implementation.   

---

### **9. Safe Boot and Shutdown Template**

This is the most source-aligned template for long-lived stream workers:

```js
const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const session = client.startSession();
const stream = client.db('app').collection('users').watch([], { session });

try {
  await stream.hasNext(); // force lazy startup under your own try/catch
  for await (const change of stream) {
    // process change
    // persist stream.resumeToken after successful handling
  }
} finally {
  await stream.close();
  session.endSession();
  await client.close();
}
```

Why this template is strong:

* `connect()` guarantees the pool exists before command execution,
* `hasNext()` forces initialization on your schedule,
* the loop uses exactly one consumption mode,
* `resumeToken` is available on the stream instance,
* stream closure happens before session/client shutdown.    

---

### **10. Summary**

The best production patterns for `ChangeStream` are the ones that respect the code’s actual boundaries: acquire the stream from the smallest sensible scope, consume it through exactly one mode, persist `resumeToken` outside the object, and close the stream explicitly before ending the surrounding session, client, or manager. Collection scope is the safest default, db scope is the right fit for cross-collection workers, cluster scope belongs to operational tooling, and ORM/factory/provider routes are only acquisition conveniences around the same underlying stream type. 
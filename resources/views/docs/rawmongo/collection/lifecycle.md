---
title: Important Internal Machinery
description: CHAPTER 11 — Important Internal Machinery, Lifecycle Invariants & Non-Stable API
section: rawmongo-collection
docPath: rawmongo-collection
category: Important Internal Machinery
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


This chapter documents the parts of `Collection` that matter most to maintainers, wrapper authors, and advanced users: how the module is assembled internally, which invariants are clearly visible in code, which adjacent modules it depends on, and which implementation details should **not** be treated as stable public API. `Collection` is publicly exported, constructed by `Db`, returned directly by `Mongo`, and reused by `Model` as the raw collection handle beneath the ORM layer.    

### **1. Where `Collection` Sits Internally**

`Collection` is the central raw namespace handle in RawMongo. It is not the transport layer, not the session layer, and not the model layer. It is the object that binds those layers together.

#### **Internal composition map**

| Entry point                                  | What it creates or returns            | Why it matters                                            |
| -------------------------------------------- | ------------------------------------- | --------------------------------------------------------- |
| `index.js`                                   | exports `Collection`                  | top-level public API surface                              |
| `Db.collection(name)`                        | `new Collection(this, name, options)` | canonical constructor path                                |
| `new Mongo(name)` / `Mongo.collection(name)` | raw `Collection`                      | ORM-adjacent factory still returns the same driver handle |
| `Model.native()`                             | cached raw `Collection`               | ORM escape hatch back to the driver                       |
| `Collection.find()`                          | `FindCursor`                          | lazy read path                                            |
| `Collection.aggregate()`                     | `AggregationCursor`                   | lazy aggregation path                                     |
| `Collection.watch()`                         | `ChangeStream`                        | evented / async-iterable change feed                      |
| `Collection.table()` / `query()`             | `QueryBuilder`                        | fluent wrapper over the same collection                   |

That means there is one very important architectural truth: **RawMongo’s higher-level layers do not replace `Collection`; they route back into it.** `Mongo` returns it directly, `Model` caches and exposes it, and `QueryBuilder` wraps it rather than cloning its responsibilities.    

#### **ASCII view**

```text picker
MongoClient
   │
   ▼
  Db
   │
   └── collection(name)
         ▼
      Collection
         ├── execute(...)          -> MongoClient.executeCommand(...)
         ├── find(...)             -> FindCursor
         ├── aggregate(...)        -> AggregationCursor
         ├── watch(...)            -> ChangeStream
         ├── table()/query()       -> QueryBuilder
         ├── update/delete cores   -> _update() / _delete()
         └── legacy bulk adapters  -> LegacyBulkBuilder / LegacyBulkFind
```

---

### **2. Code-Proven Structural Invariants**

These are the internal facts that stay true across nearly every method in the file.

#### **2.1 The handle is intentionally tiny**

The constructor stores only:

* `db`
* `collectionName`
* `options`

It also exposes `client` and `dbName` as simple forwarding getters, and `execute()` just forwards to `db.client.executeCommand(db.databaseName, command, options)`. There is no hidden socket state, no per-collection connection cache, and no internal event emitter on `Collection` itself. 

#### **2.2 Methods fall into three implementation families**

| Family                  | Examples                                                                     | Internal pattern                               |
| ----------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------- |
| Direct command wrappers | `insertMany`, `_update`, `_delete`, `validate`, `mapReduce`, `findAndModify` | build a command object and execute it          |
| Factories               | `find`, `aggregate`, `watch`, `table`, `query`                               | return another object that owns later behavior |
| Delegators              | `rename`, `drop`, `createIndex`, `listIndexes`                               | forward into `Db` or another module            |

This matters because the extension strategy is different for each family. A method that returns a cursor or stream does **not** own the later lifecycle. A delegated method may inherit behavior from `Db` rather than from `Collection` itself.   

#### **2.3 `Collection` owns namespace context, not transport ownership**

A `Collection` can build commands for the correct namespace, but `MongoClient.executeCommand()` still owns:

* pool acquisition
* `$db` injection
* session injection
* transaction metadata injection
* connection release in `finally`

So even low-level collection helpers are still downstream from `MongoClient`.  

> **Note**
> This is why `Collection` stays cheap to allocate and why using the same collection handle does not pin a dedicated connection.

---

### **3. Important Internal Machinery**

These symbols are central to the module’s behavior, but they are **not** the stable top-level public API.

#### **3.1 Shared write cores: `_update()` and `_delete()`**

`updateOne()`, `updateMany()`, and `replaceOne()` all collapse into `_update(filter, update, options)`. That internal helper builds one `update` command, uses `upsert` and `multi` from the merged options object, executes it, and normalizes the result into:

```js picker
{
  acknowledged: true,
  modifiedCount,
  upsertedId,
  upsertedCount,
  matchedCount
}
```

Likewise, `deleteOne()`, `deleteMany()`, and deprecated `remove()` all collapse into `_delete(filter, options)`, which builds one `delete` command and returns:

```js picker
{
  acknowledged: true,
  deletedCount
}
```

 

##### **Why this matters**

If you change `_update()` or `_delete()`, you are not changing one helper. You are changing a whole family of public methods at once.

#### **3.2 `findOneAndReplace()` is not an independent path**

`findOneAndReplace(filter, replacement, options)` is just:

```js picker
return this.findOneAndUpdate(filter, replacement, options);
```

So it inherits the same command-building logic, option merge behavior, and metadata mode as `findOneAndUpdate()`. There is no separate replacement-specific validation layer inside `Collection`. 

#### **3.3 `explain()` returns a plain helper object**

`Collection.explain(verbosity)` returns an ordinary object with three async methods:

* `find(filter, options)`
* `aggregate(pipeline, options)`
* `count(filter, options)`

That helper is not a class, not cached, and not reused between calls. The `count` path is explicit in `Collection`, but the `find` and `aggregate` paths both assume a cursor-side `.explain()` method. The provided cursor implementation shown in this code snapshot does not expose a visible public `explain()` method, so those two convenience paths should be treated as **⚠️ Needs verification**. `QueryBuilder.explain()` inherits the same dependency because it also calls `collection.find(...).explain(...)` or `collection.aggregate(...).explain(...)`.   

> **Warning**
> Do not build tooling around `collection.explain().find()` or `builder.explain()` unless the cursor layer is confirmed to provide `.explain()` in your actual runtime build.

#### **3.4 Legacy bulk adapters are real entry points to internal classes**

`initializeOrderedBulkOp()` and `initializeUnorderedBulkOp()` are public methods, but they return internal compatibility types:

* `LegacyBulkBuilder`
* `LegacyBulkFind`

`LegacyBulkBuilder.execute()` returns a legacy empty-count object when no operations were queued, but for non-empty builders it delegates directly to `collection.bulkWrite(this.operations, { ordered: this.ordered, ...options })`. `LegacyBulkFind` stores modifiers such as `upsert`, `hint`, `collation`, and `arrayFilters`, then queues operations using `_addOp()`.   

##### **Why this matters**

These classes are publicly reachable behavior, but they are not stable top-level exports. Code should depend on the public initializer methods, not on the constructor names or object shapes of the internal builder classes.

---

### **4. Lifecycle Invariants**

#### **4.1 Cursor lifecycle**

The cursor layer underneath `Collection.find()` and `Collection.aggregate()` has a very explicit state machine.

| Phase             | Internal state                                                    |
| ----------------- | ----------------------------------------------------------------- |
| New cursor        | `executed = false`, `id = null`, `batch = []`, `isClosed = false` |
| First consumption | `_initialize()` builds the command and executes it                |
| Live cursor       | `id` and `batch` are populated                                    |
| Batch exhausted   | `_getMore()` runs when cursor id is still live                    |
| Explicit close    | `close()` marks closed and issues `killCursors` when needed       |
| Rewind            | allowed only before the cursor is closed                          |

`_initialize()` and `_getMore()` both pass `{ ...this.options, lazyDocuments: true }` into `executeCommand()`, which is why the cursor can deserialize BSON lazily one document at a time later in `next()`. `close()` sends `killCursors`, and `rewind()` throws `"Cursor is closed"` if you try to rewind after closure.   

#### **4.2 One visible cursor quirk**

`AbstractCursor` sets `this.isClosed = false` in the constructor **and** also defines an `isClosed()` method later on the class. Because the instance property shadows the prototype method, the method form is not reliable on actual instances in this implementation. Treat `isClosed` as internal state, not as a safe public method contract.  

> **Warning**
> This is exactly the kind of detail that belongs in “important internals,” not in stable public API assumptions.

#### **4.3 Change-stream lifecycle**

`Collection.watch()` itself is inert. The returned `ChangeStream` becomes active later.

The constructor stores:

* `parent`
* `pipeline`
* `options`
* `cursor = null`
* `isClosed = false`
* `resumeToken = options.resumeAfter || options.startAfter || null`

Then it registers a `newListener` hook: the first `"change"` listener auto-starts the stream by calling `_initCursor()` and then `_streamEvents()`. Iterator mode is also lazy, because `next()`, `hasNext()`, and async iteration initialize the cursor only when first consumed.  

#### **4.4 Scope resolution inside `ChangeStream`**

`ChangeStream._initCursor()` branches by parent type:

| Parent        | Underlying cursor strategy                                                                                                 |
| ------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `Collection`  | delegate to `parent.aggregate(finalPipeline, options)`                                                                     |
| `Db`          | create `AggregationCursor(client, \`${db}.1`, pipeline, { ...options, aggregate: 1 })`                                     |
| `MongoClient` | create `AggregationCursor(client, "admin.1", pipeline, { ...options, aggregate: 1 })` and set `allChangesForCluster: true` |

It also always writes the stored token back as `$changeStream.resumeAfter`, so `startAfter` is collapsed into the same internal resume-token path. Each emitted change with `_id` updates `resumeToken`, and `close()` closes the underlying cursor if present and emits `"close"`.   

---

### **5. Cross-Layer Invariants**

#### **5.1 `MongoClient.connect()` wires the higher-level layers automatically**

When the client connects, it sets:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* `Model._dbName = defaultDb`
* `Mongo.setDbName(defaultDb)`

That means the driver, the `Mongo` factory, and the ORM layer all converge on the same client and default database once `connect()` finishes. 

#### **5.2 `Mongo` returns a raw `Collection`, not a wrapper**

`new Mongo("users")` resolves a client and db name, then returns:

```js picker
client.db(dbName).collection(collectionName)
```

So `Mongo.collection("users")` and `db.collection("users")` converge on the same underlying driver type. 

#### **5.3 `Model.native()` also returns the raw driver handle**

`Model._collection()` caches a resolved collection handle by client/db/collection epoch, and `Model.native()` just returns that cached raw `Collection`. `Model.query()` differs because it wraps that collection in a `QueryBuilder` and passes the model class, while `Collection.table()` creates `new QueryBuilder(this)` with `modelClass = null` by constructor default.   

> **Tip**
> This is the cleanest way to reason about the stack: `Mongo` and `Model.native()` bring you back to `Collection`; `Model.query()` stays above it.

---

### **6. Non-Stable Behaviors You Should Not Depend On**

#### **6.1 Stored collection-handle options are not true per-operation defaults**

The constructor stores `this.options`, but the methods in `collection.js` shown here build behavior from their own method arguments and do not read `this.options` back as a shared default layer. That storage detail should be treated as implementation state, not as a stable cascading-options contract. 

#### **6.2 Some delegated behavior is inherited from `Db`, not from `Collection`**

Two examples matter immediately:

* `Collection.drop(options)` delegates to `Db.dropCollection(this.collectionName, options)`, but `Db.dropCollection(name)` only uses the collection name and emits `{ drop: name }`
* `Collection.rename(newName, options)` delegates into `Db.renameCollection(...)`, where `dropTarget` defaults to `options.dropTarget || false` and the command is executed on the `admin` database

So method signatures visible on `Collection` are not always the same as the actual command-shaping behavior downstream.  

#### **6.3 Collection management helpers inherit adjacent `Db` quirks**

`Db.createIndexes()` generates missing index names by mutating the original spec objects, and `Db.listIndexes()` returns only `res.cursor?.firstBatch || []`. Those are real runtime behaviors for collection-level index helpers because `Collection.createIndexes()` and `Collection.listIndexes()` delegate directly into them. 

#### **6.4 Session handling has a visible shape caveat**

`ClientSession` initializes:

```js picker
this.id = { id: new BSON.UUID() };
```

But `MongoClient.executeCommand()` injects:

```js picker
finalCommand.lsid = { id: session.id };
```

So the code, as written, appears to wrap an already wrapped session id again. That is a visible mismatch in this snapshot and should be treated as **⚠️ Needs verification**, especially for transaction-heavy code.  

#### **6.5 Legacy bulk modifiers are broader than current write-core consumption**

`LegacyBulkFind` records `hint`, `collation`, and `arrayFilters` into queued op payloads. But the current `_update()` and `_delete()` shared cores consume only `upsert`, `multi`, `limit`, and `ordered` from their own option flow. So the legacy adapter surface is broader than the clearly consumed fields in the write cores shown here.  

---

### **7. Safe Extension and Composition Patterns**

#### **7.1 Wrap public methods, not internal helpers**

If you need custom logging, metrics, tracing, or policy checks, wrap:

* `execute()`
* public CRUD helpers
* `find()` / `aggregate()` / `watch()`
* `table()` / `query()`

Do **not** patch `_update()`, `_delete()`, `LegacyBulkBuilder`, or `LegacyBulkFind` unless you are intentionally modifying internal behavior for the whole module.   

#### **7.2 Use `execute()` when command shape must be exact**

Because `execute()` forwards directly into `db.client.executeCommand(dbName, command, options)`, it is the safest extension point when you need to keep the command document and execution-options bag separate. That is especially useful when you want exact session routing or custom command fields without going through a higher-level helper’s local option-merging logic.  

#### **7.3 Cross layers through `Mongo.collection()` or `Model.native()` when needed**

If you are inside ORM-style code but need the raw driver handle, use one of the code-proven bridges:

* `Mongo.collection(name)`
* `Model.native()`

Both converge back to `Collection` without inventing a second raw driver type.  

#### **7.4 Preserve current bulk op shape if you build adapters**

The current `bulkWrite()` implementation expects update and delete-style ops in the shape:

```js picker
{ updateOne: { filter, update, ...opts } }
{ deleteOne: { filter, ...opts } }
```

That is exactly the shape emitted by `LegacyBulkFind._addOp()`, which pushes queued operations with a `filter` field. If you author your own adapter layer, matching that shape lets you interoperate with the existing bulk dispatcher.  

---

### **8. Maintainer Checklist**

Before changing this module, check these questions:

| Question                                                    | Why it matters                                                                |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Are you changing `_update()` or `_delete()`?                | you are changing multiple public methods at once                              |
| Are you relying on `collection.options` as a default layer? | the current code does not clearly make that a stable contract                 |
| Are you moving logic between `Collection` and `Db`?         | collection helpers inherit real downstream quirks                             |
| Are you adding or removing cursor methods like `explain()`? | `Collection.explain()` and `QueryBuilder.explain()` depend on them            |
| Are you touching session injection?                         | `MongoClient.executeCommand()` is the true injection point                    |
| Are you changing legacy bulk op payload keys?               | `LegacyBulkFind` and `bulkWrite()` currently agree on `filter`-based payloads |
| Are you expecting `ChangeStream` listeners to be passive?   | they currently auto-start streaming on the first `"change"` listener          |

---

### **9. Summary**

`Collection` is the raw collection hub of RawMongo, but the module only makes full sense when you see its internal edges clearly. It is created by `Db`, returned directly by `Mongo`, cached and exposed by `Model.native()`, wrapped by `QueryBuilder`, and extended into real-time behavior by `ChangeStream`. Its shared write cores, legacy bulk adapters, cursor lifecycle, and cross-layer wiring are all code-proven and worth understanding. At the same time, several details are implementation, not contract: stored handle options, delegated `Db` quirks, the legacy bulk internals, the visible session-shape mismatch, and the unresolved `cursor.explain()` dependency. Those are the lines to respect when you are documenting, extending, or refactoring the module.     

---
title: Source-Level
description: CHAPTER 6 — Source-Level Integration Maps & Execution Traces
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category: Source-Level
sourceFile: src/rawmongo/driver/change-stream.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter explains how `ChangeStream` fits into the rest of RawMongo at execution time. Earlier chapters covered the public contract, recipes, tuning, and FAQ. This chapter answers a different question:

**When a change stream actually runs, which module creates it, which module owns the cursor, which module builds the command, and which module finally sends bytes to MongoDB?**

That flow is fully visible in the provided source. `ChangeStream` itself is small: it stores scope, pipeline, options, a cursor handle, a close flag, and a resume token; it lazy-initializes an aggregation cursor and then consumes it through either iterator or event-emitter usage.

---

### **2. Integration Surface Map**

#### **2.1 Where `ChangeStream` comes from**

`ChangeStream` is not re-exported from the RawMongo package root shown in `src/rawmongo/index.js`. The root exports `MongoClient`, `Db`, `Collection`, `Admin`, ORM utilities, BSON types, and `GridFSBucket`, but not `ChangeStream`. In this snapshot, the normal access path is through `.watch(...)` methods on adjacent driver/model modules, or by importing `change_stream.js` directly.

#### **2.2 Entry-point table**

| Entry point                           | Module            | What it returns                               | Scope              |
| ------------------------------------- | ----------------- | --------------------------------------------- | ------------------ |
| `collection.watch(pipeline, options)` | `collection.js`   | `new ChangeStream(this, pipeline, options)`   | Collection         |
| `db.watch(pipeline, options)`         | `db.js`           | `new ChangeStream(this, pipeline, options)`   | Database           |
| `client.watch(pipeline, options)`     | `mongo_client.js` | `new ChangeStream(this, pipeline, options)`   | Cluster            |
| `Model.watch(pipeline, options)`      | `model.js`        | `this._collection().watch(pipeline, options)` | Model → collection |

The cluster-wide watch path is explicitly annotated as requiring admin privileges in `MongoClient.watch(...)`. Database and collection watch are narrower wrappers over the same `ChangeStream` class. Model watch is not a separate stream implementation; it delegates to the underlying collection watch path.

---

### **3. End-to-End Flow Diagram**

```text picker
Application code
    │
    ├─ collection.watch(...)
    ├─ db.watch(...)
    ├─ client.watch(...)
    └─ Model.watch(...)
           │
           ▼
     ChangeStream
       - stores parent/pipeline/options
       - cursor = null
       - resumeToken seeded
           │
           ├─ first 'change' listener
           ├─ next()
           ├─ hasNext()
           └─ for await...of
                  │
                  ▼
            _initCursor()
                  │
                  ├─ prepend $changeStream stage
                  ├─ apply resumeAfter from resumeToken
                  ├─ detect parent scope
                  └─ create/obtain aggregation cursor
                          │
                          ▼
                 AggregationCursor / Collection.aggregate
                          │
                          ├─ build aggregate command
                          ├─ default batchSize to 1000
                          └─ call client.executeCommand(...)
                                  │
                                  ▼
                           MongoClient.executeCommand(...)
                                  │
                                  ├─ attach $db
                                  ├─ inject session/txn fields if present
                                  ├─ borrow pooled connection
                                  └─ send command, release connection
```

This is the actual cross-module runtime chain proven by the codebase, not an inferred architecture diagram.

---

### **4. Exact Execution Traces**

#### **4.1 Collection-scoped trace**

##### **Call path**

```js picker
const stream = collection.watch([], options);
const change = await stream.next();
```

##### **What actually happens**

1. `collection.watch(...)` constructs `new ChangeStream(this, pipeline, options)`.
2. `ChangeStream.next()` sees that `cursor` is still `null`, so it calls `_initCursor()`.
3. `_initCursor()` detects collection scope using `this.parent.collectionName && this.parent.db`.
4. It prepends the `$changeStream` stage and delegates to `this.parent.aggregate(finalPipeline, this.options)`.
5. The returned aggregation cursor handles batching, initialization, `getMore`, BSON decode, and close behavior. `ChangeStream` only reads the next document and updates `resumeToken` from `_id`.

##### **Operational meaning**

Collection scope is the thinnest path. `ChangeStream` adds scope detection, the `$changeStream` first stage, and resume-token tracking, but collection-level command building is still delegated to the normal aggregation cursor path.

---

#### **4.2 Database-scoped trace**

##### **Call path**

```js picker
const stream = db.watch([], options);
for await (const change of stream) {
  // ...
}
```

##### **What actually happens**

1. `db.watch(...)` returns `new ChangeStream(this, pipeline, options)`.
2. `ChangeStream._initCursor()` detects db scope using `this.parent.databaseName && this.parent.client`.
3. It dynamically imports `AggregationCursor` and constructs it with namespace `${databaseName}.1`, while forcing `{ ...options, aggregate: 1 }`.
4. `AggregationCursor._buildAggCommand()` computes `aggregate: collName`, then spreads `cmdOptions` after that. Because db watch passes `aggregate: 1`, the final command’s `aggregate` field becomes `1`. It also supplies `cursor: { batchSize: cmdOptions.batchSize || 1000 }`.

##### **Operational meaning**

Database watch is not implemented as `Db.aggregate(...)` inside `ChangeStream`, even though `Db.aggregate(...)` exists elsewhere in the codebase. Instead, `ChangeStream` directly constructs `AggregationCursor` and forces the aggregate command shape itself. That is the executable behavior you should document, regardless of nearby comments.

> **Note**
> The db branch includes `const ns = \`${this.parent.databaseName}.$cmd`;`, but that local variable is not used by the runtime path. The actual namespace passed to the cursor is `${databaseName}.1`.

---

#### **4.3 Cluster-scoped trace**

##### **Call path**

```js picker
const stream = client.watch([], options);
stream.on('change', handler);
```

##### **What actually happens**

1. `MongoClient.watch(...)` returns `new ChangeStream(this, pipeline, options)` and marks the path as cluster-wide and admin-privileged in the adjacent comment.
2. The first `'change'` listener triggers the constructor’s internal `newListener` hook, which starts `_initCursor().then(() => this._streamEvents())` when there is no cursor yet.
3. `_initCursor()` detects client scope using `this.parent.connect`.
4. It sets `finalPipeline[0].$changeStream.allChangesForCluster = true`.
5. It constructs `new AggregationCursor(this.parent, 'admin.1', finalPipeline, { ...this.options, aggregate: 1 })`.
6. `_streamEvents()` then loops on `hasNext()` and `next()`, emitting `change` for each truthy document and `error` on failure while still open.

##### **Operational meaning**

Cluster scope differs in exactly two code-proven ways:

* it adds `allChangesForCluster = true`
* it runs the aggregate cursor against `admin.1` with `aggregate: 1`

---

#### **4.4 Model-centered trace**

##### **Call path**

```js picker
const stream = User.watch([], options);
```

##### **What actually happens**

1. `MongoClient.connect()` wires the connected client into the ORM layer by calling `Model.setClient(this)` and `Mongo.setClient(this)`, and it also sets the default db name into both layers. That happens automatically on successful client connection. 
2. `Model.watch(...)` delegates directly to `this._collection().watch(pipeline, options)`.
3. `_collection()` is the model-layer collection resolver/cache. `native()` returns that same raw collection handle. The resulting stream is still the ordinary driver `ChangeStream`, not a model-specific subclass.

##### **Operational meaning**

`Model.watch(...)` is a convenience path, not a different stream implementation. Once it resolves the raw collection, the rest of the flow is identical to collection-scoped watch. That keeps the behavioral surface consistent across driver and ORM usage.

---

### **5. Command Construction Trace**

#### **5.1 What `ChangeStream` adds**

Before any command reaches the wire, `ChangeStream` adds or changes these things:

| Behavior                                                 | Where it happens |
| -------------------------------------------------------- | ---------------- |
| prepends `$changeStream` stage                           | `_initCursor()`  |
| defaults `fullDocument` to `'default'`                   | `_initCursor()`  |
| folds `resumeAfter` / `startAfter` into `resumeToken`    | constructor      |
| writes `resumeToken` back as `$changeStream.resumeAfter` | `_initCursor()`  |
| sets `allChangesForCluster = true` for client scope      | `_initCursor()`  |

All of those behaviors are explicit in the source file itself.

#### **5.2 What `AggregationCursor` adds**

Once the stream has an aggregation cursor, that cursor builds the command like this:

```js picker
{
  aggregate: collName,
  pipeline: this.pipeline,
  cursor: { batchSize: cmdOptions.batchSize || 1000 },
  ...cmdOptions
}
```

Because `...cmdOptions` is spread last, db/client watch can override `aggregate` to `1` even though `collName` was computed from the namespace. That is the implementation detail that makes the db/client watch trick work. 

#### **5.3 What `MongoClient.executeCommand(...)` adds**

The final driver command path injects transport/context fields:

* always adds `$db`
* injects `lsid` when `options.session` exists
* injects `txnNumber`, `autocommit = false`, and `startTransaction = true` for active transactions when appropriate

That means change streams are session-aware through composition, not because `ChangeStream` itself manages sessions. 

---

### **6. Stable Contract vs Internal Mechanics**

#### **6.1 Public contract you can rely on**

| Contract                                              | Confirmed by code |
| ----------------------------------------------------- | ----------------- |
| `ChangeStream` extends `EventEmitter`                 | Yes               |
| supports `next()`, `hasNext()`, async iteration       | Yes               |
| supports event mode with `change`, `error`, `close`   | Yes               |
| lazily initializes the cursor                         | Yes               |
| updates `resumeToken` from `change._id`               | Yes               |
| closes the underlying cursor when `close()` is called | Yes               |

#### **6.2 Important but non-stable internals**

| Internal behavior                                                         | Why it matters                          |
| ------------------------------------------------------------------------- | --------------------------------------- |
| scope detection is duck-typed                                             | explains which branch runs              |
| `newListener` auto-start hook                                             | explains event-mode startup             |
| db scope uses `${databaseName}.1` plus `aggregate: 1`                     | explains actual aggregate command shape |
| cluster scope uses `admin.1` plus `allChangesForCluster = true`           | explains cluster-wide behavior          |
| `startAfter` is folded into `resumeToken` and re-emitted as `resumeAfter` | explains resume semantics               |

These are real behaviors, but they should be treated as implementation details rather than a compatibility guarantee unless RawMongo explicitly documents them as stable later.

---

### **7. Code-Proven Quirks You Should Document Explicitly**

#### **7.1 `startAfter` is not preserved distinctly**

The constructor sets:

```js picker
this.resumeToken = options.resumeAfter || options.startAfter || null;
```

Then `_initCursor()` writes:

```js picker
finalPipeline[0].$changeStream.resumeAfter = this.resumeToken;
```

So `startAfter` is not preserved as a separate wire-level property in this implementation. It becomes part of the same `resumeAfter` path.

#### **7.2 Package-root omission is real**

`src/rawmongo/index.js` does not export `ChangeStream`. This matters because direct root imports that expect `ChangeStream` will fail in this snapshot, even though `MongoClient`, `Db`, and `Collection` all participate in creating it. 

#### **7.3 Event mode is not listener-promise-aware**

`_streamEvents()` simply awaits `hasNext()` and `next()`, then synchronously emits `change`. It does not await async handler completion before continuing the read loop. This is one reason iterator mode is safer when you want explicit consumer-paced backpressure. 

#### **7.4 Cleanup is explicit but best-effort**

`ChangeStream.close()` awaits `cursor.close()`. The cursor layer then sends `killCursors` when a live id exists and ignores errors during that cleanup attempt. That is operationally robust, but it also means close-path transport failures are intentionally swallowed at the cursor layer. 

---

### **8. Verification Snippets**

These are small source-aligned checks you can run when validating behavior.

#### **8.1 Verify lazy initialization**

```js picker
const stream = db.watch();
console.log(stream.cursor); // null before first use

await stream.hasNext().catch(() => {});
console.log(!!stream.cursor); // true after first attempted use
```

This matches the constructor default plus lazy `_initCursor()` flow. 

#### **8.2 Verify resume-token mutation**

```js picker
const stream = collection.watch();

const before = stream.resumeToken;
const change = await stream.next();
const after = stream.resumeToken;

console.log({ before, changeId: change?._id, after });
```

`next()` only changes `resumeToken` when the returned document has `_id`.

#### **8.3 Verify package-root omission**

```js picker
import * as RawMongo from './index.js';

console.log('ChangeStream' in RawMongo); // false in this snapshot
```

That follows directly from the visible `index.js` export list. 

#### **8.4 Verify cluster-scope creation path**

```js picker
const stream = client.watch();
await stream.hasNext().catch(() => {});

// Internal inspection only:
console.log(stream.cursor?.namespace); // expected to be 'admin.1' on this path
```

This reflects the client-scope `_initCursor()` branch. Treat the namespace inspection as a debugging technique, not a stable API promise.

---

### **9. Summary**

`ChangeStream` is easiest to reason about when you stop viewing it as a standalone streaming subsystem and instead view it as a **small orchestration layer over RawMongo’s aggregation cursor stack**. The creation points are `Collection.watch(...)`, `Db.watch(...)`, `MongoClient.watch(...)`, and `Model.watch(...)`; the stream itself injects `$changeStream`, selects scope, tracks an in-memory resume token, and exposes iterator plus evented consumption; the underlying cursor builds and runs the aggregate/getMore commands; and `MongoClient.executeCommand(...)` finally injects `$db`, sessions, and transaction fields before sending the command over a pooled connection. That is the complete source-level story for this module. 
---
title: Exhaustive API Reference 
description: CHAPTER 2 — Exhaustive API Reference & Options Contract
section: rawmongo-change-stream
docPath: rawmongo/change-stream/exhaustive-api
category: Exhaustive API Reference 
sourceFile: src/rawmongo/driver/change-stream.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Purpose of This Chapter**

This chapter documents the exact callable surface of `src/rawmongo/driver/change_stream.js`: its public export, constructor contract, methods, events, option handling, return shapes, state mutations, and adjacent integration entry points. Everything here is derived from the implementation, not from assumed MongoDB-driver parity. `ChangeStream` is a file-level public export, extends `EventEmitter`, and stores the watched parent, pipeline, options, cursor handle, close state, and resume token directly on the instance.

> **Note**
> This module’s public API is intentionally small. Most of its behavior comes from how it composes with `Collection.aggregate(...)`, `AggregationCursor`, and `MongoClient.executeCommand(...)`.

---

### **2. Top-Level Export Table**

| Export         | Type  | Purpose                                                               | Stable?                    |
| -------------- | ----- | --------------------------------------------------------------------- | -------------------------- |
| `ChangeStream` | Class | Dual-mode change-stream wrapper over an underlying aggregation cursor | ✅ File-level public export |

At the file level, `ChangeStream` is exported directly from `change_stream.js`. The package root shown in `src/rawmongo/index.js` exports `MongoClient`, `Db`, `Collection`, `Admin`, ORM types, BSON types, and `GridFSBucket`, but it does **not** re-export `ChangeStream` in this snapshot.

> **Warning**
> In this codebase snapshot, `ChangeStream` should be treated as a direct file export or as an object returned by `.watch(...)` entry points. It is not a package-root named export.

---

### **3. Class Surface Summary**

#### **3.1 Member table**

| Member                                             | Kind                   | Purpose                                                          | Returns                 | Notes                                    |
| -------------------------------------------------- | ---------------------- | ---------------------------------------------------------------- | ----------------------- | ---------------------------------------- |
| `constructor(parent, pipeline = [], options = {})` | constructor            | Creates a lazy, unopened change stream bound to a watched parent | `ChangeStream` instance | Stores inputs by reference               |
| `next()`                                           | async method           | Fetches the next change document                                 | `Promise<any \| null>`  | Updates `resumeToken` from `change._id`  |
| `hasNext()`                                        | async method           | Checks whether another change is available                       | `Promise<boolean>`      | Lazily initializes cursor                |
| `[Symbol.asyncIterator]()`                         | async generator method | Enables `for await...of` consumption                             | async iterator          | Pull mode; does not emit `change` events |
| `close()`                                          | async method           | Marks stream closed, closes cursor if present, emits `close`     | `Promise<void>`         | Not chainable                            |
| `_initCursor()`                                    | async internal method  | Creates the underlying cursor based on parent shape              | `Promise<void>`         | Important internal machinery             |
| `_streamEvents()`                                  | async internal method  | Pumps changes into EventEmitter listeners                        | `Promise<void>`         | Important internal machinery             |

#### **3.2 User-relevant instance state**

| Field         | Type             | Initial value                                           | Meaning                                                     |
| ------------- | ---------------- | ------------------------------------------------------- | ----------------------------------------------------------- |
| `parent`      | object           | constructor arg                                         | Watched scope object (`MongoClient`, `Db`, or `Collection`) |
| `pipeline`    | array            | constructor arg                                         | User-supplied pipeline, stored as provided                  |
| `options`     | object           | constructor arg                                         | User-supplied options, stored as provided                   |
| `cursor`      | object or `null` | `null`                                                  | Underlying aggregation cursor handle                        |
| `isClosed`    | boolean          | `false`                                                 | Explicit stream-close flag                                  |
| `resumeToken` | any or `null`    | `options.resumeAfter \|\| options.startAfter \|\| null` | Seed token, then last seen change `_id`                     |

The constructor does not clone `pipeline` or `options`; it assigns them directly to instance fields. It also attaches a `newListener` hook that auto-starts streaming when a `change` listener is registered and no cursor exists yet.

---

### **4. Event Contract**

| Event    | Payload             | When it fires                                        | Notes                               |
| -------- | ------------------- | ---------------------------------------------------- | ----------------------------------- |
| `change` | raw change document | Each truthy change read inside `_streamEvents()`     | Event mode only                     |
| `error`  | `Error`             | `_streamEvents()` catches while stream is still open | Suppressed after `isClosed = true`  |
| `close`  | none                | `close()` is called                                  | Fired even if no cursor was created |

The auto-start behavior is wired through EventEmitter’s `newListener` event, but that hook is internal startup machinery, not the stable application-level event contract.

---

### **5. Options Object: What This File Actually Consumes**

#### **5.1 Options table**

| Option         | Type   |           Default | Meaning                                   | Notes                                                             |
| -------------- | ------ | ----------------: | ----------------------------------------- | ----------------------------------------------------------------- |
| `fullDocument` | any    |       `'default'` | Written into `$changeStream.fullDocument` | Only explicit default set by this file                            |
| `resumeAfter`  | any    |            `null` | Seeds `resumeToken`                       | Later written into `$changeStream.resumeAfter`                    |
| `startAfter`   | any    |            `null` | Also seeds `resumeToken`                  | Not preserved distinctly; folded into `resumeAfter` behavior      |
| `session`      | any    | none in this file | Forwarded to lower layers                 | Consumed later by cursor/client layers, not here                  |
| `batchSize`    | number | none in this file | Forwarded to `AggregationCursor`          | Default of `1000` is applied in cursor command building, not here |
| any other key  | any    |              none | Blindly forwarded                         | No validation in this file                                        |

`ChangeStream` itself only directly reads `fullDocument`, `resumeAfter`, and `startAfter`. Everything else is passed through unchanged to collection aggregation or to `AggregationCursor`.

#### **5.2 Important semantic caveat**

`startAfter` is not carried through as a separate wire-level option in this implementation. The constructor collapses both `resumeAfter` and `startAfter` into one field, `this.resumeToken`, and `_initCursor()` always writes that token to `$changeStream.resumeAfter`. That is the implemented behavior.

> **Warning**
> If your application depends on a strict distinction between `startAfter` and `resumeAfter`, this module does not preserve that distinction at execution time.

---

### **6. Public API**

#### **6.1 `new ChangeStream(parent, pipeline = [], options = {})`**

##### **Signature**

```js picker
new ChangeStream(parent, pipeline = [], options = {})
```

##### **Parameters**

| Parameter  | Type                                            | Required | Default | Meaning                                             |
| ---------- | ----------------------------------------------- | -------: | ------: | --------------------------------------------------- |
| `parent`   | `MongoClient \| Db \| Collection`-shaped object |      Yes |       — | Watched scope                                       |
| `pipeline` | `Array`                                         |       No |    `[]` | User pipeline stages appended after `$changeStream` |
| `options`  | `Object`                                        |       No |    `{}` | Change-stream and cursor options                    |

##### **What it does**

The constructor creates a lazy stream object. It does **not** open a cursor immediately. Instead, it stores the inputs, initializes `cursor` to `null`, `isClosed` to `false`, seeds `resumeToken` from `options.resumeAfter` or `options.startAfter`, and registers a `newListener` hook so the first `change` listener can auto-start event pumping.

##### **Side effects**

The constructor attaches an internal `newListener` handler to itself. It does not perform I/O and does not contact MongoDB directly.

##### **State changes**

Initial state after construction:

```js picker
{
  parent,
  pipeline,
  options,
  cursor: null,
  isClosed: false,
  resumeToken: options.resumeAfter || options.startAfter || null
}
```

This state is confirmed directly by the constructor body.

##### **Throws / errors**

No explicit constructor error handling exists in this file. Any failures related to invalid parent shape or lower-level execution occur later during cursor initialization or consumption, not at construction time.

##### **Resource lifecycle**

No cursor or server resource is opened here. Resource ownership starts only after `_initCursor()` runs.

##### **Runtime environment**

Node/server runtime. This file imports `EventEmitter` from `node:events` and uses dynamic module import for `./cursor.js`.

##### **Examples**

###### **Direct file-level construction**

```js picker
import { ChangeStream } from '#rawmongo';

// `collection` is assumed to be a RawMongo Collection instance.
const stream = new ChangeStream(collection, [], {
  fullDocument: 'updateLookup'
});
```

###### **Construction with a seeded token**

```js picker
import { ChangeStream } from '#rawmongo';

const stream = new ChangeStream(collection, [], {
  resumeAfter: savedResumeToken
});

console.log(stream.resumeToken); // savedResumeToken
```

> **Note**
> The constructor stores `pipeline` and `options` by reference. This file does not clone them.

---

#### **6.2 `await stream.next()`**

##### **Signature**

```js picker
await stream.next()
```

##### **Return value**

Returns whatever the underlying cursor returns for the next document. In practice, that is the raw decoded change document from the cursor layer, or `null` when exhausted/closed. `ChangeStream` does not wrap or normalize the document.

##### **What it does**

`next()` lazily initializes the cursor if needed, awaits `this.cursor.next()`, updates `this.resumeToken` from `change._id` when present, and then returns the change.

##### **Side effects**

* May open the underlying cursor on first call.
* Mutates `this.resumeToken` if the returned document has `_id`.

##### **State changes**

| Condition                       | State change               |
| ------------------------------- | -------------------------- |
| `cursor === null`               | `_initCursor()` runs       |
| returned `change` has `_id`     | `resumeToken = change._id` |
| returned `change` missing `_id` | `resumeToken` unchanged    |

##### **Throws / errors**

`next()` does not catch errors itself. Any exception from cursor initialization, server command execution, BSON decoding, or cursor fetching will reject the returned promise. The underlying cursor path throws server-side command errors as `new Error(response.errmsg)`, and command execution can also fail if the client is not connected.

##### **Examples**

###### **Pull one change**

```js picker
const stream = collection.watch([], { fullDocument: 'updateLookup' });

const change = await stream.next();

if (change) {
  console.log(change.operationType);
  console.log('resume token:', stream.resumeToken);
}
```

###### **Use `next()` in a manual loop**

```js picker
const stream = client.watch([], { fullDocument: 'default' });

try {
  while (await stream.hasNext()) {
    const change = await stream.next();
    console.log(change);
  }
} finally {
  await stream.close();
}
```

---

#### **6.3 `await stream.hasNext()`**

##### **Signature**

```js picker
await stream.hasNext()
```

##### **Return value**

Returns the boolean result from the underlying cursor’s `hasNext()` call.

##### **What it does**

It lazily initializes the cursor if one does not already exist, then delegates to `this.cursor.hasNext()`.

##### **Side effects**

May create the cursor on first use. Otherwise it only delegates.

##### **Throws / errors**

Like `next()`, it does not catch lower-layer errors. Cursor initialization or execution failures will reject the promise.

##### **Examples**

###### **Check before calling `next()`**

```js picker
const stream = db.watch([], { fullDocument: 'default' });

if (await stream.hasNext()) {
  const change = await stream.next();
  console.log(change);
}
```

###### **Short-circuit a read loop**

```js picker
const stream = collection.watch();

while (await stream.hasNext()) {
  const change = await stream.next();
  // process change
}
```

---

#### **6.4 `for await (const change of stream)`**

##### **Signature**

```js picker
for await (const change of stream) {
  // ...
}
```

Internally, this is implemented by `async *[Symbol.asyncIterator]()` on the class.

##### **What it does**

The iterator lazily initializes the cursor, then repeatedly checks `hasNext()` and yields `await next()` until the underlying cursor reports exhaustion.

##### **Important behavior**

This path is pull-based. It does not emit `change` events for each yielded document. Evented consumption and async-iterator consumption are separate access patterns over the same underlying cursor.

##### **Examples**

###### **Basic async iteration**

```js picker
const stream = collection.watch([], { fullDocument: 'updateLookup' });

try {
  for await (const change of stream) {
    console.log(change.operationType, stream.resumeToken);
  }
} finally {
  await stream.close();
}
```

###### **Stop on a condition**

```js picker
const stream = client.watch();

try {
  for await (const change of stream) {
    if (change.operationType === 'delete') break;
    console.log(change);
  }
} finally {
  await stream.close();
}
```

> **Tip**
> `for await...of` is the cleanest way to consume the stream when you want backpressure to follow your own loop body.

---

#### **6.5 `await stream.close()`**

##### **Signature**

```js picker
await stream.close()
```

##### **Return value**

Implicit `Promise<void>`. This method is not chainable.

##### **What it does**

`close()` sets `isClosed = true`, closes the underlying cursor if it exists, and emits a `close` event.

##### **Side effects**

* Prevents `_streamEvents()` from continuing.
* Delegates cursor shutdown to `cursor.close()` if a cursor exists.
* Emits `close`.

##### **Cleanup semantics**

The underlying cursor’s `close()` marks the cursor closed and, when a live server cursor id exists, sends a best-effort `killCursors` command. Errors during that cursor cleanup are swallowed by the cursor layer.

##### **Examples**

###### **Close in `finally`**

```js picker
const stream = collection.watch();

try {
  const change = await stream.next();
  console.log(change);
} finally {
  await stream.close();
}
```

###### **Close an evented stream on shutdown**

```js picker
const stream = client.watch();

stream.on('change', (change) => {
  console.log(change);
});

process.once('SIGINT', async () => {
  await stream.close();
});
```

> **Warning**
> `close()` emits `close` even if the cursor was never created. The event means the stream was closed, not necessarily that a live server cursor existed.

---

### **7. Important Internal Machinery**

#### **7.1 `_initCursor()`**

`_initCursor()` is the method that turns the lazy `ChangeStream` object into a live cursor-backed stream. It is not the user-facing entry point, but it explains nearly all public behavior.

##### **Initialization algorithm**

1. If `this.cursor` already exists, return immediately.
2. Build `finalPipeline` by prepending a `$changeStream` stage with `fullDocument: this.options.fullDocument || 'default'`.
3. If `resumeToken` exists, write it into `$changeStream.resumeAfter`.
4. Detect scope using parent shape:

   * collection scope: `parent.collectionName && parent.db`
   * db scope: `parent.databaseName && parent.client`
   * client scope: `parent.connect`
5. Create the underlying cursor accordingly.

##### **Scope behavior table**

| Parent shape             | Behavior               | Underlying cursor creation                                                                                                   |
| ------------------------ | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `collectionName && db`   | Collection-level watch | `parent.aggregate(finalPipeline, options)`                                                                                   |
| `databaseName && client` | Database-level watch   | New `AggregationCursor(client, "${db}.1", finalPipeline, { ...options, aggregate: 1 })`                                      |
| `connect`                | Cluster-level watch    | Sets `allChangesForCluster = true`, then `AggregationCursor(parent, "admin.1", finalPipeline, { ...options, aggregate: 1 })` |

This detection is duck-typed. The implementation does not use `instanceof` checks.

##### **Why DB/client watch uses namespace `.1`**

`AggregationCursor._buildAggCommand()` computes `aggregate: collName` from the namespace, but then spreads `cmdOptions` after that. Because DB/client watch passes `aggregate: 1` in options, the final command uses numeric `1`, overriding the namespace-derived collection token. That is how this module forces DB- and cluster-level aggregate command shape.

> **Note**
> A code comment inside `change_stream.js` mentions `const ns = \`${this.parent.databaseName}.$cmd`;`, but that local variable is not used by the actual implementation. The real runtime path constructs `${databaseName}.1`. Prefer the executable code over the comment.

#### **7.2 `_streamEvents()`**

This is the event-pumping loop used by the auto-start listener path. It is not part of the stable public API, but it defines how event mode behaves.

Behavior:

* exits immediately if `isClosed` is already `true`
* loops while not closed and `await hasNext()` is truthy
* reads `await next()`
* emits `change` only when the returned value is truthy
* catches errors and emits `error` only if the stream is still open

---

### **8. Not Part of the Stable API**

These details are important for understanding runtime behavior, but they should not be treated as stable application-facing API:

| Internal detail                                              | Why it matters                                            | Stability                                   |
| ------------------------------------------------------------ | --------------------------------------------------------- | ------------------------------------------- |
| `newListener` auto-start hook                                | Explains why adding a `change` listener starts the stream | Not stable public API                       |
| Duck-typed parent detection                                  | Explains scope routing                                    | Internal behavior                           |
| `_initCursor()`                                              | Explains lazy startup and cursor choice                   | Internal                                    |
| `_streamEvents()`                                            | Explains event loop semantics                             | Internal                                    |
| direct instance fields (`cursor`, `isClosed`, `resumeToken`) | Useful for debugging; mutable internal state              | User-relevant but not formally encapsulated |

The file does expose these fields on `this`, so they are visible in practice, but only the documented behavioral contract should be treated as stable.

---

### **9. Integration Entry Points**

`ChangeStream` is usually obtained from adjacent driver/model APIs rather than being instantiated manually.

#### **9.1 `MongoClient.watch(pipeline = [], options = {})`**

`MongoClient.watch(...)` returns `new ChangeStream(this, pipeline, options)`. This is the cluster-wide watch entry point and the code comment says it requires admin privileges.

```js picker
const stream = client.watch([], { fullDocument: 'updateLookup' });
```

#### **9.2 `Model.watch(pipeline, options)`**

`Model.watch(...)` delegates to the model’s resolved collection and returns that collection’s watch result. In this codebase, model watch is therefore just a higher-level route to the same `ChangeStream` behavior.

```js picker
class User extends Model {}

const stream = User.watch([], { fullDocument: 'default' });
```

#### **9.3 Collection and database watch paths**

The broader RawMongo snapshot shows `Collection` and `Db` importing `ChangeStream`, and those modules are the natural raw-driver watch entry points for collection- and database-scoped streams. `MongoClient`, `Db`, `Collection`, and `Model` therefore form the main public integration surface around this module.

> **Note**
> Chapter 1 covered the conceptual differences between collection, database, and cluster scope. This chapter focuses on the exact API contract.

---

### **10. Return Shapes and Normalization Rules**

#### **10.1 What `ChangeStream` returns**

| API            | Return shape                     | Normalized by this module? |
| -------------- | -------------------------------- | -------------------------- |
| `next()`       | raw change document or `null`    | No                         |
| `hasNext()`    | boolean                          | No custom normalization    |
| async iterator | sequence of raw change documents | No                         |
| `close()`      | `Promise<void>`                  | No payload                 |

The cursor layer decodes BSON into JavaScript documents and may apply a cursor transform, but `ChangeStream` itself does not reshape the change document. Its only document-level mutation is copying `_id` into `resumeToken`.

#### **10.2 Session and transaction propagation**

`ChangeStream` does not inject session or transaction fields on its own. It forwards options into cursor creation. Later, `AbstractCursor._initialize()` passes execution options to `client.executeCommand(...)`, and `MongoClient.executeCommand(...)` injects `lsid`, `txnNumber`, `autocommit`, and `startTransaction` when a session is present and active.

This means:

* session support exists through option forwarding
* transaction attachment is a lower-layer responsibility
* the `ChangeStream` class itself is not a transaction manager

---

### **11. Precise Behavior Matrix**

| Question                                            | Actual behavior                 |
| --------------------------------------------------- | ------------------------------- |
| Does construction open a server cursor?             | No                              |
| Are `pipeline` and `options` cloned?                | No, stored by reference         |
| Is `$changeStream` prepended automatically?         | Yes                             |
| Default `fullDocument` value?                       | `'default'`                     |
| Does `startAfter` stay distinct from `resumeAfter`? | No                              |
| Does iterator mode emit `change` events too?        | No                              |
| Does event mode auto-start?                         | Yes, on first `change` listener |
| Does `next()` update `resumeToken`?                 | Yes, from `change._id`          |
| Does `close()` close the cursor if present?         | Yes                             |
| Is `close()` chainable?                             | No                              |
| Is `ChangeStream` package-root exported here?       | No                              |

All entries above come directly from executable code in the module and its immediate dependencies.

---

### **12. Summary**

`ChangeStream` exposes a deliberately compact API: construct or obtain the stream, consume it with `next()`, `hasNext()`, async iteration, or event listeners, and close it explicitly when finished. The implementation is lazy, dual-mode, and thin. It adds a `$changeStream` stage, chooses scope from the parent object, forwards almost all options to lower layers, tracks the latest `_id` as `resumeToken`, and delegates actual command execution, batching, decoding, and session injection to `AggregationCursor` and `MongoClient`.
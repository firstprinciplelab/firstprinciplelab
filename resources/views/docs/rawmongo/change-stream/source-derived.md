---
title: Source Derived
description: CHAPTER 17 — Source-Derived Type Contracts & Pseudo-Declaration Reference
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category: Source-Derived
sourceFile: src/rawmongo/driver/change-stream.js
tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter translates the JavaScript implementation of `driver/change_stream.js` into **source-derived type contracts**. These are not shipped TypeScript declarations and should not be treated as proof that RawMongo currently includes a `.d.ts` file. They are documentation-grade pseudo-types that describe what the code accepts, stores, returns, mutates, emits, and delegates. The class itself is plain JavaScript, extends `EventEmitter`, and exports one file-level symbol: `ChangeStream`. 

> **Note**
> The pseudo-types below are intentionally conservative. They describe only what the code proves: constructor defaults, instance fields, event names, parent-shape routing, option keys read directly by this file, and cursor methods called by this file. 

---

### **2. Export-Level Pseudo Declaration**

```ts picker
export class ChangeStream extends EventEmitter {
  constructor(
    parent: WatchParent,
    pipeline?: object[],
    options?: ChangeStreamOptions
  );

  parent: WatchParent;
  pipeline: object[];
  options: ChangeStreamOptions;
  cursor: ChangeStreamCursor | null;
  isClosed: boolean;
  resumeToken: unknown | null;

  next(): Promise<unknown | null>;
  hasNext(): Promise<boolean>;
  [Symbol.asyncIterator](): AsyncGenerator<unknown, void, unknown>;
  close(): Promise<void>;

  // Important internal machinery, not stable public API:
  _initCursor(): Promise<void>;
  _streamEvents(): Promise<void>;
}
```

This declaration reflects the real public class shape: the constructor stores `parent`, `pipeline`, `options`, `cursor`, `isClosed`, and `resumeToken`; `next()`, `hasNext()`, async iteration, and `close()` are implemented as methods; `_initCursor()` and `_streamEvents()` are visible methods but are internal control-flow machinery. 

---

### **3. Constructor Contract**

#### **3.1 Source-derived signature**

```ts picker
new ChangeStream(
  parent: WatchParent,
  pipeline = [],
  options = {}
)
```

#### **3.2 Effective runtime initialization**

```ts picker
this.parent = parent;
this.pipeline = pipeline;
this.options = options;
this.cursor = null;
this.isClosed = false;
this.resumeToken = options.resumeAfter || options.startAfter || null;
```

The constructor is lazy. It does not call `aggregate()`, does not dynamically import `AggregationCursor`, and does not execute a database command. It only stores fields and registers a `newListener` hook that starts event mode when the first `change` listener is added. 

#### **3.3 Pseudo type**

```ts picker
type ChangeStreamConstructor = new (
  parent: WatchParent,
  pipeline?: object[],
  options?: ChangeStreamOptions
) => ChangeStream;
```

> **Warning**
> `pipeline` and `options` are stored by reference. The constructor does not clone or freeze either input. Because startup is lazy, mutations before first consumption can affect the stream’s eventual initialization. 

---

### **4. Parent Shape Contract**

`ChangeStream` does not use `instanceof`. It chooses behavior by checking the runtime shape of `parent`.

```ts picker
type WatchParent =
  | CollectionLikeParent
  | DbLikeParent
  | MongoClientLikeParent;
```

#### **4.1 Collection-like parent**

```ts picker
interface CollectionLikeParent {
  collectionName: string;
  db: unknown;
  aggregate(
    pipeline: object[],
    options?: ChangeStreamOptions
  ): ChangeStreamCursor;
}
```

This branch is selected when `parent.collectionName && parent.db` is truthy. The stream initializes by calling `parent.aggregate(finalPipeline, this.options)`. 

The real `Collection` class has `collectionName`, `db`, `client`, `dbName`, `aggregate(...)`, and `watch(...)`, and `watch(...)` returns `new ChangeStream(this, pipeline, options)`. 

#### **4.2 Database-like parent**

```ts picker
interface DbLikeParent {
  databaseName: string;
  client: MongoClientLikeParent;
}
```

This branch is selected when `parent.databaseName && parent.client` is truthy. The stream dynamically imports `AggregationCursor` and constructs one using namespace `${databaseName}.1` with `{ ...options, aggregate: 1 }`. 

The real `Db` class exposes `watch(pipeline = [], options = {})`, which returns `new ChangeStream(this, pipeline, options)`, and its own `aggregate(...)` uses the same conceptual database-level namespace ending in `.1` with `aggregate: 1`. 

#### **4.3 MongoClient-like parent**

```ts picker
interface MongoClientLikeParent {
  connect: (...args: any[]) => unknown;
}
```

This branch is selected when `parent.connect` is truthy. The stream sets `$changeStream.allChangesForCluster = true`, then constructs an `AggregationCursor` over `admin.1` with `{ ...options, aggregate: 1 }`. 

The real `MongoClient.watch(pipeline = [], options = {})` returns `new ChangeStream(this, pipeline, options)`, and the adjacent comment marks it as a cluster-wide path requiring admin privileges. 

> **Warning**
> These parent types are shape contracts, not formal interfaces enforced by the runtime. An object with the wrong partial shape can reach a later failure because `_initCursor()` has no explicit final “unsupported parent” error branch. 

---

### **5. Options Contract**

#### **5.1 Source-derived options type**

```ts picker
interface ChangeStreamOptions {
  fullDocument?: unknown;
  resumeAfter?: unknown;
  startAfter?: unknown;

  // Forwarded to cursor / command layers when present:
  batchSize?: number;
  session?: unknown;

  // Other keys are forwarded, not validated by this file.
  [key: string]: unknown;
}
```

`ChangeStream` itself directly reads only `fullDocument`, `resumeAfter`, and `startAfter`. It forwards the options object into the collection aggregate path or into the manually constructed `AggregationCursor` options for database and cluster scope. 

The cursor layer then uses options such as `batchSize` while building aggregate and `getMore` commands, and command execution later reads `session` for logical session and transaction metadata injection.  

#### **5.2 Directly consumed option keys**

| Option         | Pseudo type | Default / behavior                                                       |
| -------------- | ----------- | ------------------------------------------------------------------------ |
| `fullDocument` | `unknown`   | Used as `$changeStream.fullDocument`; defaults to `'default'` when falsy |
| `resumeAfter`  | `unknown`   | Seeds `resumeToken`                                                      |
| `startAfter`   | `unknown`   | Also seeds `resumeToken`                                                 |
| `batchSize`    | `number`    | Not read by `ChangeStream`; forwarded to cursor layer                    |
| `session`      | `unknown`   | Not read by `ChangeStream`; forwarded to command execution context       |

#### **5.3 Important semantic type caveat**

```ts picker
resumeToken = options.resumeAfter || options.startAfter || null;
```

This means the runtime does not preserve a distinct `startAfter` field. `_initCursor()` later writes the stored token into `$changeStream.resumeAfter` regardless of whether it originally came from `resumeAfter` or `startAfter`. 

> **Warning**
> A TypeScript declaration that models `startAfter` as a distinct execution behavior would be misleading for this snapshot. The code collapses both options into the same `resumeToken` field. 

---

### **6. Cursor Contract Required by `ChangeStream`**

`ChangeStream` only requires a small subset of cursor behavior.

```ts picker
interface ChangeStreamCursor {
  next(): Promise<unknown | null>;
  hasNext(): Promise<boolean>;
  close(): Promise<void>;
}
```

The real cursor implementation is much larger. `AbstractCursor` owns execution state, cursor id, batch arrays, lazy BSON deserialization, `getMore`, `killCursors`, and async iteration. But `ChangeStream` only calls `cursor.next()`, `cursor.hasNext()`, and `cursor.close()`.  

> **Tip**
> This small cursor contract is why fake cursors are enough for most `ChangeStream` unit tests.

---

### **7. Method Return Contracts**

#### **7.1 `next()`**

```ts picker
next(): Promise<unknown | null>
```

Runtime behavior:

1. Initializes the cursor if needed.
2. Awaits `this.cursor.next()`.
3. If the returned change has `_id`, assigns `this.resumeToken = change._id`.
4. Returns the change document directly.

`next()` does not wrap or hydrate the change document. Any BSON decode happens in the cursor layer before the document reaches the stream.  

#### **7.2 `hasNext()`**

```ts picker
hasNext(): Promise<boolean>
```

Runtime behavior:

1. Initializes the cursor if needed.
2. Delegates to `this.cursor.hasNext()`.

No stream-level state mutation occurs except possible lazy cursor creation. 

#### **7.3 `[Symbol.asyncIterator]()`**

```ts picker
[Symbol.asyncIterator](): AsyncGenerator<unknown, void, unknown>
```

Runtime behavior:

1. Initializes the cursor if needed.
2. Repeatedly checks `hasNext()`.
3. Yields `await next()`.

Async iteration consumes the same underlying cursor used by event mode and manual `next()` calls. 

#### **7.4 `close()`**

```ts picker
close(): Promise<void>
```

Runtime behavior:

1. Sets `isClosed = true`.
2. If `cursor` exists, awaits `cursor.close()`.
3. Emits `close`.

The real cursor close path marks the cursor closed and sends `killCursors` when a live cursor id exists, swallowing cleanup errors.  

---

### **8. Event Type Contract**

`ChangeStream` extends `EventEmitter`, so event names are string-based. The implementation uses these user-visible events:

```ts picker
type ChangeStreamEvent = 'change' | 'error' | 'close';
```

#### **8.1 Pseudo overloads**

```ts picker
on(event: 'change', listener: (change: unknown) => void): this;
on(event: 'error', listener: (error: Error) => void): this;
on(event: 'close', listener: () => void): this;
```

#### **8.2 Event behavior**

| Event    | Payload type | Emitted by                    | Notes                                                       |
| -------- | ------------ | ----------------------------- | ----------------------------------------------------------- |
| `change` | `unknown`    | `_streamEvents()`             | Emitted for each truthy change                              |
| `error`  | `Error`      | `_streamEvents()` catch block | Emitted only if stream is not closed                        |
| `close`  | none         | `close()`                     | Emitted after setting `isClosed` and cursor cleanup attempt |

The constructor also listens to EventEmitter’s internal `newListener` event, but application code should not treat that as the stream’s public event contract. It is only the implementation hook that starts event mode when a `change` listener is added. 

---

### **9. Change Document Type**

The stream returns raw decoded change documents from the cursor path. The source does not define a formal change-document schema, so the safest pseudo-type is:

```ts picker
type ChangeDocument = Record<string, unknown>;
```

The only field inspected by `ChangeStream` is `_id`.

```ts picker
interface ChangeDocumentWithOptionalId {
  _id?: unknown;
  [key: string]: unknown;
}
```

When `_id` is truthy, `next()` assigns it to `resumeToken`. If `_id` is missing or falsy, `resumeToken` remains unchanged. 

> **Note**
> The stream does not create `operationType`, `ns`, `fullDocument`, or any other change-document field. Those are returned by the server and decoded by the cursor layer. `ChangeStream` only observes `_id`.  

---

### **10. Acquisition Pseudo-Types**

#### **10.1 Collection watch**

```ts picker
interface Collection {
  watch(
    pipeline?: object[],
    options?: ChangeStreamOptions
  ): ChangeStream;
}
```

The real `Collection.watch(...)` returns `new ChangeStream(this, pipeline, options)`. 

#### **10.2 Database watch**

```ts picker
interface Db {
  watch(
    pipeline?: object[],
    options?: ChangeStreamOptions
  ): ChangeStream;
}
```

The real `Db.watch(...)` returns `new ChangeStream(this, pipeline, options)`. 

#### **10.3 Client watch**

```ts picker
interface MongoClient {
  watch(
    pipeline?: object[],
    options?: ChangeStreamOptions
  ): ChangeStream;
}
```

The real `MongoClient.watch(...)` returns `new ChangeStream(this, pipeline, options)`. 

#### **10.4 Model watch**

```ts picker
interface ModelStatic {
  watch(
    pipeline?: object[],
    options?: ChangeStreamOptions
  ): ChangeStream;
}
```

The real `Model.watch(pipeline, options)` delegates to `this._collection().watch(pipeline, options)`, so it returns the same stream type through a model-layer acquisition route. 

#### **10.5 Factory watch through `Mongo`**

```ts picker
class Mongo {
  constructor(
    collectionName: string,
    options?: { dbName?: string; client?: unknown }
  ): Collection;
}
```

This is unusual but code-proven: `new Mongo(name)` returns `client.db(dbName).collection(collectionName)`, a raw driver `Collection`, not a `Mongo` instance. Watch support on this path therefore comes from the returned collection’s `.watch(...)`.  

---

### **11. Package Root Export Type Boundary**

A root-level declaration for this snapshot should **not** include `ChangeStream` as a named root export.

```ts picker
// Present in index.js:
export { MongoClient } from './driver/mongo_client.js';
export { Db } from './driver/db.js';
export { Collection } from './driver/collection.js';
export { Admin } from './driver/admin.js';

// Not present in index.js:
export { ChangeStream } from './driver/change_stream.js';
```

The package root exports core driver types, ORM types, cache/security/session/tooling helpers, BSON types, and `GridFSBucket`, but it does not export `ChangeStream` in the provided code. 

> **Warning**
> A generated `.d.ts` that root-exports `ChangeStream` would not match this snapshot’s package surface. File-level import or `.watch(...)` acquisition is the accurate documented route.  

---

### **12. Runtime Error Type Boundaries**

`ChangeStream` itself does not define custom error classes. Errors that surface through it typically come from adjacent layers.

```ts picker
type ChangeStreamFailure =
  | Error; // no custom subclass in this file
```

Important visible messages from adjacent layers include:

| Layer                    | Exact / effective error text                                       |
| ------------------------ | ------------------------------------------------------------------ |
| client command execution | `Client must be connected before running operations`               |
| model acquisition        | `Database client not set. Call Model.setClient(client).`           |
| factory acquisition      | `Mongo: Client not connected. Call Mongo.setClient(client) first.` |
| factory db acquisition   | `Mongo: Client not connected.`                                     |
| cursor command failure   | `new Error(response.errmsg)`                                       |

These errors come from `MongoClient`, `Model`, `Mongo`, and `AbstractCursor`, not from custom logic inside `ChangeStream`.    

---

### **13. Complete Pseudo Declaration Block**

The following block is the most compact source-derived declaration for documentation and internal review:

```ts picker
import { EventEmitter } from 'node:events';

export type ChangeDocument = Record<string, unknown>;

export interface ChangeStreamOptions {
  fullDocument?: unknown;
  resumeAfter?: unknown;
  startAfter?: unknown;
  batchSize?: number;
  session?: unknown;
  [key: string]: unknown;
}

export interface ChangeStreamCursor {
  next(): Promise<ChangeDocument | null>;
  hasNext(): Promise<boolean>;
  close(): Promise<void>;
}

export interface CollectionLikeParent {
  collectionName: string;
  db: unknown;
  aggregate(
    pipeline: object[],
    options?: ChangeStreamOptions
  ): ChangeStreamCursor;
}

export interface DbLikeParent {
  databaseName: string;
  client: unknown;
}

export interface MongoClientLikeParent {
  connect: (...args: any[]) => unknown;
}

export type WatchParent =
  | CollectionLikeParent
  | DbLikeParent
  | MongoClientLikeParent;

export class ChangeStream extends EventEmitter {
  constructor(
    parent: WatchParent,
    pipeline?: object[],
    options?: ChangeStreamOptions
  );

  parent: WatchParent;
  pipeline: object[];
  options: ChangeStreamOptions;
  cursor: ChangeStreamCursor | null;
  isClosed: boolean;
  resumeToken: unknown | null;

  next(): Promise<ChangeDocument | null>;
  hasNext(): Promise<boolean>;
  [Symbol.asyncIterator](): AsyncGenerator<ChangeDocument | null, void, unknown>;
  close(): Promise<void>;

  /** Internal control flow; not stable public API. */
  _initCursor(): Promise<void>;

  /** Internal event pump; not stable public API. */
  _streamEvents(): Promise<void>;
}
```

> **Note**
> This block is documentation-only. It intentionally uses broad `unknown` types where the JavaScript source does not define a stricter schema. Narrowing these types would require either explicit code-level validation or an external type contract not present in this snapshot. 

---

### **14. Type-Safety Guidance for Consumers**

#### **14.1 Narrow the change document in application code**

Because `ChangeStream` returns raw change documents, application code should validate or narrow fields before relying on them.

```js
const change = await stream.next();

if (change && change.operationType === 'insert') {
  console.log(change.fullDocument);
}
```

This matches the runtime: the stream returns whatever the cursor returns and only inspects `_id`. 

#### **14.2 Do not assume model hydration**

`Model.watch(...)` returns the raw collection watch result. The stream does not hydrate change documents into model instances.  

```js
const stream = User.watch();

const change = await stream.next();
// `change` is a raw change document, not `new User(...)`.
```

#### **14.3 Preserve option mutability carefully**

Since the constructor stores `options` directly, a type system cannot protect against mutation unless application code freezes or copies options before passing them.

```js
const options = Object.freeze({
  fullDocument: 'updateLookup',
  batchSize: 100
});

const stream = collection.watch([], options);
```

The freeze is an application-level guard, not something `ChangeStream` performs. 

---

### **15. Summary**

A precise type contract for `ChangeStream` must stay broad and honest. The source proves a lazy `EventEmitter` class with a small set of fields, a tiny cursor contract, three duck-typed parent shapes, a small directly consumed options subset, raw change-document returns, and simple event names. Anything stricter than that would be an application-level wrapper or a future library-level type declaration, not the behavior shown in this JavaScript snapshot.      

Reply: “Begin Chapter 18” to continue.

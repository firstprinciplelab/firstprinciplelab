---
title: Type Contract Sketch 
description: CHAPTER 20 — Type Contract Sketch & Adapter Interface Design
section: rawmongo-collection
docPath: rawmongo-collection
category: Type Contract Sketch 
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
This chapter provides a **documentation-only type contract** for `Collection`. RawMongo’s provided source is JavaScript, not a visible `.d.ts` file, so the shapes below are not official TypeScript declarations. They are a precise adapter-oriented sketch of what the code proves: which objects a collection method expects, which result shapes it creates, which wrappers it returns, and where a mock or wrapper must preserve behavior to remain compatible. `Collection` is publicly exported from the package root, constructed by `Db.collection(name, options)`, and implemented as a lightweight class storing `db`, `collectionName`, and `options`.  

---

### **1. Purpose of This Contract Sketch**

Use this chapter when you are building:

* documentation examples
* test doubles
* service/repository wrappers
* migration shims
* optional TypeScript declaration files
* custom observability or policy wrappers around `Collection`

The goal is not to invent a stricter API than the source provides. The goal is to make the existing runtime contract easier to model.

> **Warning**
> The signatures below are **descriptive**, not normative. They reflect the current JavaScript implementation. If the implementation changes, these sketches should change with it.

---

### **2. Core Structural Contract**

#### **2.1 Minimal collection instance shape**

```ts picker
interface RawMongoCollectionLike {
  db: RawMongoDbLike;
  collectionName: string;
  options: Record<string, unknown>;

  readonly client: RawMongoClientLike;
  readonly dbName: string;

  execute(command: Record<string, unknown>, options?: Record<string, unknown>): Promise<unknown>;
}
```

This maps directly to the constructor and getters:

* `constructor(db, name, options = {})`
* `this.db = db`
* `this.collectionName = name`
* `this.options = options`
* `client` returns `this.db.client`
* `dbName` returns `this.db.databaseName`
* `execute()` forwards to `db.client.executeCommand(db.databaseName, command, options)` 

#### **2.2 Required parent `Db` shape**

A `Collection` only needs a parent object with enough database context to satisfy the code paths it uses:

```ts picker
interface RawMongoDbLike {
  client: RawMongoClientLike;
  databaseName: string;

  createIndex?(collectionName: string, keys: object, options?: object): Promise<unknown>;
  createIndexes?(collectionName: string, specs: object[], options?: object): Promise<unknown>;
  dropIndex?(collectionName: string, indexName: string, options?: object): Promise<unknown>;
  dropIndexes?(collectionName: string, options?: object): Promise<unknown>;
  listIndexes?(collectionName: string, options?: object): Promise<object[]>;
  indexInformation?(collectionName: string, options?: object): Promise<Record<string, unknown>>;
  renameCollection?(from: string, to: string, options?: object): Promise<unknown>;
  dropCollection?(name: string): Promise<unknown>;
}
```

Only `client` and `databaseName` are required for the constructor, getters, `execute()`, `find()`, `aggregate()`, and many direct helpers. Index, rename, and drop helpers require the corresponding delegated `Db` methods because `Collection` forwards those calls into `Db`. 

#### **2.3 Required client shape**

```ts picker
interface RawMongoClientLike {
  executeCommand(
    dbName: string,
    command: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<unknown>;
}
```

For tests and wrappers, this is the most important client contract. `Collection.execute()` calls `executeCommand()`, and `MongoClient.executeCommand()` is also the layer that adds `$db`, session fields, and transaction fields when an execution-options bag is preserved. 

---

### **3. Cursor and Stream Return Contracts**

#### **3.1 `find()` return contract**

```ts picker
interface RawMongoFindCursorLike<T = unknown> extends AsyncIterable<T> {
  next(): Promise<T | null>;
  hasNext(): Promise<boolean>;
  toArray(): Promise<T[]>;
  forEach(fn: (doc: T) => unknown | Promise<unknown>): Promise<void>;
  map<U>(fn: (doc: T) => U): RawMongoFindCursorLike<U>;

  close(): Promise<void>;
  rewind(): this;

  limit(n: number): this;
  sort(spec: object): this;
  skip(n: number): this;
  project(spec: object): this;
  batchSize(n: number): this;
  maxTimeMS(ms: number): this;
  comment(text: string): this;
  collation(spec: object): this;
  hint(spec: object): this;
}
```

`Collection.find(filter, options)` returns `new FindCursor(...)`, and the cursor implementation supports async iteration, `toArray()`, `forEach()`, `map()`, cleanup, and common find modifiers. The command is lazy and initializes when the cursor is consumed, not when `find()` is called.  

#### **3.2 `aggregate()` return contract**

```ts picker
interface RawMongoAggregationCursorLike<T = unknown> extends AsyncIterable<T> {
  next(): Promise<T | null>;
  hasNext(): Promise<boolean>;
  toArray(): Promise<T[]>;
  forEach(fn: (doc: T) => unknown | Promise<unknown>): Promise<void>;
  map<U>(fn: (doc: T) => U): RawMongoAggregationCursorLike<U>;

  close(): Promise<void>;
  rewind(): this;

  batchSize(n: number): this;
  maxTimeMS(ms: number): this;
  comment(text: string): this;
  collation(spec: object): this;
  hint(spec: object): this;
  allowDiskUse(value: boolean): this;
}
```

`Collection.aggregate(pipeline, options)` returns `new AggregationCursor(...)`. Like `FindCursor`, it is lazy and cursor-owned after return.  

#### **3.3 `watch()` return contract**

```ts picker
interface RawMongoChangeStreamLike<TChange = unknown> extends AsyncIterable<TChange> {
  parent: unknown;
  pipeline: object[];
  options: Record<string, unknown>;
  cursor: RawMongoAggregationCursorLike<TChange> | null;
  isClosed: boolean;
  resumeToken: unknown | null;

  next(): Promise<TChange | null>;
  hasNext(): Promise<boolean>;
  close(): Promise<void>;

  on(event: "change", listener: (change: TChange) => void): this;
  on(event: "error", listener: (error: Error) => void): this;
  on(event: "close", listener: () => void): this;
}
```

`Collection.watch()` returns `new ChangeStream(this, pipeline, options)`. The change stream stores `resumeToken = options.resumeAfter || options.startAfter || null`, auto-starts on the first `"change"` listener, initializes collection-scoped streams through `parent.aggregate(...)`, updates `resumeToken` from `change._id`, and closes the underlying cursor in `close()`. 

> **Warning**
> Because the first `"change"` listener starts streaming, a mock that does nothing on `.on("change", ...)` may hide production behavior.

---

### **4. Normalized Write Result Contracts**

#### **4.1 Insert results**

```ts picker
interface InsertOneResultLike {
  acknowledged: boolean;
  insertedId: unknown;
}

interface InsertManyResultLike {
  acknowledged: boolean;
  insertedCount: number;
  insertedIds: Record<number, unknown>;
}
```

`insertOne()` delegates to `insertMany([doc], options)` and returns `{ acknowledged, insertedId }`. `insertMany()` assigns missing `_id` values onto input documents, executes an insert command, and returns `{ acknowledged: true, insertedCount: res.n, insertedIds }`. 

#### **4.2 Update and replacement results**

```ts picker
interface UpdateResultLike {
  acknowledged: boolean;
  modifiedCount: number | undefined;
  upsertedId: unknown | null;
  upsertedCount: number;
  matchedCount: number | undefined;
}
```

`updateOne()`, `updateMany()`, and `replaceOne()` all route through `_update()`, which returns this normalized object. `replaceOne()` does not have a separate replacement-specific command builder; it uses the same shared update core. 

#### **4.3 Delete results**

```ts picker
interface DeleteResultLike {
  acknowledged: boolean;
  deletedCount: number | undefined;
}
```

`deleteOne()`, `deleteMany()`, and deprecated `remove()` all route through `_delete()`, which returns `{ acknowledged: true, deletedCount: res.n }`. 

#### **4.4 Bulk result**

```ts picker
interface BulkWriteResultLike {
  insertedCount: number;
  matchedCount: number;
  modifiedCount: number;
  deletedCount: number;
  upsertedCount: number;
  upsertedIds: Record<number, unknown>;
  insertedIds: Record<number, unknown>;
}
```

`bulkWrite()` constructs this accumulator object in memory and updates it while sequentially dispatching each operation to collection helpers. It is not a raw bulk command reply. 

> **Warning**
> `upsertedCount` is initialized in the accumulator but is not incremented in the current implementation, even when `upsertedIds` is populated.

---

### **5. Atomic Helper Result Contracts**

#### **5.1 Default document-returning mode**

```ts picker
type FindOneAndUpdateDefault<T = unknown> = Promise<T | null>;
type FindOneAndReplaceDefault<T = unknown> = Promise<T | null>;
type FindOneAndDeleteDefault<T = unknown> = Promise<T | null>;
```

By default, the atomic helpers return `res.value`. `findOneAndReplace()` delegates directly to `findOneAndUpdate(filter, replacement, options)`. 

#### **5.2 Metadata mode**

```ts picker
interface FindAndModifyRawResultLike<T = unknown> {
  ok?: number;
  value?: T | null;
  lastErrorObject?: unknown;
  errmsg?: string;
  [key: string]: unknown;
}
```

When `includeResultMetadata` is truthy, `findOneAndUpdate()` and `findOneAndDelete()` return the raw command result. `findOneAndUpdate()` explicitly throws `Error(res.errmsg)` when the result is missing or `ok === 0`; `findOneAndDelete()` does not include the same explicit check in the collection file. 

---

### **6. Builder Bridge Contract**

#### **6.1 Collection-created builder**

```ts picker
interface RawCollectionQueryBuilderLike<T = unknown> {
  collection: RawMongoCollectionLike;
  modelClass: null;
  cacheEngine: null;

  where(...args: unknown[]): this;
  orderBy(field: string, direction?: string): this;
  limit(n: number): this;
  skip(n: number): this;
  project(spec: object): this;

  get(): Promise<T[]>;
  first(): Promise<T | null>;
  paginate(perPage?: number, page?: number): Promise<unknown>;
  lazy(): AsyncIterable<T>;

  dump(): this;
  dd(): never;
}
```

`Collection.table()` returns `new QueryBuilder(this)`, and the builder constructor defaults `modelClass` and `cache` to `null`. This is why collection-created builders are raw-document builders, while `Model.query()` passes a model class and cache engine into the same builder class.  

> **Warning**
> `dd()` calls `process.exit(1)` in the builder implementation. Treat it as a process-ending debug method, not a harmless logger.

#### **6.2 Adapter implication**

A wrapper that implements `table()` should preserve this distinction:

```js
table() {
  return new QueryBuilder(this);
}
```

Do not silently inject a model class into a raw collection builder. That would change the layer semantics.

---

### **7. Legacy Bulk Adapter Contract**

#### **7.1 Builder shape**

```ts picker
interface LegacyBulkBuilderLike {
  insert(doc: object): this;
  find(query: object): LegacyBulkFindLike;
  execute(options?: object): Promise<LegacyEmptyBulkResultLike | BulkWriteResultLike>;
}

interface LegacyBulkFindLike {
  upsert(): this;
  hint(hintSpec: object): this;
  collation(spec: object): this;
  arrayFilters(filters: unknown[]): this;

  update(updateMods: object): LegacyBulkBuilderLike;
  updateOne(updateMods: object): LegacyBulkBuilderLike;
  replaceOne(replacement: object): LegacyBulkBuilderLike;
  remove(): LegacyBulkBuilderLike;
  removeOne(): LegacyBulkBuilderLike;
}

interface LegacyEmptyBulkResultLike {
  ok: 1;
  nInserted: 0;
  nUpserted: 0;
  nMatched: 0;
  nModified: 0;
  nRemoved: 0;
}
```

`initializeOrderedBulkOp()` and `initializeUnorderedBulkOp()` return `LegacyBulkBuilder`. Empty builders return the legacy count object. Non-empty builders delegate to `collection.bulkWrite(this.operations, { ordered: this.ordered, ...options })`. `LegacyBulkFind._addOp()` queues operations in the `{ [type]: { filter, ...payload, ...options } }` shape expected by `bulkWrite()`. 

#### **7.2 Adapter implication**

If you mock or wrap legacy bulk behavior, preserve the two return modes:

```js
const empty = await collection.initializeOrderedBulkOp().execute();
// legacy empty object

const nonEmpty = await collection
  .initializeOrderedBulkOp()
  .insert({ email: "a@example.com" })
  .execute();
// bulkWrite-like result
```

A single mocked result shape for both paths will not match the implementation.

---

### **8. Operation Input Contracts**

#### **8.1 Filters**

```ts picker
type Filter = Record<string, unknown>;
```

Filters are accepted as plain objects and forwarded directly. There is no schema validation, operator stripping, or field allowlisting inside `Collection`.

Used by:

* `find()`
* `findOne()`
* `countDocuments()`
* `distinct()`
* `updateOne()`
* `updateMany()`
* `deleteOne()`
* `deleteMany()`
* `findOneAndUpdate()`
* `findOneAndDelete()`
* convenience helpers such as `findBy()`, `findAllBy()`, and `exists()`

#### **8.2 Updates**

```ts picker
type UpdateDocument = Record<string, unknown>;
type ReplacementDocument = Record<string, unknown>;
```

Update and replacement objects are forwarded directly. `upsert()` is the exception: it wraps the provided object inside `$set`. 

#### **8.3 Pipelines**

```ts picker
type AggregationPipeline = Array<Record<string, unknown>>;
```

Pipelines are accepted by `aggregate()` and `watch()` without local validation. Search-index and latency-stat helpers also construct aggregation pipelines internally.

#### **8.4 Options**

```ts picker
type CollectionOptions = Record<string, unknown>;
```

Options are intentionally loose because the JavaScript implementation treats them differently by method:

* execution options in `execute()` and cursor paths
* command-body fields in methods such as `distinct()` and `countDocuments()`
* selective fields in methods such as `insertMany()`, `_update()`, `_delete()`, and `stats()`
* stage payloads in `listSearchIndexes()` and `latencyStats()`

> **Warning**
> Do not model `options` as one uniform type unless your wrapper also implements one uniform routing policy. RawMongo’s current `Collection` does not.

---

### **9. Contract-Safe Mock Design**

#### **9.1 Minimal fake collection for service tests**

A fake collection used in service-level tests should preserve the result shapes that callers actually depend on.

```js
function createFakeCollection() {
  const docs = [];

  return {
    collectionName: "users",

    async insertOne(doc) {
      if (doc._id == null) doc._id = `fake_${docs.length + 1}`;
      docs.push(doc);
      return { acknowledged: true, insertedId: doc._id };
    },

    async updateOne(filter, update) {
      return {
        acknowledged: true,
        matchedCount: 1,
        modifiedCount: 1,
        upsertedId: null,
        upsertedCount: 0
      };
    },

    async deleteOne(filter) {
      return { acknowledged: true, deletedCount: 1 };
    },

    find(filter = {}) {
      return {
        async toArray() {
          return docs;
        },
        async close() {},
        [Symbol.asyncIterator]: async function* () {
          for (const doc of docs) yield doc;
        }
      };
    }
  };
}
```

This fake intentionally preserves:

* insert mutation
* normalized result shapes
* cursor-like `find()` behavior

It does not try to simulate the MongoDB server.

#### **9.2 Fake client for command-shape tests**

```js
function createRecordingClient(reply = { ok: 1 }) {
  const calls = [];

  return {
    calls,

    async executeCommand(dbName, command, options = {}) {
      calls.push({ dbName, command, options });
      return typeof reply === "function"
        ? reply({ dbName, command, options, calls })
        : reply;
    }
  };
}
```

This is the correct fake boundary for testing `Collection.execute()` and direct command helpers. It matches the one client method `Collection` relies on most directly. 

---

### **10. Optional Type Declaration Skeleton**

The following skeleton is suitable as a starting point for a project-local `.d.ts`, but it should be refined against real application needs and runtime tests.

```ts picker
export class Collection<TDoc = Record<string, unknown>> {
  constructor(db: RawMongoDbLike, name: string, options?: Record<string, unknown>);

  readonly client: RawMongoClientLike;
  readonly dbName: string;

  db: RawMongoDbLike;
  collectionName: string;
  options: Record<string, unknown>;

  execute(command: object, options?: object): Promise<unknown>;

  find(filter?: object, options?: object): RawMongoFindCursorLike<TDoc>;
  findOne(filter?: object, options?: object): Promise<TDoc | null>;
  aggregate<TOut = unknown>(pipeline: object[], options?: object): RawMongoAggregationCursorLike<TOut>;
  watch<TChange = unknown>(pipeline?: object[], options?: object): RawMongoChangeStreamLike<TChange>;

  distinct(key: string, filter?: object, options?: object): Promise<unknown[]>;
  countDocuments(filter?: object, options?: object): Promise<number>;
  estimatedDocumentCount(options?: object): Promise<number>;

  insertOne(doc: TDoc, options?: object): Promise<InsertOneResultLike>;
  insertMany(docs: TDoc[], options?: object): Promise<InsertManyResultLike>;
  bulkWrite(operations: object[], options?: object): Promise<BulkWriteResultLike>;

  updateOne(filter: object, update: object, options?: object): Promise<UpdateResultLike>;
  updateMany(filter: object, update: object, options?: object): Promise<UpdateResultLike>;
  replaceOne(filter: object, replacement: object, options?: object): Promise<UpdateResultLike>;

  deleteOne(filter: object, options?: object): Promise<DeleteResultLike>;
  deleteMany(filter: object, options?: object): Promise<DeleteResultLike>;
  remove(filter: object, options?: object): Promise<DeleteResultLike>;

  findOneAndUpdate<TOut = TDoc>(filter: object, update: object, options?: object): Promise<TOut | null | FindAndModifyRawResultLike<TOut>>;
  findOneAndReplace<TOut = TDoc>(filter: object, replacement: object, options?: object): Promise<TOut | null | FindAndModifyRawResultLike<TOut>>;
  findOneAndDelete<TOut = TDoc>(filter: object, options?: object): Promise<TOut | null | FindAndModifyRawResultLike<TOut>>;

  table(): RawCollectionQueryBuilderLike<TDoc>;
  query(): RawCollectionQueryBuilderLike<TDoc>;
}
```

> **Warning**
> The atomic helper return types are intentionally broad because the runtime return changes when `includeResultMetadata` is truthy.

---

### **11. What Not to Encode as Stable Types**

Avoid hard-coding these details as public stable types unless the implementation is explicitly committed to them:

| Detail                                                                  | Why not                                                                                              |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `_update()` and `_delete()`                                             | internal shared helper methods                                                                       |
| `LegacyBulkBuilder` constructor                                         | class is not exported directly                                                                       |
| `LegacyBulkFind` constructor                                            | class is not exported directly                                                                       |
| cursor internal fields such as `batch`, `id`, `_batchIndex`, `executed` | internal cursor state                                                                                |
| `collection.options` as cascading operation defaults                    | stored but not broadly consumed by methods                                                           |
| exact raw admin/search/stats command replies                            | server/deployment-dependent                                                                          |
| `cursor.explain()` availability                                         | referenced by collection/builder explain paths but not visible in the provided cursor implementation |
| uniform session support on all helpers                                  | not proven by option routing                                                                         |

A contract-safe wrapper should expose public methods and documented result shapes, not internal implementation details.

---

### **12. Summary**

`Collection` is easiest to type and mock when you model it as four things at once: a lightweight namespace handle, a command executor, a wrapper factory, and a result-normalizing convenience layer. The stable public shape begins with `db`, `collectionName`, `client`, `dbName`, and `execute()`. Reads return cursors or streams. Writes return normalized result objects. Management helpers often return raw command replies. Builder and legacy APIs return adjacent wrapper objects with their own lifecycle rules. A good adapter preserves those distinctions instead of flattening everything into one generic “Mongo result” type.

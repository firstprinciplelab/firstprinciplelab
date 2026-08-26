---
title: Exhaustive API Reference
description: CHAPTER 2 — Exhaustive API Reference
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Exhaustive API Reference
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Scope of This Chapter**

This chapter documents the actual API surface implemented in `src/rawmongo/driver/cursor.js`.

The file publicly exports two cursor classes:

* `FindCursor`
* `AggregationCursor`

Most runtime behavior for both classes comes from the internal `AbstractCursor` base class, which is not exported but is essential for understanding iteration, batching, lazy decode, command execution, and cleanup. `AbstractCursor` extends `EventEmitter`, but this file does not emit any cursor-specific events of its own.  

---

### **2. Top-Level Export Table**

| Export              | Type           | Purpose                                                                  | Stable?         |
| ------------------- | -------------- | ------------------------------------------------------------------------ | --------------- |
| `FindCursor`        | Class          | Consumes `find()` results and exposes find-specific modifiers            | ✅ Public export |
| `AggregationCursor` | Class          | Consumes `aggregate()` results and exposes aggregate-specific behavior   | ✅ Public export |
| `AbstractCursor`    | Internal class | Shared cursor engine for batching, iteration, lazy decode, and lifecycle | ❌ Not exported  |

---

### **3. Public vs Internal Behavior**

#### **3.1 Public API**

The code publicly exports:

* `FindCursor`
* `AggregationCursor`

Instances of these classes also expose inherited shared cursor methods such as:

* async iteration via `[Symbol.asyncIterator]()`
* `toArray()`
* `forEach(fn)`
* `map(fn)`
* `next()`
* `hasNext()`
* `close()`
* `rewind()`
* `batchSize(n)`
* `maxTimeMS(ms)`
* `comment(text)`
* `collation(spec)`
* `hint(spec)`
* `readConcern(level)`
* `readPref(mode, tags)`
* `isExhausted()`
* `objsLeftInBatch()`
* `itcount()`

These behaviors are implemented in `AbstractCursor` and inherited by both exported classes.  

#### **3.2 Important Internal Machinery**

These members are not part of the stable public export surface, but they directly determine public behavior:

* `_initialize()`
* `_getMore()`
* `_coalesceIovec(iovec)`
* `_buildFindCommand()`
* `_buildAggCommand()`

They are internal implementation details, but documenting them is necessary because they define:

* when commands are sent
* how `lazyDocuments: true` is forced
* how batches are replaced
* how `getMore` is constructed
* which options are forwarded or stripped  

#### **3.3 Not Part of the Stable API**

The following should not be treated as stable public contract:

* `initCommand`
* `_transform`
* `_bsonSlab`
* `_bsonSlabOffset`
* `batch`
* `_batchIndex`
* direct reliance on `instanceof FindCursor` / `instanceof AggregationCursor` inside `_initialize()`
* the internal iovec shape checked as `doc.__iovec === 1`  

---

### **4. Event Model**

#### **4.1 Event Table**

| Event                     | Payload | When it fires | Notes                                                                                                                     |
| ------------------------- | ------- | ------------- | ------------------------------------------------------------------------------------------------------------------------- |
| None defined in this file | —       | —             | `AbstractCursor` extends `EventEmitter`, but this module does not call `emit()` for cursor lifecycle or document delivery |

##### **What this means**

You can technically attach EventEmitter listeners because the base class extends `EventEmitter`, but this file itself does not emit documented cursor events such as `close`, `data`, `end`, or `error`. Treat evented usage as unsupported by this module’s implementation. 

---

### **5. `FindCursor` API Reference**

#### **5.1 Signature**

```js picker
new FindCursor(client, namespace, filter, options = {})
```

#### **5.2 Parameters**

| Parameter   | Type   | Required | Default | Meaning                                | Notes                                 |
| ----------- | ------ | -------- | ------- | -------------------------------------- | ------------------------------------- |
| `client`    | object | Yes      | —       | Driver client used to execute commands | Expected to expose `executeCommand()` |
| `namespace` | string | Yes      | —       | Full namespace in `db.collection` form | Split internally at first `.`         |
| `filter`    | object | Yes      | —       | MongoDB find filter                    | Stored by reference                   |
| `options`   | object | No       | `{}`    | Cursor and command options             | Stored by reference and mutated later |

`FindCursor` calls `super(client, namespace, null, options)`, stores `filter`, and initializes `this.modifiers = {}`. 

#### **5.3 Member Table**

| Member                                            | Kind            | Purpose                           | Returns               | Notes                                       |
| ------------------------------------------------- | --------------- | --------------------------------- | --------------------- | ------------------------------------------- |
| `constructor(client, namespace, filter, options)` | constructor     | Create a find cursor              | `FindCursor` instance | Lazy; no command sent yet                   |
| `clone()`                                         | method          | Create a shallow clone            | `FindCursor`          | Copies `options` and `modifiers` shallowly  |
| `limit(num)`                                      | method          | Set `limit` modifier              | `this`                | Chainable                                   |
| `sort(spec)`                                      | method          | Set `sort` modifier               | `this`                | Chainable                                   |
| `skip(num)`                                       | method          | Set `skip` modifier               | `this`                | Chainable                                   |
| `project(spec)`                                   | method          | Set projection                    | `this`                | Writes `projection` modifier                |
| `allowDiskUse(bool)`                              | method          | Set find `allowDiskUse`           | `this`                | Stored in modifiers                         |
| `min(bounds)`                                     | method          | Set `min` bound                   | `this`                | Chainable                                   |
| `max(bounds)`                                     | method          | Set `max` bound                   | `this`                | Chainable                                   |
| `returnKey(bool = true)`                          | method          | Set `returnKey`                   | `this`                | Defaults to `true` when called without args |
| `showRecordId(bool = true)`                       | method          | Set `showRecordId`                | `this`                | Defaults to `true` when called without args |
| `tailable(awaitData = true)`                      | method          | Enable tailable cursor options    | `this`                | Mutates `options`, not `modifiers`          |
| `count(applySkipLimit = false)`                   | method          | Run a separate count command      | `Promise<number>`     | Does not consume buffered cursor docs       |
| `size()`                                          | method          | Alias for `count(true)`           | `Promise<number>`     | Applies skip/limit if present               |
| `_buildFindCommand()`                             | internal method | Build the outgoing `find` command | object                | Not stable public API                       |

#### **5.4 Construction Behavior**

Creating a `FindCursor` does not execute a server command. Execution is deferred until methods like `next()`, `hasNext()`, `toArray()`, `forEach()`, or async iteration trigger `_initialize()`.  

#### **5.5 `clone()`**

##### **Signature**

```js picker
clone()
```

##### **Behavior**

`clone()` returns a new `FindCursor` with:

* the same `client`
* the same `namespace`
* the same `filter` reference
* a shallow-copied `options` object
* a shallow-copied `modifiers` object 

##### **Return value**

A new `FindCursor`.

##### **Side effects**

None on the original cursor.

##### **State notes**

This is not a deep clone. Nested structures inside `filter`, `options`, or modifier payloads are still shared by reference.

##### **Example**

```js picker
const base = collection.find({ active: true }).sort({ createdAt: -1 });
const page1 = base.clone().limit(20);
const page2 = base.clone().skip(20).limit(20);
```

> **Warning**
> `clone()` is shallow. Mutating nested objects after cloning can affect both cursors.

#### **5.6 Find Modifiers**

##### **Supported modifier methods**

```js picker
limit(num)
sort(spec)
skip(num)
project(spec)
allowDiskUse(bool)
min(bounds)
max(bounds)
returnKey(bool = true)
showRecordId(bool = true)
```

Each method writes into `this.modifiers` and returns `this`, so all are chainable.  

##### **Outgoing command shape**

Internally, `_buildFindCommand()` returns:

```js picker
{
  find: collName,
  filter: this.filter,
  ...this.modifiers,
  ...commandOptions
}
```

It explicitly strips `session` out of `this.options` before spreading the rest into the command document. 

##### **Example**

```js picker
const cursor = collection
  .find({ status: 'open' }, { batchSize: 200 })
  .sort({ createdAt: -1 })
  .skip(100)
  .limit(50)
  .project({ title: 1, status: 1 });
```

#### **5.7 `tailable(awaitData = true)`**

##### **Signature**

```js picker
tailable(awaitData = true)
```

##### **Behavior**

This method mutates `this.options`:

* always sets `this.options.tailable = true`
* when `awaitData` is truthy, also sets `this.options.awaitData = true` 

##### **Returns**

`this`

##### **Notes**

Unlike most find modifiers, this writes to `options`, not `modifiers`.

#### **5.8 `count(applySkipLimit = false)`**

##### **Signature**

```js picker
async count(applySkipLimit = false)
```

##### **Behavior**

Builds and executes a separate `count` command:

```js picker
{
  count: collName,
  query: this.filter,
  ...this.options
}
```

If `applySkipLimit` is true, it additionally forwards `limit` and `skip` from `this.modifiers`. It then returns `res.n`. 

##### **Return value**

`Promise<number>`

##### **Side effects**

Does not consume the cursor’s buffered results.

##### **Throws**

Any rejection thrown by `client.executeCommand()`.

##### **Important limitations**

* `sort`, `projection`, `min`, `max`, `returnKey`, and `showRecordId` are not applied to `count()`.
* This method calls `client.executeCommand(dbName, cmd)` without the third `execOptions` argument used by normal cursor iteration.
* As implemented, it does not align with the main cursor execution path’s explicit `lazyDocuments: true` and session-forwarding behavior.  

##### **Example**

```js picker
const cursor = collection.find({ active: true }).skip(10).limit(5);

const rawCount = await cursor.count();      // ignores skip/limit
const pagedCount = await cursor.size();     // applies skip/limit
```

#### **5.9 `size()`**

##### **Signature**

```js picker
async size()
```

##### **Behavior**

Equivalent to:

```js picker
return this.count(true);
```

##### **Return value**

`Promise<number>` 

---

### **6. `AggregationCursor` API Reference**

#### **6.1 Signature**

```js picker
new AggregationCursor(client, namespace, pipeline = [], options = {})
```

#### **6.2 Parameters**

| Parameter   | Type   | Required | Default | Meaning                                  | Notes                           |
| ----------- | ------ | -------- | ------- | ---------------------------------------- | ------------------------------- |
| `client`    | object | Yes      | —       | Driver client used for command execution | Must support `executeCommand()` |
| `namespace` | string | Yes      | —       | Full namespace in `db.collection` form   | Split internally                |
| `pipeline`  | array  | No       | `[]`    | Aggregation pipeline array               | Stored by reference             |
| `options`   | object | No       | `{}`    | Aggregate cursor options                 | Stored by reference and mutated |

#### **6.3 Member Table**

| Member                                              | Kind            | Purpose                      | Returns                      | Notes                            |
| --------------------------------------------------- | --------------- | ---------------------------- | ---------------------------- | -------------------------------- |
| `constructor(client, namespace, pipeline, options)` | constructor     | Create aggregation cursor    | `AggregationCursor` instance | Lazy; no command sent yet        |
| `clone()`                                           | method          | Create a shallow clone       | `AggregationCursor`          | Pipeline array is shallow-copied |
| `allowDiskUse(bool)`                                | method          | Set aggregate `allowDiskUse` | `this`                       | Chainable                        |
| `_buildAggCommand()`                                | internal method | Build aggregate command      | object                       | Not stable public API            |

#### **6.4 `clone()`**

##### **Signature**

```js picker
clone()
```

##### **Behavior**

Returns a new `AggregationCursor` with:

* same `client`
* same `namespace`
* shallow-copied pipeline array via `[...this.pipeline]`
* shallow-copied options via `{ ...this.options }` 

##### **Notes**

The pipeline array itself is copied, but the individual stage objects inside it are not deep-cloned.

##### **Example**

```js picker
const base = collection.aggregate([
  { $match: { status: 'paid' } }
]);

const totals = base.clone();
const idsOnly = base.clone();
```

#### **6.5 `allowDiskUse(bool)`**

##### **Signature**

```js picker
allowDiskUse(bool)
```

##### **Behavior**

Sets:

```js picker
this.options.allowDiskUse = bool;
```

and returns `this`. 

#### **6.6 Aggregate Command Construction**

##### **Internal command shape**

`_buildAggCommand()` returns:

```js picker
{
  aggregate: collName,
  pipeline: this.pipeline,
  cursor: { batchSize: cmdOptions.batchSize || 1000 },
  ...cmdOptions
}
```

Before building that object, it strips:

* `session`
* `noCursorTimeout`

from `this.options`. 

##### **Confirmed implications**

* `batchSize` defaults to `1000` if absent.
* `noCursorTimeout` is accepted in `options` but removed before command construction in this file.
* `session` is not placed directly into the command document. 

##### **Example**

```js picker
const cursor = collection
  .aggregate([
    { $match: { status: 'paid' } },
    { $group: { _id: '$customerId', total: { $sum: '$amount' } } }
  ], { batchSize: 500 })
  .allowDiskUse(true);
```

---

### **7. Shared Cursor API from `AbstractCursor`**

> **Note**
> These methods are inherited by both `FindCursor` and `AggregationCursor`. They are the practical runtime API used after a cursor is created.  

#### **7.1 Shared Member Table**

| Member                     | Kind            | Purpose                                | Returns            | Notes                          |                 |
| -------------------------- | --------------- | -------------------------------------- | ------------------ | ------------------------------ | --------------- |
| `[Symbol.asyncIterator]()` | async generator | Async iteration support                | Async iterator     | Uses `hasNext()` + `next()`    |                 |
| `toArray()`                | method          | Materialize entire cursor              | `Promise<Array>`   | Reads all remaining docs       |                 |
| `forEach(fn)`              | method          | Visit each remaining doc               | `Promise<void>`    | Awaits callback                |                 |
| `map(fn)`                  | method          | Store one transform function           | `this`             | Overwrites previous transform  |                 |
| `next()`                   | method          | Return next document or `null`         | `Promise<any       | null>`                         | May perform I/O |
| `hasNext()`                | method          | Check whether more docs exist          | `Promise<boolean>` | May perform I/O                |                 |
| `close()`                  | method          | Mark closed and try `killCursors`      | `Promise<void>`    | Best-effort cleanup            |                 |
| `rewind()`                 | method          | Reset unclosed cursor state            | `this`             | Throws if already closed       |                 |
| `batchSize(n)`             | method          | Set batch size option                  | `this`             | Chainable                      |                 |
| `maxTimeMS(ms)`            | method          | Set `maxTimeMS` option                 | `this`             | Chainable                      |                 |
| `comment(text)`            | method          | Set comment option                     | `this`             | Chainable                      |                 |
| `collation(spec)`          | method          | Set collation option                   | `this`             | Chainable                      |                 |
| `hint(spec)`               | method          | Set hint option                        | `this`             | Chainable                      |                 |
| `readConcern(level)`       | method          | Set read concern                       | `this`             | String becomes `{ level }`     |                 |
| `readPref(mode, tags)`     | method          | Set read preference                    | `this`             | Stores `{ mode, tags }`        |                 |
| `isClosed()`               | method          | Intended closed-state getter           | boolean            | Collides with instance field   |                 |
| `isExhausted()`            | method          | True when closed and batch empty       | boolean            | Uses local state only          |                 |
| `objsLeftInBatch()`        | method          | Remaining docs in local batch          | number             | Does not ask server            |                 |
| `itcount()`                | method          | Count remaining docs by consuming them | `Promise<number>`  | Stops on falsy `next()` result |                 |

---

#### **7.2 Async Iteration**

##### **Signature**

```js picker
async *[Symbol.asyncIterator]()
```

##### **Behavior**

Implements:

```js picker
while (await this.hasNext()) {
  yield await this.next();
}
```

This means async iteration can cause repeated network I/O through `hasNext()` and `next()` as batches are depleted. 

##### **Example**

```js picker
for await (const doc of cursor) {
  console.log(doc);
}
```

#### **7.3 `toArray()`**

##### **Signature**

```js picker
async toArray()
```

##### **Behavior**

Consumes the cursor through its async iterator, pushes every remaining document into an array, and returns that array. 

##### **Return value**

`Promise<Array>`

##### **Memory note**

This materializes all remaining results into memory.

#### **7.4 `forEach(fn)`**

##### **Signature**

```js picker
async forEach(fn)
```

##### **Behavior**

Consumes remaining docs through async iteration and awaits `fn(doc)` for each document. 

##### **Return value**

`Promise<void>`

#### **7.5 `map(fn)`**

##### **Signature**

```js picker
map(fn)
```

##### **Behavior**

Stores a single transform function in `this._transform` and returns `this`. The transform is applied in `next()` after BSON deserialization. 

##### **Important behavior**

This is not an array-like multi-stage map chain. Each call replaces the previous transform.

##### **Example**

```js picker
const emails = await collection
  .find({ active: true })
  .map(doc => doc.email)
  .toArray();
```

> **Warning**
> `map(fn)` overwrites. It does not compose multiple transforms.

#### **7.6 `next()`**

##### **Signature**

```js picker
async next()
```

##### **Return value**

`Promise<any | null>`

##### **Behavior**

`next()`:

1. lazily calls `_initialize()` if needed
2. reads from the current batch
3. calls `_getMore()` when the local batch is empty and the cursor is still alive
4. returns `null` when exhausted
5. lazily deserializes `Buffer` or iovec-backed documents
6. applies `_transform` if present  

##### **State changes**

* increments `_batchIndex`
* resets `batch` to `[]` and `_batchIndex` to `0` when current batch is fully consumed
* may mark `isClosed = true`

##### **Throws**

* any error thrown from `_initialize()`
* any error thrown from `_getMore()`
* deserialization errors from `BSON.deserialize(...)`

##### **Exhaustion sentinel**

Returns `null`, not `undefined`.

#### **7.7 Lazy BSON Decode**

When `next()` reads a document:

* if the value is a `Buffer`, it deserializes directly
* if the value is an iovec marker object with `__iovec === 1`, it first coalesces buffers via `_coalesceIovec()` and then deserializes the merged `Buffer` 

This is why iteration is lazy not just at the network level, but also at the BSON materialization level.

#### **7.8 `hasNext()`**

##### **Signature**

```js picker
async hasNext()
```

##### **Return value**

`Promise<boolean>`

##### **Behavior**

* initializes lazily if needed
* returns `true` immediately if local batch still has docs
* otherwise, if cursor is open and server cursor id is live, performs `_getMore()`
* returns whether the refreshed batch has docs 

##### **Important note**

`hasNext()` can perform network I/O.

#### **7.9 `close()`**

##### **Signature**

```js picker
async close()
```

##### **Behavior**

* immediately sets `this.isClosed = true`
* if a live cursor id still exists, sends a best-effort `killCursors` command
* ignores any error thrown while sending `killCursors` 

##### **Return value**

`Promise<void>`

##### **Resource lifecycle**

This closes the cursor, not the client.

#### **7.10 `rewind()`**

##### **Signature**

```js picker
rewind()
```

##### **Behavior**

If the cursor is not closed, it resets:

* `executed = false`
* `id = null`
* `batch = []`
* `_batchIndex = 0`

and returns `this`. If already closed, it throws `Error('Cursor is closed')`. 

##### **Important limitation**

This cannot reopen a closed or exhausted cursor.

#### **7.11 Shared Option Modifiers**

##### **Supported shared option writers**

```js picker
batchSize(n)
maxTimeMS(ms)
comment(text)
collation(spec)
hint(spec)
readConcern(level)
readPref(mode, tags)
```

All mutate `this.options` and return `this`. `readConcern(level)` converts string input into `{ level }`; `readPref(mode, tags)` stores `{ mode, tags }`.  

#### **7.12 Status Helpers**

##### **`isClosed()`**

The class defines:

```js picker
isClosed() { return this.isClosed; }
```

But the constructor also creates `this.isClosed = false`. The instance field shadows the method on real instances. In practice, `cursor.isClosed` is a boolean property, and `cursor.isClosed()` is not reliably callable.  

##### **`isExhausted()`**

Returns true only when:

* `this.isClosed` is truthy
* and there are zero docs left in the local batch 

##### **`objsLeftInBatch()`**

Returns:

```js picker
this.batch.length - this._batchIndex
```

It reports only local in-memory batch state. It does not ask the server. 

#### **7.13 `itcount()`**

##### **Signature**

```js picker
async itcount()
```

##### **Behavior**

Consumes the cursor by repeatedly calling `next()` and increments a counter while the returned value is truthy. 

##### **Important quirk**

Because the loop condition is `while (await this.next())`, a transform that returns `0`, `false`, `''`, or `null` can terminate counting early.

---

### **8. Internal Cursor Machinery**

#### **8.1 `_initialize()`**

##### **Purpose**

Runs the first server command lazily.

##### **Behavior**

* no-ops if already executed
* sets `executed = true`
* derives `dbName` from `namespace`
* chooses command source:

  * `initCommand`
  * or `_buildFindCommand()` for `FindCursor`
  * or `_buildAggCommand()` for `AggregationCursor`
* always forces `lazyDocuments: true` in `execOptions`
* executes the command
* throws `Error(response.errmsg)` when `response.ok === 0`
* stores:

  * `id`
  * `batch = firstBatch || []`
  * `_batchIndex = 0`
* marks closed when cursor id is missing or zero-like 

##### **Confirmed command execution pattern**

```js picker
const execOptions =
  this.options && typeof this.options === 'object'
    ? { ...this.options, lazyDocuments: true }
    : { lazyDocuments: true };
```

This means lazy document mode is not optional on the cursor execution path in this file. 

#### **8.2 `_getMore()`**

##### **Purpose**

Fetches the next batch for an already-open server cursor.

##### **Behavior**

* returns immediately if already closed or no live cursor id
* builds:

```js picker
{
  getMore: this.id,
  collection: collName,
  batchSize: this.options.batchSize || 1000
}
```

* again forces `lazyDocuments: true` in execution options
* throws `Error(response.errmsg)` when `ok === 0`
* replaces local `batch` with `nextBatch || []`
* resets `_batchIndex = 0`
* marks closed if returned cursor id is zero-like 

##### **Important consequence**

Batches are replaced, not appended.

#### **8.3 `_coalesceIovec(iovec)`**

##### **Purpose**

Turns a segmented iovec-style BSON payload into one contiguous `Buffer` for deserialization.

##### **Behavior**

* zero-length payload returns `Buffer.allocUnsafe(0)`
* payloads larger than `256 * 1024` allocate a dedicated buffer
* smaller payloads are copied into a reusable slab
* slab allocations use at least `64 * 1024` bytes
* returns the final contiguous `Buffer` subarray  

##### **Why it matters**

This is the internal mechanism that makes lazy document decode work for non-contiguous protocol results.

---

### **9. Options and Modifier Deep Dive**

#### **9.1 Shared Cursor Options**

| Option           | Type          |                                                   Default | Meaning                     | Notes                                                |
| ---------------- | ------------- | --------------------------------------------------------: | --------------------------- | ---------------------------------------------------- |
| `batchSize`      | number        | `1000` in `getMore` / aggregate cursor object when absent | Requested batch size        | Used in `_getMore()` and aggregate cursor object     |
| `maxTimeMS`      | number        |                                                      none | Adds `maxTimeMS` to options | Chainable via `maxTimeMS()`                          |
| `comment`        | string        |                                                      none | Adds MongoDB comment        | Chainable                                            |
| `collation`      | object        |                                                      none | Adds collation              | Chainable                                            |
| `hint`           | object/string |                                                      none | Adds hint                   | Chainable                                            |
| `readConcern`    | string/object |                                                      none | Read concern                | String becomes `{ level }`                           |
| `readPreference` | object        |                                                      none | Read preference             | Written as `{ mode, tags }`                          |
| `session`        | object        |                                                      none | Session-related option      | Stripped from command document builders in this file |
| `lazyDocuments`  | boolean       |                           forced `true` on execution path | Lazy BSON materialization   | Added internally during executeCommand calls         |

Source-backed shared option mutation comes from the modifier methods and the execute path.  

#### **9.2 Find-Only Modifiers**

| Modifier       | Type    |                        Default | Meaning                        | Notes                  |
| -------------- | ------- | -----------------------------: | ------------------------------ | ---------------------- |
| `limit`        | number  |                           none | Limit result count             | Stored in `modifiers`  |
| `sort`         | object  |                           none | Sort spec                      | Stored in `modifiers`  |
| `skip`         | number  |                           none | Skip count                     | Stored in `modifiers`  |
| `projection`   | object  |                           none | Field projection               | Set by `project(spec)` |
| `allowDiskUse` | boolean |                           none | Allow disk use for find        | Stored in `modifiers`  |
| `min`          | object  |                           none | Minimum index bound            | Stored in `modifiers`  |
| `max`          | object  |                           none | Maximum index bound            | Stored in `modifiers`  |
| `returnKey`    | boolean | `true` when called without arg | Return index key only          | Stored in `modifiers`  |
| `showRecordId` | boolean | `true` when called without arg | Include record id              | Stored in `modifiers`  |
| `tailable`     | boolean |                           none | Tailable cursor                | Stored in `options`    |
| `awaitData`    | boolean |      set when `tailable(true)` | Await data for tailable cursor | Stored in `options`    |

 

#### **9.3 Aggregate-Only Options**

| Option             | Type    |          Default | Meaning                                 | Notes                            |
| ------------------ | ------- | ---------------: | --------------------------------------- | -------------------------------- |
| `pipeline`         | array   |             `[]` | Aggregation pipeline                    | Constructor param                |
| `allowDiskUse`     | boolean |             none | Allow aggregation disk use              | Set on `options`                 |
| `noCursorTimeout`  | any     |             none | Accepted in options object              | Stripped in `_buildAggCommand()` |
| `cursor.batchSize` | number  | `1000` if absent | Batch size inside aggregate cursor spec | Built in `_buildAggCommand()`    |



---

### **10. Confirmed Runtime Environment**

| Aspect          | Status                              |
| --------------- | ----------------------------------- |
| Runtime         | Node.js/server-side                 |
| Event system    | `node:events`                       |
| BSON dependency | `#bson`                             |
| Browser support | Not shown or supported by this file |
| ESM style       | Yes; uses `import` syntax           |

This file imports `EventEmitter` from `node:events`, so it is Node-oriented. It also relies on `Buffer` checks and BSON deserialization behavior. 

---

### **11. Practical Examples**

#### **11.1 Iterate Incrementally**

```js picker
const cursor = collection.find({ active: true }).batchSize(100);

while (await cursor.hasNext()) {
  const doc = await cursor.next();
  console.log(doc);
}
```

**Why this works:** `hasNext()` and `next()` drive `_initialize()` and `_getMore()` lazily. 

#### **11.2 Use Async Iteration**

```js picker
for await (const doc of collection.find({ role: 'admin' })) {
  console.log(doc.email);
}
```

**Why this works:** `[Symbol.asyncIterator]()` loops over `hasNext()` and `next()`. 

#### **11.3 Transform Documents Lazily**

```js picker
const names = await collection
  .find({})
  .map(doc => doc.name)
  .toArray();
```

**Why this works:** `map(fn)` stores one transform that `next()` applies before returning each item. 

#### **11.4 Count with and without Pagination**

```js picker
const cursor = collection.find({ active: true }).skip(20).limit(10);

const totalMatching = await cursor.count();
const pageSizeCount = await cursor.size();
```

**Difference:** `count()` ignores `skip/limit` by default; `size()` applies them. 

#### **11.5 Reuse a Query Shape with `clone()`**

```js picker
const base = collection.find({ status: 'open' }).sort({ createdAt: -1 });

const newest = await base.clone().limit(5).toArray();
const older = await base.clone().skip(5).limit(5).toArray();
```

**Gotcha:** cloning is shallow. Nested data is still shared. 

#### **11.6 Aggregate with Explicit Disk Use**

```js picker
const cursor = collection
  .aggregate([
    { $match: { status: 'paid' } },
    { $group: { _id: '$customerId', total: { $sum: '$amount' } } }
  ], { batchSize: 250 })
  .allowDiskUse(true);

const rows = await cursor.toArray();
```

**Why this works:** `allowDiskUse(true)` writes to aggregate options and `_buildAggCommand()` includes those options in the command document. 

---

### **12. Edge Cases and Sharp Edges**

#### **12.1 `isClosed()` is not safely callable**

The file defines both:

* instance field `this.isClosed = false`
* method `isClosed() { return this.isClosed; }`

The field shadows the method on normal instances. Treat `cursor.isClosed` as a boolean state field, not a reliable callable method.  

#### **12.2 `close()` suppresses cleanup errors**

If `killCursors` fails, the error is swallowed. The cursor still marks itself closed. 

#### **12.3 `rewind()` cannot reopen a closed cursor**

Once `isClosed` is truthy, `rewind()` throws `Error('Cursor is closed')`. 

#### **12.4 `count()` is separate from cursor consumption**

`count()` does not inspect already-buffered docs and does not reuse the cursor’s local batch.

#### **12.5 `itcount()` is transform-sensitive**

A falsy transformed value can terminate the count early.

#### **12.6 `noCursorTimeout` is stripped from aggregate command building**

This file accepts it in `options` but removes it from the built aggregate command. 

---

### **13. Chapter Summary**

`cursor.js` exports two public cursor types, but nearly all observable behavior comes from the shared `AbstractCursor` engine:

* lazy first execution
* async iteration
* manual `next()` / `hasNext()`
* lazy BSON and iovec decode
* `getMore` batching
* best-effort `killCursors`
* chainable option and modifier mutation

For `FindCursor`, the file adds find-specific modifiers plus `count()` and `size()`.

For `AggregationCursor`, the file adds pipeline storage, clone support, and aggregate command construction with a built-in cursor batch size.

The next chapter should focus on **configuration/options deep dive plus real-world recipes**, since the raw API surface is now fully established.

---
---
title: Cursors and Change Streams
description: CHAPTER 6 — Database-Scoped Aggregation Cursors and Change Streams
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Cursors and Change Streams
tags: [rawmongo, db, database]
---
*(Production-Grade, Enterprise-Level Documentation)*

---
This chapter covers the last two major `Db` APIs: `aggregate()` and `watch()`. Both are lazy, long-lived wrappers rather than immediate command promises. `db.aggregate()` returns an `AggregationCursor` for database-level pipelines, and `db.watch()` returns a `ChangeStream` for database-wide change notifications. In the current implementation, both ultimately execute an aggregate command with `aggregate: 1` and use a synthetic namespace ending in `.1`.

### **1. When to Use These APIs vs Not Use Them**

| Use case                                                     | Best API                 | Why                                                                           |
| ------------------------------------------------------------ | ------------------------ | ----------------------------------------------------------------------------- |
| Aggregate across a whole database rather than one collection | `db.aggregate()`         | `Db` forces a database-scoped aggregate command with `aggregate: 1`           |
| Watch all collections in one database                        | `db.watch()`             | Database-wide change stream scope                                             |
| Aggregate one specific collection                            | `collection.aggregate()` | Cleaner collection intent and normal collection namespace                     |
| Watch one specific collection                                | `collection.watch()`     | Narrower scope, fewer unrelated events                                        |
| Watch the whole deployment / cluster                         | `client.watch()`         | `MongoClient.watch()` sets `allChangesForCluster: true` in `ChangeStream`     |
| Run one immediate command and get one immediate reply        | `db.command()`           | `aggregate()` and `watch()` are cursor/stream workflows, not one-shot replies |

> Note
> `db.aggregate()` is the database-level API RawMongo uses for cases such as `$currentOp`, which the source comment explicitly calls out.

### **2. Mental Model**

#### **2.1 `db.aggregate()`**

`db.aggregate()` is a cursor factory. It does not talk to the server when you call it.

```text picker
db.aggregate(pipeline, options)
        │
        ▼
new AggregationCursor(client, "<db>.1", pipeline, { ...options, aggregate: 1 })
        │
        ├─ no network I/O yet
        │
        ├─ first next() / hasNext() / toArray() / for await ...
        ▼
_buildAggCommand()
        │
        ▼
{
  aggregate: 1,
  pipeline,
  cursor: { batchSize: ... },
  ...forwarded options
}
        │
        ▼
client.executeCommand(dbName, cmd, execOptions + lazyDocuments: true)
```

#### **2.2 `db.watch()`**

`db.watch()` is a change-stream factory. It also does not talk to the server immediately.

```text picker
db.watch(userPipeline, options)
        │
        ▼
new ChangeStream(db, userPipeline, options)
        │
        ├─ no network I/O yet
        │
        ├─ first "change" listener
        │          OR
        └─ first next() / hasNext() / for await ...
                   │
                   ▼
prepended pipeline:
[
  { $changeStream: { fullDocument: ..., resumeAfter? } },
  ...userPipeline
]
                   │
                   ▼
new AggregationCursor(client, "<db>.1", finalPipeline, { ...options, aggregate: 1 })
                   │
                   ▼
aggregate command executes lazily on first cursor pull
```

#### **2.3 Lifecycle and ownership**

| Object              | Created by                       | Owns execution state?    | Owns network resources?            | Cleanup                              |
| ------------------- | -------------------------------- | ------------------------ | ---------------------------------- | ------------------------------------ |
| `Db`                | `client.db()` or `new Db(...)`   | Minimal local state only | No                                 | None                                 |
| `AggregationCursor` | `db.aggregate()`                 | Yes                      | Yes, after first execution         | `await cursor.close()` or exhaust it |
| `ChangeStream`      | `db.watch()`                     | Yes                      | Yes, through its underlying cursor | `await stream.close()`               |
| `MongoClient`       | `new MongoClient(...).connect()` | Yes                      | Yes, pool + connections            | `await client.close()`               |

> Warning
> Closing the client is not a substitute for stream-aware shutdown logic. Long-lived cursors and change streams should be closed deliberately before or during client shutdown.

### **3. API in This Chapter**

| Member                               | Kind   | Purpose                                   | Returns             | Stable?  |
| ------------------------------------ | ------ | ----------------------------------------- | ------------------- | -------- |
| `aggregate(pipeline, options = {})`  | Method | Open a database-scoped aggregation cursor | `AggregationCursor` | ✅ Public |
| `watch(pipeline = [], options = {})` | Method | Open a database-scoped change stream      | `ChangeStream`      | ✅ Public |

#### **3.1 Public API**

This chapter’s public `Db` surface is:

* `db.aggregate(pipeline, options = {})`
* `db.watch(pipeline = [], options = {})`

#### **3.2 Important internal machinery**

These behaviors explain how the public API works:

| Confirmed behavior                                                             | Why it matters                                                            |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Both methods are lazy                                                          | Errors and network I/O happen later, not at creation time                 |
| Both database-level flows use a synthetic namespace ending in `.1`             | Explains why the aggregate command is forced to `aggregate: 1`            |
| Cursor execution always adds `lazyDocuments: true`                             | BSON deserialization is deferred until documents are consumed             |
| `ChangeStream` prepends its own `$changeStream` stage                          | Your supplied pipeline is never used as-is                                |
| `ChangeStream` auto-starts event mode only when a `'change'` listener is added | Attaching only `'error'` or `'close'` listeners does not start the stream |

#### **3.3 Not part of the stable `Db` API**

Treat these as current implementation details:

* The exact synthetic namespace format `"<db>.1"`.
* Direct mutation of `cursor.id`, `cursor.batch`, `cursor.namespace`, `stream.cursor`, or `stream.parent`.
* Relying on top-level forwarded option quirks such as duplicate `batchSize` or duplicated watch-related fields in the aggregate command.
* Calling `cursor.isClosed()` as though it were a reliable method. In the current implementation, a boolean instance property shadows that method name.

### **4. Public API — `aggregate(pipeline, options = {})`**

#### **4.1 Signature**

```js picker
db.aggregate(pipeline, options = {})
```

#### **4.2 Parameters**

| Parameter  | Type     | Required | Default | Meaning                                                                             |
| ---------- | -------- | -------- | ------- | ----------------------------------------------------------------------------------- |
| `pipeline` | `Array`  | Yes      | —       | Aggregation pipeline to run at database scope                                       |
| `options`  | `object` | No       | `{}`    | Forwarded into the returned `AggregationCursor`, with `aggregate: 1` forced by `Db` |

#### **4.3 Return value**

Returns an `AggregationCursor` immediately.

It does **not** return a promise.

#### **4.4 Exact `Db`-level behavior**

The implementation is exact:

```js picker
aggregate(pipeline, options = {}) {
  const ns = `${this.databaseName}.1`;
  return new AggregationCursor(this.client, ns, pipeline, { ...options, aggregate: 1 });
}
```

##### **Confirmed consequences**

| Behavior                | Effect                                         |
| ----------------------- | ---------------------------------------------- |
| Namespace               | Synthetic namespace is `"<db>.1"`              |
| Aggregate target        | `aggregate: 1` is forced                       |
| Timing                  | No server command is sent yet                  |
| Caller `options` object | Cloned once via `{ ...options, aggregate: 1 }` |
| `Db` mutation           | None                                           |

#### **4.5 What happens when the cursor actually runs**

The returned `AggregationCursor` inherits its execution behavior from `AbstractCursor`.

On first consumption:

1. The cursor splits the namespace into database name and collection-like suffix.
2. `_buildAggCommand()` builds the aggregate command.
3. `AbstractCursor._initialize()` calls `client.executeCommand(dbName, cmd, execOptions)`.
4. `execOptions` always includes `lazyDocuments: true`.
5. BSON documents are deserialized lazily, one by one, inside `next()`.

##### **Generated aggregate command shape**

For a database-scoped cursor, `_buildAggCommand()` produces this pattern:

```js picker
{
  aggregate: 1,
  pipeline: pipeline,
  cursor: { batchSize: options.batchSize || 1000 },
  ...forwardedCommandOptions
}
```

Where:

* `aggregate: 1` wins because `Db.aggregate()` injected it into cursor options.
* `session` is removed from the command document and forwarded as an execution option.
* `noCursorTimeout` is removed from the command document.
* Most other option keys are forwarded into the command document.

> Warning
> Because `_buildAggCommand()` spreads `...cmdOptions` after building `cursor: { batchSize: ... }`, a provided `batchSize` also remains as a top-level command field in the current implementation.

#### **4.6 Option handling deep dive**

Only document what the code proves.

| Option / behavior | How RawMongo handles it                                                            | Notes                                                                              |
| ----------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `aggregate`       | Forced to `1`                                                                      | Caller-supplied `options.aggregate` is overwritten by `Db.aggregate()`             |
| `batchSize`       | Used for `cursor.batchSize`; also used in `getMore`; also forwarded top-level      | Default nested batch size is `1000`                                                |
| `session`         | Removed from the command document and forwarded via `executeCommand(..., options)` | This is the clean execution-option path for aggregation                            |
| `noCursorTimeout` | Removed from the command document                                                  | These files do not implement additional explicit handling for it at the `Db` layer |
| Other option keys | Forwarded into the aggregate command                                               | RawMongo does not validate them here                                               |

#### **4.7 Side effects, state changes, events, errors, cleanup**

| Aspect                                           | Details                                                                                 |
| ------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Side effects                                     | Whatever the server-side pipeline does                                                  |
| State changes on `Db`                            | None                                                                                    |
| State changes on returned cursor                 | Cursor execution state, batch state, transform state, and closed state mutate over time |
| Emitted events from `Db`                         | None                                                                                    |
| Emitted events from returned `AggregationCursor` | None in the current implementation, despite inheriting from `EventEmitter`              |
| Throws / errors at creation time                 | None expected from server interaction because no I/O happens yet                        |
| Throws / errors during consumption               | Not-connected error, server errors, protocol errors, and `rewind()` close-state errors  |
| Cleanup                                          | `await cursor.close()` or exhaust the cursor                                            |
| Runtime environment                              | Server-side / Node driver runtime                                                       |

### **5. Returned `AggregationCursor` Surface Relevant to `Db.aggregate()`**

`db.aggregate()` is only the entry point. Most real work happens through the returned cursor.

#### **5.1 Member table**

| Member                     | Kind                  | Purpose                                            | Returns                   | Notes                                                |
| -------------------------- | --------------------- | -------------------------------------------------- | ------------------------- | ---------------------------------------------------- |
| `next()`                   | Method                | Return the next document                           | `Promise<object \| null>` | Executes lazily on first call                        |
| `hasNext()`                | Method                | Check whether another document is available        | `Promise<boolean>`        | May trigger `getMore()`                              |
| `[Symbol.asyncIterator]()` | Method                | Async iteration                                    | async iterator            | Powers `for await...of`                              |
| `toArray()`                | Method                | Materialize all remaining documents                | `Promise<object[]>`       | Consumes the cursor                                  |
| `forEach(fn)`              | Method                | Sequential async iteration with callback           | `Promise<void>`           | Awaits each callback                                 |
| `map(fn)`                  | Method                | Apply a transform to returned documents            | `this`                    | Last transform wins                                  |
| `allowDiskUse(bool)`       | Method                | Set `allowDiskUse` option                          | `this`                    | Aggregation-specific modifier                        |
| `batchSize(n)`             | Method                | Set batch size                                     | `this`                    | Affects future fetch behavior                        |
| `maxTimeMS(ms)`            | Method                | Set `maxTimeMS` option                             | `this`                    | Best set before first execution                      |
| `comment(text)`            | Method                | Set `comment` option                               | `this`                    | Best set before first execution                      |
| `collation(spec)`          | Method                | Set `collation` option                             | `this`                    | Best set before first execution                      |
| `hint(spec)`               | Method                | Set `hint` option                                  | `this`                    | Best set before first execution                      |
| `readConcern(level)`       | Method                | Set `readConcern` option                           | `this`                    | Accepts string or object                             |
| `readPref(mode, tags)`     | Method                | Set read preference option                         | `this`                    | Stores `{ mode, tags }`                              |
| `clone()`                  | Method                | Create a fresh cursor with copied pipeline/options | `AggregationCursor`       | Does not copy execution state or transform           |
| `close()`                  | Method                | Mark closed and kill server cursor if needed       | `Promise<void>`           | Kill-cursor errors are swallowed                     |
| `rewind()`                 | Method                | Reset an unclosed cursor to pre-execution state    | `this`                    | Throws if already closed                             |
| `itcount()`                | Method                | Count remaining results by consuming them          | `Promise<number>`         | Iterative, not a server `count` command              |
| `isExhausted()`            | Method                | Check exhaustion state                             | `boolean`                 | Works                                                |
| `objsLeftInBatch()`        | Method                | Remaining docs in local batch                      | `number`                  | Batch-local only                                     |
| `isClosed`                 | Property              | Closed flag                                        | `boolean`                 | Publicly visible current property                    |
| `isClosed()`               | Prototype method name | Intended close-state helper                        | ⚠️ unusable               | Shadowed by the boolean `isClosed` instance property |

> Warning
> `cursor.isClosed()` is not usable in this implementation because `this.isClosed = false` in the constructor shadows the prototype method. Inspect `cursor.isClosed` as a property instead.

#### **5.2 Usage guidance for cursor modifiers**

Most modifier methods only mutate `cursor.options`. They do not trigger execution themselves.

That means:

* Set them **before** the first `next()`, `hasNext()`, `toArray()`, or `for await`.
* After the cursor has already executed, changing options like `maxTimeMS`, `comment`, or `collation` does not rebuild the initial command.
* `batchSize()` is the main modifier that can still matter after execution, because `_getMore()` reads `this.options.batchSize` for later fetches.

#### **5.3 Example — database-scoped aggregation**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/admin').connect();
const db = client.db('admin');

const cursor = db.aggregate([{ $currentOp: {} }]).batchSize(50);

const ops = await cursor.toArray();
console.log(ops);

await client.close();
```

#### **5.4 Example — lazy iteration instead of `toArray()`**

```js picker
const cursor = db.aggregate([{ $currentOp: {} }]).comment('inspect-ops');

for await (const doc of cursor) {
  console.log(doc);
}
```

#### **5.5 Example — transform results with `map()`**

```js picker
const cursor = db
  .aggregate([{ $currentOp: {} }])
  .map(doc => doc.opid);

const opIds = await cursor.toArray();
console.log(opIds);
```

> Note
> `map(fn)` mutates the cursor and stores only one transform function. A later `map()` call replaces the earlier transform.

### **6. Public API — `watch(pipeline = [], options = {})`**

#### **6.1 Signature**

```js picker
db.watch(pipeline = [], options = {})
```

#### **6.2 Parameters**

| Parameter  | Type     | Required | Default | Meaning                                                                        |
| ---------- | -------- | -------- | ------- | ------------------------------------------------------------------------------ |
| `pipeline` | `Array`  | No       | `[]`    | User pipeline appended after the internally prepended `$changeStream` stage    |
| `options`  | `object` | No       | `{}`    | Stored on the returned `ChangeStream` and forwarded into its underlying cursor |

#### **6.3 Return value**

Returns a `ChangeStream` immediately.

It does **not** open the server cursor yet.

#### **6.4 Exact `Db`-level behavior**

The implementation is exact:

```js picker
watch(pipeline = [], options = {}) {
  return new ChangeStream(this, pipeline, options);
}
```

`Db.watch()` itself performs no server work. All watch logic lives in the returned `ChangeStream`.

#### **6.5 What `ChangeStream` does for database scope**

For a `Db` parent, `ChangeStream._initCursor()`:

1. Builds a new pipeline starting with `$changeStream`.
2. Uses `options.fullDocument || 'default'`.
3. Seeds `resumeToken` from `options.resumeAfter || options.startAfter || null`.
4. If a token exists, inserts it as `$changeStream.resumeAfter`.
5. Creates a database-scoped `AggregationCursor` with namespace `"<db>.1"` and forced `aggregate: 1`.

##### **Prepended pipeline shape**

```js picker
[
  {
    $changeStream: {
      fullDocument: options.fullDocument || 'default',
      resumeAfter: tokenIfPresent
    }
  },
  ...pipeline
]
```

> Warning
> `startAfter` is **not** preserved as `startAfter` in the generated stage.
> The current implementation normalizes both `resumeAfter` and `startAfter` into one `resumeToken`, then always writes `resumeAfter`.

#### **6.6 Evented mode vs iterator mode**

`ChangeStream` supports two consumption modes.

| Mode            | How it starts                                  | How you consume                           | Error delivery                                     |
| --------------- | ---------------------------------------------- | ----------------------------------------- | -------------------------------------------------- |
| Evented         | Add a `'change'` listener                      | `stream.on('change', handler)`            | Emitted as `'error'` events from the internal loop |
| Iterator / pull | Call `next()`, `hasNext()`, or use `for await` | `await stream.next()` / `for await (...)` | Thrown to the caller                               |

##### **Auto-start rule**

The constructor registers:

```js picker
this.on('newListener', (event) => {
  if (event === 'change' && !this.cursor) {
    this._initCursor().then(() => this._streamEvents());
  }
});
```

That means:

* Adding a `'change'` listener starts the stream automatically.
* Adding only `'error'` or `'close'` listeners does **not** start it.
* Pull-based usage starts it lazily through `next()` or `hasNext()`.

> Warning
> Do not mix evented consumption and iterator-based consumption on the same `ChangeStream`. Both modes share the same underlying cursor and the same `resumeToken`.

#### **6.7 Option handling deep dive**

Only describe what the code proves.

| Option / behavior | How RawMongo handles it                                                   | Notes                                                                    |
| ----------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `fullDocument`    | Written into the prepended `$changeStream` stage                          | Default is `'default'`                                                   |
| `resumeAfter`     | Seeds `stream.resumeToken`; then becomes `$changeStream.resumeAfter`      | Takes precedence over `startAfter` because <code>resumeAfter &#124;&#124; startAfter</code> |
| `startAfter`      | Seeds `stream.resumeToken` only when `resumeAfter` is absent              | Converted to `$changeStream.resumeAfter`, not `$changeStream.startAfter` |
| `session`         | Forwarded into the underlying aggregation cursor options                  | Supports session-aware watch execution through cursor initialization     |
| `batchSize`       | Forwarded to the underlying aggregation cursor                            | No `ChangeStream.batchSize()` mutator exists                             |
| `aggregate`       | Forced to `1` by the underlying cursor construction                       | Caller-supplied value is overwritten                                     |
| Other option keys | Stored on the stream and forwarded into the underlying aggregation cursor | RawMongo does not validate them here                                     |
##### **Important forwarding caveat**

`ChangeStream` both:

1. interprets some option keys itself (`fullDocument`, `resumeAfter`, `startAfter`), and
2. forwards the original `options` object into the underlying `AggregationCursor`.

So in the current implementation, keys like `fullDocument`, `resumeAfter`, `startAfter`, and `batchSize` can influence both the prepended stage and the later aggregate command object.

#### **6.8 Side effects, state changes, events, errors, cleanup**

| Aspect                               | Details                                                            |
| ------------------------------------ | ------------------------------------------------------------------ |
| Side effects                         | Opens a long-lived aggregate cursor once consumption begins        |
| State changes on `Db`                | None                                                               |
| State changes on returned stream     | `cursor`, `isClosed`, and `resumeToken` mutate over time           |
| Emitted events                       | `'change'`, `'error'`, `'close'` on the returned `ChangeStream`    |
| Throws / errors at creation time     | None expected from server interaction because no I/O happens yet   |
| Throws / errors during iterator mode | Not-connected error, server errors, and protocol errors are thrown |
| Error delivery during evented mode   | Internal loop emits `'error'` if not closed                        |
| Cleanup                              | `await stream.close()`                                             |
| Runtime environment                  | Server-side / Node driver runtime using `EventEmitter`             |

### **7. Returned `ChangeStream` Surface Relevant to `Db.watch()`**

#### **7.1 Member table**

| Member                     | Kind     | Purpose                                              | Returns                     | Notes                                                       |
| -------------------------- | -------- | ---------------------------------------------------- | --------------------------- | ----------------------------------------------------------- |
| `next()`                   | Method   | Pull the next change document                        | `Promise<object \| null>`   | Initializes lazily; updates `resumeToken` from `change._id` |
| `hasNext()`                | Method   | Check whether another change is available            | `Promise<boolean>`          | Initializes lazily                                          |
| `[Symbol.asyncIterator]()` | Method   | Iterate changes with `for await`                     | async iterator              | Uses `hasNext()` + `next()`                                 |
| `close()`                  | Method   | Mark closed, close underlying cursor, emit `'close'` | `Promise<void>`             | Explicit close path                                         |
| `resumeToken`              | Property | Last known resume token                              | any                         | Seeded from options, then updated from each change `_id`    |
| `isClosed`                 | Property | Closed flag                                          | `boolean`                   | Starts as `false`                                           |
| `cursor`                   | Property | Underlying cursor once initialized                   | `AggregationCursor \| null` | Current implementation detail, not a stable `Db` contract   |

#### **7.2 Event table**

| Event      | Payload         | When it fires                                                        | Notes                                                       |
| ---------- | --------------- | -------------------------------------------------------------------- | ----------------------------------------------------------- |
| `'change'` | change document | Each time the internal event loop reads a change                     | Adding the first `'change'` listener auto-starts event mode |
| `'error'`  | `Error`         | When `_streamEvents()` catches an error and the stream is not closed | Iterator-mode errors are thrown instead                     |
| `'close'`  | none            | When `close()` is called                                             | Natural exhaustion does **not** emit `'close'` in this file |

> Note
> The current implementation does not emit an `'end'` event.

#### **7.3 Example — evented database watch**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db();

const stream = db.watch();

stream.on('error', (err) => {
  console.error('watch error:', err);
});

stream.on('close', () => {
  console.log('watch closed');
});

stream.on('change', (change) => {
  console.log('database change:', change);
});

// Later:
await stream.close();
await client.close();
```

#### **7.4 Example — async iterator database watch**

```js picker
const stream = db.watch();

try {
  for await (const change of stream) {
    console.log(change);
  }
} finally {
  await stream.close();
}
```

#### **7.5 Example — resume from a saved token**

```js picker
let savedToken = null;

const stream = db.watch();

try {
  for await (const change of stream) {
    console.log(change);
    savedToken = stream.resumeToken;

    // stop after one change for this example
    break;
  }
} finally {
  await stream.close();
}

const resumed = db.watch([], { resumeAfter: savedToken });

try {
  const nextChange = await resumed.next();
  console.log(nextChange);
} finally {
  await resumed.close();
}
```

### **8. Recipes**

#### **8.1 Run a database-level `$currentOp` pipeline**

```js picker
const cursor = db.aggregate([{ $currentOp: {} }]);
const docs = await cursor.toArray();
console.log(docs);
```

#### **8.2 Keep memory bounded with incremental iteration**

```js picker
const cursor = db.aggregate([{ $currentOp: {} }]).batchSize(25);

for await (const doc of cursor) {
  console.log(doc);
}
```

#### **8.3 Apply a transform without a second pass**

```js picker
const opIds = await db
  .aggregate([{ $currentOp: {} }])
  .map(doc => doc.opid)
  .toArray();

console.log(opIds);
```

#### **8.4 Clone a configured cursor before consuming it**

```js picker
const base = db.aggregate([{ $currentOp: {} }]).batchSize(50).comment('ops');

const a = await base.clone().toArray();
const b = await base.clone().itcount();

console.log(a.length, b);
```

> Note
> `clone()` copies pipeline and options, but not current execution state and not any previously installed `map()` transform.

#### **8.5 Use a session with database aggregation**

```js picker
const session = client.startSession();

try {
  const cursor = db.aggregate([{ $currentOp: {} }], { session, batchSize: 20 });
  const docs = await cursor.toArray();
  console.log(docs);
} finally {
  session.endSession();
}
```

#### **8.6 Start an evented database-wide watch**

```js picker
const stream = db.watch();

stream.on('change', (change) => {
  console.log('change:', change);
});
```

This starts automatically because a `'change'` listener was attached.

#### **8.7 Start a pull-based watch instead of event mode**

```js picker
const stream = db.watch();

const first = await stream.next();
console.log(first);

await stream.close();
```

#### **8.8 Persist the latest resume token during processing**

```js picker
const stream = db.watch();
let token = null;

try {
  for await (const change of stream) {
    token = stream.resumeToken;
    console.log('token updated:', token);
    break;
  }
} finally {
  await stream.close();
}
```

#### **8.9 Close long-lived resources during shutdown**

```js picker
const stream = db.watch();
const cursor = db.aggregate([{ $currentOp: {} }]);

try {
  // application work...
} finally {
  await stream.close();
  await cursor.close();
  await client.close();
}
```

### **9. Performance Characteristics and Optimization Guidance**

#### **9.1 Lazy execution**

Both APIs are lazy.

| API              | What is lazy                             | Why it matters                                                       |
| ---------------- | ---------------------------------------- | -------------------------------------------------------------------- |
| `db.aggregate()` | Initial command execution                | Cheap to construct cursors before you decide whether to consume them |
| `db.watch()`     | Underlying cursor creation and execution | Cheap to define watch objects before attaching consumers             |

#### **9.2 Lazy BSON deserialization**

The cursor layer always executes with `lazyDocuments: true`.

That means:

* cursor batches are not eagerly materialized into plain JS objects by the connection layer
* `next()` deserializes one document at a time
* partial consumption is cheaper than full materialization

This is especially valuable for:

* early-break iteration
* long-running change streams
* large aggregation result sets you do not fully consume

#### **9.3 Memory behavior**

| Pattern              | Memory profile                | Guidance                                         |
| -------------------- | ----------------------------- | ------------------------------------------------ |
| `toArray()`          | Highest                       | Use only when full materialization is acceptable |
| `for await...of`     | Lower / streaming-friendly    | Best default for large result sets               |
| `map(...).toArray()` | Still materializes everything | Convenient, but not memory-light                 |
| `watch()` event mode | Long-lived, incremental       | Explicitly close it when done                    |

#### **9.4 Modifier timing**

Set cursor modifiers before first execution whenever possible.

| Modifier                                                                               | Safe before execution | Useful after execution                                |
| -------------------------------------------------------------------------------------- | --------------------- | ----------------------------------------------------- |
| `allowDiskUse`, `maxTimeMS`, `comment`, `collation`, `hint`, `readConcern`, `readPref` | Yes                   | Usually no effect on the already-sent initial command |
| `batchSize`                                                                            | Yes                   | Yes, because later `getMore()` reads it               |

### **10. Troubleshooting Matrix**

| Symptom                                                                       | Likely cause                                                        | How to confirm                                                                 | Fix                                                     |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------- |
| `db.aggregate(...)` returned immediately and did nothing                      | Aggregation cursors are lazy                                        | Notice no network error occurs until first `next()` / `toArray()` / iteration  | Consume the cursor                                      |
| `db.watch(...)` never starts                                                  | No `'change'` listener and no pull-based consumption occurred       | You only attached `'error'` or `'close'` listeners, or just created the stream | Add a `'change'` listener or call `next()` / iterate it |
| `stream.resumeToken` is still `null`                                          | No change has been consumed yet                                     | Log it before the first `next()` or event                                      | Read at least one change                                |
| `cursor.isClosed()` throws                                                    | The prototype method is shadowed by the boolean `isClosed` property | Check `typeof cursor.isClosed`                                                 | Use `cursor.isClosed` as a property instead             |
| `rewind()` throws `Cursor is closed`                                          | The cursor was already exhausted or explicitly closed               | Inspect `cursor.isClosed`                                                      | Create a fresh cursor or `clone()` before consuming     |
| `close` event never fires on natural stream exhaustion                        | `ChangeStream` only emits `'close'` from `close()`                  | Review `ChangeStream.close()` and `_streamEvents()` behavior                   | Call `await stream.close()` explicitly                  |
| Errors are not arriving through `'error'` listeners in iterator mode          | Iterator mode throws errors instead of emitting them                | You are using `await stream.next()` or `for await`                             | Wrap pull-based consumption in `try/catch`              |
| `Client must be connected before running operations`                          | The underlying client was not connected                             | Check whether `await client.connect()` completed                               | Connect before consuming the cursor/stream              |
| Aggregation options changed after iteration started but did not seem to apply | The initial command was already sent                                | Log when first `next()` / `toArray()` happened                                 | Set modifiers before first consumption                  |
| `itcount()` returned an unexpected result after `map()`                       | `itcount()` stops when `next()` returns a falsy value               | Check whether your transform returns `0`, `false`, or `null`                   | Avoid falsy transforms when using `itcount()`           |

### **11. Security, Safety, and Compatibility Notes**

#### **11.1 Pipelines are forwarded as-is**

RawMongo does not validate or sanitize aggregation pipelines in `Db.aggregate()` or `Db.watch()`.

> Warning
> Do not build pipelines from untrusted input without your own validation rules.

#### **11.2 Watch options are only lightly interpreted**

`ChangeStream` interprets a few keys for its internal `$changeStream` stage, but otherwise forwards options onward. This file does not validate whether the target server accepts the resulting aggregate command shape.

#### **11.3 Long-lived resources require deliberate shutdown**

Change streams and aggregation cursors can hold server-side cursor state after execution begins. The safe operational pattern is:

1. close the stream or cursor
2. then close the client

#### **11.4 Runtime assumptions**

These APIs assume:

* a connected `MongoClient`
* Node/server runtime semantics
* `EventEmitter` availability
* server support for the aggregate and change-stream command paths being attempted

This file does not perform feature detection before sending commands.

### **12. Confirmed Implementation Notes**

| Behavior                                                                                                                | Status      | Why it matters                                                 |             |                                                |
| ----------------------------------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------- | ----------- | ---------------------------------------------- |
| `db.aggregate()` returns `new AggregationCursor(client, "<db>.1", pipeline, { ...options, aggregate: 1 })`              | ✅ Confirmed | Database aggregation is cursor-based and lazy                  |             |                                                |
| `db.watch()` returns `new ChangeStream(this, pipeline, options)`                                                        | ✅ Confirmed | Watch creation is local and lazy                               |             |                                                |
| Database-scoped watch and aggregate both use a synthetic namespace ending in `.1`                                       | ✅ Confirmed | Explains `aggregate: 1` behavior and inherited cursor plumbing |             |                                                |
| `AggregationCursor` strips `session` and `noCursorTimeout` from the built command document                              | ✅ Confirmed | `session` is forwarded as an execution option instead          |             |                                                |
| Cursor execution always adds `lazyDocuments: true`                                                                      | ✅ Confirmed | Documents are BSON-deserialized lazily                         |             |                                                |
| `ChangeStream` prepends `$changeStream` with `fullDocument: options.fullDocument                                        |             | 'default'`                                                     | ✅ Confirmed | Watch pipelines are rewritten before execution |
| `resumeAfter` and `startAfter` are both normalized into `resumeToken`, then written back as `$changeStream.resumeAfter` | ✅ Confirmed | `startAfter` is not preserved distinctly                       |             |                                                |
| Adding the first `'change'` listener auto-starts event mode                                                             | ✅ Confirmed | Evented watch is opt-in through `'change'` listeners           |             |                                                |
| `ChangeStream` emits `'error'` only from its internal event loop                                                        | ✅ Confirmed | Iterator-mode errors must be caught, not listened for          |             |                                                |
| `ChangeStream` emits `'close'` from `close()` only                                                                      | ✅ Confirmed | Natural exhaustion does not emit `'close'` here                |             |                                                |
| `AggregationCursor` defines an `isClosed()` method name that is shadowed by the boolean `isClosed` instance property    | ✅ Confirmed | Use `cursor.isClosed`, not `cursor.isClosed()`                 |             |                                                |
| `AggregationCursor.clone()` copies pipeline and options, but not execution state or transform state                     | ✅ Confirmed | Clone before consumption when you want a fresh cursor          |             |     
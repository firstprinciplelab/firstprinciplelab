---
title: Debugging, Troubleshooting
description: CHAPTER 7 — Debugging, Troubleshooting & Operational Diagnostics
section: rawmongo-collection
docPath: rawmongo-collection
category: Debugging, Troubleshooting
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Collection` is a thin layer. Most real failures surface from one of four places:

1. collection-level command shaping
2. cursor and change-stream lifecycle
3. `MongoClient.executeCommand()` option/session handling
4. connection-pool and server replies

That is good news for debugging, because the module is small enough to reason about directly. It is also why many problems that look like “collection bugs” are actually cursor, session, or pool behaviors.

> **Note**
> `Collection` itself does **not** provide built-in logging, middleware, or observer hooks. The nearby built-in diagnostic surfaces are:
>
> * `QueryBuilder.dump()` / `dd()` via `collection.table()` or `collection.query()`
> * `ChangeStream` events: `change`, `error`, `close`
> * `MongoClient` events: `error`, `close`

---

### **1. Fast Diagnostic Ladder**

Use this order when isolating problems with a `Collection` handle.

| Step | Check                     | Why it matters                                                                                                                                      |
| ---- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Confirm client lifecycle  | `Collection` does not own connections; it depends on `MongoClient` and the pool                                                                     |
| 2    | Confirm namespace         | Wrong `dbName` or `collectionName` looks like missing data or broken indexes                                                                        |
| 3    | Confirm API family        | `find()`/`aggregate()` are lazy cursors; direct helpers execute immediately; `watch()` returns a `ChangeStream`; `table()` returns a `QueryBuilder` |
| 4    | Confirm option routing    | Many bugs are really option-propagation issues, especially `session`, `ordered`, `dropTarget`, and aggregate-stage payloads                         |
| 5    | Reduce to one raw command | `collection.execute(command, options)` is the cleanest way to separate helper logic from transport/server behavior                                  |

A practical pattern is to reproduce the same issue in this order:

```js picker
console.log({
  dbName: users.dbName,
  collectionName: users.collectionName,
  sameClient: users.client === client
});

const stats = await users.stats();
console.dir(stats, { depth: null });
```

Then, if needed, reduce to a raw command:

```js picker
const result = await users.execute(
  { count: users.collectionName, query: { active: true } },
  {}
);

console.dir(result, { depth: null });
```

---

### **2. Troubleshooting Matrix**

#### **Operational and lifecycle issues**

| Symptom                                                                                                                                                                | Likely cause                                                                                                                                                       | How to confirm                                                                                     | Fix                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `"Client must be connected before running operations"`                                                                                                                 | The collection is being used before `await client.connect()` completed                                                                                             | Check your startup order                                                                           | Connect first, then create/use the collection                                                                             |
| `"Pool is closed"`                                                                                                                                                     | The client was closed and the same collection/client was reused                                                                                                    | Check for `await client.close()` earlier in process lifetime                                       | Do not reuse collection handles after shutdown                                                                            |
| `find()` or `aggregate()` looks fine, but the error appears only on `next()`, `toArray()`, or `for await`                                                              | Cursor execution is lazy                                                                                                                                           | Reproduce with `const c = users.find(...);` and note that no server work happens until consumption | Wrap cursor consumption in `try/catch`, not just cursor construction                                                      |
| `cursor.isClosed()` throws a `TypeError`                                                                                                                               | ✅ Confirmed: the cursor instance has a boolean `isClosed` property that shadows the prototype method of the same name                                              | `typeof cursor.isClosed` returns `"boolean"`                                                       | Do not call `cursor.isClosed()`; for deep debugging, read the property only, or use `isExhausted()` / `objsLeftInBatch()` |
| `"Cursor is closed"` when rewinding or reusing a cursor                                                                                                                | The cursor was already closed and `rewind()` forbids reopening a closed cursor                                                                                     | Check your call order around `close()` and `rewind()`                                              | Create a fresh cursor instead of reusing a closed one                                                                     |
| Transactions or sessions seem ignored on `countDocuments()`, `distinct()`, `insertMany()`, `updateOne()`, `deleteOne()`, `findOneAndUpdate()`, or `findOneAndDelete()` | Many direct helpers either merge options into the command body or consume only a small whitelist instead of passing execution options cleanly                      | Compare the helper to `collection.execute()` or cursor-backed paths                                | For session-sensitive work, prefer `execute()` or cursor-backed reads (`find()`, `aggregate()`, `watch()`)                |
| Session or transaction behavior is still broken even on session-aware paths                                                                                            | ✅ Confirmed implementation mismatch: `ClientSession.id` is already `{ id: UUID }`, but `MongoClient.executeCommand()` wraps it again as `lsid: { id: session.id }` | Inspect `session.id` and the `executeCommand()` session injection logic                            | This requires a library fix; treat session/transaction support as needing verification in this snapshot                   |
| `bulkWrite()` is slower than expected, or you get partial success with `ordered: false`                                                                                | `bulkWrite()` is a sequential JavaScript loop over the individual helpers, not one server-side bulk command                                                        | Reproduce with a small mixed batch and step through the operations                                 | Use it as a convenience API only; do not assume wire-level bulk semantics                                                 |
| `bulkWrite()` result looks odd for upserts                                                                                                                             | ✅ Confirmed: `upsertedIds` can be populated while `upsertedCount` stays `0`                                                                                        | Inspect both fields in the returned result                                                         | Treat `upsertedIds` as the reliable signal in this implementation                                                         |
| `collection.explain().find()` or `collection.explain().aggregate()` fails                                                                                              | ✅ Confirmed: the provided `FindCursor` and `AggregationCursor` implementations do not implement `explain()`                                                        | Search the cursor source or call the method and observe the failure                                | Use `collection.explain().count()` only, or build a raw explain command with `execute()`                                  |
| `users.table().explain()` fails                                                                                                                                        | `QueryBuilder.explain()` also calls cursor `.explain()`                                                                                                            | Reproduce via `users.table().where(...).explain()`                                                 | Same fix: use raw `execute()` or the collection’s explicit count explain path                                             |
| Adding a `change` listener starts the change stream immediately                                                                                                        | ✅ Confirmed: `ChangeStream` auto-starts on the first `"change"` listener via the `newListener` hook                                                                | Check `stream.cursor` before and after adding the first listener                                   | Attach listeners only when you are ready, or use iterator mode instead                                                    |
| Cursor event listeners never fire                                                                                                                                      | Although `AbstractCursor` extends `EventEmitter`, the provided cursor implementation does not emit diagnostic cursor events                                        | Search for `emit(` in `cursor.js`                                                                  | Use `try/catch/finally` and explicit cursor methods instead of relying on cursor events                                   |
| `listIndexes()` or `indexInformation()` appears incomplete on a collection with many indexes                                                                           | The DB helper returns only `cursor.firstBatch`                                                                                                                     | Compare with server-side expectations on a very large index set                                    | Use a lower-level command path if you need full paging                                                                    |
| `chunk()` stops on full batches but not on the final partial batch                                                                                                     | ✅ Confirmed: `false` is only checked inside the full-batch branch                                                                                                  | Reproduce with a collection size that is not an exact multiple of `size`                           | Use a manual cursor loop if the final partial batch must also support early termination                                   |
| `chunk()` leaves cleanup feeling fragile when the callback throws                                                                                                      | `chunk()` does not use `try/finally` around the cursor                                                                                                             | Throw inside the callback and inspect cleanup behavior                                             | Use an explicit `find()` loop with your own `try/finally` when cleanup must be strict                                     |
| Legacy bulk modifiers such as `hint`, `collation`, or `arrayFilters` appear to be accepted but have no effect                                                          | `LegacyBulkFind` stores them on queued ops, but `_update()` / `_delete()` do not consume them                                                                      | Queue a legacy bulk op and compare it to the emitted helper behavior                               | Treat the legacy bulk API as compatibility-only; prefer direct collection helpers                                         |

---

### **3. Built-In Diagnostic Surfaces**

#### **3.1 What you can inspect directly**

| Surface                            | What to inspect                                                                        | Stable?                         | Notes                                                               |
| ---------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------- |
| `Collection`                       | `dbName`, `collectionName`, `client`                                                   | ✅ Confirmed                     | Safe identity checks                                                |
| `Collection`                       | `stats()`, `listIndexes()`, `indexInformation()`                                       | ✅ Confirmed                     | Useful for namespace and metadata validation                        |
| `Collection`                       | `options`                                                                              | Not part of the stable API      | Stored on the handle, but not automatically applied by most methods |
| `FindCursor` / `AggregationCursor` | `hasNext()`, `toArray()`, `forEach()`, `objsLeftInBatch()`, `isExhausted()`, `close()` | ✅ Confirmed                     | Public cursor-facing diagnostics                                    |
| `FindCursor` / `AggregationCursor` | `executed`, `id`, `batch`, `_batchIndex`, `isClosed` boolean                           | Not part of the stable API      | Useful for deep debugging only                                      |
| `ChangeStream`                     | `resumeToken`, `cursor`, `isClosed`                                                    | Partly stable / partly internal | `resumeToken` is meaningful; `cursor` is internal machinery         |
| `QueryBuilder`                     | `dump()`                                                                               | ✅ Confirmed                     | Best built-in query inspection tool                                 |
| `QueryBuilder`                     | `dd()`                                                                                 | ✅ Confirmed                     | Dumps query state and then exits the process                        |

> **Warning**
> `QueryBuilder.dd()` calls `process.exit(1)`. Use it only in CLI scripts, tests, or deliberately short-lived processes.

#### **3.2 Event and output surfaces**

| Surface                            | Emits / outputs               | Use case                   | Notes                                       |
| ---------------------------------- | ----------------------------- | -------------------------- | ------------------------------------------- |
| `Collection`                       | none                          | n/a                        | No collection-level events or logger        |
| `FindCursor` / `AggregationCursor` | none in the provided source   | n/a                        | Do not expect cursor `error`/`close` events |
| `ChangeStream`                     | `change`, `error`, `close`    | Live watch diagnostics     | Real evented surface                        |
| `MongoClient`                      | `error`, `close`              | Pool/transport diagnostics | Forwarded from the connection pool          |
| `QueryBuilder.dump()`              | console output                | Query debugging            | Prints filter, pipeline, and options        |
| `QueryBuilder.dd()`                | console output + process exit | last-resort debug stop     | Use with care                               |

#### **3.3 Best built-in debug tool for fluent queries**

When the collection has already been turned into a builder via `table()` or `query()`, use `dump()` first:

```js picker
users
  .table()
  .where("active", true)
  .orderBy("_id", "desc")
  .dump();
```

This prints:

* current filter
* current pipeline, if aggregation mode is enabled
* current options

That is the most direct inspection surface available for collection-to-builder flows.

---

### **4. Error Flow & Visible Messages**

#### **4.1 Where collection errors actually come from**

Most collection operations eventually go through:

```text
Collection
  -> MongoClient.executeCommand()
  -> ConnectionPool.acquire()
  -> Connection.command()
  -> server reply
```

At the connection level, replies with `ok === 0` are rejected using:

* `errmsg`, when present
* otherwise `"Unknown MongoDB Error"`

That means many server-side command failures already become ordinary thrown `Error` objects before `Collection` sees them.

Some collection methods also perform their own extra `ok === 0` checks, but those are largely redundant with the lower-level transport behavior.

#### **4.2 Exact visible messages in the provided source**

| Message                                                                           | Where it comes from                                        | When it appears                                  |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------ |
| `Client must be connected before running operations`                              | `MongoClient.executeCommand()`                             | Commands issued before the client is connected   |
| `Pool is closed`                                                                  | `ConnectionPool.acquire()`                                 | Commands issued after the pool has been closed   |
| `Cursor is closed`                                                                | `AbstractCursor.rewind()`                                  | Rewinding a closed cursor                        |
| `DocumentNotFound`                                                                | `QueryBuilder.firstOrFail()`                               | A builder-based lookup returned no document      |
| `QueryBuilder: Collection not set.`                                               | `QueryBuilder.explain()`                                   | Builder explain path without a collection        |
| `Transaction already in progress`                                                 | `ClientSession.startTransaction()`                         | Starting a transaction twice on the same session |
| `Session has ended`                                                               | `ClientSession.startTransaction()`                         | Starting a transaction on an ended session       |
| `No transaction in progress`                                                      | `ClientSession.commitTransaction()` / `abortTransaction()` | Commit or abort without an active transaction    |
| `authenticate() is not supported. Provide auth credentials in connection string.` | `Db.authenticate()`                                        | Calling the legacy DB auth helper                |

> **Note**
> Methods such as `insertMany()`, `findOneAndUpdate()`, `findAndModify()`, and the cursor initialization paths also throw `Error(res.errmsg)` in their own code. In practice, many server failures will already have been rejected one layer lower.

---

### **5. Semantic Surprises That Often Look Like Bugs**

These are not random edge cases. They are direct consequences of the current implementation.

| Surprise                                                                                                                         | Actual behavior                                                                                      | Recommended response                                                          |
| -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `upsert()` feels too limited                                                                                                     | It always wraps your payload as `{ $set: update }` and forces `upsert: true`                         | Use `updateOne()` when you need raw update operators                          |
| `latest()` / `oldest()` does not follow your app timestamp field                                                                 | They sort by `_id`, not `createdAt`                                                                  | Sort explicitly by your real time field                                       |
| `estimatedDocumentCount()` does not behave like a separate metadata estimator                                                    | It delegates to `countDocuments({}, options)`                                                        | Treat it as a count-helper alias in this implementation                       |
| `drop(options)` accepts options but nothing changes                                                                              | `Collection.drop(options)` delegates to `Db.dropCollection(name)`, which ignores the second argument | Use `execute()` if you need a custom drop command shape                       |
| `listSearchIndexes(options)` does not accept normal aggregate execution options                                                  | Its `options` object becomes the `$listSearchIndexes` stage payload                                  | Use a custom aggregate or raw command path when you need different routing    |
| `find()` modifier chaining behaves strangely when you also pass initial options                                                  | The final find command spreads `modifiers` first and `options` second                                | Avoid duplicate keys across both mechanisms                                   |
| `findOne()` always returns one document, but the underlying command shape may still be influenced by overlapping initial options | `findOne()` adds `.limit(1)`, but initial `options` are still spread later in the find command       | Keep `findOne()` options minimal and avoid passing overlapping find modifiers |

> **Warning**
> The collection constructor stores `collection.options`, but regular methods do **not** read those stored handle options as automatic per-operation defaults.

---

### **6. Practical Diagnostic Snippets**

#### **6.1 Verify namespace and collection metadata**

```js picker
console.log({
  dbName: users.dbName,
  collectionName: users.collectionName
});

console.dir(await users.stats(), { depth: null });
console.dir(await users.indexInformation(), { depth: null });
```

Use this first when you suspect:

* the wrong database
* the wrong collection
* a missing/hidden index
* capped-vs-uncapped confusion

#### **6.2 Reduce a helper problem to one raw command**

```js picker
try {
  const result = await users.execute(
    {
      count: users.collectionName,
      query: { active: true }
    },
    {}
  );

  console.dir(result, { depth: null });
} catch (err) {
  console.error(err);
}
```

This is the cleanest way to distinguish:

* helper-shaping issues
* session/option routing problems
* server-side command errors

#### **6.3 Debug a fluent query created from `Collection.table()`**

```js picker
users
  .table()
  .where("active", true)
  .orderBy("_id", "desc")
  .limit(10)
  .dump();
```

Use this before blaming pagination, filtering, or projection logic.

#### **6.4 Add change-stream diagnostics**

```js picker
const stream = users.watch();

stream.on("change", (change) => {
  console.log("change", change);
});

stream.on("error", (err) => {
  console.error("stream error", err);
});

stream.on("close", () => {
  console.log("stream closed");
});
```

This is the right place for event-based diagnostics. Do not expect equivalent events from cursors.

#### **6.5 Session-sensitive fallback**

```js picker
const session = client.startSession();

try {
  const result = await users.execute(
    {
      count: users.collectionName,
      query: { active: true }
    },
    { session }
  );

  console.dir(result, { depth: null });
} finally {
  session.endSession();
}
```

Use this only as a diagnostic fallback in this code snapshot, because the session implementation itself has a confirmed `lsid` shape issue that needs library-level verification.

---

### **7. Summary**

The fastest way to debug `Collection` is to remember what it is and what it is not.

It **is**:

* a thin namespace-aware command shaper
* a factory for cursors, change streams, and query builders
* a convenient bridge into `Db` and `MongoClient`

It is **not**:

* a logging framework
* a hook/middleware surface
* a model hydrator
* a guaranteed session-safe abstraction for every helper method in this snapshot

The most important collection-specific diagnostics are:

* verify client and pool lifecycle first
* verify namespace second
* distinguish lazy cursor execution from immediate helper execution
* treat session/transaction behavior with extra care
* use `QueryBuilder.dump()` for fluent queries
* use `ChangeStream` events for watch diagnostics
* reduce to `collection.execute()` whenever helper behavior becomes ambiguous

That workflow will isolate nearly every real issue in the provided `Collection` implementation.

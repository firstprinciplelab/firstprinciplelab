# **RawMongo — src/rawmongo/driver/cursor.js Documentation**

## **CHAPTER 4 — Performance, Troubleshooting, Safety, Compatibility & Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Overview**

This chapter covers the operational side of `cursor.js`:

* how the cursor behaves under load
* what actually costs CPU, memory, and round trips
* how to debug incorrect or surprising behavior
* what safety and security boundaries the module does **not** enforce
* which runtime assumptions the file makes
* a direct FAQ and a compact reference appendix

All items below are **✅ Confirmed** from the shipped `cursor.js` implementation and the adjacent driver code that actually executes commands and returns lazy cursor batches.

---

# **2. Performance Characteristics and Optimization Guidance**

## **2.1 Confirmed hot-path behavior**

`cursor.js` is optimized around **lazy execution** and **lazy BSON materialization**.

That means:

1. **Creating a cursor is cheap**
   `find()` and `aggregate()` only construct an object. No server command runs until consumption starts.

2. **The initial command runs on first use**
   The first `next()`, `hasNext()`, `toArray()`, `forEach()`, or async-iterator step triggers `_initialize()`.

3. **Cursor commands force `lazyDocuments: true`**
   Both `_initialize()` and `_getMore()` call `client.executeCommand(..., execOptions)` where `execOptions` always include `lazyDocuments: true`.

4. **The pool/protocol layer honors that flag**
   When `lazyDocuments` is enabled, the connection layer keeps cursor batch documents as raw BSON `Buffer` values or iovec-style split views instead of eagerly deserializing them.

5. **`next()` pays the decode cost**
   Deserialization happens only when a document is actually consumed.

6. **Batches are replaced, not accumulated**
   `_getMore()` assigns `this.batch = newBatch` and resets the index. It does not append to older batches.

7. **Consumed batches are cleared**
   After the last document in a batch is read, `next()` clears `this.batch` and resets `_batchIndex` to reduce long-lived array retention.

8. **Each command uses the pool, then releases the connection**
   `MongoClient.executeCommand()` acquires a pooled connection, runs the command, and releases the connection in a `finally` block. The cursor object does not hold a client socket permanently.

> **Tip**
> The main optimization in this module is not “faster arrays.” It is “don’t deserialize, store, or retain more than the current cursor position requires.”

---

## **2.2 Performance profile by operation**

| Operation                                          | What happens                                                         | Main cost drivers                                        | Memory profile                                |
| -------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------- |
| Construct cursor                                   | Local object creation only                                           | negligible                                               | tiny                                          |
| First `next()` / `hasNext()`                       | Builds initial command, acquires connection, gets first batch        | network latency, server execution, first document decode | current batch only                            |
| `next()` within a loaded batch                     | Reads current entry, optionally deserializes BSON, applies transform | BSON size, transform cost                                | one current batch                             |
| `hasNext()` when batch is empty but cursor is live | Issues one `getMore()`                                               | network latency                                          | one new batch                                 |
| `next()` when batch is empty but cursor is live    | Repeats `getMore()` until data arrives or cursor closes              | network latency, server behavior                         | one current batch                             |
| `toArray()`                                        | Iterates through all remaining results and stores them               | total result size, decode cost                           | grows with all remaining docs                 |
| `forEach(fn)`                                      | Iterates sequentially and awaits callback per doc                    | callback latency, network                                | one current batch unless callback stores docs |
| `itcount()`                                        | Iterates remaining results and counts truthy returns                 | network, decode, transform truthiness                    | one current batch                             |
| `close()`                                          | Marks closed and may send `killCursors`                              | one extra command round trip                             | minimal                                       |

---

## **2.3 Memory behavior**

### **Streaming path**

The most memory-efficient usage is:

```js
for await (const doc of cursor) {
  // process doc and discard it
}
```

In that pattern, the module usually retains only:

* the current batch
* a small amount of cursor state
* optional reusable scratch space for iovec-to-buffer merges

### **`toArray()` path**

The least memory-efficient usage is:

```js
const docs = await cursor.toArray();
```

That keeps the full remaining result set in memory because `toArray()` pushes every yielded document into an array before resolving.

### **Iovec merge behavior**

For lazy cursor documents that arrive as split iovec views:

* documents larger than **256 KB** get a dedicated exact-size `Buffer`
* smaller documents are copied into a reusable slab
* the slab is at least **64 KB**

This reduces repeated small allocations during lazy deserialization.

> **Warning**
> Large documents still become full contiguous buffers before `BSON.deserialize(...)`. Lazy mode delays decode work; it does not eliminate the need for contiguous BSON input at decode time.

---

## **2.4 Latency behavior**

### **Time to first document**

The first document is delayed by:

* initial command construction
* connection acquisition
* server execution
* first reply parsing
* BSON deserialization for the first consumed document

### **Time to subsequent documents in the same batch**

Within a local batch, there is no new network round trip. Cost is mostly:

* array access
* BSON deserialization if still raw
* `map(fn)` cost, if present

### **Time across batch boundaries**

Crossing a batch boundary triggers `getMore()`, which adds:

* another pooled connection acquisition
* another server round trip
* another reply decode

> **Note**
> `hasNext()` is not a purely local check. It may perform I/O.

---

## **2.5 Throughput behavior**

`cursor.js` is fundamentally **sequential**.

* `next()` returns one item at a time
* `forEach(fn)` awaits each callback before moving on
* async iteration yields one item at a time
* there is no internal concurrency control, worker pool, or parallel batch decoding

This is a good fit for correctness and backpressure-by-structure, but it means throughput is limited by the slowest step in the consumption chain:

* network
* BSON decode
* transform function
* user callback

---

## **2.6 What is optimized vs what is not**

### **Optimized in this file**

| Behavior                       | Status      | Why it helps                                       |
| ------------------------------ | ----------- | -------------------------------------------------- |
| Lazy first execution           | ✅ Confirmed | avoids unnecessary I/O                             |
| Lazy BSON decode               | ✅ Confirmed | avoids decoding unread docs                        |
| Batch replacement              | ✅ Confirmed | avoids retaining old batches                       |
| Consumed batch clearing        | ✅ Confirmed | reduces array retention                            |
| Reusable iovec scratch slab    | ✅ Confirmed | reduces repeated small allocations                 |
| Connection release per command | ✅ Confirmed | avoids pinning a client connection in cursor state |

### **Not optimized in this file**

| Behavior                                  | Status            | Result                                                 |
| ----------------------------------------- | ----------------- | ------------------------------------------------------ |
| Parallel callback execution               | ❌ Not implemented | `forEach(fn)` is sequential                            |
| Deep cloning of filters/pipelines/options | ❌ Not implemented | shared nested state remains possible                   |
| Auto-close on early loop exit             | ❌ Not implemented | caller should close explicitly                         |
| Validation of option types/values         | ❌ Not implemented | incorrect values pass through                          |
| Multi-stage transform chains              | ❌ Not implemented | `map(fn)` stores one function only                     |
| Hard terminal close semantics             | ❌ Not implemented | closed cursors can still behave unexpectedly if reused |

---

## **2.7 Optimization guidance**

| Goal                                           | Recommended pattern                                | Avoid                                                    | Why                                                   |
| ---------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------- |
| Keep memory bounded                            | async iteration or manual `next()` loop            | `toArray()` on large or unknown result sets              | `toArray()` stores everything                         |
| Reduce transfer size                           | use `project()`                                    | reading full documents when only a few fields are needed | smaller docs cost less to ship and decode             |
| Reduce server round trips                      | use a positive `batchSize()` tuned to the workload | tiny batch sizes for bulk scans                          | fewer `getMore()` calls                               |
| Avoid accidental state carryover               | use `clone()` or build a fresh cursor              | mutating and reusing a partially consumed cursor         | clean state is simpler and safer                      |
| Keep per-doc CPU low                           | keep `map(fn)` cheap and pure                      | expensive transforms inside `next()` path                | transform runs for every consumed doc                 |
| Avoid leaked server cursors on early exit      | `try/finally` with `await cursor.close()`          | breaking loops without cleanup                           | this file does not auto-close                         |
| Preserve correctness in session-sensitive code | treat `count()` / `size()` as separate commands    | assuming they behave exactly like cursor iteration       | they use a different execution path                   |
| Avoid batch-size surprises                     | pass a positive integer                            | falsy `batchSize` values                                 | `getMore()` and aggregate builder fall back to `1000` |

### **Recommended production template**

```js
const cursor = collection
  .find(filter, { batchSize: 250, session })
  .project(projection);

try {
  for await (const doc of cursor) {
    await handle(doc);
  }
} finally {
  await cursor.close();
}
```

This pattern aligns best with how the module is actually implemented.

---

# **3. Debugging and Troubleshooting Matrix**

## **3.1 Troubleshooting matrix**

| Symptom                                                                                   | Likely cause                                                                                                              | How to confirm                                                                                                     | Fix                                                                                                   |   |       |                                |                                   |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | - | ----- | ------------------------------ | --------------------------------- |
| `TypeError: cursor.isClosed is not a function`                                            | Instance field `isClosed` shadows the method of the same name                                                             | Check `typeof cursor.isClosed`                                                                                     | Read `cursor.isClosed` as a boolean property; do not call it as a method                              |   |       |                                |                                   |
| `toArray()` uses too much memory                                                          | `toArray()` stores all remaining results in an array                                                                      | Compare with an async-iteration version                                                                            | Use `for await...of` or manual `next()`                                                               |   |       |                                |                                   |
| `hasNext()` is slower than expected                                                       | It may issue `getMore()`                                                                                                  | Time calls at batch boundaries                                                                                     | Do not assume `hasNext()` is local-only                                                               |   |       |                                |                                   |
| `next()` appears to block across empty batches                                            | `next()` loops until it gets a doc or the cursor closes                                                                   | Compare `next()` vs `hasNext()` behavior on sparse/tailable workloads                                              | Use `hasNext()` to check availability before `next()` in polling-style code                           |   |       |                                |                                   |
| Chained modifiers seem ignored by constructor options                                     | Raw `options` are spread after find modifiers or generated aggregate fields                                               | Look for overlapping keys such as `projection`, `limit`, `filter`, `cursor`, or `aggregate` in constructor options | Do not pass overlapping raw command keys unless intentional                                           |   |       |                                |                                   |
| `batchSize(0)` or another falsy batch size does not stick                                 | Builder logic uses `cmdOptions.batchSize                                                                                  |                                                                                                                    | 1000`and`this.options.batchSize                                                                       |   | 1000` | Inspect the value actually set | Use a positive integer batch size |
| `count()` or `size()` behaves differently from cursor iteration in session-sensitive code | They run a separate command path and do not pass execution options the same way `_initialize()` does                      | Compare source paths: `count()` vs `next()`                                                                        | Treat `count()` / `size()` as separate commands; do not assume identical transaction/session behavior |   |       |                                |                                   |
| `map()` transform disappears after `clone()`                                              | `_transform` is not copied by `clone()`                                                                                   | Compare `base` vs `base.clone()` output                                                                            | Reapply `map(fn)` on the clone                                                                        |   |       |                                |                                   |
| `itcount()` returns too small a number after `map()`                                      | `itcount()` stops when `next()` returns a falsy value                                                                     | Reproduce with `map(() => 0)`                                                                                      | Do not combine `itcount()` with transforms that may return falsy values                               |   |       |                                |                                   |
| `rewind()` throws `Cursor is closed`                                                      | The cursor was already marked closed                                                                                      | Inspect `cursor.isClosed`                                                                                          | Create a fresh cursor or clone before execution instead of rewinding a closed one                     |   |       |                                |                                   |
| Cursor still yields data after `close()`                                                  | `close()` does not clear buffered docs and does not guard future initialization on a never-executed cursor                | Check call order and `objsLeftInBatch()`                                                                           | Treat `close()` as terminal by convention and stop using that instance                                |   |       |                                |                                   |
| Breaking out of `for await...of` leaves cleanup to the caller                             | This file does not auto-close on loop break                                                                               | Check your loop for a `finally` block                                                                              | Always wrap early-exit consumption in `try/finally`                                                   |   |       |                                |                                   |
| `noCursorTimeout` seems ignored on aggregation                                            | `_buildAggCommand()` strips `noCursorTimeout`                                                                             | Inspect aggregate builder behavior                                                                                 | Do not rely on `noCursorTimeout` through `AggregationCursor`                                          |   |       |                                |                                   |
| `objsLeftInBatch()` says `0`, but more docs can still be fetched                          | It reports only local batch state, not total server-side remainder                                                        | Call `hasNext()` after `objsLeftInBatch() === 0`                                                                   | Treat it as a local-batch meter only                                                                  |   |       |                                |                                   |
| `Client must be connected before running operations`                                      | `MongoClient.executeCommand()` requires a connected pool                                                                  | Check whether `connect()` ran successfully                                                                         | Connect the client before cursor use                                                                  |   |       |                                |                                   |
| A custom cursor subclass does not initialize correctly                                    | `_initialize()` only auto-selects `_buildFindCommand()` for `FindCursor` and `_buildAggCommand()` for `AggregationCursor` | Inspect `instanceof` checks                                                                                        | Use the exported cursor classes; this file is not a public subclassing extension point                |   |       |                                |                                   |

---

## **3.2 Fast diagnostic checklist**

When a cursor behaves unexpectedly, check these first:

1. Are you accidentally passing raw overlapping command keys in `options`?
2. Are you calling `cursor.isClosed()` instead of reading `cursor.isClosed`?
3. Did you already partially consume the cursor before calling `toArray()` or `forEach()`?
4. Are you relying on `clone()` to copy `map(fn)`?
5. Are you using `rewind()` after the cursor already opened?
6. Are you assuming `hasNext()` cannot hit the server?
7. Are you assuming `close()` makes the object unusable in every path?
8. Are you assuming `count()` shares the same execution path as `next()`?

---

## **3.3 Safe debugging techniques**

### **Inspect local batch state**

```js
console.log({
  executed: cursor.executed,
  id: cursor.id?.toString?.(),
  isClosed: cursor.isClosed,
  localRemaining: cursor.objsLeftInBatch()
});
```

This is useful because the module’s control flow is driven almost entirely by:

* `executed`
* `id`
* `batch`
* `_batchIndex`
* `isClosed`

### **Confirm whether network I/O is occurring**

Wrap timing around:

```js
await cursor.hasNext();
await cursor.next();
```

A sudden latency jump at batch boundaries usually means `getMore()` ran.

### **Confirm transform behavior separately**

If a cursor pipeline seems wrong, test without `map(fn)` first. Since the transform is applied inside `next()`, it can hide whether the issue is:

* server data
* BSON decode
* cursor position
* your transform function

---

# **4. Security and Safety Notes**

## **4.1 Raw command overlay means raw power**

This module does not sanitize or validate most command-shaping inputs.

That includes:

* `filter`
* `pipeline`
* `options`
* find modifiers
* aggregate options
* comment, hint, collation, read concern, and read preference payloads

Because `options` are spread directly into command documents, untrusted keys can alter the outgoing command shape.

> **Warning**
> Do not pass untrusted objects directly into cursor constructor options. In this module, `options` is not a safe, whitelisted config object. It is a command overlay.

---

## **4.2 Input objects are retained by reference**

The module stores these by reference:

* `FindCursor.filter`
* `AggregationCursor.pipeline`
* `options` on both cursor types

That means post-construction mutation by other code can change later behavior.

### **Safer pattern**

```js
const filter = { active: true };
const options = { batchSize: 100 };

const cursor = collection.find(
  { ...filter },
  { ...options }
);
```

This is especially important when multiple components share the same object graph.

---

## **4.3 `map(fn)` runs your code on the hot path**

`map(fn)` stores a user-supplied function that runs inside `next()` for every consumed document.

That means:

* transform exceptions propagate to the caller
* heavy transforms directly reduce cursor throughput
* impure transforms can make debugging cursor position issues harder

### **Safe pattern**

```js
const cursor = collection.find(filter);

try {
  for await (const doc of cursor.map(transform)) {
    // ...
  }
} finally {
  await cursor.close();
}
```

### **Why the `finally` matters**

If `transform` throws, this file does not auto-close the cursor for you.

---

## **4.4 Cleanup is best-effort, not auditable by itself**

`close()`:

* marks the cursor closed immediately
* attempts `killCursors` if the server cursor ID is still live
* swallows any error thrown by that cleanup command

This is convenient for normal application shutdown paths, but it means `close()` alone is not an auditable proof that the server acknowledged cursor termination.

> **Warning**
> If disposal guarantees matter to your application, log and monitor around cursor lifecycle in your own code. This file intentionally ignores `killCursors` failures.

---

## **4.5 No built-in redaction or logging**

`cursor.js` does not log anything and does not redact anything.

That means:

* no automatic trace output
* no automatic masking of filters, comments, or options
* no built-in observability hooks at the cursor layer

If you add logging around cursor creation or execution, treat filters, comments, and raw option payloads as potentially sensitive.

---

## **4.6 No guardrails for dangerous reuse**

This module does not fully prevent misuse such as:

* reusing a closed cursor
* mutating shared input objects after construction
* passing conflicting raw command keys
* rewinding after a live server cursor was already opened

These are correctness and safety hazards, not just style issues.

---

# **5. Compatibility and Runtime Assumptions**

## **5.1 Runtime assumptions**

| Assumption                                | Status      | Why it matters                                                     |
| ----------------------------------------- | ----------- | ------------------------------------------------------------------ |
| Node-style runtime                        | ✅ Confirmed | imports `node:events` and relies on `Buffer`                       |
| ESM-style module system                   | ✅ Confirmed | uses `import` / `export` syntax                                    |
| Promise + async iterator support          | ✅ Confirmed | `async`, `await`, and `[Symbol.asyncIterator]()` are used directly |
| BSON implementation available as `#bson`  | ✅ Confirmed | required for deserialize, `Long`, `UUID`, etc. in adjacent layers  |
| `client.executeCommand()` contract exists | ✅ Confirmed | cursor execution depends on it                                     |
| Namespace format is `db.collection`       | ✅ Confirmed | code splits namespace on the first `.`                             |

---

## **5.2 Driver integration assumptions**

This module assumes the client layer will provide:

* pooled command execution
* `$db` injection
* session ID injection when `options.session` is passed as an execution option
* transaction fields when the session is in a transaction

That integration exists in `MongoClient.executeCommand()`.

### **What cursor.js itself does not do**

It does **not** directly inject:

* `$db`
* `lsid`
* `txnNumber`
* `autocommit`
* `startTransaction`

Those are client-layer responsibilities.

---

## **5.3 Session and transaction caveat**

Normal cursor iteration paths call:

```js
client.executeCommand(dbName, cmd, execOptions)
```

where `execOptions` contain `this.options` plus `lazyDocuments: true`.

That allows the client layer to inspect `options.session` and inject session/transaction metadata correctly.

However, `FindCursor.count()` and `close()` do **not** follow that same path:

* `count()` spreads `this.options` into the command document and calls `executeCommand(dbName, cmd)` without execution options
* `close()` calls `executeCommand(dbName, killCmd)` without execution options

> **Warning**
> Do not assume every cursor-related method participates in session/transaction handling the same way. The main iteration path and the standalone command helpers are not implemented identically.

---

## **5.4 What this module is not**

| Not this                           | Why                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------ |
| Not a Node `Readable` stream       | no stream interface is implemented                                                   |
| Not a model hydrator               | returns plain deserialized documents unless transformed                              |
| Not a change stream                | change streams are built in `change_stream.js` on top of `AggregationCursor`         |
| Not a public subclassing framework | `AbstractCursor` is internal and builder selection uses explicit `instanceof` checks |
| Not a browser-targeted abstraction | server-side Node primitives are used directly                                        |
| Not an evented cursor API          | inherits `EventEmitter`, but defines no cursor events of its own                     |

---

## **5.5 Adjacent-module compatibility notes**

### **Collection integration**

`Collection.find()` returns `FindCursor`.
`Collection.aggregate()` returns `AggregationCursor`.
`Collection.findOne()` creates a `FindCursor`, applies `limit(1)`, reads one document with `next()`, then explicitly closes it.

### **Database integration**

`Db.aggregate()` returns an `AggregationCursor` with `aggregate: 1` in options, which overrides the default collection name in the builder.

### **Change stream integration**

`ChangeStream` wraps an `AggregationCursor` and adds:

* event emission
* resume token tracking
* cluster/database/collection scope handling

If you want evented change delivery, use `ChangeStream`, not `cursor.js` directly.

---

# **6. FAQ**

## **6.1 Does creating a cursor send a command immediately?**

No.

The initial command is deferred until the cursor is first consumed. Construction only stores state such as `client`, `namespace`, `filter` or `pipeline`, and `options`.

---

## **6.2 Can `hasNext()` hit the server?**

Yes.

If the local batch is empty and the server cursor ID is still live, `hasNext()` issues `_getMore()`.

---

## **6.3 Are documents deserialized eagerly or lazily?**

Lazily.

Cursor execution forces `lazyDocuments: true`, the pool/protocol layer keeps cursor batch entries as raw BSON buffers or iovec views, and `next()` deserializes each document on demand.

---

## **6.4 What is the difference between `count()` and `size()`?**

`count()` runs a separate `count` command for the cursor filter.

`size()` is just:

```js
count(true)
```

So it runs the same separate command but also forwards `limit` and `skip` when those modifiers are present and truthy.

---

## **6.5 Does `clone()` copy everything?**

No.

### **`FindCursor.clone()` copies**

* the same `client`
* the same `namespace`
* the same `filter` reference
* a shallow copy of `options`
* a shallow copy of `modifiers`

### **`AggregationCursor.clone()` copies**

* the same `client`
* the same `namespace`
* a shallow-copied pipeline array
* a shallow copy of `options`

### **What it does not copy**

* `_transform` from `map(fn)`
* deep nested objects

---

## **6.6 Does `rewind()` clean up the old server cursor?**

No.

`rewind()` only resets local state:

* `executed = false`
* `id = null`
* `batch = []`
* `_batchIndex = 0`

It does not send `killCursors`.

---

## **6.7 Do I need to call `close()` if I break out of a loop early?**

Yes, that is the safest pattern.

This file does not auto-close the cursor when you:

* break out of `for await...of`
* stop a manual `hasNext()` / `next()` loop early
* throw inside `forEach(fn)`
* throw inside `map(fn)` or other consumption logic

---

## **6.8 Does `close()` make the cursor permanently unusable?**

Not as strongly as most callers would expect.

`close()` sets `isClosed = true`, but:

* it does not clear an already-buffered batch
* it does not stop `_initialize()` from running later if the cursor was never executed

So the safe rule is: **treat a closed cursor as dead and do not reuse it**, even though the file does not fully enforce that contract.

---

## **6.9 Does this cursor emit events like `data`, `end`, or `close`?**

No.

The base class extends `EventEmitter`, but `cursor.js` itself does not emit documented cursor lifecycle events.

If you want an evented abstraction, use `ChangeStream`, not `FindCursor` or `AggregationCursor`.

---

## **6.10 Can I rely on `cursor.isClosed()`?**

No.

The constructor creates a boolean instance field named `isClosed`, which shadows the prototype method with the same name. In practice, read `cursor.isClosed` as a property.

---

## **6.11 Is `toArray()` safe for large result sets?**

No, not if you want bounded memory use.

`toArray()` is convenient, but it stores the full remaining result set in memory before resolving.

---

## **6.12 Does `AggregationCursor` honor `noCursorTimeout`?**

Not in this file.

`_buildAggCommand()` explicitly removes `noCursorTimeout` from `options` before constructing the command.

---

## **6.13 What does `objsLeftInBatch()` actually mean?**

Only the number of documents left in the **current local batch**:

```js
this.batch.length - this._batchIndex
```

It does not mean “total results left on the server.”

---

## **6.14 Should I use `findOne()` instead of a cursor when I need one document?**

Usually yes.

`Collection.findOne()` creates a cursor, applies `limit(1)`, reads one document, and then closes that cursor for you. That is simpler and safer than manually managing a cursor when you only need a single result.

---

# **7. Reference Appendix**

## **7.1 Stable export reference**

| Export              | Public? | Purpose                                                |
| ------------------- | ------- | ------------------------------------------------------ |
| `FindCursor`        | Yes     | Lazy, batch-based consumption of `find()` results      |
| `AggregationCursor` | Yes     | Lazy, batch-based consumption of `aggregate()` results |
| `AbstractCursor`    | No      | Internal shared engine                                 |

---

## **7.2 Command templates used by this module**

### **Initial `find` command**

```js
{
  find: collName,
  filter: this.filter,
  ...this.modifiers,
  ...commandOptions
}
```

Where `commandOptions` is `this.options` without `session`.

---

### **Initial `aggregate` command**

```js
{
  aggregate: collName,
  pipeline: this.pipeline,
  cursor: { batchSize: cmdOptions.batchSize || 1000 },
  ...cmdOptions
}
```

Where `cmdOptions` is `this.options` without `session` and `noCursorTimeout`.

---

### **`getMore` command**

```js
{
  getMore: this.id,
  collection: collName,
  batchSize: this.options.batchSize || 1000
}
```

---

### **`count` command**

```js
{
  count: collName,
  query: this.filter,
  ...this.options
}
```

With optional `limit` and `skip` added only when `applySkipLimit` is true and those modifiers are truthy.

---

### **`killCursors` command**

```js
{
  killCursors: collName,
  cursors: [this.id]
}
```

---

## **7.3 State field glossary**

| Field                           | Meaning                                                 |
| ------------------------------- | ------------------------------------------------------- |
| `client`                        | driver client used for command execution                |
| `namespace`                     | namespace string, expected as `db.collection`           |
| `initCommand`                   | optional prebuilt command used by internal/custom flows |
| `options`                       | mutable option bag and command overlay                  |
| `id`                            | current server cursor ID                                |
| `batch`                         | current in-memory batch                                 |
| `_batchIndex`                   | current offset inside `batch`                           |
| `isClosed`                      | boolean closed-state field                              |
| `executed`                      | whether `_initialize()` has already run                 |
| `_transform`                    | optional per-document transform from `map(fn)`          |
| `_bsonSlab` / `_bsonSlabOffset` | scratch storage for iovec merge optimization            |
| `filter`                        | find filter stored by `FindCursor`                      |
| `modifiers`                     | find-only modifier bag                                  |
| `pipeline`                      | aggregate pipeline stored by `AggregationCursor`        |

---

## **7.4 Exact visible error strings**

### **From `cursor.js`**

* `Cursor is closed`

### **From adjacent command execution**

* `Client must be connected before running operations`

### **Propagated server-side error path**

* `new Error(response.errmsg)`

This means server-provided `errmsg` text is surfaced directly when `response.ok === 0`.

---

## **7.5 Lower-layer protocol errors that can surface during cursor use**

These are not defined in `cursor.js`, but cursor operations can surface them through the pool/protocol layer during `_initialize()` or `_getMore()`:

* `Protocol: invalid message length ...`
* `Protocol: message length mismatch ...`
* `Protocol: Unsupported OpCode ...`
* `Protocol: invalid BSON size ...`
* `Protocol: invalid section size ...`
* `Protocol: truncated BSON in document sequence`
* `Protocol: unterminated CString in Kind 1 section`
* `Protocol: expected BSON buffer view`

These indicate wire-level or decode-level failure, not a logical cursor API misuse.

---

## **7.6 Integration map**

```text
Collection.find(...)       -> FindCursor
Collection.aggregate(...)  -> AggregationCursor
Collection.findOne(...)    -> FindCursor + limit(1) + next() + close()

Db.aggregate(...)          -> AggregationCursor with { aggregate: 1 }

ChangeStream               -> wraps AggregationCursor
                           -> adds event emission and resume token tracking
```

---

## **7.7 Production checklist**

Before shipping code that uses `cursor.js`, verify the following:

* Use a positive `batchSize` if you are tuning throughput
* Use `project()` when you do not need full documents
* Use `try/finally` around any loop that may stop early
* Do not rely on `clone()` to copy transforms
* Do not use overlapping raw option keys unless you want to override builder output
* Treat `count()` / `size()` as separate commands
* Treat closed cursors as dead, even though the file does not fully enforce that
* Prefer fresh cursors or clones over `rewind()` once execution has started

---

# **8. Final Notes**

This chapter completes the required operational coverage for `src/rawmongo/driver/cursor.js`:

* performance characteristics
* optimization guidance
* troubleshooting matrix
* security and safety notes
* compatibility assumptions
* FAQ
* reference appendix

Taken together with the earlier chapters, the module is best understood as a **lazy, batch-oriented, raw driver cursor layer** with a small fluent API, explicit cleanup expectations, and a few important implementation sharp edges that matter in production.

---

Reply: “Begin Chapter 5” to continue.

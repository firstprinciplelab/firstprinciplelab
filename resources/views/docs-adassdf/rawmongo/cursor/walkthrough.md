---
title: Source Walkthrough
description: CHAPTER 6 — Source Walkthrough, Invariants & Contributor Notes
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Source Walkthrough
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Introduction**

This chapter moves one level deeper than the public API. It explains how `cursor.js` behaves as an implementation: the exact order in which methods run, which state transitions the code relies on, which internals adjacent modules depend on, and which sharp edges matter if you are maintaining RawMongo or building wrappers on top of these cursors.  

The goal is not to invent a second API. The goal is to make the existing one easier to reason about from the source.

---

### **2. End-to-End Source Walkthrough**

#### **2.1 Fresh cursor state**

A new `AbstractCursor` instance starts with:

| Field             | Initial value                | Purpose                                |
| ----------------- | ---------------------------- | -------------------------------------- |
| `client`          | constructor argument         | command execution backend              |
| `namespace`       | constructor argument         | `db.collection`-style target           |
| `initCommand`     | constructor argument         | internal prebuilt command escape hatch |
| `options`         | constructor argument or `{}` | mutable execution/command options      |
| `id`              | `null`                       | server cursor ID                       |
| `batch`           | `[]`                         | current local batch                    |
| `_batchIndex`     | `0`                          | current position inside `batch`        |
| `isClosed`        | `false`                      | local closed-state flag                |
| `executed`        | `false`                      | whether `_initialize()` has run        |
| `_transform`      | `null`                       | single transform from `map(fn)`        |
| `_bsonSlab`       | `null`                       | scratch slab for small iovec merges    |
| `_bsonSlabOffset` | `0`                          | offset into scratch slab               |

The same base class also provides async iteration, `toArray()`, `forEach()`, and `map(fn)`, so both exported cursor types start with identical traversal behavior before either `find`-specific or `aggregate`-specific command building is involved. 

#### **2.2 First consumption path**

The first real execution path is always lazy.

##### **What happens**

1. `next()` or `hasNext()` sees `executed === false`.
2. `_initialize()` runs once and flips `executed = true`.
3. `dbName` is derived by splitting `namespace` at the first `.`.
4. The command is chosen from:

   * `this.initCommand`
   * or `_buildFindCommand()` when the instance is a `FindCursor`
   * or `_buildAggCommand()` when the instance is an `AggregationCursor`
5. Execution options are rebuilt from `this.options` and always forced to include `lazyDocuments: true`.
6. `client.executeCommand(dbName, cmd, execOptions)` is called.
7. `response.cursor.id` and `response.cursor.firstBatch` are copied into local state.
8. If the returned cursor ID is missing or stringifies to `'0'`, the cursor marks itself closed. 

##### **Why this matters**

The cursor object exists before any command runs. All network activity is deferred until the first read-oriented action.

##### **ASCII flow**

```text picker
new FindCursor / new AggregationCursor
        │
        ├── executed = false
        └── no command sent yet
                 │
                 v
         next() / hasNext()
                 │
                 v
            _initialize()
                 │
                 ├── build command
                 ├── force lazyDocuments: true
                 ├── executeCommand(...)
                 └── store id + firstBatch
```

#### **2.3 Normal document read path**

After initialization, `next()` becomes a state machine over the local batch and the server cursor ID.

##### **What `next()` does**

1. If needed, it initializes lazily.
2. If the local batch is exhausted:

   * it returns `null` immediately if `isClosed` is already true
   * otherwise it calls `_getMore()`
3. If there is still no data and the server cursor ID is absent or `0`, it marks the cursor closed and returns `null`
4. Otherwise it reads the current batch entry and increments `_batchIndex`
5. If that read consumed the final local batch item, it resets `batch = []` and `_batchIndex = 0`
6. It lazily deserializes BSON when the value is:

   * a `Buffer`
   * an iovec marker object with `__iovec === 1`
7. It applies `_transform` if `map(fn)` was previously called. 

##### **Important consequence**

The cursor does not store “ready-to-use JavaScript documents only.” It may store raw BSON-backed entries until the moment `next()` reads them.

#### **2.4 Iovec merge path**

When a batch entry is an iovec-like lazy BSON object, `_coalesceIovec()` first builds one contiguous `Buffer` and only then deserializes it.

##### **Confirmed behavior**

* zero-length payload → empty unsafe buffer
* payloads larger than `256 * 1024` bytes → dedicated buffer
* smaller payloads → reusable slab
* slab minimum size → `64 * 1024` bytes
* the returned value is a `Buffer` view covering exactly the BSON payload size 

##### **Why this exists**

This keeps the protocol/pool layer free to return fragmented lazy BSON without forcing every cursor document to be eagerly copied and parsed.

#### **2.5 `hasNext()` path**

`hasNext()` is not just a convenience boolean. It is another entry into the read state machine.

##### **What it does**

1. Initializes lazily if needed
2. Returns `true` immediately when the current batch still has unread items
3. Otherwise, if the cursor is not closed and the server cursor ID is still live, it calls `_getMore()`
4. Returns whether a refreshed batch now contains at least one item 

> **Warning**
> `hasNext()` can perform network I/O. It is not a local-only status check.

#### **2.6 `getMore()` path**

When the current batch is exhausted and the server cursor is still alive, `_getMore()` runs.

##### **What happens**

* it returns immediately if the cursor is closed, has no ID, or the ID stringifies to `'0'`
* it rebuilds `dbName` and `collName` from `namespace`
* it sends:

```js picker
{
  getMore: this.id,
  collection: collName,
  batchSize: this.options.batchSize || 1000
}
```

* it again forces `lazyDocuments: true` in execution options
* it replaces `this.batch` with `cursorData.nextBatch || []`
* it resets `_batchIndex = 0`
* it marks the cursor closed if the new cursor ID stringifies to `'0'` 

##### **Key implementation detail**

Batches are **replaced**, not appended. Local iteration state is always “current batch + current offset,” never “all batches seen so far.”

#### **2.7 Close and rewind paths**

##### **`close()`**

`close()`:

* sets `isClosed = true` immediately
* if a live server cursor ID exists, attempts `killCursors`
* ignores any error thrown during that cleanup command 

##### **`rewind()`**

`rewind()`:

* throws `Error('Cursor is closed')` if the cursor is already closed
* otherwise resets:

  * `executed = false`
  * `id = null`
  * `batch = []`
  * `_batchIndex = 0`
* returns `this` for chaining 

> **Warning**
> `rewind()` is a local state reset only. It does not send `killCursors`.

---

### **3. State Invariants**

#### **3.1 Practical state table**

| Stage                                                 | `executed` | `id`               | `batch`              | `_batchIndex` | `isClosed`      | Notes                           |
| ----------------------------------------------------- | ---------- | ------------------ | -------------------- | ------------- | --------------- | ------------------------------- |
| Fresh cursor                                          | `false`    | `null`             | `[]`                 | `0`           | `false`         | no command has run              |
| After `_initialize()` with live server cursor         | `true`     | non-zero server ID | `firstBatch` or `[]` | `0`           | usually `false` | first command completed         |
| Mid-batch                                             | `true`     | usually live ID    | current batch        | `> 0`         | `false`         | local docs remain               |
| After local batch exhaustion with more docs available | `true`     | live ID            | new `nextBatch`      | `0`           | `false`         | `_getMore()` replaced the batch |
| Naturally exhausted                                   | `true`     | missing or `0`     | maybe `[]`           | `0`           | `true`          | server signaled no more results |
| Explicitly closed                                     | unchanged  | unchanged          | unchanged            | unchanged     | `true`          | cleanup is best-effort          |
| Rewound while still open                              | `false`    | `null`             | `[]`                 | `0`           | `false`         | command can run again later     |

All of those states follow directly from the constructor, `next()`, `hasNext()`, `_initialize()`, `_getMore()`, `close()`, and `rewind()` implementations.  

#### **3.2 Invariants that advanced users should rely on**

##### **✅ Confirmed**

`batch` only describes the **local in-memory batch**, not total remaining results.

##### **✅ Confirmed**

`objsLeftInBatch()` is therefore a local batch meter, not a global cursor remainder count. `isExhausted()` is also local-state based: it requires `isClosed` and no local unread docs. 

##### **✅ Confirmed**

A transform installed by `map(fn)` is applied at the final step of `next()`, after BSON deserialization.

##### **✅ Confirmed**

`clone()` on either public cursor class creates a fresh instance, but it does not copy `_transform`. `FindCursor.clone()` shallow-copies `options` and `modifiers`, while `AggregationCursor.clone()` shallow-copies `options` and the pipeline array.  

---

### **4. Stability Matrix: What Is Public vs Internal**

#### **4.1 Public API**

These are the stable things callers are meant to use:

| Surface                                                         | Stability | Why                                                   |
| --------------------------------------------------------------- | --------- | ----------------------------------------------------- |
| `FindCursor`                                                    | ✅ Public  | exported class for `find()` results                   |
| `AggregationCursor`                                             | ✅ Public  | exported class for `aggregate()` results              |
| async iteration                                                 | ✅ Public  | implemented in `AbstractCursor`, used by both exports |
| `toArray()`, `forEach()`, `map()`, `next()`, `hasNext()`        | ✅ Public  | primary consumption methods                           |
| `close()`, `rewind()`                                           | ✅ Public  | lifecycle control                                     |
| shared modifiers like `batchSize()`, `maxTimeMS()`, `comment()` | ✅ Public  | chainable option writers                              |
| find-only modifiers and `count()` / `size()`                    | ✅ Public  | `FindCursor` API                                      |
| `allowDiskUse()` on aggregation                                 | ✅ Public  | `AggregationCursor` API                               |

#### **4.2 Important internal machinery**

These are not exported, but adjacent code and runtime behavior depend on them:

| Internal piece                                       | Why it matters                              |
| ---------------------------------------------------- | ------------------------------------------- |
| `initCommand`                                        | internal escape hatch for prebuilt commands |
| `_initialize()`                                      | lazy execution entry point                  |
| `_getMore()`                                         | batch refresh logic                         |
| `_coalesceIovec()`                                   | lazy BSON materialization support           |
| `namespace` split logic                              | derives `dbName` and target name            |
| `lazyDocuments: true` injection                      | cursor decode policy                        |
| `instanceof FindCursor / AggregationCursor` dispatch | builder selection model                     |

#### **4.3 Not part of the stable API**

| Internal detail                   | Why callers should not rely on it                               |
| --------------------------------- | --------------------------------------------------------------- |
| `batch` and `_batchIndex`         | local implementation state                                      |
| `_bsonSlab` and `_bsonSlabOffset` | scratch-memory optimization only                                |
| `__iovec === 1` marker shape      | internal protocol/cursor contract                               |
| `aggregate: 1` override trick     | integration mechanism, not top-level cursor API                 |
| direct use of `initCommand`       | internal pattern, not documented constructor contract           |
| assuming subclassing support      | `_initialize()` dispatch is hard-coded with `instanceof` checks |

The database-level aggregate path in `Db.aggregate()` and the DB/cluster-level paths in `ChangeStream` rely on that internal “override the aggregate target” behavior by constructing an `AggregationCursor` with namespace `dbName.1` or `admin.1` and options containing `aggregate: 1`. That is a real integration contract inside RawMongo, but it is still best treated as internal implementation technique rather than a broad public promise.  

---

### **5. Verified Audit Notes**

#### **5.1 Audit matrix**

| Audit note                                                                        | Status                | Why it matters                                                                           |
| --------------------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------- |
| `isClosed` field shadows `isClosed()` method                                      | ✅ Confirmed           | `cursor.isClosed()` is not reliably callable on instances                                |
| `close()` does not clear buffered docs                                            | ✅ Confirmed           | already-buffered results may still be locally available                                  |
| `next()` and `hasNext()` initialize before checking `isClosed`                    | ✅ Confirmed           | a never-executed cursor can still run `_initialize()` after `close()`                    |
| `_getMore()` assumes `cursorData.id` exists after assignment                      | ✅ Confirmed           | missing `id` in a malformed reply would fail at `.toString()`                            |
| `clone()` does not copy `_transform`                                              | ✅ Confirmed           | mapped clones must reapply `map(fn)`                                                     |
| `count()` uses a different execution path from normal iteration                   | ✅ Confirmed           | session/transaction behavior can differ                                                  |
| plain cursors inherit `EventEmitter` but do not implement a cursor event contract | ✅ Confirmed           | evented delivery lives in `ChangeStream`                                                 |
| `Collection.explain()` forwards to `cursor.explain(...)`                          | ⚠️ Needs verification | no visible `explain()` implementation appears in the reviewed `cursor.js` export surface |

The first six rows follow directly from `cursor.js`; the last two require reading adjacent integration code in `change_stream.js`, `mongo_client.js`, and `collection.js`.    

#### **5.2 The most surprising one: `close()` before first use**

Because both `next()` and `hasNext()` call `_initialize()` before any `isClosed` guard, this sequence is possible in the current implementation:

```js picker
const cursor = collection.find({});
await cursor.close();

// Current implementation still allows initialization later:
const doc = await cursor.next();
```

That is not a recommended usage pattern, but it is the source-visible behavior of this snapshot. `close()` marks the cursor closed immediately, yet `next()` only checks that flag after initialization has already happened.  

> **Warning**
> Treat closed cursors as terminal by convention, even though this implementation does not fully enforce that rule before first execution.

#### **5.3 `count()` is part of the cursor object, but not part of the normal cursor pipeline**

Normal iteration paths use:

```js picker
client.executeCommand(dbName, cmd, execOptions)
```

with `execOptions` rebuilt from cursor options plus `lazyDocuments: true`.

`FindCursor.count()` instead builds a standalone `count` command and calls:

```js picker
this.client.executeCommand(dbName, cmd)
```

without the separate execution-options argument. That difference is why transaction/session-sensitive code should treat `count()` and `size()` as adjacent command helpers, not as exact extensions of `next()`/`hasNext()`.  

#### **5.4 Evented usage belongs to `ChangeStream`, not plain cursors**

`AbstractCursor` extends `EventEmitter`, but `ChangeStream` is the module that actually adds:

* `change` emission
* `error` emission
* `close` emission
* resume token tracking
* event auto-start on listener registration

It does that by wrapping an underlying `AggregationCursor`. That separation is deliberate and should remain clear in higher-level integrations. 

#### **5.5 `Collection.explain()` compatibility expectation**

`Collection.explain(verbosity)` returns helper methods that construct a cursor and then call `cursor.explain(verbosity)` for both `find()` and `aggregate()`. In the reviewed `cursor.js` implementation, no visible `explain()` method appears alongside the other exported cursor methods and builders. That mismatch should be treated as **⚠️ Needs verification** for this source snapshot.   

---

### **6. Integration Patterns for Wrapper Authors**

#### **6.1 Pattern A — Wrapper owns the cursor completely**

Use this when your helper should return a final value, not a live cursor.

```js picker
async function firstMatching(collection, filter, options = {}) {
  const cursor = collection.find(filter, options).limit(1);

  try {
    return await cursor.next();
  } finally {
    await cursor.close();
  }
}
```

##### **Why this pattern fits the module**

It matches the cursor lifecycle model exactly:

* create cursor
* consume only what you need
* always close explicitly on the owned path

> **Best practice**
> Use this pattern for “one-shot” helpers that should not leak cursor ownership to the caller.

#### **6.2 Pattern B — Wrapper returns the cursor and documents ownership**

Use this when the caller should keep full control over traversal.

```js picker
function recentActiveUsers(collection) {
  return collection
    .find({ active: true })
    .sort({ createdAt: -1 })
    .project({ email: 1, _id: 0 });
}
```

##### **Rule**

Once you return the cursor object, the caller owns:

* traversal
* early-exit cleanup
* closing

#### **6.3 Pattern C — Use `ChangeStream` when you need events**

Do not build your own event protocol on plain cursors when RawMongo already has one.

```js picker
const stream = db.collection('users').watch();

stream.on('change', (change) => {
  console.log(change);
});
```

That wrapper exists precisely because `ChangeStream` adds event emission, resume token tracking, and scope-specific cursor construction on top of `AggregationCursor`. 

#### **6.4 Pattern D — Use the built-in database-level aggregate wrapper**

Database-level aggregate execution is already expressed through `Db.aggregate()`:

```js picker
const cursor = db.aggregate([
  { $currentOp: {} }
]);
```

Internally, that method constructs an `AggregationCursor` with namespace `${databaseName}.1` and `aggregate: 1` in options. Wrapper authors should reuse `Db.aggregate()` unless they are deliberately working inside driver internals. 

---

### **7. Contributor Test Checklist**

A strong test suite for `cursor.js` should verify behavior at the state-machine boundary, not just happy-path data retrieval.

| Test                                 | What to assert                                                   | Why it matters                   |
| ------------------------------------ | ---------------------------------------------------------------- | -------------------------------- |
| Lazy execution                       | construction performs no command until first read                | core cursor contract             |
| Async iterator correctness           | `for await...of` consumes the same sequence as `next()`          | iterator protocol is user-facing |
| Local batch clearing                 | final read in a batch resets `batch` and `_batchIndex`           | memory behavior                  |
| Lazy BSON decode                     | `Buffer` and iovec entries deserialize only on read              | lower-layer integration boundary |
| `hasNext()` I/O                      | empty local batch with live ID triggers `_getMore()`             | correctness at batch boundaries  |
| `close()` cleanup path               | `killCursors` is attempted but cleanup errors are swallowed      | explicit close behavior          |
| `rewind()` semantics                 | resets local state but does not kill server cursor               | correctness + sharp edge         |
| `clone()` transform behavior         | `_transform` is not copied                                       | surprising but source-true       |
| `count()` execution path             | differs from `_initialize()` execution-options flow              | session/transaction divergence   |
| `close()` before first use           | current implementation still allows later initialization         | source-visible edge case         |
| `isClosed` collision                 | property shadows method on instances                             | runtime shape bug                |
| `Collection.explain()` compatibility | verify whether `cursor.explain()` exists elsewhere or is missing | integration audit                |

These tests are directly motivated by the implementation patterns in `cursor.js` and the adjacent wrappers in `collection.js`, `db.js`, `change_stream.js`, and `mongo_client.js`.    

---

### **8. Summary**

`cursor.js` is simple on the surface and very stateful underneath.

The key implementation truths are:

* construction is cheap and lazy
* first consumption runs `_initialize()`
* `next()` is the real decode and transform boundary
* `hasNext()` may fetch from the server
* `_getMore()` replaces batches instead of accumulating them
* `close()` is best-effort and intentionally forgiving
* `rewind()` only resets local cursor state
* several adjacent modules depend on internal override behavior, especially around `AggregationCursor`
* a few source-visible sharp edges deserve tests, not assumptions

If Chapters 1 through 5 explain how to *use* the module, this chapter explains how to *trust* it, *wrap* it, and *maintain* it correctly.

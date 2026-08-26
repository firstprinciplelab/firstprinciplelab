---
title: Configuration, Option Flow & Recipes
description: CHAPTER 3 — Configuration, Option Flow & Recipes
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Configuration, Option Flow & Recipes
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Introduction**

This chapter explains how `cursor.js` actually stores configuration, builds commands, forwards execution options, and behaves under real-world usage.

Chapter 2 covered the member-by-member API. This chapter focuses on the parts that matter when you are writing production code:

* where cursor state really lives
* how option precedence works
* which values go into the command document vs execution options
* how `session`, `batchSize`, and lazy BSON decoding actually flow
* which patterns are safe, and which ones are sharp edges
* copy/paste-ready recipes for common cursor usage

---

### **2. How Cursor Configuration Really Works**

#### **2.1 The module has multiple mutable state buckets**

`cursor.js` is not immutable. A cursor instance keeps several mutable pieces of state, and each one affects behavior differently.

| State bucket | Applies to          | Created from        | Mutated by                                                                                                      | Used for                                                      | Notes                         |
| ------------ | ------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------- |
| `filter`     | `FindCursor`        | constructor arg     | caller-owned object                                                                                             | `find` command and `count()` query                            | Stored by reference           |
| `pipeline`   | `AggregationCursor` | constructor arg     | caller-owned array / stage objects                                                                              | `aggregate` command                                           | Array is stored by reference  |
| `options`    | Both cursor types   | constructor arg     | shared setters, `tailable()`, aggregate `allowDiskUse()`                                                        | command build, execute options, `getMore()`, `count()`        | Stored by reference           |
| `modifiers`  | `FindCursor` only   | initialized as `{}` | `limit()`, `sort()`, `skip()`, `project()`, `allowDiskUse()`, `min()`, `max()`, `returnKey()`, `showRecordId()` | initial `find` command, plus `count(true)` for `limit`/`skip` | Not used for `getMore()`      |
| `_transform` | Both cursor types   | `null`              | `map(fn)`                                                                                                       | post-decode return path in `next()`                           | One slot only, not a pipeline |

#### **2.2 The most important rule: `options` is also a raw command overlay**

In this module, `options` is not only a friendly options bag. It is also a low-level command overlay.

That matters because both builders spread `options` late into the outgoing command document.

##### **Find command builder**

```js picker
{
  find: collName,
  filter: this.filter,
  ...this.modifiers,
  ...commandOptions
}
```

##### **Aggregate command builder**

```js picker
{
  aggregate: collName,
  pipeline: this.pipeline,
  cursor: { batchSize: cmdOptions.batchSize || 1000 },
  ...cmdOptions
}
```

> **Warning**
> Raw option keys can override builder-generated fields. That is intentional for some internal integrations, but it also means constructor options can override values like `filter`, `find`, `aggregate`, `pipeline`, `cursor`, `limit`, `sort`, or `projection` if you pass those keys directly.

##### **What this means in practice**

These are real consequences of the current implementation:

```js picker
collection.find({ active: true }, { limit: 50 }).limit(10);
// outgoing command still uses limit: 50
```

```js picker
collection.find({ active: true }, { filter: { deleted: false } });
// outgoing command uses filter: { deleted: false }
```

```js picker
collection.aggregate(pipeline, { cursor: {} }).batchSize(500);
// generated cursor: { batchSize: 500 } is overwritten by cursor: {}
```

```js picker
db.aggregate(pipeline, { aggregate: 1 });
// this is the same override pattern used internally for DB-level aggregate
```

#### **2.3 High-level flow**

```text
constructor args
   │
   ├── this.filter / this.pipeline
   ├── this.options
   ├── this.modifiers      (FindCursor only)
   └── this._transform     (map(fn))
            │
            v
first consumption
            │
            ├── FindCursor:
            │     { find, filter, ...modifiers, ...optionsWithoutSession }
            │
            ├── AggregationCursor:
            │     { aggregate, pipeline, cursor:{batchSize}, ...optionsWithoutSessionNoCursorTimeout }
            │
            └── executeCommand(dbName, cmd, { ...options, lazyDocuments: true })
                           │
                           v
                     response.cursor.firstBatch
                           │
                           v
                        next()/hasNext()
                           │
                           └── getMore:
                               { getMore, collection, batchSize: options.batchSize || 1000 }
                               + executeCommand(dbName, cmd, { ...options, lazyDocuments: true })
```

#### **2.4 External mutation is visible**

Because `options`, `filter`, and `pipeline` are stored by reference, changes made outside the cursor can affect future execution.

```js picker
const options = { batchSize: 100 };
const cursor = users.find({ active: true }, options);

options.batchSize = 500;

// When the cursor initializes later, it sees batchSize: 500
const docs = await cursor.toArray();
```

> **Tip**
> Treat constructor inputs as owned by the cursor once passed in. If you want isolation, create fresh objects first.

---

### **3. FindCursor Configuration Deep Dive**

#### **3.1 Find configuration source matrix**

| Configuration source                                                                                            | Stored in   | Initial `find` command         | `getMore` command                          | `count()` / `size()`                                             | Notes                                                                                   |
| --------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------ | ------------------------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `batchSize()`, `maxTimeMS()`, `comment()`, `collation()`, `hint()`, `readConcern()`, `readPref()`               | `options`   | Yes                            | Only `batchSize` becomes a `getMore` field | Yes, via raw `...this.options` spread                            | This file stores and forwards them; it does not interpret most of them itself           |
| `session` in constructor options                                                                                | `options`   | No, stripped from command body | No, not in `getMore` command body          | Yes, via raw `...this.options` spread                            | Initialization / `getMore()` pass `session` as execute options instead                  |
| `limit()`, `sort()`, `skip()`, `project()`, `allowDiskUse()`, `min()`, `max()`, `returnKey()`, `showRecordId()` | `modifiers` | Yes                            | No                                         | Only `limit` and `skip` are copied into `count(true)` / `size()` | Raw colliding option keys still win because options spread after modifiers              |
| `tailable(awaitData)`                                                                                           | `options`   | Yes                            | No                                         | Yes, via raw `...this.options` spread                            | Always sets `tailable = true`; only sets `awaitData = true` when the argument is truthy |
| Raw constructor keys like `find`, `filter`, `limit`, `projection`                                               | `options`   | Yes, spread last               | No                                         | Yes, spread last                                                 | Low-level escape hatch and easiest source of precedence surprises                       |

#### **3.2 Effective command shape**

##### **Example**

```js picker
const cursor = users
  .find(
    { active: true },
    { batchSize: 200, comment: 'user-scan', session }
  )
  .sort({ createdAt: -1 })
  .limit(50)
  .project({ email: 1, _id: 0 });
```

##### **Outgoing initial `find` command**

```js picker
{
  find: 'users',
  filter: { active: true },
  sort: { createdAt: -1 },
  limit: 50,
  projection: { email: 1, _id: 0 },
  batchSize: 200,
  comment: 'user-scan'
}
```

##### **Execution options passed alongside that command**

```js picker
{
  batchSize: 200,
  comment: 'user-scan',
  session,
  lazyDocuments: true
}
```

##### **Later `getMore` command**

```js picker
{
  getMore: <cursorId>,
  collection: 'users',
  batchSize: 200
}
```

#### **3.3 Find-specific precedence rules**

##### **Modifier collisions are decided by builder order, not call order**

Because `_buildFindCommand()` always spreads `...this.modifiers` before `...commandOptions`, raw constructor options win on overlapping keys even if you call the chain method later.

```js picker
const cursor = users.find({}, { projection: { email: 1 } }).project({ name: 1 });
// outgoing command uses projection: { email: 1 }
```

##### **`count()` is a separate path**

`FindCursor.count()` does not reuse the normal cursor initialization path.

It builds:

```js picker
{
  count: collName,
  query: this.filter,
  ...this.options,
  // plus limit / skip when applySkipLimit is true
}
```

and then calls:

```js picker
this.client.executeCommand(dbName, cmd)
```

with **no** third execution-options argument.

> **Warning**
> `count()` and `size()` are not execution-equivalent to normal cursor iteration. They do not use the same explicit session/transaction injection path as `_initialize()` and `_getMore()`.

##### **`size()` is only `count(true)`**

`size()` is not derived from buffered documents. It is simply:

```js picker
return this.count(true);
```

So it runs another command.

---

### **4. AggregationCursor Configuration Deep Dive**

#### **4.1 Aggregate configuration source matrix**

| Configuration source                                                                              | Stored in       | Initial `aggregate` command    | `getMore` command                          | Notes                                                                                |
| ------------------------------------------------------------------------------------------------- | --------------- | ------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------ |
| `pipeline` constructor arg                                                                        | `this.pipeline` | Yes                            | No                                         | Stored by reference                                                                  |
| `batchSize()`, `maxTimeMS()`, `comment()`, `collation()`, `hint()`, `readConcern()`, `readPref()` | `options`       | Yes                            | Only `batchSize` becomes a `getMore` field | `batchSize` also contributes to generated `cursor.batchSize`                         |
| `allowDiskUse(bool)`                                                                              | `options`       | Yes                            | No                                         | Aggregate-specific chain method                                                      |
| `session` in constructor options                                                                  | `options`       | No, stripped from command body | No, not in `getMore` command body          | Initialization / `getMore()` pass it as execute options instead                      |
| `noCursorTimeout` raw option                                                                      | `options`       | No                             | No                                         | Explicitly stripped by `_buildAggCommand()`                                          |
| Raw constructor keys like `aggregate`, `pipeline`, `cursor`                                       | `options`       | Yes, spread last               | No                                         | Used intentionally by DB-level aggregate integrations; can override generated fields |

#### **4.2 Effective command shape**

##### **Example**

```js picker
const cursor = orders
  .aggregate(
    [
      { $match: { status: 'paid' } },
      { $group: { _id: '$customerId', total: { $sum: '$amount' } } }
    ],
    { batchSize: 500, session }
  )
  .allowDiskUse(true)
  .comment('paid-rollup');
```

##### **Outgoing initial `aggregate` command**

```js picker
{
  aggregate: 'orders',
  pipeline: [
    { $match: { status: 'paid' } },
    { $group: { _id: '$customerId', total: { $sum: '$amount' } } }
  ],
  cursor: { batchSize: 500 },
  batchSize: 500,
  allowDiskUse: true,
  comment: 'paid-rollup'
}
```

##### **Execution options passed alongside that command**

```js picker
{
  batchSize: 500,
  allowDiskUse: true,
  comment: 'paid-rollup',
  session,
  lazyDocuments: true
}
```

##### **Later `getMore` command**

```js picker
{
  getMore: <cursorId>,
  collection: 'orders',
  batchSize: 500
}
```

#### **4.3 Aggregate-specific caveats**

##### **`batchSize` appears twice on the initial aggregate path**

If `options.batchSize` is present, `_buildAggCommand()` creates both:

* `cursor: { batchSize: ... }`
* top-level `batchSize: ...`

This file does not normalize that overlap.

##### **Raw `cursor` overrides generated `cursor`**

Because `...cmdOptions` is spread after the generated `cursor` field, a raw `options.cursor` value replaces it completely.

##### **Raw `aggregate` overrides the collection name**

This is how adjacent modules reuse `AggregationCursor` for non-collection aggregate targets.

`Db.aggregate()` passes `aggregate: 1` in `options`, and `change_stream.js` uses the same style for DB-level and cluster-level change-stream cursors.

##### **`noCursorTimeout` is ignored by this builder**

The option is accepted on input, but `_buildAggCommand()` removes it before sending the initial command.

---

### **5. Runtime Semantics That Affect Correctness**

#### **5.1 Session and transaction flow**

For initial cursor execution and `getMore()`, `cursor.js` does **not** place `session` directly into the outgoing command body.

Instead, it passes `options.session` to `executeCommand(...)` as an execution option.

That matters because the client layer is where session and transaction metadata are injected:

* logical session ID (`lsid`)
* transaction number (`txnNumber`)
* `autocommit: false`
* `startTransaction: true` on the first command in a transaction

`cursor.js` itself does not construct those fields.

> **Warning**
> `count()` and `close()` do not use that same execution-options flow. They call `executeCommand()` without forwarding `this.options` as the third argument.

#### **5.2 Lazy BSON materialization is forced on**

Both `_initialize()` and `_getMore()` build execution options like this:

```js picker
{ ...this.options, lazyDocuments: true }
```

That means this module always forces lazy document materialization for cursor execution.

The practical result is:

* the lower connection layer may leave batch documents as raw BSON buffers or iovec fragments
* `next()` performs the actual `BSON.deserialize(...)` step on demand
* callers cannot disable that lazy path through this module

##### **Why this matters**

* `for await...of` and `next()` pay decode cost per consumed document
* `toArray()` still decodes everything, because it consumes everything
* the module is optimized for lazy traversal, not eager array materialization

#### **5.3 Clone vs rewind vs close**

| Behavior                              | `clone()`                                                                 | `rewind()`                    | `close()`                                 |
| ------------------------------------- | ------------------------------------------------------------------------- | ----------------------------- | ----------------------------------------- |
| Cursor state                          | Fresh cursor                                                              | Resets current instance       | Marks current instance closed             |
| Server cleanup                        | None needed on fresh clone                                                | Does not send `killCursors`   | Best-effort `killCursors`, errors ignored |
| `options` handling                    | Shallow-copied                                                            | Same object remains           | Same object remains                       |
| `filter` / `pipeline` handling        | Find filter is same reference; aggregate pipeline array is shallow-copied | Preserved on current instance | Preserved on current instance             |
| `_transform` handling                 | **Not copied**                                                            | Preserved                     | Preserved                                 |
| Buffered batch                        | None                                                                      | Cleared                       | Preserved                                 |
| Safe after execution already started? | Yes                                                                       | Risky                         | Yes, but see notes below                  |

##### **Important notes**

###### **`rewind()` is local-state reset only**

It resets:

* `executed = false`
* `id = null`
* `batch = []`
* `_batchIndex = 0`

It does **not** send `killCursors`.

> **Warning**
> Calling `rewind()` after the cursor has already opened a live server cursor can orphan that server cursor, because the current instance forgets its `id` without explicitly closing it.

###### **`clone()` does not copy `map(fn)`**

If you want a clone with the same transform, you must reapply it.

```js picker
const base = users.find({ active: true }).map(doc => doc.email);

const a = base.clone();          // no transform copied
const b = base.clone().map(doc => doc.email);
```

###### **`close()` does not clear the current local batch**

If documents are already buffered locally, `next()` can still return them after `close()` until that local batch is exhausted.

That means `close()` stops further cursor fetching, but it does not necessarily erase already-buffered results.

###### **Treat `close()` as terminal by convention**

This implementation does not guard consumer methods against being called again on a previously closed, never-executed cursor. Do not reuse a cursor after calling `close()`.

#### **5.4 Consumption behavior matrix**

| Consumer               | Starts from current position | Auto-fetches more | Auto-closes on early exit / throw | Notes                                                         |
| ---------------------- | ---------------------------- | ----------------- | --------------------------------- | ------------------------------------------------------------- |
| `next()` / `hasNext()` | Yes                          | Yes               | No                                | Full manual control                                           |
| `for await...of`       | Yes                          | Yes               | No                                | Breaking the loop does not call `cursor.close()` in this file |
| `toArray()`            | Yes                          | Yes               | No                                | Materializes all remaining docs                               |
| `forEach(fn)`          | Yes                          | Yes               | No                                | Sequential; awaits each callback                              |
| `itcount()`            | Yes                          | Yes               | No                                | Counts truthy `next()` results                                |

> **Warning**
> `toArray()`, `forEach()`, async iteration, and `itcount()` all operate on the **remaining** cursor position, not the original query from the beginning.

---

### **6. Recipes**

#### **6.1 Common setup**

These recipes assume a connected client and a few collection handles:

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const db = client.db();
const users = db.collection('users');
const orders = db.collection('orders');
const logs = db.collection('logs');
```

> **Note**
> Remember to `await client.close()` when your process is done with the client.

---

#### **6.2 Recipe 1 — Scan a large result set incrementally**

Use async iteration and an explicit `batchSize` when you want bounded memory use.

```js picker
const cursor = users
  .find({ active: true }, { batchSize: 200 })
  .project({ email: 1, _id: 0 })
  .comment('active-user-scan');

try {
  for await (const doc of cursor) {
    console.log(doc.email);
  }
} finally {
  await cursor.close();
}
```

##### **Why this pattern is good**

* lazy first execution
* batch-by-batch traversal
* explicit cleanup if the loop throws

---

#### **6.3 Recipe 2 — Stop early safely**

If you may exit before exhausting the cursor, always use `try/finally`.

```js picker
const cursor = users
  .find({ active: true })
  .sort({ createdAt: -1 });

try {
  while (await cursor.hasNext()) {
    const doc = await cursor.next();

    if (doc.role === 'admin') {
      console.log('Found newest active admin:', doc.email);
      break;
    }
  }
} finally {
  await cursor.close();
}
```

##### **Why this pattern is good**

Breaking out of the loop does not auto-close the cursor in this implementation.

---

#### **6.4 Recipe 3 — Materialize a small result set with `toArray()`**

Use this only when you know the remaining result set is bounded.

```js picker
const recentAdmins = await users
  .find({ role: 'admin' })
  .sort({ createdAt: -1 })
  .limit(20)
  .toArray();

console.log(recentAdmins);
```

> **Warning**
> `toArray()` consumes the remaining cursor and holds all remaining documents in memory.

---

#### **6.5 Recipe 4 — Run sequential side effects with `forEach()`**

`forEach(fn)` is useful when you want a simple sequential side-effect loop.

```js picker
const cursor = users.find({ needsReindex: true });

try {
  await cursor.forEach(async (doc) => {
    await reindexUser(doc._id);
  });
} finally {
  await cursor.close();
}
```

##### **What to expect**

* callbacks are awaited one at a time
* the method is sequential, not parallel
* if the callback throws, the cursor is not auto-closed unless you do it in `finally`

---

#### **6.6 Recipe 5 — Lazily transform each document with `map(fn)`**

Use `map(fn)` when you want to keep the transform attached to cursor consumption.

```js picker
const emails = await users
  .find({ active: true })
  .project({ email: 1, _id: 0 })
  .map(doc => doc.email)
  .toArray();

console.log(emails);
```

##### **Why this pattern is good**

The transform runs:

* in `next()`
* during async iteration
* during `toArray()`
* during `forEach()`

> **Warning**
> `map(fn)` is one transform slot. A second `map()` call replaces the first one.

---

#### **6.7 Recipe 6 — Paginate with `clone()` instead of mutating one cursor repeatedly**

Use a base cursor definition, then clone it for each page.

```js picker
const base = users
  .find({ active: true })
  .sort({ createdAt: -1 })
  .project({ name: 1, email: 1 });

const page1 = await base.clone().skip(0).limit(25).toArray();
const page2 = await base.clone().skip(25).limit(25).toArray();

console.log({ page1, page2 });
```

##### **Why this pattern is good**

* each page gets a fresh cursor state
* you avoid `rewind()` on a live cursor
* you avoid accidental carryover of partial consumption state

> **Note**
> `clone()` is shallow. Nested filter objects and nested pipeline stage objects are still shared by reference.

---

#### **6.8 Recipe 7 — Get total match count vs current page size**

Use `count()` when you want the full query count. Use `size()` when you want `skip` and `limit` applied.

```js picker
const cursor = users
  .find({ active: true })
  .skip(50)
  .limit(25);

const totalMatching = await cursor.count();
const currentPageSize = await cursor.size();

console.log({ totalMatching, currentPageSize });
```

##### **What this means**

* `count()` ignores `skip` / `limit` by default
* `size()` is just `count(true)`

> **Warning**
> These methods run a separate command. They are not based on the cursor’s already-buffered documents.

---

#### **6.9 Recipe 8 — Use a tailable cursor shape**

This is the module-level shape for tailable cursor usage.

```js picker
const cursor = logs
  .find({}, { batchSize: 50 })
  .tailable(true);

try {
  while (await cursor.hasNext()) {
    const entry = await cursor.next();
    if (entry) {
      console.log(entry);
    }
  }
} finally {
  await cursor.close();
}
```

##### **What this recipe demonstrates**

* `tailable()` mutates `options`
* `awaitData` is enabled by default when you call `tailable()` with no argument
* the cursor is still consumed with the same `hasNext()` / `next()` loop

> **Note**
> Whether the server accepts a tailable cursor depends on your server-side collection setup. This module only shapes the command.

---

#### **6.10 Recipe 9 — Run a heavy aggregation with explicit disk use and batch size**

```js picker
const cursor = orders
  .aggregate(
    [
      { $match: { status: 'paid' } },
      { $group: { _id: '$customerId', total: { $sum: '$amount' } } }
    ],
    { batchSize: 250 }
  )
  .allowDiskUse(true)
  .comment('paid-order-rollup');

try {
  for await (const row of cursor) {
    console.log(row);
  }
} finally {
  await cursor.close();
}
```

##### **Why this pattern is good**

* `allowDiskUse(true)` goes through the aggregate options path
* `batchSize` controls both initial aggregation cursor shaping and later `getMore()`
* `for await...of` keeps consumption incremental

---

#### **6.11 Recipe 10 — Re-run a query safely without `rewind()`**

When you want to execute essentially the same query again, prefer a fresh cursor or a clone.

```js picker
const base = users
  .find({ active: true })
  .sort({ createdAt: -1 });

const firstRun = await base.clone().limit(10).toArray();
const secondRun = await base.clone().limit(10).toArray();

console.log(firstRun.length, secondRun.length);
```

##### **Why this is better than `rewind()`**

`rewind()` only resets local state. It does not send `killCursors`.

Use `clone()` or rebuild the cursor when you want a clean rerun.

---

### **7. Recommended Operating Rules**

| Prefer                                          | Over                                                | Why                                                          |
| ----------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------ |
| Chain methods for common fields                 | Raw overlapping constructor option keys             | Avoids spread-order surprises                                |
| `try { ... } finally { await cursor.close(); }` | Relying on loop break / thrown callback to clean up | This file does not auto-close on early exit                  |
| `clone()` or a fresh cursor                     | `rewind()` after execution has started              | `rewind()` drops local state only                            |
| Positive integer `batchSize` values             | Falsy or ambiguous batch size values                | `getMore()` and generated aggregate cursor batch size use <code>&#124;&#124; 1000</code>-style fallback |
| Reapply `map(fn)` after cloning                 | Assuming `clone()` copies transforms                | `_transform` is not cloned                                   |
| Treat closed cursors as dead                    | Reusing a cursor after `close()`                    | This file does not strongly enforce terminal reuse semantics |
---

### **8. Chapter Summary**

`cursor.js` uses a simple but very sharp configuration model:

* constructor inputs are mutable and often stored by reference
* `options` is both an options bag and a raw command overlay
* `FindCursor` adds a separate `modifiers` object
* `AggregationCursor` keeps everything in `options` plus the pipeline
* `_initialize()` and `_getMore()` always force `lazyDocuments: true`
* session/transaction fields are injected by the client layer during normal cursor execution, but not by `count()` and `close()`
* `clone()` is safer than `rewind()` for reruns
* explicit cleanup is essential whenever iteration may stop early

The next chapter should cover the operational side of this module: performance characteristics, optimization guidance, troubleshooting, security/safety notes, compatibility assumptions, FAQ, and the reference appendix.

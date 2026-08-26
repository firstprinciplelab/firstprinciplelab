---
title: Decision Playbook
description: CHAPTER 7 — Decision Playbook, Anti-Patterns & Behavioral Guarantees
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Decision Playbook
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Introduction**

This chapter is the practical operating guide for `cursor.js`. Earlier chapters covered the public API, option flow, recipes, performance, and integration contracts. This chapter answers a different question:

**Given the source as it exists, which cursor path should you choose, which behaviors are safe to rely on, and which source-visible quirks should shape production code?**    

The module’s core behavior comes from `AbstractCursor`: async iteration, `toArray()`, `forEach()`, `map(fn)`, lazy initialization, `getMore`, lazy BSON decode, `close()`, and `rewind()`. `FindCursor` and `AggregationCursor` then add builder-specific command shaping on top. `Collection` and `ChangeStream` are the main higher-level wrappers that decide whether the caller or the wrapper owns lifecycle.    

---

### **2. Which API Path Should You Choose?**

#### **2.1 Decision matrix**

| Goal                                                         | Best fit                 | Why                                                                                    | Avoid when                                        |
| ------------------------------------------------------------ | ------------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Pull documents one by one with explicit control              | `hasNext()` + `next()`   | You control every fetch boundary and every early exit                                  | You want the simplest loop form                   |
| Traverse lazily with minimal ceremony                        | `for await...of`         | Uses the built-in async iterator over `hasNext()` / `next()`                           | You need manual polling semantics                 |
| Materialize all remaining results                            | `toArray()`              | Most direct “give me everything left” path                                             | The remaining result set can be large or unknown  |
| Run sequential async side effects                            | `forEach(fn)`            | Sequential and awaited per document                                                    | You need parallel fan-out                         |
| Lazily transform each returned item                          | `map(fn)` + any consumer | Transform runs inside `next()` after BSON deserialization                              | You need multiple composed transform stages       |
| Count matching documents from the cursor filter              | `count()`                | Runs a standalone `count` command                                                      | You need the count of only the current page       |
| Count the current page shape                                 | `size()`                 | Equivalent to `count(true)` and forwards `limit` / `skip` when present                 | You expect it to inspect already-buffered docs    |
| Reuse the same query shape safely                            | `clone()`                | Fresh cursor state, shallow-copied config                                              | You assume it copies the transform from `map(fn)` |
| Fetch one document safely                                    | `Collection.findOne()`   | Wrapper creates a cursor, applies `limit(1)`, reads one result, then closes it         | You need ongoing cursor ownership                 |
| Consume database changes as events or resumable stream state | `ChangeStream`           | Wrapper adds `change`/`error`/`close`, resume-token tracking, and scope-specific setup | You only need ordinary query results              |

Source basis for this table: `AbstractCursor` implements async iteration, `toArray()`, `forEach()`, `map(fn)`, `next()`, and `hasNext()`; `FindCursor` implements `count()` and `size()`; `Collection.findOne()` creates and closes a temporary cursor; `ChangeStream` supports both iterator and event-emitter consumption.     

#### **2.2 Fast rule of thumb**

> **Tip**
> Use a plain cursor when you want **query result traversal**.
> Use `ChangeStream` when you want **evented change delivery**.
> Use `Collection.findOne()` when you want **exactly one document and no cursor lifecycle to manage**.  

---

### **3. What This Module Normalizes vs What It Leaves Raw**

#### **3.1 Document values are normalized lazily**

`cursor.js` does not eagerly deserialize every document in the batch. `next()` reads the current batch entry, and only then:

* deserializes it if it is a `Buffer`
* coalesces and deserializes it if it is an iovec-like object with `__iovec === 1`
* applies the cursor’s single stored transform from `map(fn)` if present 

That means the cursor returns **plain JavaScript documents or transformed values**, but only at the moment the caller actually consumes each item.

#### **3.2 Cursor command replies are not heavily wrapped**

`_initialize()` and `_getMore()` inspect the raw command reply shape directly:

* `response.ok`
* `response.errmsg`
* `response.cursor.id`
* `response.cursor.firstBatch`
* `response.cursor.nextBatch`

If `response.ok === 0`, this file throws `new Error(response.errmsg)`. It does not wrap that into a custom cursor error type.  

#### **3.3 `count()` is a raw helper-style command path**

`FindCursor.count()` builds a `count` command, calls `this.client.executeCommand(dbName, cmd)`, and returns `res.n`. It does not normalize the result into a richer object, and `size()` is just `count(true)`.  

#### **3.4 Lazy vs eager decode is a deliberate stack boundary**

`cursor.js` forces `lazyDocuments: true` in `_initialize()` and `_getMore()`, which means cursor batches stay raw until `next()` consumes them. By contrast, the protocol layer contains a `materializeCursorBatches()` helper specifically for **non-lazy** command paths that want `Buffer` or iovec cursor batches converted eagerly. In other words:

* **cursor execution path**: lazy decode in `next()`
* **non-lazy protocol path**: eager materialization in protocol  

> **Note**
> This is one of the most important architectural boundaries in RawMongo’s driver stack. `cursor.js` owns *lazy consumption*, not just *iteration syntax*.

---

### **4. Verified Anti-Patterns**

#### **4.1 Anti-pattern matrix**

| Anti-pattern                                                                   | What the source says will happen                                                                                                                        | Safer pattern                                                                 |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Calling `cursor.isClosed()` like a normal method                               | The instance field `isClosed` shadows the method name; treat `cursor.isClosed` as state, not a reliable callable method                                 | Read `cursor.isClosed` as a boolean                                           |
| Breaking out of iteration without cleanup                                      | Plain cursor code does not auto-close on early exit                                                                                                     | Wrap traversal in `try/finally` and call `await cursor.close()`               |
| Using `rewind()` after a live server cursor may already exist                  | `rewind()` only resets local state; it does not send `killCursors`                                                                                      | Prefer `clone()` or a fresh cursor                                            |
| Assuming `clone()` copies `map(fn)`                                            | `clone()` copies options/modifiers or pipeline, but not `_transform`                                                                                    | Reapply `map(fn)` on the clone                                                |
| Using `itcount()` after a transform that may return falsy values               | `itcount()` increments while `await this.next()` is truthy, so `0`, `false`, `''`, or `null` can stop it early                                          | Count raw docs, or use a transform that always returns truthy values          |
| Passing raw overlapping keys in `options` and expecting chain modifiers to win | Builders spread `...commandOptions` / `...cmdOptions` after generated fields, so raw keys can override earlier values                                   | Do not pass overlapping raw command keys unless you intend to override        |
| Expecting `noCursorTimeout` to survive aggregate command building              | `_buildAggCommand()` strips `noCursorTimeout` from options                                                                                              | Do not rely on `noCursorTimeout` through `AggregationCursor` in this snapshot |
| Assuming `count()` follows the same execution-options path as iteration        | `count()` calls `executeCommand(dbName, cmd)` directly, while `_initialize()` / `_getMore()` pass explicit execution options with `lazyDocuments: true` | Treat `count()` / `size()` as adjacent standalone commands                    |
| Calling `close()` before first use and assuming later reads are impossible     | `next()` and `hasNext()` initialize before they check `isClosed`, so pre-execution close is not a fully enforced terminal state                         | Treat closed cursors as dead by convention and do not reuse them              |

Source basis for every row above: the `isClosed` field/method collision, `close()`, `rewind()`, `itcount()`, `count()`, `_buildFindCommand()`, `_buildAggCommand()`, `_initialize()`, and `next()` implementations.    

> **Warning**
> None of these are hypothetical style concerns. They are direct consequences of the shipped code path in this source snapshot.

---

### **5. Source-Proven Usage Patterns**

#### **5.1 Early-exit scan with explicit cleanup**

##### **Scenario**

You want the first matching document from a longer result set, but you still want plain cursor control.

```js picker
const cursor = collection.find({ active: true }).sort({ createdAt: -1 });

try {
  while (await cursor.hasNext()) {
    const doc = await cursor.next();
    if (doc.role === 'admin') {
      console.log(doc.email);
      break;
    }
  }
} finally {
  await cursor.close();
}
```

##### **Why this fits the source**

`hasNext()` can trigger `_getMore()`, `next()` returns `null` only on exhaustion, and `close()` is the explicit cleanup hook for an unfinished traversal.  

---

#### **5.2 One-document fetch without owning cursor lifecycle**

##### **Scenario**

You need one document and do not want to manage cursor cleanup yourself.

```js picker
const user = await db.collection('users').findOne({ email: 'a@example.com' });
console.log(user);
```

##### **Why this fits the source**

`Collection.findOne()` is a wrapper that creates a `FindCursor`, applies `limit(1)`, reads `next()`, then closes the cursor before returning the result. 

> **Tip**
> This is the safest path when you do **not** need reusable cursor state.

---

#### **5.3 Re-run a query shape safely**

##### **Scenario**

You want two passes over the same query definition.

```js picker
const base = collection
  .find({ active: true })
  .sort({ createdAt: -1 });

const newest = await base.clone().limit(10).toArray();
const nextPage = await base.clone().skip(10).limit(10).toArray();
```

##### **Why this fits the source**

`FindCursor.clone()` returns a fresh cursor with shallow-copied `options` and `modifiers`. It is a cleaner rerun mechanism than `rewind()` when a cursor may already have touched server state.  

##### **Gotcha**

If the original cursor used `map(fn)`, reapply it to each clone.

---

#### **5.4 Count the whole match set vs the current page**

##### **Scenario**

You need both the full match count and the current paged count.

```js picker
const cursor = collection
  .find({ active: true })
  .skip(20)
  .limit(10);

const total = await cursor.count();
const pageCount = await cursor.size();

console.log({ total, pageCount });
```

##### **Why this fits the source**

`count()` uses the filter and options, while `size()` is exactly `count(true)`, adding `limit` and `skip` when present. Both return `res.n`. 

> **Warning**
> These are separate commands, not derived from already-buffered cursor documents.

---

#### **5.5 Use `ChangeStream` when you actually want events**

##### **Scenario**

You want `change`, `error`, and `close` semantics rather than plain query result traversal.

```js picker
const stream = db.collection('users').watch();

stream.on('change', (change) => {
  console.log(change);
});

stream.on('error', (err) => {
  console.error(err);
});

stream.on('close', () => {
  console.log('stream closed');
});
```

##### **Why this fits the source**

`ChangeStream` extends `EventEmitter`, starts streaming when a `change` listener is added, wraps an underlying `AggregationCursor`, updates `resumeToken`, emits `change` and `error`, and emits `close` when closed.  

##### **Why plain cursors are not the right fit**

The visible evented wrapper in this snapshot is `ChangeStream`, not `FindCursor` or `AggregationCursor`.

---

### **6. Stable Guarantees vs Implementation Accidents**

#### **6.1 Behaviors that are safe to design around**

| Behavior                                                   | Status      | Why it is stable enough to use                                                        |
| ---------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------- |
| Async iteration over cursors                               | ✅ Confirmed | Implemented directly on `AbstractCursor`                                              |
| `next()` returns `null` on exhaustion                      | ✅ Confirmed | Explicit exhausted sentinel in the hot path                                           |
| `hasNext()` may hit the server                             | ✅ Confirmed | Calls `_getMore()` when needed                                                        |
| Lazy BSON decode on cursor paths                           | ✅ Confirmed | `_initialize()` / `_getMore()` force `lazyDocuments: true`, and `next()` deserializes |
| `close()` is best-effort                                   | ✅ Confirmed | Sends `killCursors` when possible and ignores cleanup errors                          |
| `Collection.findOne()` owns its temporary cursor lifecycle | ✅ Confirmed | Creates cursor, reads one result, closes it                                           |

Source basis: `AbstractCursor`, `FindCursor`, and `Collection.findOne()` implementations.   

#### **6.2 Behaviors you should treat as internal or accidental**

| Internal detail                                                   | Why not to build against it                                                                    |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `_bsonSlab` / `_bsonSlabOffset`                                   | scratch-memory optimization only                                                               |
| `__iovec === 1` marker shape                                      | internal protocol/cursor contract                                                              |
| `batch` and `_batchIndex`                                         | local implementation state, not a stable introspection API                                     |
| `aggregate: 1` override trick                                     | real integration mechanism for DB/cluster change streams, but not general user-facing guidance |
| hard-coded `instanceof FindCursor` / `AggregationCursor` dispatch | not a public subclassing contract                                                              |
| `cursor.isClosed()` method shape                                  | broken by the field/method name collision                                                      |
| cursor-level `explain()` support                                  | ⚠️ Needs verification in this source snapshot                                                  |

The `aggregate: 1` override behavior is real and important: `ChangeStream` manually constructs `AggregationCursor` instances for DB-level and cluster-level watches using namespaces like `${databaseName}.1` and `admin.1`, relying on `_buildAggCommand()` to spread command options after the generated `aggregate` field. That is an internal integration contract, not a user-facing promise for arbitrary custom cursor construction.  

> **Note**
> The `explain()` point remains `⚠️ Needs verification` because adjacent collection code expects cursor-level `explain(...)`, but the reviewed `cursor.js` surface does not visibly implement it in the exported cursor classes from this snapshot.

---

### **7. Summary**

This chapter reduces `cursor.js` to its most useful operational truths:

* choose **plain cursors** for query result traversal
* choose **`ChangeStream`** for evented change delivery
* choose **`Collection.findOne()`** when you only need one document
* prefer **`clone()`** over `rewind()` once execution might have started
* treat `count()` and `size()` as **separate commands**
* treat closed cursors as **terminal by convention**, even where the file does not fully enforce that pre-execution
* rely on **lazy decode**, **`null` exhaustion**, and **best-effort close**
* do **not** rely on internal state fields, internal lazy-BSON marker shapes, or accidental method/property collisions

At this point, the documentation set has covered both the public API and the real operating behavior of `src/rawmongo/driver/cursor.js` in depth. A final chapter can now focus on **audit-ready reference material**, including concise checklists, reviewer notes, and a final production-readiness recap.
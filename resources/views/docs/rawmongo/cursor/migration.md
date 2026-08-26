---
title: Migration Guide
description:CHAPTER 19 — Migration Guide, Release Strategy & Backward-Compatibility Notes
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Migration Guide
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Introduction**

This chapter is a migration guide for teams using or maintaining `src/rawmongo/driver/cursor.js`.

It focuses on what application code can safely depend on today, what maintainers may want to harden in future releases, and how to migrate without breaking RawMongo’s existing driver, ORM, change-stream, and GridFS integrations.

The current source shows that cursors are usually reached through `Collection.find()`, `Collection.aggregate()`, `Db.aggregate()`, `ChangeStream`, `Model.native()`, `Mongo`, and GridFS helpers rather than through top-level package exports. The package barrel visibly exports `MongoClient`, `Db`, `Collection`, `Admin`, ORM classes, BSON types, and `GridFSBucket`, but not `FindCursor` or `AggregationCursor` as top-level exports. 

---

### **2. Current Compatibility Baseline**

#### **2.1 What application code can rely on today**

| Behavior                                                        | Current status        | Migration posture            |
| --------------------------------------------------------------- | --------------------- | ---------------------------- |
| `Collection.find()` returns a `FindCursor`                      | ✅ Confirmed           | safe                         |
| `Collection.aggregate()` returns an `AggregationCursor`         | ✅ Confirmed           | safe                         |
| `Collection.findOne()` owns a temporary cursor                  | ✅ Confirmed           | safe                         |
| `Db.aggregate()` reuses `AggregationCursor` with `aggregate: 1` | ✅ Confirmed           | preserve                     |
| `ChangeStream` wraps `AggregationCursor` and emits events       | ✅ Confirmed           | preserve                     |
| async cursor iteration exists                                   | ✅ Confirmed           | safe                         |
| `next()` returns `null` on exhaustion                           | ✅ Confirmed           | safe                         |
| `toArray()` consumes all remaining docs                         | ✅ Confirmed           | safe                         |
| `count()` / `size()` are separate commands                      | ✅ Confirmed           | safe, but caveated           |
| cursor-level `explain()`                                        | ⚠️ Needs verification | do not rely without patching |

`Collection.find()`, `findOne()`, `aggregate()`, and `watch()` are direct integration points into `FindCursor`, `AggregationCursor`, and `ChangeStream`.  `ChangeStream` initializes an underlying aggregation cursor by scope and delegates iteration while adding evented behavior. 

---

### **3. Migration Risk Categories**

#### **3.1 Category A — Safe application-level behavior**

These behaviors should remain stable across patches because existing code is likely to depend on them.

| Behavior                           | Why it should remain                     |
| ---------------------------------- | ---------------------------------------- |
| `for await...of cursor`            | implemented directly by `AbstractCursor` |
| `cursor.toArray()`                 | common materialization path              |
| `cursor.forEach(fn)`               | common sequential callback path          |
| `cursor.map(fn)`                   | documented transform slot                |
| `cursor.next()`                    | core cursor read primitive               |
| `cursor.hasNext()`                 | core cursor lookahead primitive          |
| `cursor.close()`                   | explicit cleanup primitive               |
| `FindCursor` fluent modifiers      | standard query shaping                   |
| `AggregationCursor.allowDiskUse()` | aggregate-specific option writer         |

The shared cursor methods are implemented in `AbstractCursor`; find modifiers and aggregate builder behavior are implemented in `FindCursor` and `AggregationCursor`.  

#### **3.2 Category B — Behaviors that should be preserved but better documented**

These are current behaviors that may surprise users but are already integrated into RawMongo.

| Behavior                                                                   | Current meaning                             | Documentation requirement               |
| -------------------------------------------------------------------------- | ------------------------------------------- | --------------------------------------- |
| raw option keys override generated fields                                  | command builders spread options late        | document as low-level override behavior |
| `Db.aggregate()` uses `aggregate: 1`                                       | depends on aggregate builder override order | preserve in refactors                   |
| `ChangeStream` manually constructs aggregation cursors for DB/client scope | uses namespace and option override tricks   | preserve in refactors                   |
| `count()` / `size()` run standalone commands                               | not derived from buffered cursor docs       | document clearly                        |
| `noCursorTimeout` is stripped from aggregate builder                       | option is removed in `_buildAggCommand()`   | document as unsupported here            |

`AggregationCursor._buildAggCommand()` strips `session` and `noCursorTimeout`, creates a generated cursor object, then spreads `cmdOptions` afterward. That late spread enables override patterns like `aggregate: 1`, but also means raw option collisions can change the generated command. 

#### **3.3 Category C — Behaviors that should be fixed carefully**

These are source-visible defects or compatibility seams.

| Behavior                                   | Current risk                             | Migration requirement         |
| ------------------------------------------ | ---------------------------------------- | ----------------------------- |
| `isClosed` field/method collision          | `cursor.isClosed()` is not reliable      | provide compatibility bridge  |
| `close()` before first use is not terminal | closed cursor can still initialize later | patch with clear release note |
| `rewind()` drops local state only          | live server cursor can be forgotten      | restrict or document          |
| `_getMore()` missing-ID handling           | can crash on missing `cursor.id`         | harden internally             |
| `itcount()` counts truthy values           | falsy transform values can stop count    | patch or document             |
| cursor-level `explain()` not visible       | wrappers expect it                       | implement or patch wrappers   |

The field/method collision is visible because the constructor assigns `this.isClosed = false`, while the class also defines `isClosed()`. The current lifecycle and status helpers, including `rewind()`, `isExhausted()`, `objsLeftInBatch()`, and `itcount()`, are implemented on the same class.  

---

### **4. Application Migration Guide**

#### **4.1 From unsafe early exits to explicit cleanup**

##### **Risky**

```js picker
for await (const doc of collection.find({ active: true })) {
  if (shouldStop(doc)) break;
}
```

##### **Safer**

```js picker
const cursor = collection.find({ active: true });

try {
  for await (const doc of cursor) {
    if (shouldStop(doc)) break;
  }
} finally {
  await cursor.close();
}
```

##### **Why**

Plain cursor iteration does not define automatic cleanup on early break. `close()` is the explicit cleanup method and sends `killCursors` when a live cursor ID exists. 

---

#### **4.2 From `rewind()` reuse to fresh cursor creation**

##### **Risky**

```js picker
const cursor = collection.find({ active: true });

await cursor.next();
cursor.rewind();

const docs = await cursor.toArray();
```

##### **Safer**

```js picker
const makeCursor = () => collection.find({ active: true });

const first = await makeCursor().limit(1).toArray();
const again = await makeCursor().toArray();
```

##### **Alternative**

```js picker
const base = collection.find({ active: true });

const first = await base.clone().limit(1).toArray();
const again = await base.clone().toArray();
```

##### **Why**

`rewind()` resets `executed`, `id`, `batch`, and `_batchIndex`, but it does not send `killCursors`. A fresh cursor or a clone avoids discarding a live server cursor ID from the current instance. 

---

#### **4.3 From callable `isClosed()` to state-safe checks**

##### **Risky**

```js picker
if (cursor.isClosed()) {
  return;
}
```

##### **Safer for this snapshot**

```js picker
if (cursor.isClosed) {
  return;
}
```

##### **Forward-compatible wrapper**

```js picker
function cursorClosed(cursor) {
  if (typeof cursor.isClosed === 'function') {
    return cursor.isClosed();
  }

  return !!cursor.isClosed;
}
```

##### **Why**

The current constructor assigns `this.isClosed = false`, which shadows the `isClosed()` method on normal instances.  

> **Tip**
> Library code that must support both the current snapshot and a future patched version should use a compatibility helper instead of assuming one shape.

---

#### **4.4 From unbounded `toArray()` to bounded traversal**

##### **Risky**

```js picker
const docs = await collection.find({}).toArray();
```

##### **Safer**

```js picker
const cursor = collection.find({}).batchSize(250);

try {
  for await (const doc of cursor) {
    await handle(doc);
  }
} finally {
  await cursor.close();
}
```

##### **Why**

`toArray()` accumulates every remaining document into memory. Async iteration consumes through `hasNext()` and `next()` while allowing the application to process documents one at a time. 

---

#### **4.5 From transformed `itcount()` to explicit counting**

##### **Risky**

```js picker
const count = await collection
  .find({})
  .map(() => 0)
  .itcount();
```

##### **Safer**

```js picker
let count = 0;
const cursor = collection.find({});

try {
  while (await cursor.hasNext()) {
    await cursor.next();
    count++;
  }
} finally {
  await cursor.close();
}
```

##### **Why**

`itcount()` currently increments while `await this.next()` is truthy. If a transform returns `0`, `false`, `''`, or `null`, the count can stop early. 

---

### **5. Maintainer Migration Guide**

#### **5.1 If fixing `isClosed`, preserve compatibility first**

##### **Recommended bridge**

```js picker
this._closed = false;

get isClosed() {
  return this._closed;
}

set isClosed(value) {
  this._closed = !!value;
}

closed() {
  return this._closed;
}
```

##### **Why not immediately remove `isClosed` property**

Existing application or wrapper code may already read `cursor.isClosed` as a boolean because that is the current runtime shape. A getter/setter bridge allows internal cleanup while preserving property compatibility.

##### **Release note**

```text
Cursor closed-state storage was normalized internally.
cursor.isClosed remains readable for compatibility.
Prefer documented lifecycle methods over direct internal state checks.
```

---

#### **5.2 If making `close()` terminal, document the behavior change**

##### **Current behavior**

A never-executed cursor can be closed and later initialized because `next()` and `hasNext()` initialize before checking the closed flag.

##### **Patched behavior**

A closed cursor should not initialize afterward.

##### **Migration note**

```text
Calling close() now makes an unexecuted cursor terminal.
Code that closes and then reuses the same cursor should create a fresh cursor instead.
```

##### **Why this is acceptable**

Reusing a closed cursor is already unsafe by convention. The patch would align behavior with expected lifecycle semantics.

---

#### **5.3 If aligning `count()` with execution options, test sessions**

`FindCursor.count()` currently spreads `this.options` into the count command and calls `executeCommand(dbName, cmd)` without a third execution-options argument. Normal cursor initialization and `getMore()` pass execution options separately, which lets `MongoClient.executeCommand()` inject session and transaction fields from `options.session`.  

##### **Migration note**

```text
FindCursor.count() and size() now pass session through execute options instead of embedding it into the command document.
```

##### **Regression tests**

| Test                                        | Expected                                              |
| ------------------------------------------- | ----------------------------------------------------- |
| `cursor.count()` without session            | still returns `res.n`                                 |
| `cursor.size()` with `limit()` and `skip()` | still applies truthy `limit` / `skip`                 |
| `cursor.count()` with session               | client receives session through execute options       |
| transaction count path                      | session metadata injection follows `executeCommand()` |

---

#### **5.4 If implementing cursor-level `explain()`, keep it non-consuming**

`Collection.explain().find()` and `QueryBuilder.explain()` expect `cursor.explain(verbosity)`, but `cursor.js` does not visibly implement it in this snapshot. 

##### **Recommended semantics**

A future `explain()` should:

* build the same command shape the cursor would execute
* wrap it in `{ explain: command, verbosity }`
* pass execution options consistently
* not mutate `executed`
* not fetch `firstBatch`
* not change `id`, `batch`, or `_batchIndex`

##### **Example target behavior**

```js picker
const cursor = collection.find({ active: true }).limit(5);
const plan = await cursor.explain();

assert.equal(cursor.executed, false);
```

##### **Why**

`explain()` should inspect a plan, not consume or open the cursor.

---

### **6. Versioning Guidance**

#### **6.1 Patch-level safe changes**

These changes can usually be released as patch fixes if compatibility bridges are kept.

| Change                                                             | Why patch-safe                            |
| ------------------------------------------------------------------ | ----------------------------------------- |
| add internal `_closed` while preserving `cursor.isClosed` property | fixes collision without removing property |
| guard `next()` / `hasNext()` against already-closed cursor         | prevents unsafe reuse                     |
| harden `_getMore()` missing-ID checks                              | improves malformed-reply handling         |
| centralize namespace parsing internally                            | no public behavior change                 |
| add internal execution-options helper                              | no public behavior change                 |

#### **6.2 Minor-level changes**

These are visible enough to deserve a minor version or clear migration note.

| Change                                                 | Why minor-level                          |
| ------------------------------------------------------ | ---------------------------------------- |
| add cursor-level `explain()`                           | new public method                        |
| align `count()` session behavior                       | changes option placement                 |
| normalize `itcount()` to count falsy transform returns | behavior changes for transformed cursors |
| copy `_transform` in `clone()`                         | clone behavior changes                   |
| add `closed` getter or rename public status API        | new recommended public shape             |

#### **6.3 Breaking-level changes**

These should be avoided unless RawMongo intentionally cuts a breaking release.

| Change                                                    | Why breaking                                         |
| --------------------------------------------------------- | ---------------------------------------------------- |
| remove `cursor.isClosed` property without bridge          | breaks current property access                       |
| make `rewind()` async                                     | changes method contract                              |
| remove raw option override behavior                       | can break `Db.aggregate()` / `ChangeStream` patterns |
| change aggregate builder spread order without replacement | can break `aggregate: 1` override                    |
| remove `count()` / `size()`                               | breaks existing `FindCursor` API                     |

`Db.aggregate()` and `ChangeStream` rely on `AggregationCursor` being override-friendly for `aggregate: 1`; refactors must preserve that integration.  

---

### **7. Backward-Compatible Shim Patterns**

#### **7.1 Closed-state shim**

```js picker
function isCursorClosed(cursor) {
  if (!cursor) return true;

  const value = cursor.isClosed;

  if (typeof value === 'function') {
    return !!value.call(cursor);
  }

  return !!value;
}
```

Use this in wrappers that may run across both current and patched cursor versions.

#### **7.2 Cursor cleanup shim**

```js picker
async function closeCursorQuietly(cursor) {
  if (!cursor) return;

  try {
    await cursor.close();
  } catch {
    // close() already ignores killCursors failures in cursor.js,
    // but wrappers may layer additional behavior.
  }
}
```

#### **7.3 Safe consumption shim**

```js picker
async function consumeSafely(cursor, onDoc) {
  try {
    for await (const doc of cursor) {
      await onDoc(doc);
    }
  } finally {
    await closeCursorQuietly(cursor);
  }
}
```

These shims avoid depending on unstable internals such as `batch`, `_batchIndex`, `_bsonSlab`, or iovec marker details.

---

### **8. Migration Checklist for Application Teams**

| Question                                                    | Action                                                       |
| ----------------------------------------------------------- | ------------------------------------------------------------ |
| Do you call `cursor.isClosed()`?                            | Replace with compatibility helper or property check          |
| Do you use `rewind()` after reading?                        | Replace with fresh cursor or `clone()`                       |
| Do you break out of cursor loops early?                     | Add `try/finally` with `cursor.close()`                      |
| Do you use `toArray()` on unknown-size result sets?         | Convert to async iteration                                   |
| Do you combine `map()` with `itcount()`?                    | Count manually or avoid falsy transforms                     |
| Do you pass raw command keys in `options`?                  | Confirm override is intentional                              |
| Do you rely on `noCursorTimeout` for aggregation?           | Treat as unsupported in this builder snapshot                |
| Do you call cursor-level `explain()`?                       | Verify runtime support or use direct explain command         |
| Do you depend on session behavior for `count()` / `size()`? | Test against the current implementation before relying on it |

---

### **9. Migration Checklist for RawMongo Maintainers**

| Change area                | Required compatibility test                                         |
| -------------------------- | ------------------------------------------------------------------- |
| closed-state normalization | property access and method behavior                                 |
| pre-execution close guard  | no command after `close()`                                          |
| count/session alignment    | session metadata reaches `executeCommand()` through options         |
| `_getMore()` hardening     | missing ID does not throw local `toString()` error                  |
| aggregate builder refactor | `Db.aggregate()` still uses `aggregate: 1`                          |
| change-stream integration  | collection, DB, and cluster watch still initialize correctly        |
| clone behavior             | explicitly test whether transform is copied or not                  |
| `itcount()` behavior       | transformed falsy values are handled according to chosen contract   |
| cursor-level `explain()`   | collection and query-builder explain paths work or are patched away |

---

### **10. Release Note Templates**

#### **10.1 Patch release template**

```text
Fixed cursor lifecycle edge cases.

- Normalized internal cursor closed-state handling while preserving compatibility.
- Prevented closed cursors from initializing after close().
- Hardened getMore handling for missing cursor IDs.
- Preserved Collection.find(), Collection.aggregate(), Db.aggregate(), and ChangeStream behavior.
```

#### **10.2 Minor release template**

```text
Improved cursor command consistency.

- Added or clarified cursor-level explain behavior.
- Aligned FindCursor.count() / size() with execution-option session handling.
- Clarified raw option override behavior in cursor builders.
- Documented clone, rewind, and itcount edge cases.
```

#### **10.3 Breaking release template**

```text
Breaking cursor API cleanup.

- Removed legacy closed-state compatibility shape.
- Changed rewind semantics.
- Normalized command-builder option precedence.
- Review all direct cursor lifecycle and raw option override usage before upgrading.
```

> **Warning**
> Do not publish a breaking release that changes aggregate override semantics unless `Db.aggregate()` and `ChangeStream` are patched at the same time.

---

### **11. Recommended Migration Order**

#### **11.1 For application code**

```text
1. Audit cursor.isClosed() calls.
2. Add explicit cursor.close() in early-exit loops.
3. Replace rewind-after-read patterns.
4. Replace large toArray() reads with async iteration.
5. Audit raw options for command-key collisions.
6. Verify count()/size() behavior in session-sensitive code.
7. Verify explain() paths before relying on them.
```

#### **11.2 For RawMongo source changes**

```text
1. Add closed-state compatibility bridge.
2. Make close() terminal before first execution.
3. Add shared namespace and execution-option helpers.
4. Align count()/size() execution options.
5. Harden getMore response handling.
6. Resolve cursor-level explain.
7. Decide rewind(), clone(), and itcount() contracts.
8. Run Collection, Db, ChangeStream, GridFS, Model, and Mongo integration tests.
```

GridFS and model access should be included because cursor behavior is not limited to direct collection reads. `GridFSBucket.openDownloadStreamByName()` creates a file cursor, reads it with `next()`, closes it, and then opens a chunk cursor; its `find()` also delegates to the underlying files collection cursor. 

---

### **12. Summary**

Migration around `cursor.js` should be careful but straightforward.

For application teams:

* use collection/database/model entry points rather than relying on top-level cursor exports
* close cursors explicitly on early exit
* avoid `rewind()` after execution
* avoid unbounded `toArray()`
* treat `count()` / `size()` as separate commands
* verify cursor-level `explain()` before using it

For maintainers:

* preserve lazy execution and lazy BSON decode
* preserve `Db.aggregate()` and `ChangeStream` aggregate override behavior
* normalize closed-state handling with compatibility bridges
* make `close()` terminal
* align session-sensitive helper commands with the main execution path
* document or patch the remaining sharp edges instead of letting them remain accidental behavior

The migration target is not a different cursor model. It is the same RawMongo cursor model, with sharper lifecycle guarantees and fewer ambiguous runtime shapes.
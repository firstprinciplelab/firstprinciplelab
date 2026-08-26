---
title: Behavioral Edge Cases
description: CHAPTER 7 — Behavioral Edge Cases, State Transitions & Verification Patterns
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category: Behavioral Edge Cases
sourceFile: src/rawmongo/driver/change-stream.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter focuses on the parts of `ChangeStream` that matter most in production once the happy path is already understood: lazy startup, stream-vs-cursor state, error surfaces, shutdown semantics, and the easiest ways to verify those behaviors in your own tests. The class is small, but a few details are easy to miss unless you read the source closely.[^cs-core][^cs-consume]

Two of the most important takeaways are these:

* **stream exhaustion is not the same thing as stream closure**
* **event mode and iterator mode share the same underlying cursor**

Those two facts explain many real-world surprises with long-lived change-stream code.[^cs-consume][^cursor-core]

---

### **2. Stream State Machine**

#### **2.1 Two layers of state exist at once**

`ChangeStream` maintains its own state, and the underlying aggregation cursor maintains a separate state. They are related, but they are not identical.[^cs-core][^cursor-core]

| Layer  | Field(s)                                 | Who owns it                            | What it means                                    |
| ------ | ---------------------------------------- | -------------------------------------- | ------------------------------------------------ |
| Stream | `cursor`                                 | `ChangeStream`                         | Whether lazy initialization has happened         |
| Stream | `isClosed`                               | `ChangeStream`                         | Whether the stream has been explicitly closed    |
| Stream | `resumeToken`                            | `ChangeStream`                         | Seed token, then latest consumed change `_id`    |
| Cursor | `id`, `batch`, `_batchIndex`, `isClosed` | `AbstractCursor` / `AggregationCursor` | Server cursor lifecycle and buffered batch state |

#### **2.2 Actual transition flow**

```text picker
constructed
  cursor = null
  isClosed = false
  resumeToken = resumeAfter || startAfter || null
        │
        ├─ next() / hasNext() / for await...of
        └─ first 'change' listener
                │
                ▼
         lazy _initCursor()
                │
                ▼
      underlying cursor exists
                │
                ├─ documents consumed
                │    resumeToken may update from change._id
                │
                ├─ underlying cursor exhausts
                │    stream.isClosed is still false
                │
                └─ close()
                     stream.isClosed = true
                     cursor.close()
                     emit('close')
```

#### **2.3 The highest-signal nuance**

> **Warning**
> When the underlying cursor exhausts itself, `ChangeStream.isClosed` does **not** automatically become `true`. Only `ChangeStream.close()` sets that flag. In other words, exhaustion stops reads, but it does not count as an explicit stream close in this module.[^cs-consume][^cursor-core]

That distinction matters because:

* event mode stops emitting changes when `hasNext()` becomes false
* iterator mode stops yielding when `hasNext()` becomes false
* neither path emits `close` automatically on exhaustion
* your own shutdown logic should still call `await stream.close()` for a clean, explicit end-state[^cs-consume]

---

### **3. High-Signal Edge Cases**

#### **3.1 Behavior matrix**

| Edge case                    | What the code actually does                                                                                    | Why it matters                                                                                                      |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Construction                 | Stores fields, seeds `resumeToken`, wires a `newListener` hook, but does **not** create a cursor yet           | You can construct streams early without immediate I/O[^cs-core]                                                     |
| Event auto-start             | Only a `change` listener triggers auto-start                                                                   | `error` and `close` listeners alone do not start the stream[^cs-core]                                               |
| `startAfter` handling        | Collapsed into the same `resumeToken` field as `resumeAfter`, then written back as `$changeStream.resumeAfter` | Exact `startAfter` semantics are not preserved separately here[^cs-core]                                            |
| Input storage                | `pipeline` and `options` are stored by reference on the instance                                               | Mutating either before first use changes what lazy initialization sees[^cs-core]                                    |
| DB-scope comments vs runtime | A local `ns = \`${db}.$cmd``is present in comments, but the executable path uses`${db}.1`with`aggregate: 1`    | Prefer executable code over comments when documenting behavior[^cs-scope][^cursor-agg][^db-watch]                   |
| Exhaustion                   | The stream stops producing values, but `ChangeStream.isClosed` remains `false` until `close()`                 | Do not treat end-of-data as the same as explicit shutdown[^cs-consume][^cursor-core]                                |
| Unsupported parent shape     | `_initCursor()` has no final `else` branch, so `this.cursor` can remain unset                                  | Later `next()` / `hasNext()` calls fail late instead of rejecting with a custom guard error[^cs-scope][^cs-consume] |
| Mixed consumption modes      | Event mode and iterator mode both drain the same `this.cursor`                                                 | Do not mix them on the same instance[^cs-consume]                                                                   |
| Package-root access          | `src/rawmongo/index.js` does not export `ChangeStream` in this snapshot                                        | Use `.watch(...)` entry points or import the file directly[^index-root]                                             |

#### **3.2 Event auto-start is narrower than it looks**

The constructor listens to EventEmitter’s `newListener`, but the branch is explicitly gated on `event === 'change'`. That means this does **not** start the stream:

```js picker
stream.on('error', handler);
stream.on('close', handler);
```

This **does** start it:

```js picker
stream.on('change', handler);
```

That behavior is fully deterministic in the constructor body.[^cs-core]

#### **3.3 Initialization failures are not handled the same way as read-loop failures**

This is one of the most important source-level details in the file.

The auto-start hook runs:

```js picker
this._initCursor().then(() => this._streamEvents());
```

There is no rejection handler on that promise chain. By contrast, `_streamEvents()` itself wraps its loop in `try/catch` and emits `error` only for failures that happen **inside the event loop after startup**.[^cs-core][^cs-consume]

> **Warning**
> A failure inside `_initCursor()` during auto-start is not converted by that hook into a stream `error` event. A failure inside `_streamEvents()` is. This difference is easy to miss and matters for startup diagnostics.[^cs-core][^cs-consume]

A practical implication is that **explicitly calling `await stream.hasNext()` once** can be a cleaner way to surface startup failures under your own `try/catch` before you switch to pure event mode.

#### **3.4 The db-level implementation is more explicit than the comments suggest**

The db branch contains comments about database-level aggregation and even creates a local `ns` for `${databaseName}.$cmd`, but the actual cursor it constructs uses:

* namespace: `${databaseName}.1`
* options override: `aggregate: 1`[^cs-scope]

That works because `AggregationCursor._buildAggCommand()` sets `aggregate: collName` first and then spreads `...cmdOptions` afterward, allowing `aggregate: 1` to override the namespace-derived collection token.[^cursor-agg]

#### **3.5 Unsupported parents fail late, not early**

`_initCursor()` has three shape checks:

* collection-like: `collectionName && db`
* db-like: `databaseName && client`
* client-like: `connect`[^cs-scope]

If none match, `_initCursor()` simply returns without assigning `this.cursor`. The next delegated call then tries to use `this.cursor.next()` or `this.cursor.hasNext()`. The file does not add a dedicated “invalid parent” error path.[^cs-scope][^cs-consume]

That means the contract is effectively:

> Pass a real RawMongo `Collection`, `Db`, or `MongoClient`-shaped object, or expect a late failure.

---

### **4. Error Propagation & Cleanup Matrix**

#### **4.1 Exact surfaces**

| Situation                                           | Pull mode (`next()`, `hasNext()`, async iterator)                                                                | Event mode                                                                                                                 | Stream state afterward                                                                          |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Client was never connected                          | Promise rejects with `Client must be connected before running operations` from `MongoClient.executeCommand(...)` | Auto-start may fail during `_initCursor()` before event-loop catch logic; later loop-time failures emit `error` while open | `ChangeStream.isClosed` unchanged unless you call `close()`[^client-cmd][^cs-core][^cs-consume] |
| Server returns `ok: 0` for aggregate/getMore        | Promise rejects with `new Error(response.errmsg)`                                                                | `_streamEvents()` catches and emits `error` if the stream is still open                                                    | Underlying cursor state depends on where failure occurred[^cursor-core][^cs-consume]            |
| Underlying cursor exhausts                          | `hasNext()` returns `false`; `next()` eventually returns `null`                                                  | Event loop stops quietly when `hasNext()` becomes false                                                                    | Stream still not explicitly closed[^cursor-core][^cs-consume]                                   |
| `close()` before initialization                     | Resolves, emits `close`, leaves `cursor` as `null`                                                               | Same                                                                                                                       | `ChangeStream.isClosed = true`[^cs-consume]                                                     |
| Cursor cleanup error on normal RawMongo cursor path | `AbstractCursor.close()` swallows `killCursors` failures                                                         | Same                                                                                                                       | Close usually still resolves[^cursor-core]                                                      |

#### **4.2 Exact error text worth documenting**

The most useful visible error string in this path is:

```txt picker
Client must be connected before running operations
```

That is thrown directly by `MongoClient.executeCommand(...)` when no pool has been created yet.[^client-cmd]

The cursor layer also throws:

```js picker
new Error(response.errmsg)
```

when aggregate or `getMore` returns `ok: 0`, so the user-facing error text becomes whatever the server supplied in `errmsg`.[^cursor-core]

---

### **5. Verification Patterns**

The fastest way to build confidence in a `ChangeStream` integration is to test the contract with tiny fake parents and fake cursors. These patterns stay centered on the target module and do not require a live MongoDB server.

#### **5.1 Verify lazy initialization**

```js picker
import assert from 'node:assert/strict';
import { ChangeStream } from './change_stream.js';

let aggregateCalls = 0;

const fakeCollection = {
  collectionName: 'users',
  db: {},
  aggregate() {
    aggregateCalls++;
    return {
      async hasNext() { return false; },
      async next() { return null; },
      async close() {}
    };
  }
};

const stream = new ChangeStream(fakeCollection);

assert.equal(stream.cursor, null);
assert.equal(aggregateCalls, 0);

await stream.hasNext();

assert.equal(aggregateCalls, 1);
assert.ok(stream.cursor);
```

This validates that construction is side-effect free and startup is lazy.[^cs-core][^cs-consume]

#### **5.2 Verify event mode auto-start**

```js picker
import assert from 'node:assert/strict';
import { ChangeStream } from './change_stream.js';

const seen = [];

const fakeCollection = {
  collectionName: 'users',
  db: {},
  aggregate() {
    let sent = false;

    return {
      async hasNext() { return !sent; },
      async next() {
        sent = true;
        return { _id: 'rt1', operationType: 'insert' };
      },
      async close() {}
    };
  }
};

const stream = new ChangeStream(fakeCollection);

stream.on('change', (doc) => {
  seen.push(doc);
});

await new Promise((resolve) => setTimeout(resolve, 0));

assert.equal(seen.length, 1);
assert.equal(seen[0]._id, 'rt1');
```

This proves that attaching the first `change` listener is enough to start the stream.[^cs-core][^cs-consume]

#### **5.3 Verify `resumeToken` mutation**

```js picker
import assert from 'node:assert/strict';
import { ChangeStream } from './change_stream.js';

const fakeCollection = {
  collectionName: 'users',
  db: {},
  aggregate() {
    return {
      async hasNext() { return true; },
      async next() { return { _id: 'token-123', operationType: 'update' }; },
      async close() {}
    };
  }
};

const stream = new ChangeStream(fakeCollection, [], {
  resumeAfter: 'seed-token'
});

assert.equal(stream.resumeToken, 'seed-token');

const change = await stream.next();

assert.equal(change._id, 'token-123');
assert.equal(stream.resumeToken, 'token-123');
```

This tests the exact in-memory token update path.[^cs-core][^cs-consume]

#### **5.4 Verify exhaustion does not mark the stream closed**

```js picker
import assert from 'node:assert/strict';
import { ChangeStream } from './change_stream.js';

let sent = false;

const fakeCollection = {
  collectionName: 'users',
  db: {},
  aggregate() {
    return {
      async hasNext() { return !sent; },
      async next() {
        if (sent) return null;
        sent = true;
        return { _id: 'once' };
      },
      async close() {}
    };
  }
};

const stream = new ChangeStream(fakeCollection);

await stream.next();
const more = await stream.hasNext();

assert.equal(more, false);
assert.equal(stream.isClosed, false);

await stream.close();
assert.equal(stream.isClosed, true);
```

That distinction is deliberate in this implementation.[^cs-consume]

#### **5.5 Verify close-before-start behavior**

```js picker
import assert from 'node:assert/strict';
import { ChangeStream } from './change_stream.js';

let closed = false;

const fakeCollection = {
  collectionName: 'users',
  db: {},
  aggregate() {
    throw new Error('should not be called');
  }
};

const stream = new ChangeStream(fakeCollection);
stream.on('close', () => {
  closed = true;
});

await stream.close();

assert.equal(stream.cursor, null);
assert.equal(stream.isClosed, true);
assert.equal(closed, true);
```

This confirms that explicit closure does not require prior initialization.[^cs-consume]

#### **5.6 Verify package-root omission**

```js picker
import assert from 'node:assert/strict';
import * as RawMongo from './index.js';

assert.equal('ChangeStream' in RawMongo, false);
```

That is accurate for the provided `src/rawmongo/index.js` snapshot.[^index-root]

---

### **6. Production Guardrails**

#### **6.1 Use exactly one consumption style per instance**

> **Warning**
> Do not mix `stream.on('change')` with `await stream.next()` or `for await...of` on the same `ChangeStream`. The module exposes both APIs, but both drain the same `this.cursor`.[^cs-consume]

Create a second stream if you truly need a separate consumer.

#### **6.2 Treat construction inputs as immutable**

Because `pipeline` and `options` are stored by reference, not cloned, mutate-never is the safest rule once the stream is created.[^cs-core]

```js picker
const options = { fullDocument: 'updateLookup' };
const stream = collection.watch([], options);

// Best practice: do not mutate `options` after this point.
```

#### **6.3 Force startup under your own `try/catch` when diagnosing**

When you want deterministic startup failure handling, prefer this:

```js picker
const stream = collection.watch([], { fullDocument: 'default' });

try {
  await stream.hasNext(); // forces initialization now
} catch (err) {
  console.error('change-stream startup failed:', err);
}
```

That is often easier to reason about than relying on auto-start from a `change` listener, because the auto-start promise chain does not add a rejection handler around `_initCursor()`.[^cs-core][^cs-consume]

#### **6.4 Close explicitly even after exhaustion**

Even if no more changes are available, explicit `close()` still matters because it:

* sets the stream’s own `isClosed` flag
* emits the stream-level `close` event
* standardizes your application’s shutdown path[^cs-consume]

#### **6.5 Prefer the narrowest scope that solves the problem**

* use `collection.watch(...)` for one collection
* use `db.watch(...)` for one database
* use `client.watch(...)` only when cluster scope is truly required

The cluster-wide path is the one adjacent code comments mark as requiring admin privileges.[^collection-watch][^db-watch][^client-cmd]

---

### **7. Summary**

`ChangeStream` is small enough that its edge cases are knowable, and that is a strength. The code makes its boundaries clear: startup is lazy, only `change` listeners auto-start event mode, `startAfter` is folded into the same in-memory resume-token path as `resumeAfter`, exhaustion is not the same as explicit closure, and all consumption styles share one cursor.[^cs-core][^cs-scope][^cs-consume]

For production code, the safest operating model is straightforward:

* treat `pipeline` and `options` as immutable after construction
* pick one consumption mode per stream
* surface initialization under your own `try/catch` when debugging startup
* persist resume tokens outside the stream
* call `close()` explicitly, even when the stream seems “done”[^cs-core][^cs-consume][^cursor-core]

[^cs-core]: [change_stream.js](sandbox:/mnt/data/change_stream.js), lines 19–49.

[^cs-scope]: [change_stream.js](sandbox:/mnt/data/change_stream.js), lines 51–86.

[^cs-consume]: [change_stream.js](sandbox:/mnt/data/change_stream.js), lines 93–135.

[^cursor-core]: [cursor.js](sandbox:/mnt/data/cursor.js), lines 70–257.

[^cursor-agg]: [cursor.js](sandbox:/mnt/data/cursor.js), lines 367–393.

[^client-cmd]: [mongo_client.js](sandbox:/mnt/data/mongo_client.js), lines 115–170.

[^db-watch]: [db.js](sandbox:/mnt/data/db.js), lines 233–247.

[^collection-watch]: [collection.js](sandbox:/mnt/data/collection.js), lines 83–85.

[^model-watch]: [model.js](sandbox:/mnt/data/model.js), lines 559–560.

[^index-root]: [index.js](sandbox:/mnt/data/index.js), lines 17–20 and 64–71.
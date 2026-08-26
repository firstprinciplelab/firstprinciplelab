---
title: Verification Harnesses
description: CHAPTER 16 — Verification Harnesses, Behavioral Tests & Acceptance Criteria
section: rawmongo-cursor
docPath: rawmongo/cursor
category: Verification Harnesses
tags: [rawmongo, cursor, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
### **1. Introduction**

This chapter translates the `cursor.js` implementation into **testable behavioral contracts**.

The goal is not to introduce new APIs. The goal is to show how maintainers can verify the source-proven behavior of `FindCursor`, `AggregationCursor`, and their wrapper integrations with a small mock client.

This works because `cursor.js` does not open sockets directly. It delegates all command execution to `client.executeCommand(dbName, command, options)`, then consumes the returned cursor reply shape. `_initialize()` builds the first command, forces `lazyDocuments: true`, reads `response.cursor.id` and `response.cursor.firstBatch`, and `_getMore()` later sends a `getMore` command and reads `response.cursor.nextBatch`.

---

### **2. Why a Mock Client Is Enough**

`FindCursor` and `AggregationCursor` only require a client-like object with this method:

```js picker
async executeCommand(dbName, command, options = {}) {
  // return a command result shaped like MongoDB cursor replies
}
```

That is enough to verify:

* lazy first execution
* command construction
* `lazyDocuments: true` forwarding
* first-batch loading
* `getMore` behavior
* close behavior
* count behavior
* aggregate option stripping
* transform behavior
* wrapper-owned cursor cleanup

This is source-backed because `Collection.find()` constructs `FindCursor`, `Collection.aggregate()` constructs `AggregationCursor`, and `Collection.findOne()` consumes and closes a cursor through `next()` and `close()` rather than using a separate low-level wire path.

---

### **3. Minimal Test Harness**

#### **3.1 Mock client**

```js picker
import assert from 'node:assert/strict';
import { FindCursor, AggregationCursor } from '#rawmongo';

class MockClient {
  constructor(replies = []) {
    this.replies = [...replies];
    this.calls = [];
  }

  async executeCommand(dbName, command, options = {}) {
    this.calls.push({ dbName, command, options });

    if (this.replies.length === 0) {
      throw new Error('MockClient: no queued reply');
    }

    const reply = this.replies.shift();

    if (reply instanceof Error) {
      throw reply;
    }

    return reply;
  }
}

function cursorReply({ id = 0, firstBatch = [], nextBatch = [] } = {}) {
  return {
    ok: 1,
    cursor: {
      id,
      firstBatch,
      nextBatch,
    },
  };
}
```

#### **3.2 Why plain objects work in tests**

Cursor batches do not have to contain raw BSON buffers in every test. `next()` only calls `BSON.deserialize(...)` when the batch entry is a `Buffer` or an iovec marker object with `__iovec === 1`; otherwise, it returns the existing object, optionally transformed by `map(fn)`.

So most behavioral tests can use plain JavaScript objects:

```js picker
{ _id: 1, name: 'Ada' }
```

That keeps command-shape and lifecycle tests simple.

---

### **4. Core Cursor Behavior Tests**

#### **4.1 Test: construction is lazy**

```js picker
const client = new MockClient([
  cursorReply({
    id: 0,
    firstBatch: [{ _id: 1 }],
  }),
]);

const cursor = new FindCursor(client, 'app.users', { active: true });

assert.equal(client.calls.length, 0);

const doc = await cursor.next();

assert.deepEqual(doc, { _id: 1 });
assert.equal(client.calls.length, 1);
assert.equal(client.calls[0].dbName, 'app');
assert.equal(client.calls[0].command.find, 'users');
```

##### **Acceptance criteria**

| Expected result                           | Reason                                                                |
| ----------------------------------------- | --------------------------------------------------------------------- |
| No command runs at construction           | `_initialize()` is called from consumption paths, not the constructor |
| First `next()` sends one command          | `next()` calls `_initialize()` when `executed` is `false`             |
| `dbName` is derived from namespace prefix | `_initialize()` slices `namespace` before the first `.`               |
`next()` begins by initializing when `executed` is false, and `_initialize()` derives `dbName` from `namespace`, selects the correct builder, and executes the command.

---

#### **4.2 Test: `lazyDocuments: true` is forced on initial execution**

```js picker
const client = new MockClient([
  cursorReply({
    id: 0,
    firstBatch: [{ _id: 1 }],
  }),
]);

const cursor = new FindCursor(
  client,
  'app.users',
  {},
  { batchSize: 25 }
);

await cursor.next();

assert.equal(client.calls[0].options.batchSize, 25);
assert.equal(client.calls[0].options.lazyDocuments, true);
```

##### **Acceptance criteria**

| Expected result                                 | Reason                                             |
| ----------------------------------------------- | -------------------------------------------------- |
| User options are preserved in execution options | `_initialize()` spreads `this.options`             |
| `lazyDocuments` is always `true`                | `_initialize()` injects it after spreading options |
The implementation constructs `execOptions` from `this.options` and adds `lazyDocuments: true` before calling `executeCommand(...)`.

---

#### **4.3 Test: `getMore` runs after the local batch is exhausted**

```js picker
const client = new MockClient([
  cursorReply({
    id: 99,
    firstBatch: [{ _id: 1 }],
  }),
  {
    ok: 1,
    cursor: {
      id: 0,
      nextBatch: [{ _id: 2 }],
    },
  },
]);

const cursor = new FindCursor(client, 'app.users', {}, { batchSize: 10 });

assert.deepEqual(await cursor.next(), { _id: 1 });
assert.deepEqual(await cursor.next(), { _id: 2 });
assert.equal(await cursor.next(), null);

assert.equal(client.calls.length, 2);
assert.deepEqual(client.calls[1].command, {
  getMore: 99,
  collection: 'users',
  batchSize: 10,
});
```

##### **Acceptance criteria**

| Expected result                       | Reason                                                   |
| ------------------------------------- | -------------------------------------------------------- |
| First call reads from `firstBatch`    | `_initialize()` stores `firstBatch` into `batch`         |
| Second document requires `getMore`    | `next()` calls `_getMore()` when local batch is empty    |
| `getMore` uses `options.batchSize`    | `_getMore()` builds <code>batchSize: this.options.batchSize &#124;&#124; 1000</code> |
| Cursor closes when returned ID is `0` | `_getMore()` marks closed when `id.toString() === '0'`   |
The `getMore` command shape and batch replacement are explicitly implemented in `_getMore()`.

---

#### **4.4 Test: `hasNext()` can perform I/O**

```js picker
const client = new MockClient([
  cursorReply({
    id: 123,
    firstBatch: [],
  }),
  {
    ok: 1,
    cursor: {
      id: 0,
      nextBatch: [{ _id: 1 }],
    },
  },
]);

const cursor = new FindCursor(client, 'app.users', {});

assert.equal(await cursor.hasNext(), true);
assert.equal(client.calls.length, 2);
assert.equal(client.calls[1].command.getMore, 123);
```

##### **Acceptance criteria**

| Expected result                                       | Reason                                                 |
| ----------------------------------------------------- | ------------------------------------------------------ |
| `hasNext()` initializes the cursor                    | it calls `_initialize()` when `executed` is false      |
| `hasNext()` may call `_getMore()`                     | if the batch is empty and cursor ID is live            |
| `hasNext()` returns true after fetched batch has docs | it checks `_batchIndex < batch.length` after `getMore` |

This test protects the important operational rule that `hasNext()` is not a local-only check.

---

#### **4.5 Test: `toArray()` consumes all remaining documents**

```js picker
const client = new MockClient([
  cursorReply({
    id: 5,
    firstBatch: [{ _id: 1 }],
  }),
  {
    ok: 1,
    cursor: {
      id: 0,
      nextBatch: [{ _id: 2 }, { _id: 3 }],
    },
  },
]);

const cursor = new FindCursor(client, 'app.users', {});

const docs = await cursor.toArray();

assert.deepEqual(docs, [{ _id: 1 }, { _id: 2 }, { _id: 3 }]);
assert.equal(await cursor.next(), null);
```

##### **Acceptance criteria**

| Expected result                 | Reason                                        |
| ------------------------------- | --------------------------------------------- |
| All remaining docs are returned | `toArray()` uses async iteration              |
| Cursor position advances        | async iteration uses `hasNext()` and `next()` |
| Later `next()` returns `null`   | cursor is exhausted after consumption         |

`toArray()` iterates over `this` and pushes each yielded document into an array; async iteration itself loops through `hasNext()` and `next()`.

---

#### **4.6 Test: `map(fn)` is lazy and single-slot**

```js picker
const client = new MockClient([
  cursorReply({
    id: 0,
    firstBatch: [{ _id: 1, email: 'a@example.com' }],
  }),
]);

const cursor = new FindCursor(client, 'app.users', {})
  .map((doc) => doc.email);

assert.equal(await cursor.next(), 'a@example.com');
```

##### **Acceptance criteria**

| Expected result                            | Reason                                         |
| ------------------------------------------ | ---------------------------------------------- |
| Transform runs during read                 | `next()` applies `_transform` before returning |
| Transform does not execute at construction | `map(fn)` only stores the function             |
| Returned value may not be a document       | `_transform` return value is returned directly |

`map(fn)` stores a single `_transform`, and `next()` returns `_transform(doc)` when it exists.

---

### **5. Lifecycle Tests**

#### **5.1 Test: `close()` sends `killCursors` for a live cursor**

```js picker
const client = new MockClient([
  cursorReply({
    id: 77,
    firstBatch: [{ _id: 1 }],
  }),
  { ok: 1 },
]);

const cursor = new FindCursor(client, 'app.users', {});

await cursor.next();
await cursor.close();

assert.equal(client.calls.length, 2);
assert.deepEqual(client.calls[1].command, {
  killCursors: 'users',
  cursors: [77],
});
```

##### **Acceptance criteria**

| Expected result                         | Reason                                               |
| --------------------------------------- | ---------------------------------------------------- |
| `close()` sets local closed state       | first line of `close()` sets `isClosed = true`       |
| Live cursor ID triggers `killCursors`   | close checks `this.id && this.id.toString() !== '0'` |
| Cleanup command targets collection name | namespace suffix becomes `killCursors` target        |

The cleanup path is best-effort: the method catches and ignores errors from the `killCursors` command.

---

#### **5.2 Test: `rewind()` resets local state only**

```js picker
const client = new MockClient([
  cursorReply({
    id: 77,
    firstBatch: [{ _id: 1 }],
  }),
  cursorReply({
    id: 0,
    firstBatch: [{ _id: 2 }],
  }),
]);

const cursor = new FindCursor(client, 'app.users', {});

assert.deepEqual(await cursor.next(), { _id: 1 });

cursor.rewind();

assert.equal(cursor.executed, false);
assert.equal(cursor.id, null);
assert.deepEqual(cursor.batch, []);
assert.equal(cursor._batchIndex, 0);

assert.deepEqual(await cursor.next(), { _id: 2 });
```

##### **Acceptance criteria**

| Expected result                        | Reason                                      |
| -------------------------------------- | ------------------------------------------- |
| `rewind()` does not call the client    | implementation mutates local fields only    |
| `executed` becomes false               | next read can initialize again              |
| Server cursor cleanup is not performed | no `killCursors` call appears in `rewind()` |

`rewind()` throws only if the cursor is already closed; otherwise it resets `executed`, `id`, `batch`, and `_batchIndex`, then returns `this`.

> **Warning**
> This test demonstrates current behavior, not recommended production usage. A previously live server cursor can be forgotten by `rewind()` without a cleanup command.

---

#### **5.3 Test: `cursor.isClosed()` runtime collision**

```js picker
const client = new MockClient([]);
const cursor = new FindCursor(client, 'app.users', {});

assert.equal(typeof cursor.isClosed, 'boolean');
```

##### **Acceptance criteria**

| Expected result                         | Reason                                         |
| --------------------------------------- | ---------------------------------------------- |
| `cursor.isClosed` is a boolean property | constructor assigns `this.isClosed = false`    |
| `cursor.isClosed()` is not reliable     | prototype method is shadowed by instance field |

The constructor assigns `this.isClosed`, and the class also defines an `isClosed()` method later, creating a field/method collision on normal instances.

---

### **6. FindCursor Command Tests**

#### **6.1 Test: modifiers land in the initial `find` command**

```js picker
const client = new MockClient([
  cursorReply({ id: 0, firstBatch: [] }),
]);

const cursor = new FindCursor(client, 'app.users', { active: true })
  .sort({ createdAt: -1 })
  .skip(10)
  .limit(5)
  .project({ email: 1 });

await cursor.hasNext();

assert.deepEqual(client.calls[0].command, {
  find: 'users',
  filter: { active: true },
  sort: { createdAt: -1 },
  skip: 10,
  limit: 5,
  projection: { email: 1 },
});
```

##### **Acceptance criteria**

| Expected result                      | Reason                                             |
| ------------------------------------ | -------------------------------------------------- |
| Find modifiers are stored separately | `FindCursor` initializes `modifiers = {}`          |
| Modifier methods are chainable       | each modifier returns `this`                       |
| Initial command spreads modifiers    | `_buildFindCommand()` includes `...this.modifiers` |

`FindCursor` defines find-only modifiers such as `limit()`, `sort()`, `skip()`, and `project()`, then `_buildFindCommand()` spreads those modifiers into the command.

---

#### **6.2 Test: raw option keys override modifier keys**

```js picker
const client = new MockClient([
  cursorReply({ id: 0, firstBatch: [] }),
]);

const cursor = new FindCursor(
  client,
  'app.users',
  {},
  { limit: 100 }
).limit(5);

await cursor.hasNext();

assert.equal(client.calls[0].command.limit, 100);
```

##### **Acceptance criteria**

| Expected result                                         | Reason                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------- |
| Constructor option wins over chain modifier on same key | `_buildFindCommand()` spreads command options after modifiers |
| Call order does not change spread order                 | builder order is fixed                                        |

The find builder returns `{ find, filter, ...this.modifiers, ...commandOptions }`, so overlapping command option keys win over modifier keys.

---

#### **6.3 Test: `count()` is separate from cursor iteration**

```js picker
const client = new MockClient([
  { ok: 1, n: 42 },
]);

const cursor = new FindCursor(
  client,
  'app.users',
  { active: true },
  { batchSize: 20 }
).skip(5).limit(10);

const n = await cursor.size();

assert.equal(n, 42);
assert.deepEqual(client.calls[0].command, {
  count: 'users',
  query: { active: true },
  batchSize: 20,
  limit: 10,
  skip: 5,
});
assert.deepEqual(client.calls[0].options, {});
```

##### **Acceptance criteria**

| Expected result                                            | Reason                                    |
| ---------------------------------------------------------- | ----------------------------------------- |
| `size()` calls `count(true)`                               | implementation returns `this.count(true)` |
| `count()` builds a standalone command                      | it does not call `_initialize()`          |
| `limit` and `skip` are included only with `applySkipLimit` | guarded in `count()`                      |
| no third execution-options object is passed                | `executeCommand(dbName, cmd)` is used     |

`FindCursor.count()` builds a `count` command directly, optionally adds `limit` and `skip`, calls `executeCommand(dbName, cmd)`, and returns `res.n`; `size()` delegates to `count(true)`.

---

### **7. AggregationCursor Command Tests**

#### **7.1 Test: aggregate command includes generated cursor batch size**

```js picker
const client = new MockClient([
  cursorReply({ id: 0, firstBatch: [] }),
]);

const pipeline = [{ $match: { status: 'paid' } }];

const cursor = new AggregationCursor(
  client,
  'app.orders',
  pipeline,
  { batchSize: 500 }
).allowDiskUse(true);

await cursor.hasNext();

assert.deepEqual(client.calls[0].command, {
  aggregate: 'orders',
  pipeline,
  cursor: { batchSize: 500 },
  batchSize: 500,
  allowDiskUse: true,
});
```

##### **Acceptance criteria**

| Expected result                                        | Reason                                           |
| ------------------------------------------------------ | ------------------------------------------------ |
| pipeline is passed through                             | `_buildAggCommand()` uses `this.pipeline`        |
| cursor batch size defaults from `cmdOptions.batchSize` | builder creates `cursor: { batchSize: ... }`     |
| `allowDiskUse()` mutates `options`                     | aggregate modifier writes `options.allowDiskUse` |
| raw options are spread into final command              | `...cmdOptions` appears after generated fields   |

The aggregate builder strips `session` and `noCursorTimeout`, then returns an aggregate command with `pipeline`, generated `cursor.batchSize`, and late-spread command options.

---

#### **7.2 Test: `noCursorTimeout` is stripped from aggregate command**

```js picker
const client = new MockClient([
  cursorReply({ id: 0, firstBatch: [] }),
]);

const cursor = new AggregationCursor(
  client,
  'app.orders',
  [],
  { noCursorTimeout: true }
);

await cursor.hasNext();

assert.equal('noCursorTimeout' in client.calls[0].command, false);
```

##### **Acceptance criteria**

| Expected result                              | Reason                                    |
| -------------------------------------------- | ----------------------------------------- |
| `noCursorTimeout` does not appear in command | `_buildAggCommand()` destructures it away |
| option is not forwarded elsewhere by builder | only `cmdOptions` are spread              |

This protects the source-visible aggregate behavior from being accidentally documented or tested as supported when it is stripped in the builder.

---

#### **7.3 Test: DB-level aggregate override still works**

```js picker
const client = new MockClient([
  cursorReply({ id: 0, firstBatch: [] }),
]);

const cursor = new AggregationCursor(
  client,
  'app.1',
  [{ $currentOp: {} }],
  { aggregate: 1 }
);

await cursor.hasNext();

assert.equal(client.calls[0].command.aggregate, 1);
```

##### **Acceptance criteria**

| Expected result                               | Reason                                                |
| --------------------------------------------- | ----------------------------------------------------- |
| `aggregate: 1` overrides namespace suffix     | `...cmdOptions` is spread after `aggregate: collName` |
| DB-level aggregate compatibility is preserved | `Db.aggregate()` relies on this pattern               |

`Db.aggregate()` constructs namespace `${databaseName}.1` and passes `{ ...options, aggregate: 1 }`, so this test protects an integration contract outside `cursor.js` itself.

---

### **8. Wrapper Integration Tests**

#### **8.1 Test: `Collection.findOne()` owns cursor cleanup**

A mock at the `Collection` level should verify that `findOne()`:

1. creates a find cursor
2. applies `limit(1)`
3. reads one document
4. closes the cursor before returning

```js picker
const client = new MockClient([
  cursorReply({
    id: 55,
    firstBatch: [{ _id: 1 }],
  }),
  { ok: 1 },
]);

const db = { client, databaseName: 'app' };
const collection = new Collection(db, 'users');

const doc = await collection.findOne({ email: 'a@example.com' });

assert.deepEqual(doc, { _id: 1 });
assert.equal(client.calls[0].command.limit, 1);
assert.equal(client.calls[1].command.killCursors, 'users');
```

##### **Acceptance criteria**

| Expected result             | Reason                        |
| --------------------------- | ----------------------------- |
| command includes `limit: 1` | `findOne()` calls `.limit(1)` |
| one document is returned    | it awaits `cursor.next()`     |
| live cursor is closed       | it awaits `cursor.close()`    |

`Collection.findOne()` is implemented through a temporary cursor that is explicitly closed before returning the result.

---

#### **8.2 Test: `Collection.chunk()` closes on early `false`**

```js picker
const client = new MockClient([
  cursorReply({
    id: 10,
    firstBatch: [{ _id: 1 }, { _id: 2 }],
  }),
  { ok: 1 },
]);

const db = { client, databaseName: 'app' };
const collection = new Collection(db, 'users');

await collection.chunk(2, async (batch) => {
  assert.deepEqual(batch, [{ _id: 1 }, { _id: 2 }]);
  return false;
});

assert.equal(client.calls.at(-1).command.killCursors, 'users');
```

##### **Acceptance criteria**

| Expected result                 | Reason                                               |
| ------------------------------- | ---------------------------------------------------- |
| helper owns cursor traversal    | `chunk()` creates `const cursor = this.find()`       |
| callback receives full batch    | it accumulates docs until `batch.length === size`    |
| returning `false` closes cursor | helper calls `await cursor.close()` before returning |

`Collection.chunk()` shows RawMongo’s internal pattern for helper-owned traversal with explicit early-stop cleanup.

---

#### **8.3 Test: `ChangeStream` wraps `AggregationCursor` and emits `close`**

```js picker
let closed = false;

const fakeCursor = {
  async close() {
    closed = true;
  },
};

const stream = Object.create(ChangeStream.prototype);
stream.isClosed = false;
stream.cursor = fakeCursor;
stream.emit = (event) => {
  if (event === 'close') stream._didEmitClose = true;
};

await stream.close();

assert.equal(stream.isClosed, true);
assert.equal(closed, true);
assert.equal(stream._didEmitClose, true);
```

##### **Acceptance criteria**

| Expected result             | Reason                                        |
| --------------------------- | --------------------------------------------- |
| stream closed state is set  | `ChangeStream.close()` sets `isClosed = true` |
| underlying cursor is closed | it awaits `this.cursor.close()` when present  |
| `close` event is emitted    | method calls `this.emit('close')`             |

`ChangeStream` is the evented wrapper layer; it delegates cursor operations to an underlying `AggregationCursor`, tracks resume tokens, and closes the underlying cursor on stream close.

---

### **9. Compatibility-Seam Tests**

#### **9.1 Expected-failing test: cursor-level `explain()`**

```js picker
const client = new MockClient([]);
const cursor = new FindCursor(client, 'app.users', {});

assert.equal(typeof cursor.explain, 'undefined');
```

##### **Why include this test**

Adjacent modules call `cursor.explain(verbosity)` from `Collection.explain().find(...)`, `Collection.explain().aggregate(...)`, and query-builder explain paths. In the reviewed `cursor.js`, no visible `explain()` method is implemented on `AbstractCursor`, `FindCursor`, or `AggregationCursor`. That makes this a compatibility seam, not a confirmed cursor API.

##### **Acceptance criteria**

| Current expectation                            | Future acceptable outcomes                                  |
| ---------------------------------------------- | ----------------------------------------------------------- |
| `cursor.explain` is absent in this snapshot    | either implement it, or change wrappers to avoid calling it |
| documentation marks it `⚠️ Needs verification` | remove warning only after source proves support             |

---

### **10. Acceptance Criteria Matrix**

#### **10.1 Required regression coverage**

| Behavior                     | Test name                                      | Must pass?                           | Source basis                                                     |
| ---------------------------- | ---------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------- |
| Lazy construction            | construction does not execute                  | ✅                                    | constructor stores state only; `next()` / `hasNext()` initialize |
| Initial find command         | find command shape                             | ✅                                    | `_buildFindCommand()`                                            |
| Initial aggregate command    | aggregate command shape                        | ✅                                    | `_buildAggCommand()`                                             |
| `lazyDocuments` forwarding   | execution options include true                 | ✅                                    | `_initialize()` / `_getMore()`                                   |
| Batch refill                 | `getMore` command shape                        | ✅                                    | `_getMore()`                                                     |
| Local transform              | `map(fn)` affects `next()`                     | ✅                                    | `map()` and `next()`                                             |
| Cursor cleanup               | `close()` sends `killCursors`                  | ✅                                    | `close()`                                                        |
| Rewind behavior              | local reset only                               | ✅                                    | `rewind()`                                                       |
| Count behavior               | `count()` separate command                     | ✅                                    | `FindCursor.count()`                                             |
| Aggregation option stripping | `noCursorTimeout` absent                       | ✅                                    | `_buildAggCommand()`                                             |
| DB-level aggregate override  | `aggregate: 1` wins                            | ✅                                    | `Db.aggregate()` + `_buildAggCommand()`                          |
| Wrapper cleanup              | `findOne()` closes                             | ✅                                    | `Collection.findOne()`                                           |
| Early-stop cleanup           | `chunk()` closes on `false`                    | ✅                                    | `Collection.chunk()`                                             |
| Evented wrapper close        | `ChangeStream.close()` closes cursor and emits | ✅                                    | `ChangeStream.close()`                                           |
| Cursor-level explain         | unresolved seam                                | ⚠️ expected unresolved until patched | collection wrapper expectation vs absent cursor method           |

---

### **11. Safe Assertions for Maintainers**

#### **11.1 Assertions that should remain true**

```js picker
assert.equal(client.calls[0].options.lazyDocuments, true);
assert.equal(cursor.objsLeftInBatch(), cursor.batch.length - cursor._batchIndex);
assert.equal(cursor.size instanceof Function, true);
```

These align with current implementation: cursor execution forces lazy document mode, `objsLeftInBatch()` is a local batch arithmetic helper, and `size()` exists on `FindCursor` as `count(true)`.

#### **11.2 Assertions that should not be written as stable guarantees**

```js picker
assert.equal(typeof cursor.isClosed, 'function');       // wrong in this snapshot
assert.equal(cursor.clone()._transform, cursor._transform); // wrong in this snapshot
assert.equal(cursor.explain instanceof Function, true); // not proven here
```

Those assertions contradict the visible implementation: `isClosed` is an instance field, clone methods do not copy `_transform`, and cursor-level `explain()` is not visibly defined in `cursor.js`.

---

### **12. Recommended Maintainer Workflow**

#### **12.1 Before changing `cursor.js`**

Run or manually verify tests for:

1. `FindCursor` command construction
2. `AggregationCursor` command construction
3. lazy `next()` initialization
4. `hasNext()` `getMore` behavior
5. `close()` cleanup
6. `count()` and `size()`
7. DB-level aggregate override
8. `ChangeStream` wrapper compatibility
9. `Collection.findOne()` and `Collection.chunk()` ownership behavior

#### **12.2 After changing `cursor.js`**

Confirm these wrapper integrations still work:

| Wrapper                  | What to verify                                                           |
| ------------------------ | ------------------------------------------------------------------------ |
| `Collection.find()`      | returns a usable `FindCursor`                                            |
| `Collection.findOne()`   | reads and closes one-result cursor                                       |
| `Collection.aggregate()` | returns a usable `AggregationCursor`                                     |
| `Db.aggregate()`         | still sends `aggregate: 1`                                               |
| `Collection.chunk()`     | closes on callback `false`                                               |
| `ChangeStream`           | delegates to underlying cursor and closes it                             |
| `Collection.explain()`   | either works or is explicitly patched away from cursor-level `explain()` |

`Collection.find()`, `findOne()`, `aggregate()`, and `watch()` are all direct wrapper paths into the cursor and change-stream layers.

---

### **13. Summary**

A small mock client is enough to verify the core behavior of `cursor.js` because the module depends on `client.executeCommand(...)` and cursor-shaped command replies, not on direct socket access.

The most valuable tests are not only happy-path iteration tests. They are tests for:

* lazy execution
* command shape
* `lazyDocuments: true`
* `getMore`
* explicit close behavior
* standalone `count()` behavior
* aggregate option stripping
* DB-level aggregate override compatibility
* wrapper-owned cleanup
* the unresolved `explain()` seam

These tests protect the behavior that RawMongo’s `Collection`, `Db`, `ChangeStream`, and helper APIs already rely on, while keeping implementation sharp edges visible instead of accidentally turning them into undocumented contracts.
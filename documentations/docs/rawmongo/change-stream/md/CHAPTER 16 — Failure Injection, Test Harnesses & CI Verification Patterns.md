# **RawMongo — driver/change_stream.js Documentation**

## **CHAPTER 16 — Failure Injection, Test Harnesses & CI Verification Patterns**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter documents how to test `ChangeStream` without guessing at MongoDB behavior or relying on a live server for every check. The module is small enough that most of its contract can be verified with fake parents, fake cursors, and fake command executors. That is useful for CI, refactors, and bug reports because the highest-risk behaviors are local and source-visible: lazy startup, parent-shape routing, event-mode auto-start, resume-token mutation, shared-cursor consumption, and explicit closure. 

The goal is not to create a new test framework. The goal is to show source-aligned test patterns that prove the module still behaves as documented when adjacent code changes.

---

# **2. What Can Be Tested Without MongoDB**

Most `ChangeStream` behavior is orchestration logic, not network logic. That means you can test a large part of the stream contract with simple JavaScript objects.

| Behavior                                              |  Requires live MongoDB? | Why                                                              |
| ----------------------------------------------------- | ----------------------: | ---------------------------------------------------------------- |
| Constructor stores `parent`, `pipeline`, `options`    |                      No | Direct instance state                                            |
| Constructor starts with `cursor = null`               |                      No | Direct instance state                                            |
| `resumeToken` seed behavior                           |                      No | Pure constructor logic                                           |
| Collection-scope routing                              |                      No | Uses duck-typed `collectionName && db`                           |
| Event auto-start on `change` listener                 |                      No | EventEmitter behavior                                            |
| `next()` updates `resumeToken` from `_id`             |                      No | Uses fake cursor result                                          |
| `close()` sets `isClosed` and emits `close`           |                      No | Pure stream lifecycle                                            |
| Actual authentication, sockets, SCRAM, OP_MSG framing | Yes / integration-level | Implemented below `MongoClient`, pool, auth, and protocol layers |

`ChangeStream` imports only `EventEmitter` directly and dynamically imports `AggregationCursor` only for db/client-shaped parents. Collection-shaped parents are especially easy to unit test because `_initCursor()` calls `parent.aggregate(...)` directly. 

---

# **3. Minimal Fake Cursor Contract**

A fake cursor only needs the methods that `ChangeStream` calls:

```js
function createFakeCursor(docs = []) {
  let index = 0;
  let closed = false;

  return {
    async hasNext() {
      return !closed && index < docs.length;
    },

    async next() {
      if (closed) return null;
      return docs[index++] || null;
    },

    async close() {
      closed = true;
    },

    get closed() {
      return closed;
    }
  };
}
```

That is enough because `ChangeStream.next()` calls `this.cursor.next()`, `ChangeStream.hasNext()` calls `this.cursor.hasNext()`, and `ChangeStream.close()` calls `this.cursor.close()` when a cursor exists. 

> **Note**
> This fake cursor is intentionally smaller than RawMongo’s real `AbstractCursor`. The real cursor owns batch state, `getMore`, lazy BSON decode, and `killCursors`; `ChangeStream` only needs the small subset above for unit-level behavior. 

---

# **4. Unit Test: Constructor Is Lazy**

```js
import assert from 'node:assert/strict';
import { ChangeStream } from './change_stream.js';

let aggregateCalled = false;

const parent = {
  collectionName: 'users',
  db: {},
  aggregate() {
    aggregateCalled = true;
    return createFakeCursor([]);
  }
};

const stream = new ChangeStream(parent, [{ $match: { operationType: 'insert' } }], {
  fullDocument: 'updateLookup',
  resumeAfter: 'seed-token'
});

assert.equal(stream.parent, parent);
assert.equal(stream.cursor, null);
assert.equal(stream.isClosed, false);
assert.equal(stream.resumeToken, 'seed-token');
assert.equal(aggregateCalled, false);
```

This test confirms the constructor does not open a cursor, call `aggregate()`, or perform network work. It only stores fields, seeds `resumeToken`, and registers the internal `newListener` hook. 

---

# **5. Unit Test: Collection Scope Builds the Expected First Stage**

```js
import assert from 'node:assert/strict';
import { ChangeStream } from './change_stream.js';

let capturedPipeline = null;
let capturedOptions = null;

const parent = {
  collectionName: 'users',
  db: {},
  aggregate(pipeline, options) {
    capturedPipeline = pipeline;
    capturedOptions = options;
    return createFakeCursor([]);
  }
};

const options = {
  fullDocument: 'updateLookup',
  resumeAfter: { token: 1 },
  batchSize: 50
};

const userPipeline = [
  { $match: { operationType: 'update' } }
];

const stream = new ChangeStream(parent, userPipeline, options);

await stream.hasNext();

assert.deepEqual(capturedPipeline[0], {
  $changeStream: {
    fullDocument: 'updateLookup',
    resumeAfter: { token: 1 }
  }
});

assert.equal(capturedPipeline[1], userPipeline[0]);
assert.equal(capturedOptions, options);
```

This proves three important behaviors at once: `$changeStream` is prepended, `resumeToken` is written as `resumeAfter`, and the original `options` object is forwarded to collection aggregation. 

> **Warning**
> This test also captures the implementation’s `startAfter` caveat. If `startAfter` is used instead of `resumeAfter`, it still seeds `resumeToken`, and `_initCursor()` still writes that value as `$changeStream.resumeAfter`. 

---

# **6. Unit Test: `next()` Mutates `resumeToken`**

```js
import assert from 'node:assert/strict';
import { ChangeStream } from './change_stream.js';

const parent = {
  collectionName: 'users',
  db: {},
  aggregate() {
    return createFakeCursor([
      { _id: 'token-1', operationType: 'insert' },
      { _id: 'token-2', operationType: 'update' }
    ]);
  }
};

const stream = new ChangeStream(parent);

const first = await stream.next();
assert.equal(first.operationType, 'insert');
assert.equal(stream.resumeToken, 'token-1');

const second = await stream.next();
assert.equal(second.operationType, 'update');
assert.equal(stream.resumeToken, 'token-2');
```

`ChangeStream` does not normalize change documents. It returns the cursor document directly and only mutates `resumeToken` when the returned document has `_id`. 

---

# **7. Unit Test: Missing `_id` Does Not Replace the Token**

```js
import assert from 'node:assert/strict';
import { ChangeStream } from './change_stream.js';

const parent = {
  collectionName: 'users',
  db: {},
  aggregate() {
    return createFakeCursor([
      { operationType: 'insert' }
    ]);
  }
};

const stream = new ChangeStream(parent, [], {
  resumeAfter: 'original-token'
});

const change = await stream.next();

assert.equal(change.operationType, 'insert');
assert.equal(stream.resumeToken, 'original-token');
```

This test protects the exact conditional in `next()`: `resumeToken` changes only when `change && change._id` is truthy. 

---

# **8. Unit Test: Event Mode Auto-Starts Only on `change`**

```js
import assert from 'node:assert/strict';
import { ChangeStream } from './change_stream.js';

let aggregateCalls = 0;

const parent = {
  collectionName: 'users',
  db: {},
  aggregate() {
    aggregateCalls++;
    return createFakeCursor([
      { _id: 'rt-1', operationType: 'insert' }
    ]);
  }
};

const stream = new ChangeStream(parent);

stream.on('error', () => {});
stream.on('close', () => {});

await new Promise((resolve) => setTimeout(resolve, 0));
assert.equal(aggregateCalls, 0);

const seen = [];
stream.on('change', (change) => {
  seen.push(change);
});

await new Promise((resolve) => setTimeout(resolve, 0));

assert.equal(aggregateCalls, 1);
assert.equal(seen.length, 1);
assert.equal(seen[0]._id, 'rt-1');
```

The constructor’s `newListener` hook checks specifically for `event === 'change'`. Registering only `error` or `close` listeners does not initialize the stream. 

---

# **9. Unit Test: Event-Loop Errors Emit `error` While Open**

```js
import assert from 'node:assert/strict';
import { ChangeStream } from './change_stream.js';

const expected = new Error('cursor read failed');

const parent = {
  collectionName: 'users',
  db: {},
  aggregate() {
    return {
      async hasNext() {
        return true;
      },
      async next() {
        throw expected;
      },
      async close() {}
    };
  }
};

const stream = new ChangeStream(parent);

const errors = [];
stream.on('error', (err) => errors.push(err));

stream.on('change', () => {});

await new Promise((resolve) => setTimeout(resolve, 0));

assert.equal(errors.length, 1);
assert.equal(errors[0], expected);
```

`_streamEvents()` wraps its loop in `try/catch` and emits `error` while `isClosed` is still false. That makes runtime loop failures observable through the stream event contract. 

> **Warning**
> This test covers failures inside `_streamEvents()`. It does not prove that failures during `_initCursor()` are converted into `error` events, because the constructor’s auto-start chain does not attach a `.catch(...)` around `_initCursor().then(...)`. 

---

# **10. Unit Test: `close()` Before Startup**

```js
import assert from 'node:assert/strict';
import { ChangeStream } from './change_stream.js';

const parent = {
  collectionName: 'users',
  db: {},
  aggregate() {
    throw new Error('aggregate should not be called');
  }
};

const stream = new ChangeStream(parent);

let closed = false;
stream.on('close', () => {
  closed = true;
});

await stream.close();

assert.equal(stream.isClosed, true);
assert.equal(stream.cursor, null);
assert.equal(closed, true);
```

This confirms that `close()` is valid even before lazy initialization. It sets `isClosed = true`, skips cursor cleanup because no cursor exists, and emits `close`. 

---

# **11. Unit Test: `close()` Delegates to Cursor Cleanup**

```js
import assert from 'node:assert/strict';
import { ChangeStream } from './change_stream.js';

const fakeCursor = createFakeCursor([]);

const parent = {
  collectionName: 'users',
  db: {},
  aggregate() {
    return fakeCursor;
  }
};

const stream = new ChangeStream(parent);

await stream.hasNext();
assert.equal(fakeCursor.closed, false);

await stream.close();

assert.equal(stream.isClosed, true);
assert.equal(fakeCursor.closed, true);
```

The real cursor’s close path also sends `killCursors` when it owns a live server cursor id and ignores cleanup errors. This unit test only verifies that `ChangeStream` delegates to `cursor.close()`; transport-level cleanup belongs to `AbstractCursor`.  

---

# **12. Unit Test: Exhaustion Is Not Stream Closure**

```js
import assert from 'node:assert/strict';
import { ChangeStream } from './change_stream.js';

const parent = {
  collectionName: 'users',
  db: {},
  aggregate() {
    return createFakeCursor([
      { _id: 'once', operationType: 'insert' }
    ]);
  }
};

const stream = new ChangeStream(parent);

assert.equal(await stream.hasNext(), true);
await stream.next();
assert.equal(await stream.hasNext(), false);

assert.equal(stream.isClosed, false);

await stream.close();
assert.equal(stream.isClosed, true);
```

The stream’s `isClosed` flag belongs to `ChangeStream.close()`. Cursor exhaustion may stop iteration, but it does not automatically emit `close` or mark the stream explicitly closed.  

---

# **13. Integration Test: Connected Client Requirement**

A real integration test should verify that consumption fails when no pool exists. That behavior is owned by `MongoClient.executeCommand(...)`, not by `ChangeStream` itself.

```js
import assert from 'node:assert/strict';
import { MongoClient } from './mongo_client.js';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');
const stream = client.db('app').collection('users').watch();

await assert.rejects(
  () => stream.hasNext(),
  /Client must be connected before running operations/
);
```

`ChangeStream` is lazy, so constructing the stream can succeed before connection. The failure appears only when cursor initialization reaches command execution and `MongoClient.executeCommand(...)` sees that `this.s.pool` is missing.  

---

# **14. Integration Test: Session Metadata Injection**

Session forwarding is best tested below `ChangeStream`, at the command-execution boundary. `ChangeStream` stores and forwards `options`; `AggregationCursor` strips `session` out of the aggregate command body; `MongoClient.executeCommand(...)` injects `lsid` and transaction fields into the final command when a session is present.   

A focused fake-client test can verify the final command shape:

```js
import assert from 'node:assert/strict';
import { MongoClient } from './mongo_client.js';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

let capturedCommand = null;

client.s.pool = {
  async acquire() {
    return {
      async command(command) {
        capturedCommand = command;
        return { ok: 1 };
      }
    };
  },
  release() {}
};

const session = client.startSession();
session.startTransaction();

await client.executeCommand('app', { ping: 1 }, { session });

assert.equal(capturedCommand.$db, 'app');
assert.deepEqual(capturedCommand.lsid, { id: session.id });
assert.equal(String(capturedCommand.txnNumber), String(session.txnNumber));
assert.equal(capturedCommand.autocommit, false);
assert.equal(capturedCommand.startTransaction, true);
```

This test is intentionally about `MongoClient.executeCommand(...)`, because that is where session and transaction fields are actually injected. `ChangeStream` does not own transaction lifecycle.  

---

# **15. Integration Test: Package Root Export Surface**

```js
import assert from 'node:assert/strict';
import * as RawMongo from './index.js';

assert.equal('MongoClient' in RawMongo, true);
assert.equal('Db' in RawMongo, true);
assert.equal('Collection' in RawMongo, true);
assert.equal('ChangeStream' in RawMongo, false);
```

The package root exports the surrounding driver, ORM, tooling, BSON types, and `GridFSBucket`, but it does not export `ChangeStream` in this snapshot. This test protects the documented acquisition pattern: get streams through `.watch(...)` surfaces unless importing the file directly. 

---

# **16. CI Checklist**

Use this checklist when a change touches `change_stream.js`, `cursor.js`, `mongo_client.js`, `collection.js`, `db.js`, `model.js`, or service-provider wiring.

| Check                | What to verify                                                                               |   |            |   |                               |
| -------------------- | -------------------------------------------------------------------------------------------- | - | ---------- | - | ----------------------------- |
| Constructor laziness | No aggregate call or cursor creation at construction time                                    |   |            |   |                               |
| Scope routing        | Collection/db/client-shaped parents still choose the expected branch                         |   |            |   |                               |
| Pipeline injection   | `$changeStream` is prepended and user stages remain after it                                 |   |            |   |                               |
| Resume seed          | `resumeAfter                                                                                 |   | startAfter |   | null`still seeds`resumeToken` |
| Resume mutation      | `next()` updates `resumeToken` only from returned `change._id`                               |   |            |   |                               |
| Event startup        | First `change` listener still starts event mode                                              |   |            |   |                               |
| Error surface        | `_streamEvents()` still emits `error` while open                                             |   |            |   |                               |
| Explicit close       | `close()` sets `isClosed`, closes cursor if present, emits `close`                           |   |            |   |                               |
| Cursor integration   | Aggregate/getMore still use batch defaults and lazy document mode                            |   |            |   |                               |
| Client integration   | `executeCommand()` still injects `$db`, sessions, and transaction fields                     |   |            |   |                               |
| Package root         | Any addition or removal of root exports is intentional and documented                        |   |            |   |                               |
| Observer boundary    | `change_stream.js` still does not silently depend on the global `observer` unless documented |   |            |   |                               |

This matrix matches the current source seams. `ChangeStream` owns stream orchestration; `AbstractCursor` / `AggregationCursor` own command and batch behavior; `MongoClient` owns connection and session command injection; `observer` exists but is not used by this module.    

---

# **17. Recommended Test Layering**

| Test layer                 | Use it for                                                                 | Avoid using it for                       |
| -------------------------- | -------------------------------------------------------------------------- | ---------------------------------------- |
| Pure unit tests            | Constructor state, fake collection scope, fake cursor behavior, event mode | Socket/auth/protocol behavior            |
| Cursor integration tests   | Aggregate command shape, batch handling, lazy BSON decode, `killCursors`   | ORM acquisition details                  |
| Client integration tests   | Connected-pool requirement, `$db`, session/transaction injection           | Stream event-loop details                |
| ORM/factory/provider tests | `Model.watch`, `Mongo.collection(...).watch`, manager-based acquisition    | Low-level cursor internals               |
| Live MongoDB tests         | Server privileges, real change-stream behavior, real resume token validity | Fast CI checks that do not need a server |

This layering keeps tests stable. Unit tests should lock down the stream contract; integration tests should validate the lower layers that `ChangeStream` delegates to.      

---

# **18. Summary**

`ChangeStream` is highly testable because its responsibilities are narrow. Most of its contract can be verified with fake parents and fake cursors: lazy initialization, event startup, resume-token mutation, explicit closure, and collection-scope forwarding. The behaviors that require deeper integration tests belong to adjacent layers: cursor command construction, lazy BSON decode, session injection, pool connectivity, authentication, and provider-managed connection timing. Keeping those test layers separate makes RawMongo easier to refactor without weakening the public change-stream contract.     

Reply: “Begin Chapter 17” to continue.

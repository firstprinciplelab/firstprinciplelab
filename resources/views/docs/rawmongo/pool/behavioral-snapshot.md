---
title: Behavioral Snapshot
description: CHAPTER 8 — Behavioral Snapshot Tests and Patch Acceptance Gates
section: rawmongo-pool
docPath: rawmongo/pool/behavioral-snapshot
category: Behavioral Snapshot
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter turns the current `pool.js` implementation into a maintainer-grade verification plan. The goal is not “generic driver testing.” The goal is to preserve, or intentionally change with full awareness, the behaviors that are spread across `pool.js`, `mongo_client.js`, `cursor.js`, `collection.js`, `protocol.js`, and `auth.js`: untracked warm-up in `connect()`, tracked LIFO borrowing in `acquire()`, release/close bookkeeping, `$db` and session injection above the pool, cursor-side `lazyDocuments`, eager materialization on non-lazy paths, and the request-id generation rules shared between `Connection.command()` and `WireProtocol.encode()`.      

> **Note**
> This chapter is a **behavioral snapshot**. Some items below are current quirks, not ideal public guarantees. If you intentionally change one of them, update the implementation notes and earlier chapters at the same time.

---

### **1. Behavioral Snapshot Inventory**

The following behaviors are the ones most likely to break adjacent modules or low-level callers if they change unexpectedly. They come directly from the current source.     

| Area                     | Current behavior                                                                                                                                  | Why it matters                                                         |      |                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---- | -------------------------------------------------- |
| Pool warm-up             | `connect()` creates `minPoolSize` ready connections but does not add them to `available` or `inUse`                                               | Startup and shutdown do not behave like a fully tracked prefilled pool |      |                                                    |
| Borrowing                | `acquire()` reuses `available.pop()` first, then creates tracked connections until `inUse.size < maxPoolSize`, then polls for up to 5 seconds     | LIFO reuse and wait-queue timeout are real caller-visible behavior     |      |                                                    |
| Release                  | `release(conn)` only removes from `inUse` and pushes back to `available` if the connection is live and the pool is still open                     | No duplicate-release guard, no ownership validation                    |      |                                                    |
| Close                    | `close()` destroys only tracked `available` and `inUse` connections, then clears both collections                                                 | Untracked warm-created connections are outside this bookkeeping        |      |                                                    |
| Handshake                | New connections always run `hello`, update `_maxMessageSizeBytes` from the reply when present, and then run SCRAM-SHA-256 if `auth` exists        | Readiness means more than “socket connected”                           |      |                                                    |
| Driver execution         | `MongoClient.executeCommand()` injects `$db`, `lsid`, `txnNumber`, `autocommit`, and first-command `startTransaction`, then releases in `finally` | Session and transaction semantics live above the pool                  |      |                                                    |
| Cursor path              | Cursors call `executeCommand(..., { ...options, lazyDocuments: true })`                                                                           | Lazy batch decoding depends on this exact flag path                    |      |                                                    |
| Non-lazy replies         | `Connection._drainIncoming()` calls `protocol.materializeCursorBatches(msg)` unless `lazyDocuments === true`                                      | Ordinary commands and cursor commands intentionally diverge            |      |                                                    |
| Insert helper forwarding | `Collection.insertMany()` passes `{ documents, identifier }` as execution options and does not forward the caller’s session option in that path   | This is a current helper-level behavior snapshot, not a pool feature   |      |                                                    |
| Request ids              | `nextRequestId()` wraps with `& 0x7fffffff`, and both `Connection.command()` and `WireProtocol.encode()` use `options.requestId                   |                                                                        | ...` | The explicit `0` request-id edge is real in source |

---

### **2. Validation Tiers**

A change to `pool.js` usually needs more than one test style.

| Tier                    | Uses real MongoDB? | Best for                                                                              | Examples                                       |
| ----------------------- | ------------------ | ------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Source-only             | No                 | protocol math, request-id behavior, pure helper semantics                             | `WireProtocol` request-id wrap checks          |
| Driver-level with fakes | No                 | `$db` injection, session forwarding, cursor `lazyDocuments`, helper option forwarding | fake pool, fake connection, fake client        |
| Live integration        | Yes                | socket lifecycle, handshake/auth, wait queue timeout, ready connections               | `ConnectionPool.acquire()`, `ping`, auth smoke |

> **Tip**
> Run the fastest tests first. Source-only and fake-client checks catch most accidental refactors before you need a live MongoDB server.

---

### **3. Copy/Paste Verification Harnesses**

#### **3.1 Live integration — warm-up vs tracked acquire**

This confirms the current warm-up caveat and the tracked acquire/release path.

```js picker
import assert from 'node:assert/strict';
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  minPoolSize: 1,
  maxPoolSize: 2
});

await pool.connect();

// Current snapshot: warm-created connections are not added to pool bookkeeping.
assert.equal(pool.available.length, 0);
assert.equal(pool.inUse.size, 0);

const conn = await pool.acquire();
assert.equal(conn.isReady, true);
assert.equal(pool.inUse.size, 1);

pool.release(conn);
assert.equal(pool.available.length, 1);
assert.equal(pool.inUse.size, 0);

await pool.close();
assert.equal(pool.closed, true);
assert.equal(pool.available.length, 0);
assert.equal(pool.inUse.size, 0);
```

Use this after touching `connect()`, `_createConnection()`, `acquire()`, `release()`, or `close()`. The expected results come from the current tracking rules in `pool.js`.  

---

#### **3.2 Live integration — wait queue timeout snapshot**

This confirms the current saturation behavior: one tracked connection held, second borrower waits, then rejects after 5 seconds.

```js picker
import assert from 'node:assert/strict';
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  maxPoolSize: 1
});

const conn1 = await pool.acquire();

try {
  await assert.rejects(
    pool.acquire(),
    /Connection pool wait queue timeout/
  );
} finally {
  if (!conn1.isDestroyed) pool.release(conn1);
  await pool.close();
}
```

This is the current behavior because `acquire()` polls every 10 ms and rejects after 5000 ms when no tracked connection becomes available. 

---

#### **3.3 Driver-level fake — `$db` and transaction fields are injected above the pool**

This test does not need a server. It verifies the higher-layer contract that `MongoClient.executeCommand()` is the place where `$db`, session, and transaction fields are added before the command reaches `conn.command(...)`.

```js picker
import assert from 'node:assert/strict';
import { MongoClient } from '#rawmongo';

const seen = {};

const fakeConn = {
  async command(doc, options) {
    seen.doc = doc;
    seen.options = options;
    return { ok: 1 };
  }
};

const fakePool = {
  async acquire() {
    return fakeConn;
  },
  release(conn) {
    seen.released = conn === fakeConn;
  }
};

const client = new MongoClient('mongodb://unused');
client.s.pool = fakePool;

const session = client.startSession();
session.startTransaction();

await client.executeCommand('app', { ping: 1 }, { session });

assert.equal(seen.doc.$db, 'app');
assert.ok(seen.doc.lsid);
assert.ok(seen.doc.txnNumber);
assert.equal(seen.doc.autocommit, false);
assert.equal(seen.doc.startTransaction, true);
assert.equal(seen.released, true);
```

This is the most direct regression check for command shaping above the pool. `pool.js` itself does not add these fields. `MongoClient.executeCommand()` does.  

---

#### **3.4 Driver-level fake — cursor initialization must force `lazyDocuments: true`**

This verifies the contract between `cursor.js` and `pool.js`.

```js picker
import assert from 'node:assert/strict';
import { FindCursor } from './src/rawmongo/driver/cursor.js';

const calls = [];

const fakeClient = {
  async executeCommand(dbName, cmd, options) {
    calls.push({ dbName, cmd, options });
    return {
      ok: 1,
      cursor: {
        id: 0,
        firstBatch: []
      }
    };
  }
};

const cursor = new FindCursor(fakeClient, 'app.users', {}, { batchSize: 10 });
const doc = await cursor.next();

assert.equal(doc, null);
assert.equal(calls.length, 1);
assert.equal(calls[0].dbName, 'app');
assert.equal(calls[0].cmd.find, 'users');
assert.equal(calls[0].options.lazyDocuments, true);
```

This matters because the pool’s default reply path eagerly materializes cursor batches, but cursor initialization and `getMore` explicitly request lazy decoding so `cursor.next()` can deserialize each document on demand.  

---

#### **3.5 Driver-level fake — `Collection.insertMany()` option-forwarding snapshot**

This is a current helper-behavior test, not a recommendation. It captures what the code does today.

```js picker
import assert from 'node:assert/strict';
import { Collection } from '#rawmongo';

const calls = [];

const fakeClient = {
  async executeCommand(dbName, cmd, options) {
    calls.push({ dbName, cmd, options });
    return { ok: 1, n: 1 };
  }
};

const fakeDb = {
  client: fakeClient,
  databaseName: 'app'
};

const coll = new Collection(fakeDb, 'users');

await coll.insertMany(
  [{ name: 'Ada' }],
  {
    ordered: false,
    session: { currentBehaviorOnly: true }
  }
);

assert.equal(calls.length, 1);
assert.equal(calls[0].dbName, 'app');
assert.equal(calls[0].cmd.insert, 'users');
assert.equal(calls[0].cmd.ordered, false);
assert.equal(calls[0].options.identifier, 'documents');
assert.equal(Array.isArray(calls[0].options.documents), true);
assert.ok(calls[0].options.documents[0]._id);
assert.equal('session' in calls[0].options, false);
```

Why keep this test around: `Collection.execute()` forwards execution options, but `insertMany()` currently builds its own execute-options object containing only `documents` and `identifier`. If that changes, it is a real behavioral change above the pool. 

---

#### **3.6 Source-only — request-id wrap and explicit `0` edge**

This is the cleanest white-box regression detector for the request-id edge shared by `pool.js` and `protocol.js`.

```js picker
import assert from 'node:assert/strict';
import { WireProtocol } from '#rawmongoo';

const protocol = new WireProtocol();

// Force the counter to the wrap boundary.
protocol.requestCounter = 0x7ffffffe;

assert.equal(protocol.nextRequestId(), 0x7fffffff);
assert.equal(protocol.nextRequestId(), 0);

// Current snapshot: explicit requestId: 0 is treated as falsy by encode().
const encoded = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 0 }
);

const headerRequestId = encoded.readInt32LE(4);
assert.notEqual(headerRequestId, 0);
```

This matters because `Connection.command()` also uses `options.requestId || protocol.nextRequestId()` before storing the pending request. If the pool stores a pending entry under `0` but the encoded header uses a different request id, reply correlation can desynchronize at wrap time.  

---

#### **3.7 Live integration — authenticated connection smoke**

Run this when you change handshake, auth forwarding, or startup sequencing.

```js picker
import assert from 'node:assert/strict';
import { ConnectionPool } from '#rawmongo';

if (!process.env.MONGO_USER || !process.env.MONGO_PASS) {
  throw new Error('Set MONGO_USER and MONGO_PASS first.');
}

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  auth: {
    username: process.env.MONGO_USER,
    password: process.env.MONGO_PASS
  },
  authSource: 'admin'
});

const conn = await pool.acquire();

try {
  const reply = await conn.command({ ping: 1, $db: 'admin' });
  assert.equal(reply.ok, 1);
} finally {
  if (!conn.isDestroyed) pool.release(conn);
  await pool.close();
}
```

Negative testing belongs here too. An invalid-credentials run should reject through the SCRAM path defined in `auth.js`, not by silently marking the connection ready.   

---

### **4. Patch Acceptance Gates**

Use this table after any non-trivial change.

| If you changed…                                                            | Minimum tests to rerun                                     | Why                                                                          |
| -------------------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `connect()`, `_createConnection()`, `acquire()`, `release()`, or `close()` | 3.1 and 3.2                                                | These are the lifecycle and wait-queue contracts                             |
| handshake or auth flow                                                     | 3.1 and 3.7                                                | New connections must still become ready only after `hello` and optional auth |
| request-id generation or command send path                                 | 3.6 plus a live `ping`                                     | Pending-request correlation depends on request-id consistency                |
| `_drainIncoming()`, `readBytes()`, or `protocol.decodeFromReader()`        | 3.4 plus a real `find()`/cursor smoke test                 | Cursor lazy decoding is the most sensitive consumer                          |
| eager/lazy materialization rules                                           | 3.4 and a non-cursor command path returning a cursor field | `lazyDocuments` is a cross-module contract                                   |
| `MongoClient.executeCommand()` or session code                             | 3.3                                                        | `$db`, `lsid`, and transaction fields are shaped there                       |
| collection helper forwarding                                               | 3.5                                                        | Helper-level option-shaping bugs show up above the pool                      |
| event behavior                                                             | 3.1 plus direct connection listeners                       | Connection `'error'`/`'close'` and pool cleanup are linked                   |

> **Warning**
> A green live `ping` alone is not enough. `pool.js` can look healthy on a trivial command while still breaking cursor laziness, session injection, helper option forwarding, or request-id edge behavior.

---

### **5. What Not to Freeze Accidentally**

Some current behaviors are real, but not obviously desirable. Test them as **snapshots**, not as permanent public guarantees.

| Snapshot behavior                                                                                               | Treat as                |
| --------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `connect()` warming without tracking                                                                            | implementation quirk    |
| pool-level listeners attached by `MongoClient.connect()` while `pool.js` itself does not emit pool-level events | implementation mismatch |
| `insertMany()` dropping caller execution options other than its own document-sequence options                   | helper-level quirk      |
| explicit request id `0` falling through truthy/falsy checks                                                     | protocol edge           |

If you fix any of these intentionally, update the tests to the new expected behavior and document the change as a real compatibility shift.

---

### **6. Maintainer Rule of Thumb**

A safe `pool.js` refactor preserves three things at once:

1. **socket readiness semantics** — new connections must still mean connected + handshaken + optionally authenticated,
2. **driver shaping semantics** — `$db`, sessions, transactions, and cursor laziness must still come from the same layers,
3. **reply-correlation semantics** — request ids, pending maps, and decode/materialization order must still agree.

That is the boundary between “the pool still works” and “the stack above it still works.”




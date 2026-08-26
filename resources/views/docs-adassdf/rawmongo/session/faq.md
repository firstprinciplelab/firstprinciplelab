---
title: FAQ and Reference Appendix
description: CHAPTER 7 — FAQ and Reference Appendix
section: rawmongo-session
docPath: rawmongo/session
category: FAQ and Reference Appendix
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---


*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. What this chapter closes**

This chapter completes the two remaining required areas for `src/rawmongo/driver/session.js`:

* a direct **FAQ** for common integration and behavior questions,
* a compact **reference appendix** you can keep open while working.

The main theme remains the same as earlier chapters:

> **`ClientSession` is a small local state object.**
> Its real effect depends on whether adjacent driver paths preserve `options.session` until `MongoClient.executeCommand(...)`.

---

### **2. FAQ**

#### **Q1. Should application code call `new ClientSession(client, options)` directly?**

Use `client.startSession(options)` as the normal entry point.

That path is explicitly implemented in `MongoClient` and returns a `ClientSession` instance. Direct construction is possible because the class is exported from `session.js`, but the package root does not prove a top-level `ClientSession` re-export. In normal application code, `client.startSession()` is the clear and intended entry path.

```js picker
const session = client.startSession();
```

---

#### **Q2. Does `startTransaction()` actually contact MongoDB?**

No.

`startTransaction()` only changes local state:

* `inTransaction = true`
* `isStartingTransaction = true`
* `txnNumber++`
* `txnOptions = options`

The transaction becomes visible on the wire only when a later command is executed through a session-preserving path.

> **Tip**
> If you need to prove that a transaction actually started on the command path, inspect `session.isStartingTransaction`. After the first session-safe transactional command, it should become `false`.

---

#### **Q3. What actually causes `lsid`, `txnNumber`, and `startTransaction` to be attached?**

`MongoClient.executeCommand(dbName, command, options)` is the injection point.

That method:

1. copies the command and adds `$db`,
2. checks `options.session`,
3. injects `lsid`,
4. injects transaction fields when `session.inTransaction` is `true`,
5. injects `startTransaction: true` once, then clears `session.isStartingTransaction`.

That means the session object itself is only half of the feature. The other half is using an API path that preserves `options.session`.

---

#### **Q4. Which APIs are the safest choices when `{ session }` must be preserved?**

The safest proven paths in this codebase are:

| Use case               | Preferred path                                                   |
| ---------------------- | ---------------------------------------------------------------- |
| raw database command   | `db.command(command, { session })`                               |
| raw admin command      | `db.admin().command(command, { session })`                       |
| raw collection command | `collection.execute(command, { session })`                       |
| cursor-backed reads    | `find(...)`, `findOne(...)`, `aggregate(...)` with `{ session }` |
| change streams         | `watch(..., { session })`                                        |
| DB-level aggregation   | `db.aggregate(..., { session })`                                 |

These paths preserve execution options in a way that allows `MongoClient.executeCommand(...)` to see `options.session`.

---

#### **Q5. Are `insertOne()`, `updateOne()`, `deleteOne()`, `countDocuments()`, and `findOneAndUpdate()` safe inside transactions in this RawMongo implementation?**

Not reliably.

In the current source, several convenience helpers flatten, reshape, or drop execution options before the final command dispatch. That means `{ session }` may not survive to the session injection point.

For transaction-critical work, prefer:

```js picker
await collection.execute(command, { session });
```

or:

```js picker
await db.command(command, { session });
```

> **Warning**
> This is one of the most important practical constraints of the current implementation.

---

#### **Q6. Does `withTransaction()` retry transient failures automatically?**

No.

`withTransaction(fn, options)` is a thin helper that:

1. starts a transaction,
2. runs `await fn(session)`,
3. commits on success,
4. aborts on callback failure,
5. rethrows the original callback error.

It does not implement retry loops, error-label handling, or transient-failure recovery.

---

#### **Q7. Do `session.options` and `session.txnOptions` actively configure command behavior?**

They are stored, but not proven to be automatically applied by this module.

* `session.options` is assigned in the constructor.
* `session.txnOptions` is assigned by `startTransaction(options)`.

The `session.js` file does not validate or interpret named keys from either object, and the shown `MongoClient.executeCommand(...)` code does not automatically merge `txnOptions` into outgoing commands.

> **Note**
> In this module, these objects behave more like retained metadata than an enforced configuration layer.

---

#### **Q8. Does `endSession()` need `await`? Does it abort an open transaction?**

`endSession()` is **not awaitable** and does **not** abort an open transaction.

It:

* returns `undefined`,
* sets `hasEnded = true`,
* dispatches `endSessions` in a fire-and-forget way,
* swallows any resulting error.

If a transaction is still active, `endSession()` does not automatically call `abortTransaction()` first.

The safer order is:

1. close cursors or streams,
2. commit or abort the transaction,
3. call `endSession()`,
4. close the client last.

---

#### **Q9. Can I reuse a session after `endSession()`?**

Treat ended sessions as dead.

The local guard is incomplete: `startTransaction()` checks `hasEnded`, but other command paths do not universally reject an ended session object. So while the code does not fully prevent later reuse everywhere, application code should not pass an ended session again.

Create a fresh session instead:

```js picker
const session = client.startSession();
```

---

#### **Q10. Are `clusterTime` and `operationTime` maintained automatically?**

Not by the code shown for this module and its adjacent driver paths.

`ClientSession` exposes:

* `advanceClusterTime(clusterTime)`
* `advanceOperationTime(operationTime)`

Those methods update local fields if the incoming values are newer. But the provided source does not show automatic advancement from server replies or automatic inclusion in later outgoing commands.

⚠️ **Needs verification against broader runtime behavior** if external code outside the shown files mutates those fields.

---

#### **Q11. Can the same `ClientSession` be shared across overlapping concurrent operations?**

The source does not provide concurrency guards.

A single session object holds mutable shared fields such as:

* `inTransaction`
* `isStartingTransaction`
* `txnNumber`
* `hasEnded`

So overlapping use is technically possible in JavaScript, but the module does not serialize access or protect those fields from races. Sequential use is much easier to reason about. Concurrent reuse should be treated as risky unless you have tightly controlled command ordering.

> **Warning**
> This is especially important once a transaction is active, because first-command behavior depends on a shared mutable flag.

---

#### **Q12. Is the exact transaction wire behavior guaranteed MongoDB-compatible by the source alone?**

Not completely.

✅ **Confirmed by source**:

* the implementation intends logical sessions and transaction metadata,
* `executeCommand(...)` injects `lsid`, `txnNumber`, `autocommit: false`, and first-command `startTransaction: true`.

⚠️ **Needs verification**:

* the exact nested `lsid` structure produced by the current code,
* whether stored `txnOptions` are sufficient for the deployment you target,
* server compatibility expectations beyond what the source itself proves.

That does not make the feature unusable. It means the source proves intent and local mechanics, while exact server-side compatibility still depends on live integration testing.

---

### **3. Reference appendix**

#### **3.1 One-screen API cheat sheet**

| Surface                                       | Kind         |     Network I/O | Returns         | Notes                                       |
| --------------------------------------------- | ------------ | --------------: | --------------- | ------------------------------------------- |
| `client.startSession(options)`                | factory      |              No | `ClientSession` | preferred entry point                       |
| `new ClientSession(client, options)`          | constructor  |              No | `ClientSession` | direct file export, not package-root export |
| `session.startTransaction(options)`           | method       |              No | `undefined`     | local state only                            |
| `session.commitTransaction()`                 | async method |             Yes | `Promise<void>` | clears local transaction flags in `finally` |
| `session.abortTransaction()`                  | async method |             Yes | `Promise<void>` | swallows abort-command errors               |
| `session.withTransaction(fn, options)`        | async method |         Depends | `Promise<any>`  | no retry loop                               |
| `session.endSession()`                        | method       | fire-and-forget | `undefined`     | idempotent; not awaitable                   |
| `session.advanceClusterTime(clusterTime)`     | method       |              No | `undefined`     | local state only                            |
| `session.advanceOperationTime(operationTime)` | method       |              No | `undefined`     | local state only                            |

---

#### **3.2 Session state field reference**

| Field                   | Type         |                 Initial value | Purpose                            | Publicly writable? |
| ----------------------- | ------------ | ----------------------------: | ---------------------------------- | ------------------ |
| `client`                | object       |                  required arg | owning `MongoClient`               | technically yes    |
| `options`               | object       |                          `{}` | retained constructor options       | technically yes    |
| `id`                    | object       |     `{ id: new BSON.UUID() }` | logical session identifier wrapper | technically yes    |
| `inTransaction`         | boolean      |                       `false` | active transaction flag            | technically yes    |
| `txnNumber`             | number       |                           `0` | transaction counter                | technically yes    |
| `isStartingTransaction` | boolean      |                       `false` | one-shot first-command marker      | technically yes    |
| `hasEnded`              | boolean      |                       `false` | local ended-state marker           | technically yes    |
| `clusterTime`           | any / object |                        `null` | latest known cluster time          | technically yes    |
| `operationTime`         | any          |                        `null` | latest known operation time        | technically yes    |
| `txnOptions`            | object       | unset until first transaction | retained transaction options       | technically yes    |

> **Warning**
> These fields are plain JavaScript properties, but direct mutation should be treated as internal-state editing, not as a stable supported configuration API.

---

#### **3.3 Outgoing command mutation reference**

When a command reaches `MongoClient.executeCommand(dbName, command, options)`, the client builds the final command like this:

##### **Always added**

| Field         | Meaning              |
| ------------- | -------------------- |
| `$db: dbName` | target database name |

##### **Added when `options.session` is truthy**

| Field  | Meaning                            |
| ------ | ---------------------------------- |
| `lsid` | logical session identifier payload |

##### **Added when `options.session.inTransaction` is `true`**

| Field               | Meaning                                    |
| ------------------- | ------------------------------------------ |
| `txnNumber`         | BSON `Long` version of `session.txnNumber` |
| `autocommit: false` | transaction command marker                 |

##### **Added only for the first in-transaction command**

| Field                    | Meaning                       |
| ------------------------ | ----------------------------- |
| `startTransaction: true` | one-shot first-command marker |

##### **Special suppression**

| Pattern                  | Meaning                                  |
| ------------------------ | ---------------------------------------- |
| `options.session = null` | intentionally disables session injection |

---

#### **3.4 Lifecycle cheat sheet**

```text picker
client.startSession()
  ↓
fresh session
  ↓
session.startTransaction()
  ↓
local flags set, no I/O yet
  ↓
first session-safe command
  ↓
lsid + txnNumber + autocommit:false + startTransaction:true
  ↓
later session-safe commands
  ↓
lsid + txnNumber + autocommit:false
  ↓
commitTransaction() or abortTransaction()
  ↓
local transaction flags cleared
  ↓
endSession()
  ↓
hasEnded = true, endSessions fire-and-forget
```

---

#### **3.5 Session-safe integration map**

These are the safest proven integration points for `ClientSession`.

| API                                                                                   | Session support status | Why                                           |
| ------------------------------------------------------------------------------------- | ---------------------- | --------------------------------------------- |
| `client.startSession(options)`                                                        | ✅                      | creates the session                           |
| `db.command(command, { session })`                                                    | ✅                      | preserves execution options                   |
| `db.executeDbAdminCommand(command, { session })`                                      | ✅                      | preserves execution options                   |
| `db.admin().command(command, { session })`                                            | ✅                      | preserves execution options                   |
| `collection.execute(command, { session })`                                            | ✅                      | preserves execution options                   |
| `collection.find(filter, { session })`                                                | ✅                      | cursor forwards execution options             |
| `collection.findOne(filter, { session })`                                             | ✅                      | built on `find(...)`                          |
| `collection.aggregate(pipeline, { session })`                                         | ✅                      | aggregation cursor forwards execution options |
| `db.aggregate(pipeline, { session })`                                                 | ✅                      | aggregation cursor forwards execution options |
| `collection.watch(pipeline, { session })`                                             | ✅                      | built on aggregation/change-stream path       |
| `db.watch(pipeline, { session })`                                                     | ✅                      | built on aggregation/change-stream path       |
| `client.watch(pipeline, { session })`                                                 | ✅                      | built on aggregation/change-stream path       |
| `findById`, `findBy`, `findByEmail`, `findByUsername`, `findAllBy` with `{ session }` | ✅                      | derived from session-safe read paths          |

---

#### **3.6 Session-risky or session-losing helpers**

These helpers are convenient, but they are not the safest paths for transaction-critical session work in the current implementation.

| API                                                                                     | Status     | Main issue                                                              |
| --------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------- |
| `insertOne()` / `insertMany()`                                                          | ❌ risky    | execution options are replaced with internal insert payload options     |
| `updateOne()` / `updateMany()` / `replaceOne()`                                         | ❌ risky    | command dispatch loses separate execution options                       |
| `deleteOne()` / `deleteMany()` / `remove()`                                             | ❌ risky    | command dispatch loses separate execution options                       |
| `bulkWrite()`                                                                           | ❌ risky    | delegates through helpers that do not preserve session cleanly          |
| `countDocuments()` / `estimatedDocumentCount()` / `count()`                             | ❌ risky    | options are flattened into command bodies                               |
| `distinct()`                                                                            | ❌ risky    | options are flattened into command bodies                               |
| `findOneAndUpdate()` / `findOneAndReplace()` / `findOneAndDelete()` / `findAndModify()` | ❌ risky    | options are merged into command bodies or execution options are omitted |
| `cursor.count()` / `cursor.size()`                                                      | ❌ risky    | rebuilt count command is sent without cursor execution options          |
| `db.createCollection()` / `db.collections()` / `db.renameCollection()`                  | ❌ risky    | session options are flattened or not forwarded                          |
| `collection.hideIndex()` / `collection.unhideIndex()`                                   | ❌ risky    | no session-bearing execution-options path exposed                       |
| `pluck()` / `random()` / `latest()` / `oldest()` / `chunk()`                            | ⚠️ limited | these helpers expose no session argument in their public signatures     |

> **Tip**
> When correctness matters more than convenience, fall back to `db.command(...)` or `collection.execute(...)`.

---

#### **3.7 Exact local error strings**

These error messages are directly visible from the shown driver code.

| Error text                                           | Raised by                      |
| ---------------------------------------------------- | ------------------------------ |
| `Transaction already in progress`                    | `session.startTransaction()`   |
| `Session has ended`                                  | `session.startTransaction()`   |
| `No transaction in progress`                         | `session.commitTransaction()`  |
| `No transaction in progress`                         | `session.abortTransaction()`   |
| `Client must be connected before running operations` | `MongoClient.executeCommand()` |
| `Pool is closed`                                     | `ConnectionPool.acquire()`     |
| `Connection pool wait queue timeout`                 | `ConnectionPool.acquire()`     |
| `Cursor is closed`                                   | `cursor.rewind()`              |

---

#### **3.8 Minimal production checklist**

| Check                         | Recommended value                                                            |
| ----------------------------- | ---------------------------------------------------------------------------- |
| session creation              | `const session = client.startSession()`                                      |
| first transactional operation | use `db.command(..., { session })` or `collection.execute(..., { session })` |
| read-heavy session usage      | prefer cursor-backed `find(...)` / `aggregate(...)`                          |
| transactional helper choice   | use `withTransaction()` only if you do not need automatic retries            |
| helper audit                  | avoid convenience helpers that flatten or drop `options.session`             |
| transaction cleanup           | commit or abort explicitly                                                   |
| cursor / stream cleanup       | close them explicitly before ending the session                              |
| session cleanup               | call `session.endSession()` in `finally`                                     |
| client shutdown               | close the client last                                                        |
| strict compatibility needs    | verify live server behavior, especially around transaction semantics         |

---

### **4. Closing note**

`ClientSession` is intentionally small. That simplicity is its strength and also its main integration constraint.

The safest way to think about the module is:

> **It tracks session and transaction intent locally.**
> **`MongoClient.executeCommand(...)` turns that intent into command metadata.**

Once you keep that split in mind, the rest of the driver behavior becomes much easier to reason about:

* why some helpers are safe and others are not,
* why local flags can look clean after hidden cleanup failures,
* and why raw command paths are still the most reliable escape hatch for session-critical code.



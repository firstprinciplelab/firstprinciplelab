---
title: Debugging
description: CHAPTER 6 — Debugging, Troubleshooting, and Observability
section: rawmongo-session
docPath: rawmongo/session
category: Debugging
sourceFile: src/rawmongo/session/index.js
# tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. What this chapter covers**

`ClientSession` is small, but session failures in RawMongo are usually **integration failures**, not constructor failures.

In practice, most debugging comes down to four questions:

1. Did the client actually connect?
2. Did the code path preserve `options.session`?
3. Did the first in-transaction command clear `isStartingTransaction`?
4. Did cleanup hide an underlying failure?

This chapter gives you a **troubleshooting matrix**, a **diagnostic workflow**, and a **safe way to inspect session state** without inventing unsupported APIs.

> **Warning**
> `ClientSession` is not an `EventEmitter`, and several cleanup paths are intentionally best-effort. A locally “clean” session state does **not** always prove server-side acknowledgement.

---

### **2. Troubleshooting matrix**

| Symptom                                                                                                                          | Likely cause                                                                                                                        | How to confirm                                                                                                                 | Fix                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `Client must be connected before running operations`                                                                             | `client.connect()` was never awaited, or the client was already closed                                                              | Check whether `client.s.pool` exists before the operation, or review call order                                                | Call `await client.connect()` before session-bound work; close the client only after all work is finished                                     |
| `Transaction already in progress`                                                                                                | `startTransaction()` was called twice on the same session without commit/abort in between                                           | Inspect `session.inTransaction` before the second call                                                                         | Reuse the current transaction, or commit/abort before starting another one                                                                    |
| `Session has ended`                                                                                                              | The same session object is being reused after `endSession()`                                                                        | Inspect `session.hasEnded`                                                                                                     | Create a new session with `client.startSession()`                                                                                             |
| `No transaction in progress`                                                                                                     | `commitTransaction()` or `abortTransaction()` was called without an active transaction                                              | Inspect `session.inTransaction` just before commit/abort                                                                       | Call `startTransaction()` first; avoid double-commit or double-abort                                                                          |
| Transaction options seem ignored                                                                                                 | `startTransaction(options)` stores `txnOptions`, but adjacent code does not automatically merge them into outgoing commands         | Inspect `session.txnOptions`; trace `executeCommand()` and verify the options do not appear automatically in the final command | Treat `txnOptions` as retained metadata unless you have separately verified downstream handling                                               |
| `clusterTime` / `operationTime` stay `null`                                                                                      | The provided code does not auto-advance these values from command responses                                                         | Inspect `session.clusterTime` and `session.operationTime` after normal commands                                                | Call `advanceClusterTime(...)` / `advanceOperationTime(...)` manually if you need them                                                        |
| A write “inside a transaction” does not actually behave like a session-bound write                                               | A convenience helper dropped or flattened `options.session` before reaching `MongoClient.executeCommand()`                          | Use the tracing pattern below, or inspect `session.isStartingTransaction` after the supposed first transaction command         | Replace the helper with `db.command(...)`, `collection.execute(...)`, or a cursor-backed read/aggregate path that preserves `options.session` |
| `session.isStartingTransaction` is still `true` right before `commitTransaction()` or `abortTransaction()`                       | No earlier command in the transaction actually carried the session; commit/abort is about to become the first session-bound command | Log `session.isStartingTransaction` immediately before commit/abort                                                            | Make the first transactional operation a session-safe path such as `db.command(..., { session })` or `collection.execute(..., { session })`   |
| `endSession()` appears to succeed instantly, but you cannot prove the server saw it                                              | `endSession()` is fire-and-forget and swallows failures                                                                             | Check its return value: it is `undefined`, not a promise                                                                       | Settle transactions first, call `endSession()` in `finally`, and close the client last                                                        |
| Commands still use a session after `endSession()`                                                                                | `executeCommand()` checks `options.session`, but does not enforce `hasEnded`                                                        | Trace `executeCommand()` and log both `hasSession` and `session.hasEnded`                                                      | Treat ended sessions as dead in application code; do not pass them again                                                                      |
| `Connection pool wait queue timeout`                                                                                             | All pooled connections are busy, often due to long transactions, slow commands, or unclosed streams/cursors                         | Inspect workload shape, open cursors, change streams, and pool sizing                                                          | Keep transactions short, close cursors/streams promptly, or raise pool size                                                                   |
| `Pool is closed`                                                                                                                 | The client/pool was closed before a later session-bound command tried to run                                                        | Check cleanup order and concurrent shutdown code                                                                               | Close the client last, after session work and cursor/stream cleanup                                                                           |
| `TypeError: cursor.isClosed is not a function`                                                                                   | In the cursor implementation, the instance boolean `isClosed` shadows the prototype method named `isClosed()`                       | Check `typeof cursor.isClosed` — it will be `"boolean"`                                                                        | Read `cursor.isClosed` as a property; do not call it as a method in the current implementation                                                |
| `withTransaction()` does not retry transient failures                                                                            | The helper is a simple start/run/commit-or-abort wrapper with no retry loop                                                         | Reproduce the same failure twice; it will not auto-retry                                                                       | Add application-level retry orchestration if you need it                                                                                      |
| `countDocuments()`, `distinct()`, `findOneAndUpdate()`, `insertOne()`, or `updateOne()` ignore the session in transactional code | These helpers do not consistently preserve execution options in the current code                                                    | Trace `executeCommand()` and observe `hasSession: false` on the actual command dispatch                                        | Use `db.command(...)`, `collection.execute(...)`, or cursor-backed operations instead                                                         |

> **Warning**
> The single highest-signal diagnostic clue in this module is `session.isStartingTransaction`.
> If it stays `true` after your supposed first transaction operation, that operation did **not** reach `MongoClient.executeCommand()` with `options.session`.

---

### **3. Exact visible errors and what they mean**

#### **Local guard errors**

These come from RawMongo driver code, not the server.

| Error text                                           | Raised by                                                    | Meaning                                                  |
| ---------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| `Transaction already in progress`                    | `session.startTransaction()`                                 | The session already has an active transaction            |
| `Session has ended`                                  | `session.startTransaction()`                                 | The session was already ended locally                    |
| `No transaction in progress`                         | `session.commitTransaction()` / `session.abortTransaction()` | Commit/abort was called with no active transaction       |
| `Client must be connected before running operations` | `MongoClient.executeCommand()`                               | No initialized pool exists yet                           |
| `Pool is closed`                                     | `ConnectionPool.acquire()`                                   | The pool was already closed                              |
| `Connection pool wait queue timeout`                 | `ConnectionPool.acquire()`                                   | The pool could not provide a connection within 5 seconds |
| `Cursor is closed`                                   | `cursor.rewind()`                                            | The cursor was already closed before rewind              |

#### **Server passthrough errors**

Several adjacent helpers simply rethrow `errmsg` values from server replies:

```js picker
throw new Error(res.errmsg)
```

That means a session workflow can fail with either:

* a **local driver guard**, or
* a **server-originated command error** surfaced directly as a normal JavaScript `Error`.

> **Note**
> When diagnosing a session bug, first separate **local guard failures** from **server command failures**. They have different causes and different fixes.

---

### **4. State timeline for fast diagnosis**

The session object exposes enough local state to make debugging straightforward.

#### **Expected state transitions**

| Stage                                                              |              `inTransaction` | `isStartingTransaction` |      `txnNumber` | `hasEnded` |
| ------------------------------------------------------------------ | ---------------------------: | ----------------------: | ---------------: | ---------: |
| fresh session                                                      |                      `false` |                 `false` |              `0` |    `false` |
| right after `startTransaction()`                                   |                       `true` |                  `true` | incremented by 1 |    `false` |
| right after the first **session-safe** command in that transaction |                       `true` |                 `false` |        unchanged |    `false` |
| right after `commitTransaction()` or `abortTransaction()` returns  |                      `false` |                 `false` |        unchanged |    `false` |
| right after `endSession()`                                         | unchanged except still local |               unchanged |        unchanged |     `true` |

#### **Why this timeline matters**

The transition from:

```text picker
isStartingTransaction: true
```

to:

```text picker
isStartingTransaction: false
```

is the proof that some command actually reached:

```js picker
client.executeCommand(dbName, command, { session })
```

If that flag never flips, your transaction never started on a session-preserving path.

---

### **5. Hidden-failure surfaces**

Some APIs throw loudly. Others intentionally hide cleanup failures.

| API                   | Failure behavior                                   | Why it matters                                                              |
| --------------------- | -------------------------------------------------- | --------------------------------------------------------------------------- |
| `commitTransaction()` | commit failure is visible to the caller            | good for correctness, but local transaction flags still reset in `finally`  |
| `abortTransaction()`  | abort-command failure is swallowed                 | local state can look clean even if the abort command failed                 |
| `withTransaction()`   | callback error is rethrown after best-effort abort | you usually see the original application error, not abort cleanup problems  |
| `endSession()`        | `endSessions` failure is swallowed                 | local teardown is immediate, server acknowledgement is not guaranteed       |
| `cursor.close()`      | `killCursors` failure is swallowed                 | cursor cleanup may appear successful even when the server-side close failed |

> **Warning**
> In this driver, **cleanup success is often local-state success, not confirmed server success**.

---

### **6. Safe ways to inspect internal state**

These fields are plain mutable properties. That makes them easy to inspect, but you should treat them as **read-only diagnostics**, not public knobs to rewrite.

#### **Diagnostic snapshot helper**

```js picker
function snapshotSession(session) {
  return {
    hasEnded: session.hasEnded,
    inTransaction: session.inTransaction,
    txnNumber: session.txnNumber,
    isStartingTransaction: session.isStartingTransaction,
    clusterTime: session.clusterTime,
    operationTime: session.operationTime,
    txnOptions: session.txnOptions
  };
}
```

#### **Example usage**

```js picker
const session = client.startSession();

console.log("fresh", snapshotSession(session));

session.startTransaction();
console.log("after startTransaction", snapshotSession(session));

await db.command({ ping: 1 }, { session });
console.log("after first session-safe command", snapshotSession(session));
```

##### **What you should see**

* after `startTransaction()`: `inTransaction: true`, `isStartingTransaction: true`
* after the first session-safe command: `isStartingTransaction: false`

> **Tip**
> This is the simplest no-internals-required way to confirm whether your transactional operation actually preserved the session.

---

### **7. Temporary command tracing**

When the bug is “some helper dropped the session,” the cleanest short-term diagnostic move is to trace calls into `executeCommand()`.

#### **Minimal tracer**

```js picker
const originalExecuteCommand = client.executeCommand.bind(client);

client.executeCommand = async (dbName, command, options = {}) => {
  const session = options.session ?? null;
  const [commandName] = Object.keys(command);

  console.log("[rawmongo:trace]", {
    dbName,
    commandName,
    hasSession: !!session,
    hasEnded: session?.hasEnded ?? null,
    inTransaction: session?.inTransaction ?? null,
    txnNumber: session?.txnNumber ?? null,
    isStartingTransaction: session?.isStartingTransaction ?? null
  });

  return originalExecuteCommand(dbName, command, options);
};
```

#### **How to read the output**

| What you see                                                               | What it means                                                      |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `hasSession: true`                                                         | the current helper preserved `options.session`                     |
| `hasSession: false`                                                        | the helper dropped or flattened session execution options          |
| `isStartingTransaction: true` on the first transaction command             | expected                                                           |
| `isStartingTransaction: false` on later transaction commands               | expected                                                           |
| `isStartingTransaction: true` on `commitTransaction` or `abortTransaction` | a prior “transactional” operation likely never carried the session |

> **Warning**
> Do not log full command payloads in production if they may contain credentials, personal data, or sensitive filter values.

---

### **8. Fast audit: which APIs should you suspect first?**

#### **Usually safe for session propagation**

| API family                                       | Why                                                            |
| ------------------------------------------------ | -------------------------------------------------------------- |
| `db.command(command, { session })`               | forwards execution options directly                            |
| `db.executeDbAdminCommand(command, { session })` | forwards execution options directly                            |
| `db.admin().command(command, { session })`       | forwards execution options directly                            |
| `collection.execute(command, { session })`       | forwards execution options directly                            |
| `find(...)`, `findOne(...)`, `findById(...)`     | cursor-backed path preserves execution options                 |
| `aggregate(...)`                                 | cursor-backed path preserves execution options                 |
| `watch(...)`                                     | built on aggregation/change-stream paths that preserve options |

#### **Commonly unsafe for transaction-critical work in the current code**

| API family                                                                              | Why to suspect it                                                                   |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `insertOne()` / `insertMany()`                                                          | user execution options are not forwarded as-is                                      |
| `updateOne()` / `updateMany()` / `replaceOne()`                                         | `_update()` eventually dispatches without the original execution options            |
| `deleteOne()` / `deleteMany()` / `remove()`                                             | same pattern as update helpers                                                      |
| `countDocuments()` / `distinct()`                                                       | options are flattened into the command body                                         |
| `findOneAndUpdate()` / `findOneAndReplace()` / `findOneAndDelete()` / `findAndModify()` | options are merged into command documents instead of preserved as execution options |
| `cursor.count()` / `cursor.size()`                                                      | command dispatch does not reuse cursor execution options                            |

> **Note**
> If the goal is correctness under sessions or transactions, prefer the left table over the right one.

---

### **9. Observability surfaces you can actually use**

#### **Confirmed surfaces**

| Surface                | Status                       | Usefulness                                                                                                                      |
| ---------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `ClientSession` events | ❌ None                       | `ClientSession` is not an `EventEmitter`                                                                                        |
| `Cursor` events        | ⚠️ Minimal in practice       | the cursor class extends `EventEmitter`, but this file does not emit cursor lifecycle events                                    |
| `ChangeStream` events  | ✅ Confirmed                  | emits `change`, `error`, and `close`                                                                                            |
| `MongoClient` events   | ⚠️ Limited for this codebase | `MongoClient` wires pool forwarders, but the shown pool implementation is not a rich public event surface for session debugging |

#### **Practical recommendation**

For session debugging, the most reliable tools are:

1. **session state snapshots**
2. **temporary `executeCommand()` tracing**
3. **explicit cursor / change-stream cleanup**
4. **server error inspection when `errmsg` is rethrown**

Do **not** wait for session lifecycle events that do not exist.

---

### **10. Common mistakes to audit immediately**

| Mistake                                                                                  | Why it hurts                                                                                      | Correct action                                             |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Importing the package-root `session` subsystem and expecting MongoDB driver transactions | that is a different feature set entirely                                                          | use `client.startSession()` for driver sessions            |
| Reusing a session after `endSession()`                                                   | only `startTransaction()` checks `hasEnded`; other paths can still carry the ended session object | treat ended sessions as dead and allocate a new one        |
| Assuming `withTransaction()` retries                                                     | it does not                                                                                       | add your own retry policy if required                      |
| Assuming transaction options are automatically enforced                                  | `txnOptions` are stored, not proven to be auto-applied                                            | verify behavior explicitly or use proven raw-command paths |
| Calling session-unsafe helpers inside a transaction                                      | the session can be silently dropped                                                               | use `db.command(...)` or `collection.execute(...)` instead |
| Calling `cursor.isClosed()` as a method                                                  | the implementation shadows it with a boolean property                                             | read `cursor.isClosed` as a property                       |
| Ending the session before closing the cursor or change stream                            | session teardown does not own those resources                                                     | close streams/cursors explicitly first                     |
| Closing the client too early                                                             | the pool disappears underneath later session work                                                 | close the client last                                      |

---

### **11. Summary**

The most important debugging idea for `ClientSession` is simple:

> **If `session.isStartingTransaction` does not flip to `false`, your first transaction command never actually ran on a session-preserving path.**

Everything else in this chapter builds on that rule.

Use the matrix above to identify the failure class, inspect the session object without mutating it, trace `executeCommand()` when needed, and prefer session-safe APIs whenever correctness matters. That gives you a reliable way to separate:

* local state bugs,
* dropped-session integration bugs,
* cleanup-hidden failures,
* and ordinary server-side command errors.



---
title: Internal Machinery
description: CHAPTER 8 — Internal Machinery, Edge Cases, and Non-Stable Contracts
section: rawmongo-session
docPath: rawmongo/session
category: Internal Machinery
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why this chapter exists**

The required public documentation for `ClientSession` was completed in earlier chapters.

This chapter goes one level deeper. It documents the **code-proven internal contract** around `src/rawmongo/driver/session.js` so you can reason about:

* what this file owns,
* what adjacent files own,
* which edge cases are a direct consequence of the implementation,
* and which behaviors should be treated as **internal, fragile, or non-stable**.

> **Note**
> This chapter is intentionally implementation-oriented. It describes what the current RawMongo source actually does, not what a more feature-complete MongoDB driver might do.

---

### **2. Responsibility boundaries**

`ClientSession` only makes sense when read together with the surrounding driver files.

#### **Responsibility matrix**

| Module             | What it owns relative to sessions                                                               | Why it matters                                           |
| ------------------ | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `session.js`       | session object state, transaction flags, helper methods, cluster/operation time storage         | this file is the local control surface                   |
| `mongo_client.js`  | session injection into commands, transaction-field injection, pool checkout/release             | this is where sessions become wire-visible               |
| `db.js`            | session-safe database command forwarding through `db.command(...)` and admin command forwarding | safest DB-level integration path                         |
| `collection.js`    | mixed integration quality: some paths preserve session options, others drop or flatten them     | main source of session bugs in higher-level CRUD helpers |
| `cursor.js`        | preserves session options on initial command and `getMore`, but not on all helper methods       | read paths are safer than many write helpers             |
| `change_stream.js` | forwards watch options into aggregation-backed cursors and auto-starts event mode               | sessions can flow through change streams too             |

#### **What `session.js` does *not* own**

`ClientSession` does **not** own:

* socket creation,
* connection pinning,
* retry loops,
* pool reservation,
* command execution,
* cursor cleanup,
* change-stream cleanup,
* or universal “ended session cannot be used again” enforcement.

That separation explains most of the surprising edge cases below.

---

### **3. Public API, important internal machinery, and non-stable internals**

#### **Public API**

These are the intended callable surfaces of the module itself:

| Surface                             | Kind         | Public purpose                                                |
| ----------------------------------- | ------------ | ------------------------------------------------------------- |
| `ClientSession`                     | class        | represent a logical driver session                            |
| `startTransaction(options = {})`    | method       | begin local transaction state                                 |
| `commitTransaction()`               | async method | send `commitTransaction` through the client                   |
| `abortTransaction()`                | async method | send `abortTransaction` through the client                    |
| `withTransaction(fn, options = {})` | async method | helper wrapper for start / run / commit-or-abort              |
| `endSession()`                      | method       | mark the session ended and dispatch `endSessions` best-effort |
| `advanceClusterTime(...)`           | method       | store newer cluster time                                      |
| `advanceOperationTime(...)`         | method       | store newer operation time                                    |

#### **Important internal machinery**

These behaviors are not “separate public APIs,” but they are essential to correct understanding:

| Internal mechanism                                      | Owned by                                                    | Why it is important                              |
| ------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------ |
| `options.session` inspection                            | `MongoClient.executeCommand(...)`                           | this is the gate that activates session behavior |
| `lsid` injection                                        | `MongoClient.executeCommand(...)`                           | makes the command session-bound                  |
| `txnNumber`, `autocommit`, `startTransaction` injection | `MongoClient.executeCommand(...)`                           | makes the command transaction-bound              |
| first-command flag consumption                          | `MongoClient.executeCommand(...)`                           | changes local state before command completion    |
| admin dispatch for commit/abort/end                     | `ClientSession` methods + `MongoClient.executeCommand(...)` | explains command routing and cleanup behavior    |

#### **Not part of the stable API**

These values are plain object properties in JavaScript, but they should be treated as **internal coordination state**, not stable user-facing knobs:

| Field                           | Why it is non-stable in practice                                                 |
| ------------------------------- | -------------------------------------------------------------------------------- |
| `session.id`                    | exact shape matters to command building and is currently implementation-specific |
| `session.inTransaction`         | writable, but intended to reflect driver state, not caller overrides             |
| `session.txnNumber`             | writable, but expected to be managed by `startTransaction()`                     |
| `session.isStartingTransaction` | extremely sensitive internal flag                                                |
| `session.hasEnded`              | local state marker only, not a full execution guard                              |
| `session.clusterTime`           | stored value, not a complete protocol implementation                             |
| `session.operationTime`         | stored value, not a complete protocol implementation                             |
| `session.options`               | retained by reference, not parsed configuration                                  |
| `session.txnOptions`            | retained by reference, not proven wire-level configuration                       |

> **Warning**
> Application code should read these fields only for diagnostics. Writing them directly can create states the rest of the driver does not expect.

---

### **4. The actual state machine**

`ClientSession` has a small but important state model.

#### **Core states**

| State name                             |               `inTransaction` |         `isStartingTransaction` | `hasEnded` | Meaning                                                                                                          |
| -------------------------------------- | ----------------------------: | ------------------------------: | ---------: | ---------------------------------------------------------------------------------------------------------------- |
| fresh                                  |                       `false` |                         `false` |    `false` | newly created session                                                                                            |
| transaction pending first command      |                        `true` |                          `true` |    `false` | `startTransaction()` was called, but no session-safe transaction command has consumed the first-command flag yet |
| transaction active after first command |                        `true` |                         `false` |    `false` | at least one session-safe command has run in the transaction                                                     |
| ended                                  | unchanged except local marker | unchanged except as already set |     `true` | `endSession()` has been called locally                                                                           |

#### **Transition table**

| Trigger                                                     | From                              | To                                     | Owned by                     |
| ----------------------------------------------------------- | --------------------------------- | -------------------------------------- | ---------------------------- |
| `client.startSession()` / `new ClientSession(...)`          | none                              | fresh                                  | `session.js`                 |
| `startTransaction()`                                        | fresh                             | transaction pending first command      | `session.js`                 |
| first session-safe in-transaction command                   | transaction pending first command | transaction active after first command | `mongo_client.js`            |
| `commitTransaction()` success or failure                    | either transaction state          | fresh-like non-transactional state     | `session.js` `finally` block |
| `abortTransaction()` success, failure, or swallowed failure | either transaction state          | fresh-like non-transactional state     | `session.js` `finally` block |
| `endSession()`                                              | any local state                   | ended                                  | `session.js`                 |

#### **ASCII state view**

```text picker
fresh
  │
  ├─ startTransaction()
  ▼
transaction pending first command
  │
  ├─ first session-safe command
  ▼
transaction active after first command
  │
  ├─ commitTransaction()
  ├─ abortTransaction()
  ▼
fresh-like non-transactional state

At any point:
  endSession() -> ended flag set locally
```

---

### **5. Command construction mechanics**

The session object itself does not send BSON to the server. `MongoClient.executeCommand(...)` does.

#### **Base command shape**

Every command starts as:

```js picker
{ ...command, $db: dbName }
```

#### **When `options.session` is present**

The client adds session metadata.

##### **Non-transactional session-bound command**

```js picker
{
  ...command,
  $db: dbName,
  lsid: { id: session.id }
}
```

##### **Transactional command**

```js picker
{
  ...command,
  $db: dbName,
  lsid: { id: session.id },
  txnNumber: new BSON.Long(session.txnNumber),
  autocommit: false,
  startTransaction: true // first command only
}
```

#### **Important consequence**

Because `session.id` was already created as:

```js picker
{ id: new BSON.UUID() }
```

the emitted `lsid` structure becomes:

```js picker
lsid: { id: { id: UUID } }
```

rather than a flatter:

```js picker
lsid: { id: UUID }
```

##### **Outbound session-id shape table**

| Outbound use                   | Value produced by current code |
| ------------------------------ | ------------------------------ |
| ordinary session-bound command | `lsid: { id: { id: UUID } }`   |
| `endSessions` command payload  | `endSessions: [{ id: UUID }]`  |

> **Warning**
> The current implementation emits **two different nesting levels** for the same underlying session identity, depending on whether it is building `lsid` or `endSessions`.

That distinction is one of the most important code-level details in the current driver.

---

### **6. First-command semantics and why they matter**

The most delicate internal flag is `session.isStartingTransaction`.

#### **What the flag means**

`startTransaction()` sets:

```js picker
this.isStartingTransaction = true;
```

That means the **next session-safe command** in the transaction should carry:

```js picker
startTransaction: true
```

#### **Where the flag is consumed**

It is consumed in `MongoClient.executeCommand(...)`, not in `session.js`:

1. the client sees `options.session`,
2. sees `session.inTransaction`,
3. sees `session.isStartingTransaction`,
4. adds `startTransaction: true`,
5. immediately sets `session.isStartingTransaction = false`.

#### **Important edge case**

That flag is cleared **before** the command result is known.

So if the first transactional command fails during transport or command execution, local state still changes as though the first-command marker was already used.

#### **Practical debugging signal**

If `session.isStartingTransaction` never flips to `false`, then no prior command actually reached the session injection path while the transaction was active.

That makes it the best lightweight diagnostic flag in the module.

---

### **7. Advanced edge cases you should know about**

#### **7.1 Commit can become the first transaction command**

This can happen:

```js picker
const session = client.startSession();
session.startTransaction();
await session.commitTransaction();
```

Because `startTransaction()` only changes local state, `commitTransaction()` becomes the first command that actually reaches `executeCommand(...)` with `{ session }`.

##### **What that implies**

The outgoing `commitTransaction` command is built while:

* `inTransaction === true`
* `isStartingTransaction === true`

So the client will inject:

* `lsid`
* `txnNumber`
* `autocommit: false`
* `startTransaction: true`

onto the commit command itself.

> **Warning**
> The code does not prevent “commit is the first session-bound command” or “abort is the first session-bound command.”

#### **7.2 Abort can also become the first transaction command**

Same shape, different method:

```js picker
const session = client.startSession();
session.startTransaction();
await session.abortTransaction();
```

If no earlier session-safe command ran, abort consumes the first-command flag.

#### **7.3 A session-unsafe helper can silently defer first-command consumption**

Example pattern:

```js picker
session.startTransaction();

await collection.insertOne(doc, { session }); // not reliably session-safe here
await session.commitTransaction();
```

If `insertOne()` drops the execution options, then `isStartingTransaction` remains `true` until commit time.

That means commit becomes the first session-bound command, not the write you intended.

#### **7.4 Ending a session does not make it inert**

`endSession()` only sets:

```js picker
this.hasEnded = true;
```

and dispatches `endSessions` best-effort.

But:

* `commitTransaction()` does not check `hasEnded`,
* `abortTransaction()` does not check `hasEnded`,
* `MongoClient.executeCommand(...)` does not reject ended sessions.

So this pattern is possible in the current implementation:

```js picker
session.startTransaction();
session.endSession();
await session.commitTransaction();
```

That is not a recommended usage pattern, but it is a real consequence of the current guards.

#### **7.5 `withTransaction()` does not protect against mid-callback `endSession()`**

Inside the callback, application code can do this:

```js picker
await session.withTransaction(async (session) => {
  session.endSession();
});
```

After the callback returns, `withTransaction()` still calls `commitTransaction()` because it only checks whether the callback threw.

The code does not enforce a “must not have ended the session” rule before commit.

#### **7.6 Cursor setup preserves sessions, but cursor close does not**

`cursor._initialize()` and `cursor._getMore()` forward execution options and therefore preserve `{ session }`.

But `cursor.close()` calls:

```js picker
client.executeCommand(dbName, { killCursors: ..., cursors: [...] })
```

without forwarding cursor execution options.

##### **What that means**

A cursor can be session-bound during:

* initial `find` / `aggregate`,
* later `getMore`

but not during:

* `killCursors` close dispatch.

That is a subtle but real split in the current implementation.

#### **7.7 Change streams inherit the same split**

`ChangeStream` forwards watch options into its underlying aggregation cursor, so session-aware setup works.

But closing a change stream closes the underlying cursor, and the underlying cursor close path is not session-bound.

---

### **8. Internal dependency map for safe and unsafe paths**

#### **Safer integration paths**

| Path                                             | Why it works                                                   |
| ------------------------------------------------ | -------------------------------------------------------------- |
| `db.command(command, { session })`               | forwards `options` directly to `executeCommand(...)`           |
| `db.executeDbAdminCommand(command, { session })` | same forwarding model                                          |
| `db.admin().command(command, { session })`       | same forwarding model                                          |
| `collection.execute(command, { session })`       | same forwarding model                                          |
| `find(..., { session })`                         | cursor stores and later forwards execution options             |
| `aggregate(..., { session })`                    | aggregation cursor stores and later forwards execution options |
| `watch(..., { session })`                        | watch uses aggregation/change-stream infrastructure            |

#### **Paths where internal reshaping breaks the contract**

| Path                              | Internal reason it becomes risky                                                               |
| --------------------------------- | ---------------------------------------------------------------------------------------------- |
| `insertMany()`                    | execution options become `{ documents, identifier }`, not user options                         |
| `insertOne()`                     | built on `insertMany()`                                                                        |
| `_update()` family                | builds a command, then dispatches it without the caller’s execution options                    |
| `_delete()` family                | same pattern                                                                                   |
| `distinct()` / `countDocuments()` | spreads options into the command body, then calls `execute(cmd)`                               |
| `findOneAndUpdate()` / friends    | builds a command and calls `client.executeCommand(...)` without the original execution options |
| `cursor.count()`                  | rebuilds a count command and dispatches it without cursor execution options                    |

This is why session correctness in RawMongo is mostly an **integration path problem** rather than a `ClientSession` constructor problem.

---

### **9. Code-proven invariants**

These are the strongest invariants you can rely on from the current source.

#### **Confirmed invariants**

| Invariant                                                                | Status      | Meaning                           |
| ------------------------------------------------------------------------ | ----------- | --------------------------------- |
| `client.startSession()` is local-only                                    | ✅ Confirmed | no network handshake              |
| `startTransaction()` is local-only                                       | ✅ Confirmed | no command is sent yet            |
| `commitTransaction()` always clears local transaction flags in `finally` | ✅ Confirmed | even when commit fails            |
| `abortTransaction()` always clears local transaction flags in `finally`  | ✅ Confirmed | abort errors are hidden           |
| `endSession()` is idempotent                                             | ✅ Confirmed | repeated calls return immediately |
| `endSession()` is fire-and-forget                                        | ✅ Confirmed | no promise returned               |
| `txnOptions` are stored by reference                                     | ✅ Confirmed | not cloned                        |
| constructor `options` are stored by reference                            | ✅ Confirmed | not cloned                        |
| `ClientSession` emits no events                                          | ✅ Confirmed | not an `EventEmitter`             |
| cluster/operation time helpers are local-only                            | ✅ Confirmed | no automatic propagation shown    |

#### **Things you should *not* treat as guaranteed public contract**

| Behavior                            | Why to treat it as internal                                        |
| ----------------------------------- | ------------------------------------------------------------------ |
| exact shape of `session.id`         | tightly coupled to current command-building code                   |
| exact `lsid` nesting                | implementation-specific and potentially accidental                 |
| mutability of diagnostic fields     | exposed by JavaScript object shape, not by a formal API promise    |
| using ended sessions in later calls | currently possible in some paths, but not a safe semantic contract |
| command-shaping from `txnOptions`   | not implemented in the shown source                                |

---

### **10. A hardened assertion pattern for advanced users**

When you need to prove that the first intended transaction command was actually session-bound, add a narrow assertion immediately after that command.

#### **Example**

```js picker
async function assertFirstTransactionCommandConsumed(session, label) {
  if (session.isStartingTransaction) {
    throw new Error(
      `Expected "${label}" to be the first session-bound transactional command, but the startTransaction flag was not consumed`
    );
  }
}

const session = client.startSession();

try {
  session.startTransaction();

  await db.command(
    {
      insert: "users",
      documents: [{ name: "Ada" }],
      ordered: true
    },
    { session }
  );

  await assertFirstTransactionCommandConsumed(session, "users insert");

  await session.commitTransaction();
} catch (err) {
  if (session.inTransaction) {
    await session.abortTransaction();
  }
  throw err;
} finally {
  session.endSession();
}
```

#### **Why this helps**

This catches a common integration failure early:

* you thought a command was transaction-bound,
* but the helper path dropped `{ session }`,
* so the first-command flag was never consumed.

#### **What it does not solve**

It does not make unsafe helpers safe. It only surfaces the bug immediately instead of letting commit or abort become the first session-bound command later.

---

### **11. Summary**

The most important internal truth about `ClientSession` is this:

> **`session.js` owns intent.**
> **`mongo_client.js` turns that intent into command metadata.**

Everything unusual in the current implementation follows from that split:

* transactions begin locally before any network I/O,
* first-command behavior depends on a mutable flag consumed outside the session class,
* commit or abort can accidentally become the first session-bound command,
* ended sessions are not universally blocked,
* and exact session-id shaping is partly determined by adjacent code, not just by `session.js`.

For advanced users, the safest mental model is to treat `ClientSession` as a **driver-internal coordination object with a public facade**, not as a fully self-enforcing transactional runtime.



---
title: Validation Matrix
description: CHAPTER 9 — Validation Matrix, Test Harnesses, and Release Gates
section: rawmongo-session
docPath: rawmongo/session
category: Validation Matrix
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. What this chapter is for**

Earlier chapters explained the API, integration rules, performance profile, and edge cases of `ClientSession`.

This chapter answers a different question:

> **How do you prove your usage of `ClientSession` is correct in this codebase?**

That matters because `session.js` itself is small, while many real failures happen in adjacent layers:

* helpers that drop `options.session`,
* transaction flows where the wrong command becomes the first session-bound command,
* cleanup calls that intentionally hide errors,
* and command paths that are only partially session-aware.

This chapter gives you a **source-aligned validation playbook** you can run during development, CI, or release review.

---

### **2. What should be validated**

#### **Validation categories**

| Category                | What to prove                                                                       | Where the behavior lives                                  |
| ----------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------- |
| local session state     | constructor defaults, guard errors, transaction flag changes                        | `session.js`                                              |
| delegation              | commit / abort / end route to `admin` commands                                      | `session.js` + `mongo_client.js`                          |
| session propagation     | `options.session` survives into `executeCommand(...)`                               | `db.js`, `collection.js`, `cursor.js`, `change_stream.js` |
| first-command semantics | the intended first transactional command consumes `isStartingTransaction`           | `mongo_client.js`                                         |
| cleanup behavior        | end / abort / cursor close are best-effort and sometimes non-session-bound          | `session.js`, `cursor.js`                                 |
| regression surface      | convenience helpers that flatten or drop session options stay identified and tested | `collection.js`, `cursor.js`, `db.js`                     |

#### **Release-level rule**

A release that relies on `ClientSession` should validate **both** of these:

1. the **session object** behaves as expected locally, and
2. the **actual command path** preserves `{ session }`.

Testing only one side is not enough.

---

### **3. Minimal local harness for `session.js`**

For pure `ClientSession` validation, you do **not** need a real MongoDB server. A stub client is enough because `ClientSession` delegates through `client.executeCommand(...)`.

#### **Stub client**

```js picker
import assert from "node:assert/strict";
import { ClientSession } from "#rawmongo";

class FakeClient {
  constructor() {
    this.calls = [];
    this.failCommit = false;
    this.failAbort = false;
  }

  async executeCommand(dbName, command, options = {}) {
    this.calls.push({ dbName, command, options });

    if (command.commitTransaction && this.failCommit) {
      throw new Error("commit failed");
    }

    if (command.abortTransaction && this.failAbort) {
      throw new Error("abort failed");
    }

    return { ok: 1 };
  }
}
```

#### **Why this harness is enough**

It validates all code in `session.js` that is independent of real sockets, BSON wire transport, or pool checkout:

* constructor state,
* transaction guards,
* delegation target (`admin`),
* `withTransaction(...)` flow,
* `endSession()` idempotence,
* cluster / operation time storage.

> **Tip**
> Use this harness for fast unit-style checks, then use a real connected `MongoClient` for propagation checks in Section 5.

---

### **4. Unit-style validation cases**

#### **4.1 Constructor state**

##### **What to verify**

A fresh session should start with the expected local defaults.

##### **Expected values**

| Field                   | Expected value                         |
| ----------------------- | -------------------------------------- |
| `inTransaction`         | `false`                                |
| `txnNumber`             | `0`                                    |
| `isStartingTransaction` | `false`                                |
| `hasEnded`              | `false`                                |
| `clusterTime`           | `null`                                 |
| `operationTime`         | `null`                                 |
| `options`               | exact same object reference you passed |
| `id`                    | object shaped as `{ id: BSON.UUID }`   |

##### **Example**

```js picker
const client = new FakeClient();
const options = { traceId: "t-1" };
const session = new ClientSession(client, options);

assert.equal(session.client, client);
assert.equal(session.options, options);
assert.equal(session.inTransaction, false);
assert.equal(session.txnNumber, 0);
assert.equal(session.isStartingTransaction, false);
assert.equal(session.hasEnded, false);
assert.equal(session.clusterTime, null);
assert.equal(session.operationTime, null);
assert.ok(session.id && typeof session.id === "object");
assert.ok(session.id.id);
```

---

#### **4.2 `startTransaction()` guards and state changes**

##### **What to verify**

`startTransaction()` should:

* reject re-entry,
* reject ended sessions,
* increment `txnNumber`,
* set the first-command marker,
* store `txnOptions` by reference.

##### **Example**

```js picker
const client = new FakeClient();
const session = new ClientSession(client);

const txnOptions = { label: "checkout" };
session.startTransaction(txnOptions);

assert.equal(session.inTransaction, true);
assert.equal(session.isStartingTransaction, true);
assert.equal(session.txnNumber, 1);
assert.equal(session.txnOptions, txnOptions);

assert.throws(
  () => session.startTransaction(),
  /Transaction already in progress/
);

const ended = new ClientSession(client);
ended.endSession();

assert.throws(
  () => ended.startTransaction(),
  /Session has ended/
);
```

---

#### **4.3 `commitTransaction()` delegation and local cleanup**

##### **What to verify**

`commitTransaction()` should:

* throw if no transaction is active,
* delegate to `admin`,
* send `{ session: this }`,
* clear `inTransaction` and `isStartingTransaction` in `finally`.

##### **Example**

```js picker
const client = new FakeClient();
const session = new ClientSession(client);

await assert.rejects(
  () => session.commitTransaction(),
  /No transaction in progress/
);

session.startTransaction();
await session.commitTransaction();

assert.equal(client.calls.length, 1);
assert.equal(client.calls[0].dbName, "admin");
assert.deepEqual(client.calls[0].command, { commitTransaction: 1 });
assert.equal(client.calls[0].options.session, session);
assert.equal(session.inTransaction, false);
assert.equal(session.isStartingTransaction, false);
```

##### **Failure-path check**

```js picker
const failingClient = new FakeClient();
failingClient.failCommit = true;

const failingSession = new ClientSession(failingClient);
failingSession.startTransaction();

await assert.rejects(
  () => failingSession.commitTransaction(),
  /commit failed/
);

assert.equal(failingSession.inTransaction, false);
assert.equal(failingSession.isStartingTransaction, false);
```

> **Warning**
> Local transaction flags are cleared even when the commit command throws.

---

#### **4.4 `abortTransaction()` delegation and swallowed cleanup failure**

##### **What to verify**

`abortTransaction()` should:

* throw if no transaction is active,
* delegate to `admin`,
* swallow abort-command failures,
* clear transaction flags in `finally`.

##### **Example**

```js picker
const client = new FakeClient();
client.failAbort = true;

const session = new ClientSession(client);
session.startTransaction();

await session.abortTransaction();

assert.equal(client.calls.length, 1);
assert.equal(client.calls[0].dbName, "admin");
assert.deepEqual(client.calls[0].command, { abortTransaction: 1 });
assert.equal(client.calls[0].options.session, session);
assert.equal(session.inTransaction, false);
assert.equal(session.isStartingTransaction, false);
```

---

#### **4.5 `withTransaction()` success and failure flow**

##### **Success case**

```js picker
const client = new FakeClient();
const session = new ClientSession(client);

const result = await session.withTransaction(async (s) => {
  assert.equal(s, session);
  return { ok: true };
});

assert.deepEqual(result, { ok: true });
assert.equal(client.calls.length, 1);
assert.deepEqual(client.calls[0].command, { commitTransaction: 1 });
```

##### **Failure case**

```js picker
const client = new FakeClient();
const session = new ClientSession(client);

await assert.rejects(
  () =>
    session.withTransaction(async () => {
      throw new Error("boom");
    }),
  /boom/
);

assert.equal(client.calls.length, 1);
assert.deepEqual(client.calls[0].command, { abortTransaction: 1 });
assert.equal(session.inTransaction, false);
```

---

#### **4.6 `endSession()` idempotence and fire-and-forget behavior**

##### **What to verify**

`endSession()` should:

* set `hasEnded = true`,
* dispatch `endSessions` once,
* pass `{ session: null }`,
* return immediately,
* ignore repeated calls.

##### **Example**

```js picker
const client = new FakeClient();
const session = new ClientSession(client);

const ret = session.endSession();

assert.equal(ret, undefined);
assert.equal(session.hasEnded, true);
assert.equal(client.calls.length, 1);
assert.equal(client.calls[0].dbName, "admin");
assert.deepEqual(client.calls[0].command, { endSessions: [session.id] });
assert.equal(client.calls[0].options.session, null);

session.endSession();
assert.equal(client.calls.length, 1);
```

---

#### **4.7 Timestamp monotonicity**

##### **What to verify**

The helper methods should only move forward when given a newer value.

##### **Practical note**

These methods expect comparable timestamp-like values. They do not validate input types.

##### **Example pattern**

```js picker
const session = new ClientSession(new FakeClient());

const older = { clusterTime: { greaterThan: () => false } };
const newer = { clusterTime: { greaterThan: () => true } };

session.advanceClusterTime(older);
assert.equal(session.clusterTime, older);

session.advanceClusterTime(newer);
assert.equal(session.clusterTime, newer);
```

> **Note**
> This is purely local-state validation. It does not prove automatic gossip behavior elsewhere, because the shown driver code does not implement that automatically.

---

### **5. Real-client propagation harness**

A real connected client is required to validate **whether specific helper paths actually preserve `options.session`**.

#### **Temporary command tracer**

```js picker
function attachSessionTrace(client) {
  const trace = [];
  const original = client.executeCommand.bind(client);

  client.executeCommand = async (dbName, command, options = {}) => {
    const session = options.session ?? null;
    const commandName = Object.keys(command)[0];

    trace.push({
      dbName,
      commandName,
      hasSession: !!session,
      hasEnded: session?.hasEnded ?? null,
      inTransaction: session?.inTransaction ?? null,
      txnNumber: session?.txnNumber ?? null,
      isStartingTransaction: session?.isStartingTransaction ?? null
    });

    return original(dbName, command, options);
  };

  return {
    trace,
    restore() {
      client.executeCommand = original;
    }
  };
}
```

#### **Why this harness is high-signal**

It tells you, per dispatched command:

* whether the helper preserved `options.session`,
* whether the session was in a transaction at dispatch time,
* and whether the first-command flag was still set at dispatch time.

That is enough to detect nearly every integration bug described in earlier chapters.

> **Warning**
> Use this only in development or tests. It wraps an internal driver method and should not remain in production code.

---

### **6. Session-safe path validation matrix**

The following table lists the paths that should be validated as **session-preserving** based on the current source.

#### **Expected session-preserving paths**

| Operation under test                                 | Expected trace result                                                       | Why                                                           |
| ---------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `db.command({ ping: 1 }, { session })`               | one command with `hasSession: true`                                         | `Db.command(...)` forwards execution options directly         |
| `db.executeDbAdminCommand({ ping: 1 }, { session })` | one command with `hasSession: true`                                         | same forwarding pattern                                       |
| `db.admin().command({ ping: 1 }, { session })`       | one command with `hasSession: true`                                         | same forwarding pattern                                       |
| `collection.execute(cmd, { session })`               | one command with `hasSession: true`                                         | `Collection.execute(...)` forwards execution options directly |
| `collection.find(filter, { session }).next()`        | initial `find` command with `hasSession: true`                              | cursor initialization forwards options                        |
| `collection.findOne(filter, { session })`            | `find` with `hasSession: true`, then `killCursors` with `hasSession: false` | find path preserves session; cursor close does not            |
| `collection.aggregate(pipeline, { session }).next()` | initial `aggregate` command with `hasSession: true`                         | aggregation cursor forwards options                           |
| `db.aggregate(pipeline, { session }).next()`         | initial `aggregate` command with `hasSession: true`                         | DB-level aggregation cursor forwards options                  |
| `collection.watch([], { session }).next()`           | initial `aggregate` command with `hasSession: true`                         | watch is built on change stream + aggregation cursor          |
| `db.watch([], { session }).next()`                   | initial `aggregate` command with `hasSession: true`                         | same                                                          |
| `client.watch([], { session }).next()`               | initial `aggregate` command with `hasSession: true`                         | same                                                          |

#### **Example smoke test**

```js picker
const tracer = attachSessionTrace(client);
const session = client.startSession();

try {
  await db.command({ ping: 1 }, { session });

  console.log(tracer.trace);
  // Expect at least one entry with:
  // { commandName: "ping", hasSession: true }
} finally {
  tracer.restore();
  session.endSession();
}
```

---

### **7. Session-risky path regression matrix**

These are the helpers that should be tested as **risky** or **non-session-preserving** in the current code.

#### **Expected risky helpers**

| Operation under test                                | Expected trace result                             | Reason from source                                                             |
| --------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------ |
| `collection.insertOne(doc, { session })`            | insert dispatch with `hasSession: false`          | `insertMany()` replaces execution options with internal insert payload options |
| `collection.insertMany(docs, { session })`          | insert dispatch with `hasSession: false`          | same                                                                           |
| `collection.updateOne(filter, update, { session })` | update dispatch with `hasSession: false`          | `_update()` calls `this.execute(cmd)` without forwarding execution options     |
| `collection.updateMany(...)`                        | update dispatch with `hasSession: false`          | same                                                                           |
| `collection.replaceOne(...)`                        | update dispatch with `hasSession: false`          | same                                                                           |
| `collection.deleteOne(filter, { session })`         | delete dispatch with `hasSession: false`          | `_delete()` calls `this.execute(cmd)` without forwarding execution options     |
| `collection.deleteMany(...)`                        | delete dispatch with `hasSession: false`          | same                                                                           |
| `collection.remove(...)`                            | delete dispatch with `hasSession: false`          | same                                                                           |
| `collection.distinct(key, filter, { session })`     | distinct dispatch with `hasSession: false`        | `options` are flattened into the command body                                  |
| `collection.countDocuments(filter, { session })`    | count dispatch with `hasSession: false`           | `options` are flattened into the command body                                  |
| `collection.estimatedDocumentCount({ session })`    | count dispatch with `hasSession: false`           | built on `countDocuments(...)`                                                 |
| `collection.findOneAndUpdate(..., { session })`     | `findAndModify` dispatch with `hasSession: false` | execution options are not forwarded as the third argument                      |
| `collection.findOneAndDelete(..., { session })`     | `findAndModify` dispatch with `hasSession: false` | same                                                                           |
| `collection.findAndModify({ session, ... })`        | `findAndModify` dispatch with `hasSession: false` | same                                                                           |
| `cursor.count()` on a session-backed cursor         | count dispatch with `hasSession: false`           | rebuilt count command does not reuse cursor execution options                  |
| `db.createCollection(name, { session })`            | create dispatch with `hasSession: false`          | `options` are flattened into the command body                                  |
| `db.collections({ session })`                       | listCollections dispatch with `hasSession: false` | same                                                                           |
| `db.renameCollection(..., { session })`             | rename dispatch with `hasSession: false`          | client call omits third-argument execution options                             |

> **Warning**
> These are not “maybe” cases in the current source. They should be actively regression-tested if your application depends on sessions or transactions.

#### **Example regression check**

```js picker
const tracer = attachSessionTrace(client);
const session = client.startSession();

try {
  await collection.insertOne({ name: "Ada" }, { session });

  console.log(tracer.trace);
  // Expect the insert command to show hasSession: false
} finally {
  tracer.restore();
  session.endSession();
}
```

---

### **8. First-command transaction validation**

This is the single most important transaction-specific validation in the current driver.

#### **What must be proven**

The **intended** first command in a transaction should consume `session.isStartingTransaction`.

#### **Good validation case**

```js picker
const tracer = attachSessionTrace(client);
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

  const first = tracer.trace[0];

  console.log(first);
  // Expect:
  // commandName: "insert"
  // hasSession: true
  // inTransaction: true
  // isStartingTransaction: true  <-- before original executeCommand clears it

  console.log(session.isStartingTransaction);
  // Expect false after the command returns
} finally {
  tracer.restore();
  if (session.inTransaction) await session.abortTransaction();
  session.endSession();
}
```

#### **Bad validation case**

If the first transactional helper is session-unsafe, the first-command flag remains pending.

```js picker
const tracer = attachSessionTrace(client);
const session = client.startSession();

try {
  session.startTransaction();

  await collection.insertOne({ name: "Ada" }, { session });

  console.log(session.isStartingTransaction);
  // Expected from current source: true

  await session.commitTransaction();

  console.log(tracer.trace);
  // Expected pattern:
  // 1) insert command with hasSession: false
  // 2) commitTransaction command with hasSession: true
} finally {
  tracer.restore();
  session.endSession();
}
```

> **Tip**
> In this driver, the quickest proof that a transaction helper path is correct is:
>
> 1. start a transaction,
> 2. run the intended first command,
> 3. assert `session.isStartingTransaction === false`.

---

### **9. Edge-case validation scenarios**

These are worth adding to CI because they encode behavior that is easy to miss.

#### **9.1 Commit can be the first session-bound command**

##### **Scenario**

No prior session-safe command is executed after `startTransaction()`.

##### **Expected outcome**

`commitTransaction()` becomes the first command that carries session and transaction metadata.

##### **Validation snippet**

```js picker
const tracer = attachSessionTrace(client);
const session = client.startSession();

try {
  session.startTransaction();
  await session.commitTransaction();

  console.log(tracer.trace[0]);
  // Expected:
  // commandName: "commitTransaction"
  // hasSession: true
  // isStartingTransaction: true
} finally {
  tracer.restore();
  session.endSession();
}
```

---

#### **9.2 Abort can be the first session-bound command**

##### **Scenario**

No prior session-safe command is executed after `startTransaction()`.

##### **Expected outcome**

`abortTransaction()` becomes the first command that carries session and transaction metadata.

##### **Validation snippet**

```js picker
const tracer = attachSessionTrace(client);
const session = client.startSession();

try {
  session.startTransaction();
  await session.abortTransaction();

  console.log(tracer.trace[0]);
  // Expected:
  // commandName: "abortTransaction"
  // hasSession: true
  // isStartingTransaction: true
} finally {
  tracer.restore();
  session.endSession();
}
```

---

#### **9.3 `findOne(..., { session })` has split behavior**

##### **Scenario**

`findOne()` is built on a session-preserving `find(...)` cursor, then explicitly closes the cursor.

##### **Expected outcome**

The initial `find` is session-bound, but `killCursors` is not.

##### **Validation snippet**

```js picker
const tracer = attachSessionTrace(client);
const session = client.startSession();

try {
  await collection.findOne({}, { session });

  console.log(tracer.trace);
  // Expected shape:
  // 1) find          -> hasSession: true
  // 2) killCursors   -> hasSession: false
} finally {
  tracer.restore();
  session.endSession();
}
```

---

#### **9.4 Ending a session does not block later dispatch automatically**

##### **Scenario**

A caller reuses an ended session object.

##### **Expected outcome**

`startTransaction()` rejects ended sessions, but later command dispatch paths do not universally enforce `hasEnded`.

##### **Validation snippet**

```js picker
const client = new FakeClient();
const session = new ClientSession(client);

session.endSession();

assert.throws(
  () => session.startTransaction(),
  /Session has ended/
);

// But other methods do not share that same guard in this file.
```

> **Warning**
> Treat ended sessions as dead in application code even where the driver does not strictly enforce it.

---

### **10. CI-ready validation checklist**

#### **Minimum gate for codebases that use sessions without transactions**

| Check                   | Pass condition                                                    |
| ----------------------- | ----------------------------------------------------------------- |
| session construction    | fresh session has expected defaults                               |
| `endSession()` behavior | idempotent, fire-and-forget, `session: null` on delegated command |
| session-safe reads      | `find`, `aggregate`, or `db.command` show `hasSession: true`      |
| unsafe helper awareness | risky helpers are either avoided or explicitly documented         |

#### **Minimum gate for codebases that use transactions**

| Check                               | Pass condition                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| `startTransaction()` guard behavior | exact local errors appear when expected                                               |
| intended first transaction command  | consumes `isStartingTransaction`                                                      |
| commit path                         | `commitTransaction()` delegates to `admin`, clears flags in `finally`                 |
| abort path                          | `abortTransaction()` delegates to `admin`, swallows abort-command error, clears flags |
| helper audit                        | no transaction-critical flow depends on helpers that trace with `hasSession: false`   |
| cleanup order                       | application closes cursors / streams, then settles transaction, then ends session     |

#### **Strict release gate**

For a release that advertises transaction support, the following should all be true:

* ✅ at least one transaction test proves the **intended first application command** is session-bound
* ✅ at least one regression test proves risky helpers are **not** being used in that path
* ✅ cleanup order is explicit in application code
* ✅ no test depends on `withTransaction()` retry behavior, because none exists in this driver
* ✅ the application treats `endSession()` as best-effort, not acknowledgement-strict

---

### **11. A compact enterprise validation script**

The following pattern is a good “one file” validation script for real projects integrating this driver.

```js picker
import { MongoClient } from "#rawmongo";

function attachSessionTrace(client) {
  const trace = [];
  const original = client.executeCommand.bind(client);

  client.executeCommand = async (dbName, command, options = {}) => {
    const session = options.session ?? null;
    trace.push({
      dbName,
      commandName: Object.keys(command)[0],
      hasSession: !!session,
      inTransaction: session?.inTransaction ?? null,
      isStartingTransaction: session?.isStartingTransaction ?? null
    });
    return original(dbName, command, options);
  };

  return {
    trace,
    restore() {
      client.executeCommand = original;
    }
  };
}

const client = await new MongoClient("mongodb://127.0.0.1:27017/test").connect();
const db = client.db();
const users = db.collection("users");
const tracer = attachSessionTrace(client);
const session = client.startSession();

try {
  session.startTransaction();

  await db.command(
    {
      insert: "users",
      documents: [{ name: "Ada Lovelace" }],
      ordered: true
    },
    { session }
  );

  if (session.isStartingTransaction) {
    throw new Error("The first intended transaction command did not consume the start flag");
  }

  await session.commitTransaction();

  console.log(tracer.trace);
} catch (err) {
  if (session.inTransaction) {
    await session.abortTransaction();
  }
  throw err;
} finally {
  tracer.restore();
  session.endSession();
  await client.close();
}
```

#### **Why this script is useful**

It proves three important things at once:

1. the session object works,
2. the chosen command path preserves `{ session }`,
3. the first-command transaction flag is consumed where you expect.

---

### **12. Summary**

`ClientSession` is easy to understand incorrectly if you only test the session object in isolation.

The real release-grade validation rule is:

> **Test the local state machine and the command path together.**

That means:

* unit-test `session.js` with a fake client,
* integration-test real helper paths with an `executeCommand(...)` tracer,
* assert that the intended first transactional command consumes `isStartingTransaction`,
* and keep regression tests around the helper methods that currently flatten or drop execution options.

That gives you a validation suite aligned with the actual RawMongo source, not just with expected MongoDB driver semantics in the abstract.




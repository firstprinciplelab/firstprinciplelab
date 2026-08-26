---
title: API Reference
description: CHAPTER 2 — API Reference & Behavioral Guarantees
section: rawmongo-session
docPath: rawmongo/session
category: API Reference
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Public API Surface**

`src/rawmongo/driver/session.js` exports one public class: `ClientSession`.

#### **Top-level export table**

| Export          | Type  | Purpose                                                             | Stable?     |
| --------------- | ----- | ------------------------------------------------------------------- | ----------- |
| `ClientSession` | Class | Holds logical session state, transaction state, and timestamp state | ✅ Confirmed |

#### **Class member table**

| Member                                | Kind         | Purpose                                               | Returns                  | Notes                                       |
| ------------------------------------- | ------------ | ----------------------------------------------------- | ------------------------ | ------------------------------------------- |
| `constructor(client, options = {})`   | constructor  | Create a new session object                           | `ClientSession` instance | Usually created via `client.startSession()` |
| `startTransaction(options = {})`      | method       | Mark a new transaction as started locally             | `undefined`              | No network I/O                              |
| `commitTransaction()`                 | async method | Send `commitTransaction` via the owning client        | `Promise<void>`          | Resets transaction flags in `finally`       |
| `abortTransaction()`                  | async method | Send `abortTransaction` via the owning client         | `Promise<void>`          | Swallows server abort errors                |
| `withTransaction(fn, options = {})`   | async method | Run a callback inside a transaction helper flow       | `Promise<any>`           | No retry loop                               |
| `endSession()`                        | method       | Mark session ended and send `endSessions` best-effort | `undefined`              | Fire-and-forget; idempotent                 |
| `advanceClusterTime(clusterTime)`     | method       | Update local cluster time if newer                    | `undefined`              | Manual state only                           |
| `advanceOperationTime(operationTime)` | method       | Update local operation time if newer                  | `undefined`              | Manual state only                           |

#### **Events**

`ClientSession` does **not** extend `EventEmitter` and this file emits **no events**.

| Event | Payload | When it fires | Notes                       |
| ----- | ------- | ------------- | --------------------------- |
| None  | —       | —             | No event API is implemented |

#### **Options objects proven by code**

##### **Constructor options**

| Option  | Type | Default | Meaning                     | Notes                                                           |
| ------- | ---- | ------: | --------------------------- | --------------------------------------------------------------- |
| any key | any  |    `{}` | Stored on `session.options` | Stored by reference; not cloned; not interpreted by this module |

##### **Transaction options**

| Option  | Type | Default | Meaning                                                | Notes                                                                                |
| ------- | ---- | ------: | ------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| any key | any  |    `{}` | Stored on `session.txnOptions` by `startTransaction()` | Stored by reference; adjacent code shown does not automatically apply it to commands |

> **Warning**
> Do not confuse this driver-level `ClientSession` with the separate application session system exported from `src/rawmongo/index.js` as `session`, `SessionManager`, `MemoryStore`, `NativeStore`, and `MongoStore`. They are different subsystems.

---

### **2. Public API vs Internal Machinery**

#### **Public API**

The class itself is the public surface of this module:

```js picker
export class ClientSession { ... }
```

In real application code, the intended ergonomic entry point is:

```js picker
const session = client.startSession();
```

That path is implemented in `MongoClient.startSession(options = {})`, which simply returns `new ClientSession(this, options)`.

#### **Important internal machinery**

`ClientSession` becomes operational only when another driver layer forwards it correctly.

The critical integration point is `MongoClient.executeCommand(dbName, command, options)`. When `options.session` exists, the client:

1. injects `lsid`,
2. injects `txnNumber` and `autocommit: false` when `session.inTransaction` is true,
3. injects `startTransaction: true` only for the first command in a transaction,
4. resets `session.isStartingTransaction = false` after that first command.

That means `startTransaction()` alone does **not** talk to MongoDB. It only changes local state.

#### **Not part of the stable ergonomic API**

These fields are plain mutable JavaScript properties, but they behave like internal coordination state rather than a polished user-facing configuration surface:

* `client`
* `options`
* `id`
* `inTransaction`
* `txnNumber`
* `isStartingTransaction`
* `hasEnded`
* `clusterTime`
* `operationTime`
* `txnOptions`

Reading them for diagnostics is reasonable. Writing them directly in application code is not recommended.

> **Note**
> The package-root `src/rawmongo/index.js` does **not** re-export `ClientSession`. The proven module export is the file itself, and the proven application-level factory is `client.startSession()`.

---

### **3. `ClientSession` Constructor**

#### **Signature**

```js picker
new ClientSession(client, options = {})
```

#### **Behavior summary**

| Aspect              | Details                                                                                   |
| ------------------- | ----------------------------------------------------------------------------------------- |
| Parameters          | `client` is required by usage; `options` defaults to `{}`                                 |
| Returns             | A new `ClientSession` instance                                                            |
| Side effects        | Generates a new BSON UUID wrapper and initializes state fields                            |
| Network I/O         | None                                                                                      |
| State changes       | Creates fresh local session state                                                         |
| Throws/errors       | No explicit constructor guard in this file                                                |
| Cleanup             | No automatic cleanup; caller must later call `endSession()` if session lifecycle matters  |
| Runtime environment | Meaningful usage depends on RawMongo driver runtime and a `MongoClient`-compatible object |

#### **Initialized state**

Immediately after construction, the instance contains:

| Field                   | Initial value             | Meaning                                  |
| ----------------------- | ------------------------- | ---------------------------------------- |
| `client`                | provided `client`         | Owning client instance                   |
| `options`               | provided `options`        | Constructor options bag, stored verbatim |
| `id`                    | `{ id: new BSON.UUID() }` | Session identifier wrapper               |
| `inTransaction`         | `false`                   | No active transaction yet                |
| `txnNumber`             | `0`                       | Transaction counter                      |
| `isStartingTransaction` | `false`                   | First-command marker is off              |
| `hasEnded`              | `false`                   | Session has not ended                    |
| `clusterTime`           | `null`                    | No cluster time stored yet               |
| `operationTime`         | `null`                    | No operation time stored yet             |
| `txnOptions`            | not set yet               | Created later by `startTransaction()`    |

#### **Important guarantees**

* `options` is stored **by reference**, not cloned.
* `id` is already wrapped as `{ id: UUID }`.
* No server handshake occurs here.
* The constructor itself does not verify that `client` is connected.

#### **Examples**

##### **Preferred: create via `MongoClient.startSession()`**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const session = client.startSession({ purpose: "request-scope" });

console.log(session.inTransaction); // false
console.log(session.hasEnded);      // false
```

##### **Direct module import**

```js picker
import { MongoClient, ClientSession } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const session = new ClientSession(client, { purpose: "manual-construction" });
```

> **Tip**
> Direct construction is supported by this file, but `client.startSession()` is the clearer entry point because it matches the surrounding driver API.

---

### **4. Transaction Control Methods**

#### **`startTransaction(options = {})`**

##### **Signature**

```js picker
session.startTransaction(options = {})
```

##### **Behavior summary**

| Aspect        | Details                                                                                         |
| ------------- | ----------------------------------------------------------------------------------------------- |
| Parameters    | `options` defaults to `{}`                                                                      |
| Returns       | `undefined`                                                                                     |
| Side effects  | Marks transaction active, marks first-command flag, increments `txnNumber`, stores `txnOptions` |
| Network I/O   | None                                                                                            |
| State changes | `inTransaction = true`, `isStartingTransaction = true`, `txnNumber++`, `txnOptions = options`   |
| Throws/errors | `"Transaction already in progress"` or `"Session has ended"`                                    |
| Cleanup       | None                                                                                            |
| Chainable     | No                                                                                              |

##### **What it actually does**

`startTransaction()` is purely local state mutation. It does **not** send `startTransaction: true` by itself. That marker is consumed later by `MongoClient.executeCommand()` the first time a command is executed with this session.

##### **Examples**

```js picker
const session = client.startSession();

session.startTransaction();

await db.command(
  {
    insert: "users",
    documents: [{ name: "Ada Lovelace" }],
    ordered: true,
  },
  { session }
);

await session.commitTransaction();
```

##### **Confirmed edge behavior**

* Calling it twice without a commit/abort in between throws.
* Calling it after `endSession()` throws.
* The provided `options` object is stored by reference on `session.txnOptions`.

---

#### **`commitTransaction()`**

##### **Signature**

```js picker
await session.commitTransaction()
```

##### **Behavior summary**

| Aspect        | Details                                                                          |
| ------------- | -------------------------------------------------------------------------------- |
| Parameters    | None                                                                             |
| Returns       | `Promise<void>`                                                                  |
| Side effects  | Sends `{ commitTransaction: 1 }` through `client.executeCommand("admin", ...)`   |
| Network I/O   | Yes                                                                              |
| State changes | In `finally`, sets `inTransaction = false` and `isStartingTransaction = false`   |
| Throws/errors | `"No transaction in progress"` or any client/server error from command execution |
| Cleanup       | Clears local transaction flags even when commit fails                            |
| Chainable     | No                                                                               |

##### **What it does not do**

* It does not return the raw command result.
* It does not retry.
* It does not end the session.

##### **Example**

```js picker
const session = client.startSession();

session.startTransaction();

await db.command(
  {
    update: "accounts",
    updates: [
      {
        q: { _id: 1 },
        u: { $set: { active: true } },
        upsert: false,
        multi: false,
      },
    ],
    ordered: true,
  },
  { session }
);

await session.commitTransaction();
```

> **Warning**
> Local transaction flags are cleared even if the commit command throws. That is the runtime behavior of the `finally` block in this file.

---

#### **`abortTransaction()`**

##### **Signature**

```js picker
await session.abortTransaction()
```

##### **Behavior summary**

| Aspect         | Details                                                                        |
| -------------- | ------------------------------------------------------------------------------ |
| Parameters     | None                                                                           |
| Returns        | `Promise<void>`                                                                |
| Side effects   | Sends `{ abortTransaction: 1 }` through `client.executeCommand("admin", ...)`  |
| Network I/O    | Yes                                                                            |
| State changes  | In `finally`, sets `inTransaction = false` and `isStartingTransaction = false` |
| Throws/errors  | `"No transaction in progress"` before command dispatch                         |
| Error handling | Server/client abort errors are swallowed inside the method                     |
| Cleanup        | Best-effort abort; local flags always reset                                    |
| Chainable      | No                                                                             |

##### **Important difference from commit**

`abortTransaction()` suppresses errors thrown by the abort command itself. `commitTransaction()` does not.

##### **Example**

```js picker
const session = client.startSession();

session.startTransaction();

try {
  await db.command(
    {
      insert: "audit",
      documents: [{ event: "demo" }],
      ordered: true,
    },
    { session }
  );

  throw new Error("simulate failure");
} catch (err) {
  await session.abortTransaction();
}
```

---

#### **Transaction state transition table**

| Method                | Requires active transaction? | Requires not-ended session? | Local mutations                                    |
| --------------------- | ---------------------------: | --------------------------: | -------------------------------------------------- |
| `startTransaction()`  |                           No |                         Yes | activates transaction, increments `txnNumber`      |
| `commitTransaction()` |                          Yes |           No explicit check | clears `inTransaction` and `isStartingTransaction` |
| `abortTransaction()`  |                          Yes |           No explicit check | clears `inTransaction` and `isStartingTransaction` |

> **Warning**
> `hasEnded` is checked by `startTransaction()`, but not by `commitTransaction()` or `abortTransaction()`.

---

### **5. `withTransaction(fn, options = {})`**

#### **Signature**

```js picker
await session.withTransaction(fn, options = {})
```

Where `fn` is called as:

```js picker
await fn(session)
```

#### **Behavior summary**

| Aspect         | Details                                                                               |
| -------------- | ------------------------------------------------------------------------------------- |
| Parameters     | `fn` callback, `options` object defaulting to `{}`                                    |
| Returns        | `Promise<callback result>` when callback and commit succeed                           |
| Side effects   | Calls `startTransaction()`, then callback, then commit or abort                       |
| Network I/O    | Depends on callback work plus commit/abort                                            |
| State changes  | Composite of `startTransaction()`, `commitTransaction()`, and `abortTransaction()`    |
| Throws/errors  | Re-throws callback error; may also throw commit error; start-phase guards still apply |
| Cleanup        | Does **not** call `endSession()`                                                      |
| Retry behavior | None                                                                                  |

#### **Execution flow**

1. Start transaction locally.
2. Run `await fn(this)`.
3. If callback succeeds, call `commitTransaction()`.
4. If callback throws and the session is still in a transaction, call `abortTransaction()`, then rethrow the original error.

#### **Important consequences**

* There is **no transient retry loop**.
* If `commitTransaction()` throws, that error becomes the method failure.
* If the callback throws, the original callback error is rethrown after best-effort abort.
* The method passes the same session instance into the callback.

#### **Examples**

##### **Successful transaction helper**

```js picker
const session = client.startSession();

try {
  const result = await session.withTransaction(async (session) => {
    await db.command(
      {
        insert: "orders",
        documents: [{ number: "A-1001" }],
        ordered: true,
      },
      { session }
    );

    return { ok: true };
  });

  console.log(result); // { ok: true }
} finally {
  session.endSession();
}
```

##### **Failure path**

```js picker
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await db.command(
      {
        insert: "orders",
        documents: [{ number: "A-1002" }],
        ordered: true,
      },
      { session }
    );

    throw new Error("business-rule failure");
  });
} catch (err) {
  console.error(err.message); // business-rule failure
} finally {
  session.endSession();
}
```

> **Note**
> `withTransaction()` is a convenience wrapper, not a full transaction-orchestration framework.

---

### **6. `endSession()`**

#### **Signature**

```js picker
session.endSession()
```

#### **Behavior summary**

| Aspect        | Details                                                                        |
| ------------- | ------------------------------------------------------------------------------ |
| Parameters    | None                                                                           |
| Returns       | `undefined`                                                                    |
| Side effects  | Marks `hasEnded = true` and asynchronously dispatches `endSessions: [this.id]` |
| Network I/O   | Yes, but fire-and-forget                                                       |
| State changes | `hasEnded = true` on first call                                                |
| Throws/errors | None from this method; command errors are swallowed                            |
| Cleanup       | Idempotent; repeated calls return immediately                                  |
| Awaitable     | No                                                                             |

#### **Operational behavior**

`endSession()` sends:

```js picker
{
  endSessions: [this.id]
}
```

and explicitly uses `{ session: null }` when delegating to `client.executeCommand(...)` so session injection does not recurse.

#### **What it does not do**

* It does not return a promise you can await.
* It does not clear `inTransaction`.
* It does not abort an active transaction.
* It does not prevent later `commitTransaction()` / `abortTransaction()` calls by local guard alone.

#### **Examples**

##### **Standard cleanup**

```js picker
const session = client.startSession();

try {
  await db.command({ ping: 1 }, { session });
} finally {
  session.endSession(); // fire-and-forget
}
```

##### **Safe repeated cleanup**

```js picker
session.endSession();
session.endSession(); // no-op
```

> **Warning**
> Ending the session is not equivalent to “fully closed and acknowledged by the server.” This module intentionally hides any `endSessions` failure.

---

### **7. Session Time State Methods**

These two methods only manage local state.

#### **`advanceClusterTime(clusterTime)`**

##### **Signature**

```js picker
session.advanceClusterTime(clusterTime)
```

##### **Behavior summary**

| Aspect        | Details                                                                                                                     |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Parameters    | `clusterTime` value                                                                                                         |
| Returns       | `undefined`                                                                                                                 |
| Side effects  | May replace `session.clusterTime`                                                                                           |
| Update rule   | Stores the new value if there is no current value, or if `clusterTime.clusterTime.greaterThan(current.clusterTime)` is true |
| Network I/O   | None                                                                                                                        |
| Throws/errors | No explicit throws in this method                                                                                           |

##### **Example**

```js picker
const a = client.startSession();
const b = client.startSession();

// later, after a has a newer clusterTime:
b.advanceClusterTime(a.clusterTime);
```

#### **`advanceOperationTime(operationTime)`**

##### **Signature**

```js picker
session.advanceOperationTime(operationTime)
```

##### **Behavior summary**

| Aspect        | Details                                                                                               |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| Parameters    | `operationTime` value                                                                                 |
| Returns       | `undefined`                                                                                           |
| Side effects  | May replace `session.operationTime`                                                                   |
| Update rule   | Stores the new value if there is no current value, or if `operationTime.greaterThan(current)` is true |
| Network I/O   | None                                                                                                  |
| Throws/errors | No explicit throws in this method                                                                     |

##### **Example**

```js picker
const a = client.startSession();
const b = client.startSession();

// later, after a has a newer operationTime:
b.advanceOperationTime(a.operationTime);
```

> **Note**
> In the provided codebase, these timestamps are **stored manually only**. No adjacent code shown automatically advances them from server replies or automatically adds them to outgoing commands.

---

### **8. Confirmed Gotchas**

#### **1. Session forwarding is path-dependent**

`ClientSession` only matters when another driver path passes it as `options.session`.

##### **Confirmed session-aware paths**

* `Db.command(command, options)`
* `Collection.find(filter, options)` / cursor execution
* `Collection.aggregate(pipeline, options)` / cursor execution

##### **Confirmed inconsistent paths**

Several `Collection` helpers do **not** forward `options.session` as execution options. Depending on the helper, the session may be dropped entirely or merged into the command object instead of being used for session injection.

For transaction-critical work, the safest proven paths in the provided code are:

* `db.command(..., { session })`
* cursor-backed `find(..., { session })`
* cursor-backed `aggregate(..., { session })`

#### **2. `txnOptions` are stored, not applied**

`startTransaction(options)` records the option bag on `session.txnOptions`, but the shown `MongoClient.executeCommand()` implementation does not read `txnOptions` when building commands. This chapter documents the proven runtime behavior: the options are retained on the session object, not automatically merged into outgoing commands.

#### **3. `hasEnded` is not a universal guard**

Only `startTransaction()` checks `hasEnded`. The file does not impose a general “ended sessions are unusable” rule across every method.

#### **4. `endSession()` does not abort an active transaction**

A session can be marked ended without clearing `inTransaction`. That is the literal behavior of the code.

#### **5. `ClientSession` is not chainable**

None of the public methods return `this`.

#### **6. The `lsid` shape is more nested than the constructor comment suggests**

The constructor creates:

```js picker
session.id = { id: new BSON.UUID() }
```

The shown `MongoClient.executeCommand()` implementation later injects:

```js picker
finalCommand.lsid = { id: session.id }
```

So the effective structure becomes nested more deeply than a plain `{ lsid: { id: UUID } }` shape would suggest. The documentation here follows executable code, not comment intent.

---

### **9. Summary**

`ClientSession` is a small class with a narrow job: hold session identity, track transaction state, expose a convenience transaction wrapper, and keep cluster/operation timestamps. Its behavior is intentionally simple, and most of its real effect comes from adjacent driver code that chooses to forward `{ session }` into `MongoClient.executeCommand()`.

The two practical rules from this chapter are:

1. Use `client.startSession()` as the normal entry point.
2. Use session-aware execution paths that truly forward `options.session`, especially `db.command(..., { session })`, when correctness matters.




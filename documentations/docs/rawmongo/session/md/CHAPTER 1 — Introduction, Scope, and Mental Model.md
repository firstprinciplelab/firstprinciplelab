# **RawMongo — src/rawmongo/driver/session.js Documentation**

## **CHAPTER 1 — Introduction, Scope, and Mental Model**

*(Production-Grade, Enterprise-Level Documentation)*

---

## **Table of Contents**

1. [What this module is](#1-what-this-module-is)
2. [Where it sits in the RawMongo stack](#2-where-it-sits-in-the-rawmongo-stack)
3. [When to use it vs not use it](#3-when-to-use-it-vs-not-use-it)
4. [Export surface at a glance](#4-export-surface-at-a-glance)
5. [Mental model](#5-mental-model)
6. [Lifecycle and state](#6-lifecycle-and-state)
7. [Quick start](#7-quick-start)
8. [Important confirmed behaviors](#8-important-confirmed-behaviors)
9. [Chapter summary](#9-chapter-summary)

---

# **1. What this module is**

`src/rawmongo/driver/session.js` defines **`ClientSession`**, RawMongo’s driver-layer logical session object. It is responsible for holding a logical session identifier (`lsid`), tracking transaction state, storing cluster and operation timestamps, and delegating commit, abort, and session-end commands through the owning `MongoClient`. It is **not** a socket manager, pool, cursor, or event emitter. In normal usage, you obtain it from `MongoClient.startSession()` and then pass it into session-aware operations as `{ session }`.  

This module sits in RawMongo’s **driver layer**. It is lower-level than `Model`, `Mongo`, and `QueryBuilder`, and higher-level than the pool / protocol / auth internals. Its job is coordination state: it makes sure the client can attach session and transaction metadata to commands when the correct execution path is used.  

> **Tip**
> The primary entry point is `client.startSession()`, not `new ClientSession(...)` in application code. The constructor is public in this file, but the surrounding driver already provides the intended factory method. 

---

# **2. Where it sits in the RawMongo stack**

The module participates in this chain:

```text
Application code
    │
    ├─ MongoClient.startSession()
    │        │
    │        └─ ClientSession
    │              ├─ tracks lsid / txnNumber / flags
    │              ├─ startTransaction() flips local state
    │              ├─ commitTransaction() delegates to client
    │              └─ abortTransaction() delegates to client
    │
    └─ Db / Collection / Cursor / direct commands
             │
             └─ MongoClient.executeCommand()
                    ├─ injects lsid
                    ├─ injects txnNumber + autocommit:false
                    └─ sends startTransaction:true once
```

`ClientSession` itself does very little wire work. The actual command mutation happens inside `MongoClient.executeCommand()`, which checks `options.session`, adds `lsid`, and, when a transaction is active, adds `txnNumber`, `autocommit: false`, and a one-shot `startTransaction: true`. 

A practical consequence follows from that design: **starting a transaction is local state only** until some command path actually reaches `MongoClient.executeCommand()` with `{ session }`. `startTransaction()` does not contact the server by itself.  

---

# **3. When to use it vs not use it**

## **Use it when**

| Scenario                                                     | Why this module fits                                               |
| ------------------------------------------------------------ | ------------------------------------------------------------------ |
| You need a logical session ID attached to multiple commands  | `ClientSession` is the holder for `lsid` state                     |
| You need explicit transaction boundaries                     | It tracks `inTransaction`, `txnNumber`, and first-command behavior |
| You want a small convenience wrapper around try/commit/abort | `withTransaction(fn)` is built into the class                      |
| You need to keep cluster or operation times                  | The session stores both values and can advance them manually       |

## **Do not use it when**

| Scenario                                                | Better choice                                                                                                              |   |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | - |
| You are doing ordinary CRUD with no session requirement | Use `Db`, `Collection`, `Model`, or `QueryBuilder` directly                                                                |   |
| You want a fully managed transaction-retry system       | This implementation does **not** implement retry loops or error-label-driven retry policy                                  |   |
| You expect causal consistency to be automatic           | This module stores timing metadata, but the provided driver code does not automatically propagate or advance it            |   |
| You want proof of a package-root `ClientSession` export | The provided `src/rawmongo/index.js` does not re-export `ClientSession`; the proven access path is `client.startSession()` |   |

> **Warning**
> `withTransaction()` in this code is a convenience helper, not a full parity clone of the official MongoDB Node.js driver’s retry-oriented transaction helper. It starts, runs, commits on success, aborts on error, and rethrows. Nothing in this module retries transient failures. 

---

# **4. Export surface at a glance**

Within `src/rawmongo/driver/session.js`, the exported surface is small and direct. 

| Export          | Type  | Purpose                                             | Stable?                   |
| --------------- | ----- | --------------------------------------------------- | ------------------------- |
| `ClientSession` | Class | Holds logical session state and transaction helpers | ✅ Confirmed module export |

> **Note**
> The package index shown in `src/rawmongo/index.js` exports `MongoClient`, `Db`, `Collection`, `Admin`, ORM utilities, migrations, and GridFS types, but not `ClientSession`. That does **not** make this file private; it only means root-level re-export is not established by the provided code. 

---

# **5. Mental model**

Think of `ClientSession` as a **stateful tag object** that travels with commands.

It has three jobs:

1. **Identity** — hold a session identifier.
2. **Transaction coordination** — know whether a transaction is active, what its number is, and whether the next command is the first one.
3. **Timestamp storage** — keep the latest seen cluster and operation times.

It does **not** automatically:

* pin connections,
* retry commits,
* merge transaction options into commands,
* propagate cluster/operation times,
* or enforce a global “ended means unusable” rule across every method.

That last point matters. The class sets `hasEnded`, but only `startTransaction()` checks it. Other methods do not use `hasEnded` as a blanket guard. That is the runtime truth of the file as written. 

## **Flow diagram**

```text
client.startSession()
    ↓
new ClientSession(client, options)
    ↓
session.startTransaction(txnOptions)
    ↓
(no network yet)
    ↓
db.command(..., { session })
    ↓
MongoClient.executeCommand(...)
    ├─ attaches lsid
    ├─ attaches txnNumber
    ├─ attaches autocommit:false
    └─ attaches startTransaction:true once
    ↓
server
    ↓
session.commitTransaction() / session.abortTransaction()
    ↓
admin command via client.executeCommand(...)
    ↓
session.endSession()
    └─ fire-and-forget endSessions
```

## **Public API vs internal machinery**

### **Public API**

The class methods are the intended interface:

* `startTransaction(options = {})`
* `commitTransaction()`
* `abortTransaction()`
* `withTransaction(fn, options = {})`
* `endSession()`
* `advanceClusterTime(clusterTime)`
* `advanceOperationTime(operationTime)`

### **Important internal machinery**

The transaction protocol behavior actually depends on `MongoClient.executeCommand()`, not on `ClientSession` alone. That client method mutates outgoing commands based on the session flags. Without that path, the session is just stored state. 

### **Not part of the stable ergonomic API**

Raw field mutation such as directly writing:

```js
session.inTransaction = true;
session.txnNumber = 99;
session.isStartingTransaction = true;
```

is technically possible in JavaScript, but this file presents those values as coordination state, not as a polished application-level configuration surface. Read them for diagnostics if needed; avoid writing them directly.

> **Warning**
> There is a code/comment mismatch in the `lsid` path. `ClientSession` stores `this.id` as `{ id: new BSON.UUID() }`, but `MongoClient.executeCommand()` later sets `finalCommand.lsid = { id: session.id }`. Runtime therefore produces a nested structure: `lsid: { id: { id: UUID } }`. The comments imply the intended wire shape was `{ lsid: { id: UUID } }`, but the executable code shown currently nests it one level deeper. Documenting the runtime truth is important here.  

---

# **6. Lifecycle and state**

## **State fields**

`ClientSession` initializes the following fields in its constructor. 

| Field                   |             Initial value | Meaning                              | Mutated by                                                             |
| ----------------------- | ------------------------: | ------------------------------------ | ---------------------------------------------------------------------- |
| `client`                |         required argument | Owning `MongoClient`                 | constructor                                                            |
| `options`               |                      `{}` | Session options bag, stored verbatim | constructor                                                            |
| `id`                    | `{ id: new BSON.UUID() }` | Logical session identifier object    | constructor                                                            |
| `inTransaction`         |                   `false` | Whether a transaction is active      | `startTransaction`, `commitTransaction`, `abortTransaction`            |
| `txnNumber`             |                       `0` | Transaction number counter           | `startTransaction`                                                     |
| `isStartingTransaction` |                   `false` | One-shot first-command marker        | `startTransaction`, `MongoClient.executeCommand`, commit/abort cleanup |
| `hasEnded`              |                   `false` | Whether `endSession()` was called    | `endSession`                                                           |
| `clusterTime`           |                    `null` | Latest known cluster time            | `advanceClusterTime`                                                   |
| `operationTime`         |                    `null` | Latest known operation time          | `advanceOperationTime`                                                 |
| `txnOptions`            |     `undefined` until set | Stored transaction options           | `startTransaction`                                                     |

## **Lifecycle phases**

### **1. Construction**

A session is created with a fresh UUID wrapper and clean transaction/timestamp state. No network I/O happens here. `MongoClient.startSession()` is also local-only; it simply returns `new ClientSession(this, options)`.  

### **2. Transaction start**

`startTransaction(options)` checks two conditions:

* no transaction is already active,
* the session has not ended.

It then marks the transaction active, marks the next command as the first transaction command, increments `txnNumber`, and stores the supplied options in `txnOptions`. It does **not** send any command by itself. 

### **3. First session-bound command**

The first command sent through `MongoClient.executeCommand(..., { session })` while `session.inTransaction === true` gets:

* `lsid`
* `txnNumber` as `BSON.Long`
* `autocommit: false`
* `startTransaction: true`

After injection, `MongoClient.executeCommand()` flips `session.isStartingTransaction = false`, so later commands in the same transaction do not carry `startTransaction: true` again. 

### **4. Commit**

`commitTransaction()` throws if no transaction is active. Otherwise it sends `{ commitTransaction: 1 }` against the `admin` database via `client.executeCommand(..., { session: this })`. Whether the command succeeds or throws, the method resets `inTransaction` and `isStartingTransaction` in `finally`. 

### **5. Abort**

`abortTransaction()` also throws if no transaction is active, sends `{ abortTransaction: 1 }` against `admin`, **ignores server errors during abort**, and resets the transaction flags in `finally`. This is intentionally best-effort. 

### **6. End session**

`endSession()` is idempotent. The first call sets `hasEnded = true`, sends `endSessions: [this.id]` to `admin`, explicitly passes `{ session: null }` to avoid recursive session injection, and swallows any resulting error. It does not return a promise. 

---

# **7. Quick start**

## **Minimal, reliable session usage**

The example below uses `Db.command()` on purpose. In the provided code, `Db.command(command, options)` forwards its `options` object directly to `MongoClient.executeCommand()`, making it a clear, session-aware path.  

```js
import { MongoClient } from "./src/rawmongo/index.js";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();
const session = client.startSession();

try {
  const ping = await db.command({ ping: 1 }, { session });
  console.log("session-bound ping ok:", ping.ok);
} finally {
  session.endSession();   // fire-and-forget
  await client.close();
}
```

## **Minimal transaction skeleton**

```js
import { MongoClient } from "./src/rawmongo/index.js";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await db.command(
      {
        insert: "users",
        documents: [{ name: "Ada Lovelace" }],
        ordered: true,
      },
      { session }
    );

    await db.command(
      {
        update: "profiles",
        updates: [
          {
            q: { name: "Ada Lovelace" },
            u: { $set: { active: true } },
            upsert: true,
            multi: false,
          },
        ],
        ordered: true,
      },
      { session }
    );
  });
} finally {
  session.endSession();
  await client.close();
}
```

> **Note**
> `MongoClient.startSession()` does not require a connected client, but any path that reaches `executeCommand()` will throw `Client must be connected before running operations` until `connect()` has completed. Connecting first is the practical rule. 

> **Note**
> The examples above use raw command entry points because they are clearly session-aware in the provided code. Higher-level helper coverage is discussed later in this documentation set.

---

# **8. Important confirmed behaviors**

## **At-a-glance matrix**

| Behavior                    | Runtime truth                                                    | Why it matters                                                     |
| --------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| Session creation            | Local-only, no server handshake                                  | Cheap to allocate; not proof the client is ready                   |
| `startTransaction(options)` | Stores `txnOptions`, flips flags, increments `txnNumber`, no I/O | The transaction begins on the next session-bound command, not here |
| `withTransaction(fn)`       | No retry loop                                                    | Treat it as convenience, not full retry orchestration              |
| Commit                      | Errors propagate, flags still reset                              | Caller can handle failure, but local state is cleared              |
| Abort                       | Server errors are swallowed, flags still reset                   | Best-effort abort can hide server-side failure details             |
| End session                 | Fire-and-forget, swallows errors, returns `undefined`            | Not awaitable cleanup                                              |
| Cluster/operation time      | Stored manually only                                             | Causal-consistency support is incomplete in the shown code         |

## **Two details to keep in mind early**

### **`txnOptions` are stored, not applied**

`startTransaction(options)` writes `this.txnOptions = options`, but the shown `MongoClient.executeCommand()` implementation does not read that field when building outgoing commands. In other words, transaction options are retained on the session object but are not automatically merged into the wire command by the provided code.  

### **Cluster and operation times are manual state**

`advanceClusterTime()` and `advanceOperationTime()` only update local fields when the new value is greater than the current one. The provided driver snippets do not show automatic advancement from server replies or automatic inclusion in outgoing commands. They are storage helpers, not a complete gossip implementation on their own. 

---

# **9. Chapter summary**

`ClientSession` is a small but important coordination object in RawMongo’s driver layer. It holds session identity, tracks transaction flags, exposes a convenience transaction wrapper, and stores timestamp metadata. The object becomes useful only when combined with command paths that actually forward `{ session }` into `MongoClient.executeCommand()`. That separation is the core mental model for the rest of this documentation set.  

The biggest chapter-one takeaway is simple: **this module is state first, protocol second**. `ClientSession` records intent; `MongoClient.executeCommand()` turns that intent into actual command metadata. That design explains both the useful parts of the module and the current limitations you need to understand before using transactions in production.

Reply: “Begin Chapter 2” to continue.

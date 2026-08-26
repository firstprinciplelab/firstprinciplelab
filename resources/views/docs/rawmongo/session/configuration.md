---
title: Configuration
description: CHAPTER 3 — Configuration, Option Forwarding, and Session-Safe Integration
section: rawmongo-session
docPath: rawmongo/session
category: Configuration
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why this chapter matters**

`ClientSession` has a small public API, but its real behavior depends on **how adjacent driver modules forward options**.

That is the central rule for this module:

> **A session only becomes active on the wire when a code path reaches `MongoClient.executeCommand(dbName, command, options)` with `options.session` intact.**

This chapter explains:

* what `ClientSession` actually stores,
* which option bags are parsed vs merely retained,
* which RawMongo driver paths are session-safe,
* which convenience helpers silently drop or flatten session options,
* and which usage patterns are safest in real code.

> **Warning**
> This module accepts “options-shaped” objects in several places, but most of those objects are **not interpreted** by `session.js` itself. For this module, the most important behavior is not the shape of the options bag — it is whether the surrounding call path preserves `options.session`.

---

### **2. The actual configuration surface**

#### **2.1 What `ClientSession` itself really accepts**

`ClientSession` does **not** implement a rich named configuration API.

Instead, the file exposes two generic option bags:

1. **constructor/session options**
2. **transaction options**

Both are accepted and stored. Neither is validated. Neither is cloned. Neither is automatically translated into wire-level command fields by `session.js`.

#### **Options table**

| Surface                                                               | Accepted input                                     | Default | Stored where                             | Interpreted by `session.js`? | Automatically applied to commands?                  |
| --------------------------------------------------------------------- | -------------------------------------------------- | ------: | ---------------------------------------- | ---------------------------- | --------------------------------------------------- |
| `new ClientSession(client, options)` / `client.startSession(options)` | any object                                         |    `{}` | `session.options`                        | No                           | No                                                  |
| `session.startTransaction(options)`                                   | any object                                         |    `{}` | `session.txnOptions`                     | Only stored                  | No                                                  |
| `session.withTransaction(fn, options)`                                | any object                                         |    `{}` | forwarded to `startTransaction(options)` | Only stored via `txnOptions` | No                                                  |
| command execution `options.session`                                   | `ClientSession` or truthy value expected by caller |  absent | not stored by session                    | No                           | **Yes, but only in `MongoClient.executeCommand()`** |
| command execution `options.session = null`                            | explicit null                                      |  absent | not stored by session                    | No                           | Disables session injection on that call             |

#### **2.2 Constructor/session options**

##### **Signature**

```js picker
const session = client.startSession(options);
```

##### **Runtime truth**

The provided object is assigned directly:

```js picker
session.options = options;
```

Nothing in `session.js` reads named keys from that object afterward.

##### **What that means**

* There are **no confirmed named constructor option keys** in this file.
* Passing metadata is allowed.
* Passing official-driver-style session options may look familiar, but this file does not prove they are interpreted.
* Because the object is stored by reference, later external mutation affects `session.options`.

##### **Example**

```js picker
const metadata = { purpose: "request-42" };
const session = client.startSession(metadata);

console.log(session.options.purpose); // "request-42"

metadata.purpose = "request-42-updated";
console.log(session.options.purpose); // "request-42-updated"
```

> **Note**
> This is not necessarily a bug. It is simply the literal behavior of storing the object reference unchanged.

---

#### **2.3 Transaction options**

##### **Signature**

```js picker
session.startTransaction(options);
await session.withTransaction(fn, options);
```

##### **Runtime truth**

`startTransaction(options)` does this:

* checks transaction/end guards,
* sets `inTransaction = true`,
* sets `isStartingTransaction = true`,
* increments `txnNumber`,
* stores `txnOptions = options`.

That is the full confirmed behavior in this module.

##### **What it does *not* do**

It does **not**:

* validate transaction option keys,
* merge them with constructor options,
* inject them into the first command,
* modify commit or abort commands,
* or pass them into `MongoClient.executeCommand()` automatically.

##### **Practical implication**

If you pass:

```js picker
session.startTransaction({
  readConcern: { level: "snapshot" },
  writeConcern: { w: "majority" }
});
```

the proven behavior is only that those values are stored on `session.txnOptions`.

The provided code does **not** show automatic command shaping based on that object.

> **Warning**
> Treat `txnOptions` as **retained metadata**, not as guaranteed wire-level configuration.

---

#### **2.4 Adjacent execution options that matter to session behavior**

Although `ClientSession` itself has very few true configuration knobs, adjacent driver files introduce two important execution-option behaviors.

##### **A. `options.session` in `MongoClient.executeCommand()`**

This is the one execution option that makes the session operational.

When `options.session` is present, the client code injects:

* `lsid`
* `txnNumber` when `session.inTransaction` is true
* `autocommit: false` when `session.inTransaction` is true
* `startTransaction: true` once, on the first in-transaction command

##### **B. `lazyDocuments: true` in cursor execution**

Cursor initialization and `getMore` paths create execution options by shallow-copying cursor options and adding:

```js picker
lazyDocuments: true
```

That means cursor-based session-aware reads also automatically opt into the cursor lazy-deserialization path used by adjacent driver code.

##### **C. internal execution options used by `Collection.insertMany()`**

`insertMany()` does **not** forward the user’s `options` object to `executeCommand()` as execution options. Instead, it sends a separate internal execution-options object containing:

* `documents`
* `identifier`

That is part of why `{ session }` passed to `insertMany()` is dropped in the provided code.

---

### **3. The session propagation contract**

#### **3.1 The only rule that activates the session**

A `ClientSession` becomes visible to the command pipeline only through this pattern:

```js picker
await client.executeCommand(dbName, command, { session });
```

Everything else in the stack is safe or unsafe depending on whether it preserves that third argument.

#### **ASCII flow**

```text picker
client.startSession(options)
    ↓
new ClientSession(client, options)
    ↓
session.startTransaction(txnOptions)
    ↓
(local state only)
    ↓
some driver helper
    ↓
MongoClient.executeCommand(dbName, command, options)
    ↓
if options.session:
    attach lsid
    attach txnNumber when in transaction
    attach autocommit:false when in transaction
    attach startTransaction:true once
    ↓
conn.command(finalCommand, options)
```

#### **3.2 Safe vs unsafe forwarding patterns**

##### **Safe pattern**

A helper is session-safe when it keeps `options` separate from the command document:

```js picker
return client.executeCommand(dbName, command, options);
```

##### **Unsafe pattern: options flattened into the command**

A helper is **not** session-safe when it does this:

```js picker
return db.command({ someCommand: 1, ...options });
```

In that pattern, `session` becomes a plain field inside the command object instead of the execution-options object.

##### **Unsafe pattern: options dropped entirely**

A helper is also **not** session-safe when it does this:

```js picker
return client.executeCommand(dbName, command);
```

because the session never reaches the injection point.

> **Warning**
> A literal `session` field inside the command body is **not** the same as `options.session` in the execution-options object.

---

#### **3.3 First-command transaction behavior**

The first session-bound command after `startTransaction()` gets special treatment:

* `session.isStartingTransaction` begins as `true`,
* `MongoClient.executeCommand()` adds `startTransaction: true`,
* then resets `session.isStartingTransaction = false`.

All later commands in the same transaction still receive session metadata, but not the one-shot `startTransaction: true` flag.

#### **3.4 Explicit suppression with `session: null`**

`endSession()` intentionally sends:

```js picker
{ session: null }
```

when dispatching `endSessions`.

That is a useful internal contract:

* truthy `options.session` enables injection,
* `null` or missing `options.session` disables it.

> **Tip**
> This is a real, code-proven behavior. Advanced internal wrappers can use `session: null` to deliberately bypass session injection when necessary.

---

### **4. Confirmed session-safe and non-session-safe integration points**

#### **4.1 Confirmed session-safe paths**

These code paths preserve execution options in a way that lets `MongoClient.executeCommand()` see `options.session`.

| Path                                                         | Session-safe?         | Why                                                                             |
| ------------------------------------------------------------ | --------------------- | ------------------------------------------------------------------------------- |
| `client.startSession(options)`                               | ✅ Creates the session | Factory path for `ClientSession`                                                |
| `db.command(command, options)`                               | ✅                     | Forwards `options` as the third argument                                        |
| `db.executeDbAdminCommand(command, options)`                 | ✅                     | Forwards `options` as the third argument                                        |
| `db.admin().command(command, options)`                       | ✅                     | Forwards `options` as the third argument                                        |
| admin helpers like `ping()`, `serverStatus()`, `buildInfo()` | ✅                     | Delegate through `admin.command(..., options)`                                  |
| `collection.execute(command, options)`                       | ✅                     | Forwards `options` as the third argument                                        |
| `collection.find(filter, options)`                           | ✅                     | Cursor stores options, then forwards them during `_initialize()` / `_getMore()` |
| `collection.findOne(filter, options)`                        | ✅                     | Built on `find(filter, options)`                                                |
| `collection.aggregate(pipeline, options)`                    | ✅                     | Aggregation cursor forwards execution options                                   |
| `db.aggregate(pipeline, options)`                            | ✅                     | Aggregation cursor forwards execution options                                   |
| `collection.watch(pipeline, options)`                        | ✅                     | `ChangeStream` ultimately uses an aggregation cursor with forwarded options     |
| `db.watch(pipeline, options)`                                | ✅                     | Same forwarding pattern                                                         |
| `client.watch(pipeline, options)`                            | ✅                     | Same forwarding pattern                                                         |

#### **4.2 Confirmed non-session-safe write helpers**

These helpers do **not** preserve user session options as execution options.

| Path                                                  | Session-safe? | Why                                                                                                 |
| ----------------------------------------------------- | ------------- | --------------------------------------------------------------------------------------------------- |
| `collection.insertOne(doc, options)`                  | ❌             | Delegates to `insertMany()`, which does not forward user `options.session`                          |
| `collection.insertMany(docs, options)`                | ❌             | Only `ordered` goes into the command; execution options become internal `{ documents, identifier }` |
| `collection.updateOne(filter, update, options)`       | ❌             | `_update()` eventually calls `this.execute(cmd)` with no separate options                           |
| `collection.updateMany(filter, update, options)`      | ❌             | Same                                                                                                |
| `collection.replaceOne(filter, replacement, options)` | ❌             | Same                                                                                                |
| `collection.deleteOne(filter, options)`               | ❌             | `_delete()` eventually calls `this.execute(cmd)` with no separate options                           |
| `collection.deleteMany(filter, options)`              | ❌             | Same                                                                                                |
| `collection.remove(filter, options)`                  | ❌             | Same                                                                                                |
| `collection.bulkWrite(operations, options)`           | ❌             | Outer options are not threaded through per-operation calls                                          |
| `collection.findOneAndUpdate(...)`                    | ❌             | Extra options are merged into the command body, then sent without execution options                 |
| `collection.findOneAndReplace(...)`                   | ❌             | Built on `findOneAndUpdate(...)`                                                                    |
| `collection.findOneAndDelete(...)`                    | ❌             | Executes command without separate execution options                                                 |
| `collection.findAndModify(options)`                   | ❌             | Merges options into command body, then calls `execute(cmd)`                                         |

> **Warning**
> Passing `{ session }` to the write helpers above does **not** make them transaction-bound in the provided code.

---

#### **4.3 Confirmed non-session-safe count, distinct, and management helpers**

| Path                                                                                                             | Session-safe? | Why                                                                                 |
| ---------------------------------------------------------------------------------------------------------------- | ------------- | ----------------------------------------------------------------------------------- |
| `collection.distinct(key, filter, options)`                                                                      | ❌             | Merges `options` into command body, then calls `execute(cmd)`                       |
| `collection.countDocuments(filter, options)`                                                                     | ❌             | Same                                                                                |
| `collection.estimatedDocumentCount(options)`                                                                     | ❌             | Built on `countDocuments()`                                                         |
| `cursor.count(applySkipLimit)`                                                                                   | ❌             | Calls `client.executeCommand(dbName, cmd)` without passing cursor options           |
| `cursor.size()`                                                                                                  | ❌             | Built on `count()`                                                                  |
| `collection.exists(filter)`                                                                                      | ❌             | Built on `countDocuments()`                                                         |
| `db.createCollection(name, options)`                                                                             | ❌             | Calls `db.command({ create: name, ...options })` without separate execution options |
| `db.dropCollection(name)`                                                                                        | ❌             | No options path for session forwarding                                              |
| `db.collections(options)`                                                                                        | ❌             | Flattens `options` into the command                                                 |
| `db.dropDatabase()`                                                                                              | ❌             | No execution options path exposed                                                   |
| `db.stats(options)`                                                                                              | ❌             | Only `scale` is used in the command                                                 |
| db index helpers (`createIndex`, `createIndexes`, `dropIndex`, `dropIndexes`, `listIndexes`, `indexInformation`) | ❌             | Operate through `db.command(cmd)` without preserving `options.session`              |
| `db.renameCollection(..., options)`                                                                              | ❌             | Calls `client.executeCommand('admin', cmd)` without separate options                |
| `db.addUser(username, password, options)`                                                                        | ❌             | Flattens options into the command                                                   |
| `db.removeUser(username, options)`                                                                               | ❌             | Same                                                                                |
| `collection.hideIndex()` / `unhideIndex()`                                                                       | ❌             | Call `client.executeCommand(dbName, cmd)` without execution options                 |

#### **4.4 Helper methods that depend on what they are built from**

Some convenience helpers inherit safe or unsafe behavior from their underlying primitive.

##### **Helpers that remain session-safe because they delegate to cursor-based reads with `options`**

* `findById(id, options)`
* `findBy(field, value, options)`
* `findByEmail(email, options)`
* `findByUsername(username, options)`
* `findAllBy(field, value, options)`

##### **Helpers that are not session-safe because they delegate to unsafe primitives**

* `upsert(filter, update, options)` → built on `updateOne(...)`
* `exists(filter)` → built on `countDocuments(...)`

##### **Helpers that cannot accept a session because they expose no `options` parameter**

* `pluck(field, filter)`
* `random(size)`
* `latest(limit)`
* `oldest(limit)`
* `chunk(size, callback)`

> **Note**
> Some of those no-`options` helpers are internally built from session-capable cursor operations, but the public helper signature does not expose a way to pass a session.

---

### **5. Recommended usage profiles**

Because `ClientSession` itself has almost no parsed configuration, the safest “presets” are really **path choices**.

#### **5.1 Production-safe transactional write profile**

Use raw command paths that preserve `{ session }`.

| Goal                                      | Recommended API                                                          |
| ----------------------------------------- | ------------------------------------------------------------------------ |
| insert/update/delete inside a transaction | `db.command(..., { session })` or `collection.execute(..., { session })` |
| commit / abort                            | `session.commitTransaction()` / `session.abortTransaction()`             |
| cleanup                                   | `session.endSession()` in `finally`                                      |

##### **Example**

```js picker
import { MongoClient } from "./src/rawmongo/index.js";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();
const users = db.collection("users");
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await db.command(
      {
        insert: "users",
        documents: [{ name: "Ada Lovelace", active: true }],
        ordered: true,
      },
      { session }
    );

    await users.execute(
      {
        update: "users",
        updates: [
          {
            q: { name: "Ada Lovelace" },
            u: { $set: { verified: true } },
            upsert: false,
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

##### **Why this is safe**

Both `db.command()` and `collection.execute()` preserve the third-argument execution options object.

##### **Gotcha**

Do **not** swap those calls for `insertOne()` or `updateOne()` in this codebase when transaction correctness matters.

---

#### **5.2 Session-bound read profile**

For reads, prefer cursor factories that preserve execution options.

##### **Example**

```js picker
const session = client.startSession();

try {
  session.startTransaction();

  const docs = await db
    .collection("users")
    .find({ active: true }, { session })
    .sort({ _id: 1 })
    .limit(10)
    .toArray();

  console.log(docs);

  await session.commitTransaction();
} catch (err) {
  await session.abortTransaction();
  throw err;
} finally {
  session.endSession();
}
```

##### **Why this is safe**

`find()` stores the options on the cursor, and the cursor later forwards those options during command execution.

##### **Gotcha**

`cursor.count()` is **not** session-safe in the provided code, even though `find()` itself is.

---

#### **5.3 Safe count profile**

Use raw `db.command()` for count-like operations that must carry a session.

##### **Example**

```js picker
const session = client.startSession();

try {
  session.startTransaction();

  const result = await db.command(
    {
      count: "users",
      query: { active: true },
    },
    { session }
  );

  console.log(result.n);

  await session.commitTransaction();
} catch (err) {
  await session.abortTransaction();
  throw err;
} finally {
  session.endSession();
}
```

##### **Why this is safer than `countDocuments()`**

`countDocuments()` flattens option keys into the command body and does not preserve `options.session` as execution metadata.

---

#### **5.4 Safe admin-command profile**

Administrative commands should use admin helpers that preserve options.

##### **Example**

```js picker
const session = client.startSession();

try {
  const admin = db.admin();

  const ping = await admin.ping({ session });
  console.log(ping.ok);
} finally {
  session.endSession();
}
```

---

### **6. Known option and integration gotchas**

#### **6.1 `txnOptions` are stored, not enforced**

This is the most important configuration caveat in the module.

```js picker
session.startTransaction({ anyKey: "anyValue" });
console.log(session.txnOptions); // stored
```

That does **not** prove any outgoing command will carry those values.

---

#### **6.2 Session constructor options are opaque storage**

`session.options` is user-visible state, but it is not a proven control plane for session behavior.

Use it as metadata if helpful. Do not assume it configures transport behavior.

---

#### **6.3 Blind option forwarding is part of the design**

`MongoClient.executeCommand()` forwards `options` onward after its own session injection logic. This means:

* there is little validation at this layer,
* typos are not corrected here,
* helper-method option handling matters a lot,
* and internal execution options such as `lazyDocuments`, `documents`, and `identifier` can coexist with user options.

---

#### **6.4 Cursor paths force `lazyDocuments: true`**

Every initial cursor command and every `getMore` created by the cursor code adds `lazyDocuments: true` to execution options.

That is not a `ClientSession` feature, but it is part of the real runtime when you use sessions through cursor-based reads.

---

#### **6.5 `session: null` is a real suppression mechanism**

The session teardown path uses `session: null` intentionally. This proves that:

* “missing session” and “null session” are both non-injection states,
* and the driver uses that fact internally.

---

#### **6.6 Ended sessions are not universally blocked**

`startTransaction()` checks `hasEnded`.

`commitTransaction()` and `abortTransaction()` do not perform the same end-state check.

That does not mean ended-session usage is a good idea. It means the local guards are narrower than a caller might expect.

---

#### **6.7 The safest escape hatch is raw command execution**

When helper coverage is inconsistent, the safest stable rule is:

> **If the operation must be part of a session or transaction, use a path that clearly preserves `options.session`: `db.command(...)`, `admin.command(...)`, or `collection.execute(...)`.**

---

### **7. Summary**

`ClientSession` has a deliberately small confirmed configuration surface:

* session constructor options are stored only,
* transaction options are stored only,
* the real operational switch is `options.session` at command-execution time.

That leads to a practical documentation rule for this module:

> **The correctness of session usage in RawMongo is mostly an integration question, not an option-schema question.**

For this codebase, the most reliable session-aware paths are:

* `db.command(...)`
* `db.admin().command(...)`
* `collection.execute(...)`
* cursor-based reads such as `find(...)` and `aggregate(...)`
* `watch(...)` paths built on aggregation cursors

The paths to avoid for transaction-critical work are the convenience helpers that flatten, reshape, or discard user options before command execution.



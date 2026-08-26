---
title: Sessions
description: CHAPTER 18 — Sessions, Transactions & Execution-Option Boundaries
section: rawmongo-collection
docPath: rawmongo-collection
category: Sessions
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents the exact boundary between `Collection` and RawMongo’s session/transaction machinery. The key rule is simple: `Collection` does **not** implement sessions itself. It can only preserve session semantics when a method ultimately passes `{ session }` as the third argument to `MongoClient.executeCommand(dbName, command, options)`. That distinction matters because different `Collection` methods route options differently: cursors preserve an execution-options path, while many direct helpers merge options into the command body or consume only selected keys.  

---

### **1. The Session Boundary**

#### **1.1 Where sessions are created**

Sessions are created by `MongoClient.startSession(options)`, which returns a `ClientSession`. The session constructor stores the client, options, a generated session id, transaction flags, `txnNumber`, and causal-state fields such as `clusterTime` and `operationTime`.  

```js picker
const session = client.startSession();
```

`Collection` is not involved in session construction. It only receives session objects through method options.

#### **1.2 Where sessions are injected**

`MongoClient.executeCommand(dbName, command, options)` is the injection point. It:

1. throws if the client has no pool
2. acquires a connection
3. creates `finalCommand = { ...command, $db: dbName }`
4. checks `options.session`
5. injects `lsid`
6. injects transaction fields when `session.inTransaction` is true
7. releases the connection in `finally`

The visible injected transaction fields are:

```js picker
finalCommand.lsid = { id: session.id };

if (session.inTransaction) {
  finalCommand.txnNumber = new BSON.Long(session.txnNumber);
  finalCommand.autocommit = false;

  if (session.isStartingTransaction) {
    finalCommand.startTransaction = true;
    session.isStartingTransaction = false;
  }
}
```

 

> **✅ Confirmed**
> Session and transaction fields are injected only when `options.session` reaches `MongoClient.executeCommand()` as the third-argument options object.

---

### **2. Session Lifecycle in the Code**

#### **2.1 `ClientSession` state**

| Field                   | Initial value             | Meaning                                                    |
| ----------------------- | ------------------------- | ---------------------------------------------------------- |
| `client`                | constructor argument      | owning `MongoClient`                                       |
| `options`               | constructor argument      | caller-supplied session options                            |
| `id`                    | `{ id: new BSON.UUID() }` | logical session id container                               |
| `inTransaction`         | `false`                   | whether a transaction is active                            |
| `txnNumber`             | `0`                       | incremented when starting a transaction                    |
| `isStartingTransaction` | `false`                   | tells the next command to include `startTransaction: true` |
| `hasEnded`              | `false`                   | prevents repeated end-session behavior                     |
| `clusterTime`           | `null`                    | causal consistency state holder                            |
| `operationTime`         | `null`                    | causal consistency state holder                            |

The session code also exposes `advanceClusterTime()` and `advanceOperationTime()`, but `Collection` does not call those methods directly.  

#### **2.2 Transaction methods**

| Method                              | Behavior                                                                                                 | Error messages                                             |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `startTransaction(options = {})`    | sets `inTransaction = true`, `isStartingTransaction = true`, increments `txnNumber`, stores `txnOptions` | `"Transaction already in progress"`, `"Session has ended"` |
| `commitTransaction()`               | runs `commitTransaction: 1` against `admin` with `{ session: this }`, then clears transaction flags      | `"No transaction in progress"`                             |
| `abortTransaction()`                | best-effort `abortTransaction: 1` against `admin`, then clears transaction flags                         | `"No transaction in progress"`                             |
| `withTransaction(fn, options = {})` | starts, awaits `fn(this)`, commits on success, aborts on error                                           | propagates callback/commit errors                          |
| `endSession()`                      | marks ended and fire-and-forgets `endSessions: [this.id]` with `{ session: null }`                       | no local throw on repeated call                            |

 

> **⚠️ Needs verification**
> The code initializes `session.id` as `{ id: UUID }`, then `executeCommand()` injects `lsid` as `{ id: session.id }`. That produces a visibly nested shape in this snapshot. Verify the actual runtime command shape before relying on transaction-heavy production behavior.  

---

### **3. Collection Method Session-Routing Matrix**

The table below documents whether a `Collection` method preserves a clean execution-options path for `{ session }`.

#### **3.1 Session-aware by construction**

| Method family                                | Session route                                                                                        | Notes                                             |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `execute(command, options)`                  | passes `options` directly to `MongoClient.executeCommand()`                                          | cleanest path                                     |
| `find(filter, options)`                      | stores options on `FindCursor`; cursor later calls `executeCommand(dbName, cmd, execOptions)`        | cursor command strips `session` from command body |
| `aggregate(pipeline, options)`               | stores options on `AggregationCursor`; cursor later calls `executeCommand(dbName, cmd, execOptions)` | cursor command strips `session` from command body |
| `findOne(filter, options)`                   | delegates to `find(filter, options).limit(1)`                                                        | inherits cursor behavior                          |
| collection-scoped `watch(pipeline, options)` | `ChangeStream` delegates to `collection.aggregate(finalPipeline, options)`                           | inherits aggregation cursor behavior              |

`Collection.execute()` is a direct pass-through to `db.client.executeCommand(...)`. Cursor initialization creates `execOptions` from cursor options and passes those options separately from the command document; `FindCursor._buildFindCommand()` destructures `session` out of command options, and `AggregationCursor._buildAggCommand()` destructures `session` and `noCursorTimeout` out of command options.   

#### **3.2 Not uniformly session-aware**

| Method family                                                  | What happens to options                                                                         | Session implication                                            |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `distinct(key, filter, options)`                               | spreads `...options` into the command body, then calls `execute(cmd)` with no options           | `{ session }` becomes a command field, not execution metadata  |
| `countDocuments(filter, options)`                              | spreads `...options` into the command body, then calls `execute(cmd)` with no options           | same issue                                                     |
| `insertMany(docs, options)`                                    | consumes `ordered` only, then calls `execute(cmd, { documents, identifier })`                   | caller `session` is not forwarded                              |
| `updateOne/updateMany/replaceOne`                              | shared `_update()` consumes `upsert`, `multi`, `ordered`                                        | caller `session` is not forwarded                              |
| `deleteOne/deleteMany/remove`                                  | shared `_delete()` consumes `limit`, `ordered`                                                  | caller `session` is not forwarded                              |
| `findOneAndUpdate/findOneAndDelete`                            | merges extra options into command, calls `client.executeCommand(dbName, cmd)` with no third arg | caller `session` is not forwarded as execution metadata        |
| management helpers using `execute(cmd)` without options        | command body only                                                                               | depends on whether the method passes an options bag separately |
| admin passthroughs using `client.executeCommand("admin", cmd)` | command body only                                                                               | no third-argument session path                                 |

`distinct()` and `countDocuments()` explicitly build commands with `...options` and call `this.execute(cmd)` without the second argument. `insertMany()` uses a special execution payload for documents but does not merge user options into that payload. `findOneAndUpdate()` and `findOneAndDelete()` call `client.executeCommand(this.dbName, cmd)` directly with no execution-options argument.  

> **Warning**
> Passing `{ session }` into a method signature is not enough. The method must preserve `{ session }` into the third argument of `executeCommand()` for RawMongo’s session injection code to run.

---

### **4. Transaction-Safe and Transaction-Risky Patterns**

#### **4.1 Preferred exact-routing pattern**

Use `execute()` when you need precise session and transaction routing.

```js picker
const session = client.startSession();

try {
  session.startTransaction();

  await users.execute(
    {
      insert: users.collectionName,
      documents: [{ email: "ada@example.com" }]
    },
    { session }
  );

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

This example intentionally uses `execute()` because it is the collection method that cleanly preserves the execution-options bag. The command shape must still be valid for RawMongo’s protocol path; the point here is the routing contract, not a recommendation to bypass every helper.  

#### **4.2 Cursor-based session pattern**

```js picker
const session = client.startSession();

try {
  const cursor = users.find(
    { active: true },
    { session, batchSize: 100 }
  );

  for await (const doc of cursor) {
    console.log(doc.email);
    break;
  }

  await cursor.close();
} finally {
  session.endSession();
}
```

Cursor paths are the strongest high-level session path in this module because the cursor layer keeps execution options separate from the command body and forwards them during `_initialize()` and `_getMore()`.  

#### **4.3 Risky direct-helper pattern**

```js picker
const session = client.startSession();

await users.updateOne(
  { email: "ada@example.com" },
  { $set: { active: true } },
  { session }
);
```

This looks natural, but the shared update core does not forward arbitrary options into `executeCommand()` as execution metadata. The visible update command builder consumes only update-relevant fields such as `upsert`, `multi`, and `ordered`. The `session` key is not passed into the client’s third-argument options bag. 

> **Warning**
> Treat direct write-helper transaction participation as **⚠️ Needs verification** in this snapshot. The code does not prove uniform session propagation across those helpers.

---

### **5. Method Classification for Transaction Workflows**

#### **5.1 Green / yellow / red classification**

| Classification           | Methods                                                                                                                    | Reason                                                                        |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| ✅ Best available         | `execute(command, { session })`                                                                                            | clean command/options separation                                              |
| ✅ Strong high-level path | `find(..., { session })`, `aggregate(..., { session })`, `findOne(..., { session })`, collection `watch(..., { session })` | cursor layer forwards execution options                                       |
| ⚠️ Needs verification    | `insertOne`, `insertMany`, `updateOne`, `updateMany`, `replaceOne`, `deleteOne`, `deleteMany`, `bulkWrite`                 | direct write helpers do not uniformly forward caller options                  |
| ⚠️ Needs verification    | `countDocuments`, `distinct`, `findOneAndUpdate`, `findOneAndDelete`, `findAndModify`                                      | options are command-body-oriented or not forwarded as execution metadata      |
| ⚠️ Deployment-dependent  | sharding/admin/search helpers                                                                                              | may require privileges/features and do not uniformly expose execution options |

This is a routing classification, not a MongoDB feature judgment. It reflects only what the provided RawMongo source proves.   

---

### **6. `withTransaction()` With `Collection`**

#### **6.1 What `withTransaction()` does**

`ClientSession.withTransaction(fn, options)` calls:

1. `startTransaction(options)`
2. `await fn(this)`
3. `commitTransaction()`
4. `abortTransaction()` on errors while still in transaction

It does not rewrite your collection calls. Your callback must still pass the session into collection methods whose option routing actually reaches `executeCommand()`. 

#### **6.2 Safer callback pattern**

```js picker
const session = client.startSession();

await session.withTransaction(async (session) => {
  const count = await users.execute(
    {
      count: users.collectionName,
      query: { active: true }
    },
    { session }
  );

  const active = users.find({ active: true }, { session, batchSize: 50 });

  for await (const doc of active) {
    // read inside the transaction/session-aware cursor path
    break;
  }

  await active.close();

  return count;
});
```

This pattern uses only paths that preserve the execution-options bag: `execute()` and cursor-backed reads.

#### **6.3 Pattern to avoid**

```js picker
await session.withTransaction(async (session) => {
  await users.insertOne({ email: "ada@example.com" }, { session });
  await users.updateOne({ email: "ada@example.com" }, { $set: { active: true } }, { session });
});
```

This callback passes `session` syntactically, but the source does not prove that these helpers forward it to `MongoClient.executeCommand()` as execution metadata. Use this only after runtime verification or after changing the helper implementations.

---

### **7. Exact Failure Modes and State Transitions**

#### **7.1 Transaction state errors**

| Operation                                           | Error message                       |
| --------------------------------------------------- | ----------------------------------- |
| `startTransaction()` while already in a transaction | `"Transaction already in progress"` |
| `startTransaction()` after `endSession()`           | `"Session has ended"`               |
| `commitTransaction()` with no active transaction    | `"No transaction in progress"`      |
| `abortTransaction()` with no active transaction     | `"No transaction in progress"`      |

These messages are thrown directly by `ClientSession`.  

#### **7.2 First command in a transaction mutates session state**

When `executeCommand()` sees `session.inTransaction` and `session.isStartingTransaction`, it adds `startTransaction: true` and then sets `session.isStartingTransaction = false`. That means only the first command after `startTransaction()` receives the start flag. 

#### **7.3 Commit and abort clear transaction flags**

`commitTransaction()` and `abortTransaction()` both clear:

```js picker
this.inTransaction = false;
this.isStartingTransaction = false;
```

`abortTransaction()` catches and ignores errors from the abort command itself, then clears state in `finally`. 

#### **7.4 `endSession()` is fire-and-forget**

`endSession()` sets `hasEnded = true`, then calls:

```js picker
this.client
  .executeCommand("admin", { endSessions: [this.id] }, { session: null })
  .catch(() => {});
```

That call deliberately avoids recursive session injection by passing `{ session: null }`, and it suppresses errors. 

---

### **8. Implementation Notes for Fixing Session Propagation**

This section is for maintainers. It documents the change shape that would make more `Collection` helpers session-aware.

#### **8.1 Preserve two separate objects**

Every command-building helper should distinguish:

```js picker
const cmd = { /* MongoDB command body */ };
const execOptions = { session, lazyDocuments, documents, identifier };
```

Do not blindly merge execution metadata into the command body.

#### **8.2 Example: direct command helper pattern**

Current `countDocuments()` command-body pattern:

```js picker
const cmd = {
  count: this.collectionName,
  query: filter,
  ...options,
};

const res = await this.execute(cmd);
```

Session-aware pattern:

```js picker
async countDocuments(filter = {}, options = {}) {
  const { session, ...commandOptions } = options;

  const cmd = {
    count: this.collectionName,
    query: filter,
    ...commandOptions,
  };

  const res = await this.execute(cmd, { session });
  return res.n;
}
```

The current behavior is code-proven; the second block is only a suggested implementation pattern, not the current API. 

#### **8.3 Example: write helper pattern**

Current `insertMany()` consumes only `ordered` and sends documents through a special execution payload. A session-aware form would need to preserve that payload and include `session` alongside it:

```js picker
await this.execute(cmd, {
  documents: preparedDocs,
  identifier: "documents",
  session,
});
```

Again, this is a maintainer note, not current runtime behavior. The current code passes only `{ documents, identifier: "documents" }`. 

#### **8.4 Verify the `lsid` shape before broadening support**

Before expanding session propagation, verify whether `executeCommand()` should inject:

```js picker
finalCommand.lsid = session.id;
```

or:

```js picker
finalCommand.lsid = { id: session.id };
```

The current code uses the second form, while `ClientSession.id` is already an object with an `id` property.  

---

### **9. Practical Guidance**

#### **9.1 Use these rules today**

| Need                                   | Recommended path                                                             |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| Run a session-aware custom command     | `collection.execute(command, { session })`                                   |
| Read with a session                    | `collection.find(filter, { session })` or `aggregate(pipeline, { session })` |
| Read one document with a session       | `findOne(filter, { session })`                                               |
| Watch with session-like option routing | `watch(pipeline, { session })`, because it delegates to aggregation          |
| Transaction-heavy writes               | ⚠️ Verify or patch helper option routing first                               |
| Exact transaction semantics            | build around `execute()` until write helpers preserve execution options      |

#### **9.2 Avoid these assumptions**

| Assumption                                                                        | Reality                                                                            |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| “Every method accepting `options` supports `session`.”                            | False in this snapshot.                                                            |
| “Putting `session` inside `options` always triggers `lsid` injection.”            | Only when it reaches `executeCommand()` as execution metadata.                     |
| “`withTransaction()` automatically makes all collection calls transaction-aware.” | It passes a session to your callback; your calls still need to route it correctly. |
| “Direct write helpers are proven transaction-safe.”                               | Not by the provided source.                                                        |
| “Session support is fully signed off.”                                            | The visible `lsid` shape mismatch needs runtime verification.                      |

---

### **10. Summary**

`Collection` can participate in sessions only through the execution-options boundary defined by `MongoClient.executeCommand()`. The best-proven session paths are `execute()`, cursor-backed reads, aggregation, `findOne()`, and collection-scoped `watch()`. Many direct helpers do not preserve arbitrary caller options into the execution-options bag, so they should not be documented as uniformly transaction-safe. The `ClientSession` class implements transaction state, commit, abort, `withTransaction()`, and fire-and-forget `endSession()`, but this snapshot still has two important caveats: helper-level session propagation is uneven, and the current `lsid` injection shape appears nested. For production transaction workloads, treat the session stack as present but requiring verification or a small routing patch before full support is promised.   

---
title: Behavioral Mismatch Matrix
description: CHAPTER 14 — Behavioral Mismatch Matrix, Naming Pitfalls, and Upgrade-Safe Interpretation
section: rawmongo-session
docPath: rawmongo/session
category: Behavioral Mismatch Matrix
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`ClientSession` is small and readable, but the surrounding driver and ORM layers introduce several places where a method name, comment, or high-level abstraction can suggest stronger guarantees than the code actually provides. This chapter documents those mismatches directly so teams can review, migrate, and debug session-aware code without relying on assumptions borrowed from other MongoDB drivers.  

> **Warning**
> In this codebase, the most dangerous assumption is: “this method accepts `options`, so `{ session }` must survive.” That is not true consistently.

---

### **1. Why this chapter exists**

Earlier chapters documented the confirmed API and the safest integration paths. This chapter focuses on a different problem: **semantic drift between names and runtime behavior**.

That matters because RawMongo exposes several ergonomic layers:

* `MongoClient`
* `Db`
* `Collection`
* `Model`
* `Mongo`
* `QueryBuilder`

At a glance, many of those surfaces look uniformly session-capable. In practice, they are not. `MongoClient.executeCommand(dbName, command, options)` is still the real session activation point, and anything that flattens, replaces, or drops the third `options` argument weakens that behavior.  

---

### **2. Name-vs-reality matrix**

#### **2.1 Core semantic mismatches**

| Surface                       | What the name suggests                               | Code-proven reality                                                                                                           | Why it matters                                                                           |
| ----------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `startTransaction()`          | transaction begins on the server immediately         | only local state changes; no command is sent here                                                                             | the first later session-preserving command is what actually carries transaction metadata |
| `withTransaction()`           | full transaction helper comparable to richer drivers | just `start → callback → commit` or `abort on callback error`; no retry loop, no end-session handling                         | convenient, but intentionally thin                                                       |
| `endSession()`                | complete, awaitable close                            | local `hasEnded = true` plus fire-and-forget `endSessions`; errors are swallowed                                              | session teardown is best-effort, not acknowledgement-strict                              |
| package-root `session` export | driver `ClientSession`                               | separate application session subsystem (`SessionManager`, stores, etc.)                                                       | easy integration mistake                                                                 |
| `new Mongo("users")`          | a wrapper object named `Mongo`                       | constructor returns a raw driver `Collection`                                                                                 | session behavior depends on `Collection`, not on a custom façade                         |
| `Admin.validateCollection()`  | always an admin-database command                     | it executes against `this.db.databaseName`, not forced `'admin'`                                                              | helpful in practice, but different from the class-level description                      |
| `QueryBuilder.get()`          | one consistent query execution path                  | non-aggregation reads pass `_options`; aggregation reads rebuild a pipeline and call `aggregate(pipeline)` without `_options` | internal builder options do not behave uniformly                                         |
| `cursor.isClosed()`           | a callable status method                             | instance property `isClosed` shadows the method name                                                                          | use `cursor.isClosed` as a boolean, not as a reliable callable API                       |

These are not merely documentation quirks. They affect correctness, especially when transactions depend on the **first intended application command** actually being the first session-bound command.       

#### **2.2 The most important example**

`startTransaction()` is the clearest case of “name vs runtime.”

```js picker
const session = client.startSession();
session.startTransaction();
```

A caller might read that as “the transaction has begun on MongoDB.” In this code, it means only:

* `inTransaction = true`
* `isStartingTransaction = true`
* `txnNumber++`
* `txnOptions = options`

The actual command metadata is not injected until a later call reaches `MongoClient.executeCommand(...)` with `options.session`. That later function adds `lsid`, `txnNumber`, `autocommit: false`, and the one-shot `startTransaction: true` flag.  

---

### **3. Options that look transport-level but are not**

Many option bags in this module look like they configure driver behavior directly. Several of them do not.

#### **3.1 Storage-only option bags**

| Option surface                                                        |                              Stored? | Parsed by `session.js`? | Automatically applied to outgoing commands? |
| --------------------------------------------------------------------- | -----------------------------------: | ----------------------: | ------------------------------------------: |
| `client.startSession(options)` / `new ClientSession(client, options)` |                                  Yes |                      No |                                          No |
| `session.startTransaction(options)`                                   |         Yes, on `session.txnOptions` |                      No |                                          No |
| `session.withTransaction(fn, options)`                                | Yes, via `startTransaction(options)` |                      No |                                          No |

That means `session.options` and `session.txnOptions` behave more like retained metadata than like an enforced transport contract. They are real state, but the shown driver code does not automatically merge those values into outgoing commands.  

#### **3.2 Helper options that become command fields instead of execution options**

| Helper                                       | What happens to `options`                                                     |
| -------------------------------------------- | ----------------------------------------------------------------------------- |
| `db.createCollection(name, options)`         | flattened into `{ create: name, ...options }`                                 |
| `db.renameCollection(from, to, options)`     | flattened into command body, then executed without a third `options` argument |
| `collection.countDocuments(filter, options)` | flattened into `{ count, query, ...options }`                                 |
| `collection.distinct(key, filter, options)`  | flattened into `{ distinct, key, query, ...options }`                         |
| `collection.findOneAndUpdate(...)`           | `otherOptions` merged into command body; no third `options` arg               |
| `collection.findOneAndDelete(...)`           | `extraOptions` merged into command body; no third `options` arg               |
| `collection.findAndModify(options)`          | options merged into command body                                              |

This is the architectural boundary that causes many session bugs. The code is still valid JavaScript and still dispatches commands, but it no longer passes `{ session }` where `MongoClient.executeCommand(...)` expects it.  

#### **3.3 Options that are replaced outright**

`collection.insertMany(docs, options)` is the strongest example. It does read `options.ordered`, but the actual execution-options object becomes:

```js picker
{
  documents: preparedDocs,
  identifier: "documents"
}
```

That replacement drops caller execution options such as `{ session }`. `insertOne()` inherits the same behavior because it delegates to `insertMany()`.  

---

### **4. Session-looking APIs that are not equally session-safe**

#### **4.1 Collection helpers: same shape, different guarantees**

The collection API is the main place where naming symmetry can mislead.

| Surface                                             | Looks session-capable because… | Runtime reality                                                  | Safer substitute                                          |
| --------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------- |
| `collection.execute(command, { session })`          | accepts execution options      | genuinely forwards third-arg options                             | keep using it                                             |
| `collection.find(filter, { session })`              | accepts execution options      | genuinely cursor-backed and session-preserving for query/getMore | keep using it                                             |
| `collection.insertOne(doc, { session })`            | accepts `options`              | session lost through `insertMany()` execution path               | `collection.execute({ insert: ... }, { session })`        |
| `collection.updateOne(filter, update, { session })` | accepts `options`              | `_update()` dispatches without separate execution options        | `collection.execute({ update: ... }, { session })`        |
| `collection.deleteOne(filter, { session })`         | accepts `options`              | `_delete()` dispatches without separate execution options        | `collection.execute({ delete: ... }, { session })`        |
| `collection.countDocuments(filter, { session })`    | accepts `options`              | options flattened into command body                              | `db.command({ count: ... }, { session })`                 |
| `collection.findOneAndUpdate(...)`                  | accepts option bag             | command built and executed without third-arg execution options   | `collection.execute({ findAndModify: ... }, { session })` |

This is why two methods that look equally “official” from an API perspective are not equally safe when sessions matter.     

#### **4.2 `findOne()` is split, not uniformly session-bound**

`collection.findOne(filter, options)` uses `find(filter, options).limit(1)` and then closes the cursor afterward. That means:

* the **query phase** uses the cursor path and can preserve session execution options,
* the later **`killCursors` cleanup** path comes from `cursor.close()`, which calls `executeCommand(...)` without reusing cursor execution options.

So `findOne()` is not “all or nothing.” It is a split-behavior helper.  

---

### **5. High-risk ambiguity zones outside `session.js`**

#### **5.1 The package-root `session` export is not the driver session system**

RawMongo’s root index exports a separate application session subsystem:

* `session`
* `SessionManager`
* `MemoryStore`
* `NativeStore`
* `MongoStore`

Those names are close enough to `ClientSession` to confuse readers, but they are not the same feature. Driver sessions still begin only with `MongoClient.startSession()`.  

#### **5.2 `Mongo` is a façade in name, but a raw `Collection` in reality**

`new Mongo(collectionName, options)` resolves a client and database, then returns `client.db(dbName).collection(collectionName)`. That is useful, but it means:

* `Mongo` does not add its own session layer,
* `Mongo.collection("users")` is only as session-safe as the returned `Collection` methods,
* `Mongo.table("users")` immediately shifts into `QueryBuilder`, with its own limitations.  

#### **5.3 `Model` looks transaction-friendly because it accepts `options`**

`Model.create(attributes, options)`, `model.save(options)`, and `model.delete(options)` all accept `options`, but they delegate to:

* `col.insertOne(doc, options)`
* `col.updateOne({ _id }, { $set: set }, options)`
* `col.deleteOne({ _id }, options)`

So they inherit collection-helper transport behavior rather than bypassing it. The real model-level escape hatch is `Model.native()`, which returns the raw `Collection`.  

#### **5.4 `QueryBuilder` is consistent for reads only in the non-aggregation path**

For ordinary reads, `QueryBuilder.get()` uses:

```js picker
this.collection.find(this._filter, this._options).toArray()
```

For aggregation reads, it builds a pipeline and then calls:

```js picker
this.collection.aggregate(pipeline).toArray()
```

without forwarding `_options`. Its write helpers also go through `insertOne`, `insertMany`, `updateMany`, `deleteMany`, and `countDocuments`, none of which make the builder a stable driver-session abstraction.   

> **Warning**
> `QueryBuilder` can look session-ready because it stores `_options`, but the aggregation branch and write branch do not preserve those options uniformly.

---

### **6. Cursor and stream surfaces that need special interpretation**

#### **6.1 Cursor status naming is internally awkward**

`AbstractCursor` sets:

```js picker
this.isClosed = false;
```

and also defines:

```js picker
isClosed() { return this.isClosed; }
```

That means the instance property shadows the method name. In practice, treat `cursor.isClosed` as state, not as a dependable callable method surface.  

#### **6.2 Cursor transport behavior is split by operation**

| Cursor phase                 | Session behavior                                                               |
| ---------------------------- | ------------------------------------------------------------------------------ |
| initial `find` / `aggregate` | execution options preserved                                                    |
| `getMore`                    | execution options preserved                                                    |
| `close()` / `killCursors`    | execution options not reused                                                   |
| `FindCursor.count()`         | builds command from `...this.options`, then executes without third-arg options |

This is another reason why “the cursor has a session” and “every cursor-related command is session-bound” are not equivalent statements.  

#### **6.3 Change streams inherit cursor semantics, not stronger ones**

`ChangeStream` stores `options`, forwards them into aggregation-backed cursors, and even auto-starts streaming when a `'change'` listener is attached. But its `close()` delegates to the underlying cursor close, which inherits the same non-session-bound `killCursors` behavior.  

> **Note**
> Evented change-stream usage is slightly more “magical” than pull mode because the stream loop starts on first `'change'` listener registration.

---

### **7. Comment-vs-execution examples worth remembering**

#### **7.1 `Admin` says “always executed against the 'admin' database”**

That statement is true for `admin.command(...)`, `ping()`, `serverStatus()`, and similar helpers. But `validateCollection(collectionName, options)` explicitly decides to execute against `this.db.databaseName`, not forced `'admin'`. The comments in the file even walk through that design decision. So the class-level statement is not universal across every method in the class.  

#### **7.2 `ClientSession` comment suggests a MongoDB-style wrapped `lsid`**

The constructor creates:

```js picker
this.id = { id: new BSON.UUID() };
```

Then `MongoClient.executeCommand(...)` injects:

```js picker
finalCommand.lsid = { id: session.id };
```

So the runtime nesting is deeper than a reader might expect from the comment alone. The important practical point is not the comment; it is the interaction between `session.id` and the injector.  

---

### **8. Upgrade-safe interpretation rules**

These are the safest reading rules for teams maintaining or adopting this module.

#### **8.1 Review rules**

| Rule                                                                                   | Why it is safe                              |
| -------------------------------------------------------------------------------------- | ------------------------------------------- |
| Trust the third argument to `executeCommand(...)`, not the helper name                 | that is where sessions become real          |
| Treat `db.command(...)` and `collection.execute(...)` as the reference write paths     | they preserve execution options directly    |
| Treat `Model.native()` as the ORM escape hatch                                         | it returns the raw `Collection`             |
| Treat `Mongo.collection(...)` as a collection factory, not as a new session layer      | constructor returns a raw `Collection`      |
| Treat `QueryBuilder` as a convenience read abstraction, not as a transaction authority | aggregation and write paths are not uniform |
| Treat `endSession()` as a signal, not a confirmed close                                | it is fire-and-forget                       |

#### **8.2 Safer reinterpretation of key APIs**

| Surface                    | Safer mental model                               |
| -------------------------- | ------------------------------------------------ |
| `startTransaction()`       | “arm the session for a transaction”              |
| `withTransaction()`        | “callback wrapper around start/commit/abort”     |
| `endSession()`             | “best-effort teardown request”                   |
| `Model.create/save/delete` | “ORM convenience over collection helpers”        |
| `Mongo.table(name)`        | “builder shortcut, not a driver-session surface” |
| `findOne()`                | “session-aware read plus separate cursor close”  |

---

### **9. Practical migration pattern**

When existing code already uses misleadingly convenient helpers, the safest migration is to keep the high-level model or façade for **resolution**, but drop to a session-preserving driver path for the **actual command dispatch**.

#### **Instead of this**

```js picker
await session.withTransaction(async (session) => {
  await User.create({ email: "ada@example.com" }, { session });
});
```

#### **Use this**

```js picker
await session.withTransaction(async (session) => {
  const users = User.native();

  await users.execute(
    {
      insert: users.collectionName,
      documents: [{ email: "ada@example.com" }],
      ordered: true
    },
    { session }
  );
});
```

That pattern matches the code as written:

* session starts on `MongoClient`,
* transaction state lives on `ClientSession`,
* the actual transport path uses a raw `Collection`,
* model hydration can still happen afterward.  

---

### **10. Final takeaway**

The single most useful way to read `src/rawmongo/driver/session.js` and its neighbors is this:

> **RawMongo has several APIs that look symmetrical from the outside, but they are not symmetrical in session behavior.**

The safest production posture is therefore not “memorize every helper.” It is:

1. start sessions on `MongoClient`,
2. keep transaction-critical work on proven session-preserving paths,
3. treat ORM and builder layers as convenience layers unless you deliberately drop to their raw escape hatches,
4. and read method names as **hints**, not as stronger guarantees than the executable code proves.   

Reply: “Begin Chapter 15” to continue.

### **RawMongo — src/rawmongo/driver/session.js Documentation**

#### **CHAPTER 14 — Behavioral Mismatch Matrix, Naming Pitfalls, and Upgrade-Safe Interpretation**

*(Production-Grade, Enterprise-Level Documentation)*

---

`ClientSession` is small and readable, but the surrounding driver and ORM layers introduce several places where a method name, comment, or high-level abstraction can suggest stronger guarantees than the code actually provides. This chapter documents those mismatches directly so teams can review, migrate, and debug session-aware code without relying on assumptions borrowed from other MongoDB drivers.  

> **Warning**
> In this codebase, the most dangerous assumption is: “this method accepts `options`, so `{ session }` must survive.” That is not true consistently.

---

### **1. Why this chapter exists**

Earlier chapters documented the confirmed API and the safest integration paths. This chapter focuses on a different problem: **semantic drift between names and runtime behavior**.

That matters because RawMongo exposes several ergonomic layers:

* `MongoClient`
* `Db`
* `Collection`
* `Model`
* `Mongo`
* `QueryBuilder`

At a glance, many of those surfaces look uniformly session-capable. In practice, they are not. `MongoClient.executeCommand(dbName, command, options)` is still the real session activation point, and anything that flattens, replaces, or drops the third `options` argument weakens that behavior.  

---

### **2. Name-vs-reality matrix**

#### **2.1 Core semantic mismatches**

| Surface                       | What the name suggests                               | Code-proven reality                                                                                                           | Why it matters                                                                           |
| ----------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `startTransaction()`          | transaction begins on the server immediately         | only local state changes; no command is sent here                                                                             | the first later session-preserving command is what actually carries transaction metadata |
| `withTransaction()`           | full transaction helper comparable to richer drivers | just `start → callback → commit` or `abort on callback error`; no retry loop, no end-session handling                         | convenient, but intentionally thin                                                       |
| `endSession()`                | complete, awaitable close                            | local `hasEnded = true` plus fire-and-forget `endSessions`; errors are swallowed                                              | session teardown is best-effort, not acknowledgement-strict                              |
| package-root `session` export | driver `ClientSession`                               | separate application session subsystem (`SessionManager`, stores, etc.)                                                       | easy integration mistake                                                                 |
| `new Mongo("users")`          | a wrapper object named `Mongo`                       | constructor returns a raw driver `Collection`                                                                                 | session behavior depends on `Collection`, not on a custom façade                         |
| `Admin.validateCollection()`  | always an admin-database command                     | it executes against `this.db.databaseName`, not forced `'admin'`                                                              | helpful in practice, but different from the class-level description                      |
| `QueryBuilder.get()`          | one consistent query execution path                  | non-aggregation reads pass `_options`; aggregation reads rebuild a pipeline and call `aggregate(pipeline)` without `_options` | internal builder options do not behave uniformly                                         |
| `cursor.isClosed()`           | a callable status method                             | instance property `isClosed` shadows the method name                                                                          | use `cursor.isClosed` as a boolean, not as a reliable callable API                       |

These are not merely documentation quirks. They affect correctness, especially when transactions depend on the **first intended application command** actually being the first session-bound command.       

#### **2.2 The most important example**

`startTransaction()` is the clearest case of “name vs runtime.”

```js picker
const session = client.startSession();
session.startTransaction();
```

A caller might read that as “the transaction has begun on MongoDB.” In this code, it means only:

* `inTransaction = true`
* `isStartingTransaction = true`
* `txnNumber++`
* `txnOptions = options`

The actual command metadata is not injected until a later call reaches `MongoClient.executeCommand(...)` with `options.session`. That later function adds `lsid`, `txnNumber`, `autocommit: false`, and the one-shot `startTransaction: true` flag.  

---

### **3. Options that look transport-level but are not**

Many option bags in this module look like they configure driver behavior directly. Several of them do not.

#### **3.1 Storage-only option bags**

| Option surface                                                        |                              Stored? | Parsed by `session.js`? | Automatically applied to outgoing commands? |
| --------------------------------------------------------------------- | -----------------------------------: | ----------------------: | ------------------------------------------: |
| `client.startSession(options)` / `new ClientSession(client, options)` |                                  Yes |                      No |                                          No |
| `session.startTransaction(options)`                                   |         Yes, on `session.txnOptions` |                      No |                                          No |
| `session.withTransaction(fn, options)`                                | Yes, via `startTransaction(options)` |                      No |                                          No |

That means `session.options` and `session.txnOptions` behave more like retained metadata than like an enforced transport contract. They are real state, but the shown driver code does not automatically merge those values into outgoing commands.  

#### **3.2 Helper options that become command fields instead of execution options**

| Helper                                       | What happens to `options`                                                     |
| -------------------------------------------- | ----------------------------------------------------------------------------- |
| `db.createCollection(name, options)`         | flattened into `{ create: name, ...options }`                                 |
| `db.renameCollection(from, to, options)`     | flattened into command body, then executed without a third `options` argument |
| `collection.countDocuments(filter, options)` | flattened into `{ count, query, ...options }`                                 |
| `collection.distinct(key, filter, options)`  | flattened into `{ distinct, key, query, ...options }`                         |
| `collection.findOneAndUpdate(...)`           | `otherOptions` merged into command body; no third `options` arg               |
| `collection.findOneAndDelete(...)`           | `extraOptions` merged into command body; no third `options` arg               |
| `collection.findAndModify(options)`          | options merged into command body                                              |

This is the architectural boundary that causes many session bugs. The code is still valid JavaScript and still dispatches commands, but it no longer passes `{ session }` where `MongoClient.executeCommand(...)` expects it.  

#### **3.3 Options that are replaced outright**

`collection.insertMany(docs, options)` is the strongest example. It does read `options.ordered`, but the actual execution-options object becomes:

```js picker
{
  documents: preparedDocs,
  identifier: "documents"
}
```

That replacement drops caller execution options such as `{ session }`. `insertOne()` inherits the same behavior because it delegates to `insertMany()`.  

---

### **4. Session-looking APIs that are not equally session-safe**

#### **4.1 Collection helpers: same shape, different guarantees**

The collection API is the main place where naming symmetry can mislead.

| Surface                                             | Looks session-capable because… | Runtime reality                                                  | Safer substitute                                          |
| --------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------- |
| `collection.execute(command, { session })`          | accepts execution options      | genuinely forwards third-arg options                             | keep using it                                             |
| `collection.find(filter, { session })`              | accepts execution options      | genuinely cursor-backed and session-preserving for query/getMore | keep using it                                             |
| `collection.insertOne(doc, { session })`            | accepts `options`              | session lost through `insertMany()` execution path               | `collection.execute({ insert: ... }, { session })`        |
| `collection.updateOne(filter, update, { session })` | accepts `options`              | `_update()` dispatches without separate execution options        | `collection.execute({ update: ... }, { session })`        |
| `collection.deleteOne(filter, { session })`         | accepts `options`              | `_delete()` dispatches without separate execution options        | `collection.execute({ delete: ... }, { session })`        |
| `collection.countDocuments(filter, { session })`    | accepts `options`              | options flattened into command body                              | `db.command({ count: ... }, { session })`                 |
| `collection.findOneAndUpdate(...)`                  | accepts option bag             | command built and executed without third-arg execution options   | `collection.execute({ findAndModify: ... }, { session })` |

This is why two methods that look equally “official” from an API perspective are not equally safe when sessions matter.     

#### **4.2 `findOne()` is split, not uniformly session-bound**

`collection.findOne(filter, options)` uses `find(filter, options).limit(1)` and then closes the cursor afterward. That means:

* the **query phase** uses the cursor path and can preserve session execution options,
* the later **`killCursors` cleanup** path comes from `cursor.close()`, which calls `executeCommand(...)` without reusing cursor execution options.

So `findOne()` is not “all or nothing.” It is a split-behavior helper.  

---

### **5. High-risk ambiguity zones outside `session.js`**

#### **5.1 The package-root `session` export is not the driver session system**

RawMongo’s root index exports a separate application session subsystem:

* `session`
* `SessionManager`
* `MemoryStore`
* `NativeStore`
* `MongoStore`

Those names are close enough to `ClientSession` to confuse readers, but they are not the same feature. Driver sessions still begin only with `MongoClient.startSession()`.  

#### **5.2 `Mongo` is a façade in name, but a raw `Collection` in reality**

`new Mongo(collectionName, options)` resolves a client and database, then returns `client.db(dbName).collection(collectionName)`. That is useful, but it means:

* `Mongo` does not add its own session layer,
* `Mongo.collection("users")` is only as session-safe as the returned `Collection` methods,
* `Mongo.table("users")` immediately shifts into `QueryBuilder`, with its own limitations.  

#### **5.3 `Model` looks transaction-friendly because it accepts `options`**

`Model.create(attributes, options)`, `model.save(options)`, and `model.delete(options)` all accept `options`, but they delegate to:

* `col.insertOne(doc, options)`
* `col.updateOne({ _id }, { $set: set }, options)`
* `col.deleteOne({ _id }, options)`

So they inherit collection-helper transport behavior rather than bypassing it. The real model-level escape hatch is `Model.native()`, which returns the raw `Collection`.  

#### **5.4 `QueryBuilder` is consistent for reads only in the non-aggregation path**

For ordinary reads, `QueryBuilder.get()` uses:

```js picker
this.collection.find(this._filter, this._options).toArray()
```

For aggregation reads, it builds a pipeline and then calls:

```js picker
this.collection.aggregate(pipeline).toArray()
```

without forwarding `_options`. Its write helpers also go through `insertOne`, `insertMany`, `updateMany`, `deleteMany`, and `countDocuments`, none of which make the builder a stable driver-session abstraction.   

> **Warning**
> `QueryBuilder` can look session-ready because it stores `_options`, but the aggregation branch and write branch do not preserve those options uniformly.

---

### **6. Cursor and stream surfaces that need special interpretation**

#### **6.1 Cursor status naming is internally awkward**

`AbstractCursor` sets:

```js picker
this.isClosed = false;
```

and also defines:

```js picker
isClosed() { return this.isClosed; }
```

That means the instance property shadows the method name. In practice, treat `cursor.isClosed` as state, not as a dependable callable method surface.  

#### **6.2 Cursor transport behavior is split by operation**

| Cursor phase                 | Session behavior                                                               |
| ---------------------------- | ------------------------------------------------------------------------------ |
| initial `find` / `aggregate` | execution options preserved                                                    |
| `getMore`                    | execution options preserved                                                    |
| `close()` / `killCursors`    | execution options not reused                                                   |
| `FindCursor.count()`         | builds command from `...this.options`, then executes without third-arg options |

This is another reason why “the cursor has a session” and “every cursor-related command is session-bound” are not equivalent statements.  

#### **6.3 Change streams inherit cursor semantics, not stronger ones**

`ChangeStream` stores `options`, forwards them into aggregation-backed cursors, and even auto-starts streaming when a `'change'` listener is attached. But its `close()` delegates to the underlying cursor close, which inherits the same non-session-bound `killCursors` behavior.  

> **Note**
> Evented change-stream usage is slightly more “magical” than pull mode because the stream loop starts on first `'change'` listener registration.

---

### **7. Comment-vs-execution examples worth remembering**

#### **7.1 `Admin` says “always executed against the 'admin' database”**

That statement is true for `admin.command(...)`, `ping()`, `serverStatus()`, and similar helpers. But `validateCollection(collectionName, options)` explicitly decides to execute against `this.db.databaseName`, not forced `'admin'`. The comments in the file even walk through that design decision. So the class-level statement is not universal across every method in the class.  

#### **7.2 `ClientSession` comment suggests a MongoDB-style wrapped `lsid`**

The constructor creates:

```js picker
this.id = { id: new BSON.UUID() };
```

Then `MongoClient.executeCommand(...)` injects:

```js picker
finalCommand.lsid = { id: session.id };
```

So the runtime nesting is deeper than a reader might expect from the comment alone. The important practical point is not the comment; it is the interaction between `session.id` and the injector.  

---

### **8. Upgrade-safe interpretation rules**

These are the safest reading rules for teams maintaining or adopting this module.

#### **8.1 Review rules**

| Rule                                                                                   | Why it is safe                              |
| -------------------------------------------------------------------------------------- | ------------------------------------------- |
| Trust the third argument to `executeCommand(...)`, not the helper name                 | that is where sessions become real          |
| Treat `db.command(...)` and `collection.execute(...)` as the reference write paths     | they preserve execution options directly    |
| Treat `Model.native()` as the ORM escape hatch                                         | it returns the raw `Collection`             |
| Treat `Mongo.collection(...)` as a collection factory, not as a new session layer      | constructor returns a raw `Collection`      |
| Treat `QueryBuilder` as a convenience read abstraction, not as a transaction authority | aggregation and write paths are not uniform |
| Treat `endSession()` as a signal, not a confirmed close                                | it is fire-and-forget                       |

#### **8.2 Safer reinterpretation of key APIs**

| Surface                    | Safer mental model                               |
| -------------------------- | ------------------------------------------------ |
| `startTransaction()`       | “arm the session for a transaction”              |
| `withTransaction()`        | “callback wrapper around start/commit/abort”     |
| `endSession()`             | “best-effort teardown request”                   |
| `Model.create/save/delete` | “ORM convenience over collection helpers”        |
| `Mongo.table(name)`        | “builder shortcut, not a driver-session surface” |
| `findOne()`                | “session-aware read plus separate cursor close”  |

---

### **9. Practical migration pattern**

When existing code already uses misleadingly convenient helpers, the safest migration is to keep the high-level model or façade for **resolution**, but drop to a session-preserving driver path for the **actual command dispatch**.

#### **Instead of this**

```js picker
await session.withTransaction(async (session) => {
  await User.create({ email: "ada@example.com" }, { session });
});
```

#### **Use this**

```js picker
await session.withTransaction(async (session) => {
  const users = User.native();

  await users.execute(
    {
      insert: users.collectionName,
      documents: [{ email: "ada@example.com" }],
      ordered: true
    },
    { session }
  );
});
```

That pattern matches the code as written:

* session starts on `MongoClient`,
* transaction state lives on `ClientSession`,
* the actual transport path uses a raw `Collection`,
* model hydration can still happen afterward.  

---

### **10. Final takeaway**

The single most useful way to read `src/rawmongo/driver/session.js` and its neighbors is this:

> **RawMongo has several APIs that look symmetrical from the outside, but they are not symmetrical in session behavior.**

The safest production posture is therefore not “memorize every helper.” It is:

1. start sessions on `MongoClient`,
2. keep transaction-critical work on proven session-preserving paths,
3. treat ORM and builder layers as convenience layers unless you deliberately drop to their raw escape hatches,
4. and read method names as **hints**, not as stronger guarantees than the executable code proves.   


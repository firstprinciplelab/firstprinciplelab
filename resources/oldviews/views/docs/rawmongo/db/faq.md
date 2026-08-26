---
title: FAQ
description: CHAPTER 8 — FAQ and Reference Appendix
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: FAQ
tags: [rawmongo, db, database]
---
*(Production-Grade, Enterprise-Level Documentation)*

---
This chapter closes the `Db` documentation with two goals: answer the most common practical questions directly, and provide a compact appendix you can use as a day-to-day reference. Everything below is derived from the executable module behavior documented in the earlier chapters.

### **1. FAQ**

#### **1.1 Is `Db` expensive to create?**

No. `Db` is lightweight.

Creating a `Db` instance stores:

* `client`
* `databaseName`
* `options`
* `readPreference`
* `readConcern`
* `writeConcern`

It does **not** open sockets, authenticate, create a cursor, or allocate a session.

##### **Example**

```js picker
const db = client.db('app'); // local wrapper only
```

No server command runs here.

---

#### **1.2 Does `db.collection('users')` create the collection on MongoDB?**

No.

`db.collection(name)` only returns a new `Collection` wrapper. It does not create anything on the server and does not check whether the collection exists.

##### **Use this instead when you want server-side creation**

```js picker
await db.createCollection('users');
```

> Warning
> Wrapper creation and server-side creation are separate operations in this module.

---

#### **1.3 What is the difference between `db.admin()` and `db.getSiblingDB('admin')`?**

They return different types.

| Expression                 | Returns | Meaning                                      |
| -------------------------- | ------- | -------------------------------------------- |
| `db.admin()`               | `Admin` | Admin helper object                          |
| `db.getSiblingDB('admin')` | `Db`    | Another database wrapper targeting `"admin"` |

Use `db.admin()` when you want admin helper methods such as `ping()` or `serverStatus()`. Use `getSiblingDB('admin')` when you want another `Db` instance.

---

#### **1.4 Does `Db` cache collection wrappers or admin helpers?**

No.

Each call creates a fresh object.

##### **Example**

```js picker
const a = db.collection('users');
const b = db.collection('users');

console.log(a === b); // false
```

The same is true for `db.admin()` and `db.getSiblingDB(name)`.

---

#### **1.5 How do I safely pass a `session` or other execution options?**

Use one of the methods that forwards execution options separately:

* `db.command(command, options)`
* `db.runCommand(command, options)`
* `db.executeDbAdminCommand(command, options)`
* `db.admin().command(command, options)`

Many convenience helpers do **not** do this. They merge `options` into the command document instead.

##### **Safe pattern**

```js picker
const session = client.startSession();

try {
  await db.command({ create: 'audit_log' }, { session });
} finally {
  session.endSession();
}
```

> Warning
> `db.createCollection('audit_log', { session })` does **not** provide the same execution semantics as the raw `command()` form.

---

#### **1.6 Are `readPreference`, `readConcern`, and `writeConcern` automatically applied because they are stored on `Db`?**

No, not by this file.

The constructor stores those fields on the `Db` instance, but `Db.command()` does not automatically merge them into every outgoing command.

##### **What the code proves**

* `db.readPreference` exists
* `db.readConcern` exists
* `db.writeConcern` exists
* automatic per-command injection is **not** implemented in `db.js`

##### **Safer approach**

Pass command-level options or cursor options explicitly where needed.

---

#### **1.7 What is the difference between `collections()`, `getCollectionInfos()`, and `getCollectionNames()`?**

They serve different shapes.

| Method                 | Returns              | Best for                            |
| ---------------------- | -------------------- | ----------------------------------- |
| `collections()`        | `Collection[]`       | Immediate collection wrappers       |
| `getCollectionInfos()` | raw metadata objects | Inspecting collection/view metadata |
| `getCollectionNames()` | `string[]`           | Names only                          |

##### **Practical rule**

* Need wrappers: use `collections()`
* Need metadata: use `getCollectionInfos()`
* Need names only: use `getCollectionNames()`

---

#### **1.8 Does `createIndexes()` mutate my input?**

Yes.

If an index spec is missing `name`, `createIndexes()` writes a generated `name` back onto the original spec object.

##### **Example**

```js picker
const specs = [{ key: { email: 1 } }];

await db.createIndexes('users', specs);

console.log(specs);
// current implementation adds name: 'email_1'
```

##### **Safe pattern if you reuse specs elsewhere**

```js picker
await db.createIndexes(
  'users',
  specs.map(spec => ({ ...spec }))
);
```

---

#### **1.9 Does `db.watch()` start immediately?**

No.

`db.watch()` returns a `ChangeStream` object immediately, but the underlying cursor starts only when:

* you add a `'change'` listener, or
* you call `next()`, `hasNext()`, or iterate it

##### **Example**

```js picker
const stream = db.watch(); // no server I/O yet
```

---

#### **1.10 Can I mix event mode and async iteration on the same `ChangeStream`?**

You should not.

Both modes share the same underlying cursor and the same `resumeToken`. The current implementation does not provide separate coordination for mixed consumption.

##### **Recommended rule**

Pick one mode per stream:

* event mode: `stream.on('change', handler)`
* iterator mode: `for await (const change of stream)`

---

#### **1.11 Does `db.logout()` close the connection? Does `db.authenticate()` work?**

`logout()` does **not** close the client.
`authenticate()` does **not** work.

##### **Exact behavior**

| Method           | Current behavior    |
| ---------------- | ------------------- |
| `authenticate()` | always throws       |
| `logout()`       | returns `{ ok: 1 }` |

##### **Exact thrown message**

```text
authenticate() is not supported. Provide auth credentials in connection string.
```

Use credentials in the MongoDB URI and close the client with `client.close()` when you actually want to disconnect.

---

#### **1.12 Why did `client.db()` return `"test"` instead of the database in my URI?**

Because timing matters.

`MongoClient.db(dbName)` defaults to the parsed URI database name **only after** `connect()` has parsed and stored the URL. Before that, the fallback is `"test"`.

##### **Example**

```js picker
const client = new MongoClient('mongodb://127.0.0.1:27017/app');

console.log(client.db().getName()); // "test"

await client.connect();

console.log(client.db().getName()); // "app"
```

---

#### **1.13 When should I use `db.command()` instead of a convenience helper?**

Use `db.command()` when you need:

* exact command shape
* separate execution options such as `session`
* predictable override behavior
* lower-level access without helper transformations

Use convenience helpers when you want their fixed shape and do not need execution-option control.

##### **Good rule of thumb**

If correctness depends on where `options` goes, use `db.command()`.

---

#### **1.14 Does `listIndexes()` return every index from the server?**

Not necessarily.

The current implementation returns only:

```js picker
res.cursor?.firstBatch || []
```

That means it does not iterate beyond the first returned batch.

##### **Practical consequence**

* `listIndexes()` is useful for ordinary cases
* `indexInformation()` inherits the same limitation
* for unusually large result sets, rely on a lower-level command/cursor path if complete iteration matters

---

#### **1.15 Why does `cursor.isClosed()` not behave like a normal method on returned aggregation cursors?**

Because the instance property shadows the prototype method name.

The current cursor implementation sets:

```js picker
this.isClosed = false;
```

That shadows the method name `isClosed()` defined on the prototype.

##### **Use this instead**

```js picker
if (cursor.isClosed) {
  // closed
}
```

---

### **2. Reference Appendix**

#### **2.1 Export reference**

| Export | Type  | Purpose                                         | Stable?  |
| ------ | ----- | ----------------------------------------------- | -------- |
| `Db`   | Class | Database-scoped command hub and wrapper factory | ✅ Public |

---

#### **2.2 Full method signature index**

| Method                | Signature                                                      | Target     | Immediate or lazy | Returns                 | Notes                                            |
| --------------------- | -------------------------------------------------------------- | ---------- | ----------------- | ----------------------- | ------------------------------------------------ |
| constructor           | `new Db(client, databaseName, options = {})`                   | local only | immediate         | `Db`                    | Stores instance state only                       |
| collection            | `collection(name, options = {})`                               | local only | immediate         | `Collection`            | No I/O, no existence check                       |
| createCollection      | `createCollection(name, options = {})`                         | current db | immediate         | `Promise<object>`       | Merges `options` into command                    |
| dropCollection        | `dropCollection(name)`                                         | current db | immediate         | `Promise<object>`       | Sends `{ drop: name }`                           |
| renameCollection      | `renameCollection(fromCollection, toCollection, options = {})` | `admin`    | immediate         | `Promise<object>`       | Same-db namespace strings by default             |
| collections           | `collections(options = {})`                                    | current db | immediate         | `Promise<Collection[]>` | Wraps `listCollections` results                  |
| dropDatabase          | `dropDatabase()`                                               | current db | immediate         | `Promise<object>`       | Sends `{ dropDatabase: 1 }`                      |
| stats                 | `stats(options = {})`                                          | current db | immediate         | `Promise<object>`       | Only `options.scale` is read                     |
| command               | `command(command, options = {})`                               | current db | immediate         | `Promise<object>`       | Core low-level entry point                       |
| admin                 | `admin()`                                                      | local only | immediate         | `Admin`                 | No I/O                                           |
| executeDbAdminCommand | `executeDbAdminCommand(command, options = {})`                 | `admin`    | immediate         | `Promise<object>`       | Admin escape hatch                               |
| createIndex           | `createIndex(collectionName, indexSpec, options = {})`         | current db | immediate         | `Promise<object>`       | Wraps one-spec `createIndexes()`                 |
| createIndexes         | `createIndexes(collectionName, indexSpecs, options = {})`      | current db | immediate         | `Promise<object>`       | Mutates missing `name` fields                    |
| dropIndex             | `dropIndex(collectionName, indexName, options = {})`           | current db | immediate         | `Promise<object>`       | Merges `options` into command                    |
| dropIndexes           | `dropIndexes(collectionName, options = {})`                    | current db | immediate         | `Promise<object>`       | Calls `dropIndex(..., '*', options)`             |
| listIndexes           | `listIndexes(collectionName, options = {})`                    | current db | immediate         | `Promise<object[]>`     | Returns only `firstBatch`                        |
| indexInformation      | `indexInformation(collectionName, options = {})`               | current db | immediate         | `Promise<object>`       | Reduced name-to-key map                          |
| addUser               | `addUser(username, password, options = {})`                    | current db | immediate         | `Promise<object>`       | Default roles logic, then spreads `options` last |
| removeUser            | `removeUser(username, options = {})`                           | current db | immediate         | `Promise<object>`       | Sends `dropUser`                                 |
| authenticate          | `authenticate()`                                               | none       | immediate         | throws                  | Unsupported compatibility stub                   |
| logout                | `logout()`                                                     | none       | immediate         | `Promise<object>`       | Returns `{ ok: 1 }`                              |
| watch                 | `watch(pipeline = [], options = {})`                           | current db | lazy              | `ChangeStream`          | Underlying cursor starts later                   |
| aggregate             | `aggregate(pipeline, options = {})`                            | current db | lazy              | `AggregationCursor`     | Uses synthetic namespace ending in `.1`          |
| getMongo              | `getMongo()`                                                   | local only | immediate         | `MongoClient`           | Returns the stored client                        |
| getName               | `getName()`                                                    | local only | immediate         | `string`                | Returns `databaseName`                           |
| getCollection         | `getCollection(name)`                                          | local only | immediate         | `Collection`            | Alias for `collection(name)`                     |
| getSiblingDB          | `getSiblingDB(name)`                                           | local only | immediate         | `Db`                    | Delegates to `client.db(name)`                   |
| runCommand            | `runCommand(command, options = {})`                            | current db | immediate         | `Promise<object>`       | Alias for `command()`                            |
| createView            | `createView(name, source, pipeline, options = {})`             | current db | immediate         | `Promise<object>`       | Merges `options` into command                    |
| getCollectionInfos    | `getCollectionInfos(filter = {}, options = {})`                | current db | immediate         | `Promise<object[]>`     | Raw `listCollections` metadata                   |
| getCollectionNames    | `getCollectionNames()`                                         | current db | immediate         | `Promise<string[]>`     | Maps names from `getCollectionInfos()`           |
| listCommands          | `listCommands()`                                               | current db | immediate         | `Promise<object>`       | Sends `listCommands: 1`                          |
| getProfilingStatus    | `getProfilingStatus()`                                         | current db | immediate         | `Promise<object>`       | Sends `profile: -1`                              |
| setProfilingLevel     | `setProfilingLevel(level, options = {})`                       | current db | immediate         | `Promise<object>`       | Merges `options` into command                    |
| getLogComponents      | `getLogComponents()`                                           | `admin`    | immediate         | `Promise<object>`       | No helper-level `options`                        |
| setLogLevel           | `setLogLevel(level, component)`                                | `admin`    | immediate         | `Promise<object>`       | No helper-level `options`                        |
| printShardingStatus   | `printShardingStatus()`                                        | none       | immediate         | `undefined`             | Warning-only shell helper                        |
| commandHelp           | `commandHelp(command)`                                         | none       | immediate         | `undefined`             | Warning-only shell helper                        |

---

#### **2.3 Method families by behavior**

##### **Wrapper factories**

| Methods                           | Return type  | I/O now? |
| --------------------------------- | ------------ | -------- |
| `collection()`, `getCollection()` | `Collection` | No       |
| `admin()`                         | `Admin`      | No       |
| `getSiblingDB()`                  | `Db`         | No       |

##### **Immediate command helpers**

| Methods                                                                                                     | Return type              |
| ----------------------------------------------------------------------------------------------------------- | ------------------------ |
| `command()`, `runCommand()`, `executeDbAdminCommand()`                                                      | raw command reply object |
| `createCollection()`, `dropCollection()`, `renameCollection()`, `dropDatabase()`, `stats()`, `createView()` | raw command reply object |
| `createIndex()`, `createIndexes()`, `dropIndex()`, `dropIndexes()`                                          | raw command reply object |
| `listCommands()`, `getProfilingStatus()`, `setProfilingLevel()`, `getLogComponents()`, `setLogLevel()`      | raw command reply object |
| `addUser()`, `removeUser()`                                                                                 | raw command reply object |

##### **Immediate transformed helpers**

| Methods                | Return type    | Transformation                                   |
| ---------------------- | -------------- | ------------------------------------------------ |
| `collections()`        | `Collection[]` | wraps each `info.name`                           |
| `getCollectionInfos()` | `object[]`     | raw `firstBatch`                                 |
| `getCollectionNames()` | `string[]`     | maps `info.name`                                 |
| `listIndexes()`        | `object[]`     | raw `firstBatch`                                 |
| `indexInformation()`   | `object`       | reduces to `{ [name]: Object.entries(idx.key) }` |

##### **Lazy resource factories**

| Methods       | Return type         | Starts later? |
| ------------- | ------------------- | ------------- |
| `aggregate()` | `AggregationCursor` | Yes           |
| `watch()`     | `ChangeStream`      | Yes           |

---

#### **2.4 Execution-option forwarding cheat sheet**

This is the most operationally important appendix table.

| Method                                    | Separate execution options supported?  | How `options` is treated                                                |
| ----------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------- |
| `command(command, options)`               | ✅ Yes                                  | forwarded separately to `executeCommand()`                              |
| `runCommand(command, options)`            | ✅ Yes                                  | same as `command()`                                                     |
| `executeDbAdminCommand(command, options)` | ✅ Yes                                  | forwarded separately to `executeCommand()`                              |
| `aggregate(pipeline, options)`            | ✅ Yes, via cursor execution            | `session` becomes a real execution option through cursor initialization |
| `watch(pipeline, options)`                | ✅ Yes, via underlying cursor execution | `session` is forwarded into the underlying aggregation cursor           |
| Most other helpers                        | ❌ No                                   | `options` is merged into the command document or ignored                |

> Warning
> If the method builds `{ ...options }` into a command object, do not assume `options.session` behaves like an execution option.

---

#### **2.5 Known caller-visible mutation points**

| Method                       | What mutates                  | Why it matters                                                           |
| ---------------------------- | ----------------------------- | ------------------------------------------------------------------------ |
| `createIndexes()`            | original spec objects         | Missing `name` is added in place                                         |
| `createIndex()`              | wrapped temporary spec object | Original `indexSpec` key object is not directly rewritten by this method |
| returned `AggregationCursor` | internal execution state      | `id`, `batch`, `options`, `isClosed`, transforms can change over time    |
| returned `ChangeStream`      | internal stream state         | `cursor`, `resumeToken`, `isClosed` can change over time                 |

`Db` itself does not mutate its own core fields during method calls after construction.

---

#### **2.6 Exact visible messages**

##### **Thrown error**

```text
authenticate() is not supported. Provide auth credentials in connection string.
```

##### **Warning messages**

```text
RawMongo: printShardingStatus() is a shell-only helper. Use getSiblingDB('config') to inspect sharding.
```

```text
RawMongo: commandHelp() is a shell-only documentation helper.
```

##### **Common downstream error from the client**

```text
Client must be connected before running operations
```

##### **Possible downstream pool-layer error**

```text
Connection pool wait queue timeout
```

> Note
> The last two messages originate below `Db`, but they are the most likely operational errors surfaced while using it.

---

#### **2.7 Stable public API vs compatibility-oriented surface**

| Category                                        | Members                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Core public driver API                          | `collection`, `command`, `runCommand`, `createCollection`, `dropCollection`, `renameCollection`, `collections`, `dropDatabase`, `stats`, `createView`, `getCollectionInfos`, `getCollectionNames`, index helpers, `watch`, `aggregate`, `listCommands`, profiling helpers, logging helpers |
| Public shell-parity helpers                     | `getMongo`, `getName`, `getCollection`, `getSiblingDB`                                                                                                                                                                                                                                     |
| Compatibility / legacy / shell-adjacent helpers | `executeDbAdminCommand`, `addUser`, `removeUser`, `authenticate`, `logout`, `printShardingStatus`, `commandHelp`                                                                                                                                                                           |

`executeDbAdminCommand()` is callable and useful, but the code comment marks it as an internal/legacy helper.

---

#### **2.8 Runtime assumptions**

| Assumption                                      | Confirmed?   | Notes                                                       |
| ----------------------------------------------- | ------------ | ----------------------------------------------------------- |
| Node/server runtime                             | ✅            | Uses driver-side network, pooling, sessions, `EventEmitter` |
| Connected client required for networked methods | ✅            | Enforced by the underlying client                           |
| Browser runtime support                         | ⚠️ Not shown | Nothing in this file suggests browser targeting             |
| Automatic `Db` cleanup method                   | ❌            | No `db.close()` exists                                      |
| Authentication through `Db.authenticate()`      | ❌            | Explicitly unsupported                                      |
| Resource cleanup ownership                      | ✅            | Owned by client, cursors, and change streams                |

---

#### **2.9 Integration appendix**

| Adjacent module     | How `Db` connects to it                                                                   | What you get back                           |
| ------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------- |
| `MongoClient`       | `client.db(name)` constructs `Db`; `Db` routes commands through `client.executeCommand()` | database-scoped driver object               |
| `Collection`        | `db.collection(name)` and `db.getCollection(name)` construct it                           | document-scoped CRUD/helper object          |
| `Admin`             | `db.admin()` constructs it                                                                | admin helper object                         |
| `AggregationCursor` | `db.aggregate()` constructs it directly                                                   | lazy db-scoped cursor                       |
| `ChangeStream`      | `db.watch()` constructs it directly                                                       | lazy db-scoped change stream                |
| `Mongo`             | `Mongo.db(name)` returns `client.db(name)` after client wiring                            | higher-level entry that still lands on `Db` |

---

#### **2.10 One-page decision guide**

| You need to…                                    | Use this                                               |
| ----------------------------------------------- | ------------------------------------------------------ |
| run a raw db command                            | `db.command()`                                         |
| run a raw admin command                         | `db.executeDbAdminCommand()` or `db.admin().command()` |
| create a collection wrapper only                | `db.collection(name)`                                  |
| explicitly create a collection on the server    | `db.createCollection(name)`                            |
| list wrappers for collections                   | `db.collections()`                                     |
| inspect collection metadata                     | `db.getCollectionInfos()`                              |
| get only collection names                       | `db.getCollectionNames()`                              |
| manage indexes by collection name               | db index helpers                                       |
| open a database-wide aggregation                | `db.aggregate()`                                       |
| open a database-wide change stream              | `db.watch()`                                           |
| access another database through the same client | `db.getSiblingDB(name)`                                |
| disconnect from MongoDB                         | `client.close()`                                       |

### **3. Final Notes for This Module**

`Db` is intentionally small. Its main responsibilities are:

* holding a database name
* routing commands through the connected client
* creating collection/admin/cursor/stream wrappers
* exposing a shell-like database API where helpful

The most important production rule remains the same across the whole module:

> **Use convenience helpers for ergonomics, and use `db.command()` / `executeDbAdminCommand()` when execution semantics matter.**
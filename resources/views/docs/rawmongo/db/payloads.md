---
title: Effective Command Payloads
description: HAPTER 13 — Effective Command Payloads and Server Call Templates
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Effective Command Payloads
tags: [rawmongo, db, database]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is a source-level payload reference for `Db`. It answers a narrow but important question: **what command document does each `Db` helper actually construct before execution, which database does it target, and what shape comes back?** Earlier chapters explained the API and semantics. This chapter compresses that into exact helper-to-command mappings.

### **1. How to Read This Chapter**

The templates below use placeholders like:

* `<db>` for the current database name
* `<coll>` for a collection name
* `<pipeline>` for an aggregation pipeline array
* `<options...>` for command fields created from the helper’s `options` object

Unless stated otherwise, the shown command document is the one built by `Db` or its returned cursor helper **before** `MongoClient.executeCommand()` injects transport-level fields such as `$db`, and before it injects session/transaction fields on methods that truly preserve separate execution options.

> Note
> Two layers are involved in most real calls:
>
> 1. `Db` builds a command document or wrapper.
> 2. `MongoClient.executeCommand()` adds `$db`, may add `lsid`, may add transaction fields, then sends it.

### **2. Direct Pass-Through Methods**

These are the cleanest methods in `Db` because they do not reshape the command beyond routing it to the target database.

#### **2.1 `command()` and `runCommand()`**

| Helper                            | Target DB | Built command     | Separate execution options? | Return shape     |
| --------------------------------- | --------- | ----------------- | --------------------------- | ---------------- |
| `db.command(command, options)`    | `<db>`    | exactly `command` | ✅ Yes                       | raw reply object |
| `db.runCommand(command, options)` | `<db>`    | exactly `command` | ✅ Yes                       | raw reply object |

##### **Template**

```js picker
await db.command(<command>, <execOptions>);
```

Effective routing:

```js picker
client.executeCommand("<db>", <command>, <execOptions>);
```

##### **What this means**

* This is the safest `Db` path when `session` or other execution options matter.
* `Db` does not add read concern, write concern, or read preference automatically in this file.
* `MongoClient.executeCommand()` later adds `$db`, and if `options.session` exists it also injects session fields.

---

#### **2.2 `executeDbAdminCommand()`**

| Helper                                       | Target DB | Built command     | Separate execution options? | Return shape     |
| -------------------------------------------- | --------- | ----------------- | --------------------------- | ---------------- |
| `db.executeDbAdminCommand(command, options)` | `admin`   | exactly `command` | ✅ Yes                       | raw reply object |

##### **Template**

```js picker
await db.executeDbAdminCommand(<command>, <execOptions>);
```

Effective routing:

```js picker
client.executeCommand("admin", <command>, <execOptions>);
```

This is the raw admin-database escape hatch exposed directly from `Db`.

### **3. Current-Database Generated Command Templates**

These helpers talk to the current database immediately and build the command document locally first.

#### **3.1 Database lifecycle and collection metadata**

| Helper                                        | Effective command document                                               | Separate execution options? | Returned value         |      |           |
| --------------------------------------------- | ------------------------------------------------------------------------ | --------------------------- | ---------------------- | ---- | --------- |
| `createCollection(name, options)`             | `{ create: <name>, ...options }`                                         | ❌ No                        | raw reply              |      |           |
| `dropCollection(name)`                        | `{ drop: <name> }`                                                       | ❌ No exposed path           | raw reply              |      |           |
| `dropDatabase()`                              | `{ dropDatabase: 1 }`                                                    | ❌ No exposed path           | raw reply              |      |           |
| `stats(options)`                              | `{ dbStats: 1, scale: options.scale                                      |                             | 1 }`                   | ❌ No | raw reply |
| `createView(name, source, pipeline, options)` | `{ create: <name>, viewOn: <source>, pipeline: <pipeline>, ...options }` | ❌ No                        | raw reply              |      |           |
| `getCollectionInfos(filter, options)`         | `{ listCollections: 1, filter: <filter>, ...options }`                   | ❌ No                        | raw `firstBatch` array |      |           |
| `getCollectionNames()`                        | calls `getCollectionInfos()` with no args                                | ❌ No exposed path           | `string[]`             |      |           |
| `collections(options)`                        | `{ listCollections: 1, ...options }`                                     | ❌ No                        | `Collection[]`         |      |           |

##### **Important command-shape notes**

###### **`createCollection()`**

```js picker
await db.createCollection("events", { capped: true, size: 1048576 });
```

Builds:

```js picker
{
  create: "events",
  capped: true,
  size: 1048576
}
```

`options` becomes command fields, not execution options.

###### **`stats()`**

```js picker
await db.stats({ scale: 1024 });
```

Builds:

```js picker
{
  dbStats: 1,
  scale: 1024
}
```

If `scale` is falsy, the current implementation uses `1` because it does `options.scale || 1`.

###### **`getCollectionInfos()`**

```js picker
await db.getCollectionInfos(
  { name: "users" },
  { nameOnly: true }
);
```

Builds:

```js picker
{
  listCollections: 1,
  filter: { name: "users" },
  nameOnly: true
}
```

But because `...options` is spread last, `options.filter` overrides the `filter` argument if both are present.

##### **Returned-value shapes**

| Helper                                                                      | Raw server reply preserved? | Transformation applied                                |
| --------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------- |
| `createCollection`, `dropCollection`, `dropDatabase`, `stats`, `createView` | Yes                         | None                                                  |
| `getCollectionInfos`                                                        | Partially                   | Returns <code>res.cursor?.firstBatch &#124;&#124; []</code> |
| `getCollectionNames`                                                        | No                          | Maps `info.name`                                      |
| `collections`                                                               | No                          | Maps `info.name` to `new Collection(this, info.name)` |
> Warning
> `collections()` discards all collection metadata and keeps only `info.name` when creating each wrapper.

---

#### **3.2 Profiling and user helpers**

| Helper                                 | Effective command document                                       | Separate execution options? | Returned value               |      |           |
| -------------------------------------- | ---------------------------------------------------------------- | --------------------------- | ---------------------------- | ---- | --------- |
| `listCommands()`                       | `{ listCommands: 1 }`                                            | ❌ No exposed path           | raw reply                    |      |           |
| `getProfilingStatus()`                 | `{ profile: -1 }`                                                | ❌ No exposed path           | raw reply                    |      |           |
| `setProfilingLevel(level, options)`    | `{ profile: <level>, ...options }`                               | ❌ No                        | raw reply                    |      |           |
| `addUser(username, password, options)` | `{ createUser: <username>, pwd: <password>, roles: options.roles |                             | ['readWrite'], ...options }` | ❌ No | raw reply |
| `removeUser(username, options)`        | `{ dropUser: <username>, ...options }`                           | ❌ No                        | raw reply                    |      |           |

##### **Concrete examples**

###### **`setProfilingLevel()`**

```js picker
await db.setProfilingLevel(1, { slowms: 100 });
```

Builds:

```js picker
{
  profile: 1,
  slowms: 100
}
```

Because `...options` is spread last, `options.profile` would override the `level` argument.

###### **`addUser()`**

```js picker
await db.addUser("app_reader", "secret", { roles: ["read"] });
```

Builds:

```js picker
{
  createUser: "app_reader",
  pwd: "secret",
  roles: ["read"]
}
```

With no explicit roles, the helper uses `['readWrite']` as the default command field value before spreading `options`.

> Warning
> `addUser()` forwards the raw password as `pwd` in the command document. This file does not redact or transform it.

### **4. Database-Scoped Index Command Templates**

The index helpers are important because they do extra local shaping before sending a command.

#### **4.1 Single-index helper**

| Helper                                            | Effective command path                                                       | Returned value |
| ------------------------------------------------- | ---------------------------------------------------------------------------- | -------------- |
| `createIndex(collectionName, indexSpec, options)` | wraps into `createIndexes(collectionName, [{ key: indexSpec, ...options }])` | raw reply      |

##### **Template**

```js picker
await db.createIndex("users", { email: 1 }, { name: "email_1" });
```

First becomes this one-item spec array:

```js picker
[
  {
    key: { email: 1 },
    name: "email_1"
  }
]
```

Then flows into `createIndexes()`.

---

#### **4.2 Multi-index helper**

| Helper                                               | Effective command document                                                    | Separate execution options? | Input mutation                               | Returned value |
| ---------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------- | -------------------------------------------- | -------------- |
| `createIndexes(collectionName, indexSpecs, options)` | `{ createIndexes: <collectionName>, indexes: <normalizedSpecs>, ...options }` | ❌ No                        | ✅ Yes, missing `spec.name` is added in place | raw reply      |

##### **Normalization logic**

For each spec:

```js picker
if (!spec.name) {
  spec.name = Object.entries(spec.key)
    .map(([k, v]) => `${k}_${v}`)
    .join('_');
}
```

##### **Concrete example**

```js picker
const specs = [
  { key: { email: 1 } },
  { key: { createdAt: -1 }, name: "createdAt_desc" }
];

await db.createIndexes("users", specs);
```

The effective command document becomes:

```js picker
{
  createIndexes: "users",
  indexes: [
    { key: { email: 1 }, name: "email_1" },
    { key: { createdAt: -1 }, name: "createdAt_desc" }
  ]
}
```

And the original `specs[0]` object now contains `name: "email_1"`.

---

#### **4.3 Drop/list/index-info helpers**

| Helper                                          | Effective command document                                          | Separate execution options? | Returned value         |
| ----------------------------------------------- | ------------------------------------------------------------------- | --------------------------- | ---------------------- |
| `dropIndex(collectionName, indexName, options)` | `{ dropIndexes: <collectionName>, index: <indexName>, ...options }` | ❌ No                        | raw reply              |
| `dropIndexes(collectionName, options)`          | calls `dropIndex(collectionName, '*', options)`                     | ❌ No                        | raw reply              |
| `listIndexes(collectionName, options)`          | `{ listIndexes: <collectionName>, ...options }`                     | ❌ No                        | raw `firstBatch` array |
| `indexInformation(collectionName, options)`     | calls `listIndexes()` first                                         | ❌ No                        | reduced object map     |

##### **`indexInformation()` reduction shape**

If `listIndexes()` yields raw entries like:

```js picker
[
  { name: "_id_", key: { _id: 1 }, ...otherFields },
  { name: "email_1", key: { email: 1 }, ...otherFields }
]
```

Then `indexInformation()` returns:

```js picker
{
  _id_: [["_id", 1]],
  email_1: [["email", 1]]
}
```

Everything except `name` and `key` is discarded.

> Note
> `listIndexes()` returns only `res.cursor?.firstBatch || []`. It does not iterate subsequent batches.

### **5. Admin-Targeted Command Templates Exposed by `Db`**

These helpers either target `admin` directly or create an `Admin` helper that does so.

#### **5.1 Direct admin-targeted methods on `Db`**

| Helper                                | Effective command document                                                                              | Separate execution options? | Returned value       |      |           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------- | -------------------- | ---- | --------- |
| `renameCollection(from, to, options)` | `{ renameCollection: '<db>.<from>', to: '<db>.<to>', dropTarget: options.dropTarget                     |                             | false, ...options }` | ❌ No | raw reply |
| `getLogComponents()`                  | `{ getParameter: 1, logComponentVerbosity: 1 }`                                                         | ❌ No exposed path           | raw reply            |      |           |
| `setLogLevel(level, component)`       | `{ setParameter: 1, logComponentVerbosity: component ? { [component]: level } : { verbosity: level } }` | ❌ No exposed path           | raw reply            |      |           |

##### **`renameCollection()`**

```js picker
await db.renameCollection("events", "events_archive", { dropTarget: true });
```

Builds and sends to `admin`:

```js picker
{
  renameCollection: "<db>.events",
  to: "<db>.events_archive",
  dropTarget: true
}
```

Because `...options` is spread last, conflicting keys in `options` can override `renameCollection`, `to`, or `dropTarget`.

##### **`getLogComponents()`**

Builds and sends to `admin`:

```js picker
{
  getParameter: 1,
  logComponentVerbosity: 1
}
```

##### **`setLogLevel()`**

```js picker
await db.setLogLevel(2, "storage");
```

Builds and sends to `admin`:

```js picker
{
  setParameter: 1,
  logComponentVerbosity: { storage: 2 }
}
```

If no `component` is provided:

```js picker
{
  setParameter: 1,
  logComponentVerbosity: { verbosity: <level> }
}
```

---

#### **5.2 `db.admin()` as an adjacent helper factory**

`db.admin()` itself builds nothing and sends nothing. It returns:

```js picker
new Admin(this)
```

The returned `Admin` helper then exposes its own command templates, most of which target `admin`.

##### **Examples from the adjacent `Admin` module**

| Admin helper                              | Effective command document         | Target DB                |
| ----------------------------------------- | ---------------------------------- | ------------------------ |
| `admin.ping()`                            | `{ ping: 1 }`                      | `admin`                  |
| `admin.serverStatus()`                    | `{ serverStatus: 1 }`              | `admin`                  |
| `admin.listDatabases()`                   | `{ listDatabases: 1 }`             | `admin`                  |
| `admin.replSetGetStatus()`                | `{ replSetGetStatus: 1 }`          | `admin`                  |
| `admin.validateCollection(name, options)` | `{ validate: <name>, ...options }` | parent `Db.databaseName` |

> Warning
> `admin.validateCollection()` is the major adjacent-module exception. It does **not** force the `admin` database in the current implementation.

### **6. Lazy Database-Scoped Aggregation Payloads**

`db.aggregate()` does not send a command immediately. It creates a database-scoped `AggregationCursor`, and that cursor builds the real aggregate command later.

#### **6.1 Wrapper construction**

Calling:

```js picker
const cursor = db.aggregate(<pipeline>, <options>);
```

Creates:

```js picker
new AggregationCursor(
  client,
  "<db>.1",
  <pipeline>,
  { ...options, aggregate: 1 }
);
```

##### **Immediate consequences**

| Behavior                                     | Status |
| -------------------------------------------- | ------ |
| No network I/O yet                           | ✅      |
| Namespace becomes `"<db>.1"`                 | ✅      |
| `aggregate: 1` is forced into cursor options | ✅      |

---

#### **6.2 First aggregate command sent on consumption**

When the cursor first executes, `_buildAggCommand()` builds:

```js picker
{
  aggregate: 1,
  pipeline: <pipeline>,
  cursor: { batchSize: cmdOptions.batchSize || 1000 },
  ...cmdOptions
}
```

Where:

* `cmdOptions` comes from `this.options`
* `session` is removed from `cmdOptions`
* `noCursorTimeout` is removed from `cmdOptions`

##### **Effective execution call**

```js picker
client.executeCommand("<db>", <aggCommand>, {
  ...options,
  lazyDocuments: true
});
```

##### **Important current implementation detail**

If `options.batchSize` exists, it is used twice:

1. inside `cursor.batchSize`
2. still present at top level via `...cmdOptions`

So a database aggregate can currently produce a command that contains both:

```js picker
cursor: { batchSize: 25 },
batchSize: 25
```

That is source-proven current behavior.

---

#### **6.3 Follow-up `getMore` and `killCursors` for database cursors**

Because the namespace is `"<db>.1"`, the cursor layer derives `collName = "1"`.

That means the follow-up commands for a database-scoped aggregation cursor are:

##### **`getMore`**

```js picker
{
  getMore: <cursorId>,
  collection: "1",
  batchSize: this.options.batchSize || 1000
}
```

##### **`close()` / kill-cursors**

```js picker
{
  killCursors: "1",
  cursors: [<cursorId>]
}
```

> Warning
> The `"1"` collection name here is an internal plumbing artifact of the current implementation, not a stable user-facing API contract.

### **7. Lazy Database-Scoped Change Stream Payloads**

`db.watch()` is also lazy. It returns a `ChangeStream`, and that stream builds a database-scoped aggregate pipeline when consumption begins.

#### **7.1 Wrapper construction**

Calling:

```js picker
const stream = db.watch(<pipeline>, <options>);
```

Creates:

```js picker
new ChangeStream(db, <pipeline>, <options>);
```

No server call happens yet.

---

#### **7.2 Prepended pipeline built by `ChangeStream`**

On initialization, the stream builds:

```js picker
[
  { $changeStream: { fullDocument: options.fullDocument || "default" } },
  ...pipeline
]
```

Then, if `options.resumeAfter || options.startAfter` produced a resume token, it writes:

```js picker
finalPipeline[0].$changeStream.resumeAfter = resumeToken;
```

##### **Current implementation consequences**

| Input option   | What happens                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| `fullDocument` | becomes `$changeStream.fullDocument`                                                                    |
| `resumeAfter`  | seeds `resumeToken`, then becomes `$changeStream.resumeAfter`                                           |
| `startAfter`   | also seeds `resumeToken` when `resumeAfter` is absent, then is rewritten as `$changeStream.resumeAfter` |
| user pipeline  | appended after the `$changeStream` stage                                                                |

> Warning
> `startAfter` is **not** preserved as `startAfter` in the final stage. The current code rewrites it into `resumeAfter`.

---

#### **7.3 Underlying aggregate command for `db.watch()`**

For a `Db` parent, the stream then creates an `AggregationCursor` with:

```js picker
new AggregationCursor(
  client,
  "<db>.1",
  finalPipeline,
  { ...options, aggregate: 1 }
);
```

So the first server command for `db.watch()` is the same database-scoped aggregate pattern as `db.aggregate()`, except the pipeline has been rewritten.

##### **Effective first aggregate command**

```js picker
{
  aggregate: 1,
  pipeline: [
    { $changeStream: { fullDocument: <value>, resumeAfter?: <token> } },
    ...userPipeline
  ],
  cursor: { batchSize: options.batchSize || 1000 },
  ...forwardedOptionsExceptSessionAndNoCursorTimeout
}
```

##### **Effective follow-up commands**

Because the underlying namespace is still `"<db>.1"`, `getMore` and `killCursors` also use `"1"` as the collection value.

### **8. Non-Command Local Helpers and Compatibility Stubs**

These `Db` methods do not build server command documents at all.

| Helper                      | Effective behavior                    | Return value  |
| --------------------------- | ------------------------------------- | ------------- |
| `collection(name, options)` | `new Collection(this, name, options)` | `Collection`  |
| `getCollection(name)`       | alias of `collection(name)`           | `Collection`  |
| `admin()`                   | `new Admin(this)`                     | `Admin`       |
| `getMongo()`                | returns `this.client`                 | `MongoClient` |
| `getName()`                 | returns `this.databaseName`           | `string`      |
| `getSiblingDB(name)`        | `this.client.db(name)`                | `Db`          |
| `authenticate()`            | throws immediately                    | never returns |
| `logout()`                  | returns `{ ok: 1 }`                   | `{ ok: 1 }`   |
| `printShardingStatus()`     | `console.warn(...)` only              | `undefined`   |
| `commandHelp(command)`      | `console.warn(...)` only              | `undefined`   |

##### **Exact thrown / warned messages**

###### **`authenticate()`**

```text
authenticate() is not supported. Provide auth credentials in connection string.
```

###### **`printShardingStatus()`**

```text
RawMongo: printShardingStatus() is a shell-only helper. Use getSiblingDB('config') to inspect sharding.
```

###### **`commandHelp()`**

```text
RawMongo: commandHelp() is a shell-only documentation helper.
```

### **9. One-Page Effective Payload Index**

This is the shortest operational lookup table for the module.

| Need                     | Use                          | Effective command target | Effective payload pattern                                                      |
| ------------------------ | ---------------------------- | ------------------------ | ------------------------------------------------------------------------------ |
| Raw db command           | `db.command()`               | `<db>`                   | exactly the command you passed                                                 |
| Raw admin command        | `db.executeDbAdminCommand()` | `admin`                  | exactly the command you passed                                                 |
| Create collection        | `db.createCollection()`      | `<db>`                   | `{ create: name, ...options }`                                                 |
| Drop collection          | `db.dropCollection()`        | `<db>`                   | `{ drop: name }`                                                               |
| Rename collection        | `db.renameCollection()`      | `admin`                  | `{ renameCollection: '<db>.<from>', to: '<db>.<to>', dropTarget, ...options }` |
| DB stats                 | `db.stats()`                 | `<db>`                   | `{ dbStats: 1, scale }`                                                        |
| Create view              | `db.createView()`            | `<db>`                   | `{ create, viewOn, pipeline, ...options }`                                     |
| List raw collection info | `db.getCollectionInfos()`    | `<db>`                   | `{ listCollections: 1, filter, ...options }`                                   |
| List collection wrappers | `db.collections()`           | `<db>`                   | `{ listCollections: 1, ...options }`                                           |
| Create indexes           | `db.createIndexes()`         | `<db>`                   | `{ createIndexes, indexes, ...options }`                                       |
| Drop one index           | `db.dropIndex()`             | `<db>`                   | `{ dropIndexes, index, ...options }`                                           |
| List raw index docs      | `db.listIndexes()`           | `<db>`                   | `{ listIndexes, ...options }`                                                  |
| Profiling status         | `db.getProfilingStatus()`    | `<db>`                   | `{ profile: -1 }`                                                              |
| Set profiling            | `db.setProfilingLevel()`     | `<db>`                   | `{ profile: level, ...options }`                                               |
| Add user                 | `db.addUser()`               | `<db>`                   | `{ createUser, pwd, roles, ...options }`                                       |
| Remove user              | `db.removeUser()`            | `<db>`                   | `{ dropUser, ...options }`                                                     |
| Read log components      | `db.getLogComponents()`      | `admin`                  | `{ getParameter: 1, logComponentVerbosity: 1 }`                                |
| Set log level            | `db.setLogLevel()`           | `admin`                  | `{ setParameter: 1, logComponentVerbosity: { ... } }`                          |
| DB aggregation           | `db.aggregate()`             | `<db>` later             | `{ aggregate: 1, pipeline, cursor: { batchSize }, ...cmdOptions }`             |
| DB change stream         | `db.watch()`                 | `<db>` later             | same aggregate shape, but with prepended `$changeStream` stage                 |

### **10. Confirmed Implementation Notes**

| Behavior                                                                                                                                                      | Status      | Why it matters                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------- |
| `command()` and `executeDbAdminCommand()` are the only immediate `Db` methods that pass the command through unchanged and preserve separate execution options | ✅ Confirmed | These are the cleanest low-level entry points                        |
| Many helpers build `{ generatedField, ...options }` and therefore let `options` override generated fields                                                     | ✅ Confirmed | Command shape can change unexpectedly if conflicting keys are passed |
| `stats()` ignores every option except `scale`, and falsy `scale` becomes `1`                                                                                  | ✅ Confirmed | Its signature is broader than its implementation                     |
| `createIndexes()` mutates missing `name` fields onto original spec objects before sending the command                                                         | ✅ Confirmed | Caller-owned input can change                                        |
| `collections()` and `getCollectionNames()` are both built from `listCollections`, but return different transformed shapes                                     | ✅ Confirmed | Choose the method based on the output shape you need                 |
| Database-scoped aggregation and database-scoped watch both use namespace `"<db>.1"` internally                                                                | ✅ Confirmed | Explains why `getMore` and `killCursors` use collection `"1"`        |
| `db.watch()` rewrites the user pipeline by prepending `$changeStream`, and rewrites `startAfter` into `resumeAfter`                                           | ✅ Confirmed | The final command payload is not the raw user pipeline               |
| `authenticate()`, `logout()`, `printShardingStatus()`, and `commandHelp()` do not build real database commands in this file                                   | ✅ Confirmed | They are compatibility helpers, not transport helpers                |

Reply: “Begin Chapter 14” to continue.

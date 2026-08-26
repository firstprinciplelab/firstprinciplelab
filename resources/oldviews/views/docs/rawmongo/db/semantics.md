---
title: Execution Semantics
description: CHAPTER 12 — Execution Semantics, Sessions, and Option Routing
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Execution Semantics
tags: [rawmongo, db, database]
---
*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter consolidates the single most operationally important part of `Db`: how each method turns arguments into real driver execution. In this module, the same-looking `options` parameter does **not** mean the same thing everywhere. Sometimes it becomes a true execution-options object, sometimes it is merged into the command document, sometimes it is ignored except for one key, and sometimes the method has no options path at all. This chapter documents that behavior exactly as the source implements it.

### **1. Why This Chapter Matters**

At the `Db` layer, correctness often depends on one question:

> Does this method pass `options` separately to `MongoClient.executeCommand(...)`, or does it spread `options` into the command document?

That distinction affects:

* session propagation
* transaction field injection
* command shape
* override hazards
* whether helper methods behave like their lower-level equivalents

##### **The three possible execution patterns**

```text picker
Pattern A — true execution options
db.command(cmd, options)
    └─ client.executeCommand(dbName, cmd, options)

Pattern B — options become command fields
db.createCollection(name, options)
    └─ db.command({ create: name, ...options })

Pattern C — lazy wrapper
db.aggregate(pipeline, options)
    └─ new AggregationCursor(...)
          └─ later: client.executeCommand(dbName, builtCommand, execOptions)
```

> Warning
> Two methods can both accept `options` and still behave very differently. In this module, signatures alone are not enough. The source path matters.

### **2. The Three Distinct “Option Channels” in `Db`**

#### **2.1 Constructor-time `Db` metadata**

When you directly construct a `Db`, the constructor stores:

* `options`
* `readPreference`
* `readConcern`
* `writeConcern`

##### **What the code proves**

| Field              | Stored on `Db` | Automatically injected into every command by `db.js`? |
| ------------------ | -------------- | ----------------------------------------------------- |
| `readPreference`   | Yes            | No                                                    |
| `readConcern`      | Yes            | No                                                    |
| `writeConcern`     | Yes            | No                                                    |
| original `options` | Yes            | No                                                    |

This means constructor-time `Db` options are **instance metadata**, not guaranteed command defaults in this file.

##### **Example**

```js picker
import { MongoClient, Db } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const db = new Db(client, 'app', {
  readPreference: 'secondary',
  readConcern: { level: 'majority' }
});

console.log(db.readPreference); // "secondary"

// db.js stores it...
console.log(db.readConcern); // { level: 'majority' }

// ...but db.command() itself does not merge it automatically.
await db.command({ ping: 1 });

await client.close();
```

> Warning
> A comment in `db.js` mentions injecting default read/write concerns. The executable implementation does **not** do that.

---

#### **2.2 Separate execution options**

These are options passed as the second argument to `MongoClient.executeCommand(dbName, command, options)`.

This is the path that allows the client layer to do downstream work such as:

* adding `$db`
* handling sessions
* injecting transaction fields
* passing execution flags to the connection layer

##### **Methods in `Db` that truly preserve this channel**

| Method                                    | How it preserves execution options                                                      |
| ----------------------------------------- | --------------------------------------------------------------------------------------- |
| `command(command, options)`               | passes `options` directly to `client.executeCommand(...)`                               |
| `runCommand(command, options)`            | alias of `command()`                                                                    |
| `executeDbAdminCommand(command, options)` | passes `options` directly to `client.executeCommand('admin', ...)`                      |
| `aggregate(pipeline, options)`            | returns a cursor that later passes execution options through cursor initialization      |
| `watch(pipeline, options)`                | returns a change stream that later passes options into an underlying aggregation cursor |

These are the only `Db` entry points where `session` can remain a true execution option end-to-end.

---

#### **2.3 Command-document options**

Many convenience helpers build a command object locally like this:

```js picker
{ generatedField: value, ...options }
```

In those methods, `options` is **not** an execution-options object. It becomes part of the command document itself.

##### **Common examples**

| Method                                        | Exact pattern                                                     |
| --------------------------------------------- | ----------------------------------------------------------------- |
| `createCollection(name, options)`             | `{ create: name, ...options }`                                    |
| `createView(name, source, pipeline, options)` | `{ create: name, viewOn: source, pipeline, ...options }`          |
| `setProfilingLevel(level, options)`           | `{ profile: level, ...options }`                                  |
| `addUser(username, password, options)`        | `{ createUser: username, pwd: password, roles: ..., ...options }` |

##### **Why that matters**

If you pass `{ session }` into those helpers, the value goes into the command document. It does **not** become an execution option.

### **3. Source-Proven Session and Transaction Propagation**

#### **3.1 The only place session/transaction fields are injected**

`Db` itself does **not** inject session or transaction fields. That happens downstream in `MongoClient.executeCommand()`.

##### **Confirmed downstream injection behavior**

When `options.session` exists, the client layer:

1. clones the outgoing command into `finalCommand`
2. adds `$db`
3. assigns `finalCommand.lsid = { id: session.id }`
4. if `session.inTransaction` is true:

   * adds `txnNumber = new BSON.Long(session.txnNumber)`
   * adds `autocommit = false`
   * adds `startTransaction = true` only on the first transactional command, then resets `session.isStartingTransaction = false`

##### **What that means for `Db`**

If a `Db` method does not preserve a real execution-options path, none of that session/transaction injection happens.

---

#### **3.2 Session propagation matrix**

##### **Preserves `session` as an execution option**

| Method                                       | Result                                                                                            |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `db.command(cmd, { session })`               | `session` reaches `MongoClient.executeCommand(...)` as an execution option                        |
| `db.runCommand(cmd, { session })`            | same as `command()`                                                                               |
| `db.executeDbAdminCommand(cmd, { session })` | same behavior on `admin`                                                                          |
| `db.aggregate(pipeline, { session })`        | cursor strips `session` out of the aggregate command and forwards it as an execution option later |
| `db.watch(pipeline, { session })`            | forwarded through the underlying aggregation cursor                                               |

##### **Does not preserve `session` as an execution option**

| Method                                    | What happens instead                                             |
| ----------------------------------------- | ---------------------------------------------------------------- |
| `createCollection(name, { session })`     | `session` becomes a command field in `{ create: name, session }` |
| `renameCollection(..., { session })`      | `session` becomes part of the admin command document             |
| `collections({ session })`                | `session` becomes part of the `listCollections` command document |
| `stats({ session })`                      | ignored entirely, because `stats()` only reads `options.scale`   |
| `createView(..., { session })`            | `session` becomes part of the command document                   |
| `getCollectionInfos(filter, { session })` | `session` becomes part of the command document                   |
| `createIndex(..., { session })`           | `session` becomes part of the generated index spec               |
| `createIndexes(..., { session })`         | `session` becomes part of the command document                   |
| `dropIndex(..., { session })`             | `session` becomes part of the command document                   |
| `dropIndexes(..., { session })`           | same via `dropIndex(..., '*', options)`                          |
| `listIndexes(..., { session })`           | `session` becomes part of the command document                   |
| `indexInformation(..., { session })`      | same via `listIndexes()`                                         |
| `setProfilingLevel(level, { session })`   | `session` becomes part of the command document                   |
| `addUser(..., { session })`               | `session` becomes part of the command document                   |
| `removeUser(..., { session })`            | `session` becomes part of the command document                   |

##### **No `session` path exposed at all**

| Method                          | Why                    |
| ------------------------------- | ---------------------- |
| `dropCollection(name)`          | no `options` parameter |
| `dropDatabase()`                | no `options` parameter |
| `getCollectionNames()`          | no `options` parameter |
| `listCommands()`                | no `options` parameter |
| `getProfilingStatus()`          | no `options` parameter |
| `getLogComponents()`            | no `options` parameter |
| `setLogLevel(level, component)` | no `options` parameter |

> Warning
> “Accepts an `options` object” does not mean “supports sessions correctly” in this module.

---

#### **3.3 Current implementation detail: exact `lsid` assignment**

The current code sets:

```js picker
finalCommand.lsid = { id: session.id };
```

And `ClientSession` initializes:

```js picker
this.id = { id: new BSON.UUID() };
```

So the exact current outgoing `lsid` shape is nested from the code path.

> Note
> This is a source-proven internal detail. It explains current command shaping, but it should not be treated as a stable API contract for application code.

### **4. Exhaustive Execution Semantics Matrix**

#### **4.1 Local-only methods**

These methods do not trigger server I/O.

| Method                               | Server call now?                   | `options` meaning                           | Caller-visible mutation | Return shape         |
| ------------------------------------ | ---------------------------------- | ------------------------------------------- | ----------------------- | -------------------- |
| `constructor(client, name, options)` | No                                 | stores constructor metadata                 | none after construction | `Db`                 |
| `collection(name, options)`          | No                                 | forwarded to `Collection` constructor       | none on `Db`            | `Collection`         |
| `admin()`                            | No                                 | no options                                  | none                    | `Admin`              |
| `getMongo()`                         | No                                 | none                                        | none                    | `MongoClient`        |
| `getName()`                          | No                                 | none                                        | none                    | `string`             |
| `getCollection(name)`                | No                                 | none                                        | none                    | `Collection`         |
| `getSiblingDB(name)`                 | No                                 | none                                        | none                    | `Db`                 |
| `watch(pipeline, options)`           | No at creation time                | stored on `ChangeStream` for later use      | none on `Db`            | `ChangeStream`       |
| `aggregate(pipeline, options)`       | No at creation time                | stored on `AggregationCursor` for later use | none on `Db`            | `AggregationCursor`  |
| `logout()`                           | No                                 | none                                        | none                    | `Promise<{ ok: 1 }>` |
| `printShardingStatus()`              | No                                 | none                                        | none                    | `undefined`          |
| `commandHelp(command)`               | No                                 | argument ignored                            | none                    | `undefined`          |
| `authenticate()`                     | No network I/O; throws immediately | none                                        | none                    | throws               |

---

#### **4.2 Immediate command methods**

These methods talk to the server immediately.

| Method                                               | Target DB  | Separate execution options? | What `options` becomes                      | Input mutation                                 | Return shape           |
| ---------------------------------------------------- | ---------- | --------------------------- | ------------------------------------------- | ---------------------------------------------- | ---------------------- |
| `command(command, options)`                          | current db | ✅ Yes                       | true execution options                      | none                                           | raw reply              |
| `runCommand(command, options)`                       | current db | ✅ Yes                       | true execution options                      | none                                           | raw reply              |
| `executeDbAdminCommand(command, options)`            | `admin`    | ✅ Yes                       | true execution options                      | none                                           | raw reply              |
| `createCollection(name, options)`                    | current db | ❌ No                        | command fields                              | none                                           | raw reply              |
| `dropCollection(name)`                               | current db | ❌ No exposed path           | no options                                  | none                                           | raw reply              |
| `renameCollection(from, to, options)`                | `admin`    | ❌ No                        | command fields                              | none                                           | raw reply              |
| `collections(options)`                               | current db | ❌ No                        | command fields                              | none                                           | `Collection[]`         |
| `dropDatabase()`                                     | current db | ❌ No exposed path           | no options                                  | none                                           | raw reply              |
| `stats(options)`                                     | current db | ❌ No                        | only `options.scale` is read                | none                                           | raw reply              |
| `createView(name, source, pipeline, options)`        | current db | ❌ No                        | command fields                              | none                                           | raw reply              |
| `getCollectionInfos(filter, options)`                | current db | ❌ No                        | command fields                              | none                                           | raw `firstBatch` array |
| `getCollectionNames()`                               | current db | ❌ No exposed path           | no options                                  | none                                           | `string[]`             |
| `createIndex(collectionName, indexSpec, options)`    | current db | ❌ No                        | merged into one generated index spec        | wrapped temp spec may be named later           | raw reply              |
| `createIndexes(collectionName, indexSpecs, options)` | current db | ❌ No                        | command fields                              | **yes**, missing `spec.name` is added in place | raw reply              |
| `dropIndex(collectionName, indexName, options)`      | current db | ❌ No                        | command fields                              | none                                           | raw reply              |
| `dropIndexes(collectionName, options)`               | current db | ❌ No                        | forwarded to `dropIndex(..., '*', options)` | none                                           | raw reply              |
| `listIndexes(collectionName, options)`               | current db | ❌ No                        | command fields                              | none                                           | raw `firstBatch` array |
| `indexInformation(collectionName, options)`          | current db | ❌ No                        | forwarded to `listIndexes()`                | none                                           | reduced object map     |
| `listCommands()`                                     | current db | ❌ No exposed path           | no options                                  | none                                           | raw reply              |
| `getProfilingStatus()`                               | current db | ❌ No exposed path           | no options                                  | none                                           | raw reply              |
| `setProfilingLevel(level, options)`                  | current db | ❌ No                        | command fields                              | none                                           | raw reply              |
| `getLogComponents()`                                 | `admin`    | ❌ No exposed path           | no options                                  | none                                           | raw reply              |
| `setLogLevel(level, component)`                      | `admin`    | ❌ No exposed path           | no options                                  | none                                           | raw reply              |
| `addUser(username, password, options)`               | current db | ❌ No                        | command fields                              | none                                           | raw reply              |
| `removeUser(username, options)`                      | current db | ❌ No                        | command fields                              | none                                           | raw reply              |

---

#### **4.3 Lazy methods**

These methods create execution objects now and defer network work until consumption.

| Method                         | Underlying executor                  | When the server call happens                                | Execution-option path | Notes                                                        |
| ------------------------------ | ------------------------------------ | ----------------------------------------------------------- | --------------------- | ------------------------------------------------------------ |
| `aggregate(pipeline, options)` | `AggregationCursor`                  | first `next()`, `hasNext()`, `toArray()`, `for await`, etc. | ✅ Yes                 | `aggregate: 1` is forced by `Db`                             |
| `watch(pipeline, options)`     | `ChangeStream` → `AggregationCursor` | first `'change'` listener or first pull-based read          | ✅ Yes                 | pipeline is rewritten with a prepended `$changeStream` stage |

### **5. Override Hazards and Shape Mismatches**

Many `Db` helpers spread `...options` last. That creates command override behavior.

#### **5.1 Helpers where `options` can override generated command fields**

| Method                                        | Generated field that `options` can override |
| --------------------------------------------- | ------------------------------------------- |
| `createCollection(name, options)`             | `create`                                    |
| `renameCollection(from, to, options)`         | `renameCollection`, `to`, `dropTarget`      |
| `createIndexes(collection, specs, options)`   | `createIndexes`, `indexes`                  |
| `dropIndex(collection, indexName, options)`   | `dropIndexes`, `index`                      |
| `getCollectionInfos(filter, options)`         | `filter`                                    |
| `createView(name, source, pipeline, options)` | `create`, `viewOn`, `pipeline`              |
| `setProfilingLevel(level, options)`           | `profile`                                   |
| `addUser(username, password, options)`        | `createUser`, `pwd`, `roles`                |
| `removeUser(username, options)`               | `dropUser`                                  |

##### **Example — `filter` argument overridden by `options.filter`**

```js picker
const infos = await db.getCollectionInfos(
  { name: 'users' },
  { filter: { name: 'audit_log' }, nameOnly: true }
);
```

The effective command in the current implementation uses the `options.filter` value, because `...options` is spread last.

> Warning
> This is not a validation bug or a parser issue. It is the direct object-construction order in the source.

---

#### **5.2 Helpers with selective option reading**

Some helpers look like they accept general `options`, but only consume specific keys.

| Method                 | What the source actually reads                             |
| ---------------------- | ---------------------------------------------------------- |
| `stats(options)`       | Only `options.scale`, using <code>options.scale &#124;&#124; 1</code> |
| `getCollectionNames()` | No options at all                                          |
| `listCommands()`       | No options at all                                          |
| `getProfilingStatus()` | No options at all                                          |
| `getLogComponents()`   | No options at all                                          |
| `setLogLevel()`        | Only `level` and `component` arguments                     |

##### **Example — falsy scale becomes `1`**

```js picker
const stats = await db.stats({ scale: 0 });
```

The current implementation sends:

```js picker
{ dbStats: 1, scale: 1 }
```

because it uses `options.scale || 1`.

### **6. Lazy Execution Deep Dive for `aggregate()` and `watch()`**

#### **6.1 `aggregate()` option routing**

`db.aggregate(pipeline, options)` creates:

```js picker
new AggregationCursor(client, `${dbName}.1`, pipeline, { ...options, aggregate: 1 })
```

Later, when the cursor builds the command:

* `session` is removed from the command document and preserved as an execution option
* `noCursorTimeout` is removed from the command document
* the remaining option keys are spread into the aggregate command
* `cursor: { batchSize: cmdOptions.batchSize || 1000 }` is created
* `batchSize` also remains present in `cmdOptions`, so it is forwarded top-level too in the current implementation

##### **Confirmed consequences**

| Input option    | Effect in current code                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `session`       | forwarded as true execution option later                                                                                 |
| `batchSize`     | used in nested `cursor.batchSize`, later also used by `getMore()`, and also forwarded top-level in the aggregate command |
| `aggregate`     | overwritten to `1` by `Db.aggregate()`                                                                                   |
| most other keys | forwarded into the aggregate command                                                                                     |

---

#### **6.2 `watch()` option routing**

`db.watch(pipeline, options)` returns a `ChangeStream`. Later, `ChangeStream._initCursor()`:

1. builds a new pipeline
2. prepends:

```js picker
{ $changeStream: { fullDocument: options.fullDocument || 'default' } }
```

3. if `resumeAfter` or `startAfter` was provided, stores one `resumeToken`
4. writes that token back as `$changeStream.resumeAfter`
5. creates an `AggregationCursor` with:

```js picker
{ ...options, aggregate: 1 }
```

##### **Confirmed consequences**

| Input option   | Effect in current code                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fullDocument` | used in the prepended `$changeStream` stage; also still present in forwarded cursor options                                                             |
| `resumeAfter`  | seeds `resumeToken`, then becomes `$changeStream.resumeAfter`; also still present in forwarded cursor options                                           |
| `startAfter`   | seeds `resumeToken` only when `resumeAfter` is absent, then is rewritten as `$changeStream.resumeAfter`; also still present in forwarded cursor options |
| `session`      | forwarded as a true execution option through the underlying aggregation cursor                                                                          |
| `aggregate`    | overwritten to `1`                                                                                                                                      |

> Warning
> `watch()` interprets some option keys itself and also forwards the original `options` onward. That means watch-related keys can affect both the `$changeStream` stage and the later aggregate command shape.

### **7. Caller-Visible Mutation Points**

`Db` itself is mostly stable after construction, but some methods mutate caller-owned data or returned objects.

#### **7.1 Input mutation**

| Method            | What mutates                 | Exact source-proven behavior                                                                                                                           |
| ----------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `createIndexes()` | original spec objects        | adds `spec.name` in place when missing                                                                                                                 |
| `createIndex()`   | wrapped one-item spec object | the original `indexSpec` key object is not rewritten directly by `createIndex()`, but the generated wrapped spec may be named inside `createIndexes()` |

##### **Example — preserve reusable specs**

```js picker
const reusableSpecs = [
  { key: { email: 1 } },
  { key: { createdAt: -1 } }
];

await db.createIndexes(
  'users',
  reusableSpecs.map(spec => ({ ...spec }))
);
```

---

#### **7.2 Returned-object mutation over time**

| Returned object     | What changes later                                                 |
| ------------------- | ------------------------------------------------------------------ |
| `AggregationCursor` | `id`, `batch`, `_batchIndex`, `executed`, `_transform`, `isClosed` |
| `ChangeStream`      | `cursor`, `resumeToken`, `isClosed`                                |

These are normal lifecycle mutations of the returned execution objects, not mutations of the `Db` instance.

### **8. Production-Safe Usage Patterns**

#### **8.1 Correct way to preserve `session` on a database command**

```js picker
const session = client.startSession();

try {
  await db.command({ ping: 1 }, { session });
} finally {
  session.endSession();
}
```

This is the canonical `Db` path for separate execution options.

---

#### **8.2 Correct way to preserve `session` for an admin command**

```js picker
const session = client.startSession();

try {
  await db.executeDbAdminCommand(
    { getParameter: 1, logComponentVerbosity: 1 },
    { session }
  );
} finally {
  session.endSession();
}
```

Use this instead of helper methods that do not expose an execution-options channel.

---

#### **8.3 Correct way to rename a collection with execution-option control**

```js picker
const session = client.startSession();
const dbName = db.getName();

try {
  await db.executeDbAdminCommand({
    renameCollection: `${dbName}.events`,
    to: `${dbName}.events_archive`,
    dropTarget: true
  }, { session });
} finally {
  session.endSession();
}
```

`renameCollection()` itself does not preserve a separate `options` channel.

---

#### **8.4 Correct way to use a session with a database-scoped aggregation**

```js picker
const session = client.startSession();

try {
  const cursor = db.aggregate(
    [{ $currentOp: {} }],
    { session, batchSize: 25 }
  );

  const docs = await cursor.toArray();
  console.log(docs);
} finally {
  session.endSession();
}
```

The session is preserved through cursor execution, not through direct `Db` command dispatch.

---

#### **8.5 Avoid relying on constructor metadata as implicit command defaults**

```js picker
const db = new Db(client, 'app', {
  readPreference: 'secondary'
});

// This stores the preference on db.readPreference...
console.log(db.readPreference);

// ...but does not automatically rewrite every later command in db.js.
await db.command({ ping: 1 });
```

Pass command or cursor options explicitly when those semantics matter.

### **9. Troubleshooting Matrix**

| Symptom                                                                          | Likely cause                                                                                   | How to confirm                                                                       | Fix                                                  |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| A session-aware call did not behave like `db.command(..., { session })`          | You used a convenience helper that merges `options` into the command document                  | Compare the helper implementation with `command()`                                   | Use `command()` or `executeDbAdminCommand()` instead |
| `stats({ session })` seemed to ignore the session                                | `stats()` only reads `options.scale`                                                           | Inspect the implementation or compare with `db.command({ dbStats: 1 }, { session })` | Use `db.command(...)` for execution-option control   |
| `renameCollection(..., { session })` did not preserve separate execution options | `renameCollection()` calls `client.executeCommand('admin', cmd)` without an `options` argument | Inspect the helper path                                                              | Use `executeDbAdminCommand()` directly               |
| A `filter` argument on `getCollectionInfos()` was unexpectedly replaced          | `options.filter` overrides `filter` because it is spread last                                  | Log both arguments and inspect the effective result                                  | Avoid conflicting `filter` sources                   |
| Original index spec objects gained `name` fields                                 | `createIndexes()` mutates missing names in place                                               | Log the array before and after the call                                              | Clone the spec objects first                         |
| `watch()` options seemed to affect both the stage and the command                | `ChangeStream` interprets some keys and also forwards original options                         | Inspect `fullDocument`, `resumeAfter`, `startAfter` usage                            | Keep watch options explicit and minimal              |
| `Client must be connected before running operations`                             | The client layer rejected command execution before pool setup                                  | Check whether `await client.connect()` completed                                     | Connect the client first                             |
| `authenticate()` failed immediately                                              | The method is intentionally unsupported                                                        | Check the thrown message                                                             | Put credentials in the connection string             |

### **10. Confirmed Implementation Notes**

| Behavior                                                                                                                                   | Status      | Why it matters                                                            |             |                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ----------- | ------------------------------------------------------------------------- | ----------- | --------------------------------------------------------- |
| `Db` constructor stores `readPreference`, `readConcern`, and `writeConcern`, but `db.js` does not auto-inject them into outgoing commands  | ✅ Confirmed | Constructor metadata is not command-default behavior here                 |             |                                                           |
| Only `command()`, `runCommand()`, `executeDbAdminCommand()`, `aggregate()`, and `watch()` preserve a real execution-options path from `Db` | ✅ Confirmed | These are the only reliable `Db` entry points for session-aware execution |             |                                                           |
| Many convenience helpers merge `options` into the command document with object spread                                                      | ✅ Confirmed | Command fields and execution options are not interchangeable              |             |                                                           |
| `stats()` only reads `options.scale`, and falsy values become `1` because of `                                                             |             | 1`                                                                        | ✅ Confirmed | `stats()` is narrower than its generic signature suggests |
| `createIndexes()` mutates original spec objects by adding `name` when missing                                                              | ✅ Confirmed | This is the main caller-visible input mutation in `db.js`                 |             |                                                           |
| `aggregate()` is lazy and later strips `session` out of the command document while forwarding it as an execution option                    | ✅ Confirmed | Database aggregation can preserve session semantics correctly             |             |                                                           |
| `watch()` is lazy and rewrites the pipeline with `$changeStream`, then forwards original options into the underlying cursor too            | ✅ Confirmed | Watch option routing is two-layered                                       |             |                                                           |
| `MongoClient.executeCommand()` is the only place where `$db`, `lsid`, and transaction fields are injected                                  | ✅ Confirmed | `Db` shapes commands; the client executes them                            |             |                                                           |



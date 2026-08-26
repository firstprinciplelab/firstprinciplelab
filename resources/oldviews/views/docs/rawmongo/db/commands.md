---
title: Commands
description: CHAPTER 3 — Commands, Database Lifecycle, and Collection Metadata
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Commands
tags: [rawmongo, db, database]
---
*(Production-Grade, Enterprise-Level Documentation)*

---
`Db` is primarily a database-scoped command router. This chapter covers the methods that talk to the server immediately: low-level command execution, collection/database lifecycle helpers, view creation, stats, and collection discovery. The most important implementation detail is that only `command()`, `runCommand()`, and `executeDbAdminCommand()` pass execution options separately to `MongoClient.executeCommand()`. Most other helpers merge their `options` object into the command document itself.

> Note
> This chapter does **not** cover indexes, user helpers, logging, profiling, change streams, or aggregation cursors. Those are documented in later chapters.

### **1. Command Execution Model**

All immediate command methods in `Db` follow one of two patterns:

```text picker
Db helper
   │
   ├─ builds a command document locally
   │
   ├─ either calls db.command(cmd)
   │      or calls client.executeCommand('admin', cmd)
   │
   ▼
MongoClient.executeCommand(...)
   │
   ├─ verifies the client is connected
   ├─ adds $db
   ├─ injects session / transaction fields when options.session is present
   ├─ acquires a pooled connection
   ├─ sends the command
   └─ releases the connection in finally
```

#### **1.1 Option-forwarding matrix**

This is the load-bearing behavior for this chapter.

| Method                                        | Target database | How `options` is handled                         | Separate execution options supported? |
| --------------------------------------------- | --------------- | ------------------------------------------------ | ------------------------------------- |
| `command(command, options)`                   | current db      | passed as second argument to `executeCommand()`  | ✅ Yes                                 |
| `runCommand(command, options)`                | current db      | same as `command()`                              | ✅ Yes                                 |
| `executeDbAdminCommand(command, options)`     | `admin`         | passed as second argument to `executeCommand()`  | ✅ Yes                                 |
| `createCollection(name, options)`             | current db      | merged into `{ create: name, ...options }`       | ❌ No                                  |
| `renameCollection(from, to, options)`         | `admin`         | merged into the command document                 | ❌ No                                  |
| `collections(options)`                        | current db      | merged into `{ listCollections: 1, ...options }` | ❌ No                                  |
| `createView(name, source, pipeline, options)` | current db      | merged into the command document                 | ❌ No                                  |
| `getCollectionInfos(filter, options)`         | current db      | merged into the command document                 | ❌ No                                  |
| `stats(options)`                              | current db      | only `options.scale` is read                     | ❌ No                                  |
| `dropCollection(name)`                        | current db      | no `options` parameter                           | ❌ No                                  |
| `dropDatabase()`                              | current db      | no `options` parameter                           | ❌ No                                  |
| `getCollectionNames()`                        | current db      | no `options` parameter                           | ❌ No                                  |

> Warning
> These are **not** equivalent:
>
> ```js picker
> await db.command({ create: 'events' }, { session });
> await db.createCollection('events', { session });
> ```
>
> In the first call, `session` is an execution option.
> In the second call, `session` is merged into the command document because `createCollection()` builds `{ create: name, ...options }`.

#### **1.2 Shared behavior across this chapter**

| Aspect                 | Behavior                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------- |
| Input validation       | Minimal or none in this file                                                        |
| `Db` instance mutation | None                                                                                |
| Event emission         | None                                                                                |
| Reply normalization    | Usually none; raw replies are returned unless the method explicitly transforms them |
| Connection cleanup     | Automatic through `MongoClient.executeCommand()`                                    |
| Client requirement     | A connected `MongoClient` is required for all immediate operations                  |

#### **1.3 Common failure path**

If the client is not connected, the underlying client throws:

```text picker
Client must be connected before running operations
```

Server-side command failures and lower-level protocol errors propagate upward unchanged.

> Warning
> A comment inside `Db.command()` says default read/write concerns are injected. The executable code in this file does **not** do that. The only confirmed downstream additions are `$db` and, when `options.session` is provided, session/transaction fields added by `MongoClient.executeCommand()`.

### **2. Public API — Low-Level Command Methods**

#### **2.1 `command(command, options = {})`**

##### **Signature**

```js picker
db.command(command, options = {})
```

##### **Behavior**

| Aspect              | Details                                                                                   |
| ------------------- | ----------------------------------------------------------------------------------------- |
| Purpose             | Execute an arbitrary command against the current database                                 |
| Parameters          | `command: object`, `options: object`                                                      |
| Returns             | `Promise<object>` raw reply from `client.executeCommand()`                                |
| Side effects        | Whatever the command document causes on the server                                        |
| State changes       | None on `Db`                                                                              |
| Emitted events      | None                                                                                      |
| Throws / errors     | Not-connected error from `MongoClient.executeCommand()`; server/protocol errors propagate |
| Cleanup / lifecycle | Connection is acquired and released automatically by the client                           |
| Runtime environment | Connected RawMongo `MongoClient` in the server-side driver runtime                        |

##### **Confirmed implementation details**

* `command()` forwards the provided command object as-is to `client.executeCommand(this.databaseName, command, options)`.
* `command()` itself does not clone or mutate the `Db` instance.
* Session and transaction propagation only happens when relevant values are passed through the second `options` argument.

##### **Example**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db();

const stats = await db.command({ dbStats: 1, scale: 1024 });
console.log(stats);

await client.close();
```

##### **Example with an execution session**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db();
const session = client.startSession();

try {
  const reply = await db.command({ create: 'events' }, { session });
  console.log(reply);
} finally {
  session.endSession();
  await client.close();
}
```

#### **2.2 `runCommand(command, options = {})`**

##### **Signature**

```js picker
db.runCommand(command, options = {})
```

##### **Behavior**

`runCommand()` is a direct alias for `command()`:

```js picker
async runCommand(command, options = {}) {
  return this.command(command, options);
}
```

| Aspect              | Details                              |
| ------------------- | ------------------------------------ |
| Purpose             | Shell-parity alias for `command()`   |
| Parameters          | `command: object`, `options: object` |
| Returns             | `Promise<object>`                    |
| Side effects        | Same as `command()`                  |
| State changes       | None                                 |
| Emitted events      | None                                 |
| Throws / errors     | Same as `command()`                  |
| Cleanup / lifecycle | Same as `command()`                  |
| Runtime environment | Same as `command()`                  |

##### **Example**

```js picker
const result = await db.runCommand({ dbStats: 1 });
console.log(result);
```

#### **2.3 `executeDbAdminCommand(command, options = {})`**

##### **Signature**

```js picker
db.executeDbAdminCommand(command, options = {})
```

##### **Behavior**

| Aspect              | Details                                                              |
| ------------------- | -------------------------------------------------------------------- |
| Purpose             | Execute a raw command against the `admin` database                   |
| Parameters          | `command: object`, `options: object`                                 |
| Returns             | `Promise<object>` raw reply                                          |
| Side effects        | Whatever the admin command does on the server                        |
| State changes       | None on `Db`                                                         |
| Emitted events      | None                                                                 |
| Throws / errors     | Same not-connected and server/protocol error behavior as `command()` |
| Cleanup / lifecycle | Automatic connection release through the client                      |
| Runtime environment | Connected RawMongo `MongoClient`                                     |

##### **Confirmed implementation details**

* This method is labeled **“Internal/Legacy helper”** in the source comment, but it is still a public method on `Db`.
* It calls `this.client.executeCommand('admin', command, options)`.
* Unlike `renameCollection()`, this method supports true execution options such as `session`.

##### **Example**

```js picker
const result = await db.executeDbAdminCommand({
  getParameter: 1,
  logComponentVerbosity: 1
});

console.log(result);
```

##### **Example: session-safe collection rename**

```js picker
const session = client.startSession();

try {
  const currentDb = db.getName();

  await db.executeDbAdminCommand({
    renameCollection: `${currentDb}.events`,
    to: `${currentDb}.events_archive`,
    dropTarget: true
  }, { session });
} finally {
  session.endSession();
}
```

### **3. Public API — Database and Collection Lifecycle**

#### **3.1 `createCollection(name, options = {})`**

##### **Signature**

```js picker
db.createCollection(name, options = {})
```

##### **Behavior**

| Aspect              | Details                                                            |
| ------------------- | ------------------------------------------------------------------ |
| Purpose             | Run a `create` command for a collection name                       |
| Parameters          | `name: string`, `options: object` merged into the command document |
| Returns             | `Promise<object>` raw reply                                        |
| Side effects        | Creates a collection if the server accepts the command             |
| State changes       | None on `Db`                                                       |
| Emitted events      | None                                                               |
| Throws / errors     | Same connection and server error path as `command()`               |
| Cleanup / lifecycle | Automatic connection release through the client                    |
| Runtime environment | Connected RawMongo `MongoClient`                                   |

##### **Confirmed implementation details**

The method is implemented as:

```js picker
return this.command({ create: name, ...options });
```

That means:

* `options` is **not** passed as execution options.
* Overlapping keys in `options` can override `create` because the spread happens last.

##### **Example**

```js picker
await db.createCollection('events');
```

> Warning
> If you need a session-aware or transaction-aware create operation, use:
>
> ```js picker
> await db.command({ create: 'events' }, { session });
> ```
>
> Do **not** rely on `db.createCollection('events', { session })` for that behavior.

#### **3.2 `dropCollection(name)`**

##### **Signature**

```js picker
db.dropCollection(name)
```

##### **Behavior**

| Aspect              | Details                                                        |
| ------------------- | -------------------------------------------------------------- |
| Purpose             | Run a `drop` command for one collection                        |
| Parameters          | `name: string`                                                 |
| Returns             | `Promise<object>` raw reply                                    |
| Side effects        | Removes the named collection if the server accepts the command |
| State changes       | None on `Db`                                                   |
| Emitted events      | None                                                           |
| Throws / errors     | Same connection and server error path as `command()`           |
| Cleanup / lifecycle | Automatic connection release through the client                |
| Runtime environment | Connected RawMongo `MongoClient`                               |

##### **Confirmed implementation details**

This method has no `options` parameter. It always executes:

```js picker
return this.command({ drop: name });
```

##### **Example**

```js picker
await db.dropCollection('events_archive');
```

> Note
> If you need exact command control or execution options, call `db.command({ drop: 'events_archive' }, options)` directly.

#### **3.3 `renameCollection(fromCollection, toCollection, options = {})`**

##### **Signature**

```js picker
db.renameCollection(fromCollection, toCollection, options = {})
```

##### **Behavior**

| Aspect              | Details                                                             |
| ------------------- | ------------------------------------------------------------------- |
| Purpose             | Rename a collection using the server’s `renameCollection` command   |
| Parameters          | `fromCollection: string`, `toCollection: string`, `options: object` |
| Returns             | `Promise<object>` raw reply                                         |
| Side effects        | Renames the server-side namespace if accepted                       |
| State changes       | None on `Db`                                                        |
| Emitted events      | None                                                                |
| Throws / errors     | Same connection and server error path as other command methods      |
| Cleanup / lifecycle | Automatic connection release through the client                     |
| Runtime environment | Connected RawMongo `MongoClient`                                    |

##### **Confirmed implementation details**

By default, the command document is built like this:

```js picker
const cmd = {
  renameCollection: `${this.databaseName}.${fromCollection}`,
  to: `${this.databaseName}.${toCollection}`,
  dropTarget: options.dropTarget || false,
  ...options
};
return this.client.executeCommand('admin', cmd);
```

That means:

* The command is always sent to the `admin` database.
* The default source and target namespaces are both prefixed with the current `databaseName`.
* `dropTarget` defaults to `false` when omitted.
* `options` is spread last, so overlapping keys can override `renameCollection`, `to`, or `dropTarget`.
* `options` is **not** passed as a separate execution-options object.

##### **Example**

```js picker
await db.renameCollection('events', 'events_archive', {
  dropTarget: true
});
```

> Warning
> `db.renameCollection(..., { session })` does **not** pass `session` as an execution option.
> For session-aware renames, use `executeDbAdminCommand()`.

#### **3.4 `dropDatabase()`**

##### **Signature**

```js picker
db.dropDatabase()
```

##### **Behavior**

| Aspect              | Details                                                        |
| ------------------- | -------------------------------------------------------------- |
| Purpose             | Drop the current database                                      |
| Parameters          | None                                                           |
| Returns             | `Promise<object>` raw reply                                    |
| Side effects        | Removes the current database if the server accepts the command |
| State changes       | None on `Db`                                                   |
| Emitted events      | None                                                           |
| Throws / errors     | Same connection and server error path as `command()`           |
| Cleanup / lifecycle | Automatic connection release through the client                |
| Runtime environment | Connected RawMongo `MongoClient`                               |

##### **Confirmed implementation details**

This method always runs:

```js picker
return this.command({ dropDatabase: 1 });
```

##### **Example**

```js picker
await db.dropDatabase();
```

#### **3.5 `createView(name, source, pipeline, options = {})`**

##### **Signature**

```js picker
db.createView(name, source, pipeline, options = {})
```

##### **Behavior**

| Aspect              | Details                                                                |
| ------------------- | ---------------------------------------------------------------------- |
| Purpose             | Create a database view                                                 |
| Parameters          | `name: string`, `source: string`, `pipeline: Array`, `options: object` |
| Returns             | `Promise<object>` raw reply                                            |
| Side effects        | Creates a server-side view if the command succeeds                     |
| State changes       | None on `Db`                                                           |
| Emitted events      | None                                                                   |
| Throws / errors     | Same connection and server error path as `command()`                   |
| Cleanup / lifecycle | Automatic connection release through the client                        |
| Runtime environment | Connected RawMongo `MongoClient`                                       |

##### **Confirmed implementation details**

The method builds:

```js picker
const cmd = {
  create: name,
  viewOn: source,
  pipeline: pipeline,
  ...options
};
return this.command(cmd);
```

That means:

* `pipeline` is passed through as provided.
* There is no client-side validation of the pipeline in this file.
* `options` is merged into the command document rather than passed separately.
* Overlapping keys in `options` can override `create`, `viewOn`, or `pipeline`.

##### **Example**

```js picker
await db.createView('events_view', 'events', [
  { $match: { archived: false } }
]);
```

#### **3.6 `stats(options = {})`**

##### **Signature**

```js picker
db.stats(options = {})
```

##### **Behavior**

| Aspect              | Details                                              |
| ------------------- | ---------------------------------------------------- |
| Purpose             | Run the `dbStats` command                            |
| Parameters          | `options: object`, but only `options.scale` is used  |
| Returns             | `Promise<object>` raw reply                          |
| Side effects        | None expected beyond command execution               |
| State changes       | None on `Db`                                         |
| Emitted events      | None                                                 |
| Throws / errors     | Same connection and server error path as `command()` |
| Cleanup / lifecycle | Automatic connection release through the client      |
| Runtime environment | Connected RawMongo `MongoClient`                     |

##### **Confirmed implementation details**

The implementation is exact:

```js picker
return this.command({ dbStats: 1, scale: options.scale || 1 });
```

That means:

* Only `options.scale` is read.
* Every other key in `options` is ignored by this method.
* Because the implementation uses `|| 1`, any falsy `scale` value becomes `1`.

##### **Example**

```js picker
const stats = await db.stats({ scale: 1024 });
console.log(stats);
```

> Warning
> `db.stats({ session })` does **not** forward `session`.
> If you need exact `dbStats` command control, use:
>
> ```js picker
> await db.command({ dbStats: 1, scale: 1024 }, { session });
> ```

### **4. Public API — Collection Discovery and Metadata**

These methods all read collection metadata, but they return different shapes.

| Need                                                    | Use                    | Return type             | Transformation                                       |
| ------------------------------------------------------- | ---------------------- | ----------------------- | ---------------------------------------------------- |
| Collection wrappers you can immediately call methods on | `collections()`        | `Promise<Collection[]>` | Maps each entry to `new Collection(this, info.name)` |
| Raw metadata documents                                  | `getCollectionInfos()` | `Promise<object[]>`     | No normalization                                     |
| Names only                                              | `getCollectionNames()` | `Promise<string[]>`     | Maps `info.name`                                     |

#### **4.1 `collections(options = {})`**

##### **Signature**

```js picker
db.collections(options = {})
```

##### **Behavior**

| Aspect              | Details                                                     |
| ------------------- | ----------------------------------------------------------- |
| Purpose             | List database entries and wrap them as `Collection` objects |
| Parameters          | `options: object` merged into the `listCollections` command |
| Returns             | `Promise<Collection[]>`                                     |
| Side effects        | Read-only command                                           |
| State changes       | None on `Db`                                                |
| Emitted events      | None                                                        |
| Throws / errors     | Same connection and server error path as `command()`        |
| Cleanup / lifecycle | Automatic connection release through the client             |
| Runtime environment | Connected RawMongo `MongoClient`                            |

##### **Confirmed implementation details**

The method does this:

```js picker
const res = await this.command({ listCollections: 1, ...options });
const batch = res.cursor?.firstBatch || [];
return batch.map(info => new Collection(this, info.name));
```

Important consequences:

* The server reply is reduced to names only.
* Metadata from each `info` document is discarded.
* No filtering is applied by `Db` itself.
* The method does not distinguish entry types; every returned entry becomes a `Collection` wrapper.
* `options` is merged into the command document, not forwarded as execution options.

##### **Example**

```js picker
const handles = await db.collections();

for (const coll of handles) {
  console.log(coll.collectionName);
}
```

> Note
> Use `getCollectionInfos()` when you need the raw metadata instead of `Collection` wrappers.

#### **4.2 `getCollectionInfos(filter = {}, options = {})`**

##### **Signature**

```js picker
db.getCollectionInfos(filter = {}, options = {})
```

##### **Behavior**

| Aspect              | Details                                              |
| ------------------- | ---------------------------------------------------- |
| Purpose             | Return raw `listCollections` metadata documents      |
| Parameters          | `filter: object`, `options: object`                  |
| Returns             | `Promise<object[]>` raw `firstBatch` array or `[]`   |
| Side effects        | Read-only command                                    |
| State changes       | None on `Db`                                         |
| Emitted events      | None                                                 |
| Throws / errors     | Same connection and server error path as `command()` |
| Cleanup / lifecycle | Automatic connection release through the client      |
| Runtime environment | Connected RawMongo `MongoClient`                     |

##### **Confirmed implementation details**

The command is assembled as:

```js picker
const res = await this.command({
  listCollections: 1,
  filter: filter,
  ...options
});
return res.cursor?.firstBatch || [];
```

Important consequences:

* The return value is the raw `firstBatch` array.
* No normalization is applied.
* `options` is spread **after** `filter`, so `options.filter` overrides the `filter` argument if both are supplied.
* `options` is merged into the command document, not forwarded as execution options.

##### **Example**

```js picker
const infos = await db.getCollectionInfos();

console.dir(infos, { depth: null });
```

#### **4.3 `getCollectionNames()`**

##### **Signature**

```js picker
db.getCollectionNames()
```

##### **Behavior**

| Aspect              | Details                                                         |
| ------------------- | --------------------------------------------------------------- |
| Purpose             | Return names from the raw collection-info list                  |
| Parameters          | None                                                            |
| Returns             | `Promise<string[]>`                                             |
| Side effects        | Read-only command                                               |
| State changes       | None on `Db`                                                    |
| Emitted events      | None                                                            |
| Throws / errors     | Same connection and server error path as `getCollectionInfos()` |
| Cleanup / lifecycle | Automatic connection release through the client                 |
| Runtime environment | Connected RawMongo `MongoClient`                                |

##### **Confirmed implementation details**

The method is implemented as:

```js picker
const infos = await this.getCollectionInfos();
return infos.map(info => info.name);
```

That means:

* It always uses `getCollectionInfos()` with no filter.
* It preserves the order returned from that call.
* It does not distinguish collections from other returned entries.
* It allocates no `Collection` wrappers.

##### **Example**

```js picker
const names = await db.getCollectionNames();
console.log(names);
```

### **5. Practical Usage Guidance**

#### **5.1 Use the right layer for the job**

| Situation                                                          | Best method                                                                     |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| You need exact command control or execution options like `session` | `command()` or `executeDbAdminCommand()`                                        |
| You want a simple helper and do not need execution options         | Convenience methods like `createCollection()`, `dropDatabase()`, `createView()` |
| You want wrapper objects for later collection calls                | `collections()`                                                                 |
| You want raw metadata                                              | `getCollectionInfos()`                                                          |
| You want only names                                                | `getCollectionNames()`                                                          |

#### **5.2 Safe pattern for session-aware operations**

```js picker
const session = client.startSession();

try {
  await db.command({ create: 'audit_log' }, { session });

  const stats = await db.command({ dbStats: 1, scale: 1024 }, { session });
  console.log(stats);
} finally {
  session.endSession();
}
```

#### **5.3 When to avoid convenience helpers**

Avoid the convenience helpers in this chapter when you need:

* session or transaction propagation
* exact command documents
* guaranteed separation between command fields and execution options

In those cases, the low-level command methods are more predictable.

### **6. Confirmed Implementation Notes**

| Behavior                                                                                                                                          | Status      | Why it matters                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------- |
| `command()`, `runCommand()`, and `executeDbAdminCommand()` are the only methods in this chapter that pass execution options separately            | ✅ Confirmed | These are the safe entry points for session-aware execution                                    |
| `createCollection()`, `renameCollection()`, `collections()`, `createView()`, and `getCollectionInfos()` merge `options` into the command document | ✅ Confirmed | Overlapping keys can override generated command fields                                         |
| `stats()` only uses `options.scale` and ignores the rest                                                                                          | ✅ Confirmed | Passing `session` or other option keys to `stats()` does not do what the signature may suggest |
| `collections()` discards raw metadata and returns `Collection` wrappers created from `info.name` only                                             | ✅ Confirmed | Use `getCollectionInfos()` if metadata matters                                                 |
| `getCollectionInfos()` returns raw `firstBatch` documents without normalization                                                                   | ✅ Confirmed | The method is the most faithful collection-discovery API in this chapter                       |
| `renameCollection()` always executes against `admin` and builds same-database namespace strings by default                                        | ✅ Confirmed | This explains both its target database and its public same-database shape                      |
| None of the methods in this chapter mutate the `Db` instance or emit events                                                                       | ✅ Confirmed | They are command routers, not stateful workflow objects  
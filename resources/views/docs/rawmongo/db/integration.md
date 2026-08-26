---
title: Integration Boundaries
description: CHAPTER 11 — Integration Boundaries with `MongoClient`, `Collection`, `Admin`, `Mongo`, and `Model`
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Integration Boundaries
tags: [rawmongo, db, database]
---
*(Production-Grade, Enterprise-Level Documentation)*

---


`Db` is the driver layer where connection-owned state becomes database-scoped behavior. This chapter documents how `Db` is created by `MongoClient`, how it hands work off to `Collection` and `Admin`, and how higher-level RawMongo entry points such as `Mongo` and `Model` eventually resolve back into real `Db` and `Collection` objects. The emphasis here is boundary behavior: what each adjacent module contributes, what stays owned by `Db`, and which escape hatches are source-proven.

### **1. Integration Map**

```text picker
MongoClient
   │
   ├── db(name) ───────────────► Db
   ├── startSession() ─────────► ClientSession
   ├── watch() ────────────────► ChangeStream (cluster scope)
   └── executeCommand(...) ◄─── Db / Collection / Admin / Cursor
                                  │
                                  ├── collection(name) ─────► Collection
                                  ├── admin() ─────────────► Admin
                                  ├── aggregate(...) ──────► AggregationCursor
                                  └── watch(...) ──────────► ChangeStream (db scope)

Higher-level layer:
MongoClient.connect()
   ├── Model.setClient(client)
   ├── Mongo.setClient(client)
   ├── Model._dbName = defaultDb
   └── Mongo.setDbName(defaultDb)

Mongo.db(name) ────────────────► client.db(name) ─────► Db
new Mongo('users') ────────────► client.db(...).collection(...) ─────► Collection
Model.native() ────────────────► cached raw Collection ───────────────► Collection
```

#### **1.1 Boundary matrix**

| Adjacent module     | How it connects to `Db`                                                          | What `Db` gains or exposes                                  |
| ------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `MongoClient`       | creates `Db` via `client.db(name)` and executes commands for it                  | connection, pool, sessions, command transport               |
| `Collection`        | created by `db.collection(name)`                                                 | document-level CRUD and collection-local helpers            |
| `Admin`             | created by `db.admin()`                                                          | admin-database commands and server helpers                  |
| `AggregationCursor` | created by `db.aggregate()`                                                      | lazy database-scoped aggregation execution                  |
| `ChangeStream`      | created by `db.watch()`                                                          | lazy database-scoped change notifications                   |
| `Mongo`             | resolves to `client.db(name)` or `client.db(name).collection(name)`              | higher-level shell-like access back into raw driver objects |
| `Model`             | builds cached raw collections via `client.db(dbName).collection(collectionName)` | ORM layer can always drop back to raw driver objects        |

### **2. `MongoClient` → `Db`**

`MongoClient` is the only normal constructor path for `Db` in application code, even though `Db` itself is publicly exported.

#### **2.1 How `MongoClient.db()` creates `Db`**

The implementation is direct:

```js picker
db(dbName) {
  const name = dbName || (
    this.s.parsedUrl && this.s.parsedUrl.pathname.length > 1
      ? this.s.parsedUrl.pathname.slice(1)
      : "test"
  );

  return new Db(this, name);
}
```

##### **Confirmed behavior**

| Behavior                                       | Meaning for `Db` users                                                                         |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `MongoClient.db()` always returns a fresh `Db` | No caching at the client layer                                                                 |
| No second `options` parameter exists           | Constructor-time `Db` options are not forwarded by `MongoClient.db()`                          |
| Default DB name depends on parsed URL state    | `client.db()` behaves differently before and after `connect()` when no explicit name is passed |

#### **2.2 Default database name is a client concern**

`Db` itself does not parse the URI. The database name comes from `MongoClient`.

##### **Before connect**

If `client.connect()` has not run yet, `this.s.parsedUrl` is still `null`, so:

```js picker
client.db().getName() // "test"
```

##### **After connect**

Once `connect()` parses the URI and stores `parsedUrl`, the default comes from the connection string path when present.

##### **Example**

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

console.log(client.db().getName()); // "test"

await client.connect();

console.log(client.db().getName()); // "app"

await client.close();
```

#### **2.3 What `Db` gets from `MongoClient.executeCommand()`**

`Db` does not know how to talk to the wire protocol directly. It relies on:

```js picker
client.executeCommand(dbName, command, options)
```

From the adjacent `MongoClient` implementation, that means `Db` automatically inherits:

| Downstream client behavior         | Effect on `Db` operations                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------ |
| pool existence check               | all `Db` command paths fail if the client is not connected                     |
| connection acquisition and release | `Db` methods do not manage sockets themselves                                  |
| `$db` injection                    | raw commands do not need to add `$db` manually                                 |
| `session` → `lsid` injection       | `db.command(..., { session })` is the correct session-aware path               |
| transaction field injection        | transaction semantics come from the client/session layer, not from `Db` itself |

> Note
> This is why `db.command(command, options)` is more precise than many convenience helpers. It preserves the boundary between command fields and execution options.

#### **2.4 Session ownership stays on the client**

`Db` has no `startSession()` method. Sessions are created only through:

```js picker
const session = client.startSession();
```

Then passed into methods that truly forward execution options separately.

##### **Example**

```js picker
const session = client.startSession();

try {
  await db.command({ ping: 1 }, { session });
} finally {
  session.endSession();
}
```

#### **2.5 Client-level watch vs database-level watch**

`MongoClient.watch()` and `Db.watch()` both return `ChangeStream`, but the parent object changes the scope.

| Entry point      | Parent type   | Scope        | Internal distinction                                                |
| ---------------- | ------------- | ------------ | ------------------------------------------------------------------- |
| `client.watch()` | `MongoClient` | cluster-wide | `ChangeStream` adds `allChangesForCluster: true` and uses `admin.1` |
| `db.watch()`     | `Db`          | one database | `ChangeStream` uses `"<db>.1"`                                      |

This is an integration boundary worth preserving in production code.

### **3. `Db` → `Collection`**

`Collection` is the main downstream object produced by `Db`.

#### **3.1 Construction path**

`Db` creates collections with:

```js picker
new Collection(this, name, options)
```

And `Collection` stores:

| Field            | Value                   |
| ---------------- | ----------------------- |
| `db`             | the originating `Db`    |
| `collectionName` | provided name           |
| `options`        | provided options object |

That means every `Collection` has a stable back-reference to the `Db` that created it.

#### **3.2 What `Collection` reads from `Db`**

`Collection` exposes these derived getters:

```js picker
get client() {
  return this.db.client;
}

get dbName() {
  return this.db.databaseName;
}
```

So `Collection` treats `Db` as its source of truth for:

* the underlying client
* the database name

#### **3.3 Collection command execution still goes through the client**

`Collection.execute()` is implemented as:

```js picker
return this.db.client.executeCommand(this.db.databaseName, command, options);
```

That means `Collection` does not bypass `Db`’s execution model. It simply reads the database identity from `Db` and forwards work to the same client.

#### **3.4 `Db.aggregate()` vs `Collection.aggregate()`**

These two methods return the same cursor class, but with different namespaces and scopes.

| Method                                    | Namespace used        | Aggregate target                              |
| ----------------------------------------- | --------------------- | --------------------------------------------- |
| `db.aggregate(pipeline, options)`         | `"<db>.1"`            | database scope, forced `aggregate: 1`         |
| `collection.aggregate(pipeline, options)` | `"<db>.<collection>"` | collection scope, normal collection aggregate |

##### **Practical effect**

Use `Db.aggregate()` for database-level pipelines. Use `Collection.aggregate()` for document collection pipelines.

#### **3.5 `Db.watch()` vs `Collection.watch()`**

Both create `ChangeStream`, but `ChangeStream` inspects the parent type.

| Method               | Parent passed into `ChangeStream` | Scope           |
| -------------------- | --------------------------------- | --------------- |
| `db.watch()`         | `Db`                              | database-wide   |
| `collection.watch()` | `Collection`                      | collection-wide |

The same `ChangeStream` class branches internally based on whether the parent has `collectionName` and `db`, or `databaseName` and `client`.

#### **3.6 Collection index helpers are proxies back to `Db`**

In `collection.js`, these methods are direct delegations:

| `Collection` method                  | Delegates to                                            |
| ------------------------------------ | ------------------------------------------------------- |
| `createIndex(keys, options)`         | `db.createIndex(collectionName, keys, options)`         |
| `createIndexes(indexSpecs, options)` | `db.createIndexes(collectionName, indexSpecs, options)` |
| `dropIndex(indexName, options)`      | `db.dropIndex(collectionName, indexName, options)`      |
| `dropIndexes(options)`               | `db.dropIndexes(collectionName, options)`               |
| `listIndexes(options)`               | `db.listIndexes(collectionName, options)`               |
| `indexInformation(options)`          | `db.indexInformation(collectionName, options)`          |

##### **Important consequence**

All of `Db`’s index semantics propagate upward into `Collection`, including:

* `createIndexes()` mutating missing `name` fields onto original spec objects
* `listIndexes()` returning only `cursor.firstBatch`
* `indexInformation()` being a lossy reduction

#### **3.7 Collection lifecycle helpers also delegate back to `Db`**

| `Collection` method        | Delegates to                                            |
| -------------------------- | ------------------------------------------------------- |
| `rename(newName, options)` | `db.renameCollection(collectionName, newName, options)` |
| `drop(options)`            | `db.dropCollection(collectionName, options)`            |

This keeps collection identity local, but database lifecycle routing centralized in `Db`.

#### **3.8 Query-builder bridge lives below `Db`, not inside it**

`Collection.table()` returns:

```js picker
new QueryBuilder(this)
```

So the layering is:

```text picker
Db → Collection → QueryBuilder
```

`Db` itself does not construct `QueryBuilder`. It only creates the `Collection` that later exposes `table()`.

##### **Example**

```js picker
const users = db.collection('users');
const query = users.table();
```

> Note
> This is the clean bridge from raw driver access into RawMongo’s fluent ORM query layer.

### **4. `Db` → `Admin`**

`Admin` is the other major wrapper produced by `Db`.

#### **4.1 Construction path**

`Db.admin()` always returns:

```js picker
new Admin(this)
```

The `Admin` helper keeps the original `Db` instance at `admin.db`.

#### **4.2 Normal `Admin` execution path**

`Admin.command()` is implemented as:

```js picker
return this.db.client.executeCommand('admin', command, options);
```

That means most `Admin` helpers ignore `db.databaseName` and force the `admin` database.

#### **4.3 What `Admin` adds on top of `Db`**

The current `Admin` helper exposes server-oriented wrappers such as:

* `buildInfo()`
* `serverStatus()`
* `ping()`
* `listDatabases()`
* `replSetGetStatus()`

All of these call `admin.command(...)`, which means they always execute against `admin`.

#### **4.4 `validateCollection()` is the important exception**

`Admin.validateCollection(collectionName, options)` does **not** go through `Admin.command()`.

It executes:

```js picker
return this.db.client.executeCommand(this.db.databaseName, cmd, options);
```

So it targets the parent `Db`’s database name.

##### **Confirmed consequence**

| Call                                     | Effective target database |
| ---------------------------------------- | ------------------------- |
| `db.admin().ping()`                      | `admin`                   |
| `db.admin().serverStatus()`              | `admin`                   |
| `db.admin().validateCollection('users')` | `db.databaseName`         |

This is one of the most important adjacent-module exceptions around `Db`.

#### **4.5 `db.admin()` vs `db.getSiblingDB('admin')`**

These are not interchangeable.

| Expression                 | Returns | Best for                                                       |
| -------------------------- | ------- | -------------------------------------------------------------- |
| `db.admin()`               | `Admin` | admin helper methods and admin commands                        |
| `db.getSiblingDB('admin')` | `Db`    | general raw database commands targeted at the `admin` database |

##### **Example**

```js picker
const adminHelper = db.admin();
const adminDb = db.getSiblingDB('admin');

await adminHelper.ping();
await adminDb.command({ ping: 1 });
```

Both can reach admin commands, but through different surfaces.

### **5. `MongoClient.connect()` Auto-Wiring → `Mongo` and `Model`**

One of the most important integration behaviors is not in `Db` itself, but in `MongoClient.connect()`.

#### **5.1 What `connect()` wires automatically**

After the pool connects, the client does this:

```js picker
Model.setClient(this);
Mongo.setClient(this);

const defaultDb = parsed.pathname.length > 1 ? parsed.pathname.substring(1) : 'test';

Model._dbName = defaultDb;
Mongo.setDbName(defaultDb);
```

##### **Confirmed consequence**

Once `connect()` has completed:

* `Mongo` knows the active client
* `Mongo` knows the default database name
* `Model` knows the active client
* `Model` knows the default database name

This is how higher-level RawMongo usage can resolve back into real `Db` and `Collection` objects without extra manual configuration.

### **6. `Mongo` → `Db` and `Collection`**

`Mongo` is a higher-level, shell-like facade that resolves into raw driver objects.

#### **6.1 `new Mongo(collectionName)` does not return a `Mongo` instance**

Its constructor resolves a client and db name, then returns:

```js picker
client.db(dbName).collection(collectionName)
```

So the real return value is a raw `Collection`.

> Warning
> `new Mongo('users')` is a constructor call that returns a `Collection`, not a persistent `Mongo` wrapper instance.

#### **6.2 `Mongo.db(name)` returns a real `Db`**

The static helper is:

```js picker
static db(name) {
  const client = Mongo._client || Model._client;
  if (!client) throw new Error("Mongo: Client not connected.");
  return client.db(name);
}
```

So `Mongo.db(name)` is a direct higher-level route back into `Db`.

##### **Example**

```js picker
import { MongoClient, Mongo } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const adminDb = Mongo.db('admin');
const pong = await adminDb.command({ ping: 1 });

console.log(pong.ok);

await client.close();
```

#### **6.3 `Mongo.collection(name)` and `Mongo.get(name)` resolve to `Collection`**

Both are aliases around `new Mongo(name, options)`.

That means the higher-level `Mongo` layer splits this way:

| Entry point              | Returns        |
| ------------------------ | -------------- |
| `Mongo.db(name)`         | `Db`           |
| `Mongo.collection(name)` | `Collection`   |
| `Mongo.get(name)`        | `Collection`   |
| `Mongo.table(name)`      | `QueryBuilder` |

`Db` is therefore the raw database escape hatch from the `Mongo` facade.

### **7. `Model` → Cached Raw `Collection` → `Db`**

`Model` sits above the driver layer, but it ultimately resolves through `Db` and `Collection`.

#### **7.1 How `Model` resolves its raw collection**

`Model._collection()`:

1. resolves the active client
2. resolves the model’s db name
3. computes the collection name
4. caches the raw collection handle per subclass
5. builds that handle with:

```js picker
client.db(dbName).collection(colName)
```

So `Model` depends on the same `Db` and `Collection` constructors as any manual driver code.

#### **7.2 Cache behavior matters here**

`Model._collection()` caches the resulting raw `Collection` handle per subclass and invalidates it when `Model.setClient()` bumps `_clientEpoch`.

##### **Why this matters for `Db`**

Unlike `Db.collection()`, which always returns a fresh wrapper, `Model._collection()` may return a cached `Collection` instance across calls.

This is an adjacent-module caching layer above `Db`, not behavior implemented by `Db` itself.

#### **7.3 `Model.native()` is the raw driver escape hatch**

`Model.native()` simply returns:

```js picker
this._collection()
```

So a model class can always drop down to a raw `Collection`, and from there still access the originating `Db` through `collection.db`.

##### **Example**

```js picker
import { MongoClient, Model } from '#rawmongo';

class User extends Model {}

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const users = User.native();   // raw Collection
const db = users.db;           // Db that created that Collection

const pong = await db.command({ ping: 1 });
console.log(pong.ok);

await client.close();
```

#### **7.4 Model-level methods inherit `Collection` and `Db` semantics**

From the adjacent `model.js` implementation:

| `Model` method    | Delegates to                            |
| ----------------- | --------------------------------------- |
| `createIndex()`   | `this._collection().createIndex(...)`   |
| `createIndexes()` | `this._collection().createIndexes(...)` |
| `dropIndex()`     | `this._collection().dropIndex(...)`     |
| `dropIndexes()`   | `this._collection().dropIndexes(...)`   |
| `watch()`         | `this._collection().watch(...)`         |
| `aggregate()`     | `this._collection().aggregate(...)`     |

So `Db` behaviors can surface all the way up through:

```text picker
Model → Collection → Db
```

Especially for index management, because collection index helpers are direct proxies back into `Db`.

### **8. Layer Selection Guide**

This chapter’s main practical question is: which layer should own the operation?

#### **8.1 Choose by ownership**

| You need to do this                                                | Best layer                      | Why                                         |
| ------------------------------------------------------------------ | ------------------------------- | ------------------------------------------- |
| connect, close, start a session, size the pool                     | `MongoClient`                   | connection and resource ownership live here |
| run a database command, list collections, open a db-wide watch     | `Db`                            | database-scoped boundary                    |
| read/write documents, run collection aggregation, collection watch | `Collection`                    | collection-scoped boundary                  |
| run server/admin commands                                          | `Admin` or `Db` against `admin` | admin-specific surface                      |
| use shell-like shortcuts                                           | `Mongo`                         | convenience facade                          |
| use cached ORM access and schema/model logic                       | `Model`                         | higher-level abstraction                    |

#### **8.2 Safe escape-hatch paths**

| Starting point      | Safe lower-level escape hatch                 |
| ------------------- | --------------------------------------------- |
| `Model`             | `Model.native()`                              |
| `Mongo.table(name)` | `Mongo.collection(name)` or `Mongo.db(name)`  |
| `Collection`        | `collection.db`                               |
| `Db`                | `db.command()` / `db.executeDbAdminCommand()` |

> Tip
> When behavior depends on exact command routing, move downward one layer until you are at `Db.command(...)` or `Admin.command(...)`.

### **9. Production Recipes Across Boundaries**

#### **9.1 Start high-level, drop to `Db` only for one raw command**

```js picker
import { MongoClient, Mongo } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const db = Mongo.db('app');
const result = await db.command({ ping: 1 });

console.log(result.ok);

await client.close();
```

This uses the high-level auto-wired facade but still lands on a real `Db`.

#### **9.2 Start from a `Model`, then access its raw `Db`**

```js picker
import { MongoClient, Model } from '#rawmongo';

class User extends Model {}

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const users = User.native();  // Collection
const db = users.db;          // Db

console.log(await db.getCollectionNames());

await client.close();
```

This is the cleanest ORM-to-driver bridge in the current codebase.

#### **9.3 Start with `Db`, then move up into the query builder**

```js picker
const users = db.collection('users');
const query = users.table();
```

This is the raw-driver-to-ORM bridge.

#### **9.4 Use `Db` plus `Admin` together**

```js picker
const appDb = client.db('app');
const admin = appDb.admin();

const serverStatus = await admin.serverStatus();
const appStats = await appDb.stats();

console.log(serverStatus.ok, appStats.ok);
```

This keeps server-scoped and database-scoped concerns separate.

#### **9.5 Share one session across `Db` and `Collection` work**

```js picker
const session = client.startSession();

try {
  await db.command({ ping: 1 }, { session });
  await db.collection('users').execute({ count: 'users', query: {} }, { session });
} finally {
  session.endSession();
}
```

This works because both `Db.command()` and `Collection.execute()` ultimately call `client.executeCommand(...)` with separate execution options.

### **10. Troubleshooting Matrix for Integration Boundaries**

| Symptom                                                                                                           | Likely cause                                                                               | How to confirm                                                            | Fix                                                               |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `Mongo.db('admin')` throws `Mongo: Client not connected.`                                                         | `MongoClient.connect()` has not auto-wired `Mongo` yet                                     | Check whether `await client.connect()` ran                                | Connect first or manually set the client                          |
| `User.native()` throws `Database client not set. Call Model.setClient(client).`                                   | `Model` has not been wired to a client                                                     | Check whether `connect()` has completed or `Model.setClient()` was called | Connect the client first                                          |
| `db.admin().validateCollection('users')` ran against the application DB instead of `admin`                        | `validateCollection()` is implemented as a parent-db exception                             | Inspect `admin.js` behavior or compare with `admin.command()`             | Use `admin.command(...)` for forced-admin behavior                |
| Two `db.collection('users')` calls are not identical objects, but `User.native()` keeps returning the same handle | `Db` does not cache collections, but `Model._collection()` does                            | Compare object identity from each path                                    | Choose the layer whose caching behavior matches your need         |
| `db.watch()` and `collection.watch()` return the same class but behave differently                                | `ChangeStream` scopes itself based on parent type                                          | Inspect whether the parent is `Db`, `Collection`, or `MongoClient`        | Choose the scope deliberately                                     |
| A session works with `db.command()` but not with a convenience helper                                             | The convenience helper merged `options` into the command document                          | Compare the helper implementation with `command()`                        | Use `db.command(...)` or `admin.command(...)`                     |
| `new Mongo('users')` does not behave like a normal instance                                                       | The constructor returns a `Collection`                                                     | Check `constructor.name` on the result                                    | Treat it as a collection factory, not a persistent wrapper object |
| `Mongo.table('users')` gives you a query builder, not a `Db`                                                      | `Mongo.table(name)` resolves through `new Mongo(name).table()`                             | Inspect the returned object                                               | Use `Mongo.db(name)` when you need `Db`                           |
| `Model.createIndexes()` mutated your specs                                                                        | `Model` delegates to `Collection.createIndexes()`, which delegates to `Db.createIndexes()` | Log the specs before and after                                            | Clone spec objects before passing them in                         |

### **11. Confirmed Integration Notes**

| Behavior                                                                                                     | Status      | Why it matters                                                             |
| ------------------------------------------------------------------------------------------------------------ | ----------- | -------------------------------------------------------------------------- |
| `MongoClient.db(name)` returns `new Db(this, name)` with no second `options` argument                        | ✅ Confirmed | Constructor-time `Db` options are not forwarded by the client              |
| `MongoClient.connect()` auto-wires `Model` and `Mongo` to the connected client and default DB name           | ✅ Confirmed | Higher-level APIs can resolve back into real `Db` and `Collection` objects |
| `db.collection(name)` creates a `Collection` whose `db` property points back to the originating `Db`         | ✅ Confirmed | `Collection` can always recover client and db identity from `Db`           |
| `Collection.execute()` routes through `db.client.executeCommand(db.databaseName, ...)`                       | ✅ Confirmed | `Collection` uses the same command transport as `Db`                       |
| Collection index methods proxy back into `Db` index methods                                                  | ✅ Confirmed | `Db` index semantics surface through `Collection` and `Model`              |
| `db.admin()` returns `Admin`, and most `Admin` methods force the `admin` database                            | ✅ Confirmed | `Admin` is a helper surface, not a database switch                         |
| `Admin.validateCollection()` uses the parent `Db`’s database name instead of forcing `admin`                 | ✅ Confirmed | This is the key exception when integrating `Db` and `Admin`                |
| `Mongo.db(name)` returns a real `Db`                                                                         | ✅ Confirmed | High-level shell-style code can still drop into raw database commands      |
| `new Mongo(collectionName)` returns a `Collection`, not a `Mongo` instance                                   | ✅ Confirmed | Constructor behavior is intentionally factory-like                         |
| `Model.native()` returns a raw cached `Collection` built from `client.db(dbName).collection(collectionName)` | ✅ Confirmed | ORM code can always escape back to the raw driver layer                    |



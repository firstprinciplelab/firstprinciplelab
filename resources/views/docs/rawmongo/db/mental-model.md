---
title: Mental Model
description: CHAPTER 1 — Overview, Scope, and Mental Model
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Mental Model
tags: [rawmongo, db, database]
---
*(Production-Grade, Enterprise-Level Documentation)*

---

`Db` is RawMongo’s database-scoped driver object. It represents one database name on top of a connected `MongoClient`, creates `Collection` and `Admin` helpers on demand, forwards database-level commands through the client, and exposes database-wide capabilities such as collection management, metadata inspection, profiling, logging, indexes, aggregation, and change streams. It sits in the native driver layer: higher-level than pool/protocol/auth internals, lower-level than `Mongo`, `Model`, and `QueryBuilder`.

### **Table of Contents**

1. Export and responsibility overview
2. When to use `Db` vs not use it
3. Mental model
4. Lifecycle, state, and integration points
5. Quick start
6. Public API vs internal and compatibility behavior
7. Confirmed implementation notes

### **1. Export and Responsibility Overview**

| Export | Type  | Purpose                                         | Stable?         |
| ------ | ----- | ----------------------------------------------- | --------------- |
| `Db`   | Class | Database-scoped command hub and wrapper factory | ✅ Public export |

`Db` does not manage sockets, authentication, pooling, or session lifecycles. Those responsibilities stay in `MongoClient`, `ConnectionPool`, and `ClientSession`. `Db` itself also emits no events. Evented behavior lives in objects it returns, such as `ChangeStream`.

##### **What `Db` actually does**

| Responsibility                                    | Entry points                                                                                            | Return shape                                 | Execution model                                           |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------- |
| Create collection wrappers                        | `collection()`, `getCollection()`                                                                       | `Collection`                                 | Local object creation only                                |
| Discover collections                              | `collections()`, `getCollectionInfos()`, `getCollectionNames()`                                         | `Collection[]`, raw info objects, `string[]` | Immediate server command                                  |
| Execute database commands                         | `command()`, `runCommand()`, `createCollection()`, `dropDatabase()`, `stats()`, profiling, user helpers | Usually raw server reply objects             | Immediate server command                                  |
| Bridge to admin scope                             | `admin()`, `executeDbAdminCommand()`, `getLogComponents()`, `setLogLevel()`                             | `Admin` or raw server reply                  | `admin()` is local; others call the server                |
| Open database-wide streaming/aggregation surfaces | `watch()`, `aggregate()`                                                                                | `ChangeStream`, `AggregationCursor`          | Lazy wrapper creation; network work starts on consumption |

> Note
> Unless a method explicitly transforms the reply, `Db` returns the raw command result that came back from `MongoClient.executeCommand()`.

### **2. When to Use `Db` vs Not Use It**

`Db` is the right layer when the operation belongs to a database as a whole rather than to one document collection or to the client connection.

| Use `Db` when you need…                                                              | Better choice when you need…                           | Why                                                                                     |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Database-wide commands like `dbStats`, `listCollections`, `profile`, or `createView` | `Collection`                                           | Collection methods are more direct for document CRUD and collection-local helpers       |
| A database-wide escape hatch for raw commands                                        | `Admin`                                                | `Admin` is clearer for commands that should always target the `admin` database          |
| A way to open a database-scoped change stream or aggregation cursor                  | `Collection`                                           | Collection scope is narrower when you only need one collection                          |
| Database-scoped index management by collection name                                  | `Collection`                                           | If you already have a collection handle, collection index helpers express intent better |
| Shell-parity helpers like `getSiblingDB()` or `getCollection()`                      | `MongoClient`                                          | Connection, sessions, and shutdown belong to the client, not the database wrapper       |
| Native driver semantics                                                              | `Model`, `Mongo`, `QueryBuilder`, `Schema`, `Migrator` | Those modules add higher-level abstractions, not raw database command control           |

> Warning
> `admin()` is not the same as `getSiblingDB('admin')`.
> `admin()` returns an `Admin` helper bound to the current `Db` instance. `getSiblingDB('admin')` returns another `Db` instance.

### **3. Mental Model**

`Db` is a thin object with one main job: take a database name and route operations through the connected client. Most methods do one of two things:

1. Create another helper object without touching the network.
2. Build a command document and delegate to `client.executeCommand()`.

That makes `Db` cheap to create and cheap to pass around. It is mostly a naming and routing layer.

##### **The core flow**

```text picker
MongoClient.connect()
        │
        ▼
client.db('app')
        │
        ▼
new Db(client, 'app', options)
        │
        ├── collection('users')  ─────► new Collection(db, 'users')
        ├── admin()              ─────► new Admin(db)
        ├── command({...}, exec) ─────► client.executeCommand('app', ...)
        ├── watch(...)           ─────► new ChangeStream(db, ...)
        └── aggregate(...)       ─────► new AggregationCursor(client, 'app.1', ...)
```

##### **What happens immediately, and what is lazy**

| Call                     | Immediate effect                                                 | Server round trip now? |
| ------------------------ | ---------------------------------------------------------------- | ---------------------- |
| `client.db('app')`       | Creates a `Db` wrapper                                           | No                     |
| `db.collection('users')` | Creates a `Collection` wrapper                                   | No                     |
| `db.admin()`             | Creates an `Admin` wrapper                                       | No                     |
| `db.watch()`             | Creates a `ChangeStream` wrapper                                 | No                     |
| `db.aggregate([...])`    | Creates an `AggregationCursor`                                   | No                     |
| `db.command({...})`      | Forwards to `MongoClient.executeCommand()`                       | Yes                    |
| `db.stats()`             | Sends `dbStats` command                                          | Yes                    |
| `db.collections()`       | Sends `listCollections` and maps names to `Collection` instances | Yes                    |

##### **What `Db` returns**

| Method family              | Example                                                       | Return type                            | Notes                                          |
| -------------------------- | ------------------------------------------------------------- | -------------------------------------- | ---------------------------------------------- |
| Wrapper factories          | `collection('users')`, `admin()`                              | `Collection`, `Admin`                  | No built-in caching                            |
| Streaming/cursor factories | `watch()`, `aggregate()`                                      | `ChangeStream`, `AggregationCursor`    | Lazy execution                                 |
| Raw command helpers        | `command()`, `createCollection()`, `dropDatabase()`           | Raw reply objects                      | Passed through with little or no normalization |
| Transformed helpers        | `collections()`, `getCollectionNames()`, `indexInformation()` | `Collection[]`, `string[]`, object map | These are the main transformation exceptions   |

### **4. Lifecycle, State, and Integration Points**

A `Db` instance stores only a small amount of state.

| Field            | Type           |     Default | Meaning                                     | Notes                                                |
| ---------------- | -------------- | ----------: | ------------------------------------------- | ---------------------------------------------------- |
| `client`         | `MongoClient`  |    required | The connected client used for all execution | Required for every operation                         |
| `databaseName`   | `string`       |    required | The database this wrapper targets           | Used in nearly every command                         |
| `options`        | `object`       |        `{}` | Original constructor options                | Stored as-is                                         |
| `readPreference` | any / `string` | `'primary'` | Stored database read preference             | Stored on the instance, not auto-merged by this file |
| `readConcern`    | any            | `undefined` | Stored read concern                         | Stored on the instance, not auto-merged by this file |
| `writeConcern`   | any            | `undefined` | Stored write concern                        | Stored on the instance, not auto-merged by this file |

##### **State mutation profile**

| Action                                      | Mutates `Db` instance state?                                          | Notes                                                               |
| ------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Construction                                | Yes                                                                   | Sets fields shown above                                             |
| `collection()`, `admin()`, `getSiblingDB()` | No                                                                    | Creates new wrappers                                                |
| `command()` and most command helpers        | No                                                                    | Work is delegated to the client                                     |
| `watch()` and `aggregate()`                 | No                                                                    | Returned objects manage their own cursor or stream state            |
| `createIndexes()`                           | No `Db` mutation, but it does mutate user-provided index spec objects | Missing index names are written back into the original spec objects |

##### **Integration points**

| Adjacent module     | How `Db` integrates with it                                                        | What that means for you                                                 |
| ------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `MongoClient`       | Every command path ends in `client.executeCommand()`                               | `Db` is unusable until the client is connected                          |
| `Collection`        | `collection()`, `getCollection()`, and `collections()` produce collection wrappers | Use these for document-level reads and writes                           |
| `Admin`             | `admin()` returns an admin helper that executes on the `admin` database            | Use this when the command is server-scoped                              |
| `AggregationCursor` | `aggregate()` creates a database-scoped cursor                                     | Database aggregation is lazy and cursor-driven                          |
| `ChangeStream`      | `watch()` creates a database-scoped change stream                                  | Consumption can be iterator-based or event-based through `ChangeStream` |
| `Mongo`             | `Mongo.db(name)` returns a `Db` instance                                           | High-level code can drop down to raw database commands                  |

> Warning
> The constructor stores `readPreference`, `readConcern`, and `writeConcern`, but this file does not automatically inject them into every outgoing command. When you need explicit execution options, pass them deliberately through `db.command(command, options)` or through cursor and change stream options.

### **5. Quick Start**

#### **5.1 Minimal native usage**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const db = client.db(); // Uses "app" from the connection string path

console.log(db.getName());                  // "app"
console.log(await db.command({ ping: 1 })); // Raw server reply
console.log(await db.getCollectionNames()); // Array of collection/view names

await client.close();
```

`client.db()` creates a `Db` wrapper immediately. The first network call here is `db.command({ ping: 1 })`.

#### **5.2 Create a collection wrapper and use collection-level CRUD**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db();

const users = db.collection('users'); // No I/O yet
const firstUser = await users.findOne({ email: 'alice@example.com' });

console.log(firstUser);

await client.close();
```

Use `Db` to select the database and create collection handles. Use `Collection` once the task becomes document-scoped.

#### **5.3 Send a database command with explicit execution options**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db();
const session = client.startSession();

try {
  const reply = await db.command({ ping: 1 }, { session });
  console.log(reply.ok);
} finally {
  session.endSession();
  await client.close();
}
```

This is the safest database-level entry point when you need execution options such as a session.

#### **5.4 Database-wide aggregation**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/admin').connect();
const db = client.db('admin');

const cursor = db.aggregate([{ $currentOp: {} }]);
const ops = await cursor.toArray();

console.log(ops);

await client.close();
```

`db.aggregate()` returns an `AggregationCursor`. The command is not sent until the cursor is consumed.

#### **5.5 Higher-level entry that still lands on `Db`**

```js picker
import { MongoClient, Mongo } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

// connect() wires the shared client and default db name into Mongo/Model
const adminDb = Mongo.db('admin'); // Returns a Db instance
console.log(await adminDb.command({ ping: 1 }));

await client.close();
```

This is useful when you are already in the higher-level RawMongo layer but need raw database commands.

> Note
> `Db` itself has no `close()` method. Resource ownership lives in `MongoClient`, `AggregationCursor`, and `ChangeStream`.

### **6. Public API vs Internal and Compatibility Behavior**

| Category                                                   | Members                                                                                                                                                      | Status                        | Notes                                                                                     |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- | ----------------------------------------------------------------------------------------- |
| Public driver surface                                      | `collection`, `command`, `runCommand`, `stats`, `collections`, `createView`, index helpers, `watch`, `aggregate`, `getCollectionInfos`, `getCollectionNames` | ✅ Public                      | This is the main `Db` API                                                                 |
| Important internal machinery that explains public behavior | Database-wide aggregation via `AggregationCursor`, database-wide change streams via `ChangeStream`, automatic index-name generation in `createIndexes()`     | ✅ Confirmed internal behavior | Useful to understand side effects and laziness, but not a stable contract to code against |
| Compatibility-oriented members                             | `executeDbAdminCommand`, `addUser`, `removeUser`, `authenticate`, `logout`, `printShardingStatus`, `commandHelp`                                             | 🧪 Compatibility / legacy     | Publicly callable, but not the preferred modern surface for most applications             |

`authenticate()` is explicitly unsupported in this implementation and always throws. `logout()` is implemented as a fixed `{ ok: 1 }` response.

### **7. Confirmed Implementation Notes**

| Behavior                                                                                                          | Status      | Why it matters                                                                                            |
| ----------------------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------- |
| `Db` itself emits no events                                                                                       | ✅ Confirmed | Use returned `ChangeStream` objects for evented change notifications                                      |
| `collection()`, `admin()`, and `getSiblingDB()` return new wrappers every call                                    | ✅ Confirmed | Do not assume object identity or internal handle caching                                                  |
| `collections()` returns `Collection[]`, while `getCollectionInfos()` returns raw collection/view metadata objects | ✅ Confirmed | Choose the helper that matches the shape you want                                                         |
| Most convenience helpers merge their `options` into the command document                                          | ✅ Confirmed | Database-level execution options are most explicit through `command()` and `runCommand()`                 |
| `createIndexes()` adds generated names back onto spec objects when `name` is missing                              | ✅ Confirmed | The method mutates user-supplied index spec objects                                                       |
| Database-wide `aggregate()` is implemented with `aggregate: 1` and a synthetic cursor namespace ending in `.1`    | ✅ Confirmed | This is internal plumbing behind the public cursor API                                                    |
| `watch()` is lazy                                                                                                 | ✅ Confirmed | The underlying cursor is opened only when the stream is first consumed or a `change` listener is attached |

> Warning
> This file contains comments about default read and write concerns being injected, but the executable implementation simply forwards the command and the explicit `options` you pass. Treat the code path as authoritative.
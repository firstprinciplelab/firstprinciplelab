---
title: Construction
description: CHAPTER 2 — Construction, Identity, and Wrapper Factories
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Construction
tags: [rawmongo, db, database]
---
*(Production-Grade, Enterprise-Level Documentation)*

---
This chapter documents how a `Db` instance is created, what state it actually holds, and how its no-I/O helper methods produce `Collection`, `Admin`, and sibling `Db` wrappers. The key implementation detail is that `Db` is lightweight: construction is local, most accessor methods are local, and real server work starts only when you call a command-bearing method.

### **1. How a `Db` Instance Is Obtained**

There are four practical ways a `Db` wrapper appears in RawMongo.

| Path                    | Example                                | Network I/O now? | Result | Notes                                         |
| ----------------------- | -------------------------------------- | ---------------- | ------ | --------------------------------------------- |
| `MongoClient.db()`      | `client.db()`                          | No               | `Db`   | Uses the client’s default database name logic |
| `MongoClient.db(name)`  | `client.db('analytics')`               | No               | `Db`   | Explicit database name                        |
| `Db.getSiblingDB(name)` | `db.getSiblingDB('archive')`           | No               | `Db`   | Creates another `Db` through the same client  |
| Direct construction     | `new Db(client, 'analytics', options)` | No               | `Db`   | Publicly possible because `Db` is exported    |

#### **1.1 Default database name resolution**

`MongoClient.db(dbName)` has this behavior in the provided implementation:

* If `dbName` is provided, RawMongo uses it directly.
* If `dbName` is omitted **after `connect()`**, RawMongo uses the connection-string path if present, otherwise `"test"`.
* If `dbName` is omitted **before `connect()`**, the URI has not been parsed yet, so the fallback is `"test"`.

> Warning
> `client.db()` is not equivalent before and after `connect()`.
> With a URI like `mongodb://127.0.0.1:27017/app`, `client.db().getName()` is `"test"` before `connect()`, and `"app"` after `connect()`.

##### **Example: default name before vs after connect**

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

console.log(client.db().getName()); // "test"

await client.connect();

console.log(client.db().getName()); // "app"

await client.close();
```

#### **1.2 Direct construction**

The class itself is publicly exported, so this is valid:

```js picker
import { MongoClient, Db } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const db = new Db(client, 'analytics', {
  readPreference: 'secondary',
  readConcern: { level: 'majority' },
  writeConcern: { w: 'majority' }
});

console.log(db.getName());         // "analytics"
console.log(db.readPreference);    // "secondary"

await client.close();
```

Direct construction is useful only when you intentionally want to set constructor-time `Db` state yourself. In this implementation, `MongoClient.db()` does **not** accept or forward a second `options` argument.

> Note
> Because JavaScript ignores extra positional arguments, `client.db('analytics', { readPreference: 'secondary' })` does **not** configure the returned `Db`. The second argument is ignored.

### **2. Constructor Signature and Stored State**

#### **2.1 Signature**

```js picker
new Db(client, databaseName, options = {})
```

#### **2.2 Parameters**

| Parameter      | Type          | Required | Default | Meaning                                     |
| -------------- | ------------- | -------- | ------- | ------------------------------------------- |
| `client`       | `MongoClient` | Yes      | —       | The client used later for command execution |
| `databaseName` | `string`      | Yes      | —       | The database this wrapper targets           |
| `options`      | `object`      | No       | `{}`    | Constructor-time database options/state     |

#### **2.3 Constructor options**

Only three option keys are interpreted by the constructor itself.

| Option           | Type           |     Default | Meaning                       | Notes                                            |
| ---------------- | -------------- | ----------: | ----------------------------- | ------------------------------------------------ |
| `readPreference` | any / `string` | `'primary'` | Stored on `db.readPreference` | Stored only; not auto-injected by `Db.command()` |
| `readConcern`    | any            | `undefined` | Stored on `db.readConcern`    | Stored only; not auto-injected by `Db.command()` |
| `writeConcern`   | any            | `undefined` | Stored on `db.writeConcern`   | Stored only; not auto-injected by `Db.command()` |

Any additional keys remain available through `db.options`, but this file does not use them.

#### **2.4 Instance state created by the constructor**

| Field            | Value assigned                                           | Used by `Db` methods in this file? | Notes                                   |
| ---------------- | -------------------------------------------------------- | ---------------------------------- | --------------------------------------- |
| `client`         | `client`                                                 | Yes                                | Every real command path depends on this |
| `databaseName`   | `databaseName`                                           | Yes                                | Used to target the database             |
| `options`        | Original `options` object                                | No                                 | Stored as-is, not cloned                |
| `readPreference` | <code>options.readPreference &#124;&#124; 'primary'</code> | No                                 | Stored field only in this file          |
| `readConcern`    | `options.readConcern`                                    | No                                 | Stored field only in this file          |
| `writeConcern`   | `options.writeConcern`                                   | No                                 | Stored field only in this file          |

> Warning
> The constructor stores `options` by reference. It does not clone the object.

##### **Example: constructor-time state is local metadata unless you pass options per operation**

```js picker
import { MongoClient, Db } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const db = new Db(client, 'app', {
  readPreference: 'secondary',
  readConcern: { level: 'majority' }
});

console.log(db.readPreference); // "secondary"

// The stored setting exists on the Db instance...
console.log(db.options.readConcern.level); // "majority"

// ...but Db.command() itself does not inject it automatically.
const reply = await db.command({ ping: 1 });
console.log(reply.ok); // 1

await client.close();
```

#### **2.5 Lifecycle and resource ownership**

Creating a `Db` object does not open sockets, authenticate, create a server session, or allocate a cursor. It is just a wrapper.

| Aspect                             | Behavior                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| Construction                       | Local only                                                                      |
| Cleanup required on `Db` itself    | None                                                                            |
| Who owns network resources         | `MongoClient`, `ChangeStream`, `AggregationCursor`, and other execution objects |
| Failure if client is not connected | Happens later, when a command executes                                          |

If you create a `Db` from an unconnected client and then try to execute an operation, the actual thrown error comes from `MongoClient.executeCommand()`:

```text
Client must be connected before running operations
```

### **3. Complete `Db` Member Map**

The table below maps the entire exported class surface. Detailed method-by-method documentation in this chapter covers the construction, identity, and wrapper methods only.

#### **3.1 Construction, identity, and wrapper methods**

| Member                                            | Kind        | Purpose                                     | Returns       | Notes                                           |
| ------------------------------------------------- | ----------- | ------------------------------------------- | ------------- | ----------------------------------------------- |
| `constructor(client, databaseName, options = {})` | Constructor | Create a database wrapper                   | `Db`          | Stores client, name, and constructor-time state |
| `collection(name, options = {})`                  | Method      | Create a collection wrapper                 | `Collection`  | No I/O; no existence check; no caching          |
| `admin()`                                         | Method      | Create an admin helper                      | `Admin`       | Returns `Admin`, not `Db`                       |
| `getMongo()`                                      | Method      | Return the underlying client                | `MongoClient` | Shell-parity helper                             |
| `getName()`                                       | Method      | Return the database name                    | `string`      | Shell-parity helper                             |
| `getCollection(name)`                             | Method      | Alias for `collection(name)`                | `Collection`  | Shell-parity helper                             |
| `getSiblingDB(name)`                              | Method      | Create another `Db` through the same client | `Db`          | Does not mutate current instance                |

#### **3.2 Core command and database methods**

| Member                                                         | Kind   | Purpose                        | Returns                 | Notes                                         |
| -------------------------------------------------------------- | ------ | ------------------------------ | ----------------------- | --------------------------------------------- |
| `command(command, options = {})`                               | Method | Execute a database command     | `Promise<object>`       | Core low-level entry point                    |
| `runCommand(command, options = {})`                            | Method | Alias for `command()`          | `Promise<object>`       | Shell-parity helper                           |
| `createCollection(name, options = {})`                         | Method | Run `create`                   | `Promise<object>`       | Command wrapper                               |
| `dropCollection(name)`                                         | Method | Run `drop`                     | `Promise<object>`       | Command wrapper                               |
| `renameCollection(fromCollection, toCollection, options = {})` | Method | Rename a collection            | `Promise<object>`       | Runs against `admin` database                 |
| `collections(options = {})`                                    | Method | List collections and wrap them | `Promise<Collection[]>` | Converts raw info into `Collection` instances |
| `dropDatabase()`                                               | Method | Drop the current database      | `Promise<object>`       | Command wrapper                               |
| `stats(options = {})`                                          | Method | Run `dbStats`                  | `Promise<object>`       | Uses <code>scale: options.scale &#124;&#124; 1</code> |
| `createView(name, source, pipeline, options = {})`             | Method | Create a view                  | `Promise<object>`       | Uses `create` + `viewOn`                      |
| `getCollectionInfos(filter = {}, options = {})`                | Method | List raw collection/view info  | `Promise<object[]>`     | Raw metadata array                            |
| `getCollectionNames()`                                         | Method | List collection/view names     | `Promise<string[]>`     | Maps `getCollectionInfos()`                   |

#### **3.3 Index, admin, profiling, and compatibility helpers**

| Member                                                    | Kind   | Purpose                          | Returns             | Notes                                   |
| --------------------------------------------------------- | ------ | -------------------------------- | ------------------- | --------------------------------------- |
| `executeDbAdminCommand(command, options = {})`            | Method | Execute a raw command on `admin` | `Promise<object>`   | Labeled internal/legacy in code         |
| `createIndex(collectionName, indexSpec, options = {})`    | Method | Create one index                 | `Promise<object>`   | Delegates to `createIndexes()`          |
| `createIndexes(collectionName, indexSpecs, options = {})` | Method | Create many indexes              | `Promise<object>`   | Mutates specs by adding missing `name`  |
| `dropIndex(collectionName, indexName, options = {})`      | Method | Drop one index                   | `Promise<object>`   | Command wrapper                         |
| `dropIndexes(collectionName, options = {})`               | Method | Drop all indexes                 | `Promise<object>`   | Uses `index: '*'`                       |
| `listIndexes(collectionName, options = {})`               | Method | List raw index docs              | `Promise<object[]>` | Returns `firstBatch`                    |
| `indexInformation(collectionName, options = {})`          | Method | Normalize index info             | `Promise<object>`   | Maps to `{ name: [[field, dir], ...] }` |
| `listCommands()`                                          | Method | List server commands             | `Promise<object>`   | Runs `listCommands: 1`                  |
| `getProfilingStatus()`                                    | Method | Read profiling settings          | `Promise<object>`   | Runs `profile: -1`                      |
| `setProfilingLevel(level, options = {})`                  | Method | Set profiling level              | `Promise<object>`   | Accepts extra command keys              |
| `getLogComponents()`                                      | Method | Get log verbosity settings       | `Promise<object>`   | Runs against `admin`                    |
| `setLogLevel(level, component)`                           | Method | Set log verbosity                | `Promise<object>`   | Runs against `admin`                    |
| `addUser(username, password, options = {})`               | Method | Create user                      | `Promise<object>`   | Compatibility/admin helper              |
| `removeUser(username, options = {})`                      | Method | Drop user                        | `Promise<object>`   | Compatibility/admin helper              |
| `authenticate()`                                          | Method | Legacy auth compatibility stub   | `Promise<never>`    | Always throws                           |
| `logout()`                                                | Method | Legacy logout compatibility stub | `Promise<object>`   | Returns `{ ok: 1 }`                     |
| `printShardingStatus()`                                   | Method | Shell-style diagnostic stub      | `void`              | Calls `console.warn(...)`               |
| `commandHelp(command)`                                    | Method | Shell-style help stub            | `void`              | Calls `console.warn(...)`               |

#### **3.4 Streaming and cursor-based methods**

| Member                               | Kind   | Purpose                                   | Returns             | Notes                                   |
| ------------------------------------ | ------ | ----------------------------------------- | ------------------- | --------------------------------------- |
| `watch(pipeline = [], options = {})` | Method | Open a database-scoped change stream      | `ChangeStream`      | Lazy wrapper creation                   |
| `aggregate(pipeline, options = {})`  | Method | Open a database-scoped aggregation cursor | `AggregationCursor` | Uses synthetic namespace ending in `.1` |

### **4. Public API vs Internal Behavior for This Chapter**

#### **4.1 Public API**

This chapter’s public API surface is:

* `constructor(client, databaseName, options = {})`
* `getMongo()`
* `getName()`
* `collection(name, options = {})`
* `getCollection(name)`
* `getSiblingDB(name)`
* `admin()`

These are all callable without immediate server I/O.

#### **4.2 Important internal machinery**

These behaviors explain how the public API works:

| Confirmed behavior                                                                     | Why it matters                                                                                                                |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `collection()`, `admin()`, and `getSiblingDB()` allocate new wrappers each time        | Do not rely on object identity caching                                                                                        |
| `getSiblingDB(name)` delegates to `client.db(name)`                                    | Current `Db` constructor options are not preserved                                                                            |
| `admin()` returns `new Admin(this)`                                                    | It creates an admin helper, not a database switch                                                                             |
| `Db` stores `options`, `readPreference`, `readConcern`, and `writeConcern` locally     | These values are metadata unless you explicitly pass operation options later                                                  |
| `collection(name, options)` forwards the `options` object to `Collection` construction | In the provided `Collection` implementation, those constructor-time options are stored but not consumed by collection methods |

#### **4.3 Not part of the stable API**

Treat these as implementation details, not contracts to build against:

* The exact contents of `db.options` beyond what the constructor stores.
* Mutating `db.client`, `db.databaseName`, or other public fields after construction.
* Assuming stale comments are authoritative. One nearby comment says `admin()` returns a `Db` for the `admin` database; the executable code returns `Admin`.

### **5. API Reference — Construction and Accessors**

#### **5.1 `getMongo()`**

##### **Signature**

```js picker
db.getMongo()
```

##### **Returns**

The exact `MongoClient` instance stored on `db.client`.

##### **Behavior**

* No I/O.
* No mutation.
* Returns the original client object, not a clone or proxy.

##### **Use cases**

* Access `startSession()`, `close()`, or other client-level APIs.
* Shell-parity style code.

##### **Example**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db();

const sameClient = db.getMongo();

console.log(sameClient === client); // true

await sameClient.close();
```

#### **5.2 `getName()`**

##### **Signature**

```js picker
db.getName()
```

##### **Returns**

The database name stored on the instance.

##### **Behavior**

* No I/O.
* No mutation.
* Returns `this.databaseName` exactly.

##### **Example**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/analytics').connect();
const db = client.db();

console.log(db.getName()); // "analytics"

await client.close();
```

#### **5.3 `collection(name, options = {})`**

##### **Signature**

```js picker
db.collection(name, options = {})
```

##### **Parameters**

| Parameter | Type     | Required | Default | Meaning                                              |
| --------- | -------- | -------- | ------- | ---------------------------------------------------- |
| `name`    | `string` | Yes      | —       | Collection name                                      |
| `options` | `object` | No       | `{}`    | Forwarded into `new Collection(this, name, options)` |

##### **Returns**

A new `Collection` instance.

##### **Behavior**

* No I/O.
* Does **not** create the collection on the server.
* Does **not** check whether the collection exists.
* Does **not** cache wrappers.
* Stores the provided options on the returned `Collection` instance.

##### **Side effects**

None on the server. Local object allocation only.

##### **State changes**

None on the `Db` instance.

##### **Throws / errors**

No explicit validation or throwing in this method.

##### **Important note about `options`**

The provided `Collection` implementation stores constructor-time `options`, but its documented operation methods in that file use per-operation options instead of consulting `collection.options`. So `db.collection(name, options)` is currently a wrapper-construction convenience, not a strong configuration mechanism.

##### **Example: create a lightweight wrapper**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db();

const users = db.collection('users');

console.log(users.collectionName); // "users"
console.log(users.dbName);         // "app"

await client.close();
```

##### **Example: repeated calls return distinct wrappers**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db();

const a = db.collection('users');
const b = db.collection('users');

console.log(a === b); // false

await client.close();
```

> Warning
> `db.collection('users')` is not the same as `db.createCollection('users')`.
> `collection()` creates a client-side wrapper only.

#### **5.4 `getCollection(name)`**

##### **Signature**

```js picker
db.getCollection(name)
```

##### **Returns**

Exactly what `db.collection(name)` returns: a new `Collection` instance.

##### **Behavior**

This is a direct alias:

```js picker
getCollection(name) {
  return this.collection(name);
}
```

##### **Why it exists**

* Shell parity.
* Explicit method form when you prefer it over `collection()`.

##### **Example**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db();

const users = db.getCollection('users');
const first = await users.findOne({ email: 'alice@example.com' });

console.log(first);

await client.close();
```

#### **5.5 `getSiblingDB(name)`**

##### **Signature**

```js picker
db.getSiblingDB(name)
```

##### **Parameters**

| Parameter | Type     | Required | Meaning                 |
| --------- | -------- | -------- | ----------------------- |
| `name`    | `string` | Yes      | The other database name |

##### **Returns**

A new `Db` instance produced by `this.client.db(name)`.

##### **Behavior**

* No I/O.
* Does not mutate the current `Db`.
* Uses the same underlying client.
* Does **not** carry forward the current `Db` instance’s constructor-time options.

##### **Side effects**

None.

##### **State changes**

None on the current `Db`.

##### **Important implementation detail**

Because `getSiblingDB(name)` calls `client.db(name)` and `MongoClient.db()` only accepts one argument, any constructor-time state from the current `Db` is dropped.

##### **Example: switch databases without mutating the current one**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const appDb = client.db();
const archiveDb = appDb.getSiblingDB('archive');

console.log(appDb.getName());     // "app"
console.log(archiveDb.getName()); // "archive"

await client.close();
```

##### **Example: constructor-time read preference is not preserved**

```js picker
import { MongoClient, Db } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();

const source = new Db(client, 'app', { readPreference: 'secondary' });
const sibling = source.getSiblingDB('archive');

console.log(source.readPreference);  // "secondary"
console.log(sibling.readPreference); // "primary"

await client.close();
```

#### **5.6 `admin()`**

##### **Signature**

```js picker
db.admin()
```

##### **Returns**

A new `Admin` instance.

##### **Behavior**

* No I/O.
* No mutation.
* Returns `new Admin(this)` every time.

##### **What it is for**

Use `admin()` when you want the server-level helper surface from the `Admin` module.

##### **What it is not**

It is **not** a database switcher.

| Expression                 | Returns | Meaning                                         |
| -------------------------- | ------- | ----------------------------------------------- |
| `db.admin()`               | `Admin` | Admin helper object                             |
| `db.getSiblingDB('admin')` | `Db`    | A `Db` wrapper whose database name is `"admin"` |

##### **Example: get an admin helper**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db();

const admin = db.admin();
const pong = await admin.ping();

console.log(pong.ok); // 1

await client.close();
```

##### **Example: compare `admin()` vs `getSiblingDB('admin')`**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db();

const adminHelper = db.admin();
const adminDb = db.getSiblingDB('admin');

console.log(adminHelper.constructor.name); // "Admin"
console.log(adminDb.constructor.name);     // "Db"

const ping1 = await adminHelper.command({ ping: 1 });
const ping2 = await adminDb.command({ ping: 1 });

console.log(ping1.ok, ping2.ok); // 1 1

await client.close();
```

> Note
> The helper returned by `admin()` is documented in the `Admin` module. This `Db` chapter documents only the factory behavior.

### **6. Common Misunderstandings**

| Assumption                                                                          | What the code actually does                                                               |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `client.db('app', options)` configures the `Db`                                     | It does not. The extra argument is ignored.                                               |
| `db.collection('users')` creates the collection                                     | It does not. It creates a local `Collection` wrapper only.                                |
| `db.admin()` returns a `Db` for the `admin` database                                | It does not. It returns an `Admin` helper.                                                |
| `db.getSiblingDB('archive')` carries over read/write settings from the current `Db` | It does not. It constructs a fresh `Db` through `client.db(name)`.                        |
| `db.options.readPreference` changes execution behavior automatically                | It does not in this file. You still need to pass operation-level options where supported. |
| Two calls to `db.collection('users')` return the same object                        | They do not. Each call constructs a fresh wrapper.                                        |

# **RawMongo — MongoClient Documentation**

## **CHAPTER 9 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

This appendix consolidates the source-backed facts for `MongoClient` into one operational reference. It is designed for fast lookup after reading Chapters 1–8: exports, lifecycle, state, precedence, integration points, exact errors, and stability boundaries. Everything below is derived from the provided RawMongo source for `mongo_client.js` and the adjacent modules it directly coordinates.    

# **1. Module Identity**

## **1.1 File and layer**

| Item          | Value                                             |
| ------------- | ------------------------------------------------- |
| Module file   | `src/rawmongo/driver/mongo_client.js`             |
| Layer         | Driver / runtime coordinator                      |
| Export kind   | Named export and default export via package index |
| Runtime style | Node/server-side `EventEmitter` class             |

`index.js` exports `MongoClient` as a named export and also re-exports it as the package default export. 

## **1.2 Adjacent modules it directly coordinates**

| Module           | Relationship to `MongoClient` | Why it matters                        |
| ---------------- | ----------------------------- | ------------------------------------- |
| `ConnectionPool` | owned runtime dependency      | actual socket/pool lifecycle          |
| `Db`             | created by `db()`             | database-scoped public entry point    |
| `ClientSession`  | created by `startSession()`   | session / transaction state carrier   |
| `ChangeStream`   | created by `watch()`          | cluster-wide watch wrapper            |
| `Model`          | rewired during `connect()`    | shared ORM default client/db          |
| `Mongo`          | rewired during `connect()`    | shared raw collection factory default |

That set is explicit in the module imports and in `connect()`, `db()`, `startSession()`, and `watch()`. 

---

# **2. Export Appendix**

## **2.1 Top-level export table**

| Export        | Type                   | Defined in               | Purpose                | Stable?  |
| ------------- | ---------------------- | ------------------------ | ---------------------- | -------- |
| `MongoClient` | class                  | `driver/mongo_client.js` | Main client runtime    | ✅ Public |
| `default`     | alias of `MongoClient` | `index.js`               | Package default export | ✅ Public |

Example import forms supported by the package index:

```js
import MongoClient from "#rawmongo";
```

```js
import { MongoClient } from "#rawmongo";
```

Both are source-backed. 

---

# **3. Lifecycle Cheat Sheet**

## **3.1 End-to-end lifecycle**

```text
new MongoClient(url, options)
    |
    |  constructor only stores url/options/state
    v
await connect()
    |
    |-- parse URL
    |-- compute host/port/auth/authSource/pool sizes/tls
    |-- create ConnectionPool
    |-- await pool.connect()
    |-- Model.setClient(this)
    |-- Mongo.setClient(this)
    |-- set default DB on Model and Mongo
    v
runtime usage
    |-- db(name?)
    |-- startSession()
    |-- executeCommand(...)
    |-- watch(...)
    v
await close()
    |
    |-- pool.close() if present
    v
pool is closed, but helper globals are not automatically unwired
```

That sequence is directly visible in `mongo_client.js`.  

## **3.2 Minimal lifecycle example**

```js
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  const user = await client.db().collection("users").findOne({ email: "a@example.com" });
  console.log(user);
} finally {
  await client.close();
}
```

---

# **4. Public API Appendix**

## **4.1 Public member matrix**

| Member           | Kind         | Signature                                                    | Returns           | Key behavior                        |
| ---------------- | ------------ | ------------------------------------------------------------ | ----------------- | ----------------------------------- |
| `constructor`    | constructor  | `new MongoClient(url, options = {})`                         | `MongoClient`     | no I/O, no parsing                  |
| `connect`        | async method | `await client.connect()`                                     | `Promise<this>`   | creates pool, wires ORM globals     |
| `db`             | method       | `client.db(dbName?)`                                         | `Db`              | no I/O by itself                    |
| `startSession`   | method       | `client.startSession(options = {})`                          | `ClientSession`   | creates session wrapper immediately |
| `close`          | async method | `await client.close()`                                       | `Promise<void>`   | closes pool only                    |
| `executeCommand` | async method | `await client.executeCommand(dbName, command, options = {})` | `Promise<object>` | raw command bridge                  |
| `watch`          | method       | `client.watch(pipeline = [], options = {})`                  | `ChangeStream`    | cluster-wide watch                  |

All of these are declared directly in `mongo_client.js`. 

## **4.2 Member quick notes**

### **`constructor(url, options = {})`**

Stores:

* `this.url`
* `this.options`
* `this.s = { parsedUrl: null, pool: null }`

No connection is opened here. 

### **`connect()`**

Creates the actual runtime. It is the most important method in the module because it both opens the pool and rewires `Model` and `Mongo`.  

### **`db(dbName?)`**

Returns a new `Db` wrapper each time. If no name is given, it falls back to the URL pathname after `connect()`, otherwise `"test"`. 

### **`startSession(options = {})`**

Returns `new ClientSession(this, options)` immediately; it does not verify connection state first. 

### **`close()`**

Delegates to `this.s.pool.close()` if a pool exists. It does not clear helper globals or null `this.s.pool`.  

### **`executeCommand(...)`**

The low-level bridge used by `Db` and `Collection` code paths. It attaches `$db`, optionally injects session/transaction metadata, and always releases the acquired connection in `finally`. 

### **`watch(...)`**

Always returns a `ChangeStream` whose parent is the client itself. In that parent shape, the stream becomes cluster-wide.  

---

# **5. Configuration Appendix**

## **5.1 Effective configuration precedence**

| Setting       | Resolution order                                      | Final fallback |
| ------------- | ----------------------------------------------------- | -------------- |
| `host`        | URL hostname                                          | `"localhost"`  |
| `port`        | URL port                                              | `27017`        |
| `username`    | URL username                                          | empty string   |
| `password`    | URL password                                          | empty string   |
| `authSource`  | URL query param `authSource`                          | `"admin"`      |
| `minPoolSize` | URL query param → `options.minPoolSize`               | `1`            |
| `maxPoolSize` | URL query param → `options.maxPoolSize`               | `10`           |
| `tls`         | `options.tls` OR `parsed.protocol === "mongodb+srv:"` | `false`        |
| default DB    | URL path                                              | `"test"`       |

This precedence is implemented inside `connect()`. 

## **5.2 Important caveats**

| Caveat               | Confirmed behavior                                             |
| -------------------- | -------------------------------------------------------------- |
| `options.authSource` | not read by `MongoClient.connect()`                            |
| `minPoolSize = 0`    | not preserved; zero is treated as unset                        |
| `maxPoolSize = 0`    | not preserved; zero is treated as unset                        |
| pool minimum         | clamped to at least `1` in `ConnectionPool`                    |
| `mongodb+srv:`       | proven here as a TLS hint, not as full SRV topology resolution |

These caveats come from the `connect()` implementation plus `ConnectionPool` normalization.  

---

# **6. State Appendix**

## **6.1 `MongoClient` instance state**

| Field         | Type                     | Initial value   | Meaning                        |
| ------------- | ------------------------ | --------------- | ------------------------------ |
| `url`         | `string`                 | constructor arg | original connection string     |
| `options`     | `object`                 | constructor arg | constructor option bag         |
| `s.parsedUrl` | `URL \| null`            | `null`          | parsed URL after `connect()`   |
| `s.pool`      | `ConnectionPool \| null` | `null`          | current pool after `connect()` |

Source-backed from constructor and `connect()`. 

## **6.2 `ClientSession` state**

| Field                   | Initial value             | Meaning                          |
| ----------------------- | ------------------------- | -------------------------------- |
| `client`                | client instance           | owning client                    |
| `options`               | constructor arg or `{}`   | preserved session options        |
| `id`                    | `{ id: new BSON.UUID() }` | logical session id wrapper       |
| `inTransaction`         | `false`                   | transaction active flag          |
| `txnNumber`             | `0`                       | transaction number counter       |
| `isStartingTransaction` | `false`                   | first-command transaction marker |
| `hasEnded`              | `false`                   | local session-ended flag         |
| `clusterTime`           | `null`                    | causal state                     |
| `operationTime`         | `null`                    | causal state                     |

These are all declared in `session.js`. 

## **6.3 `ChangeStream` state**

| Field         | Initial value        | Meaning                     |                    |   |       |              |
| ------------- | -------------------- | --------------------------- | ------------------ | - | ----- | ------------ |
| `parent`      | constructor arg      | client/db/collection parent |                    |   |       |              |
| `pipeline`    | constructor arg      | appended stages             |                    |   |       |              |
| `options`     | constructor arg      | watch options               |                    |   |       |              |
| `cursor`      | `null`               | lazy underlying cursor      |                    |   |       |              |
| `isClosed`    | `false`              | close flag                  |                    |   |       |              |
| `resumeToken` | `options.resumeAfter |                             | options.startAfter |   | null` | resume state |

These are declared in `change_stream.js`. 

---

# **7. Command and Session Injection Appendix**

## **7.1 Exact `executeCommand()` mutation rules**

Given:

```js
await client.executeCommand(dbName, command, options)
```

the method produces:

```js
const finalCommand = {
  ...command,
  $db: dbName
};
```

Then, if `options.session` exists:

* `finalCommand.lsid = { id: session.id }`
* when `session.inTransaction`:

  * `finalCommand.txnNumber = new BSON.Long(session.txnNumber)`
  * `finalCommand.autocommit = false`
  * if `session.isStartingTransaction`:

    * `finalCommand.startTransaction = true`
    * `session.isStartingTransaction = false`

That logic is explicit in the method body. 

## **7.2 Session transition quick table**

| Session method                 | Local state change                                                                            | Command side effect                                                              |
| ------------------------------ | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `startTransaction(options)`    | `inTransaction = true`, `isStartingTransaction = true`, `txnNumber++`, `txnOptions = options` | none yet                                                                         |
| `commitTransaction()`          | clears transaction flags in `finally`                                                         | executes `{ commitTransaction: 1 }` on `admin`                                   |
| `abortTransaction()`           | clears transaction flags in `finally`                                                         | executes `{ abortTransaction: 1 }` on `admin`, ignores abort errors              |
| `withTransaction(fn, options)` | wraps start/commit/abort                                                                      | callback runs with active session                                                |
| `endSession()`                 | `hasEnded = true`                                                                             | fire-and-forget `{ endSessions: [this.id] }` on `admin` with `{ session: null }` |

These behaviors are all code-backed in `session.js`.  

> **Warning**
> `ClientSession` stores `id` as `{ id: UUID }`, and `executeCommand()` injects `lsid = { id: session.id }`, producing a nested shape in the current code path. This appendix documents what the code does, not what another driver might do.  

---

# **8. Pool Appendix**

## **8.1 Pool normalization and behavior**

| Property / method   | Current behavior                                                 |
| ------------------- | ---------------------------------------------------------------- |
| `minPoolSize`       | `Math.max(1, min)`                                               |
| `maxPoolSize`       | `Math.max(minPoolSize, max)`                                     |
| `connect()`         | creates `minPoolSize` connections eagerly                        |
| `acquire()`         | idle reuse → create new → wait queue                             |
| wait queue interval | `10` ms                                                          |
| wait queue timeout  | `5000` ms                                                        |
| `release(conn)`     | returns non-destroyed connection to idle pool if pool not closed |
| `close()`           | marks closed, destroys tracked connections, clears state         |

This is all from `pool.js`. 

## **8.2 Operational quirks**

| Quirk              | What the code shows                                                                     |
| ------------------ | --------------------------------------------------------------------------------------- |
| warmed connections | created during `connect()`, but not visibly inserted into `available` in the shown path |
| idle reuse policy  | LIFO (`available.pop()`)                                                                |
| post-close usage   | `acquire()` throws `"Pool is closed"`                                                   |

These details matter for performance and failure analysis. 

---

# **9. Watch / Change Stream Appendix**

## **9.1 Scope resolution table**

| Parent type   | Cursor construction path                                                                             | Effective scope  |
| ------------- | ---------------------------------------------------------------------------------------------------- | ---------------- |
| `Collection`  | `this.parent.aggregate(...)`                                                                         | collection watch |
| `Db`          | `new AggregationCursor(client, \`${db}.1`, ..., { aggregate: 1 })`                                   | database watch   |
| `MongoClient` | `new AggregationCursor(client, 'admin.1', ..., { aggregate: 1 })` plus `allChangesForCluster = true` | cluster watch    |

That third row is what makes `client.watch()` cluster-wide. 

## **9.2 Activation and consumption modes**

| Mode             | Activation trigger                   | Notes                         |
| ---------------- | ------------------------------------ | ----------------------------- |
| evented          | first `"change"` listener            | lazy init + `_streamEvents()` |
| direct iteration | `next()` / `hasNext()` / `for await` | lazy init on first use        |

`ChangeStream` explicitly supports both modes. 

## **9.3 Resume token behavior**

| Input                 | Stored as                          |
| --------------------- | ---------------------------------- |
| `options.resumeAfter` | initial `resumeToken`              |
| `options.startAfter`  | alternate initial `resumeToken`    |
| received change doc   | updates `resumeToken = change._id` |

The generated `$changeStream` stage always uses `resumeAfter` once a stored token exists.  

---

# **10. Cross-Layer Integration Appendix**

## **10.1 `Model` integration**

`connect()` calls `Model.setClient(this)` and also sets `Model._dbName` from the parsed URL path. `Model.setClient()` bumps the shared `_clientEpoch`, and `Model._collection()` caches the resolved collection handle per subclass using the epoch, client, db name, and collection name. `Model.native()` returns that cached raw collection handle.   

## **10.2 `Mongo` integration**

`connect()` also calls `Mongo.setClient(this)` and `Mongo.setDbName(defaultDb)`. The `Mongo` constructor resolves the active client from `options.client || Mongo._client || Model._client`, resolves the DB name from `options.dbName || Mongo._dbName || Model._dbName || "test"`, and returns `client.db(dbName).collection(collectionName)` directly.  

## **10.3 `Db` integration**

`db(name)` creates a `Db` wrapper, and `Db.command()` forwards directly to `client.executeCommand(this.databaseName, command, options)`. `Db.watch()` and `Db.aggregate()` provide narrower-scope alternatives to `client.watch()`. `Db.authenticate()` is explicitly unsupported and throws an error telling the caller to provide auth credentials in the connection string.  

---

# **11. Exact Error Appendix**

## **11.1 `MongoClient` / pool / helper messages**

| Exact message                                                                     | Source                                       |
| --------------------------------------------------------------------------------- | -------------------------------------------- |
| `Client must be connected before running operations`                              | `MongoClient.executeCommand()`               |
| `Pool is closed`                                                                  | `ConnectionPool.acquire()`                   |
| `Connection pool wait queue timeout`                                              | `ConnectionPool.acquire()`                   |
| `Transaction already in progress`                                                 | `ClientSession.startTransaction()`           |
| `Session has ended`                                                               | `ClientSession.startTransaction()`           |
| `No transaction in progress`                                                      | `commitTransaction()` / `abortTransaction()` |
| `Database client not set. Call Model.setClient(client).`                          | `Model._resolveClient()`                     |
| `Mongo: Client not connected. Call Mongo.setClient(client) first.`                | `new Mongo(...)`                             |
| `Mongo: Client not connected.`                                                    | `Mongo.db(name)`                             |
| `authenticate() is not supported. Provide auth credentials in connection string.` | `Db.authenticate()`                          |

All of these strings are visible in the provided code.     

---

# **12. Public API vs Internal Machinery vs Non-Stable Internals**

## **12.1 Public API**

Use these as the documented application-facing surface:

* `new MongoClient(url, options = {})`
* `await client.connect()`
* `client.db(dbName?)`
* `client.startSession(options = {})`
* `await client.close()`
* `client.watch(pipeline = [], options = {})`

## **12.2 Important internal machinery**

These are callable and important, but they sit closer to the driver internals:

* `client.executeCommand(dbName, command, options = {})`
* `client.s.pool`
* `client.s.parsedUrl`

## **12.3 Not part of the stable API**

Treat these as implementation details rather than extension promises:

* direct mutation of `Model._dbName`
* direct reads/writes of `Mongo._client`, `Mongo._dbName`
* direct reads/writes of `Model._clientEpoch`
* assumptions about repeated `connect()` idempotence
* assumptions about pool event emission beyond what is visibly implemented

The distinction matters because the code exposes these things, but the module’s real public contract is smaller.   

---

# **13. Runtime Assumption Appendix**

| Assumption                                 | Status                                        |
| ------------------------------------------ | --------------------------------------------- |
| Node/server runtime                        | ✅ Confirmed                                   |
| Browser runtime                            | ❌ Not supported by the shown code path        |
| ESM-style imports                          | ✅ Confirmed                                   |
| direct socket/TLS usage beneath the client | ✅ Confirmed                                   |
| cluster-wide change streams                | ✅ Confirmed                                   |
| full SRV discovery from `mongodb+srv:`     | ⚠️ Not proven by the shown `MongoClient` path |

The Node/server assumption is visible from `EventEmitter` here and from the lower transport layer in the adjacent pool/connection code already examined in earlier chapters. 

---

# **14. Practical One-Screen Reference**

```js
import { MongoClient, Model, Mongo } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://user:pass@localhost:27017/app?authSource=admin&minPoolSize=1&maxPoolSize=10",
  { tls: false }
).connect();

const db = client.db();                 // "app" after connect()
const session = client.startSession();  // local wrapper, no round-trip here
const stream = client.watch();          // cluster-wide change stream wrapper

try {
  const ping = await db.command({ ping: 1 });
  console.log(ping.ok);

  const users = Mongo.collection("users");  // uses client/db wired by connect()
  console.log(await users.countDocuments({}));

  // Raw command path with session metadata injection
  await client.executeCommand("app", { find: "users", filter: {} }, { session });
} finally {
  await stream.close();
  session.endSession();
  await client.close();
}
```

This example stays within code-backed behavior described throughout the appendix.    

---

# **15. Closing Summary**

`MongoClient` is the anchor point for RawMongo’s driver runtime. The fastest way to remember the module is:

* it **owns connection lifecycle**,
* it **routes raw commands**,
* it **injects session/transaction metadata**,
* it **opens cluster-wide change streams**,
* and it **rewires shared `Model` / `Mongo` defaults** during `connect()`.   

This appendix completes the core source-backed documentation set for the `MongoClient` module.

Reply: “Begin Chapter 10” to continue.

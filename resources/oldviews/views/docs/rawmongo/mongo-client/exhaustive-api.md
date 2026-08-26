---
title: Exhaustive API Reference
description: CHAPTER 2 — Exhaustive API Reference
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Exhaustive API Reference
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---


*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents every callable surface defined by `src/rawmongo/driver/mongo_client.js`, including the class constructor, connection lifecycle, database selection, session creation, raw command execution, and cluster-wide change streams. `MongoClient` is the only export of this module, extends Node’s `EventEmitter`, and stores its live runtime state in `this.s = { parsedUrl, pool }`.

> **Warning**
> This module is **Node/server-only** in the provided codebase. `MongoClient` itself depends on `node:events`, and the connection layer beneath it depends on `node:net` and `node:tls`.

---

### **1. Public Surface Summary**

The following table lists the complete API surface defined directly by `mongo_client.js`.

| Export        | Type  | Purpose                                                                                                              | Stable?  |
| ------------- | ----- | -------------------------------------------------------------------------------------------------------------------- | -------- |
| `MongoClient` | class | Driver entry point for connection setup, database selection, sessions, raw commands, and cluster-wide change streams | ✅ Public |

Inherited `EventEmitter` methods such as `.on()`, `.once()`, and `.emit()` are available because `MongoClient` extends `EventEmitter`, but they are inherited Node APIs, not methods declared in this file. `mongo_client.js` itself declares the following members.

| Member                                          | Kind         | Purpose                                                         | Returns           | Notes                           |
| ----------------------------------------------- | ------------ | --------------------------------------------------------------- | ----------------- | ------------------------------- |
| `constructor(url, options = {})`                | constructor  | Store connection string, options, and initialize internal state | `MongoClient`     | Does **not** connect            |
| `connect()`                                     | async method | Parse URL, build pool, warm pool, wire ORM globals              | `Promise<this>`   | Chainable after `await`         |
| `db(dbName?)`                                   | method       | Create a `Db` wrapper                                           | `Db`              | No I/O by itself                |
| `startSession(options = {})`                    | method       | Create a logical client session                                 | `ClientSession`   | No connection check             |
| `close()`                                       | async method | Close the current pool if present                               | `Promise<void>`   | No-op before connect            |
| `executeCommand(dbName, command, options = {})` | async method | Low-level command bridge used by other driver layers            | `Promise<object>` | ⚠️ Advanced / internal-facing   |
| `watch(pipeline = [], options = {})`            | method       | Open a cluster-wide change stream wrapper                       | `ChangeStream`    | Lazy underlying cursor creation |

#### **1.1 User-Relevant State Shape**

| Field         | Type                     | Initial Value   | Meaning                                      |
| ------------- | ------------------------ | --------------- | -------------------------------------------- |
| `url`         | `string`                 | constructor arg | Original connection string                   |
| `options`     | `object`                 | constructor arg | Option bag consumed primarily by `connect()` |
| `s.parsedUrl` | `URL \| null`            | `null`          | Cached parsed URL after `connect()`          |
| `s.pool`      | `ConnectionPool \| null` | `null`          | Active connection pool after `connect()`     |

---

### **2. `constructor(url, options = {})`**

#### **2.1 Signature**

```js picker
new MongoClient(url, options = {})
```

#### **2.2 Parameters**

| Parameter | Type     | Required? | Default | Meaning                                         |
| --------- | -------- | --------- | ------- | ----------------------------------------------- |
| `url`     | `string` | Yes       | —       | MongoDB connection string                       |
| `options` | `object` | No        | `{}`    | Client option bag later consumed by `connect()` |

##### **Constructor option keys consumed by this module**

| Option        | Type      | Default | Meaning                    | Notes                                |
| ------------- | --------- | ------: | -------------------------- | ------------------------------------ |
| `minPoolSize` | `number`  |     `1` | Fallback minimum pool size | Query param takes precedence         |
| `maxPoolSize` | `number`  |    `10` | Fallback maximum pool size | Query param takes precedence         |
| `tls`         | `boolean` | `false` | Force TLS at pool level    | Also becomes true for `mongodb+srv:` |

#### **2.3 What it does**

The constructor only stores the provided `url`, stores `options`, and initializes `this.s.parsedUrl` and `this.s.pool` to `null`. It does **not** parse the URL, open a socket, validate credentials, or warm the pool. URL parsing happens later inside `connect()`.

#### **2.4 Side effects and state changes**

| Aspect         | Behavior                                          |
| -------------- | ------------------------------------------------- |
| Network I/O    | None                                              |
| URL parsing    | None                                              |
| Internal state | Initializes `s.parsedUrl = null`, `s.pool = null` |
| ORM wiring     | None                                              |

#### **2.5 Throws / errors**

No explicit validation or throwing logic exists in the constructor itself. A malformed connection string fails later when `connect()` calls `new URL(this.url)`.

#### **2.6 Examples**

##### **Example 1 — Construct now, connect later**

```js picker
import { MongoClient } from "#rawmongo";

const client = new MongoClient("mongodb://localhost:27017/app");

// No socket is opened yet.
console.log(client.s.parsedUrl); // null
console.log(client.s.pool);      // null
```

##### **Example 2 — Prepare options before connecting**

```js picker
import { MongoClient } from "#rawmongo";

const client = new MongoClient("mongodb://localhost:27017/app", {
  minPoolSize: 2,
  maxPoolSize: 20,
  tls: false
});

// Actual connection happens only here.
await client.connect();
```

---

### **3. `connect()`**

#### **3.1 Signature**

```js picker
await client.connect()
```

#### **3.2 Return value**

`connect()` resolves to the **same `MongoClient` instance** (`this`). That makes the method await-chainable:

```js picker
const client = await new MongoClient("mongodb://localhost:27017/app").connect();
```

This is confirmed by the final `return this;` in the method body.

#### **3.3 What `connect()` actually does**

`connect()` is the method that turns the instance from a passive wrapper into a live runtime:

1. Parses the URL with `new URL(this.url)`.
2. Stores that parsed URL in `this.s.parsedUrl`.
3. Extracts `hostname`, `port`, `username`, `password`, `authSource`, `minPoolSize`, `maxPoolSize`, and TLS mode.
4. Creates a new `ConnectionPool`.
5. Registers relay listeners for pool `"error"` and `"close"`.
6. Awaits `pool.connect()`, which warms `minPoolSize` connections immediately.
7. Wires the connected client into RawMongo’s higher-level `Model` and `Mongo` layers.
8. Resolves the default database name from the URL path, falling back to `"test"`.
9. Returns `this`.

#### **3.4 Connection resolution rules**

| Setting       | Resolution rule in `connect()`                              | Important note                              |                                     |                                                    |
| ------------- | ----------------------------------------------------------- | ------------------------------------------- | ----------------------------------- | -------------------------------------------------- |
| `host`        | `parsed.hostname                                            |                                             | "localhost"`                        | Single hostname only                               |
| `port`        | parsed port or `27017`                                      | Single port only                            |                                     |                                                    |
| `username`    | `decodeURIComponent(parsed.username)`                       | Read only from URL                          |                                     |                                                    |
| `password`    | `decodeURIComponent(parsed.password)`                       | Read only from URL                          |                                     |                                                    |
| `authSource`  | URL query param `authSource` or `"admin"`                   | `options.authSource` is **not** read        |                                     |                                                    |
| `minPoolSize` | query param → `options.minPoolSize` → `1`                   | `0` is treated as unset because `           |                                     | ` is used                                          |
| `maxPoolSize` | query param → `options.maxPoolSize` → `10`                  | `0` is treated as unset because `           |                                     | ` is used                                          |
| `tls`         | `options.tls                                                |                                             | parsed.protocol === "mongodb+srv:"` | `mongodb+srv:` forces TLS truthy in this code path |
| `auth` object | created only when **both** username and password are truthy | Partial credentials disable auth forwarding |                                     |                                                    |

Those values are then forwarded into `ConnectionPool`. The pool constructor clamps `minPoolSize` to at least `1` and clamps `maxPoolSize` to be at least the effective minimum. `pool.connect()` warms the minimum number of connections immediately. `acquire()` can later throw `"Pool is closed"` or `"Connection pool wait queue timeout"` under saturation or shutdown.

> **Warning**
> `minPoolSize=0` and `maxPoolSize=0` are **not preserved** by this implementation. Because `connect()` uses `||`, zero is treated as “no value,” and the pool later clamps the minimum to at least `1`.

> **Warning**
> `options.authSource` is ignored by `MongoClient.connect()`. Only the URL query parameter `?authSource=...` is consumed in this module.

#### **3.5 Lower-level network behavior**

The pool creates `Connection` objects that use either `net.connect()` or `tls.connect()`, perform an initial handshake in `Connection.connect()`, and enable TCP keep-alive plus `setNoDelay(true)`. That means `connect()` is not just “mark connected”; it opens real sockets and waits for the pool warm-up to complete.

#### **3.6 ORM side effects**

After the pool is connected, `connect()` also mutates shared RawMongo ORM state:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* `Model._dbName = defaultDb`
* `Mongo.setDbName(defaultDb)`

So a successful client connection becomes the active shared client/default database for both `Model` and `Mongo`. This is a convenience in single-client apps, but it is also a global side effect.

> **Warning**
> Repeated `connect()` calls are **not** guarded as idempotent. The method always constructs a fresh pool and overwrites `this.s.pool`. The old pool is not closed inside `connect()` itself. Treat `connect()` as a startup operation, not a cheap no-op.

#### **3.7 Throws / errors**

`connect()` can fail with:

* URL parsing errors from `new URL(this.url)`
* lower-layer connection or handshake failures
* lower-layer authentication failures
* any pool warm-up failure during `await this.s.pool.connect()`

The method does not catch and re-wrap those errors. They propagate.

#### **3.8 Examples**

##### **Example 1 — Normal startup**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();

console.log(client.db().databaseName); // "app"
```

##### **Example 2 — URL query params overriding option fallbacks**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://user:pass@localhost:27017/app?authSource=admin&minPoolSize=3&maxPoolSize=8",
  {
    minPoolSize: 1,
    maxPoolSize: 50,
    tls: false
  }
).connect();

// Effective pool sizing comes from the URL query string first.
```

---

### **4. `db(dbName?)`**

#### **4.1 Signature**

```js picker
client.db(dbName)
```

#### **4.2 Parameters**

| Parameter | Type     | Required? | Default                                        | Meaning                      |
| --------- | -------- | --------- | ---------------------------------------------- | ---------------------------- |
| `dbName`  | `string` | No        | URL path after `connect()`, otherwise `"test"` | Name of the database to wrap |

#### **4.3 Return value**

Returns a **new `Db` instance** every time. The method does not cache `Db` objects in `MongoClient`. The `Db` constructor stores the client reference, `databaseName`, and option bag; it does not open a network connection by itself.

#### **4.4 Default database resolution**

`db()` resolves its name with this logic:

* If `dbName` is provided, use it.
* Else, if `connect()` has already parsed the URL and the URL path has length > 1, use the path without the leading slash.
* Else, use `"test"`.

That leads to an important behavior difference:

* `client.db()` **before** `connect()` → `"test"`
* `await client.connect(); client.db()` → URL path database, or `"test"` if none was present

#### **4.5 Side effects and state changes**

| Aspect          | Behavior           |
| --------------- | ------------------ |
| Network I/O     | None               |
| Client mutation | None               |
| ORM mutation    | None               |
| Return shape    | Fresh `Db` wrapper |

#### **4.6 Examples**

##### **Example 1 — Use the connection-string database**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

const db = client.db();
console.log(db.databaseName); // "app"
```

##### **Example 2 — Explicit database selection**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

const adminDb = client.db("admin");
console.log(adminDb.databaseName); // "admin"
```

##### **Example 3 — Before vs after `connect()`**

```js picker
import { MongoClient } from "#rawmongo";

const client = new MongoClient("mongodb://localhost:27017/app");

console.log(client.db().databaseName); // "test"

await client.connect();

console.log(client.db().databaseName); // "app"
```

---

### **5. `startSession(options = {})`**

#### **5.1 Signature**

```js picker
client.startSession(options = {})
```

#### **5.2 Parameters**

| Parameter | Type     | Required? | Default | Meaning                                  |
| --------- | -------- | --------- | ------- | ---------------------------------------- |
| `options` | `object` | No        | `{}`    | Preserved on the created `ClientSession` |

#### **5.3 Return value**

Returns a new `ClientSession(this, options)`. `MongoClient` itself does not inspect the contents of `options`. The returned session object stores the client reference, stores `options`, generates a UUID-backed `id`, and initializes transaction flags such as `inTransaction`, `txnNumber`, `isStartingTransaction`, and `hasEnded`.

#### **5.4 Important session integration points**

Although full session behavior belongs to `session.js`, the `MongoClient` contract matters because `executeCommand()` later consumes session state:

* `startTransaction()` flips `inTransaction = true`, sets `isStartingTransaction = true`, increments `txnNumber`, and stores `txnOptions`.
* `commitTransaction()` and `abortTransaction()` delegate back to `client.executeCommand("admin", ...)`.
* `withTransaction(fn, options)` wraps `startTransaction()`, callback execution, commit, and abort.
* `endSession()` is fire-and-forget and sends `endSessions` with `{ session: null }` to avoid recursion.

> **Note**
> `startSession()` performs **no connection check**. You can create a session before `connect()`, but the session becomes useful only once `executeCommand()` can acquire a live pool connection.

> **Warning**
> Transaction options passed to `session.startTransaction(options)` are stored on `session.txnOptions`, but `MongoClient.executeCommand()` does not consume `txnOptions` in the provided code. Only `lsid`, `txnNumber`, `autocommit`, and the first-command `startTransaction` flag are injected.

#### **5.5 Throws / errors**

`startSession()` itself does not throw in normal use. Errors happen later when session methods are called:

* `"Transaction already in progress"`
* `"Session has ended"`
* `"No transaction in progress"`

#### **5.6 Examples**

##### **Example 1 — Manual session lifecycle**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();
const session = client.startSession();

try {
  const res = await client.executeCommand("admin", { ping: 1 }, { session });
  console.log(res.ok);
} finally {
  session.endSession();
  await client.close();
}
```

##### **Example 2 — Use the session helper**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();
const session = client.startSession();

try {
  const result = await session.withTransaction(async (session) => {
    return client.executeCommand(
      "app",
      { find: "users", filter: { active: true } },
      { session }
    );
  });

  console.log(result.cursor.firstBatch);
} finally {
  session.endSession();
  await client.close();
}
```

---

### **6. `close()`**

#### **6.1 Signature**

```js picker
await client.close()
```

#### **6.2 What it does**

If `this.s.pool` exists, `close()` awaits `this.s.pool.close()`. If no pool exists yet, the method does nothing. The pool’s `close()` implementation marks the pool as closed, destroys all idle and in-use connections, empties the available array, and clears the in-use set.

#### **6.3 What it does *not* do**

`close()` does **not**:

* set `this.s.pool = null`
* set `this.s.parsedUrl = null`
* end previously created sessions
* unwind `Model.setClient(...)`
* unwind `Mongo.setClient(...)`
* clear the ORM default database it set during `connect()`

That means the instance still looks “configured,” but its current pool is closed. The next operation goes through the closed pool and can fail with `"Pool is closed"` instead of the earlier pre-connect error.

#### **6.4 Side effects and state changes**

| Aspect         | Behavior                                     |
| -------------- | -------------------------------------------- |
| Network I/O    | Closes active sockets through the pool       |
| `s.pool` field | Remains set, but now refers to a closed pool |
| Sessions       | Not explicitly ended                         |
| ORM globals    | Not unwired                                  |

#### **6.5 Examples**

##### **Example 1 — Graceful shutdown**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  // application work
} finally {
  await client.close();
}
```

##### **Example 2 — Safe no-op before connect**

```js picker
import { MongoClient } from "#rawmongo";

const client = new MongoClient("mongodb://localhost:27017/app");

// No pool exists yet, so this is a no-op.
await client.close();
```

---

### **7. `executeCommand(dbName, command, options = {})`**

#### **7.1 Status**

> **⚠️ Advanced / internal-facing**

This method is declared on the class and is callable, but the file comment explicitly describes it as an internal execution bridge used by `Db` and `Collection`. In practice, it is the lowest-level method on `MongoClient` that most other driver surfaces rely on.

#### **7.2 Signature**

```js picker
await client.executeCommand(dbName, command, options = {})
```

#### **7.3 Parameters**

| Parameter | Type     | Required? | Default | Meaning                                                         |
| --------- | -------- | --------- | ------- | --------------------------------------------------------------- |
| `dbName`  | `string` | Yes       | —       | Target database name written to `$db`                           |
| `command` | `object` | Yes       | —       | Raw command document                                            |
| `options` | `object` | No        | `{}`    | Execution options; some are consumed here, others are forwarded |

##### **Options consumed directly by `MongoClient`**

| Option    | Type                    | Default | Meaning                               | Notes                             |
| --------- | ----------------------- | ------: | ------------------------------------- | --------------------------------- |
| `session` | `ClientSession \| null` |   unset | Inject session / transaction metadata | `null` disables session injection |

##### **Options forwarded unchanged to the lower layer**

This method forwards the full `options` object to `conn.command(finalCommand, options)`. In the provided codebase, adjacent driver layers pass extra fields such as `lazyDocuments`, `documents`, `identifier`, and `aggregate`, but those are not interpreted by `MongoClient` itself.

#### **7.4 What it does**

`executeCommand()` performs the following steps:

1. Throws `"Client must be connected before running operations"` when no pool exists.
2. Acquires a connection from the pool.
3. Builds `finalCommand = { ...command, $db: dbName }`.
4. If `options.session` is present:

   * injects `lsid`
   * injects `txnNumber` as `new BSON.Long(session.txnNumber)` when `session.inTransaction`
   * injects `autocommit: false` during transactions
   * injects `startTransaction: true` only on the first transactional command
   * resets `session.isStartingTransaction` after that first injection
5. Calls `conn.command(finalCommand, options)`.
6. Releases the connection in `finally`, regardless of success or failure.

#### **7.5 Return value**

Returns the **raw result object** from `conn.command(...)`. This method does not normalize the reply into higher-level helper shapes. If the server returns a cursor document, you get the raw cursor document. If the server returns an admin response, you get that raw response.

#### **7.6 Side effects and invariants**

| Behavior             | Details                                                    |
| -------------------- | ---------------------------------------------------------- |
| Pool requirement     | Requires `s.pool` to exist                                 |
| Connection ownership | Acquires and releases exactly one pool connection per call |
| `$db` handling       | Always overwrites/sets `$db` from `dbName`                 |
| Session handling     | Injects only the fields shown in code                      |
| Cleanup              | Connection release happens in `finally`                    |

#### **7.7 Errors**

Visible exact errors and propagated failures include:

* `"Client must be connected before running operations"` when `s.pool` is missing
* `"Pool is closed"` from the pool after shutdown
* `"Connection pool wait queue timeout"` from the pool when the wait queue exceeds its 5-second limit
* any lower-layer connection/protocol/server error returned from `conn.command(...)`

> **Warning**
> `ClientSession` stores `session.id` as `{ id: UUID }`, and `executeCommand()` injects `finalCommand.lsid = { id: session.id }`. So the current code path produces a nested shape for `lsid`: `{ id: { id: UUID } }`. That is documented here because it is what the code does today.

#### **7.8 Examples**

##### **Example 1 — Raw admin command**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  const res = await client.executeCommand("admin", { ping: 1 });
  console.log(res);
} finally {
  await client.close();
}
```

##### **Example 2 — Raw collection command with a session**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();
const session = client.startSession();

try {
  const res = await client.executeCommand(
    "app",
    { find: "users", filter: { active: true } },
    { session }
  );

  console.log(res.cursor.firstBatch);
} finally {
  session.endSession();
  await client.close();
}
```

---

### **8. `watch(pipeline = [], options = {})`**

#### **8.1 Signature**

```js picker
client.watch(pipeline = [], options = {})
```

#### **8.2 Parameters**

| Parameter  | Type     | Required? | Default | Meaning                                                        |
| ---------- | -------- | --------- | ------- | -------------------------------------------------------------- |
| `pipeline` | `Array`  | No        | `[]`    | Additional change stream stages appended after `$changeStream` |
| `options`  | `object` | No        | `{}`    | Change stream options forwarded into `ChangeStream`            |

##### **Observed watch options in the provided code**

| Option         | Type     |     Default | Meaning                           | Notes                                          |
| -------------- | -------- | ----------: | --------------------------------- | ---------------------------------------------- |
| `fullDocument` | `string` | `"default"` | Sets `$changeStream.fullDocument` | Applied when cursor initializes                |
| `resumeAfter`  | any      |      `null` | Seeds `resumeToken`               | Takes precedence over `startAfter` when truthy |
| `startAfter`   | any      |      `null` | Alternate resume token seed       | Used only when `resumeAfter` is not truthy     |

#### **8.3 Return value**

Returns a `ChangeStream` wrapper immediately. `watch()` itself does not await anything and does not open a server cursor directly. The underlying cursor is created lazily by the `ChangeStream` class.

#### **8.4 Cluster-wide watch behavior**

When the parent is a `MongoClient`, `ChangeStream._initCursor()` does the following:

* prepends a `$changeStream` stage
* applies `fullDocument`
* applies `resumeAfter` when a resume token exists
* sets `$changeStream.allChangesForCluster = true`
* creates an `AggregationCursor` against the namespace `admin.1`
* passes `{ ...options, aggregate: 1 }` into that cursor construction

That is why `MongoClient.watch()` is the **cluster-scoped** watch surface, not just a database or collection watch.

> **Note**
> The source comment explicitly says this cluster-wide watch “Requires admin privileges.” This aligns with the implementation using `allChangesForCluster` and the `admin.1` namespace.

#### **8.5 Consumption modes**

The returned `ChangeStream` supports two consumption styles:

1. **Evented usage**

   * adding a `"change"` listener immediately triggers lazy initialization and streaming
2. **Iterator usage**

   * `.next()`
   * `.hasNext()`
   * `for await...of`

As changes are read, `resumeToken` is updated from `change._id`. `close()` marks the stream closed, closes the underlying cursor if one exists, and emits `"close"`.

#### **8.6 Examples**

##### **Example 1 — Evented cluster watch**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();
const stream = client.watch(
  [{ $match: { operationType: "insert" } }],
  { fullDocument: "updateLookup" }
);

stream.on("change", (change) => {
  console.log("change:", change);
});

stream.on("error", (err) => {
  console.error("stream error:", err);
});

// later
await stream.close();
await client.close();
```

##### **Example 2 — Async iteration**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();
const stream = client.watch([], { fullDocument: "default" });

try {
  for await (const change of stream) {
    console.log(change);
    break;
  }
} finally {
  await stream.close();
  await client.close();
}
```

---

### **9. Event Model**

`MongoClient` inherits from `EventEmitter`, but the file itself does not define a rich custom event contract. It only attaches two relay listeners to the created pool:

* relay pool `"error"` to client `"error"`
* relay pool `"close"` to client `"close"`

| Event   | Payload | When it fires                 | Notes                                                       |
| ------- | ------- | ----------------------------- | ----------------------------------------------------------- |
| `error` | `Error` | When the pool emits `"error"` | ⚠️ Relay wiring exists; this file does not emit it directly |
| `close` | none    | When the pool emits `"close"` | ⚠️ Relay wiring exists; this file does not emit it directly |

> **Warning**
> The current `ConnectionPool.close()` implementation destroys connections and clears its internal collections, but it does not itself call `emit("close")`. So treat client-level `"close"` as relay wiring that may depend on lower-level behavior rather than as a separately guaranteed shutdown event from `MongoClient.close()`.

---

### **10. Public API, Important Internal Machinery, and Non-Stable Internals**

#### **10.1 Public API**

These are the normal application-facing entry points:

* `constructor(url, options = {})`
* `connect()`
* `db(dbName?)`
* `startSession(options = {})`
* `close()`
* `watch(pipeline = [], options = {})`

#### **10.2 Important internal machinery**

`executeCommand(dbName, command, options = {})` is the most important internal bridge in the module. It is how higher driver layers actually hit the server, attach `$db`, and carry session/transaction metadata. Advanced users can call it directly, but it should be treated as expert-level API.

#### **10.3 Not part of the stable API**

These details are user-relevant, but they should not be treated as stable extension points:

* `client.s`
* `client.s.pool`
* `client.s.parsedUrl`
* the exact pool-construction object shape
* the exact relay-listener implementation
* direct mutation of `Model._dbName` inside `connect()`

---

This completes the full API reference for the `MongoClient` module itself. The next chapter should move from signatures to operational guidance: configuration precedence, production-safe presets, and real-world recipes built on top of this API surface.



# **RawMongo — MongoClient Documentation**

## **CHAPTER 1 — Introduction, Scope, and Runtime Model**

*(Production-Grade, Enterprise-Level Documentation)*

---

## **Table of Contents**

1. Introduction
2. Export and member snapshot
3. When to use it vs not use it
4. Mental model
5. Internal state and lifecycle
6. Quick start
7. Public API vs internal machinery
8. Operational caveats
9. Summary

---

# **1. Introduction**

`mongo_client.js` is RawMongo’s primary driver entry point. It extends `EventEmitter`, stores a connection URL plus a small internal state bag, and turns that URL into a pool-backed runtime that can create `Db` handles, create `ClientSession` instances, execute commands, and open cluster-wide change streams. In RawMongo, it is also a cross-layer integration point: a successful `connect()` wires both `Model` and `Mongo` to the same client and default database. 

This module belongs to RawMongo’s **driver/runtime layer**. Use it when your application needs explicit ownership of connection lifecycle, pooled execution, session creation, and shutdown behavior. If you are building on RawMongo’s higher-level ORM surface, `MongoClient` is still the module that establishes the shared runtime those abstractions depend on.  

> **Note**
> The file comment says it “mimics the official MongoClient API,” but the documentation here describes only what the provided code actually implements.

---

# **2. Export and Member Snapshot**

## **2.1 Top-Level Export Table**

| Export        | Type  | Purpose                                                                                                                                     | Stable?  |
| ------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `MongoClient` | class | Main RawMongo client runtime for connection setup, database selection, session creation, command execution, and cluster-wide change streams | ✅ Public |

## **2.2 Member Snapshot**

| Member                                          | Kind         | Purpose                                                           | Returns                | Notes                                                 |
| ----------------------------------------------- | ------------ | ----------------------------------------------------------------- | ---------------------- | ----------------------------------------------------- |
| `constructor(url, options = {})`                | constructor  | Create a client wrapper around a connection string and option bag | `MongoClient`          | Does not connect eagerly                              |
| `connect()`                                     | async method | Parse URL, create pool, warm pool, wire ORM globals               | `Promise<MongoClient>` | Returns `this`, so it is await-chainable              |
| `db(dbName?)`                                   | method       | Create a `Db` wrapper                                             | `Db`                   | No I/O by itself                                      |
| `startSession(options = {})`                    | method       | Create a logical client session                                   | `ClientSession`        | No server round-trip at construction time             |
| `close()`                                       | async method | Close the underlying pool, if present                             | `Promise<void>`        | No visible event emission in this method              |
| `executeCommand(dbName, command, options = {})` | async method | Raw command bridge used by lower driver layers                    | `Promise<object>`      | Comment-labeled internal; returns raw command results |
| `watch(pipeline = [], options = {})`            | method       | Open a cluster-wide change stream                                 | `ChangeStream`         | Delegates scope setup to `ChangeStream`               |

## **2.3 Constructor Option Snapshot**

| Option        | Type    | Default | Meaning                    | Notes                                               |
| ------------- | ------- | ------: | -------------------------- | --------------------------------------------------- |
| `minPoolSize` | number  |     `1` | Fallback minimum pool size | URI query param `minPoolSize` is checked first      |
| `maxPoolSize` | number  |    `10` | Fallback maximum pool size | URI query param `maxPoolSize` is checked first      |
| `tls`         | boolean | `false` | Force TLS at pool level    | Also becomes truthy when protocol is `mongodb+srv:` |

> **Warning**
> The current implementation reads `authSource` from the **URI query string**, not from `options.authSource`. It also uses `||` when reading pool-size values, so `0` is treated as “unset,” not as a preserved value. The pool implementation later clamps minimum size to at least `1`.  

## **2.4 Event Snapshot**

| Event   | Payload | When it fires                   | Notes                                                                                    |
| ------- | ------- | ------------------------------- | ---------------------------------------------------------------------------------------- |
| `error` | `Error` | Forwarded from `ConnectionPool` | ⚠️ The provided `ConnectionPool` code does not visibly emit a pool-level `error` event   |
| `close` | none    | Forwarded from `ConnectionPool` | ⚠️ The provided `ConnectionPool.close()` method does not emit a pool-level `close` event |

---

# **3. When to Use It vs Not Use It**

| Scenario                                                                            | Use `MongoClient`?             | Why / Better Alternative                                                                  |
| ----------------------------------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------- |
| Your app needs to open and close pooled MongoDB connections explicitly              | ✅ Yes                          | This is the module that owns connection setup and teardown                                |
| You need to start sessions or transactions                                          | ✅ Yes                          | `startSession()` lives here and transaction metadata is injected during command execution |
| You need a raw `Db` handle, raw `Collection` access, or cluster-wide change streams | ✅ Yes                          | `db()` and `watch()` are primary entry points                                             |
| You already have a connected client and only need CRUD on one database              | ⚠️ Usually no                  | Use `Db`, `Collection`, or `Mongo` from the existing client                               |
| You want schema-aware, higher-level document workflows                              | ⚠️ Usually no                  | Connect a `MongoClient`, then work through `Model` subclasses                             |
| You need multiple isolated global ORM contexts at once                              | ❌ Not a good fit               | `connect()` rewires shared `Model` and `Mongo` static state                               |
| You expect full SRV DNS discovery or multi-host URI handling from `mongodb+srv:`    | ❌ Not from this implementation | The code shown only reads one `hostname` and one `port`                                   |
| You are targeting browser or edge runtimes                                          | ❌ No                           | The runtime depends on Node networking and TLS primitives through the pool layer          |

> **Tip**
> A common RawMongo shape is: **connect once with `MongoClient`**, then use `db()`, `Mongo.collection(...)`, or `Model` depending on how high-level you want the rest of the code to be.

---

# **4. Mental Model**

Think of `MongoClient` as a **runtime coordinator**, not just a socket opener.

It does five things:

1. **Parses** the URL and remembers it in `s.parsedUrl`.
2. **Builds** a `ConnectionPool` from URL-derived and option-derived settings.
3. **Warms** the pool by calling `pool.connect()`.
4. **Bridges** the low-level driver and the high-level ORM by setting shared `Model` and `Mongo` client/db state.
5. **Routes** later work through `Db`, `ClientSession`, `executeCommand()`, and `ChangeStream`.  

Under the pool layer, each connection performs a `hello` handshake and optional SCRAM-SHA-256 authentication. The connection code also enables TCP keep-alive and disables Nagle’s algorithm. That means `MongoClient.connect()` is not a “mark as connected” flag flip; it is the point where real network work begins. 

For sessions, `MongoClient` itself does not manage transaction state. Instead, it creates `ClientSession` objects, and `executeCommand()` injects session metadata into outgoing commands when `options.session` is present. The session object owns flags such as `inTransaction`, `txnNumber`, and `isStartingTransaction`. 

For cluster-wide change streams, `watch()` simply returns a `ChangeStream`. The `ChangeStream` class decides scope. When the parent is a `MongoClient`, it adds `allChangesForCluster: true` and builds an aggregation cursor against `admin.1`. 

## **4.1 Where It Sits in the Stack**

```text
MongoClient
  ├─ creates ConnectionPool
  │    └─ creates Connection
  │         ├─ hello handshake
  │         └─ optional SCRAM-SHA-256 auth
  │
  ├─ creates Db wrappers
  │    └─ creates Collection wrappers
  │
  ├─ creates ClientSession wrappers
  │    └─ transaction state consumed by executeCommand()
  │
  ├─ creates ChangeStream wrappers
  │    └─ cluster scope delegated to ChangeStream
  │
  └─ wires Model + Mongo shared globals
```

---

# **5. Internal State and Lifecycle**

## **5.1 User-Relevant State Fields**

| Field         | Initial Value   | Set By      | Meaning                                                          |
| ------------- | --------------- | ----------- | ---------------------------------------------------------------- |
| `url`         | constructor arg | constructor | Original connection string                                       |
| `options`     | constructor arg | constructor | Client option bag consumed by `connect()`                        |
| `s.parsedUrl` | `null`          | `connect()` | Cached `URL` object used by `db()` when no name is passed        |
| `s.pool`      | `null`          | `connect()` | Active `ConnectionPool` used by `executeCommand()` and `close()` |

## **5.2 Lifecycle Steps**

```text
new MongoClient(url, options)
        |
        v
connect()
  -> new URL(url)
  -> host / port / credentials / authSource / pool sizes / tls
  -> new ConnectionPool(...)
  -> pool.connect()
       -> create minPoolSize connections
       -> hello handshake
       -> optional SCRAM-SHA-256 auth
  -> Model.setClient(client)
  -> Mongo.setClient(client)
  -> Model._dbName = defaultDb
  -> Mongo.setDbName(defaultDb)
  -> return this
        |
        +--> db(name?)           -> Db
        +--> startSession(...)   -> ClientSession
        +--> watch(...)          -> ChangeStream
        +--> executeCommand(...) -> pooled command execution
        |
        v
close()
  -> pool.close() if pool exists
```

> **Note**
> `db()` is cheap. It always constructs a new `Db` wrapper; it does not cache `Db` objects in `MongoClient`.  

---

# **6. Quick Start**

## **6.1 Minimal Raw / Native Example**

This is the smallest useful pattern when you want explicit client ownership.

```js
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app?minPoolSize=1&maxPoolSize=5"
).connect();

try {
  const user = await client
    .db() // resolves to "app" because connect() already parsed the URL
    .collection("users")
    .findOne({ email: "alice@example.com" });

  console.log(user);
} finally {
  await client.close();
}
```

Expected behavior:

* `connect()` parses the URL, creates the pool, warms it, and returns the same client instance.
* `db()` with no argument uses the connection-string database **after** `connect()`.
* `findOne()` goes through the `Db`/`Collection` driver path, not through the ORM layer. 

## **6.2 Higher-Level Example: Auto-Wired `Model` and `Mongo`**

This is the most important cross-layer behavior in the module.

```js
import { MongoClient, Model, Mongo } from "#rawmongo";

class User extends Model {}

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  // Raw collection access through the ORM convenience factory
  const users = Mongo.collection("users");
  console.log(await users.countDocuments({}));

  // Model-based query through the same client and default DB
  const firstUser = await User.first();
  console.log(firstUser?.toJSON?.() ?? firstUser);
} finally {
  await client.close();
}
```

Why this works:

* `connect()` calls `Model.setClient(this)` and `Mongo.setClient(this)`.
* It also sets the default database for both layers to the URL path (`app` here).   

> **Warning**
> If you skip `connect()`, `Mongo.collection(...)` and model-based operations do not have a shared client to resolve from.

---

# **7. Public API vs Internal Machinery**

## **7.1 Public API**

Treat these as the normal surface for application code:

* `constructor(url, options = {})`
* `connect()`
* `db(dbName?)`
* `startSession(options = {})`
* `close()`
* `watch(pipeline = [], options = {})`

## **7.2 Important Internal Machinery**

`executeCommand(dbName, command, options = {})` is public in the class shape, but the code comment explicitly says it is used by `Db` and `Collection`. Runtime-wise, it is the raw bridge that:

* verifies a pool exists,
* acquires a pooled connection,
* injects `$db`,
* injects session and transaction metadata when needed,
* calls `conn.command(...)`,
* releases the connection in `finally`.  

Use it only when you intentionally want expert-level raw command control.

## **7.3 Not Part of the Stable API**

Treat these as internal implementation details, not supported extension points:

* `client.s.parsedUrl`
* `client.s.pool`
* direct mutation of `Model._dbName`
* the exact pool-event forwarding arrangement
* any assumption that repeated `connect()` calls are idempotent

---

# **8. Operational Caveats**

## **8.1 `connect()` is not shown as idempotent**

The method always creates a fresh `ConnectionPool` and overwrites `s.pool`. There is no guard such as “already connected” and no automatic close of a prior pool in the method itself. In practice, treat `connect()` as a one-time startup operation per client instance. 

## **8.2 `mongodb+srv:` currently acts as a TLS hint, not as full SRV discovery**

The code uses `new URL(this.url)`, reads a single `hostname` and `port`, and sets `tls` to true when the protocol is `mongodb+srv:`. The provided implementation does **not** show DNS SRV lookup or multi-host topology discovery. ✅ Confirmed current behavior. 

## **8.3 Implicit default database depends on `connect()`**

`db()` without an argument reads `s.parsedUrl`. That field is assigned inside `connect()`. So:

* `await client.connect(); client.db()` → uses the URL path or `"test"`.
* `client.db()` before `connect()` → falls back to `"test"` unless you pass a name explicitly. ✅ Confirmed current behavior. 

## **8.4 Successful `connect()` mutates shared ORM state**

`Model.setClient(this)` updates shared model client resolution, and `Mongo.setClient(this)` / `Mongo.setDbName(...)` update shared convenience access for raw collections. That is convenient in a single-client app, but it also means a later client connection can change which client/db the ORM layer resolves.  

## **8.5 Event forwarding is wired, but normal emission is not proven by the shown pool code**

`MongoClient.connect()` subscribes to pool `"error"` and `"close"`, but the provided `ConnectionPool` implementation does not emit a pool-level `"close"` in `close()`, and no pool-level `"error"` emission path is visible in the shown dependency. That means you should not assume `MongoClient.close()` will automatically emit `"close"` on the client. ✅ Confirmed from the provided code set.  

## **8.6 Constructor options are selective**

The current `MongoClient` code consumes:

* `options.minPoolSize`
* `options.maxPoolSize`
* `options.tls`

It does **not** read `options.authSource`; `authSource` comes from the URL query string or defaults to `"admin"`. 

---

# **9. Summary**

`MongoClient` is the module that makes RawMongo real at runtime. It turns a connection string into a live, pool-backed driver context; it is the source of `Db` wrappers, `ClientSession` objects, raw command execution, and cluster-wide change streams; and it is the point where RawMongo’s higher-level `Model` and `Mongo` helpers become bound to a concrete client and default database. 

The most important design fact to remember is this:

> **`MongoClient` is both a driver primitive and a global integration point.**

That dual role is powerful, but it also means lifecycle choices matter. Connect once, reuse deliberately, close predictably, and be conscious that `connect()` rewires shared ORM state.

Reply: “Begin Chapter 2” to continue.

---
title: Integration Boundaries
description: CHAPTER 12 — Integration Boundaries with MongoClient, Db, Collection, Admin, Sessions, and ORM
section: rawmongo-auth
docPath: 1.x/rawmongo/auth/integration
category: Integration Boundaries
chapter: 1
sourceFile: src/rawmongo/driver/auth.js
# tags: [rawmongo, auth, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Scope**

This chapter explains how `src/rawmongo/core/auth.js` fits into the rest of RawMongo at runtime.

That distinction matters because `ScramSHA256` is a real exported class, but the codebase treats it as a **connection-bootstrap primitive**, not as a general-purpose application API. In the current source tree, `pool.js` is the module that imports `ScramSHA256`; the higher-level driver surfaces (`MongoClient`, `Db`, `Collection`, `Admin`) and ORM surfaces (`Model`, `Mongo`) do not call it directly. Instead, they rely on already-authenticated pooled connections once bootstrap has succeeded (`auth.js:12-164`; `pool.js:8, 89-121`; `mongo_client.js:36-89`; `db.js:1-124`; `collection.js:1-34`; `admin.js:1-20`).

> **Note**
> This is one of the most important architectural boundaries in RawMongo: **auth happens while a socket becomes usable**, not while a later query, collection method, or ORM operation is being built.

---

### **2. One Import, Many Effects**

#### **2.1 The only direct integration point**

In the current code, the direct import is:

```js picker
import { ScramSHA256 } from '#rawmongo';
```

in `src/rawmongo/core/pool.js` (`pool.js:8`).

That matters because it tells you two things immediately:

1. `auth.js` is part of the **core connection layer**
2. every other driver layer reaches it **indirectly** through `Connection` and `ConnectionPool`

#### **2.2 Practical meaning**

| Module                  | Directly imports `ScramSHA256`? | How it relates to auth                                 |
| ----------------------- | ------------------------------: | ------------------------------------------------------ |
| `pool.js`               |                             Yes | Runs SCRAM during `Connection.handshake()`             |
| `mongo_client.js`       |                              No | Parses URI credentials and passes them into the pool   |
| `db.js`                 |                              No | Sends commands through `client.executeCommand(...)`    |
| `collection.js`         |                              No | Sends commands through `db.client.executeCommand(...)` |
| `admin.js`              |                              No | Sends commands through `db.client.executeCommand(...)` |
| `model.js` / `mongo.js` |                              No | Depend on `MongoClient` after successful connect       |
| `session.js`            |                              No | Tracks logical session state after connection auth     |

This is a clean layering choice. It keeps SCRAM logic close to socket/bootstrap code and out of CRUD, admin, and ORM method implementations.

---

### **3. Upstream Boundary — How Credentials Reach `auth.js`**

`auth.js` does not parse connection strings and does not decide whether auth is enabled. That happens in `MongoClient.connect()`.

#### **3.1 `MongoClient.connect()` responsibilities**

`MongoClient.connect()` does all of the following before any SCRAM work exists:

* parses the MongoDB URL with `new URL(this.url)`
* extracts `hostname` and `port`
* decodes `username` and `password`
* reads `authSource`
* computes pool sizes
* creates a `ConnectionPool`
* passes `auth` and `authSource` into that pool (`mongo_client.js:36-68`)

The key auth-related part is:

```js picker
const username = decodeURIComponent(parsed.username);
const password = decodeURIComponent(parsed.password);
const authSource = parsed.searchParams.get('authSource') || 'admin';

this.s.pool = new ConnectionPool({
  host,
  port,
  minSize: minPoolSize,
  maxSize: maxPoolSize,
  tls: this.options.tls || parsed.protocol === 'mongodb+srv:',
  auth: (username && password) ? { username, password } : null,
  authSource: authSource
});
```

(`mongo_client.js:40-68`)

#### **3.2 What that means for `auth.js`**

`ScramSHA256.execute(...)` never sees raw URI text. It receives already-extracted values from the pool layer.

| Decision                         | Made in                                            | Effect on `auth.js`                                  |
| -------------------------------- | -------------------------------------------------- | ---------------------------------------------------- |
| Whether credentials exist at all | `MongoClient.connect()`                            | Controls whether handshake auth runs                 |
| Which auth DB to use             | `MongoClient.connect()` + `Connection.handshake()` | Becomes `credentials.db`                             |
| Whether TLS is enabled           | `MongoClient.connect()` + `Connection.connect()`   | Outside `auth.js` entirely                           |
| Pool sizing                      | `MongoClient.connect()`                            | Affects how many sockets authenticate during warm-up |

> **Warning**
> In the standard client path, auth is enabled only when **both** decoded username and decoded password are truthy. A partial URI credential set does not produce pool auth (`mongo_client.js:47-67`).

---

### **4. Core Boundary — Where `auth.js` Actually Runs**

Once the client has built a pool, the connection layer takes over.

#### **4.1 Runtime sequence**

The exact runtime order is:

```text picker
MongoClient.connect()
  -> ConnectionPool.connect()
    -> Connection.connect()
      -> Connection.handshake()
        -> hello
        -> ScramSHA256.execute()
```

That sequence is visible in `mongo_client.js` and `pool.js` (`mongo_client.js:59-89`; `pool.js:47-121, 619-689`).

#### **4.2 `Connection.handshake()` is the auth owner**

`Connection.handshake()`:

1. builds the `hello` command
2. sends it through `this.command(...)`
3. checks `response.ok`
4. updates `_maxMessageSizeBytes` when the server reports it
5. authenticates only if `this.options.auth` exists (`pool.js:89-121`)

The auth portion is:

```js picker
if (this.options.auth) {
  const auth = new ScramSHA256();
  const db = this.options.authSource || 'admin';

  await auth.execute(this, {
    username: this.options.auth.username,
    password: this.options.auth.password,
    db: db
  });
}
```

(`pool.js:108-119`)

#### **4.3 Why this boundary is important**

This means `auth.js` is responsible for:

* SCRAM message construction
* challenge parsing
* proof/signature derivation
* auth-stage failure decisions

It is **not** responsible for:

* opening sockets
* sending `hello`
* tracking pending request IDs
* inbound buffering
* pool reuse
* command execution after bootstrap

Those responsibilities stay in `Connection` and `ConnectionPool` (`pool.js:17-83, 89-157, 567-698`).

---

### **5. Downstream Boundary — What Uses Authenticated Connections**

Once a connection has passed `hello` and optional SCRAM auth, the rest of the driver no longer talks to `auth.js`.

Instead, later code uses `MongoClient.executeCommand(...)` and pooled authenticated sockets.

#### **5.1 `MongoClient.executeCommand(...)` is the post-auth gateway**

After `connect()`, ordinary driver operations route through:

```js picker
async executeCommand(dbName, command, options = {}) {
  if (!this.s.pool) throw new Error("Client must be connected before running operations");

  const conn = await this.s.pool.acquire();
  try {
    const finalCommand = { ...command, $db: dbName };
    // session / transaction handling
    const result = await conn.command(finalCommand, options);
    return result;
  } finally {
    this.s.pool.release(conn);
  }
}
```

(`mongo_client.js:116-160`)

This is the hard handoff point:

* **before** this method: bootstrap + authentication
* **inside** this method: ordinary driver commands

#### **5.2 `Db` integration**

`Db.command(...)` is a thin forwarder:

```js picker
return this.client.executeCommand(this.databaseName, command, options);
```

(`db.js:118-124`)

That means database-level commands assume the connection is already authenticated.

##### **Examples of `Db` methods that sit downstream of auth**

| Method               | How it executes                                  |
| -------------------- | ------------------------------------------------ |
| `createCollection()` | calls `this.command(...)`                        |
| `dropCollection()`   | calls `this.command(...)`                        |
| `stats()`            | calls `this.command(...)`                        |
| `collections()`      | calls `this.command(...)`                        |
| `renameCollection()` | calls `this.client.executeCommand('admin', ...)` |

All of these happen **after** connection bootstrap (`db.js:39-124`).

#### **5.3 `Collection` integration**

`Collection.execute(...)` also routes to the client:

```js picker
return this.db.client.executeCommand(this.db.databaseName, command, options);
```

(`collection.js:27-34`)

So methods like `distinct`, `countDocuments`, inserts, updates, deletes, and find/aggregate cursor startup all operate on connections that were already authenticated during pool bootstrap.

#### **5.4 `Admin` integration**

`Admin.command(...)` is similarly a thin wrapper:

```js picker
return this.db.client.executeCommand('admin', command, options);
```

(`admin.js:15-20`)

This is a useful boundary to remember:

* `auth.js` uses `$db` for the SCRAM conversation itself
* `Admin` later uses the `admin` database for ordinary administrative commands
* the two are related in naming, but they are different phases of the driver lifecycle

> **Tip**
> If a command runs through `Db.command(...)`, `Collection.execute(...)`, or `Admin.command(...)`, auth has already happened earlier or the client was never successfully connected.

---

### **6. Session and Transaction Boundary**

`auth.js` does not know about sessions or transactions.

Those are added later in `MongoClient.executeCommand(...)`.

#### **6.1 What `executeCommand(...)` injects**

When `options.session` exists, the client injects:

* `lsid`
* `txnNumber`
* `autocommit`
* `startTransaction` on the first transactional command (`mongo_client.js:135-155`)

The relevant logic is:

```js picker
if (options.session) {
  const session = options.session;
  finalCommand.lsid = { id: session.id };

  if (session.inTransaction) {
    finalCommand.txnNumber = new BSON.Long(session.txnNumber);
    finalCommand.autocommit = false;

    if (session.isStartingTransaction) {
      finalCommand.startTransaction = true;
      session.isStartingTransaction = false;
    }
  }
}
```

(`mongo_client.js:136-155`)

#### **6.2 Architectural consequence**

Authentication and session state are separate concerns.

| Concern                                 | Owner                                               |
| --------------------------------------- | --------------------------------------------------- |
| proving connection identity to MongoDB  | `ScramSHA256.execute(...)`                          |
| selecting a logical session             | `MongoClient.executeCommand(...)`                   |
| tracking transaction counters and flags | `ClientSession` + `MongoClient.executeCommand(...)` |

This separation is good design. It means you do not need to re-run SCRAM because a session starts, and you do not need to teach the auth layer about transaction semantics.

---

### **7. ORM Boundary — When `Model` and `Mongo` Become Usable**

The ORM layer is wired **after** the pool has connected successfully.

#### **7.1 Actual connect-time order**

In `MongoClient.connect()`:

1. the pool is created
2. `await this.s.pool.connect()` runs
3. only after that, ORM globals are configured (`mongo_client.js:59-87`)

The relevant lines are:

```js picker
await this.s.pool.connect();

Model.setClient(this);
Mongo.setClient(this);

const defaultDb = parsed.pathname.length > 1 ? parsed.pathname.substring(1) : 'test';
Model._dbName = defaultDb;
Mongo.setDbName(defaultDb);
```

(`mongo_client.js:74-87`)

#### **7.2 Why this matters for `auth.js`**

This proves an important integration invariant:

> If bootstrap auth fails, the ORM is not partially initialized with a broken client.

That is a strong and useful boundary.

| Phase                       | ORM wired yet? |
| --------------------------- | -------------: |
| URL parsed                  |             No |
| pool created                |             No |
| sockets opening             |             No |
| `hello` / SCRAM in progress |             No |
| `pool.connect()` succeeded  |            Yes |
| later model operations      |            Yes |

So `auth.js` indirectly controls whether the ORM becomes globally linked to a usable client, even though the auth module does not import `Model` or `Mongo` itself.

---

### **8. Legacy and Parallel Auth Surfaces**

There are two adjacent auth-related names that must not be confused with `ScramSHA256`.

#### **8.1 `Db.authenticate()` is not a second login path**

`Db.authenticate()` exists, but it always throws:

```js picker
throw new Error('authenticate() is not supported. Provide auth credentials in connection string.');
```

(`db.js:223-227`)

That confirms the driver’s intended architecture:

* auth belongs in connection bootstrap
* it is not a later per-database login step

#### **8.2 Package-root `authenticate` is unrelated JWT middleware**

At the package root, RawMongo exports:

```js picker
export { authenticate } from '../jwt/middleware/auth.js';
```

(`index.js:37-42`)

That export is part of the package’s broader auth/security surface, but it is **not** the MongoDB SCRAM handshake worker.

#### **8.3 Boundary table**

| Name                | File                 | Meaning                           |
| ------------------- | -------------------- | --------------------------------- |
| `ScramSHA256`       | `core/auth.js`       | MongoDB connection authentication |
| `Db.authenticate()` | `driver/db.js`       | unsupported compatibility stub    |
| `authenticate`      | `index.js` re-export | JWT middleware export             |

> **Warning**
> Documentation that merges these into one “authentication API” would be incorrect.

---

### **9. Change-Point Matrix — Where to Modify Behavior**

When you need to change behavior, the right file depends on the layer.

| Goal                                         | Correct layer                        | Why                                           |
| -------------------------------------------- | ------------------------------------ | --------------------------------------------- |
| Change URI parsing rules                     | `mongo_client.js`                    | Credentials and `authSource` are parsed there |
| Change whether auth is enabled               | `mongo_client.js` or `pool.js`       | Pool auth is configured before handshake      |
| Change handshake order                       | `pool.js`                            | `hello` and `ScramSHA256` are sequenced there |
| Change SCRAM payload/proof logic             | `auth.js`                            | That is the module’s responsibility           |
| Change session or transaction command fields | `mongo_client.js`                    | Those are injected in `executeCommand(...)`   |
| Change DB/collection/admin command wrappers  | `db.js`, `collection.js`, `admin.js` | These are post-auth command surfaces          |
| Change ORM global setup timing               | `mongo_client.js`                    | `Model` and `Mongo` are wired there           |
| Expose `ScramSHA256` from package root       | `index.js`                           | Export boundary lives there                   |

This matrix is often more useful to maintainers than the raw API docs, because it tells you where the codebase expects each concern to live.

---

### **10. Practical End-to-End Example**

This example shows the real integration boundary in application code.

```js picker
import MongoClient from '#rawmongo';

const client = new MongoClient(
  'mongodb://app_user:secret@127.0.0.1:27017/app?authSource=admin'
);

await client.connect();

// By this point:
// 1. MongoClient parsed the URI
// 2. ConnectionPool created sockets
// 3. Connection.handshake() sent hello
// 4. ScramSHA256 authenticated each socket as needed
// 5. Model/Mongo globals were linked to this client

const db = client.db();
const users = db.collection('users');

await users.insertOne({ name: 'Ada' });
const count = await users.countDocuments();

console.log(count);

await client.close();
```

##### **What layer handled what**

| Operation              | Owner                                                          |
| ---------------------- | -------------------------------------------------------------- |
| URL credential parsing | `MongoClient.connect()`                                        |
| socket open + `hello`  | `Connection.connect()` / `Connection.handshake()`              |
| SCRAM auth             | `ScramSHA256.execute(...)`                                     |
| insert/count commands  | `Collection.execute(...)` -> `MongoClient.executeCommand(...)` |
| connection reuse       | `ConnectionPool`                                               |
| cleanup on `close()`   | `ConnectionPool.close()`                                       |

This is the clearest expression of the boundary: application methods do not call `auth.js`, but they still depend on it having succeeded earlier.

---

### **11. Summary**

`src/rawmongo/core/auth.js` is intentionally narrow, and its integration boundaries are clean:

* `MongoClient.connect()` decides whether auth is configured and passes credentials into the pool (`mongo_client.js:40-68`)
* `Connection.handshake()` owns the moment when auth actually runs (`pool.js:89-121`)
* `Db`, `Collection`, and `Admin` operate only after a pooled authenticated connection exists (`db.js:118-124`; `collection.js:27-34`; `admin.js:15-20`)
* sessions and transactions are injected later in `MongoClient.executeCommand(...)`, not in `auth.js` (`mongo_client.js:136-155`)
* ORM globals are wired only after `pool.connect()` succeeds, so auth/bootstrap failure prevents partial ORM setup (`mongo_client.js:74-87`)
* `Db.authenticate()` is unsupported, and package-root `authenticate` is JWT middleware, not MongoDB login (`db.js:223-227`; `index.js:37-42`)

That boundary map is the key to maintaining this module without accidentally moving auth concerns into the wrong part of the RawMongo stack.
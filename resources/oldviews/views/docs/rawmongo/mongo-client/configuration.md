---
title: Configuration
description: CHAPTER 3 — Configuration, Option Precedence, and Safe Runtime Presets
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Configuration
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter explains how `MongoClient` chooses its effective settings, which values come from the connection string versus the constructor, which options are actually consumed by this module, and which runtime side effects those choices trigger in the pool, session flow, change-stream flow, and ORM bridge. `MongoClient` stores the raw `url` and `options`, but the real configuration is computed inside `connect()`.

### **1. What This Module Actually Configures**

`MongoClient` does **not** expose a large, open-ended driver configuration surface in the provided code. At client-connect time, it reads a narrow set of values:

* from the URL: `hostname`, `port`, `username`, `password`, `authSource`, `minPoolSize`, `maxPoolSize`, and the path-derived default database name
* from constructor options: `minPoolSize`, `maxPoolSize`, and `tls`
* at operation time: `options.session` in `executeCommand()`
* at watch time: `fullDocument`, `resumeAfter`, and `startAfter` through `ChangeStream` initialization

> **Note**
> If a value is not read in these code paths, this chapter does not document it as supported configuration.

---

### **2. Effective Configuration Matrix**

The following matrix reflects the exact value resolution performed by `MongoClient.connect()`.

| Setting       | Source in `MongoClient`                 | Fallback                             | Notes                                                 |
| ------------- | --------------------------------------- | ------------------------------------ | ----------------------------------------------------- |
| `host`        | `parsed.hostname`                       | `"localhost"`                        | Single host only in this module                       |
| `port`        | `parsed.port`                           | `27017`                              | Parsed with `parseInt(..., 10)`                       |
| `username`    | `decodeURIComponent(parsed.username)`   | empty string                         | Read from URL only                                    |
| `password`    | `decodeURIComponent(parsed.password)`   | empty string                         | Read from URL only                                    |
| `authSource`  | `parsed.searchParams.get("authSource")` | `"admin"`                            | Constructor `options.authSource` is not read here     |
| `minPoolSize` | URI query param                         | `options.minPoolSize`, then `1`      | Query param wins                                      |
| `maxPoolSize` | URI query param                         | `options.maxPoolSize`, then `10`     | Query param wins                                      |
| `tls`         | `options.tls`                           | `parsed.protocol === "mongodb+srv:"` | Truthy if either side is truthy                       |
| default DB    | URL pathname                            | `"test"`                             | Used for ORM wiring and `db()` fallback after connect |

#### **2.1 Credentials are URL-driven**

Authentication credentials are extracted from the URL username and password fields, decoded, and forwarded to the pool only when **both** are truthy. Partial credentials do not produce an `auth` object in the pool configuration. That means this module’s authentication path is connection-string-first, not constructor-option-first.

> **Warning**
> Because credentials are parsed from the raw URL string, avoid logging the full connection URL in production.

#### **2.2 Pool sizing is computed twice**

`MongoClient.connect()` computes `minPoolSize` and `maxPoolSize`, then passes them to `ConnectionPool` as `minSize` and `maxSize`. The pool constructor then normalizes those into `minPoolSize` and `maxPoolSize`, clamps minimum size to at least `1`, and ensures maximum size is never below the effective minimum. The pool also warms exactly `minPoolSize` connections during `pool.connect()`.

---

### **3. Precedence Rules and Computed Defaults**

#### **3.1 Real precedence order**

For the settings this module understands, the effective precedence is:

```text picker
URI query params / URI parts
        ↓
constructor options (only where the code reads them)
        ↓
hardcoded fallback inside MongoClient
        ↓
normalization/clamping inside ConnectionPool
```

That order is visible in the implementation, not inferred from comments. `authSource`, `minPoolSize`, and `maxPoolSize` are resolved in `connect()`, then pool sizes are normalized again in `ConnectionPool`.

#### **3.2 The `0` value pitfall**

`MongoClient.connect()` reads pool-size values with `||`, not `??`. That means `0` is treated as “unset” rather than as an intentional value. After that, `ConnectionPool` still applies `Math.max(1, min)`, so the effective minimum pool size can never be `0` in the provided implementation. ✅ Confirmed current behavior.

> **Warning**
> `?minPoolSize=0`, `?maxPoolSize=0`, or `{ minPoolSize: 0 }` do **not** survive as zero in this code.

#### **3.3 `options.authSource` is not part of this module’s public configuration path**

`MongoClient.connect()` reads `authSource` only from the URI query string and otherwise falls back to `"admin"`. It does not read `this.options.authSource` before building the pool config. ✅ Confirmed current behavior.

#### **3.4 `mongodb+srv:` is a TLS trigger here, not a documented SRV resolver**

In the provided code, `connect()` uses `new URL(this.url)`, reads a single `hostname` and `port`, and sets TLS truthy when the protocol is `mongodb+srv:`. The code shown here does **not** contain DNS SRV discovery or multi-host topology resolution. That means the only proven `mongodb+srv:` behavior in this module is the TLS hint. ⚠️ Needs verification beyond this file if other topology code exists elsewhere, but it is not present in the shown `MongoClient` path.

#### **3.5 Default database selection is path-driven**

The URL pathname is used in two places:

* during `connect()`, it becomes the default DB pushed into `Model._dbName` and `Mongo.setDbName(...)`
* during `db()`, it becomes the fallback database name when `dbName` is omitted and `parsedUrl` is already known

If the pathname is empty or just `/`, the fallback is `"test"`.

---

### **4. Constructor Options Deep Dive**

The constructor stores the full `options` object, but this module itself only consumes the following keys during `connect()`.

| Option        | Type      | Default | Meaning                    | Notes                               |
| ------------- | --------- | ------: | -------------------------- | ----------------------------------- |
| `minPoolSize` | `number`  |     `1` | Fallback minimum pool size | URI query param wins                |
| `maxPoolSize` | `number`  |    `10` | Fallback maximum pool size | URI query param wins                |
| `tls`         | `boolean` | `false` | Force TLS at pool level    | Also truthy for `mongodb+srv:` URLs |

#### **4.1 What these options become downstream**

The computed client settings are forwarded into `ConnectionPool` as:

```js picker
new ConnectionPool({
  host,
  port,
  minSize: minPoolSize,
  maxSize: maxPoolSize,
  tls: this.options.tls || parsed.protocol === "mongodb+srv:",
  auth: (username && password) ? { username, password } : null,
  authSource
})
```

The pool then creates `Connection` instances that use either `net.connect()` or `tls.connect()`, perform the `hello` handshake, and then perform SCRAM-SHA-256 authentication when `auth` is present. The socket layer also enables keep-alive and disables Nagle’s algorithm. 

#### **4.2 Startup cost implications**

Because `ConnectionPool.connect()` eagerly creates `minPoolSize` connections, increasing `minPoolSize` raises startup work immediately. Because `ConnectionPool.acquire()` can create more connections until `maxPoolSize` is reached, increasing `maxPoolSize` raises the ceiling for concurrent in-use sockets. Those are the real operational effects of the only two size knobs this module exposes. 

---

### **5. Operation-Level Options This Module Actually Interprets**

#### **5.1 `executeCommand(..., options)`**

At command-execution time, `MongoClient` itself only interprets `options.session`. When a session is present, it injects:

* `lsid`
* `txnNumber` when `session.inTransaction`
* `autocommit: false` during transactions
* `startTransaction: true` on the first transactional command only

All other command options are forwarded to `conn.command(...)` without interpretation in this file. 

| Option    | Where              | Default | Behavior                                         |
| --------- | ------------------ | ------- | ------------------------------------------------ |
| `session` | `executeCommand()` | unset   | Injects logical session and transaction metadata |

#### **5.2 `watch(pipeline, options)` and `ChangeStream` initialization**

`MongoClient.watch()` itself only constructs a `ChangeStream`, but the returned `ChangeStream` consumes several option values during lazy cursor initialization:

| Option         | Default     | Actual use                                                    |
| -------------- | ----------- | ------------------------------------------------------------- |
| `fullDocument` | `"default"` | Added to the `$changeStream` stage                            |
| `resumeAfter`  | `null`      | Seeds `resumeToken`, then becomes `$changeStream.resumeAfter` |
| `startAfter`   | `null`      | Used only as an alternate way to seed `resumeToken`           |

A subtle but important implementation detail: `ChangeStream` stores `resumeToken = options.resumeAfter || options.startAfter || null`, and `_initCursor()` always writes that token back as `$changeStream.resumeAfter`. So `startAfter` is accepted as input, but it is not emitted back as a distinct `startAfter` field in the generated stage. ✅ Confirmed current behavior.

#### **5.3 Cluster-wide watch configuration**

When the parent is a `MongoClient`, `ChangeStream` forces cluster scope by setting `allChangesForCluster = true` and building the aggregation cursor against `admin.1`. `mongo_client.js` also labels cluster watch as requiring admin privileges. 

---

### **6. Integration Side Effects on `Model` and `Mongo`**

A successful `connect()` does more than create a pool. It also rewires shared higher-level state:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* `Model._dbName = defaultDb`
* `Mongo.setDbName(defaultDb)`

That matters because `Model.setClient()` bumps `Model._clientEpoch`, and `Model._collection()` caches collection handles using the active client, db name, collection name, and epoch. A new client connection therefore invalidates those caches indirectly by design. 

It also matters because `Mongo` resolves its collection factory client from `options.client || Mongo._client || Model._client`, and resolves its database name from `options.dbName || Mongo._dbName || Model._dbName || "test"`. In other words, `connect()` establishes the default raw-driver and ORM context for the rest of the stack. 

```text picker
MongoClient.connect()
        |
        +--> ConnectionPool(host, port, tls, auth, authSource)
        |         |
        |         +--> pool.connect()
        |                 |
        |                 +--> create minPoolSize connections
        |                 +--> hello
        |                 +--> optional SCRAM-SHA-256
        |
        +--> Model.setClient(client)
        +--> Mongo.setClient(client)
        +--> Model._dbName = URL path or "test"
        +--> Mongo.setDbName(URL path or "test")
```

This flow is directly visible in the implementation. 

> **Warning**
> Because this wiring is shared, a later `connect()` call on another client instance can redirect the default `Model` and `Mongo` context for code that relies on global resolution.

---

### **7. Recommended Presets Using Only Supported Knobs**

These presets use only configuration that the module actually reads.

#### **7.1 Local / development**

Use the URL path to establish the app DB, and keep pooling simple. The pool will still warm one connection because the effective minimum is at least `1`. 

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/app"
).connect();
```

#### **7.2 Production-safe explicit auth**

Use an explicit database path, explicit `authSource`, and explicit pool bounds. Set `tls: true` unless your deployment guarantees TLS through another route. `authSource` must be in the URL for this module to see it. 

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://app_user:app_pass@db.example:27017/app" +
  "?authSource=admin&minPoolSize=2&maxPoolSize=20",
  { tls: true }
).connect();
```

#### **7.3 Low-memory worker**

Keep `minPoolSize` small because the pool warms that many connections immediately at startup. 

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://localhost:27017/jobs?minPoolSize=1&maxPoolSize=2"
).connect();
```

#### **7.4 Higher-throughput service**

Raise `maxPoolSize` only when the service truly needs more concurrent in-use connections. `acquire()` will create new connections until that ceiling is reached. 

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://db.example:27017/app?minPoolSize=4&maxPoolSize=32",
  { tls: true }
).connect();
```

#### **7.5 Cluster-wide watch / admin workflows**

Cluster watch is configured through `client.watch(...)`, but it runs with `allChangesForCluster: true` on `admin.1`, so use an admin-capable account and an explicit admin auth source. 

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  "mongodb://admin_user:admin_pass@db.example:27017/admin" +
  "?authSource=admin&maxPoolSize=10",
  { tls: true }
).connect();

const stream = client.watch([], {
  fullDocument: "updateLookup"
});
```

> **Tip**
> Put the intended default app DB in the URL path when you want `client.db()`, `Mongo.collection(...)`, and model resolution to align automatically. 

---

### **8. Known Invariants and Surprising Behaviors**

The following behaviors are all visible in the current implementation. 

| Behavior                      | Confirmed semantics                                                         | Why it matters                                           |
| ----------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------- |
| `db()` before `connect()`     | No-arg `db()` falls back to `"test"` until `parsedUrl` exists               | Connect first if you want URL-path DB fallback           |
| `authSource` handling         | Only URI query string is read in `MongoClient.connect()`                    | `options.authSource` does not configure this path        |
| pool size `0`                 | Treated as unset, then clamped to at least `1`                              | Zero-sized pool is not representable here                |
| repeated `connect()`          | Creates a new pool and overwrites `s.pool`                                  | Treat `connect()` as startup, not as idempotent refresh  |
| `close()`                     | Closes the pool but does not null `s.pool` or unwind ORM globals            | A closed client instance still carries old shared wiring |
| partial credentials           | No `auth` object forwarded unless both username and password are truthy     | Half-configured URLs silently skip auth forwarding       |
| `startAfter` in watch options | Accepted only as a way to seed `resumeToken`; emitted back as `resumeAfter` | Important when matching exact command shape expectations |

#### **8.1 Why `connect()` should usually be called once per client instance**

There is no `already connected` guard in `connect()`. The method always reparses the URL, creates a new `ConnectionPool`, attaches listeners, awaits `pool.connect()`, and rewires `Model` and `Mongo`. That is a strong sign that the intended lifecycle is “construct once, connect once, reuse, then close.”

#### **8.2 Why explicit URL paths are better than relying on `"test"`**

The default database name affects more than `client.db()`. It also affects:

* the global `Model` default DB
* the global `Mongo` default DB
* model collection resolution through `client.db(dbName).collection(colName)`

If you omit the path, `"test"` becomes the effective fallback across those layers. 

---

### **9. Summary**

`MongoClient` configuration in RawMongo is intentionally small but operationally important. The real knobs are the URL, a few constructor options, the pool normalizer beneath them, and a handful of operation-level options for sessions and change streams. The most important facts to remember are:

* URI values win over constructor fallbacks where the code reads both
* `authSource` must come from the URL in this module
* pool minimum size is effectively never below `1`
* `connect()` also rewires shared `Model` and `Mongo` state
* cluster watch is an admin-scoped configuration path, not just a convenience helper

The next chapter should move from configuration semantics into practical usage patterns and production recipes built on top of those rules.



---
title: Bootstrap
description: CHAPTER 12 — Bootstrap, Dependency Injection & Database/Bucket Scoping
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/bootstrap
category: Bootstrap
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter explains **how you actually obtain a `GridFSBucket` instance in a real RawMongo application**, which defaults are applied along the way, and where the important scoping boundaries really are. This is the chapter to read when you are deciding between:

* manual construction from `MongoClient`
* framework/provider-managed access
* one database vs many databases
* one bucket name vs many bucket names
* default `fs` vs explicit bucket naming

It also covers one subtle but important integration hazard: **calling `client.db()` before `client.connect()` is not the same as calling it after connection**, because the client’s parsed URL state is only populated during `connect()`.

---

### **1. The Real Construction Paths Exposed by the Source**

`GridFSBucket` is a public export from RawMongo’s main entrypoint, but unlike `Model` and `Mongo`, it is **not** globally auto-wired by a static setter on connection. It is still a manual class that you instantiate against a `Db` instance.

#### **1.1 Public access paths that are actually present**

| Access path                                         | Exists in source? | What it gives you                           |
| --------------------------------------------------- | ----------------- | ------------------------------------------- |
| `import { GridFSBucket } from '#rawmongo'`          | ✅ Yes             | The class itself                            |
| `new GridFSBucket(client.db(...), options)`         | ✅ Yes             | Manual bucket construction                  |
| `new GridFSBucket(db, options)`                     | ✅ Yes             | Direct bucket construction from any `Db`    |
| `manager.gridfs(dbName?)` in `MongoServiceProvider` | ✅ Yes             | Provider-managed bucket access              |
| container binding `'mongo.gridfs'`                  | ✅ Yes             | Provider-registered default bucket accessor |
| container binding `'GridFSBucket'`                  | ✅ Yes             | The class, not a configured instance        |

#### **1.2 Access paths that do *not* exist**

| Expected helper                                         | Exists? | Meaning                                                       |
| ------------------------------------------------------- | ------- | ------------------------------------------------------------- |
| `db.gridfs()`                                           | ❌ No    | `Db` has `collection(...)`, not a bucket factory              |
| `db.bucket()`                                           | ❌ No    | No built-in `Db` shortcut for `GridFSBucket`                  |
| `Mongo.gridfs(...)`                                     | ❌ No    | `Mongo` is a collection factory, not a bucket factory         |
| `Model` integration for files                           | ❌ No    | There is no model-layer GridFS wrapper in the supplied source |
| `GridFSBucket.setClient(...)` or global bucket registry | ❌ No    | Bucket creation remains explicit                              |

> **Note**
> This is intentional in the code as provided: `MongoClient.connect()` auto-wires `Model` and `Mongo`, but not `GridFSBucket`.

---

### **2. The Core Scoping Model**

A bucket is scoped by **two independent choices**:

1. the `Db` instance you pass in
2. the `bucketName` you configure on construction

That yields the real physical storage namespace.

#### **2.1 Scoping formula**

```text picker picker
MongoClient
   ↓
Db(databaseName)
   ↓
GridFSBucket(db, { bucketName })
   ↓
<databaseName>.<bucketName>.files
<databaseName>.<bucketName>.chunks
```

#### **2.2 Practical example matrix**

| Database   | Bucket name | Physical collections                                                                                           |
| ---------- | ----------- | -------------------------------------------------------------------------------------------------------------- |
| `app`      | `fs`        | `app.fs.files`, `app.fs.chunks` conceptually; in Mongo terms, DB=`app`, collections=`fs.files` and `fs.chunks` |
| `app`      | `uploads`   | DB=`app`, collections=`uploads.files`, `uploads.chunks`                                                        |
| `archive`  | `uploads`   | DB=`archive`, collections=`uploads.files`, `uploads.chunks`                                                    |
| `tenant_a` | `avatars`   | DB=`tenant_a`, collections=`avatars.files`, `avatars.chunks`                                                   |

#### **2.3 What changes physical location**

| Change                      | Changes physical storage target? | Why                                         |
| --------------------------- | -------------------------------- | ------------------------------------------- |
| Different `Db` instance     | Yes                              | Different database namespace                |
| Different `bucketName`      | Yes                              | Different collection-name prefix            |
| Different `MongoClient` URL | Usually yes                      | Changes server and default DB context       |
| Renaming `filename`         | No                               | Only file metadata changes                  |
| Changing file `_id`         | No bucket relocation             | Changes file identity, not bucket placement |

> **Tip**
> Think of `Db` as the database boundary and `bucketName` as the collection-prefix boundary.

---

### **3. Manual Construction from `MongoClient`**

This is the most explicit and most flexible pattern.

#### **3.1 Safe manual pattern**

```js picker
import { MongoClient, GridFSBucket } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db(); // resolves to "app" after connect()

const bucket = new GridFSBucket(db, {
  bucketName: "uploads",
  chunkSize: 255 * 1024
});
```

#### **3.2 Why this is the safest default**

You choose all three important things directly:

* the client
* the database
* the bucket options

That makes this pattern the best choice when you need:

* non-default bucket names
* non-default chunk size
* alternate database selection
* multiple buckets in one app
* predictable bootstrap behavior

---

### **4. The `client.db()` Before-Connect Trap**

This is one of the most important integration subtleties in the supplied source.

#### **4.1 What the code does**

`MongoClient.db(dbName)` chooses the database name like this:

* if you pass `dbName`, it uses that
* otherwise it tries to read the parsed URL path from `this.s.parsedUrl`
* if that is not available, it falls back to `"test"`

But `this.s.parsedUrl` is only populated inside `connect()`.

#### **4.2 Consequence**

If you do this **before** calling `connect()`:

```js picker
const client = new MongoClient("mongodb://127.0.0.1:27017/app");
const bucket = new GridFSBucket(client.db(), { bucketName: "uploads" });
await client.connect();
```

the bucket is constructed against a `Db` that was already created with database name `"test"`, not `"app"`.

#### **4.3 Why this happens**

At the time `client.db()` runs:

* `client.s.parsedUrl` is still `null`
* no explicit `dbName` was passed
* the method falls back to `"test"`

The later `connect()` call does not retroactively rewrite the already-created `Db` or `GridFSBucket`.

> **Warning**
> `new GridFSBucket(client.db())` **before** `await client.connect()` can silently bind you to the `test` database.

#### **4.4 Safe alternatives**

##### **Alternative A — connect first, then call `db()`**

```js picker
const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const bucket = new GridFSBucket(client.db(), { bucketName: "uploads" });
```

##### **Alternative B — pass the database name explicitly**

```js picker
const client = new MongoClient("mongodb://127.0.0.1:27017/app");
const bucket = new GridFSBucket(client.db("app"), { bucketName: "uploads" });
await client.connect();
```

#### **4.5 Decision rule**

| Pattern                               | Safe?    | Why                         |
| ------------------------------------- | -------- | --------------------------- |
| `client.db()` after `connect()`       | ✅ Yes    | Parsed URL is available     |
| `client.db("app")` before `connect()` | ✅ Yes    | Explicit database name wins |
| `client.db()` before `connect()`      | ⚠️ Risky | Falls back to `"test"`      |

> **Tip**
> If you construct buckets before connecting, always pass the database name explicitly.

---

### **5. How the Service Provider Integrates `GridFSBucket`**

The adjacent `MongoServiceProvider` adds a second access pattern through `RawMongoManager`.

#### **5.1 What the manager exposes**

`RawMongoManager` has:

* `client()`
* `db(dbName)`
* `admin(dbName)`
* `schema(dbName)`
* `migrator(dbName)`
* `gridfs(dbName)`

The bucket-specific method is:

```js picker
gridfs(dbName) {
  if (dbName) return new GridFSBucket(this.db(dbName));
  if (!this._gridfs) this._gridfs = new GridFSBucket(this.db());
  return this._gridfs;
}
```

#### **5.2 What that means**

| Call                                    | Behavior                                   |
| --------------------------------------- | ------------------------------------------ |
| `manager.gridfs()`                      | Returns a cached default bucket instance   |
| `manager.gridfs("archive")`             | Returns a new bucket for that DB each time |
| `manager.gridfs()` with no prior bucket | Constructs `new GridFSBucket(this.db())`   |
| `manager.gridfs(dbName)`                | Does **not** forward bucket options        |

#### **5.3 Important provider caveat**

The manager’s `gridfs(dbName)` helper does **not** accept:

* `bucketName`
* `chunkSize`

So provider-managed `gridfs()` access always uses the bucket constructor defaults:

* `bucketName = "fs"`
* `chunkSize = 255 * 1024`

> **Warning**
> `manager.gridfs()` is a convenience for the default `fs` bucket, not a general named-bucket factory.

#### **5.4 Why the provider avoids the `client.db()` pre-connect trap**

The manager builds the default database through:

```js picker
this._client.db(this.settings.database)
```

That passes the database name explicitly. So the provider path does **not** depend on `MongoClient.connect()` having already parsed the URL in order to choose the right default database.

That is a meaningful difference between:

* ad hoc `client.db()` calls with no explicit name
* provider-managed `manager.db()` with configured database name

---

### **6. Dependency Injection Bindings Registered by the Provider**

The provider registers two bucket-related bindings with different meanings.

#### **6.1 Binding table**

| Binding name     | What it resolves to       | When to use it                                         |
| ---------------- | ------------------------- | ------------------------------------------------------ |
| `'mongo.gridfs'` | `manager.gridfs()` result | Default provider-managed bucket instance               |
| `'GridFSBucket'` | the `GridFSBucket` class  | When you want the class itself for manual construction |

#### **6.2 Operational difference**

##### **`'mongo.gridfs'`**

This is the provider’s convenient default bucket access path.

Characteristics:

* no bucket options are passed
* default bucket only
* default database path only
* good for quick access to the default `fs` bucket

##### **`'GridFSBucket'`**

This resolves to the class itself, not a configured bucket instance.

Characteristics:

* you still must construct it yourself
* you still must provide a `Db`
* you can choose custom `bucketName`
* you can choose custom `chunkSize`

#### **6.3 Example of using the manager directly**

```js picker
const manager = app.resolve("mongo");

await manager.connect();

const defaultBucket = manager.gridfs();           // fs bucket on configured DB
const archiveBucket = manager.gridfs("archive");  // fs bucket on archive DB
```

#### **6.4 Example of using the class binding for a custom bucket**

```js picker
const manager = app.resolve("mongo");
const GridFSBucket = app.resolve("GridFSBucket");

await manager.connect();

const uploads = new GridFSBucket(manager.db(), {
  bucketName: "uploads",
  chunkSize: 1024 * 1024
});
```

> **Tip**
> Use `'mongo.gridfs'` only when you truly want the provider’s default `fs` bucket. Use `'GridFSBucket'` plus `manager.db()` for anything custom.

---

### **7. Bucket Caching and Lifetime in the Provider**

The provider’s manager caches some resources and recreates them only when needed.

#### **7.1 Cached vs non-cached behavior**

| Manager method              | Cached? | Notes                                  |
| --------------------------- | ------- | -------------------------------------- |
| `db()` with no `dbName`     | Yes     | stored in `_db`                        |
| `db("name")`                | No      | returns a new `Db` each call           |
| `gridfs()` with no `dbName` | Yes     | stored in `_gridfs`                    |
| `gridfs("name")`            | No      | returns a new `GridFSBucket` each call |

#### **7.2 Practical consequences**

##### **Default bucket**

`manager.gridfs()` behaves like a manager-owned singleton for the configured database and default bucket options.

##### **Alternate databases**

`manager.gridfs("archive")` is a factory-style helper, not a cached singleton.

##### **After `manager.close()`**

The manager resets:

* `_db`
* `_admin`
* `_schema`
* `_migrator`
* `_gridfs`

That means re-resolving through the manager after close/reopen gives you fresh manager-owned instances.

> **Note**
> If your application uses the manager as the source of truth, reacquire bucket instances from the manager after a managed close/reconnect cycle rather than assuming an older manager-owned reference remains your canonical one.

---

### **8. What is *Not* Auto-Wired for `GridFSBucket`**

This is a useful contrast with adjacent RawMongo modules.

#### **8.1 What `MongoClient.connect()` auto-wires**

On connect, the client automatically links:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* `Model._dbName = defaultDb`
* `Mongo.setDbName(defaultDb)`

#### **8.2 What it does *not* auto-wire**

There is no corresponding code for:

* `GridFSBucket.setClient(...)`
* a global default bucket registry
* automatic bucket creation for the URL database
* automatic provider registration unless `MongoServiceProvider` is used

#### **8.3 Meaning**

`GridFSBucket` stays explicit even in an app where:

* `Model` is globally ready
* `Mongo` is globally ready
* the client is already connected

You still construct or resolve the bucket separately.

> **Warning**
> Do not assume “the driver is connected” means “a bucket instance already exists somewhere.” The bucket layer is opt-in.

---

### **9. Choosing a Scoping Strategy**

The source gives you two orthogonal namespace controls:

* database name
* bucket name

That creates several valid deployment patterns.

#### **9.1 Common scoping patterns**

| Pattern                     | Example                                          | Why it works                                  |
| --------------------------- | ------------------------------------------------ | --------------------------------------------- |
| One DB, many bucket names   | `app/uploads`, `app/avatars`, `app/archive`      | `bucketName` changes collection prefixes      |
| Many DBs, same bucket name  | `tenant_a/fs`, `tenant_b/fs`                     | database name isolates tenants/environments   |
| Many DBs, many bucket names | `tenant_a/uploads`, `tenant_b/avatars`           | both dimensions are available                 |
| Separate archive DB         | `app/uploads` live, `archive/uploads` historical | `Db` boundary is independent of bucket naming |

#### **9.2 Decision guide**

| Requirement                                        | Prefer database split | Prefer bucket-name split              |
| -------------------------------------------------- | --------------------- | ------------------------------------- |
| Strong tenant/environment separation               | Yes                   | Possible, but weaker organizationally |
| Multiple file categories in one app DB             | Not necessary         | Yes                                   |
| Separate operational lifecycle or retention domain | Often yes             | Sometimes                             |
| Simple app-level categorization                    | No                    | Yes                                   |

#### **9.3 What the bucket itself does not care about**

The bucket implementation treats both strategies the same way:

* it only sees a `Db`
* it only sees `bucketName`
* it derives collection names from `bucketName`
* it delegates all database scoping to the provided `Db`

---

### **10. Safe Factory Patterns**

When you need more than one named bucket, a small factory is clearer than scattering constructor calls everywhere.

#### **10.1 Simple bucket factory**

```js picker
import { GridFSBucket } from "#rawmongo";

export function makeBucket(db, name, chunkSize = 255 * 1024) {
  return new GridFSBucket(db, {
    bucketName: name,
    chunkSize
  });
}
```

#### **10.2 App-level service factory using the provider**

```js picker
export function registerBuckets(app) {
  app.singleton("mongo.gridfs.uploads", () => {
    const manager = app.resolve("mongo");
    return new GridFSBucket(manager.db(), {
      bucketName: "uploads",
      chunkSize: 255 * 1024
    });
  });

  app.singleton("mongo.gridfs.avatars", () => {
    const manager = app.resolve("mongo");
    return new GridFSBucket(manager.db(), {
      bucketName: "avatars",
      chunkSize: 128 * 1024
    });
  });
}
```

#### **10.3 Why this is better than overloading `manager.gridfs()`**

The provider’s built-in `gridfs()` helper is intentionally simple. A custom factory makes your real choices explicit:

* which DB
* which bucket name
* which chunk size
* whether the instance is cached or recreated

> **Tip**
> Treat `manager.gridfs()` as the provider’s “default bucket convenience,” not as your only bucket-construction API.

---

### **11. Anti-Patterns**

#### **11.1 Integration anti-pattern matrix**

| Anti-pattern                                                    | Why it is wrong                            | Safer pattern                                                |
| --------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------ |
| `new GridFSBucket(client.db())` before `await client.connect()` | can bind to `"test"` instead of the URL DB | connect first, or pass explicit DB name                      |
| Assuming `manager.gridfs()` accepts custom options              | it forwards only `dbName`                  | construct `new GridFSBucket(manager.db(), options)` yourself |
| Using `'mongo.gridfs'` for multiple named buckets               | it is the provider’s default bucket path   | register your own bucket factories                           |
| Mutating `bucket.bucketName` after construction                 | collection handles are already bound       | create a new bucket instance                                 |
| Assuming `Model`/`Mongo` auto-wiring includes buckets           | it does not                                | resolve or construct buckets explicitly                      |

#### **11.2 The most important one**

> **Warning**
> The single easiest way to bind a bucket to the wrong database is to rely on `client.db()` with no explicit name **before** the client has connected.

---

### **12. Summary**

`GridFSBucket` integration in RawMongo is deliberately explicit:

* the class is publicly exported
* manual construction from `Db` is the primary and most flexible path
* the provider adds a convenience `gridfs()` helper, but only for the default `fs` bucket shape
* `MongoClient.connect()` auto-wires `Model` and `Mongo`, but not `GridFSBucket`
* database scoping comes from `Db`
* collection-prefix scoping comes from `bucketName`

The key operational rule is simple:

> **Use `client.db()` only after `connect()`, unless you pass the database name explicitly.**

That one rule, combined with explicit bucket factories for non-default buckets, keeps bootstrap behavior predictable and prevents subtle misbinding to the wrong database.

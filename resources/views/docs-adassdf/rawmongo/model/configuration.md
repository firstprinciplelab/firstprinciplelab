---
title: Runtime Configuration
description: CHAPTER 16 — Runtime Configuration, Multi-Database Boundaries, and Deployment Playbooks
section: rawmongo-model
docPath: rawmongo/model
category: Runtime Configuration
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents how `Model` should be configured in a real application runtime. The important point is that `model.js` does not own connections, pools, or process shutdown. It stores enough shared state to resolve collections, create model-aware query builders, apply optional cache engines, and support polymorphic lookup. The actual connection lifecycle belongs to `MongoClient`; the actual command lifecycle belongs to `Collection` and the lower driver stack.

### **1. Runtime Configuration Mental Model**

`Model` has a small configuration surface:

```text picker
MongoClient.connect()
        │
        ├─ Model.setClient(client)
        ├─ Model._dbName = default database from URI path
        │
        └─ app code may configure:
             ├─ Model.setCache(cache)
             ├─ Subclass.setCache(cache)
             ├─ Model.register(ModelClass)
             ├─ Model.registerAs(alias, ModelClass)
             └─ Subclass.collectionName
```

`Model` itself never opens sockets. It only stores references and resolves a collection when a method needs one.

#### **Configuration responsibilities**

| Responsibility              | Owner                                      | Notes                                              |
| --------------------------- | ------------------------------------------ | -------------------------------------------------- |
| socket pool creation        | `MongoClient.connect()` / `ConnectionPool` | outside `model.js`                                 |
| default ORM client wiring   | `MongoClient.connect()`                    | calls `Model.setClient(this)`                      |
| default database selection  | `MongoClient.connect()`                    | writes URI path database to `Model._dbName`        |
| collection naming           | model subclass                             | `collectionName` getter                            |
| model query cache injection | `Model.setCache()` / `Subclass.setCache()` | only affects new builders                          |
| polymorphic class mapping   | `Model.register()` / `registerAs()`        | used by `morphTo()`                                |
| collection handle reuse     | `Model._collection()`                      | internal cache keyed by epoch/client/db/collection |
| shutdown                    | `MongoClient.close()`                      | `Model` has no close method                        |

> **Note**
> `Model` is a runtime coordination layer. It should be configured during application boot, then used through subclasses.

---

### **2. Configuration API Reference**

#### **2.1 Public configuration methods**

| API           | Signature                                                | Purpose                                             | Returns              | Stable?  |
| ------------- | -------------------------------------------------------- | --------------------------------------------------- | -------------------- | -------- |
| `setClient`   | `Model.setClient(client)` / `Subclass.setClient(client)` | set the active client for collection resolution     | `void`               | ✅ Public |
| `setCache`    | `Model.setCache(cache)` / `Subclass.setCache(cache)`     | set the cache engine passed into `QueryBuilder`     | `void`               | ✅ Public |
| `register`    | `Model.register(modelClass, name?)`                      | register a model class for polymorphic resolution   | `modelClass`         | ✅ Public |
| `registerAs`  | `Model.registerAs(name, modelClass)`                     | register a model class under an explicit morph type | `modelClass`         | ✅ Public |
| `resolve`     | `Model.resolve(name)`                                    | read the polymorphic registry                       | `ModelClass \| null` | ✅ Public |
| `clearCaches` | `Subclass.clearCaches(options = {})`                     | clear model-level caches                            | `void`               | ✅ Public |
| `native`      | `Subclass.native()`                                      | return the resolved RawMongo `Collection`           | `Collection`         | ✅ Public |

#### **2.2 Subclass configuration hooks**

| Hook                          | Default                         | Used by                               | Notes                                                      |
| ----------------------------- | ------------------------------- | ------------------------------------- | ---------------------------------------------------------- |
| `static get collectionName()` | `this.name.toLowerCase() + "s"` | `_collection()`                       | safest stable collection mapping hook                      |
| `static get schema()`         | `null`                          | instance `validate()`                 | controls validation/defaults on instance `save()`          |
| `static hidden`               | absent → empty array            | `toJSON()`                            | output-only redaction                                      |
| `static appends`              | absent → empty array            | `toJSON()`                            | output-only computed fields                                |
| `static get defaults()`       | `null`                          | not consumed by `save()` / `create()` | public-looking but inert in this module’s persistence path |

#### **2.3 Internal configuration state**

| State                                | Purpose                                  | Public?                                      |
| ------------------------------------ | ---------------------------------------- | -------------------------------------------- |
| `Model._client` / subclass `_client` | active client reference                  | internal but affected by `setClient()`       |
| `Model._cache` / subclass `_cache`   | cache engine reference                   | internal but affected by `setCache()`        |
| `Model._dbName` / subclass `_dbName` | database name read by `_resolveDbName()` | ⚠️ internal, no public setter in `model.js`  |
| `Model._clientEpoch`                 | cache invalidation counter               | internal                                     |
| `Model._registry`                    | polymorphic registry                     | internal map; use `register()` / `resolve()` |
| `Model._dynamicMorphModels`          | fallback morph class cache               | internal                                     |
| symbol-backed collection cache       | cached resolved collection handle        | internal                                     |
| symbol-backed accessor cache         | cached accessor/mutator metadata         | internal                                     |

> **Warning**
> `_dbName` is read by the module, but `model.js` does not expose a stable public setter for it. Normal applications should let `MongoClient.connect()` set the default database from the connection URI.

---

### **3. Boot Patterns**

#### **3.1 Standard single-database application boot**

This is the normal path.

```js picker
import { MongoClient, Model } from "#rawmongo";

class User extends Model {}
class Post extends Model {}
class Comment extends Model {}

await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

Model.register(User);
Model.register(Post);
Model.register(Comment);
```

##### **What happens**

`MongoClient.connect()`:

1. parses the URI
2. opens the connection pool
3. calls `Model.setClient(this)`
4. calls `Mongo.setClient(this)`
5. derives the default database from the URI path
6. writes that database into `Model._dbName`
7. writes the same database into `Mongo`

After that, `User.query()`, `User.create()`, `User.native()`, and `Mongo.collection(...)` can all resolve the same connected runtime.

> **Tip**
> Put polymorphic registration near connection boot. That makes `morphTo()` deterministic before any model instances are created.

---

#### **3.2 Boot with a cache engine**

```js picker
await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

Model.setCache(cache);

const admins = await User
  .where("role", "admin")
  .cache(60)
  .get();
```

##### **What `setCache()` does**

`setCache()` only stores a cache engine. It does not cache anything by itself.

Actual query caching requires:

```js picker
.query().cache(seconds)
```

or:

```js picker
.where(...).cache(seconds)
```

The builder expects the cache object to provide:

```js picker
cache.getOrFetch(key, fetchFn, ttlSeconds)
```

> **Warning**
> Calling `Model.setCache(cache)` globally means every model builder can receive that cache engine. Caching still only happens when `.cache(seconds)` is used on a builder.

---

#### **3.3 Per-model cache override**

```js picker
Model.setCache(globalCache);

Report.setCache(reportCache);

const reports = await Report
  .where("status", "ready")
  .cache(120)
  .get();
```

`Report.query()` receives `reportCache`, while other model classes can continue using the global cache.

##### **Important detail**

`_cacheEngine()` uses:

```js picker
this._cache || Model._cache
```

That means a falsy subclass cache falls back to the global cache. Do not rely on `Subclass.setCache(null)` as a strong “disable global cache for this subclass” mechanism. The safest disable pattern is simply not using `.cache(seconds)` on queries that should not be cached.

---

#### **3.4 Manual client wiring**

Manual wiring is useful when the client is created outside the normal boot path.

```js picker
const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

Model.setClient(client);
```

In normal RawMongo usage, this is redundant because `connect()` already does it. It is still a valid public API when integrating with custom boot systems.

> **Warning**
> Manual `Model.setClient(client)` does not set a public database-name option in `model.js`. If no database name is available through `Model._dbName`, `client.db(undefined)` falls back to the URI database name or `"test"` through `MongoClient.db()`.

---

### **4. Multi-Database Boundaries**

`Model` can technically resolve different database names because `_collection()` includes `dbName` in its cache identity. The stable public surface, however, is intentionally limited.

#### **4.1 Confirmed collection cache identity**

`_collection()` reuses a cached collection only when all of these match:

| Identity piece       | Meaning                       |
| -------------------- | ----------------------------- |
| `Model._clientEpoch` | active client generation      |
| client object        | resolved client reference     |
| db name              | value from `_resolveDbName()` |
| collection name      | value from `collectionName`   |

That means changing the client, database name, or collection name causes a fresh collection resolution.

#### **4.2 Recommended multi-database strategies**

| Scenario                           | Recommended approach                                                                         |
| ---------------------------------- | -------------------------------------------------------------------------------------------- |
| one app database                   | use URI path database and standard `connect()`                                               |
| operational collections in same DB | use `Mongo.table(...)` or `Mongo.collection(...)`                                            |
| custom collection names            | override `collectionName`                                                                    |
| separate app/database contexts     | use separate process/runtime, separate cache engines, or carefully isolated model subclasses |
| test suites switching clients      | call `Model.setClient(newClient)` or reconnect normally, then clear/re-register as needed    |

#### **4.3 Internal `_dbName` usage**

Some advanced code may be tempted to do this:

```js picker
class ArchiveUser extends User {}
ArchiveUser._dbName = "archive";
```

The current implementation can read subclass `_dbName`, but this is not a formal public hook in `model.js`.

> **Warning**
> Treat direct `_dbName` assignment as an internal integration technique, not a stable documented API. If you use it, isolate it in one boot module and add regression tests around collection resolution.

---

### **5. Cache Boundaries in Multi-Database Deployments**

`QueryBuilder` cache keys are based on query state and collection name, not on the database name.

The generated key is derived from:

```js picker
{
  col: collection.collectionName,
  filter,
  opts,
  pipe,
}
```

#### **5.1 Collision scenario**

Two model classes can collide in a shared cache engine if they use:

* the same collection name
* the same filter
* the same options
* the same pipeline
* different databases
* the same cache engine

#### **5.2 Safer cache patterns**

##### **Separate cache engines**

```js picker
PrimaryUser.setCache(primaryCache);
ArchiveUser.setCache(archiveCache);
```

##### **External namespace wrapping**

```js picker
function namespacedCache(namespace, cache) {
  return {
    getOrFetch(key, fn, ttl) {
      return cache.getOrFetch(`${namespace}:${key}`, fn, ttl);
    },
  };
}

PrimaryUser.setCache(namespacedCache("primary", cache));
ArchiveUser.setCache(namespacedCache("archive", cache));
```

> **Warning**
> RawMongo does not add the database name to model query cache keys. Add namespacing yourself when one cache backend serves multiple databases.

---

### **6. Deployment Lifecycle**

#### **6.1 Startup order**

A safe startup sequence is:

```text picker
1. import model classes
2. connect MongoClient
3. configure cache engine, if used
4. register polymorphic model classes
5. start application routes/jobs/workers
```

Example:

```js picker
await new MongoClient(process.env.MONGO_URL).connect();

Model.setCache(cache);

Model.register(User);
Model.register(Post);
Model.register(Comment);
```

#### **6.2 Shutdown**

`Model` has no shutdown method.

Close the client:

```js picker
await client.close();
```

##### **Important runtime behavior**

Closing the client does not automatically clear `Model._client`, subclass `_client`, collection caches, cache engines, or morph registries. The model layer may still hold references to a client object whose pool has been closed.

A safe shutdown policy is:

* stop accepting new application work
* close change streams and cursors owned by the application
* close the `MongoClient`
* discard the runtime process or reinitialize explicitly before reuse

> **Warning**
> Do not expect `client.close()` to reset the ORM’s static state. It closes the underlying client/pool, not the `Model` registry or cache structures.

#### **6.3 Reconnect / client swap**

When you call:

```js picker
Model.setClient(newClient);
```

the global client epoch increments. Existing collection-handle caches are invalidated lazily the next time `_collection()` runs.

##### **What this updates**

* future model collection resolution
* future `query()` builders
* future static proxy calls

##### **What this does not update**

* already-created model instances’ `_doc`
* already-created query builders
* already-created raw cursors
* already-created change streams
* existing cache entries inside an external cache engine

> **Tip**
> Treat query builders, cursors, and change streams as tied to the client/collection context that created them. Rebuild them after reconnecting.

---

### **7. Hot Reload and Test Reset Playbooks**

`Model` stores static state. That matters in hot reload, test suites, and local development.

#### **7.1 Reset one subclass’s caches**

```js picker
User.clearCaches();
```

This clears:

* the subclass collection-handle cache
* the subclass accessor/mutator metadata cache

It does not clear the global morph registry.

#### **7.2 Reset global morph state**

```js picker
Model.clearCaches({ global: true });

Model.register(User);
Model.register(Post);
Model.register(Comment);
```

`global: true` clears:

* `Model._registry`
* `Model._dynamicMorphModels`

##### **Important caveat**

It does not reset the symbol-backed “already registered” sentinel stored on model classes. Previously auto-registered classes may not repopulate the registry automatically after a global clear. Explicit re-registration is the reliable reset path.

#### **7.3 Reset after dynamic accessor changes**

```js picker
User.prototype.getDisplayNameAttribute = function () {
  return this._doc.display_name ?? this._doc.email;
};

User.clearCaches();
```

Accessor/mutator lookup metadata is cached per subclass and key. Clear the subclass cache after patching methods dynamically.

---

### **8. Runtime Safety Checklist**

Use this checklist when deploying a service that uses `Model`.

| Check                                                         | Why it matters                                |
| ------------------------------------------------------------- | --------------------------------------------- |
| connect the client before model queries                       | `_resolveClient()` throws if no client exists |
| define explicit `collectionName` for non-trivial class names  | default naming is simple lowercase-plus-`s`   |
| register polymorphic models during boot                       | avoids fallback dynamic models                |
| keep cache engines namespaced in multi-db apps                | query cache key does not include db name      |
| avoid sharing builders across requests                        | `QueryBuilder` is mutable                     |
| do not rely on `save()` for `$unset` or diff writes           | update path sends broad `$set`                |
| close change streams explicitly                               | `watch()` returns a live stream object        |
| close the `MongoClient` on shutdown                           | `Model` does not own the connection pool      |
| re-register after `clearCaches({ global: true })`             | global morph registry is cleared              |
| do not pass request bodies directly to `fill()` or `create()` | no guarded/fillable protection exists         |
| avoid `dd()` in server runtime                                | builder debug halt exits the process          |

---

### **9. Operational Recipes**

#### **9.1 Standard server boot**

```js picker
import { MongoClient, Model } from "#rawmongo";

const client = await new MongoClient(process.env.MONGO_URL).connect();

Model.register(User);
Model.register(Post);
Model.register(Comment);

export { client };
```

#### **9.2 Boot with cache namespacing**

```js picker
function withNamespace(namespace, cache) {
  return {
    getOrFetch(key, fn, ttl) {
      return cache.getOrFetch(`${namespace}:${key}`, fn, ttl);
    },
  };
}

await new MongoClient(process.env.MONGO_URL).connect();

Model.setCache(withNamespace("app", cache));
```

#### **9.3 Model-specific cache**

```js picker
Report.setCache(reportCache);

const rows = await Report
  .where("ready", true)
  .cache(300)
  .get();
```

#### **9.4 Safe polymorphic setup**

```js picker
await new MongoClient(process.env.MONGO_URL).connect();

Model.register(User);
Model.register(Post);
Model.register(Video);
Model.register(Comment);
```

#### **9.5 Graceful shutdown**

```js picker
const stream = User.watch();

process.on("SIGTERM", async () => {
  await stream.close();
  await client.close();
  process.exit(0);
});
```

`Model` does not close the stream or client for you.

#### **9.6 Hot-reload reset**

```js picker
Model.clearCaches({ global: true });

Model.register(User);
Model.register(Post);
Model.register(Comment);
```

#### **9.7 Swapping clients in tests**

```js picker
const client = await new MongoClient(testUri).connect();

Model.setClient(client);
Model.clearCaches({ global: true });

Model.register(User);
```

#### **9.8 Avoiding cross-database cache collision**

```js picker
PrimaryUser.setCache(withNamespace("primary-db", cache));
ArchiveUser.setCache(withNamespace("archive-db", cache));
```

---

### **10. Troubleshooting Matrix**

| Symptom                                                  | Likely cause                                                 | How to confirm                               | Fix                                                      |
| -------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------- | -------------------------------------------------------- |
| `Database client not set. Call Model.setClient(client).` | model used before client wiring                              | inspect startup order                        | call `MongoClient.connect()` before model access         |
| model uses `"test"` unexpectedly                         | URI had no path database and no explicit db context          | inspect connection string path               | include `/databaseName` in the URI                       |
| cache returns data from another database                 | shared cache engine and identical collection/query key       | compare cache namespace and collection names | namespace cache keys externally                          |
| model still uses old client after reconnect              | old builders/cursors/streams were created before client swap | inspect object creation timing               | rebuild builders, cursors, and streams after reconnect   |
| polymorphic lookup returns fallback model                | model class was not registered                               | inspect `Model.resolve(type)`                | register target model classes during boot                |
| polymorphic lookup fails after test reset                | global registry was cleared                                  | inspect `Model.resolve(...)` after reset     | re-register models after `clearCaches({ global: true })` |
| accessor changes do not take effect                      | accessor metadata cache is stale                             | call `get()` before and after patch          | run `Subclass.clearCaches()`                             |
| `Subclass.setCache(null)` did not disable cache globally | `_cacheEngine()` falls back to `Model._cache`                | inspect global cache config                  | do not call `.cache()` for queries that should not cache |
| operations fail after `client.close()`                   | `Model` still references a closed client                     | inspect shutdown/reuse flow                  | create a fresh client runtime or rewire before reuse     |

---

### **11. Deployment Anti-Patterns**

| Anti-pattern                                                | Why it is unsafe                                  | Better pattern                                    |
| ----------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------- |
| using models before connecting                              | no client exists for `_collection()`              | connect first, then start app work                |
| relying on implicit polymorphic fallback in production      | fallback classes lack app-specific schema/helpers | explicit `Model.register(...)`                    |
| sharing one cache engine across databases with no namespace | cache keys do not include db name                 | namespace externally or use separate caches       |
| keeping old query builders after reconnect                  | builders hold old collection references           | rebuild builders after client swap                |
| keeping change streams open during shutdown                 | stream owns cursor resources                      | close streams before closing client               |
| using direct `_dbName` writes everywhere                    | internal, no public setter contract               | centralize any internal db binding in boot code   |
| expecting `client.close()` to clear model state             | close only affects client/pool                    | treat process/runtime as needing reinitialization |
| patching accessors without clearing caches                  | metadata lookup is cached                         | call `Subclass.clearCaches()`                     |

---

### **12. Compatibility Notes**

#### **12.1 Runtime**

`Model` should be treated as a Node/server-side module.

Confirmed runtime assumptions include:

* ES module syntax
* `#bson` import for `ObjectId`
* `QueryBuilder` dependency
* `Validator` dependency
* lower driver stack with `MongoClient`, `Db`, and `Collection`
* process-level behavior through builder debugging utilities such as `dd()`

#### **12.2 Browser usage**

Browser usage is not implied by this module. The surrounding stack uses Node-oriented features, sockets, pools, events, and process behavior.

#### **12.3 Long-running service usage**

`Model` is suitable for long-running services when configured once at boot and used consistently. The risk areas are static state and live handles:

* static client pointer
* static cache engine pointer
* static morph registry
* cached collection handles
* mutable query builders
* live cursors and change streams

Those are manageable as long as startup, shutdown, hot reload, and tests treat them explicitly.

---

### **13. Final Runtime Configuration Summary**

The stable deployment model is:

```text picker
connect client once
configure optional cache
register polymorphic targets
define model subclasses declaratively
create fresh query builders per operation
close streams and client during shutdown
```

`Model` is intentionally not a connection manager. It is a model-aware collection resolver and query factory with optional validation, serialization, relation helpers, and raw collection passthroughs. Keeping that boundary clear is what makes it safe in production.


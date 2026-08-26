---
title: Framework Integration
description: CHAPTER 11 — Framework Integration, Service Provider Audit & Boot Lifecycle
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Framework Integration
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Migrator` is exported directly from RawMongo’s package root, so the cleanest integration path is still “construct a `MongoClient`, connect it, then pass that client into `new Migrator(client)`.” RawNode’s `MongoServiceProvider` adds useful environment normalization, boot-time connection control, redacted settings exposure, and lifecycle cleanup, but the helper bindings around `Schema` and `Migrator` need careful handling because their constructor shapes do not fully line up with the class definitions shown in this codebase.   

### **1. Integration Surfaces Available Today**

#### **Top-level integration map**

| Surface                                                             | What you receive                    | Best use                                               | Alignment     |
| ------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------ | ------------- |
| `import { Migrator } from '#rawmongo'`                              | The `Migrator` class export         | Direct scripts, deployment jobs, explicit construction | ✅ Aligned     |
| `new MongoClient(url)` + `await connect()` + `new Migrator(client)` | Fully explicit driver + runner flow | Most predictable production usage                      | ✅ Aligned     |
| `app.resolve('mongo')`                                              | `RawMongoManager`                   | Provider-managed app lifecycle                         | ✅ Aligned     |
| `app.resolve('mongo.settings')`                                     | Redacted settings view              | Safe diagnostics and boot logging                      | ✅ Aligned     |
| `app.resolve('mongo.migrator')`                                     | Provider-built migrator helper      | Convenience binding                                    | ⚠️ Needs care |
| `app.resolve('mongo.schema')`                                       | Provider-built schema helper        | Convenience binding                                    | ⚠️ Needs care |
| `app.resolve('Migrator')`                                           | The `Migrator` class itself         | Class access through the container                     | ✅ Aligned     |
| `app.resolve('Schema')`                                             | The `Schema` class itself           | Static schema API access through the container         | ✅ Aligned     |

RawMongo’s root `index.js` exports both `Schema` and `Migrator` from the migration/tooling layer, while `MongoServiceProvider.register()` also binds both classes into the container as class references. That distinction matters because the class bindings are aligned, while the helper-instance bindings are not always aligned with the class shapes shown in source.  

### **2. RawMongoServiceProvider Lifecycle**

#### **2.1 Register phase**

During `register()`, the provider normalizes settings, creates a `RawMongoManager`, binds that manager as `'mongo'`, adds a convenience `app.mongo()` helper if one is not already present, exposes `'mongo.settings'` with a redacted URL, and registers both legacy aliases and helper bindings such as `'mongo.admin'`, `'mongo.validator'`, `'mongo.schema'`, `'mongo.migrator'`, and `'mongo.gridfs'`. It also binds the RawMongo classes themselves, including `MongoClient`, `Schema`, `Migrator`, and `Mongo`. 

#### **2.2 Boot phase**

During `boot()`, the provider optionally wires a cache into `Model` if a cache service exists. Then it checks `settings.eagerConnect`. If eager connection is disabled, it logs that Mongo will connect lazily through `mongo.ready()` or `mongo.connect()` and returns without opening the pool. If eager connection is enabled, it calls `await manager.connect()` and logs a success message with the redacted URL, selected database, and pool range. On failure, it logs the error and only rethrows when `failFast` is enabled. 

#### **2.3 Teardown phase**

During `teardown()`, the provider resolves the `'mongo'` manager if it exists and calls `await manager.close()`. The manager then closes the client with a timeout wrapper and clears its cached `Db`, `Admin`, `Schema`, `Migrator`, and `GridFSBucket` handles.  

#### **Lifecycle summary**

| Phase        | What it does                                       | Migrator relevance                                                    |
| ------------ | -------------------------------------------------- | --------------------------------------------------------------------- |
| `register()` | Creates manager, binds classes and helper services | Determines how your app will obtain a migrator                        |
| `boot()`     | Optionally connects Mongo and wires cache          | Must complete, or be replaced with manual `connect()`, before `run()` |
| `teardown()` | Closes client and clears cached handles            | Prevents lingering pools after migration jobs                         |

> **Note**
> The provider is valuable for application lifecycle management even if you choose not to use its `mongo.migrator` helper directly.  

### **3. Settings Normalization and Precedence**

`MongoServiceProvider` does more than just read one URL string. It builds a normalized settings object by combining environment variables, config values, computed defaults, and URL-path overrides. The final settings object includes `url`, `redactedUrl`, `database`, `host`, `port`, `authSource`, pool sizes, TLS, eager/lazy connect behavior, timeout values, and `failFast`. 

#### **3.1 Effective precedence**

| Setting          | Resolution order                                                                                                                           | Default                                 |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| URL              | `MONGO_URL` → `MONGO_URI` → `MONGODB_URI` → `MONGODB_URL` → `DB_URI` → `DATABASE_URL` → `conf.url` / `conf.uri` / connection-string config | Derived from host/port if absent        |
| Host             | `MONGO_HOST` → `MONGODB_HOST` → `DB_HOST` → config                                                                                         | `127.0.0.1`                             |
| Port             | `MONGO_PORT` → `MONGODB_PORT` → `DB_PORT` → config                                                                                         | `27017`                                 |
| Database         | `MONGO_DATABASE` → `MONGODB_DATABASE` → `DB_NAME` → `conf.database` / `conf.db`                                                            | `rawnode`                               |
| Auth source      | env → `conf.authSource` / `conf.auth_source`                                                                                               | `admin`                                 |
| Min pool size    | env → config                                                                                                                               | `1`                                     |
| Max pool size    | env → config                                                                                                                               | `10`, then normalized so `max >= min`   |
| TLS              | env → config                                                                                                                               | `false`                                 |
| Eager connect    | env → `conf.eagerConnect` / `conf.autoConnect`                                                                                             | `true`                                  |
| Ready timeout    | env → config                                                                                                                               | `15000` ms                              |
| Shutdown timeout | env → config                                                                                                                               | `5000` ms                               |
| Fail fast        | env → config                                                                                                                               | `true` in production, otherwise `false` |

There is one especially important final step: if the normalized URL already includes a path component like `/billing`, that path becomes the effective `database` value in the returned settings object, even if an earlier default or config field suggested another database name. 

#### **3.2 Why this matters for `Migrator`**

`Migrator.run()` does not use `this.db`; it reads and writes the repository through `Mongo.table('migrations')`. The `Mongo` facade resolves its database name from `Mongo._dbName || Model._dbName || "test"`, and `MongoClient.connect()` sets those globals based on the parsed URL pathname. So, in provider-managed apps, the normalized URL path is not just cosmetic—it directly influences the database that `run()` will target.   

### **4. RawMongoManager Semantics**

`RawMongoManager` creates the `MongoClient` immediately in its constructor, but intentionally delays the actual network connection until `connect()` or `ready()` is called. It also caches several helper handles for reuse. 

#### **4.1 Manager API table**

| Method              | Returns                | Cache behavior              | Notes                                             |
| ------------------- | ---------------------- | --------------------------- | ------------------------------------------------- |
| `client()`          | `MongoClient`          | none                        | Always returns the underlying client              |
| `db(dbName?)`       | `Db`                   | caches default DB only      | Uses configured database when no name is provided |
| `admin(dbName?)`    | `Admin`                | caches default admin helper | Built from `Db`                                   |
| `schema(dbName?)`   | `Schema` instance      | caches default helper       | ⚠️ Class/helper shape mismatch                    |
| `migrator(dbName?)` | `Migrator` instance    | caches default helper       | ⚠️ Constructor/helper shape mismatch              |
| `gridfs(dbName?)`   | `GridFSBucket`         | caches default helper       | Built from `Db`; aligned                          |
| `connect()`         | `Promise<MongoClient>` | memoizes inflight connect   | Applies timeout wrapper                           |
| `ready()`           | `Promise<MongoClient>` | same as `connect()`         | Alias                                             |
| `close()`           | `Promise<void>`        | clears all cached helpers   | Applies timeout wrapper                           |

The aligned part of this design is straightforward: `client()`, `db()`, and `gridfs()` match the constructor shapes shown by `MongoClient`, `Db`, and `GridFSBucket`. `GridFSBucket` explicitly expects a `db` argument, so `new GridFSBucket(this.db())` is consistent with its constructor.  

### **5. The Two Important Helper-Binding Mismatches**

This is the most important section in this chapter.

#### **5.1 `manager.migrator()` is not aligned with `Migrator`’s constructor**

`RawMongoManager.migrator()` currently does this:

```js picker
new Migrator(this.db())
```

But the `Migrator` constructor immediately does this:

```js picker
this.db = client.db('test');
```

So the constructor expects a value with a `.db(name)` method. `RawMongoManager.db()` returns a `Db` instance, and the `Db` class shown here exposes methods such as `collection`, `createCollection`, `dropCollection`, `collections`, `command`, `admin`, `aggregate`, `getMongo`, and `getSiblingDB`, but not a `.db()` method on the `Db` instance itself. That makes the helper binding incompatible as written.    

#### **5.2 `manager.schema()` is not aligned with `Schema`’s public shape**

`RawMongoManager.schema()` currently does this:

```js picker
new Schema(this.db())
```

But the `Schema` API shown in `schema.js` is static-only: `Schema.create(...)`, `Schema.table(...)`, and `Schema.drop(...)`. There are no instance methods defined for the returned object to expose. That means the provider’s `'mongo.schema'` helper is not aligned with the static class API exported from RawMongo itself. The `'Schema'` class binding is fine; the `'mongo.schema'` helper instance is the part that needs caution.  

#### **5.3 Alignment matrix**

| Helper             | Provider implementation       | Class shape in source                        | Verdict         |
| ------------------ | ----------------------------- | -------------------------------------------- | --------------- |
| `'mongo.settings'` | Redacted settings object      | Matches provider intent                      | ✅               |
| `'mongo.gridfs'`   | `new GridFSBucket(this.db())` | `GridFSBucket(db, options)`                  | ✅               |
| `'mongo.schema'`   | `new Schema(this.db())`       | `Schema` exposes static methods only         | ⚠️              |
| `'mongo.migrator'` | `new Migrator(this.db())`     | `Migrator(client)` calls `client.db('test')` | ❌ / needs patch |

> **Warning**
> In this codebase, the safest way to obtain a runnable migrator inside a RawNode app is **not** `app.resolve('mongo.migrator')`. It is `new Migrator(app.resolve('mongo').client())` after the manager has connected.  

### **6. Why `connect()` Still Matters Even in Provider-Managed Apps**

Even if you already have a `RawMongoManager`, `Migrator.run()` still depends on the global `Mongo` facade. `Mongo.table(name)` resolves its client from `Mongo._client || Model._client`, and `MongoClient.connect()` is the method that calls `Model.setClient(this)`, `Mongo.setClient(this)`, and `Mongo.setDbName(defaultDb)`. That is the bridge between provider lifecycle and the actual repository reads/writes performed by `Migrator.run()`.   

So the real prerequisite chain is:

```text picker
manager.connect()
  -> MongoClient.connect()
      -> Model.setClient(this)
      -> Mongo.setClient(this)
      -> Mongo.setDbName(defaultDb)
          -> Migrator.run()
              -> Mongo.table('migrations')
```

Without that connect step, `run()` will not have the global `Mongo` wiring it expects.   

### **7. Safe Integration Patterns**

#### **7.1 Recommended RawNode application pattern**

```js picker
import path from 'node:path';
import { Migrator } from '#rawmongo';

const manager = app.resolve('mongo');
await manager.connect();

const migrator = new Migrator(manager.client());
migrator.migrationsPath = path.resolve('./database/migrations');

await migrator.run();
```

This pattern is safe because it uses the provider for settings normalization, pool creation, and connection lifecycle, but still constructs `Migrator` with the `MongoClient` shape the class actually expects. It also allows `MongoClient.connect()` to wire the global `Mongo` facade before `run()` calls `Mongo.table('migrations')`.   

#### **7.2 Safe lazy-connect pattern**

When `eagerConnect` is disabled, `boot()` logs that Mongo will connect lazily through `mongo.ready()` or `mongo.connect()`. In that mode, call one of those explicitly before you construct and run the migrator. 

```js picker
import { Migrator } from '#rawmongo';

const manager = app.resolve('mongo');
await manager.ready();

const migrator = new Migrator(manager.client());
await migrator.run();
```

#### **7.3 Corrected manager patch for application code**

If you want `manager.migrator()` itself to be safe, patch it to return a `Migrator` built from the client, not from the `Db`.

```js picker
migrator() {
  if (!this._migrator) this._migrator = new Migrator(this.client());
  return this._migrator;
}
```

That patch fixes the constructor mismatch, but remember one more detail: `run()` still uses the globally wired `Mongo` facade for its actual repository operations, so database selection still follows the connected client’s default DB name or whatever you have set on `Mongo.setDbName(...)`.   

#### **7.4 Corrected schema helper pattern**

Because `Schema` is static-only in the shown code, the cleaner helper binding is the class itself, not an instance:

```js picker
this.app.singleton('mongo.schema', () => Schema);
```

Then callers use:

```js picker
const Schema = app.resolve('mongo.schema');
await Schema.create('users', (table) => {
  table.index('email');
});
```

That matches the public API shape actually exported from RawMongo.  

### **8. Direct Client vs Provider-Managed Client**

#### **Decision table**

| Scenario                                          | Best pattern                                                               | Why                             |
| ------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------- |
| One-off deploy script                             | Direct `MongoClient` + `Migrator`                                          | Fewest moving parts             |
| RawNode app with provider, eager connect on       | `manager.connect()` or rely on boot, then `new Migrator(manager.client())` | Keeps app lifecycle centralized |
| RawNode app with provider, eager connect off      | `await manager.ready()`, then `new Migrator(manager.client())`             | Makes lazy startup explicit     |
| Need safe config diagnostics                      | Use `app.resolve('mongo.settings')`                                        | URL is redacted for display     |
| Need helper convenience without patching provider | Use class bindings (`Migrator`, `Schema`) plus `manager.client()`          | Avoids helper-shape mismatches  |

The direct-client path is still the reference implementation for this module, because `Migrator` itself only knows about a client-like object with `.db(name)`. The provider-managed path becomes equally safe once you let the provider manage the client lifecycle but still pass the actual client into `new Migrator(...)`.   

### **9. Environment Profiles**

#### **Practical configuration posture**

| Environment | Useful provider defaults                                        | Migration guidance                                          |
| ----------- | --------------------------------------------------------------- | ----------------------------------------------------------- |
| Development | `eagerConnect=true`, `failFast=false` is reasonable             | Run migrations manually at startup or through a dev command |
| Production  | `failFast=true` is the safer default, especially during deploys | Prefer a dedicated migration step before serving traffic    |
| Test / CI   | Small pools, disposable DBs, explicit `manager.connect()`       | Rebuild from scratch and assert a second no-op run          |

These profiles follow directly from the provider’s normalized defaults: eager connect defaults to true, pool sizes default to 1–10, and `failFast` defaults to true in production-like environments and false otherwise.  

### **10. Chapter Summary**

The important integration lesson is simple: RawMongo’s **class exports** are clean, but some RawNode **helper-instance bindings** are not perfectly aligned with those class shapes.

For `Migrator`, the safe rule is:

* let `MongoServiceProvider` normalize config, manage the client, and handle boot/teardown,
* but construct `Migrator` from `manager.client()` or from a direct `MongoClient`,
* and make sure `connect()` or `ready()` has run before `run()` so the global `Mongo` facade is wired correctly.    

That gives you the best of both layers: provider-managed application lifecycle and source-accurate `Migrator` behavior.



---
title: Reference Appendix
description: CHAPTER 12 — Reference Appendix
section: rawmongo-schema
docPath: rawmongo/schema
category: Reference Appendix
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This appendix condenses the source-backed reference points you are most likely to need while maintaining or reviewing `schema.js`: the canonical import surface, the exact public signatures, the callback-local helpers, the downstream call chains, the visible runtime strings, and the adjacent APIs to use when `Schema` is too thin for the job. Everything below is derived from `schema.js` and its immediate integration files: `mongo.js`, `mongo_client.js`, `collection.js`, `db.js`, `migrator.js`, and the package root `index.js`.       

### **1. Source Map**

The module is small, but the real behavior is spread across a few nearby files.       

| File              | Why it matters to `Schema`                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------ |
| `schema.js`       | Defines the public `Schema` facade and the internal `Blueprint`                                        |
| `mongo.js`        | Resolves the effective client and database for `Schema`                                                |
| `mongo_client.js` | Wires global ORM state on `connect()` and sets the default DB                                          |
| `collection.js`   | Receives `createIndex()`, `createIndexes()`, `drop()`, `listIndexes()`, and `indexInformation()` calls |
| `db.js`           | Builds the actual `createIndexes`, `drop`, and `listIndexes` commands                                  |
| `migrator.js`     | Shows how migrations call `Schema` and how migration files are executed                                |
| `index.js`        | Re-exports `Schema` from the public package surface                                                    |

---

### **2. Canonical Import and Export Shape**

`Schema` is a **named export** from the package root. The package root also re-exports `Migrator`, while the package default export is `MongoClient`, not `Schema`. 

```js picker
import { Schema } from '#rawmongo';
```

#### **Root export summary**

| Symbol        | Exported from root? | Kind                            | Notes                                  |
| ------------- | ------------------- | ------------------------------- | -------------------------------------- |
| `Schema`      | Yes                 | Named export                    | Public migration/tooling facade        |
| `Migrator`    | Yes                 | Named export                    | Public migration runner                |
| `MongoClient` | Yes                 | Named export and default export | Main driver entrypoint                 |
| `Blueprint`   | No                  | Internal class                  | Not part of the public package surface |

> **Note**
> Treat `Schema` as the stable public entrypoint. `Blueprint` is callback-local machinery, not a documented import target. 

---

### **3. Exact Signature Cheat Sheet**

The public surface in `schema.js` is deliberately narrow. `Schema` exposes three static async methods, and the callback object exposes a small set of internal helpers. 

#### **Public surface**

| Signature                                 | Returns         | Stable?  | Notes                                                            |
| ----------------------------------------- | --------------- | -------- | ---------------------------------------------------------------- |
| `Schema.create(collectionName, callback)` | `Promise<void>` | ✅ Public | Creates a `Blueprint`, invokes the callback, then runs `build()` |
| `Schema.table(collectionName, callback)`  | `Promise<void>` | ✅ Public | Same runtime flow as `create()`                                  |
| `Schema.drop(collectionName)`             | `Promise<void>` | ✅ Public | Drops the collection and ignores only `"ns not found"` errors    |

#### **Callback-local surface**

| Signature                            | Returns         | Stable?     | Notes                                                |
| ------------------------------------ | --------------- | ----------- | ---------------------------------------------------- |
| `table.index(columns, options = {})` | `Blueprint`     | ⚠️ Internal | Queues one index definition                          |
| `table.unique(columns)`              | `Blueprint`     | ⚠️ Internal | Shorthand for `index(columns, { unique: true })`     |
| `table.string(column).index()`       | `Blueprint`     | ⚠️ Internal | Shorthand for `index(column)`                        |
| `table.string(column).unique()`      | `Blueprint`     | ⚠️ Internal | Shorthand for `unique(column)`                       |
| `table.build()`                      | `Promise<void>` | ⚠️ Internal | Exists on the object, but not exported as public API |

#### **Two exact behavioral reminders**

`index(columns, options = {})` normalizes a string such as `"email"` into `{ email: 1 }`, pushes `{ key, options }` into `this.indexes`, and returns `this`. `unique(columns)` hardcodes `{ unique: true }`. `string(column)` returns a plain object with two closures, not a JavaScript `Proxy`. `build()` exits immediately when no indexes were queued, otherwise resolves a collection via `Mongo.collection(...)` and applies queued definitions one by one. 

> **Warning**
> `string('field')` is not a field-definition feature. In this file it is only shorthand for immediate `.index()` or `.unique()` chaining. 

---

### **4. Verified Downstream Call Chains**

`Schema` does very little work itself. The real I/O is delegated into the RawMongo driver stack.     

#### **Index creation path**

```text picker
Schema.create(...) / Schema.table(...)
    ->
new Blueprint(collectionName)
    ->
callback(blueprint)
    ->
Blueprint.build()
    ->
Mongo.collection(collectionName)
    ->
Collection.createIndex(key, options)
    ->
Db.createIndex(collectionName, key, options)
    ->
Db.createIndexes(collectionName, [{ key, ...options }])
    ->
Db.command(...)
    ->
MongoClient.executeCommand(...)
```

#### **Drop path**

```text picker
Schema.drop(collectionName)
    ->
Mongo.collection(collectionName).drop()
    ->
Collection.drop()
    ->
Db.dropCollection(collectionName)
    ->
Db.command({ drop: collectionName })
```

#### **Verification path**

```text picker
Mongo.collection(name).listIndexes()
    ->
Collection.listIndexes()
    ->
Db.listIndexes(collectionName)
```

```text picker
Mongo.collection(name).indexInformation()
    ->
Collection.indexInformation()
    ->
Db.indexInformation(collectionName)
```

#### **Migration-runner path**

```text picker
new Migrator(client).run()
    ->
Mongo.table('migrations').pluck('migration')
    ->
dynamic import of each pending .js migration
    ->
new MigrationClass()
    ->
await instance.up()
    ->
Mongo.table('migrations').insert(...)
```

> **Note**
> `Db.createIndexes()` generates a name from the key spec when `name` is missing, and `MongoClient.executeCommand()` is the layer that finally acquires a pooled connection and sends the command.   

---

### **5. Exact Visible Runtime Strings**

These are the main strings you can actually see from the `Schema` path and its immediate lower layers. They are useful when grepping logs or writing tests around observable behavior.     

| String                                                                            | Source            | When you will see it                                                 |
| --------------------------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------- |
| `Mongo: Client not connected. Call Mongo.setClient(client) first.`                | `mongo.js`        | `Schema` reaches `Mongo.collection(...)` without a configured client |
| `Client must be connected before running operations`                              | `mongo_client.js` | Lower-layer command execution runs before the pool exists            |
| `└─ Indexed <collection>:`                                                        | `schema.js`       | Successful per-index creation in `Blueprint.build()`                 |
| `⚠️ Failed index on <collection>:`                                                | `schema.js`       | Per-index failure in `Blueprint.build()`                             |
| `Nothing to migrate.`                                                             | `migrator.js`     | `Migrator.run()` finds no pending migration files                    |
| `Found <n> pending migrations.`                                                   | `migrator.js`     | `Migrator.run()` finds migration work to do                          |
| `Migrating: <file>`                                                               | `migrator.js`     | A migration file is about to run                                     |
| `Migrated:  <file>`                                                               | `migrator.js`     | A migration file completed and was recorded                          |
| `authenticate() is not supported. Provide auth credentials in connection string.` | `db.js`           | Legacy auth shim is called at the DB layer                           |

> **Warning**
> The `Schema` success and failure lines are direct `console.log(...)` / `console.warn(...)` calls. They are visible behavior, but they are not a structured logging contract. 

---

### **6. Adjacent APIs to Use When `Schema` Is Too Thin**

This is the shortest reliable map from “I hit a `Schema` limit” to “use this lower-layer API instead.” The table below is especially helpful in production code, because many of `Schema`’s limits are intentional.    

| Need                                  | Use instead                                                   | Why                                                           |
| ------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------- |
| Explicit collection creation          | `db.createCollection(name, options)`                          | `Schema.create()` does not call `createCollection()`          |
| One fail-fast index call              | `collection.createIndex(keys, options)`                       | Avoids `Blueprint.build()`’s warn-and-continue loop           |
| One command with multiple index specs | `collection.createIndexes(indexSpecs, options)`               | `Schema` issues one `createIndex()` call per queued index     |
| Read current index metadata           | `collection.listIndexes()` or `collection.indexInformation()` | `Schema` returns no result object                             |
| Per-call client or DB targeting       | `Mongo.collection(name, { client, dbName })`                  | `Schema` itself does not expose those overrides               |
| Migration execution                   | `new Migrator(client).run()`                                  | This is the runner that discovers and imports migration files |
| Package-root import of the tool       | `import { Schema } from '#rawmongo'`                         | `Schema` is re-exported from the public entrypoint            |

#### **Canonical examples**

```js picker
const db = client.db('app');
await db.createCollection('users');
```

```js picker
await Mongo.collection('users').createIndexes([
  { key: { email: 1 }, unique: true, name: 'email_unique' },
  { key: { created_at: -1 }, name: 'created_at_desc' }
]);
```

```js picker
const indexes = await Mongo.collection('users').listIndexes();
```

> **Tip**
> The moment you need explicit collection creation, one-command multi-index batching, or result inspection, you have crossed the point where the raw `Collection`/`Db` APIs are a better fit than `Schema`.  

---

### **7. Non-Stable Internal Notes**

These behaviors are real and important, but they should be treated as implementation details rather than stable public API promises.   

| Internal detail                 | What the code does                                                                                                                             | Practical rule                                             |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `Blueprint` class               | Created inside `Schema.create()` / `table()`, never exported                                                                                   | Do not import or construct it externally                   |
| `string()` helper shape         | Returns a plain object with `index()` and `unique()` closures                                                                                  | Do not rely on that object shape as a public contract      |
| Stored key/options objects      | `index()` pushes `{ key, options }` directly into `this.indexes`                                                                               | Treat object-form keys/options as immutable after queueing |
| Build execution model           | `build()` loops with `await` and catches per-index errors                                                                                      | Do not assume fail-fast behavior                           |
| Shared client/DB state          | `Schema` resolves through `Mongo.collection(...)`, which uses `Mongo._client`, `Mongo._dbName`, and `Model` fallbacks                          | Make the active client and DB explicit before schema work  |
| Comments vs executable behavior | `create()` comments mention creation and `Blueprint` mentions “batch,” but executable code only queues then sequentially calls `createIndex()` | Trust runtime code over comments                           |

> **Warning**
> The two most important internal implementation details are these: `Schema` depends on shared global `Mongo` state, and `Blueprint.build()` is best-effort rather than fail-fast.  

---

### **8. Glossary**

These terms are used consistently throughout the documentation set and match the role each concept plays in the code. The definitions below are inferred directly from the module and its immediate integration points.    

| Term                     | Meaning in RawMongo `schema.js`                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------- |
| **Schema facade**        | The exported `Schema` class with static `create()`, `table()`, and `drop()`                              |
| **Blueprint**            | The temporary internal object that stores queued index definitions for one call                          |
| **Key spec**             | The normalized index key object, such as `{ email: 1 }` or `{ created_at: -1 }`                          |
| **Index spec fields**    | The option fields associated with an index definition, such as `unique`, `name`, or `expireAfterSeconds` |
| **Build phase**          | The moment `Blueprint.build()` starts; this is when database I/O begins                                  |
| **Shared global state**  | The effective client and DB defaults stored on `Mongo` and `Model`                                       |
| **Default DB fallback**  | The `"test"` database used when no explicit DB has been resolved                                         |
| **Generated index name** | The name `Db.createIndexes()` derives from the key spec when `name` is absent                            |
| **Verification path**    | The lower-level `listIndexes()` / `indexInformation()` calls used after `Schema` completes               |
| **Migration repository** | The `migrations` collection used by `Migrator.run()` to track completed files                            |

---

### **9. Appendix Closing Note**

The cleanest way to understand `schema.js` is to treat it as a **named root export that records index intentions, then hands real work to the RawMongo driver stack**. It does not own connection setup, DB targeting, sessions, result shaping, or explicit collection creation. Those behaviors live in `Mongo`, `MongoClient`, `Collection`, `Db`, and `Migrator`. That is why `Schema` is good at readable migration code and not good at pretending to be a full schema-management engine.       



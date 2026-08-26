---
title: Source-Audited Errata
description: CHAPTER 14 — Source-Audited Errata, Comment Gaps & Contract Clarifications
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Source-Audited Errata
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents the places where the **executable behavior** of RawMongo’s migration tooling is narrower, stricter, or simply different from what a quick read of comments, helper names, or adjacent bindings might suggest. Nothing here is speculative. Each clarification comes directly from `migrator.js` and the nearby modules it depends on.   

### **1. Why This Chapter Exists**

`Migrator` is small, but it sits on top of several layers that can create misleading first impressions:

* `this.db` exists on the instance, but base `run()` does not use it for repository I/O. 
* `ensureRepoExists()` sounds like repository bootstrap, but the implementation is empty. 
* `Schema.create()` sounds like explicit collection creation, but its implementation only builds indexes and returns immediately when there are none. 
* `mongo.migrator` and `mongo.schema` sound like safe provider-made helpers, but their constructor paths do not fully match the visible class contracts. 

For maintainers, the right rule is simple:

> **Executable code wins over comments, helper names, and implied conventions.**

---

### **2. Contract Clarification Table**

| Surface                                                                   | What it appears to mean                                | What the code actually does                                                                                                          | Safe reading                                                                             |
| ------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `this.db = client.db('test') // Default DB, can be config'd`              | The migrator has a configurable per-instance DB target | There is no `Migrator` config API for DB selection, and base `run()` reads/writes through `Mongo.table('migrations')`, not `this.db` | Treat `this.db` as stored instance state, not as the authoritative repository DB binding |
| `ensureRepoExists()`                                                      | The repository is prepared before use                  | The method body is empty; no collection creation, no index creation, no uniqueness enforcement happens there                         | Override it yourself if repo bootstrap matters                                           |
| `.sort(); // Run in alphabetical order (timestamp)`                       | The runner understands timestamps semantically         | The runner performs a plain lexical sort only                                                                                        | Use lexically sortable filenames; the code does not parse timestamps                     |
| `Schema.create(...)` comment “Create a collection (and optional indexes)” | The collection is explicitly created                   | The implementation builds a `Blueprint` and calls `build()`, which returns immediately when no indexes exist                         | With zero indexes, `Schema.create()` does not explicitly create anything                 |
| `Schema` index creation                                                   | Index failure aborts the migration                     | `Blueprint.build()` catches `createIndex` errors and only warns                                                                      | Use direct `Mongo.collection(...).createIndex(...)` for fail-fast critical indexes       |
| `mongo.migrator` helper                                                   | Safe provider-made migrator helper                     | `RawMongoManager.migrator()` passes `this.db()` into `new Migrator(...)`, but `Migrator` immediately calls `client.db('test')`       | Construct `Migrator` from a real `MongoClient`, not from the helper, unless patched      |
| `mongo.schema` helper                                                     | Safe instance-style schema helper                      | `RawMongoManager.schema()` returns `new Schema(this.db())`, but the visible `Schema` API is static-only                              | Resolve the `Schema` class itself, not an instance helper                                |
| `Mongo` class name                                                        | Normal object instance with its own methods/state      | `new Mongo(name)` returns a raw `Collection` instance                                                                                | Treat `Mongo` as a factory/facade, not a durable object model                            |

---

### **3. The `db` Field Exists, but Base `run()` Does Not Trust It**

The constructor stores three fields:

```js picker
this.client = client;
this.db = client.db('test');
this.migrationsPath = path.resolve('./database/migrations');
```

But the repository read path inside `run()` is:

```js picker
const ran = await Mongo.table('migrations').pluck('migration');
```

and the write path is:

```js picker
await Mongo.table('migrations').insert({
  migration: file,
  batch: 1,
  ran_at: new Date()
});
```

So the effective repository target is not `this.db`. It is whatever database `Mongo.table(...)` resolves through global `Mongo` / `Model` state. `Mongo` itself resolves client and DB name from `Mongo._client || Model._client` and `Mongo._dbName || Model._dbName || "test"`, while `MongoClient.connect()` is the call that wires those globals and sets the default DB from the URL pathname.   

#### **Practical rule**

Do **not** document or design around `migrator.db` as if it controls `run()`.

#### **Safe wording**

`migrator.db` is a stored convenience field created by the constructor. The shipped `run()` implementation does not use it for repository operations. 

> **Warning**
> “Can be config'd” appears in a constructor comment, but the class exposes no DB config option and base `run()` ignores `this.db` anyway. 

---

### **4. `ensureRepoExists()` Is a Hook Name, Not a Behavior Guarantee**

The method is awaited first:

```js picker
await this.ensureRepoExists();
```

But the method body is comments only. There is no call to `createCollection`, no index creation, and no validation logic. 

#### **What the comments imply**

The comments mention lazy creation and a possible index on `migration`.

#### **What the implementation proves**

Nothing happens.

#### **Practical consequence**

By default, the module relies on:

* lazy collection creation elsewhere in normal MongoDB behavior,
* no uniqueness protection on `migration`,
* no repository schema enforcement. 

#### **Safe documentation rule**

Document `ensureRepoExists()` as an **extension hook** whose shipped implementation is a no-op.

---

### **5. Lexical Order Is the Only Ordering Rule**

This line is the entire ordering model:

```js picker
const files = fs.readdirSync(this.migrationsPath)
  .filter(f => f.endsWith('.js'))
  .sort();
```

The inline comment says “alphabetical order (timestamp)”, but the executable rule is just JavaScript string sort. There is no timestamp parser, no numeric comparison, and no validation of filename structure. 

#### **Good filenames**

```text
20260101090000_create_users.js
20260101100000_add_email_index.js
20260101110000_backfill_status.js
```

#### **Unsafe assumption**

“`Migrator` understands timestamps.”

It does not. It only sorts strings. 

> **Tip**
> Timestamp prefixes are a convention that matches the code well. They are not a feature interpreted by the runner.

---

### **6. `Schema.create()` Is Narrower Than Its Name Suggests**

`Schema` is exported from the migration/tooling layer, and its visible public surface is static:

* `Schema.create(...)`
* `Schema.table(...)`
* `Schema.drop(...)`  

The important implementation is here:

```js picker
static async create(collectionName, callback) {
  const blueprint = new Blueprint(collectionName);
  if (callback) callback(blueprint);
  await blueprint.build();
}
```

and inside `Blueprint.build()`:

```js picker
if (this.indexes.length === 0) return;
const col = Mongo.collection(this.collectionName);

for (const idx of this.indexes) {
  try {
    await col.createIndex(idx.key, idx.options);
    console.log(...)
  } catch (e) {
    console.warn(...)
  }
}
```

So two clarifications matter. 

#### **6.1 It does not explicitly create a collection**

The comment says collection creation is implicit, and the code simply proceeds to index work. If there are no indexes, `build()` returns immediately. That means `Schema.create('logs')` with no callback-index definitions does not explicitly call `Db.createCollection(...)`.  

#### **6.2 Index failures are warnings, not hard failures**

`createIndex(...)` is wrapped in `try/catch`, and failures are logged with `console.warn(...)` instead of being rethrown. So a migration using `Schema` can still finish and be recorded as applied even when a critical index was not created.  

#### **Safe documentation rule**

Describe `Schema.create()` as an index-oriented migration helper, not as a guaranteed explicit collection-creation primitive.

> **Warning**
> `Schema.create()` is convenient, but it is not fail-fast for index creation in the shown code. 

---

### **7. Provider Helper Names Overpromise Relative to the Class Contracts**

`MongoServiceProvider` binds both class references and convenience helpers. The class bindings are straightforward:

* `'Schema' => Schema`
* `'Migrator' => Migrator` 

The helper bindings are where the mismatch appears:

* `'mongo.schema' => manager.schema()`
* `'mongo.migrator' => manager.migrator()` 

#### **7.1 `mongo.migrator` helper mismatch**

`RawMongoManager.migrator()` is implemented as:

```js picker
migrator(dbName) {
  if (dbName) return new Migrator(this.db(dbName));
  if (!this._migrator) this._migrator = new Migrator(this.db());
  return this._migrator;
}
```

But `Migrator` immediately does:

```js picker
this.db = client.db('test');
```

and `Db` does not expose a `.db()` method; it exposes methods like `.collection(...)`, `.createCollection(...)`, `.dropCollection(...)`, and `.collections(...)`.   

#### **Source-accurate conclusion**

The provider helper currently passes a `Db` where the constructor expects a client-like object.

#### **7.2 `mongo.schema` helper mismatch**

`RawMongoManager.schema()` is implemented as:

```js picker
schema(dbName) {
  if (dbName) return new Schema(this.db(dbName));
  if (!this._schema) this._schema = new Schema(this.db());
  return this._schema;
}
```

But the visible `Schema` API in `schema.js` is static-only. No instance methods are defined there.  

#### **Source-accurate conclusion**

The safer container surface is the `Schema` class binding itself, not the instance-style helper.

> **Warning**
> The provider’s class bindings are aligned. The helper-instance bindings for `Migrator` and `Schema` are the parts that need caution.  

---

### **8. `Mongo` Is a Factory, Not a Normal Instance Type**

`Mongo` is named like a class, but its constructor returns a raw `Collection` instance:

```js picker
return client.db(dbName).collection(collectionName);
```

Then `Mongo.table(name)` simply does:

```js picker
return new Mongo(name).table();
```

which means:

* `new Mongo('users')` is effectively `client.db(...).collection('users')`
* `Mongo.table('users')` is effectively `Collection.table()` returning a `QueryBuilder` 

#### **Why this matters for documentation**

A reader may assume:

* `Mongo` is instantiated and then used as a normal object,
* `new Mongo()` returns a `Mongo`,
* instance identity on `Mongo` matters.

The code proves otherwise.

#### **Safe documentation rule**

Call `Mongo` a **factory/facade** that returns driver collections, not a durable object whose runtime identity should matter. 

---

### **9. Query Builder Statefulness Is Real, Even If `Migrator` Uses It Safely**

`Mongo.table('migrations')` returns a `QueryBuilder` through `Collection.table()`. `Collection.table()` creates a new builder each time. That is good, because `QueryBuilder` stores mutable internal state like `_filter`, `_options`, `_pipeline`, and `_cacheTTL`.  

The shipped `Migrator` does the safe thing:

```js picker
await Mongo.table('migrations').pluck('migration');
...
await Mongo.table('migrations').insert(...);
```

It does **not** reuse one mutable builder across unrelated repo operations. 

#### **Safe maintainer rule**

If you customize repository reads and writes through the builder, prefer fresh builders per logical operation.

---

### **10. Errata Checklist for Future Maintainers**

Use this as the shortest “read the code correctly” checklist.

| If you see this…                      | Read it as this instead                                                                                                    |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `this.db` on `Migrator`               | Stored instance state, not the authoritative DB used by base `run()`                                                       |
| `ensureRepoExists()`                  | Extension point, not actual repo setup                                                                                     |
| “timestamp” in file-order comments    | Plain lexical sort                                                                                                         |
| `Schema.create()`                     | Index-building helper with optional implicit collection creation through index creation, not explicit `createCollection()` |
| `Schema` in critical index migrations | Convenience layer that can warn-and-continue                                                                               |
| `mongo.migrator` helper               | Provider convenience binding with a constructor-shape mismatch in the shown source                                         |
| `mongo.schema` helper                 | Provider convenience binding that does not match the visible static-only `Schema` API                                      |
| `new Mongo(...)`                      | Collection factory call                                                                                                    |

---

### **11. Chapter Summary**

The biggest documentation risk around `Migrator` is not missing a public method. It is trusting labels, comments, or helper names more than the executable path.

The source-backed reading is:

* `Migrator` is public and real,
* `run()` is the contract that matters,
* `this.db` is not the repository authority,
* `ensureRepoExists()` is empty,
* ordering is lexical only,
* `Schema.create()` is narrower than its name suggests,
* provider helper-instance bindings around `Schema` and `Migrator` are looser than the class contracts they imply,
* and `Mongo` is a factory returning collections, not a normal object instance.     



---
title: Configuration
description: CHAPTER 5 — Configuration, Defaults, and Option Semantics
section: rawmongo-schema
docPath: rawmongo/schema
category: Configuration
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter explains every real configuration surface that affects `Schema`, and just as importantly, every surface that **does not** exist. `schema.js` is intentionally small: it exposes no constructor, no module-level config object, and no per-call `client`, `dbName`, or session options. Most of its effective behavior comes from two places:

1. the callback-local `Blueprint.index(columns, options = {})` API
2. shared RawMongo state resolved through `Mongo.collection(...)`

> **Source basis for this chapter**
> `schema.js` 21–49, 65–99; `mongo.js` 26–38, 45–63; `mongo_client.js` 79–87; `collection.js` 294–299; `db.js` 51–53, 151–170.

---

### **1. What Is Actually Configurable**

`Schema` has a much narrower configuration surface than its name might suggest.

#### **Configuration map**

| Surface                | Where it is configured                                                     | Default            | Scope                | Notes                                           |
| ---------------------- | -------------------------------------------------------------------------- | ------------------ | -------------------- | ----------------------------------------------- |
| Target collection name | `Schema.create(name, ...)`, `Schema.table(name, ...)`, `Schema.drop(name)` | none               | Per call             | Required for meaningful work                    |
| Index key shape        | `table.index(columns, ...)`                                                | none               | Per queued index     | String keys become ascending single-field specs |
| Index spec fields      | `table.index(columns, options)`                                            | `{}`               | Per queued index     | Forwarded into the downstream index spec        |
| Unique shorthand       | `table.unique(columns)`                                                    | `{ unique: true }` | Per queued index     | Does not accept extra option fields             |
| Helper shorthand       | `table.string(column).index()` / `.unique()`                               | no extra options   | Per queued index     | Helper methods are zero-argument wrappers       |
| Active client          | `Mongo.setClient(...)` or `MongoClient.connect()`                          | none               | Shared process state | `Schema` does not accept a client directly      |
| Active database name   | `Mongo.setDbName(...)` or URL path via `MongoClient.connect()`             | `"test"` fallback  | Shared process state | `Schema` does not accept a DB name directly     |
| Generated index name   | `Db.createIndexes(...)`                                                    | derived from key   | Per created index    | Generated only when `name` is absent            |

The important design consequence is this: `Schema` is **not** where you configure connection context. It is where you queue index definitions against whatever `Mongo` currently resolves as the active collection. (`schema.js` 88–99; `mongo.js` 26–38, 61–63.)

---

### **2. Public Methods: What They Accept, and What They Do Not**

The three public methods are intentionally minimal.

#### **Public call shapes**

| Method                                    | Accepted parameters          | Options object? | Per-call client/db override? |
| ----------------------------------------- | ---------------------------- | --------------- | ---------------------------- |
| `Schema.create(collectionName, callback)` | `collectionName`, `callback` | No              | No                           |
| `Schema.table(collectionName, callback)`  | `collectionName`, `callback` | No              | No                           |
| `Schema.drop(collectionName)`             | `collectionName`             | No              | No                           |

That means none of these are supported by the module itself:

```js picker
// Not supported by this implementation:
await Schema.create('users', callback, { capped: true });

await Schema.table('users', callback, { dbName: 'analytics' });

await Schema.drop('users', { writeConcern: { w: 'majority' } });
```

Those extra arguments are not consumed anywhere in `schema.js`; the implementation only uses the declared parameters and does not read `arguments` or a rest parameter. (`schema.js` 21–49.)

#### **What `create()` does not configure**

`Schema.create()` sounds like a collection-definition API, but runtime code only creates a `Blueprint`, invokes the callback, and calls `build()`. It does **not** call `Db.createCollection(...)` or pass collection-creation options. (`schema.js` 21–29; `db.js` 51–53.)

> **Warning**
> If you need explicit collection options such as capped/view-like creation settings at the `Db` layer, `Schema.create()` is not the right surface. Use a lower-level database API first, then use `Schema.table()` for indexes.

---

### **3. The Real Options Object: `Blueprint.index(columns, options = {})`**

This is the module’s true option surface.

#### **Signature behavior**

```js picker
table.index(columns, options = {})
```

When you call `index()`:

* a string `columns` value becomes `{ [column]: 1 }`
* a non-string `columns` value is used as-is
* the module stores `{ key, options }` in `this.indexes`
* `build()` later passes `idx.key` and `idx.options` to `col.createIndex(...)`

That is the full option lifecycle inside `schema.js`. (`schema.js` 65–69, 88–99.)

#### **Option object table**

| Option field         | Type      | Default | Meaning in this module                                    | Notes                                          |
| -------------------- | --------- | ------- | --------------------------------------------------------- | ---------------------------------------------- |
| `unique`             | `boolean` | absent  | Becomes part of the index spec                            | Set automatically by `unique()`                |
| `name`               | `string`  | absent  | Explicit index name                                       | If absent, `Db.createIndexes()` generates one  |
| `expireAfterSeconds` | `number`  | absent  | TTL-related index spec field                              | Used in the bundled sessions migration         |
| Any other property   | any       | absent  | Forwarded unchanged into the downstream index spec object | `Schema` does not validate or whitelist fields |

##### **✅ Confirmed forwarding rule**

The downstream flow is:

```text picker
Schema -> Blueprint.index(columns, options)
       -> Collection.createIndex(keys, options)
       -> Db.createIndex(collectionName, indexSpec, options)
       -> Db.createIndexes(collectionName, [{ key: indexSpec, ...options }])
```

So whatever you pass as `options` becomes part of the single index spec object created by `Db.createIndex(...)`. (`collection.js` 294–299; `db.js` 151–153.)

##### **⚠️ Needs verification**

`Schema` proves that extra properties are forwarded. It does **not** prove that every arbitrary property will be accepted by the MongoDB server. Server acceptance is outside this file’s guarantees. (`db.js` 151–170.)

#### **Example: named unique index**

```js picker
await Schema.table('users', (table) => {
  table.index('email', {
    unique: true,
    name: 'email_unique'
  });
});
```

This is the correct form when you need both uniqueness and an explicit index name.

#### **Example: TTL index**

```js picker
await Schema.table('sessions', (table) => {
  table.index('expires_at', {
    expireAfterSeconds: 0,
    name: 'expires_at_ttl'
  });
});
```

The bundled migration uses the same pattern without an explicit `name`. (`20251218201938_create_sessions_table.js` 4–18.)

---

### **4. Shorthand Methods and Their Option Limits**

The Laravel-style helpers are convenient, but they are deliberately narrower than `index()`.

#### **`unique(columns)`**

Implementation:

```js picker
unique(columns) {
  return this.index(columns, { unique: true });
}
```

That means `unique()` has exactly one configurable thing: the key definition. It cannot merge in other option fields. (`schema.js` 72–74.)

##### **Important consequence**

This call works:

```js picker
table.unique('email');
```

But this does **not** produce a named unique index:

```js picker
table.unique('email', { name: 'email_unique' });
```

The second argument is not consumed by the implementation.

##### **Correct alternative**

```js picker
table.index('email', {
  unique: true,
  name: 'email_unique'
});
```

#### **`string(column)` helper**

Implementation:

```js picker
return {
  index: () => this.index(column),
  unique: () => this.unique(column)
};
```

Those helper methods are zero-argument closures. They do not accept or forward an `options` object. (`schema.js` 77–83.)

##### **What the helper is good for**

```js picker
await Schema.table('users', (table) => {
  table
    .string('role').index()
    .string('username').unique();
});
```

##### **What the helper cannot express**

```js picker
// The object passed here is ignored by the helper wrapper:
table.string('email').unique({ name: 'email_unique' });
```

##### **Correct alternative**

```js picker
table.index('email', {
  unique: true,
  name: 'email_unique'
});
```

> **Note**
> Use `string(...).index()` and `string(...).unique()` only for the simplest one-field cases. Use `index(...)` directly for anything with extra option fields.

---

### **5. Defaults and Precedence**

`Schema` has almost no defaults of its own. Most defaults are inherited from `Blueprint`, `Mongo`, and `Db`.

#### **5.1 Key-shape defaults**

| Input to `index(columns, options)` | Stored key                         |
| ---------------------------------- | ---------------------------------- |
| `'email'`                          | `{ email: 1 }`                     |
| `{ created_at: -1 }`               | `{ created_at: -1 }`               |
| `{ tenant_id: 1, created_at: -1 }` | `{ tenant_id: 1, created_at: -1 }` |

Single-string fields always default to an **ascending** index spec. There is no shorthand for descending string input. Use an object if you need `-1`. (`schema.js` 65–68.)

#### **5.2 Client and DB resolution precedence**

`Schema.build()` calls `Mongo.collection(this.collectionName)` without an options object. That means the effective resolution path is whatever `Mongo` uses when `options` is omitted. (`schema.js` 88–95; `mongo.js` 61–63.)

##### **Effective precedence for `Schema` calls**

| Resource      | Resolution order                             |
| ------------- | -------------------------------------------- |
| Client        | `Mongo._client` → `Model._client`            |
| Database name | `Mongo._dbName` → `Model._dbName` → `"test"` |

This comes from the `Mongo` constructor:

```js picker
const client = options.client || Mongo._client || Model._client;
const dbName = options.dbName || Mongo._dbName || Model._dbName || "test";
```

Because `Schema` never passes `options.client` or `options.dbName`, those per-call branches are unavailable from `Schema` itself. (`mongo.js` 26–38.)

#### **5.3 Recommended bootstrap path**

The intended stable path is `MongoClient.connect()`, because it automatically wires both client and default DB state into `Model` and `Mongo`:

```js picker
Model.setClient(this);
Mongo.setClient(this);

const defaultDb = parsed.pathname.length > 1
  ? parsed.pathname.substring(1)
  : 'test';

Model._dbName = defaultDb;
Mongo.setDbName(defaultDb);
```

So the DB in your connection URL path becomes the default DB for later `Schema` calls. (`mongo_client.js` 79–87.)

#### **5.4 Auto-generated index names**

If you do not provide `name`, `Db.createIndexes()` generates one from the key entries:

```js picker
spec.name = Object.entries(spec.key)
  .map(([k, v]) => `${k}_${v}`)
  .join('_');
```

Examples:

| Key spec                           | Generated name              |
| ---------------------------------- | --------------------------- |
| `{ email: 1 }`                     | `email_1`                   |
| `{ created_at: -1 }`               | `created_at_-1`             |
| `{ tenant_id: 1, created_at: -1 }` | `tenant_id_1_created_at_-1` |

This happens below `Schema`, in the `Db` layer. (`db.js` 155–170.)

---

### **6. One Subtle but Important Behavior: Options Are Stored by Reference**

`Blueprint.index()` does not clone the `columns` object or the `options` object. It pushes the live references into `this.indexes`:

```js picker
this.indexes.push({ key, options });
```

For string columns, `key` is a fresh object such as `{ email: 1 }`. For object-form columns, the original object reference is stored. The same is true for `options`. (`schema.js` 65–69.)

#### **Why this matters**

```js picker
await Schema.table('users', (table) => {
  const key = { created_at: -1 };
  const options = { name: 'created_at_idx' };

  table.index(key, options);

  // Mutating after queueing changes what build() will use:
  key.tenant_id = 1;
  options.unique = true;
});
```

By the time `build()` runs, the queued definition now represents:

```js picker
{ key: { created_at: -1, tenant_id: 1 }, options: { name: 'created_at_idx', unique: true } }
```

> **Warning**
> Treat key objects and option objects as immutable after passing them to `table.index(...)`.

---

### **7. What `Schema` Does Not Expose**

This is the most useful part of the chapter in production work.

#### **Non-exposed controls**

| Need                                            | Exposed by `Schema`? | Why                                                                                  |
| ----------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------ |
| Explicit collection creation options            | No                   | `Schema.create()` never calls `Db.createCollection(...)`                             |
| Per-call `client` override                      | No                   | `Schema` never passes `options.client` into `Mongo.collection(...)`                  |
| Per-call `dbName` override                      | No                   | `Schema` never passes `options.dbName` into `Mongo.collection(...)`                  |
| Separate `createIndexes` command options object | No                   | `Schema` goes through `createIndex(key, options)` where `options` become spec fields |
| Drop options                                    | No                   | `Schema.drop()` only takes `collectionName`                                          |
| Session/transaction attachment                  | No                   | No session option is accepted anywhere in `schema.js`                                |

The biggest surprise is the `createIndexes` command-options point. `Db.createIndexes(collectionName, indexSpecs, options)` **does** have a third `options` parameter, but the `Schema -> Collection.createIndex -> Db.createIndex` path never exposes it. Everything passed to `table.index(..., options)` becomes part of the index spec object instead. (`collection.js` 294–299; `db.js` 151–170.)

#### **If you need explicit collection creation first**

Use a lower layer, then use `Schema.table()` for the index phase.

```js picker
import { MongoClient, Schema } from './index.js';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  const db = client.db('app');
  await db.createCollection('users', {
    // explicit collection options go here
  });

  await Schema.table('users', (table) => {
    table.index('email', { unique: true });
  });
} finally {
  await client.close();
}
```

`Db.createCollection(name, options = {})` is available, but it is not used by `Schema.create()`. (`db.js` 46–53; `schema.js` 21–29.)

---

### **8. Practical Configuration Profiles**

`Schema` itself has no official preset system, but the code suggests a few safe operating patterns.

#### **Recommended usage profiles**

| Profile                     | Recommended pattern                                                                                                                         | Why it fits the code                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Minimal / local dev         | Put the DB name in the connection URL, call `await client.connect()`, use simple `table.unique('field')` or `table.string('field').index()` | Lets `MongoClient.connect()` wire client and DB automatically     |
| Deployment-safe migration   | Use explicit `table.index(..., { name: '...' })` for operationally important indexes; keep callbacks synchronous                            | Makes generated names predictable and avoids helper-option limits |
| TTL / lifecycle collections | Use direct `index()` with `expireAfterSeconds`                                                                                              | TTL is expressed as an index spec field                           |
| Rollback-friendly cleanup   | Use `Schema.drop(name)` in `down()` paths                                                                                                   | Missing namespaces are intentionally ignored                      |
| Advanced structure control  | Use `Db.createCollection(...)` first, then `Schema.table(...)`                                                                              | `Schema.create()` does not expose collection options              |

#### **Safe pattern for computed option values**

Because `Schema.create()` and `Schema.table()` do not await the callback, compute option values before entering it.

```js picker
const ttlSeconds = await Promise.resolve(0);

await Schema.table('sessions', (table) => {
  table.index('expires_at', {
    expireAfterSeconds: ttlSeconds,
    name: 'expires_at_ttl'
  });
});
```

> **Warning**
> Do not rely on `async` callbacks to populate options later. `schema.js` invokes the callback and then immediately calls `build()`.

---

### **9. Summary**

`Schema` has a deliberately small configuration story:

* **no module config object**
* **no constructor**
* **no per-call client or DB override**
* **no explicit collection-creation options**
* **one real option surface:** `table.index(columns, options = {})`

From there, the rest is inherited:

* client and database selection come from shared `Mongo` state
* `MongoClient.connect()` is the intended way to populate that state
* index names are generated in `Db.createIndexes()` when `name` is omitted
* `unique()` and `string(...).unique()` are convenience wrappers, not full option carriers

For production usage, the rule of thumb is simple: use the shorthands only for bare one-field indexes; use `index(...)` directly whenever naming, TTL behavior, or any nontrivial index spec field matters.



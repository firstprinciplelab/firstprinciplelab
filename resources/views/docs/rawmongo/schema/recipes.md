---
title: Recipes and Real-World Usage Patterns
description: CHAPTER 6 — Recipes and Real-World Usage Patterns
section: rawmongo-schema
docPath: rawmongo/schema
category: Recipes and Real-World Usage Patterns
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter turns `schema.js` into practical, copy/paste-ready patterns. Every example stays within the behavior proven by the provided code: `Schema` is a thin migration/index facade, callbacks should be synchronous, index definitions are applied sequentially, and lower-level APIs remain the escape hatch when you need stricter control.

> **Tip**
> Use `table.index(...)` for anything non-trivial. The `unique(...)` and `string(...).index()/unique()` helpers are convenient, but they do not carry extra option fields like `name`.

#### **Recipe Index**

| Recipe                                 | Use it for                                                 |
| -------------------------------------- | ---------------------------------------------------------- |
| 1. Migration file for `Migrator`       | Running schema changes through RawMongo’s migration runner |
| 2. One-off schema script               | Applying indexes from a standalone script                  |
| 3. Simple one-field index              | Fastest path to a basic ascending index                    |
| 4. Named unique index                  | Unique constraint plus deterministic index name            |
| 5. Descending and compound indexes     | Non-default key shapes                                     |
| 6. TTL index                           | Expiring documents from a date field                       |
| 7. Multiple indexes in one step        | Grouping related index work in one callback                |
| 8. Verify what was created             | Inspecting actual index metadata after `Schema` runs       |
| 9. Explicit collection creation first  | Deterministic collection materialization before indexing   |
| 10. Switch the active database         | Running schema work against a different DB                 |
| 11. Rollback-friendly drop             | Cleanup that tolerates missing collections                 |
| 12. Lower-level fail-fast escape hatch | Raw control when `Schema` is too forgiving                 |

---

### **1. Migration Recipes**

#### **Recipe 1 — Write a migration file that the current `Migrator` can run**

Use this when you want `Schema` to live in a versioned migration file under `./database/migrations`.

```js picker
import { Schema } from '#rawmongo';

export default class AddUserIndexes {
  async up() {
    await Schema.table('users', (table) => {
      table.index('email', { unique: true, name: 'email_unique' });
      table.index({ created_at: -1 }, { name: 'created_at_desc' });
    });
  }

  async down() {
    await Schema.drop('users');
  }
}
```

##### **Run it**

```js picker
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();
  await new Migrator(client).run();
} finally {
  await client.close();
}
```

##### **Why this works**

The provided `Migrator`:

* reads `./database/migrations`
* sorts `.js` files alphabetically
* imports each file’s `default` export
* instantiates it
* calls `await instance.up()`
* records the filename in the `migrations` collection

> **Warning**
> The current `Migrator.run()` implementation calls `up()` only. It does **not** execute `down()`.

---

#### **Recipe 2 — Use `Schema` in a one-off script**

Use this when you want to apply schema changes without the migration runner.

```js picker
import { MongoClient, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  await Schema.table('users', (table) => {
    table.index('email', { unique: true, name: 'email_unique' });
  });
} finally {
  await client.close();
}
```

##### **Why this works**

`MongoClient.connect()` automatically wires the connected client into both `Model` and `Mongo`, and also sets the default database name from the URL path.

##### **What to avoid**

Do not call `Schema` before connecting the client. Once `Schema` reaches `Mongo.collection(...)`, the failure is:

```text
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

> **Note**
> If your callback queues no indexes, `Schema.create()` or `Schema.table()` can resolve without ever touching the database.

---

### **2. Index Definition Recipes**

#### **Recipe 3 — Add a simple one-field ascending index**

Use this when the default `{ field: 1 }` key shape is exactly what you want.

```js picker
await Schema.table('users', (table) => {
  table.index('email');
});
```

##### **What it becomes internally**

```js picker
{ email: 1 }
```

##### **When this is the right choice**

This is the cleanest option for a standard ascending index on one field.

---

#### **Recipe 4 — Create a named unique index**

Use this when you need both uniqueness and an explicit, predictable index name.

```js picker
await Schema.table('users', (table) => {
  table.index('email', {
    unique: true,
    name: 'email_unique'
  });
});
```

##### **Why not use `table.unique('email')` here**

`unique(columns)` always calls:

```js picker
index(columns, { unique: true })
```

So it does not provide a way to add `name` or other option fields.

> **Tip**
> Use `unique(...)` only when `{ unique: true }` is enough by itself.

---

#### **Recipe 5 — Use the shorthand helper for terse one-field indexes**

Use this when you want compact migration syntax and do **not** need extra option fields.

```js picker
await Schema.table('users', (table) => {
  table
    .string('role').index()
    .string('username').unique();
});
```

##### **What this really does**

* `string('role').index()` queues `{ role: 1 }`
* `string('username').unique()` queues `{ username: 1 }` with `{ unique: true }`

##### **When not to use it**

Do not use the helper when you need options like `name` or `expireAfterSeconds`. In those cases, call `index(...)` directly.

---

#### **Recipe 6 — Create descending and compound indexes**

Use object-form keys whenever the default string shorthand is too limited.

```js picker
await Schema.table('orders', (table) => {
  table.index(
    { created_at: -1 },
    { name: 'created_at_desc' }
  );

  table.index(
    { tenant_id: 1, created_at: -1 },
    { name: 'tenant_created_at_desc' }
  );
});
```

##### **Why this is important**

A string key such as `'created_at'` always becomes `{ created_at: 1 }`. If you need:

* descending order
* multiple fields
* mixed key directions

use the object form.

---

#### **Recipe 7 — Add a TTL index**

Use this for collections whose documents should expire automatically based on a date field.

```js picker
await Schema.table('sessions', (table) => {
  table.index('expires_at', {
    expireAfterSeconds: 0,
    name: 'expires_at_ttl'
  });
});
```

##### **Why this matches the codebase**

The bundled sessions migration uses the same TTL pattern, with `expireAfterSeconds: 0` on `expires_at`.

##### **Practical guidance**

`Schema` does not interpret TTL behavior itself. It simply forwards the index spec fields to the lower layer.

---

#### **Recipe 8 — Apply several indexes in one schema step**

Use this when a collection needs a small set of related indexes and you want them declared together.

```js picker
await Schema.table('products', (table) => {
  table.index('sku', { unique: true, name: 'sku_unique' });
  table.index({ category: 1, created_at: -1 }, { name: 'category_created_at_desc' });
  table.index('updated_at', { name: 'updated_at_asc' });
});
```

##### **What happens at runtime**

`Schema` stores all three definitions in the `Blueprint`, then `build()` replays them one at a time in declaration order.

##### **Operational caveat**

If one `createIndex(...)` call fails, `Schema` logs a warning and continues to the next definition.

> **Warning**
> This is best-effort behavior, not fail-fast behavior.

---

### **3. Verification and Operational Recipes**

#### **Recipe 9 — Verify what was actually created**

Use this when you want to inspect index metadata after `Schema` runs.

```js picker
import { Mongo } from '#rawmongo';

const indexes = await Mongo.collection('users').listIndexes();
console.log(indexes);
```

##### **Compact alternative**

```js picker
import { Mongo } from '#rawmongo';

const info = await Mongo.collection('users').indexInformation();
console.log(info);
```

##### **Why this matters**

`Schema` does not return:

* generated index names
* raw `createIndex()` results
* a structured success/failure summary

Verification belongs to a lower layer.

> **Tip**
> Reach for `listIndexes()` when you want the full server-facing index documents, and `indexInformation()` when a name-to-key map is enough.

---

#### **Recipe 10 — Explicitly create the collection before indexing**

Use this when you need deterministic collection materialization, or when you want collection creation to happen as a distinct step.

```js picker
import { MongoClient, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  const db = client.db('app');
  await db.createCollection('audit_logs');

  await Schema.table('audit_logs', (table) => {
    table.index({ created_at: -1 }, { name: 'created_at_desc' });
  });
} finally {
  await client.close();
}
```

##### **Why this recipe exists**

`Schema.create()` does **not** call `createCollection(...)`. It only builds and applies queued indexes.

> **✅ Confirmed**
> If you need explicit collection creation semantics, do that at the `Db` level first.

---

#### **Recipe 11 — Switch the active database globally before schema work**

Use this when the connection URL does not carry the database you want, or when you need to point `Schema` at a different DB for a script.

```js picker
import { MongoClient, Mongo, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017');

try {
  await client.connect();

  Mongo.setDbName('analytics');

  await Schema.table('events', (table) => {
    table.index({ created_at: -1 }, { name: 'created_at_desc' });
  });
} finally {
  await client.close();
}
```

##### **Why this works**

`Schema` does not accept `dbName` per call. It resolves collections through `Mongo`, and `Mongo` uses shared DB state.

##### **Use this carefully**

`Mongo.setDbName(...)` changes the active DB globally for later `Mongo`-resolved operations in the current process.

---

#### **Recipe 12 — Drop a collection in a rollback-friendly way**

Use this when you want cleanup code that tolerates a collection already being gone.

```js picker
await Schema.drop('sessions');
```

##### **What `Schema.drop()` actually does**

* resolves the collection through `Mongo.collection(name)`
* calls `.drop()`
* ignores errors whose message contains `"ns not found"`
* rethrows all other errors

##### **Where this is useful**

* migration rollback methods
* local cleanup scripts
* repeatable test teardown

> **Warning**
> This missing-namespace tolerance is narrow. Permission errors, connectivity errors, and other failures still reject.

---

### **4. Escape Hatch Recipe**

#### **Recipe 13 — Use the lower-level API when you need fail-fast behavior**

Use this when `Schema` is too forgiving, or when you want the raw return value from index creation.

```js picker
import { MongoClient, Mongo } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  const users = Mongo.collection('users');

  await users.createIndex(
    { email: 1 },
    { unique: true, name: 'email_unique' }
  );

  await users.createIndex(
    { created_at: -1 },
    { name: 'created_at_desc' }
  );
} finally {
  await client.close();
}
```

##### **Why choose this over `Schema`**

With the lower-level path:

* you do not inherit `Schema.build()`’s warn-and-continue loop
* errors bubble normally unless **you** catch them
* the raw command result is preserved

##### **When to prefer `Schema` anyway**

Stay with `Schema` when you want:

* migration readability
* terse callback-based declaration
* rollback-friendly `drop()` behavior

Stay with raw collection APIs when you want:

* strict control
* result inspection
* explicit operational error handling

---

### **5. Summary**

`Schema` is best used as a small migration and indexing DSL, not as a full collection-management system. The most reliable production patterns are:

* connect once with `MongoClient.connect()`
* keep `Schema` callbacks synchronous
* use `index(...)` directly for named, compound, descending, or TTL indexes
* verify indexes through `Mongo.collection(...).listIndexes()` when needed
* drop to lower-level APIs when you need fail-fast behavior or raw results
* explicitly create collections first when deterministic collection creation matters

That combination gives you the readable migration style `Schema` was built for, without assuming it does more than the code actually proves.



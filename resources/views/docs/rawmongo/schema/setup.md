---
title: Setup
description: CHAPTER 2 — Setup, Bootstrapping, and Quick Start
section: rawmongo-schema
docPath: rawmongo/schema
category: Setup
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter moves from theory to execution. It shows the exact runtime conditions `Schema` depends on, how RawMongo wires those conditions for you, the smallest working examples, and the non-obvious callback rules that matter before you put `Schema` into real migration code.

### **1. What Must Exist Before `Schema` Can Work**

`Schema` is not a standalone connection-aware module. It does not accept a client, database name, or operation context directly. Instead, it delegates to `Mongo.collection(...)`, so `Schema` only works correctly when RawMongo’s shared `Mongo` state has already been configured.

#### **Runtime prerequisites**

| Requirement               | Why it matters                                                       | What the code actually does                                    |
| ------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------- |
| Connected `MongoClient`   | `Schema` delegates to `Mongo.collection(...)`                        | `Mongo` throws if no client is configured                      |
| Selected database         | `Schema` has no `dbName` parameter                                   | `Mongo` uses its configured DB name, or falls back to `"test"` |
| Synchronous callback      | `Schema.create()` and `Schema.table()` do **not** await the callback | `async` callbacks are unsafe here                              |
| At least one queued index | `Blueprint.build()` returns immediately when no indexes were added   | `create()` / `table()` can become no-ops                       |
| Collection name           | All operations are collection-scoped                                 | Passed through to `Mongo.collection(name)` or `.drop()`        |

#### **The exact failure you will see without a configured client**

If `Schema` reaches `Mongo.collection(...)` before a client has been wired, RawMongo throws this exact error:

```text
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

> **Note**
> `Schema.create()` and `Schema.table()` do **not** always reach `Mongo.collection(...)`. If your callback adds no indexes, `build()` exits early and nothing happens at all.

---

### **2. Importing `Schema` Correctly**

The public package surface re-exports `Schema` from RawMongo’s top-level `index.js`. That is the stable entry point shown by the codebase.

```js picker
import { MongoClient, Schema } from '#rawmongo';
```

You do **not** instantiate `Schema`.

```js picker
// Correct
await Schema.create('users', (table) => {
  table.unique('email');
});

// Not how this module works
// const schema = new Schema();
```

#### **Why the top-level import matters**

RawMongo’s `index.js` explicitly re-exports:

```js picker
export { Schema } from './migration/schema.js';
```

That means `Schema` is intended to be consumed through the package’s public index, even though the implementation lives in `migration/schema.js`.

---

### **3. Recommended Bootstrap Path**

The cleanest path is:

1. create a `MongoClient`
2. call `await client.connect()`
3. use `Schema`
4. close the client when finished

That works because `MongoClient.connect()` automatically calls:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* `Mongo.setDbName(defaultDbFromUriPath)`

#### **Smallest working setup**

```js picker
import { MongoClient, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  await Schema.table('users', (table) => {
    table.index('email');
  });
} finally {
  await client.close();
}
```

#### **What this actually guarantees**

After `connect()`:

* `Schema` can resolve a live client through `Mongo`
* the default database becomes the URI path (`app` in the example above)
* `Schema.table('users', ...)` can call `createIndex(...)` on that collection

> **Note**
> If the URI has no database path, RawMongo falls back to `"test"` as the default database.

---

### **4. Quick Start: Native Raw Call vs `Schema` DSL**

`Schema` is a migration-oriented convenience layer. Under the hood, it ends up calling the raw collection’s `createIndex(...)`.

#### **Raw/native equivalent**

```js picker
import { MongoClient, Mongo } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  await Mongo.collection('users').createIndex(
    { email: 1 },
    { unique: true }
  );
} finally {
  await client.close();
}
```

#### **`Schema` equivalent**

```js picker
import { MongoClient, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  await Schema.create('users', (table) => {
    table.unique('email');
  });
} finally {
  await client.close();
}
```

#### **When to prefer each**

| Approach                                     | Use it when                                             | Tradeoff                       |
| -------------------------------------------- | ------------------------------------------------------- | ------------------------------ |
| Raw `Mongo.collection(...).createIndex(...)` | You want direct control and direct lower-layer behavior | More verbose                   |
| `Schema.create(...)` / `Schema.table(...)`   | You are writing migration or structure-management code  | Return values are not surfaced |

> **Warning**
> `Schema` does not return index names or raw command results. It waits for index creation, logs success or failure, and resolves.

---

### **5. Your First Useful `Schema` Call**

The most common first use is creating one or more indexes during deployment or migration.

#### **Create a collection-shaped migration step**

```js picker
import { MongoClient, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  await Schema.create('users', (table) => {
    table.unique('email');
    table.string('role').index();
    table.index({ created_at: -1 });
  });
} finally {
  await client.close();
}
```

#### **What happens internally**

This queues three index definitions:

| Call                              | Effective key spec   | Effective options  |
| --------------------------------- | -------------------- | ------------------ |
| `table.unique('email')`           | `{ email: 1 }`       | `{ unique: true }` |
| `table.string('role').index()`    | `{ role: 1 }`        | `{}`               |
| `table.index({ created_at: -1 })` | `{ created_at: -1 }` | `{}`               |

Then `build()` runs them sequentially using `await col.createIndex(...)`.

#### **What you should expect**

`Schema` logs successful index requests like this:

```text
└─ Indexed users: {"email":1}
└─ Indexed users: {"role":1}
└─ Indexed users: {"created_at":-1}
```

If you do not provide an explicit `name` option, lower layers generate one from the key spec, such as:

* `email_1`
* `role_1`
* `created_at_-1`

That generated name is not returned through `Schema`.

---

### **6. The Callback Contract Matters**

The callback argument is often named `table` in examples, and that is the safest mental model.

#### **It is not a raw `Collection`**

Even though the bundled migration example names the parameter `collection`, the actual runtime value is an internal `Blueprint` instance.

That means this is valid:

```js picker
await Schema.create('users', (table) => {
  table.index('email');
  table.unique('username');
});
```

But this is **not** what the callback is for:

```js picker
await Schema.create('users', (table) => {
  // Wrong mental model:
  // table.insertOne({ name: 'Alice' });
});
```

#### **Treat only these callback patterns as supported**

| Pattern                          | Supported?  | Notes                                                            |
| -------------------------------- | ----------- | ---------------------------------------------------------------- |
| `table.index('field')`           | ✅ Confirmed | Creates `{ field: 1 }`                                           |
| `table.index({ field: -1 })`     | ✅ Confirmed | Object key spec is passed through                                |
| `table.unique('field')`          | ✅ Confirmed | Shorthand for `index(..., { unique: true })`                     |
| `table.string('field').index()`  | ✅ Confirmed | Convenience shorthand                                            |
| `table.string('field').unique()` | ✅ Confirmed | Convenience shorthand                                            |
| `table.build()` inside callback  | ⚠️ Internal | Exists on the object, but not part of the stable public contract |

> **Warning**
> `table.string('field')` is a terminal convenience helper. Use it for one immediate `.index()` or `.unique()` call, not as a general fluent builder.

---

### **7. `async` Callbacks Are Unsafe Here**

This is one of the most important practical details in the file.

`Schema.create()` does this:

```js picker
if (callback) callback(blueprint);
await blueprint.build();
```

The callback is called, but never awaited. So this pattern is unsafe:

```js picker
await Schema.create('users', async (table) => {
  await Promise.resolve();
  table.unique('email');
});
```

Depending on timing, `build()` may run before the index is queued.

#### **Correct pattern**

Do all asynchronous work **before** calling `Schema.create()` or `Schema.table()`.

```js picker
const ttlSeconds = await Promise.resolve(0);

await Schema.table('sessions', (table) => {
  table.index('expires_at', { expireAfterSeconds: ttlSeconds });
});
```

> **Warning**
> Keep `Schema` callbacks synchronous. That is not just style guidance; it is required by the current implementation.

---

### **8. Choosing the Database**

`Schema` itself does not accept a database name. Database selection comes from `Mongo`.

#### **Default behavior**

If you connect with:

```js picker
const client = new MongoClient('mongodb://127.0.0.1:27017/app');
await client.connect();
```

Then `Schema` uses the `app` database by default.

If you connect with no path:

```js picker
const client = new MongoClient('mongodb://127.0.0.1:27017');
await client.connect();
```

Then RawMongo falls back to:

```text
test
```

#### **Override the database globally**

```js picker
import { MongoClient, Mongo, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017');

try {
  await client.connect();

  Mongo.setDbName('analytics');

  await Schema.table('events', (table) => {
    table.index({ created_at: -1 });
  });
} finally {
  await client.close();
}
```

#### **Important limitation**

This database override is global to `Mongo`. `Schema` does **not** support:

```js picker
Schema.table('events', callback, { dbName: 'analytics' });
```

There is no such per-call API in this file.

---

### **9. Common Quick-Start Patterns**

#### **9.1 Add a TTL-style index**

This mirrors the bundled sessions migration.

```js picker
await Schema.table('sessions', (table) => {
  table.index('expires_at', { expireAfterSeconds: 0 });
});
```

`Schema` itself does not interpret TTL semantics. It simply forwards the option object to `createIndex(...)`.

#### **9.2 Modify an existing collection**

```js picker
await Schema.table('orders', (table) => {
  table.index({ created_at: -1 });
  table.unique('order_number');
});
```

`Schema.table()` and `Schema.create()` use the same internal process. Choose the one that best communicates intent.

#### **9.3 Drop a collection safely during rollback**

```js picker
await Schema.drop('sessions');
```

If the namespace is already missing and the error message contains `"ns not found"`, `Schema.drop()` returns silently.

Any other error is rethrown.

> **Note**
> The missing-namespace handling is message-based, not error-code-based.

---

### **10. Using `Schema` Inside a Migration Class**

The bundled migration style is class-based and default-exported.

#### **Example migration file**

```js picker
import { Schema } from '#rawmongo';

export default class CreateSessionsCollection {
  async up() {
    await Schema.create('sessions', (table) => {
      table.index('expires_at', { expireAfterSeconds: 0 });
    });
  }

  async down() {
    await Schema.drop('sessions');
  }
}
```

#### **How this integrates with `Migrator`**

The provided `Migrator` implementation:

* looks in `./database/migrations`
* creates that directory if it does not exist
* loads `.js` files in alphabetical order
* dynamically imports each file
* instantiates the file’s `default` export
* calls `await instance.up()`
* records the migration filename in the `migrations` collection

#### **A practical limitation**

The current `Migrator` file only implements `run()` and only calls `up()`. It does **not** currently provide rollback execution.

So `down()` is still useful as a conventional migration pair, but rollback behavior is not implemented by the provided `Migrator` code in this snapshot.

---

### **11. What Can Surprise You on First Use**

| Situation                                                 | Why it happens                                            | What to do instead                                                                          |
| --------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `Schema.create(...)` seems to do nothing                  | No indexes were queued, so `build()` returned early       | Ensure the callback actually calls `index()`, `unique()`, or `string(...).index()/unique()` |
| Your callback behaves inconsistently                      | It was `async`, but `Schema` does not await it            | Move async work outside the callback                                                        |
| You try collection CRUD inside the callback               | The callback object is not a raw `Collection`             | Use raw `Mongo.collection(...)` outside the callback when needed                            |
| A declared index fails but the migration continues        | `build()` catches index errors, warns, and moves on       | Verify indexes after running, or use a lower-level fail-fast path                           |
| You land on the wrong database                            | `Schema` inherits the current `Mongo` DB name or `"test"` | Put the DB in the URI path, or call `Mongo.setDbName(...)`                                  |
| `Schema.drop()` succeeds even when the collection is gone | `"ns not found"` is explicitly ignored                    | This is expected rollback-friendly behavior                                                 |
| You want raw index metadata back                          | `Schema` discards lower-layer return values               | Use raw collection APIs if you need result objects                                          |

> **Warning**
> A successful `await Schema.create(...)` does **not** prove that every declared index was created successfully. The loop logs failures with `console.warn(...)` and then continues.

---

### **12. Summary**

To get started with `Schema`, connect a `MongoClient`, let `connect()` wire RawMongo’s shared `Mongo` state, and keep your `Schema` callbacks synchronous. Use `Schema.create()` and `Schema.table()` to queue indexes, use `Schema.drop()` for rollback-friendly collection removal, and remember that this module is intentionally thin: it provides migration ergonomics, not full collection management, not CRUD access, and not rich result objects.



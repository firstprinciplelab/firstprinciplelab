---
title: Frequently Asked Questions
description: CHAPTER 11 — Frequently Asked Questions
section: rawmongo-schema
docPath: rawmongo/schema
category: Frequently Asked Questions
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter answers the most common practical questions about `Schema`, using only behavior that is visible in the supplied code. The main theme is consistent across nearly every answer: `Schema` is intentionally thin. It provides a clean migration/indexing facade, but it inherits connection state, database targeting, and most operational behavior from the surrounding RawMongo stack.

### **1. FAQ Quick Reference**

| Question                                                         | Answer                                                                     |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Does `Schema.create()` explicitly create a collection?           | No. It builds indexes; it does not call `createCollection()` in this file. |
| Is `Schema.table()` different from `Schema.create()` at runtime? | No. Their implementations are effectively the same.                        |
| Can the callback be `async`?                                     | No safely. The callback is invoked but not awaited.                        |
| Can `table.unique()` accept `name` or TTL options?               | No. Use `table.index(..., { unique: true, ... })` instead.                 |
| What DB does `Schema` use?                                       | Shared `Mongo`/`Model` state, falling back to `"test"`.                    |
| Does `Schema` fail fast on index errors?                         | No. It warns and continues per index.                                      |
| Does `Schema.drop()` ignore every drop error?                    | No. It only suppresses `"ns not found"` errors.                            |
| Does `Schema` return index names or raw driver results?          | No. Public methods resolve `void`.                                         |

---

### **2. Direct Questions and Answers**

#### **Q1. Does `Schema.create()` explicitly create a collection?**

**Answer:** No. ✅ Confirmed.

`Schema.create(collectionName, callback)` does three things:

1. creates a `Blueprint`
2. invokes the callback if one exists
3. calls `await blueprint.build()`

There is **no** call to `Db.createCollection(...)`, `db.createCollection(...)`, or a raw `{ create: ... }` command in `schema.js`.

##### **What this means in practice**

```js picker
await Schema.create('users', (table) => {
  table.index('email');
});
```

This queues an index and later calls `createIndex(...)`. The code comment says indexing “auto-creates the collection,” but that behavior is not implemented inside `schema.js` itself. That outcome is delegated to lower layers and/or server behavior.

> **Warning**
> If deterministic collection creation matters by itself, use a lower-level API such as `db.createCollection(...)` first, then apply indexes with `Schema.table(...)`.

---

#### **Q2. Is `Schema.table()` different from `Schema.create()` at runtime?**

**Answer:** No meaningful runtime difference is implemented. ✅ Confirmed.

Both methods do the same thing:

```js picker
const blueprint = new Blueprint(collectionName);
if (callback) callback(blueprint);
await blueprint.build();
```

##### **How to choose between them**

Use:

* `Schema.create(...)` when the migration step reads like initial setup
* `Schema.table(...)` when the migration step reads like modifying an existing collection

That distinction is semantic and readability-based, not behavioral.

---

#### **Q3. What exactly is the callback argument inside `Schema.create()` or `Schema.table()`?**

**Answer:** It is an internal `Blueprint`, not a raw `Collection`. ✅ Confirmed.

Inside the callback, the supported operations are the builder-style methods implemented on `Blueprint`:

* `table.index(...)`
* `table.unique(...)`
* `table.string(...).index()`
* `table.string(...).unique()`

##### **Correct usage**

```js picker
await Schema.table('users', (table) => {
  table.index('email');
  table.unique('username');
});
```

##### **Wrong mental model**

```js picker
await Schema.table('users', (table) => {
  // Not what the callback object is for:
  // await table.insertOne({ name: 'Alice' });
});
```

The callback argument is not documented or exported as a raw driver object. Treat it as a schema/index declaration builder only.

---

#### **Q4. Can the callback be `async`?**

**Answer:** No safely. ✅ Confirmed.

`Schema` invokes the callback like this:

```js picker
if (callback) callback(blueprint);
await blueprint.build();
```

The returned promise from an `async` callback is ignored.

##### **Unsafe pattern**

```js picker
await Schema.table('users', async (table) => {
  await Promise.resolve();
  table.unique('email');
});
```

`build()` can run before `table.unique('email')` executes.

##### **Safe pattern**

```js picker
const ttlSeconds = await Promise.resolve(0);

await Schema.table('sessions', (table) => {
  table.index('expires_at', {
    expireAfterSeconds: ttlSeconds
  });
});
```

> **Warning**
> Keep `Schema` callbacks synchronous.

---

#### **Q5. Can `table.unique()` or `table.string(...).unique()` accept extra options like `name`?**

**Answer:** No. ✅ Confirmed.

`unique(columns)` is implemented as:

```js picker
return this.index(columns, { unique: true });
```

So it hardcodes exactly one option object: `{ unique: true }`.

Likewise, `string(column).unique()` just delegates to `this.unique(column)`.

##### **This does not work as a supported API**

```js picker
table.unique('email', { name: 'email_unique' });
table.string('email').unique({ name: 'email_unique' });
```

Those extra arguments are not consumed by the implementation.

##### **Correct way to create a named unique index**

```js picker
table.index('email', {
  unique: true,
  name: 'email_unique'
});
```

---

#### **Q6. Does `table.string('field')` create a field definition?**

**Answer:** No. ✅ Confirmed.

Despite the name, `string(column)` does **not** create a MongoDB field, schema property, or collection column. It only returns a tiny helper object with two methods:

* `.index()`
* `.unique()`

##### **What it is for**

```js picker
await Schema.table('users', (table) => {
  table.string('role').index();
});
```

That is just shorthand for:

```js picker
table.index('role');
```

##### **What it is not**

It is not a document schema system, and it does not persist any type information.

> **Note**
> The helper comment says “proxy,” but the implementation returns a plain object literal, not a JavaScript `Proxy`.

---

#### **Q7. What database does `Schema` actually target?**

**Answer:** It uses shared RawMongo state, not per-call state. ✅ Confirmed.

`Blueprint.build()` resolves the collection through:

```js picker
Mongo.collection(this.collectionName)
```

That means the effective target comes from `Mongo`’s resolution rules:

| Resource      | Resolution order                             |
| ------------- | -------------------------------------------- |
| Client        | `Mongo._client` → `Model._client`            |
| Database name | `Mongo._dbName` → `Model._dbName` → `"test"` |

##### **Most common setup path**

`MongoClient.connect()` automatically sets:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* `Model._dbName = defaultDbFromUri`
* `Mongo.setDbName(defaultDbFromUri)`

So the database in the connection string path usually becomes the DB `Schema` uses.

##### **Important limitation**

`Schema` does **not** accept:

* `client`
* `dbName`
* `session`

as per-call options.

> **Warning**
> If you do not set the intended DB explicitly through the connection URI or `Mongo.setDbName(...)`, `Schema` can fall back to `"test"`.

---

#### **Q8. What happens if an index creation fails?**

**Answer:** `Schema` warns and continues. ✅ Confirmed.

Inside `Blueprint.build()`:

```js picker
for (const idx of this.indexes) {
  try {
    await col.createIndex(idx.key, idx.options);
    console.log(...);
  } catch (e) {
    console.warn(...);
  }
}
```

##### **Operational consequence**

One failed index does **not** abort the loop. Later queued indexes still run.

##### **What a resolved call really means**

A resolved `await Schema.table(...)` means the loop finished. It does **not** mean every declared index succeeded.

##### **When to avoid this behavior**

Use lower-level APIs when you want strict fail-fast behavior:

```js picker
await Mongo.collection('users').createIndex(
  { email: 1 },
  { unique: true, name: 'email_unique' }
);
```

> **Warning**
> This is one of the most important production facts about `Schema`.

---

#### **Q9. Does `Schema` return created index names, metadata, or raw command results?**

**Answer:** No. ✅ Confirmed.

All three public methods are command-style methods that resolve `Promise<void>`:

* `Schema.create(...)`
* `Schema.table(...)`
* `Schema.drop(...)`

They do not return:

* index names
* raw `createIndex()` command results
* a build summary
* a list of failed indexes

##### **How to verify results**

Use lower-layer collection methods after the schema step:

```js picker
const indexes = await Mongo.collection('users').listIndexes();
const info = await Mongo.collection('users').indexInformation();
```

This is the correct way to confirm what actually exists.

---

#### **Q10. What happens if I call `Schema` before connecting a client?**

**Answer:** It depends on whether the call actually reaches collection resolution. ✅ Confirmed.

If at least one index is queued, `build()` eventually calls `Mongo.collection(...)`. If no client is configured there, RawMongo throws:

```text
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

##### **Subtle edge case**

An empty schema call may resolve without error:

```js picker
await Schema.table('users', () => {});
```

That happens because `build()` returns early when `this.indexes.length === 0`.

##### **Recommended rule**

Always connect first:

```js picker
const client = new MongoClient('mongodb://127.0.0.1:27017/app');
await client.connect();
```

That is the intended setup path.

---

#### **Q11. Does `Schema.drop()` ignore all drop failures?**

**Answer:** No. ✅ Confirmed.

`Schema.drop(collectionName)` only swallows errors when:

```js picker
e.message.includes('ns not found')
```

##### **Ignored case**

A missing namespace with that error message substring.

##### **Not ignored**

Anything else, including:

* auth failures
* connectivity failures
* permission problems
* differently worded errors

##### **Why this matters**

`Schema.drop()` is rollback-friendly, but only for one narrow case.

> **Warning**
> The missing-collection behavior is message-based, not error-code-based.

---

#### **Q12. Can I import or depend on `Blueprint` directly?**

**Answer:** No as a public API. ✅ Confirmed.

`Blueprint` is an internal class in `schema.js`. It is not exported.

##### **What is public**

Only `Schema` is exported from the module and re-exported from the package entrypoint.

##### **What this means**

You may observe `Blueprint` behavior through the callback object, but you should not treat it as a stable import surface.

---

#### **Q13. Can I use `Schema` safely with multiple clients or databases in the same process?**

**Answer:** Only with care, and it is not a great fit for per-call isolation. ✅ Confirmed from the architecture.

Because `Schema` always resolves work through shared static state on `Mongo` and `Model`, it has no per-call client or DB override.

##### **What that means**

If one part of the process changes the shared defaults, later `Schema` calls follow those new defaults.

##### **Best fit**

`Schema` works best when the process has:

* one connected client
* one intended default database
* controlled migration/setup execution

##### **Poor fit**

It is a weaker fit for:

* multi-tenant request-time DB switching
* strict per-request client isolation
* concurrent schema routing across many active targets

---

#### **Q14. Can I use `Schema` through `Migrator` for both `up()` and `down()`?**

**Answer:** You can write both, but the provided `Migrator` only runs `up()`. ✅ Confirmed.

The visible `Migrator.run()` implementation:

* loads migration files
* instantiates the default export
* calls `await instance.up()`
* records the migration

There is no rollback runner in the provided file.

##### **Practical implication**

This is valid migration authoring:

```js picker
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

But in this code snapshot, `down()` is conventional rather than automatically executed by `Migrator`.

---

#### **Q15. Is `Schema` browser-compatible?**

**Answer:** Not as part of this stack. ✅ Confirmed at the project/runtime level.

`schema.js` itself is small, but its execution path depends on RawMongo’s server-side driver stack, which uses Node-specific pieces such as:

* `node:net`
* `node:tls`
* `node:crypto`
* `fs`
* `path`
* Node `EventEmitter`

##### **Practical meaning**

Use `Schema` in:

* server scripts
* migration runners
* deployment tooling
* Node-based startup/admin tasks

Do not treat it as a browser runtime API.

---

#### **Q16. How should I verify a critical migration that uses `Schema`?**

**Answer:** Run `Schema`, then inspect actual indexes explicitly. ✅ Confirmed best practice from the available code.

Because `Schema` returns `void` and can warn-and-continue on per-index failures, explicit verification is the safest pattern.

##### **Example**

```js picker
await Schema.table('users', (table) => {
  table.index('email', { unique: true, name: 'email_unique' });
});

const indexes = await Mongo.collection('users').listIndexes();
const names = indexes.map(i => i.name);

if (!names.includes('email_unique')) {
  throw new Error('Migration verification failed: email_unique was not created');
}
```

This turns `Schema` from a best-effort DSL into a stricter operational workflow.

---

### **3. Final Takeaway**

The FAQ reduces to a few stable rules:

* `Schema` is thin
* `Schema` is static/global-state driven
* callbacks must stay synchronous
* `create()` and `table()` are semantic aliases
* `unique()` and `string()` are convenience helpers, not full configuration APIs
* `drop()` is tolerant only for missing namespaces
* successful resolution does not guarantee every index succeeded
* verification belongs at the lower collection layer

That is exactly why `Schema` is useful: it keeps migration code short. It is also exactly why it needs disciplined usage in production: the ergonomics are high, but the safety guarantees are intentionally minimal.



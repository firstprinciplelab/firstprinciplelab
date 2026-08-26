---
title: Index Declaration Semantics
description: CHAPTER 18 — Index Declaration Semantics and Transformation Reference
section: rawmongo-schema
docPath: rawmongo/schema
category: Index Declaration Semantics
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents exactly how `Schema` declarations transform from callback DSL calls into lower-level RawMongo index commands. It is a source-level reference for reviewers who need to answer questions like:

* “What does this `table.index(...)` call actually send?”
* “When is `{ field: 1 }` generated?”
* “Where does the index name come from?”
* “Does `unique()` support options?”
* “Is this one command or many commands?”

`schema.js` has a small API surface, but its transformations are important because migration files can look more declarative than they really are. The executable behavior is: collect `{ key, options }` entries in a `Blueprint`, then sequentially call `col.createIndex(idx.key, idx.options)` for each queued entry. 

---

### **1. Transformation Pipeline**

Every `Schema.create()` or `Schema.table()` call follows the same transformation pipeline.

```text picker
User migration code
    |
    v
Schema.create(...) / Schema.table(...)
    |
    v
new Blueprint(collectionName)
    |
    v
callback(blueprint)
    |
    +--> table.index(...)
    +--> table.unique(...)
    +--> table.string(...).index()
    +--> table.string(...).unique()
    |
    v
Blueprint.indexes = [
  { key, options },
  { key, options }
]
    |
    v
Blueprint.build()
    |
    v
Mongo.collection(collectionName)
    |
    v
for each queued entry:
  await col.createIndex(key, options)
```

`Schema.create()` and `Schema.table()` both create a `Blueprint`, invoke the callback synchronously when present, and call `await blueprint.build()`. `Blueprint.build()` short-circuits when no indexes were queued; otherwise it resolves the collection through `Mongo.collection(...)` and loops through the queued index entries one at a time. 

> **Warning**
> The `Blueprint` comment says definitions are applied “in batch,” but the implementation uses a sequential `for...of` loop with one awaited `createIndex(...)` call per queued entry. 

---

### **2. Declaration-to-Queue Transformations**

The first transformation happens inside the callback. Nothing is sent to MongoDB during this phase.

#### **2.1 `table.index(columns, options = {})`**

`index()` is the primitive operation.

```js picker
table.index(columns, options = {});
```

##### **Transformation rule**

| `columns` input | Queued `key`              | Queued `options`         |
| --------------- | ------------------------- | ------------------------ |
| string          | `{ [columns]: 1 }`        | provided options or `{}` |
| object          | the same object reference | provided options or `{}` |

##### **Examples**

```js picker
table.index('email');
```

Queues:

```js picker
{
  key: { email: 1 },
  options: {}
}
```

```js picker
table.index({ created_at: -1 }, { name: 'created_at_desc' });
```

Queues:

```js picker
{
  key: { created_at: -1 },
  options: { name: 'created_at_desc' }
}
```

`index()` returns `this`, so the underlying `Blueprint` remains chainable. 

---

#### **2.2 `table.unique(columns)`**

`unique()` is only a convenience wrapper.

```js picker
table.unique(columns);
```

##### **Transformation rule**

```js picker
table.unique(columns)
```

is equivalent to:

```js picker
table.index(columns, { unique: true });
```

##### **Example**

```js picker
table.unique('email');
```

Queues:

```js picker
{
  key: { email: 1 },
  options: { unique: true }
}
```

> **Warning**
> `unique()` does not accept or merge an options object. Use `index(columns, { unique: true, name: '...' })` when you need a named unique index. 

---

#### **2.3 `table.string(column).index()`**

`string()` does not queue anything by itself. It returns a helper object with `.index()` and `.unique()` closures.

```js picker
table.string('role').index();
```

##### **Transformation rule**

```js picker
table.string(column).index()
```

is equivalent to:

```js picker
table.index(column);
```

##### **Example**

```js picker
table.string('role').index();
```

Queues:

```js picker
{
  key: { role: 1 },
  options: {}
}
```

> **Note**
> The helper is a plain object literal, not a JavaScript `Proxy`. It exists only to support shorthand chaining. 

---

#### **2.4 `table.string(column).unique()`**

```js picker
table.string('username').unique();
```

##### **Transformation rule**

```js picker
table.string(column).unique()
```

is equivalent to:

```js picker
table.unique(column);
```

which is equivalent to:

```js picker
table.index(column, { unique: true });
```

##### **Example**

```js picker
table.string('username').unique();
```

Queues:

```js picker
{
  key: { username: 1 },
  options: { unique: true }
}
```

---

### **3. Queue-to-Command Transformations**

After the callback returns, `Blueprint.build()` executes the queued entries.

#### **3.1 Schema build step**

For every queued entry:

```js picker
{ key, options }
```

`build()` calls:

```js picker
await col.createIndex(key, options);
```

It then logs success or warns on failure and continues. 

#### **3.2 Lower-layer index command path**

The lower path is:

```text picker
Collection.createIndex(key, options)
    ->
Db.createIndex(collectionName, key, options)
    ->
Db.createIndexes(collectionName, [{ key, ...options }])
```

`Db.createIndexes(...)` sends a `createIndexes` command and generates an index name when one is not supplied. 

#### **3.3 Effective index spec shape**

A queued entry like this:

```js picker
{
  key: { email: 1 },
  options: { unique: true, name: 'email_unique' }
}
```

becomes a lower-layer index spec shaped like this:

```js picker
{
  key: { email: 1 },
  unique: true,
  name: 'email_unique'
}
```

That is because `Db.createIndex(...)` passes `[{ key: indexSpec, ...options }]` into `Db.createIndexes(...)`. 

---

### **4. Complete Declaration Matrix**

This table shows the practical expansion of common `Schema` declarations.

| User declaration                                               | Queued `key`                       | Queued `options`                         | Effective lower index spec                                                     |
| -------------------------------------------------------------- | ---------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------ |
| `table.index('email')`                                         | `{ email: 1 }`                     | `{}`                                     | `{ key: { email: 1 }, name: 'email_1' }`                                       |
| `table.index('email', { name: 'email_idx' })`                  | `{ email: 1 }`                     | `{ name: 'email_idx' }`                  | `{ key: { email: 1 }, name: 'email_idx' }`                                     |
| `table.unique('email')`                                        | `{ email: 1 }`                     | `{ unique: true }`                       | `{ key: { email: 1 }, unique: true, name: 'email_1' }`                         |
| `table.index('email', { unique: true, name: 'email_unique' })` | `{ email: 1 }`                     | `{ unique: true, name: 'email_unique' }` | `{ key: { email: 1 }, unique: true, name: 'email_unique' }`                    |
| `table.index({ created_at: -1 })`                              | `{ created_at: -1 }`               | `{}`                                     | `{ key: { created_at: -1 }, name: 'created_at_-1' }`                           |
| `table.index({ tenant_id: 1, created_at: -1 })`                | `{ tenant_id: 1, created_at: -1 }` | `{}`                                     | `{ key: { tenant_id: 1, created_at: -1 }, name: 'tenant_id_1_created_at_-1' }` |
| `table.string('role').index()`                                 | `{ role: 1 }`                      | `{}`                                     | `{ key: { role: 1 }, name: 'role_1' }`                                         |
| `table.string('username').unique()`                            | `{ username: 1 }`                  | `{ unique: true }`                       | `{ key: { username: 1 }, unique: true, name: 'username_1' }`                   |
| `table.index('expires_at', { expireAfterSeconds: 0 })`         | `{ expires_at: 1 }`                | `{ expireAfterSeconds: 0 }`              | `{ key: { expires_at: 1 }, expireAfterSeconds: 0, name: 'expires_at_1' }`      |

> **Note**
> Generated names are produced below `Schema`, in `Db.createIndexes(...)`, when `name` is missing. The generation joins key-direction pairs such as `email_1` and `tenant_id_1_created_at_-1`. 

---

### **5. Name Generation Rules**

`Schema` itself never names indexes. It only forwards keys and options.

If an index spec reaches `Db.createIndexes(...)` without a `name`, the `Db` layer generates one from the key object.

#### **Generated-name examples**

| Key spec                           | Generated name              |
| ---------------------------------- | --------------------------- |
| `{ email: 1 }`                     | `email_1`                   |
| `{ created_at: -1 }`               | `created_at_-1`             |
| `{ tenant_id: 1, email: 1 }`       | `tenant_id_1_email_1`       |
| `{ tenant_id: 1, created_at: -1 }` | `tenant_id_1_created_at_-1` |

#### **Recommended production rule**

For operationally important indexes, specify `name` yourself:

```js picker
await Schema.table('users', (table) => {
  table.index('email', {
    unique: true,
    name: 'email_unique'
  });
});
```

This avoids relying on generated names when later verifying, dropping, hiding, or referencing an index.

---

### **6. Option Semantics**

`Schema` does not maintain a whitelist of index options. It stores and forwards the `options` object you provide to `table.index(...)`.

#### **Option behavior table**

| Option pattern                      | Consumed by `Schema`?            | Forwarded? | Notes                                                                |
| ----------------------------------- | -------------------------------- | ---------- | -------------------------------------------------------------------- |
| `{ unique: true }`                  | No special handling in `index()` | Yes        | `unique()` creates exactly this object                               |
| `{ name: '...' }`                   | No                               | Yes        | Used below `Schema` to avoid generated names                         |
| `{ expireAfterSeconds: 0 }`         | No                               | Yes        | Used by the bundled sessions migration                               |
| Any other field                     | No                               | Yes        | Acceptance depends on lower layers/server behavior                   |
| Extra arg to `unique()`             | No                               | No         | `unique()` has only one parameter in implementation                  |
| Extra arg to `string(...).unique()` | No                               | No         | Helper closure calls `this.unique(column)` with no option forwarding |

The bundled sessions migration proves the intended TTL-style forwarding pattern by calling `collection.index('expires_at', { expireAfterSeconds: 0 })`. 

> **Warning**
> If you need an option to be forwarded, call `table.index(columns, options)` directly. Do not pass extra arguments to `unique()` or the `string()` helper methods.

---

### **7. Chaining Semantics**

Chaining works because `index()` and `unique()` return the `Blueprint`.

#### **Supported chaining**

```js picker
await Schema.table('users', (table) => {
  table
    .index('email')
    .unique('username')
    .string('role').index()
    .string('handle').unique();
});
```

#### **How that chain works**

```text picker
table.index('email')
    -> returns Blueprint

.unique('username')
    -> calls index(...), returns Blueprint

.string('role')
    -> returns helper object

.index()
    -> helper calls Blueprint.index('role'), returns Blueprint

.string('handle')
    -> called on Blueprint again

.unique()
    -> helper calls Blueprint.unique('handle'), returns Blueprint
```

#### **Unsupported mental model**

This is not a schema-field builder:

```js picker
table.string('role');
```

By itself, that queues nothing. It only returns a helper object. If the return value is ignored, no index declaration is added.

> **Warning**
> `table.string('field')` without `.index()` or `.unique()` is a no-op from the perspective of `Blueprint.indexes`.

---

### **8. Execution Order Semantics**

The queue preserves declaration order.

```js picker
await Schema.table('users', (table) => {
  table.index('email', { name: 'email_idx' });
  table.index('username', { name: 'username_idx' });
  table.index({ created_at: -1 }, { name: 'created_at_desc' });
});
```

Execution order:

```text picker
1. createIndex({ email: 1 }, { name: 'email_idx' })
2. createIndex({ username: 1 }, { name: 'username_idx' })
3. createIndex({ created_at: -1 }, { name: 'created_at_desc' })
```

The implementation uses `this.indexes.push(...)` during declaration and a `for...of` loop during execution. 

#### **Failure order behavior**

If the first index fails, the second and third are still attempted.

```text picker
1. first createIndex fails -> console.warn(...)
2. second createIndex runs
3. third createIndex runs
```

This is best-effort behavior, not transactional behavior.

---

### **9. Empty Declaration Semantics**

An empty declaration is a no-op inside `schema.js`.

```js picker
await Schema.create('users');
await Schema.create('users', () => {});
await Schema.table('users', () => {});
```

Because `build()` starts with:

```js picker
if (this.indexes.length === 0) return;
```

these calls do not resolve a collection and do not send any database command through `Schema`. 

> **Warning**
> This is why `Schema.create('users', () => {})` does not prove collection creation. No queued indexes means no `Mongo.collection(...)` call from `Blueprint.build()`.

---

### **10. Drop Semantics Are Separate**

`Schema.drop(collectionName)` does not use `Blueprint`, does not inspect indexes, and does not share the declaration pipeline.

```js picker
await Schema.drop('sessions');
```

Actual behavior:

```text picker
Mongo.collection('sessions').drop()
    |
    +-- success -> resolve undefined
    |
    +-- error message includes "ns not found" -> resolve undefined
    |
    +-- any other error -> throw
```

The implementation catches only the missing-namespace string case and rethrows everything else. 

#### **Do not confuse these operations**

| Operation                                             | Meaning                                          |
| ----------------------------------------------------- | ------------------------------------------------ |
| `Schema.drop('users')`                                | Drop the entire collection                       |
| `Mongo.collection('users').dropIndex('email_unique')` | Drop one index                                   |
| `Mongo.collection('users').dropIndexes()`             | Drop indexes through the collection-level helper |

Use `Schema.drop(...)` only when the migration owns the collection lifecycle.

---

### **11. Review Rules for Index Declarations**

Use these rules when reviewing migration code that uses `Schema`.

#### **Safe declaration checklist**

| Review item        | Good pattern                                                      | Risky pattern                                                            |
| ------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Named unique index | `table.index('email', { unique: true, name: 'email_unique' })`    | `table.unique('email')` when later verification depends on a stable name |
| Descending index   | `table.index({ created_at: -1 })`                                 | `table.index('created_at')` when descending was intended                 |
| Compound index     | `table.index({ tenant_id: 1, email: 1 })`                         | Multiple single-field indexes when compound behavior was intended        |
| TTL-style index    | `table.index('expires_at', { expireAfterSeconds: 0 })`            | `table.string('expires_at').index({ expireAfterSeconds: 0 })`            |
| Callback timing    | Synchronous callback                                              | `async (table) => { await ... }`                                         |
| Empty create       | Explicit lower-level `createCollection(...)` if existence matters | `Schema.create('x', () => {})`                                           |

---

### **12. Copy/Paste Expansion Examples**

#### **12.1 Named unique index**

Declaration:

```js picker
await Schema.table('users', (table) => {
  table.index('email', {
    unique: true,
    name: 'email_unique'
  });
});
```

Equivalent conceptual lower call:

```js picker
await Mongo.collection('users').createIndex(
  { email: 1 },
  { unique: true, name: 'email_unique' }
);
```

Effective lower index spec:

```js picker
{
  key: { email: 1 },
  unique: true,
  name: 'email_unique'
}
```

---

#### **12.2 Compound descending index**

Declaration:

```js picker
await Schema.table('orders', (table) => {
  table.index(
    { tenant_id: 1, created_at: -1 },
    { name: 'tenant_created_at_desc' }
  );
});
```

Equivalent conceptual lower call:

```js picker
await Mongo.collection('orders').createIndex(
  { tenant_id: 1, created_at: -1 },
  { name: 'tenant_created_at_desc' }
);
```

Effective lower index spec:

```js picker
{
  key: { tenant_id: 1, created_at: -1 },
  name: 'tenant_created_at_desc'
}
```

---

#### **12.3 TTL-style sessions index**

Declaration:

```js picker
await Schema.create('sessions', (table) => {
  table.index('expires_at', {
    expireAfterSeconds: 0
  });
});
```

Equivalent conceptual lower call:

```js picker
await Mongo.collection('sessions').createIndex(
  { expires_at: 1 },
  { expireAfterSeconds: 0 }
);
```

Effective lower index spec if no name is supplied:

```js picker
{
  key: { expires_at: 1 },
  expireAfterSeconds: 0,
  name: 'expires_at_1'
}
```

This mirrors the bundled sessions migration’s use of `Schema.create('sessions', ...)` with an `expires_at` TTL-style index declaration. 

---

### **13. Common Mis-expansions**

These are mistakes caused by assuming the DSL is richer than it is.

#### **13.1 Assuming `unique()` accepts options**

```js picker
table.unique('email', { name: 'email_unique' });
```

Actual effect:

```js picker
table.unique('email');
```

The second argument is ignored because `unique(columns)` only accepts and uses `columns`.

Correct form:

```js picker
table.index('email', {
  unique: true,
  name: 'email_unique'
});
```

---

#### **13.2 Assuming `string(...).index(options)` forwards options**

```js picker
table.string('expires_at').index({ expireAfterSeconds: 0 });
```

Actual effect:

```js picker
table.index('expires_at');
```

The helper’s `.index()` closure takes no arguments and calls `this.index(column)`.

Correct form:

```js picker
table.index('expires_at', {
  expireAfterSeconds: 0
});
```

---

#### **13.3 Assuming `Schema.create()` always creates a collection**

```js picker
await Schema.create('users', () => {});
```

Actual effect:

```text picker
Blueprint has zero indexes
    ->
build() returns immediately
    ->
no Mongo.collection(...) call
```

Correct form when explicit collection creation matters:

```js picker
const db = client.db('app');
await db.createCollection('users');
```

`Db.createCollection(name, options = {})` sends a `{ create: name, ...options }` command. 

---

### **14. Summary**

`Schema` declarations have deterministic transformations:

* string columns become ascending single-field key specs
* object columns are forwarded as key specs
* `options` are forwarded only through `table.index(...)`
* `unique()` hardcodes `{ unique: true }`
* `string()` is only shorthand for immediate `.index()` or `.unique()`
* queued declarations preserve order
* `build()` sends one awaited `createIndex(...)` call per queued entry
* missing index names are generated below `Schema`
* empty `create()` / `table()` calls are no-ops
* `drop()` is a separate direct collection-drop path

When reviewing or writing migrations, the safest habit is to expand each declaration mentally into:

```js picker
Mongo.collection(collectionName).createIndex(key, options)
```

If that lower call is not what you intended, use a different `Schema` declaration or drop to the lower-level RawMongo API.


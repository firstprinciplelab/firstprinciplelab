---
title: Known Limitations
description: CHAPTER 19 — Known Limitations, Non-Goals, and Design Boundaries
section: rawmongo-schema
docPath: rawmongo/schema
category: Known Limitations
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents what `Schema` deliberately does **not** do. These boundaries matter because `schema.js` uses familiar schema/migration words—`create`, `table`, `string`, `unique`—but the implementation is intentionally much narrower than a full database schema-management system.

The safest way to use `Schema` is to understand it as:

```text picker
a small migration-time index declaration facade
```

not as:

```text picker
a full MongoDB collection-definition, validation, migration, rollback, or schema engine
```

---

### **1. Non-Goal Summary**

`Schema` has a compact purpose: define indexes through a callback-local builder and drop collections by name.

Everything else is outside its current contract.

| Area                                    | Supported by `Schema`? | Current boundary                                              |
| --------------------------------------- | ---------------------- | ------------------------------------------------------------- |
| Declare indexes                         | ✅ Yes                  | Via `index()`, `unique()`, and `string(...).index()/unique()` |
| Drop a collection                       | ✅ Yes                  | Via `Schema.drop(collectionName)`                             |
| Explicitly create a collection          | ❌ No                   | `Schema.create()` does not call `createCollection()`          |
| Define document fields                  | ❌ No                   | `string()` is only an index-helper shortcut                   |
| Validate documents                      | ❌ No                   | Validation belongs outside `schema.js`                        |
| Diff existing schema state              | ❌ No                   | No index inspection before creation                           |
| Guarantee idempotency                   | ❌ No                   | Replays queued declarations                                   |
| Fail fast on index failure              | ❌ No                   | Warns and continues per index                                 |
| Return operation metadata               | ❌ No                   | Public methods resolve `void`                                 |
| Support rollback orchestration          | ❌ No                   | `Schema` provides `drop()`, but no migration rollback runner  |
| Accept per-call client/database/session | ❌ No                   | Uses shared `Mongo` resolution                                |
| Batch multiple indexes into one command | ❌ No                   | Loops one `createIndex()` call at a time                      |

> **Warning**
> The module’s API is intentionally smaller than its naming might suggest. Treat method names as migration DSL terms, not as full database DDL guarantees.

---

### **2. `Schema.create()` Is Not Full Collection Creation**

The most important boundary is the name `create()`.

#### **What users may assume**

```js picker
await Schema.create('users', () => {});
```

A user may reasonably expect this to create a collection named `users`.

#### **What the implementation does**

If no indexes are queued, the internal `Blueprint.build()` method returns immediately.

That means this is a no-op inside `schema.js`:

```js picker
await Schema.create('users', () => {});
```

And so is this:

```js picker
await Schema.create('users');
```

#### **Correct pattern when collection existence matters**

```js picker
const db = client.db('app');

await db.createCollection('users');

await Schema.table('users', (table) => {
  table.index('email', {
    unique: true,
    name: 'email_unique'
  });
});
```

#### **Design boundary**

| Concern                       | `Schema.create()` | Lower-level `db.createCollection()` |
| ----------------------------- | ----------------- | ----------------------------------- |
| Creates `Blueprint`           | ✅ Yes             | ❌ No                                |
| Invokes index callback        | ✅ Yes             | ❌ No                                |
| Explicitly creates collection | ❌ No              | ✅ Yes                               |
| Accepts collection options    | ❌ No              | ✅ Yes                               |
| Returns collection metadata   | ❌ No              | Lower-layer behavior                |

> **Rule**
> Use `Schema.create()` for initial index declarations. Use `db.createCollection(...)` when collection creation itself is the operation.

---

### **3. `string()` Is Not a Field-Type Declaration**

`string(column)` is easy to misread because it sounds like a schema field definition.

#### **What users may assume**

```js picker
table.string('email');
```

A user may assume this declares an `email` field of type string.

#### **What the implementation does**

`string(column)` only returns a helper object with:

```js picker
{
  index: () => this.index(column),
  unique: () => this.unique(column)
}
```

By itself, it queues nothing.

#### **No-op example**

```js picker
await Schema.table('users', (table) => {
  table.string('email');
});
```

That does not add a field, does not add validation, and does not add an index.

#### **Valid helper usage**

```js picker
await Schema.table('users', (table) => {
  table.string('email').unique();
});
```

This queues a unique index on `{ email: 1 }`.

#### **Design boundary**

| Desired behavior                   | Supported?           | Correct surface                         |
| ---------------------------------- | -------------------- | --------------------------------------- |
| Define a string field              | ❌ No                 | Model/validator layer, if used          |
| Require a string type              | ❌ No                 | Validator/model validation              |
| Create a one-field ascending index | ✅ Yes                | `table.string('field').index()`         |
| Create a one-field unique index    | ✅ Yes                | `table.string('field').unique()`        |
| Create a named string-field index  | ❌ Not through helper | `table.index('field', { name: '...' })` |

> **Warning**
> `table.string('field')` is a shorthand entry point for index declarations only. It is not a document schema declaration.

---

### **4. `unique()` Is Not a Full Options API**

`unique(columns)` exists for convenience, but it is intentionally narrow.

#### **Current behavior**

```js picker
table.unique('email');
```

is equivalent to:

```js picker
table.index('email', { unique: true });
```

#### **Unsupported assumption**

```js picker
table.unique('email', {
  name: 'email_unique'
});
```

The second argument is not part of the implemented signature.

#### **Correct pattern**

```js picker
table.index('email', {
  unique: true,
  name: 'email_unique'
});
```

#### **Design boundary**

| Need                                     | Use                                                   |
| ---------------------------------------- | ----------------------------------------------------- |
| Bare unique one-field index              | `table.unique('email')`                               |
| Bare unique compound index               | `table.unique({ tenant_id: 1, email: 1 })`            |
| Named unique index                       | `table.index(columns, { unique: true, name: '...' })` |
| TTL plus uniqueness or any mixed options | `table.index(columns, options)`                       |

> **Rule**
> The moment an index needs any option besides `{ unique: true }`, use `table.index(...)`.

---

### **5. `Schema` Is Not a Validation Layer**

`schema.js` never validates documents.

It does not define:

* required fields
* default values
* type checks
* enum checks
* object shape checks
* pre-save validation
* operator filtering
* document sanitization

#### **Incorrect expectation**

```js picker
await Schema.create('users', (table) => {
  table.string('email').unique();
});
```

This does **not** mean inserted user documents must contain a string `email`.

It only means `Schema` queues a unique index declaration for the `email` field.

#### **Boundary table**

| Validation feature     | Present in `schema.js`? |
| ---------------------- | ----------------------- |
| Required fields        | ❌ No                    |
| Type checking          | ❌ No                    |
| Default values         | ❌ No                    |
| Custom validators      | ❌ No                    |
| Document normalization | ❌ No                    |
| Index declarations     | ✅ Yes                   |

> **Note**
> If an application needs document validation, use the RawMongo validation/model layer or application-level validation. Do not rely on `Schema`.

---

### **6. `Schema` Is Not a Schema Diff Engine**

`Schema` does not inspect the current collection state before issuing index commands.

#### **What it does not do**

Before creating an index, `Schema` does not:

* call `listIndexes()`
* compare existing index names
* compare key specs
* compare index options
* remove stale indexes
* rename indexes
* generate a migration plan
* produce a diff report

#### **Current behavior**

```js picker
await Schema.table('users', (table) => {
  table.index('email', {
    unique: true,
    name: 'email_unique'
  });
});
```

This simply queues and attempts the index creation through the lower collection path.

#### **Manual diff pattern**

When diffing matters, inspect first:

```js picker
const indexes = await Mongo.collection('users').listIndexes();
const names = new Set(indexes.map((idx) => idx.name));

if (!names.has('email_unique')) {
  await Mongo.collection('users').createIndex(
    { email: 1 },
    { unique: true, name: 'email_unique' }
  );
}
```

#### **Design boundary**

| Capability                | `Schema` behavior                |
| ------------------------- | -------------------------------- |
| Desired-state declaration | Partial: index declarations only |
| Existing-state inspection | ❌ Not implemented                |
| Automatic reconciliation  | ❌ Not implemented                |
| Drift detection           | ❌ Not implemented                |
| Manual verification       | ✅ Possible via lower-level APIs  |

> **Tip**
> Pair `Schema` with `listIndexes()` when deployment correctness depends on actual index state.

---

### **7. `Schema` Is Not Fail-Fast**

`Blueprint.build()` catches individual index creation failures, logs a warning, and continues.

#### **Implication**

This migration can complete even if one index fails:

```js picker
await Schema.table('users', (table) => {
  table.index('email', {
    unique: true,
    name: 'email_unique'
  });

  table.index({ created_at: -1 }, {
    name: 'created_at_desc'
  });
});
```

If `email_unique` fails, `created_at_desc` is still attempted.

#### **What a resolved call means**

A resolved `Schema.table(...)` means:

```text picker
the build loop completed
```

It does **not** mean:

```text picker
every declared index was created
```

#### **Fail-fast alternative**

```js picker
await Mongo.collection('users').createIndex(
  { email: 1 },
  { unique: true, name: 'email_unique' }
);

await Mongo.collection('users').createIndex(
  { created_at: -1 },
  { name: 'created_at_desc' }
);
```

#### **Design boundary**

| Behavior                             | `Schema`                  | Lower-level direct calls             |
| ------------------------------------ | ------------------------- | ------------------------------------ |
| Per-index failure handling           | Warn and continue         | Throw unless caller catches          |
| Partial success possible             | ✅ Yes                     | ✅ Possible, but caller controls flow |
| Structured failure result            | ❌ No                      | Caller can capture thrown errors     |
| Good for strict migrations by itself | ⚠️ Only with verification | ✅ Better                             |

> **Warning**
> For critical schema changes, add explicit verification or use lower-level fail-fast APIs.

---

### **8. `Schema` Is Not an Atomic Migration System**

`Schema` does not provide transaction-like or all-or-nothing behavior.

#### **Not provided**

`Schema` has no:

* transaction wrapper
* session parameter
* rollback callback
* compensation mechanism
* atomic batch contract
* all-or-nothing result
* migration lock

#### **Partial-application example**

```text picker
Index A succeeds
Index B fails and logs warning
Index C succeeds
Schema.table(...) resolves
```

That state is possible under the current implementation.

#### **Mitigation**

```js picker
await Schema.table('users', (table) => {
  table.index('email', { unique: true, name: 'email_unique' });
  table.index({ created_at: -1 }, { name: 'created_at_desc' });
});

const indexes = await Mongo.collection('users').listIndexes();
const names = new Set(indexes.map((idx) => idx.name));

for (const required of ['email_unique', 'created_at_desc']) {
  if (!names.has(required)) {
    throw new Error(`Missing required index: ${required}`);
  }
}
```

> **Rule**
> Treat `Schema` as a declaration helper, not as an atomic migration boundary.

---

### **9. `Schema` Is Not Per-Call Scoped**

`Schema` does not accept a per-call client, database name, or session.

#### **Unsupported call shapes**

```js picker
await Schema.table('users', callback, {
  dbName: 'analytics'
});

await Schema.table('users', callback, {
  client
});

await Schema.table('users', callback, {
  session
});
```

Those options are not consumed by `schema.js`.

#### **Current targeting model**

`Schema` resolves through:

```js picker
Mongo.collection(collectionName)
```

So the effective target is inherited from shared `Mongo` / `Model` state.

#### **Per-call alternative**

```js picker
const users = Mongo.collection('users', {
  client,
  dbName: 'analytics'
});

await users.createIndex(
  { email: 1 },
  { unique: true, name: 'email_unique' }
);
```

#### **Design boundary**

| Need                    | Use                                         |
| ----------------------- | ------------------------------------------- |
| Global migration target | `Schema` after setting shared `Mongo` state |
| Per-call DB routing     | `Mongo.collection(name, { dbName })`        |
| Per-call client routing | `Mongo.collection(name, { client })`        |
| Session-aware operation | Lower-level APIs if supported by that path  |

> **Warning**
> `Schema` is best suited for one active migration target per process, not request-scoped multi-tenant routing.

---

### **10. `Schema` Is Not a Bulk Indexing Engine**

The internal `Blueprint` collects multiple index definitions, but it does not send them as one multi-index command.

#### **Current execution**

```text picker
for each queued index:
    await col.createIndex(key, options)
```

#### **Bulk alternative**

```js picker
await Mongo.collection('users').createIndexes([
  {
    key: { email: 1 },
    unique: true,
    name: 'email_unique'
  },
  {
    key: { created_at: -1 },
    name: 'created_at_desc'
  }
]);
```

#### **Design boundary**

| Concern                      | `Schema`   | `createIndexes([...])`     |
| ---------------------------- | ---------- | -------------------------- |
| Readable declaration DSL     | ✅ Yes      | ❌ Lower-level spec objects |
| One command for many indexes | ❌ No       | ✅ Yes                      |
| Per-index console output     | ✅ Yes      | ❌ Not from `Schema`        |
| Return raw result            | ❌ No       | ✅ Yes                      |
| Good for large index batches | ⚠️ Limited | ✅ Better                   |

> **Tip**
> Use `Schema` for migration readability. Use `createIndexes([...])` when command count matters.

---

### **11. `Schema.drop()` Is Not Index Rollback**

`Schema.drop(collectionName)` drops the collection.

It does not drop one index.

#### **Dangerous rollback pattern for index-only migration**

```js picker
async down() {
  await Schema.drop('users');
}
```

If the migration only added an index, dropping the entire collection is too broad.

#### **Better rollback for index-only migration**

```js picker
async down() {
  await Mongo.collection('users').dropIndex('email_unique');
}
```

#### **Design boundary**

| Operation                                             | Meaning                                     |
| ----------------------------------------------------- | ------------------------------------------- |
| `Schema.drop('users')`                                | Drop the whole `users` collection           |
| `Mongo.collection('users').dropIndex('email_unique')` | Drop one index                              |
| `Mongo.collection('users').dropIndexes()`             | Drop indexes through the lower-level helper |

> **Warning**
> Use `Schema.drop()` only when the migration owns the collection lifecycle.

---

### **12. `Schema` Is Not a Structured Logging System**

`Schema` logs directly to `console`.

#### **Success output**

```text picker
└─ Indexed <collection>: <key>
```

#### **Failure output**

```text picker
⚠️ Failed index on <collection>: <message>
```

#### **Not provided**

There is no:

* logger injection
* log level option
* structured JSON log event
* progress callback
* event emitter integration
* metrics hook
* trace ID propagation

#### **Design boundary**

| Need                          | Current support |
| ----------------------------- | --------------- |
| Human-readable console output | ✅ Yes           |
| Structured observability      | ❌ No            |
| Custom logger                 | ❌ No            |
| Evented progress              | ❌ No            |

> **Tip**
> If structured migration telemetry matters, wrap `Schema` calls in your own orchestration and verify with lower-level inspection APIs.

---

### **13. Risk Register**

The table below summarizes the practical risks created by the module’s deliberate narrowness.

| Risk                          | Why it exists                                  | Mitigation                                            |
| ----------------------------- | ---------------------------------------------- | ----------------------------------------------------- |
| Empty `create()` does nothing | No indexes means `build()` returns immediately | Use `db.createCollection(...)` when existence matters |
| Callback runs too late        | Async callbacks are not awaited                | Keep callbacks synchronous                            |
| Index options ignored         | Helpers do not forward extra arguments         | Use `table.index(columns, options)`                   |
| Wrong database target         | Shared `Mongo` state and `"test"` fallback     | Set DB explicitly before schema work                  |
| Partial migration success     | Index errors warn and continue                 | Verify inside `up()`                                  |
| Missing index metadata        | Public methods return `void`                   | Use `listIndexes()`                                   |
| Over-broad rollback           | `Schema.drop()` drops a collection             | Use `dropIndex()` for index-only rollbacks            |
| Performance limitations       | Sequential one-index-at-a-time execution       | Use `createIndexes([...])` for true batching          |
| Misread field declarations    | `string()` sounds like a field type            | Document it as index shorthand only                   |

---

### **14. Boundary Checklist for Reviewers**

Use this checklist when reviewing code that uses `Schema`.

#### **Ask these questions**

| Question                                            | Safe answer                                                 |
| --------------------------------------------------- | ----------------------------------------------------------- |
| Does the code require explicit collection creation? | Use `db.createCollection(...)`, not `Schema.create()` alone |
| Does the callback contain `async` or `await`?       | Move async work before the `Schema` call                    |
| Are helper methods receiving extra arguments?       | Replace with `table.index(...)`                             |
| Is the target database explicit?                    | Confirm URI path or `Mongo.setDbName(...)`                  |
| Are important indexes named?                        | Add `name` to the index options                             |
| Does the migration verify critical indexes?         | Use `listIndexes()` and throw on missing names              |
| Does `down()` drop a whole collection?              | Confirm that is truly intended                              |
| Are many indexes being created?                     | Consider `createIndexes([...])`                             |
| Does the code need per-call target isolation?       | Use lower-level APIs                                        |

---

### **15. Final Boundary Statement**

`schema.js` should be documented and maintained as a **thin, synchronous-declaration, best-effort index facade**.

Its stable mental model is:

```text picker
Schema.create/table:
    create Blueprint
    synchronously collect index definitions
    sequentially attempt createIndex calls
    warn and continue on per-index failures
    return void

Schema.drop:
    drop the collection
    ignore only "ns not found"
    return void
```

Everything outside that model—explicit collection creation, document validation, schema diffing, rollback orchestration, transaction scoping, structured results, command batching, and per-call target routing—is outside the current design boundary.

That narrowness is not a flaw when understood correctly. It is the reason `Schema` remains simple, readable, and useful for migration-time index declarations.



# **RawMongo — Schema / `schema.js` Documentation**

## **CHAPTER 17 — Native Escape Hatches Around `Schema`**

*(Production-Grade, Enterprise-Level Documentation)*

---

`Schema` is intentionally small. It gives migration code a readable way to declare indexes and drop collections, but it does not expose every underlying RawMongo capability. When you need stricter behavior, richer return values, explicit collection creation, per-call targeting, or true multi-index command batching, the correct move is to step outside `Schema` and use the lower-level RawMongo surfaces directly.

This chapter documents those escape hatches only as they relate to `schema.js`. It does not turn into full `Collection`, `Db`, or `Mongo` documentation.

---

# **1. Why Escape Hatches Exist**

`Schema` is useful because it hides details:

```js
await Schema.table('users', (table) => {
  table.index('email', {
    unique: true,
    name: 'email_unique'
  });
});
```

But that same simplicity means it does **not** expose:

| Need                                   | Exposed by `Schema`? | Why not                                                      |
| -------------------------------------- | -------------------- | ------------------------------------------------------------ |
| Explicit collection creation           | No                   | `Schema.create()` does not call `createCollection()`         |
| Raw index command result               | No                   | `Schema` discards `createIndex()` return values              |
| Fail-fast index creation               | No                   | `Blueprint.build()` catches per-index failures and continues |
| True multi-index command batching      | No                   | `Blueprint.build()` loops one `createIndex()` call at a time |
| Per-call `client` / `dbName` targeting | No                   | `Schema` calls `Mongo.collection(name)` without options      |
| Index deletion                         | No                   | `Schema` only defines indexes and drops collections          |
| Index hiding / unhiding                | No                   | Those methods exist lower on `Collection`, not on `Schema`   |
| Structured verification                | No                   | Use `listIndexes()` or `indexInformation()` directly         |

> **Tip**
> Use `Schema` for declaration readability. Use lower-level APIs when you need direct operational control.

---

# **2. Escape Hatch Map**

The most relevant lower-level surfaces are:

| Escape hatch                                       | Use when                                                                                 | Source behavior                                                 |   |     |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------- | - | --- |
| `Mongo.collection(name)`                           | You want the same active DB/client resolution as `Schema`, but direct collection methods | Returns a raw `Collection` instance                             |   |     |
| `Mongo.collection(name, { dbName, client })`       | You need per-call targeting that `Schema` does not expose                                | `Mongo` constructor reads `options.dbName` and `options.client` |   |     |
| `client.db(name)`                                  | You want an explicit `Db` instance                                                       | Bypasses `Schema` and shared `Mongo` DB defaults                |   |     |
| `db.createCollection(name, options)`               | You need explicit collection creation                                                    | Sends `{ create: name, ...options }`                            |   |     |
| `collection.createIndex(keys, options)`            | You need one fail-fast index call                                                        | Delegates directly to `Db.createIndex(...)`                     |   |     |
| `collection.createIndexes(indexSpecs, options)`    | You need true multi-spec index command creation                                          | Delegates to `Db.createIndexes(...)`                            |   |     |
| `collection.listIndexes()`                         | You need actual index documents                                                          | Returns `res.cursor?.firstBatch                                 |   | []` |
| `collection.indexInformation()`                    | You need a compact name-to-key map                                                       | Builds an object from `listIndexes()`                           |   |     |
| `collection.dropIndex(name)`                       | You need to remove one index                                                             | Delegates to `Db.dropIndex(...)`                                |   |     |
| `collection.dropIndexes()`                         | You need to remove all indexes allowed by the server command                             | Delegates to `Db.dropIndexes(...)`                              |   |     |
| `collection.hideIndex(name)` / `unhideIndex(name)` | You need to hide or unhide an index                                                      | Sends `collMod` with `hidden: true` or `false`                  |   |     |

> **Warning**
> These are adjacent APIs, not `Schema` features. Use them deliberately when `Schema` is too narrow.

---

# **3. Escape Hatch: Explicit Collection Creation**

## **Problem**

`Schema.create()` sounds like it creates a collection, but the executable code does not call `createCollection()`.

This is a no-op inside `schema.js` when no indexes are queued:

```js
await Schema.create('audit_logs', () => {});
```

## **Use `Db.createCollection(...)` first**

```js
import { MongoClient, Schema } from './index.js';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  const db = client.db('app');

  await db.createCollection('audit_logs');

  await Schema.table('audit_logs', (table) => {
    table.index({ created_at: -1 }, {
      name: 'created_at_desc'
    });
  });
} finally {
  await client.close();
}
```

## **What this gives you**

| Concern                       | `Schema.create()` | `db.createCollection(...)` then `Schema.table(...)` |
| ----------------------------- | ----------------- | --------------------------------------------------- |
| Explicit collection creation  | ❌ No              | ✅ Yes                                               |
| Index declaration readability | ✅ Yes             | ✅ Yes                                               |
| Collection options support    | ❌ No              | ✅ Through `createCollection(name, options)`         |
| Clear operational intent      | ⚠️ Ambiguous name | ✅ Explicit two-step flow                            |

> **Tip**
> Use `db.createCollection(...)` when collection existence itself matters. Use `Schema.table(...)` afterward for readable index declarations.

---

# **4. Escape Hatch: Fail-Fast Index Creation**

## **Problem**

`Schema` catches index errors inside `Blueprint.build()`:

```text
failed index -> console.warn(...) -> continue
```

That is convenient for best-effort setup, but dangerous when a missing index should fail deployment.

## **Use `collection.createIndex(...)` directly**

```js
import { MongoClient, Mongo } from './index.js';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  const users = Mongo.collection('users');

  await users.createIndex(
    { email: 1 },
    {
      unique: true,
      name: 'email_unique'
    }
  );

  await users.createIndex(
    { created_at: -1 },
    {
      name: 'created_at_desc'
    }
  );
} finally {
  await client.close();
}
```

## **Behavioral difference**

| Behavior             | `Schema.table(...)`   | `collection.createIndex(...)`          |
| -------------------- | --------------------- | -------------------------------------- |
| Index error handling | Warn and continue     | Error bubbles unless caller catches it |
| Return value         | Discarded by `Schema` | Returned to caller                     |
| Execution style      | Declarative callback  | Direct command call                    |
| Best for             | Readable migrations   | Strict operations                      |

> **Warning**
> Use direct `createIndex(...)` when an index must exist for correctness and you do not want `Schema` to continue after a failure.

---

# **5. Escape Hatch: True Multi-Index Command Batching**

## **Problem**

`Schema` collects multiple index definitions, but `Blueprint.build()` still executes them one at a time:

```text
for each queued index:
    await col.createIndex(key, options)
```

That is sequential execution, not one multi-index command.

## **Use `collection.createIndexes([...])`**

```js
import { MongoClient, Mongo } from './index.js';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  await Mongo.collection('users').createIndexes([
    {
      key: { email: 1 },
      unique: true,
      name: 'email_unique'
    },
    {
      key: { created_at: -1 },
      name: 'created_at_desc'
    },
    {
      key: { tenant_id: 1, username: 1 },
      unique: true,
      name: 'tenant_username_unique'
    }
  ]);
} finally {
  await client.close();
}
```

## **Behavioral difference**

| Concern           | `Schema.table(...)`                            | `collection.createIndexes([...])`               |
| ----------------- | ---------------------------------------------- | ----------------------------------------------- |
| Command shape     | One `createIndex()` call per queued definition | One `createIndexes` command with multiple specs |
| Per-index logging | Yes, from `Schema`                             | No `Schema` logging                             |
| Failure handling  | Warn and continue per index                    | Lower-layer command result/error behavior       |
| Return value      | Discarded                                      | Returned to caller                              |
| Best for          | Human-readable migration declarations          | Bulk index setup with direct control            |

## **Important spec shape**

The lower-level `createIndexes(...)` expects index specs shaped like:

```js
{
  key: { field: 1 },
  name: 'field_1',
  unique: true
}
```

That differs from `Schema.index(columns, options)`, where the key and option fields are passed separately:

```js
table.index('field', {
  name: 'field_1',
  unique: true
});
```

---

# **6. Escape Hatch: Per-Call Database or Client Targeting**

## **Problem**

`Schema` always resolves through:

```js
Mongo.collection(collectionName)
```

It does not pass `{ dbName, client }`.

So this does **not** exist:

```js
await Schema.table('users', callback, { dbName: 'analytics' });
```

## **Use `Mongo.collection(name, { dbName })` directly**

```js
import { MongoClient, Mongo } from './index.js';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  const events = Mongo.collection('events', {
    dbName: 'analytics'
  });

  await events.createIndex(
    { created_at: -1 },
    { name: 'created_at_desc' }
  );
} finally {
  await client.close();
}
```

## **Use `Mongo.collection(name, { client, dbName })` for explicit client routing**

```js
import { MongoClient, Mongo } from './index.js';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  const users = Mongo.collection('users', {
    client,
    dbName: 'app'
  });

  await users.createIndex(
    { email: 1 },
    { unique: true, name: 'email_unique' }
  );
} finally {
  await client.close();
}
```

## **Behavioral difference**

| Concern                         | `Schema`   | Direct `Mongo.collection(...)`         |
| ------------------------------- | ---------- | -------------------------------------- |
| Per-call `dbName`               | ❌ No       | ✅ Yes                                  |
| Per-call `client`               | ❌ No       | ✅ Yes                                  |
| Uses shared defaults            | ✅ Always   | ✅ Unless options override              |
| Good for migrations             | ✅ Yes      | ✅ Yes, when targeting must be explicit |
| Good for multi-client precision | ⚠️ Limited | ✅ Better                               |

> **Warning**
> Per-call targeting is an escape hatch. It is not available through `Schema` without changing `schema.js`.

---

# **7. Escape Hatch: Post-Run Verification**

## **Problem**

`Schema` does not return index names, raw command results, or a structured status object.

## **Use `listIndexes()`**

```js
import { Mongo, Schema } from './index.js';

await Schema.table('users', (table) => {
  table.index('email', {
    unique: true,
    name: 'email_unique'
  });
});

const indexes = await Mongo.collection('users').listIndexes();
const names = new Set(indexes.map((idx) => idx.name));

if (!names.has('email_unique')) {
  throw new Error('Schema verification failed: missing email_unique');
}
```

## **Use `indexInformation()` for a compact map**

```js
const info = await Mongo.collection('users').indexInformation();

console.log(info);
```

The lower layer builds an object shaped like:

```js
{
  email_unique: [['email', 1]]
}
```

depending on the actual returned index documents.

## **Choosing a verification API**

| API                  | Return shape                                           | Best for                   |
| -------------------- | ------------------------------------------------------ | -------------------------- |
| `listIndexes()`      | Array of index documents from the command cursor batch | Full inspection            |
| `indexInformation()` | Object map of index name to key entries                | Quick existence/key checks |

> **Tip**
> Prefer `listIndexes()` for critical migrations because it gives the full index document returned by the server path.

---

# **8. Escape Hatch: Index Removal**

`Schema` can define indexes, but it cannot remove individual indexes.

## **Drop one index**

```js
import { Mongo } from './index.js';

await Mongo.collection('users').dropIndex('email_unique');
```

## **Drop all indexes allowed by the lower command**

```js
await Mongo.collection('users').dropIndexes();
```

## **When this matters**

| Scenario                                              | Better API                                             |
| ----------------------------------------------------- | ------------------------------------------------------ |
| Rename an index by removing old and creating new      | `dropIndex(...)` + `createIndex(...)`                  |
| Clean up generated index names                        | `dropIndex(generatedName)`                             |
| Reset non-primary indexes in a controlled environment | `dropIndexes()`                                        |
| Roll back an index-only migration                     | `dropIndex(...)` rather than `Schema.drop(collection)` |

> **Warning**
> `Schema.drop(collectionName)` drops the entire collection. Use `dropIndex(...)` when you only mean to remove an index.

---

# **9. Escape Hatch: Hide or Unhide an Index**

`Collection` exposes index visibility helpers:

```js
await Mongo.collection('users').hideIndex('email_unique');
await Mongo.collection('users').unhideIndex('email_unique');
```

These issue a `collMod` command through the collection’s client path with:

```js
index: {
  name: indexName,
  hidden: true // or false
}
```

## **Why this is not a `Schema` feature**

`Schema` has no methods for index planner visibility. Its index DSL only queues `createIndex(...)` calls.

## **When this is useful**

| Situation                                      | Why hide/unhide can help               |
| ---------------------------------------------- | -------------------------------------- |
| Testing an index’s effect without dropping it  | Hiding avoids immediate deletion       |
| Operational rollback of query-planner behavior | Unhide can restore visibility          |
| Safer index experiments                        | The index remains present while hidden |

> **Note**
> This is a collection-level operational tool. It is adjacent to `Schema`, not part of `schema.js`.

---

# **10. Escape Hatch: Raw Database Commands**

When the public collection/database helpers are not enough, `Db.command(command, options = {})` exists as the lower database command hub.

## **Example: ping**

```js
const result = await client.db('admin').command({ ping: 1 });
console.log(result);
```

## **Example: explicit index command**

```js
const db = client.db('app');

await db.command({
  createIndexes: 'users',
  indexes: [
    {
      key: { email: 1 },
      name: 'email_unique',
      unique: true
    }
  ]
});
```

## **Use this carefully**

Raw command use is powerful because it bypasses the convenience wrappers.

| Benefit                                    | Risk                                         |
| ------------------------------------------ | -------------------------------------------- |
| Full command control                       | You must build the command correctly         |
| Direct result object                       | Less ergonomic than `Schema`                 |
| Useful for diagnostics                     | Easier to send unsafe or unintended commands |
| Can access commands wrappers do not expose | Less protection from mistakes                |

> **Warning**
> Raw commands are an administrative escape hatch. Keep command objects under application control, not user control.

---

# **11. Schema-to-Escape-Hatch Decision Tree**

Use this tree when reviewing a migration or deployment script.

```text
Do you only need readable index declarations?
    |
    +-- yes --> Use Schema.table(...) or Schema.create(...)
    |
    +-- no
         |
         v
Do you need explicit collection creation?
    |
    +-- yes --> db.createCollection(...), then Schema.table(...)
    |
    +-- no
         |
         v
Do you need fail-fast index behavior or returned command results?
    |
    +-- yes --> collection.createIndex(...)
    |
    +-- no
         |
         v
Do you need one command with multiple index specs?
    |
    +-- yes --> collection.createIndexes([...])
    |
    +-- no
         |
         v
Do you need per-call db/client targeting?
    |
    +-- yes --> Mongo.collection(name, { dbName, client }) or client.db(...)
    |
    +-- no
         |
         v
Do you need to remove, hide, or inspect indexes?
    |
    +-- yes --> collection.dropIndex/dropIndexes/hideIndex/listIndexes
    |
    +-- no --> Schema is probably still enough
```

---

# **12. Hybrid Pattern: Use `Schema` for Readability, Lower APIs for Guarantees**

A strong production pattern is to combine them.

```js
import { Mongo, Schema } from './index.js';

export default class AddUserIndexes {
  async up() {
    await Schema.table('users', (table) => {
      table.index('email', {
        unique: true,
        name: 'email_unique'
      });

      table.index({ created_at: -1 }, {
        name: 'created_at_desc'
      });
    });

    const indexes = await Mongo.collection('users').listIndexes();
    const names = new Set(indexes.map((idx) => idx.name));

    for (const required of ['email_unique', 'created_at_desc']) {
      if (!names.has(required)) {
        throw new Error(`Missing required index: ${required}`);
      }
    }
  }

  async down() {
    await Mongo.collection('users').dropIndex('email_unique');
    await Mongo.collection('users').dropIndex('created_at_desc');
  }
}
```

## **Why this is better than `Schema.drop('users')` in `down()`**

`Schema.drop('users')` removes the entire collection.

For an index-only migration, a more precise rollback is usually:

```js
await Mongo.collection('users').dropIndex('email_unique');
```

That matches the migration’s scope.

> **Tip**
> Use `Schema.drop(collection)` only when the migration owns the entire collection lifecycle.

---

# **13. Escape Hatch Safety Checklist**

Before replacing `Schema` with a lower-level call, confirm the reason.

| Check                                             | Good reason to escape? |
| ------------------------------------------------- | ---------------------- |
| Need explicit collection creation                 | ✅ Yes                  |
| Need strict failure behavior                      | ✅ Yes                  |
| Need raw command result                           | ✅ Yes                  |
| Need true multi-index command batching            | ✅ Yes                  |
| Need per-call DB/client targeting                 | ✅ Yes                  |
| Need index removal or hiding                      | ✅ Yes                  |
| Want slightly shorter syntax                      | ❌ No                   |
| Want to bypass verification                       | ❌ No                   |
| Want to pass user-controlled index specs directly | ❌ No                   |

## **Safe escape-hatch rules**

1. Keep collection names, key specs, and command objects application-controlled.
2. Use explicit index names for important indexes.
3. Prefer `listIndexes()` verification after critical changes.
4. Use `dropIndex()` for index rollback, not `Schema.drop()`, unless the whole collection should be removed.
5. Keep one connected client for the whole migration/deployment script.

---

# **14. Summary**

`Schema` is the right tool when you want a compact migration DSL:

```js
await Schema.table('users', (table) => {
  table.index('email', { unique: true, name: 'email_unique' });
});
```

The lower-level RawMongo APIs are the right tools when you need control that `Schema` intentionally does not expose:

* `db.createCollection(...)` for explicit collection creation
* `collection.createIndex(...)` for fail-fast single-index work
* `collection.createIndexes([...])` for true multi-index command batching
* `Mongo.collection(name, { dbName, client })` for per-call targeting
* `collection.listIndexes()` / `indexInformation()` for verification
* `dropIndex(...)`, `dropIndexes(...)`, `hideIndex(...)`, and `unhideIndex(...)` for index lifecycle operations

The production-grade pattern is not “always use `Schema`” or “never use `Schema`.” It is to use `Schema` for readable declarations and escape to native surfaces whenever the operation requires stricter guarantees than `schema.js` provides.

Reply: “Begin Chapter 18” to continue.

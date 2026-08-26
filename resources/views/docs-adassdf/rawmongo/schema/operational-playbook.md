---
title: Operational Playbook
description: CHAPTER 13 — Operational Playbook, Decision Matrix, and Final Recommendations
section: rawmongo-schema
docPath: rawmongo/schema
category: Operational Playbook
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter closes the documentation set by turning the earlier analysis into a practical operating model. `Schema` is small, readable, and useful, but it is only safe when it is used with the right surrounding habits. The code proves that `Schema` is a thin wrapper over shared RawMongo state and lower-level index/drop commands. That means production quality comes less from the module itself and more from how you structure migrations around it.

### **1. The Golden Path**

The safest proven way to use `Schema` is:

1. connect one `MongoClient`
2. make the intended database explicit
3. use synchronous `Schema` callbacks
4. declare indexes with explicit names when they matter
5. verify the created indexes after `Schema` runs
6. only then treat the migration as successful

#### **Recommended end-to-end flow**

| Step | What to do                                                            | Why it matters                                                                        |
| ---- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 1    | `await client.connect()`                                              | Wires `Mongo` and `Model` shared client/DB state                                      |
| 2    | Confirm or set the target DB                                          | `Schema` resolves through shared global state and can otherwise fall back to `"test"` |
| 3    | Use `Schema.create()` or `Schema.table()` with a synchronous callback | The callback is not awaited                                                           |
| 4    | Prefer `table.index(..., { name: '...' })` for important indexes      | Explicit names make verification deterministic                                        |
| 5    | Call `listIndexes()` or `indexInformation()` afterward                | `Schema` returns no structured result and can warn-and-continue                       |
| 6    | Throw if verification fails                                           | Prevents partially applied work from being treated as complete                        |
| 7    | Close the client in `finally`                                         | Ensures pool cleanup                                                                  |

#### **Operational flow diagram**

```text picker
new MongoClient(url)
    |
    v
await client.connect()
    |
    +--> Mongo.setClient(this)
    +--> Mongo.setDbName(defaultDbFromUrl)
    |
    v
Schema.table(...) / Schema.create(...)
    |
    v
Blueprint queues index definitions
    |
    v
Blueprint.build() runs createIndex(...) sequentially
    |
    v
Mongo.collection(name).listIndexes()
    |
    +--> all required indexes present -> success
    |
    +--> missing index -> throw and fail the migration/script
```

> **Tip**
> The verification step is the single biggest improvement you can make to `Schema` usage in production.

---

### **2. The Right Tool for the Right Job**

`Schema` is not the correct answer to every collection-management problem. The module works best when you treat it as a migration DSL for a narrow class of structure changes.

#### **Decision matrix**

| Need                                       | Best surface                                                                              | Why                                                  |
| ------------------------------------------ | ----------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Readable migration-time index declarations | `Schema.create()` / `Schema.table()`                                                      | This is exactly what `Schema` is built for           |
| Rollback-friendly collection drop          | `Schema.drop()`                                                                           | Ignores only missing-namespace errors                |
| Explicit collection creation               | `db.createCollection(...)`                                                                | `Schema.create()` does not call `createCollection()` |
| Strict fail-fast behavior for one index    | `collection.createIndex(...)`                                                             | Avoids `Schema.build()`’s warn-and-continue loop     |
| Multiple index specs in one command        | `collection.createIndexes([...])`                                                         | `Schema` issues one `createIndex()` per queued index |
| Post-run verification                      | `collection.listIndexes()` / `indexInformation()`                                         | `Schema` does not return result objects              |
| Per-call client or DB routing              | Lower-level `Mongo.collection(name, { client, dbName })` or direct `client.db(...)` usage | `Schema` does not expose per-call targeting          |

#### **Practical rule**

Use `Schema` when the priority is **clarity**.
Drop to the lower-level driver surfaces when the priority is **control**.

---

### **3. The Strict Migration Pattern**

Because `Schema` can log a failed index and still resolve successfully, the best production pattern is to wrap it in explicit verification. That gives you clean migration code without accepting silent partial success.

#### **Recommended migration template**

```js picker
import { Mongo, Schema } from '#rawmongo';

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
        throw new Error(
          `Migration verification failed: missing index ${required}`
        );
      }
    }
  }

  async down() {
    await Schema.drop('users');
  }
}
```

#### **Why this template is strong**

| Property                      | Why it helps                                   |
| ----------------------------- | ---------------------------------------------- |
| Uses `Schema.table(...)`      | Keeps the migration readable                   |
| Uses explicit `name` values   | Makes verification stable and easy             |
| Verifies with `listIndexes()` | Confirms actual server-visible state           |
| Throws on missing indexes     | Prevents “warned but recorded” partial success |
| Keeps callback synchronous    | Matches `Schema`’s real execution model        |

#### **Interaction with `Migrator`**

The current `Migrator` records a migration only after `await instance.up()` resolves. That means this stricter `up()` pattern is important:

* if verification passes, the migration is recorded
* if verification throws, the migration is **not** recorded

That is the safest available way to compensate for `Schema.build()`’s best-effort behavior.

> **Warning**
> The provided `Migrator` still does not run `down()`. The `down()` method remains useful as a conventional pair, but rollback execution is not implemented in the current runner.

---

### **4. The Strict Standalone Script Pattern**

For one-off administration or deployment scripts, use the same discipline: connect once, run `Schema`, verify, and close.

```js picker
import { MongoClient, Mongo, Schema } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/app');

try {
  await client.connect();

  await Schema.table('sessions', (table) => {
    table.index('expires_at', {
      expireAfterSeconds: 0,
      name: 'expires_at_ttl'
    });
  });

  const indexes = await Mongo.collection('sessions').listIndexes();
  const names = new Set(indexes.map((idx) => idx.name));

  if (!names.has('expires_at_ttl')) {
    throw new Error('Schema verification failed: expires_at_ttl was not created');
  }
} finally {
  await client.close();
}
```

#### **Why this is better than a bare `Schema.table(...)` call**

A bare `Schema.table(...)` call tells you only that the build loop finished.
This stricter pattern tells you whether the required index actually exists.

---

### **5. Reruns, Idempotency, and Migration State**

`Schema` itself does not track prior state, diff existing indexes, or guarantee idempotent replay. Those concerns are split across the migration runner and the lower layers.

#### **What the code actually guarantees**

| Concern                               | What `Schema` does    | What it does not do                                        |
| ------------------------------------- | --------------------- | ---------------------------------------------------------- |
| Repeated declarations in one callback | Replays them in order | Does not deduplicate them                                  |
| Existing index inspection             | Nothing               | Does not check before creating                             |
| Migration tracking                    | Nothing directly      | `Migrator` tracks filenames in the `migrations` collection |
| Collection creation guarantee         | Nothing explicit      | Does not call `createCollection()`                         |
| Partial-failure protection            | Logs and continues    | Does not fail fast automatically                           |

#### **Practical rerun rules**

| Situation                                      | Safe approach                                              |
| ---------------------------------------------- | ---------------------------------------------------------- |
| You might rerun migrations                     | Use explicit index names and verify them                   |
| You renamed a migration file                   | Assume `Migrator` may treat it as new work                 |
| You lost the `migrations` collection           | Assume migrations may rerun                                |
| You are unsure whether an index already exists | Inspect with `listIndexes()` before or after the migration |

> **Note**
> The documentation can prove that `Migrator` tracks migration filenames. It cannot prove stronger idempotency semantics at the `Schema` layer because `Schema` does not implement them.

---

### **6. Team Rules That Prevent Most Production Mistakes**

The codebase suggests a small set of discipline rules. Following them removes most operational surprises.

#### **Recommended team conventions**

| Rule                                                                                               | Reason                                                                                 |
| -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Always include the DB name in the connection URI, or set it explicitly with `Mongo.setDbName(...)` | Prevents accidental fallback to `"test"`                                               |
| Keep every `Schema` callback synchronous                                                           | The callback is invoked but not awaited                                                |
| Use `table.index(...)` instead of helpers for anything non-trivial                                 | `unique()` and `string(...).unique()` cannot carry extra option fields                 |
| Give important indexes explicit names                                                              | Easier verification and more stable operations                                         |
| Verify indexes after running important migrations                                                  | `Schema` can resolve even after warned failures                                        |
| Do not mutate key or option objects after passing them to `table.index(...)`                       | `Blueprint` stores object references                                                   |
| Do not use `Schema` on latency-sensitive request paths                                             | Index creation is sequential and operationally heavy compared with normal request work |
| Review migration files like application code                                                       | `Migrator` dynamically imports and executes them                                       |

#### **A good default style guide**

##### **Prefer this**

```js picker
await Schema.table('users', (table) => {
  table.index('email', {
    unique: true,
    name: 'email_unique'
  });
});
```

##### **Avoid this when the index matters operationally**

```js picker
await Schema.table('users', (table) => {
  table.unique('email');
});
```

The second version is shorter, but the first version is better for verification, observability, and long-term maintenance.

---

### **7. Red Flags That Mean You Should Not Use `Schema` Alone**

`Schema` is intentionally thin. Sometimes that is exactly right; sometimes it is a warning sign that you need the lower-level APIs.

#### **Red-flag matrix**

| If you need...                          | `Schema` alone is enough? | Better approach                                           |
| --------------------------------------- | ------------------------- | --------------------------------------------------------- |
| Explicit collection-creation options    | No                        | `db.createCollection(...)` then `Schema.table(...)`       |
| One atomic-looking bulk index operation | No                        | `collection.createIndexes([...])`                         |
| Per-call DB/client routing              | No                        | Lower-level collection/database access                    |
| Strict command result handling          | No                        | Raw `createIndex()` / `createIndexes()`                   |
| Full rollback tooling                   | No                        | Extend `Migrator` or build a rollback runner              |
| Structured progress reporting           | No                        | Add orchestration around lower-level APIs                 |
| Strong failure semantics                | No                        | Verify explicitly or avoid `Schema` for the critical step |

> **Warning**
> The moment you need more than “declare some indexes and drop a collection if needed,” you are usually leaving `Schema`’s ideal scope.

---

### **8. Final Maintainer Checklist**

This is the shortest production checklist for `schema.js`.

#### **Before running schema work**

| Check                             | Done when...                                              |
| --------------------------------- | --------------------------------------------------------- |
| Client connected                  | `await client.connect()` completed                        |
| Correct DB selected               | URI path is correct or `Mongo.setDbName(...)` was called  |
| Migration code trusted            | The migration file has been reviewed like executable code |
| Callback synchronous              | No `async` callback, no `await` inside it                 |
| Index names explicit where needed | Important indexes include `name`                          |

#### **While writing schema work**

| Check                                                      | Done when...                                        |
| ---------------------------------------------------------- | --------------------------------------------------- |
| Use `index(...)` for named/TTL/compound/descending indexes | Helper shorthand is reserved for the simplest cases |
| No object mutation after queueing                          | Key/options objects are treated as immutable        |
| `Schema` kept out of request-time hot paths                | Schema work is deploy-time or admin-time only       |

#### **After running schema work**

| Check                                          | Done when...                                                     |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| Verification performed                         | `listIndexes()` or `indexInformation()` confirmed expected state |
| Migration failure is real on verification miss | Missing required indexes cause `up()` to throw                   |
| Client cleaned up                              | `await client.close()` ran in `finally`                          |

---

### **9. Final Module Assessment**

`schema.js` succeeds at exactly what it is designed to be:

* a small migration/tooling facade
* readable callback-based index declaration
* simple collection drop handling
* minimal local state and minimal abstraction

It is **not**:

* a document-schema system
* a collection-definition engine
* a fail-fast migration framework
* a per-request multi-tenant routing surface
* a structured operations API

#### **Best-fit summary**

| Fit            | Why                                                                                                               |
| -------------- | ----------------------------------------------------------------------------------------------------------------- |
| ✅ Good fit     | Migration files, setup scripts, deploy-time index management                                                      |
| ⚠️ Limited fit | Environments that need strict verification but are willing to add it explicitly                                   |
| ❌ Poor fit     | Workflows that need explicit collection creation, bulk batching, or per-call target isolation from the API itself |

The most honest summary is this: `Schema` is useful because it does very little. That is also why disciplined usage matters so much.

---

### **10. Closing Summary**

The safest proven way to operate `schema.js` is to treat it as a readable declaration layer over lower-level commands, not as a complete migration system. When you:

* connect once
* make the DB target explicit
* keep callbacks synchronous
* use explicit index names
* verify with `listIndexes()`
* throw on verification failures

you turn a thin convenience API into a dependable migration building block.

That is the strongest production posture the supplied code supports.



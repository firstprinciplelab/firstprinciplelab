---
title: Final Quality Gate
description: CHAPTER 20 — Final Quality Gate, Coverage Audit, and Production Adoption Checklist
section: rawmongo-schema
docPath: rawmongo/schema
category: Final Quality Gate
sourceFile: src/rawmongo/schema/index.js
tags: [rawmongo, schema, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter provides the final quality gate for using `Schema` in production RawMongo projects. It consolidates the module’s confirmed behavior into reviewable acceptance criteria: what must be true before relying on `Schema`, what must be verified after a migration runs, and which documentation areas have been covered across the chapter set.

`Schema` is production-usable when treated as a **thin migration-time index declaration facade**. It is not production-safe when treated as a complete schema engine, rollback framework, validation layer, or explicit collection-creation API.

---

### **1. Final Module Contract Card**

Use this card as the shortest accurate description of `schema.js`.

| Category            | Contract                                                                                      |
| ------------------- | --------------------------------------------------------------------------------------------- |
| Module layer        | Tooling / migration facade                                                                    |
| Public export       | `Schema`                                                                                      |
| Public methods      | `Schema.create()`, `Schema.table()`, `Schema.drop()`                                          |
| Main purpose        | Declare indexes through a callback-local builder and drop collections                         |
| Internal builder    | `Blueprint`, not exported                                                                     |
| Callback object     | Internal builder, not a raw collection                                                        |
| Collection creation | Not explicit; `Schema.create()` does not call `createCollection()`                            |
| Index execution     | Sequential `createIndex(...)` calls                                                           |
| Failure model       | Per-index failure logs warning and continues                                                  |
| Return model        | Public methods resolve `void`                                                                 |
| Targeting model     | Shared `Mongo` / `Model` client and database state                                            |
| Safe usage zone     | Migrations, deployment scripts, setup tasks                                                   |
| Risky usage zone    | Request path, multi-tenant per-call routing, strict fail-fast migrations without verification |

---

### **2. Final Behavioral Checklist**

Before approving any production use of `Schema`, confirm the following.

#### **2.1 Connection and database target**

| Check                                                        | Required answer |
| ------------------------------------------------------------ | --------------- |
| Is a `MongoClient` connected before `Schema` runs?           | Yes             |
| Is the intended database name explicit?                      | Yes             |
| Is fallback to `"test"` avoided unless intentional?          | Yes             |
| Is only one active migration target expected in the process? | Yes             |
| Is shared `Mongo` state acceptable for this workflow?        | Yes             |

#### **2.2 Callback safety**

| Check                                                             | Required answer |
| ----------------------------------------------------------------- | --------------- |
| Is the callback synchronous?                                      | Yes             |
| Does the callback avoid `async` / `await`?                        | Yes             |
| Does the callback use only builder methods?                       | Yes             |
| Are computed option values prepared before entering the callback? | Yes             |
| Are key and option objects treated as immutable after queueing?   | Yes             |

#### **2.3 Index declaration correctness**

| Check                                                                            | Required answer |
| -------------------------------------------------------------------------------- | --------------- |
| Are important indexes explicitly named?                                          | Yes             |
| Are compound and descending indexes expressed with object key specs?             | Yes             |
| Are nontrivial options passed through `table.index(...)`, not helper shorthands? | Yes             |
| Is `table.unique(...)` used only when `{ unique: true }` is enough?              | Yes             |
| Is `table.string(...)` used only with immediate `.index()` or `.unique()`?       | Yes             |

#### **2.4 Migration safety**

| Check                                                           | Required answer |
| --------------------------------------------------------------- | --------------- |
| Does `up()` verify critical indexes after `Schema` runs?        | Yes             |
| Does `up()` throw if verification fails?                        | Yes             |
| Does rollback avoid dropping whole collections unless intended? | Yes             |
| Are migration files reviewed as executable code?                | Yes             |
| Is the migration filename stable and timestamp-sortable?        | Yes             |

> **Warning**
> A resolved `Schema.create()` or `Schema.table()` is not enough by itself to prove that every declared index exists. Critical migrations should verify with `listIndexes()` or equivalent lower-level inspection.

---

### **3. Production Readiness Gate**

Use this table as a go/no-go decision point.

| Condition                                                             | Production status |
| --------------------------------------------------------------------- | ----------------- |
| Uses `Schema` for readable migration-time index declarations          | ✅ Good            |
| Uses explicit DB target and connected client                          | ✅ Good            |
| Uses explicit index names for operationally important indexes         | ✅ Good            |
| Verifies required indexes after creation                              | ✅ Good            |
| Uses `Schema.drop()` only when the whole collection should be removed | ✅ Good            |
| Uses `Schema.create()` expecting empty collection creation            | ❌ Not safe        |
| Uses async callbacks                                                  | ❌ Not safe        |
| Passes options to `unique()` or `string(...).unique()`                | ❌ Not safe        |
| Assumes fail-fast behavior                                            | ❌ Not safe        |
| Runs schema work on a live request path                               | ❌ Not recommended |
| Needs per-call client/database routing through `Schema`               | ❌ Not supported   |
| Needs one-command multi-index batching through `Schema`               | ❌ Not supported   |

---

### **4. Recommended Production Pattern**

This is the preferred pattern for critical migrations that use `Schema`.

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
    const names = new Set(indexes.map((index) => index.name));

    for (const required of ['email_unique', 'created_at_desc']) {
      if (!names.has(required)) {
        throw new Error(`Migration verification failed: missing index ${required}`);
      }
    }
  }

  async down() {
    await Mongo.collection('users').dropIndex('email_unique');
    await Mongo.collection('users').dropIndex('created_at_desc');
  }
}
```

#### **Why this pattern is preferred**

| Design choice                      | Reason                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------ |
| Uses `Schema.table(...)`           | Keeps index declarations readable                                        |
| Uses `table.index(...)`            | Supports names, uniqueness, descending keys, and other index spec fields |
| Names every important index        | Makes verification and rollback deterministic                            |
| Verifies with `listIndexes()`      | Compensates for `Schema`’s warn-and-continue behavior                    |
| Throws on missing indexes          | Prevents partial success from being recorded as success                  |
| Drops indexes directly in `down()` | Avoids accidentally dropping the whole collection                        |

> **Tip**
> Use `Schema.drop(collectionName)` only for migrations that own the entire lifecycle of that collection.

---

### **5. Minimal Safe Deployment Runner**

A migration runner script should make the client and database target explicit before calling `Migrator`.

```js picker
import { MongoClient, Mongo, Migrator } from '#rawmongo';

const url = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/app';
const dbName = process.env.MONGO_DB || 'app';

const client = new MongoClient(url);

try {
  await client.connect();

  Mongo.setDbName(dbName);

  console.log(`Running RawMongo migrations against database: ${dbName}`);

  await new Migrator(client).run();

  console.log('RawMongo migrations completed.');
} finally {
  await client.close();
}
```

#### **Deployment requirements**

| Requirement                       | Reason                                            |
| --------------------------------- | ------------------------------------------------- |
| Connect before running migrations | `Schema` depends on shared connected client state |
| Set DB explicitly                 | Avoids accidental fallback to `"test"`            |
| Use one client per run            | Keeps shared `Mongo` state predictable            |
| Close in `finally`                | Ensures connection pool cleanup                   |
| Avoid logging full URL            | Connection strings may contain credentials        |

---

### **6. Documentation Coverage Audit**

The required documentation categories have been covered across the chapter set.

| Required coverage area               | Covered in chapters       | Status    |
| ------------------------------------ | ------------------------- | --------- |
| Title and one-paragraph summary      | Chapter 1                 | ✅ Covered |
| Table of contents near the top       | Chapter 1                 | ✅ Covered |
| When to use vs not use               | Chapters 1, 2, 19         | ✅ Covered |
| Mental model                         | Chapters 1, 3, 18         | ✅ Covered |
| Lifecycle and state                  | Chapters 3, 14, 15        | ✅ Covered |
| Integration points                   | Chapters 3, 10, 16, 17    | ✅ Covered |
| ASCII flow diagrams                  | Chapters 1, 3, 13, 16, 18 | ✅ Covered |
| Quick start                          | Chapter 2                 | ✅ Covered |
| Exhaustive public API reference      | Chapter 4                 | ✅ Covered |
| Top-level export table               | Chapters 1, 4, 12         | ✅ Covered |
| Class/member tables                  | Chapters 4, 12            | ✅ Covered |
| Events table                         | Chapter 4                 | ✅ Covered |
| Options object deep dive             | Chapter 5                 | ✅ Covered |
| Public API vs internals              | Chapters 3, 4, 12, 14     | ✅ Covered |
| At least 8 relevant recipes          | Chapter 6                 | ✅ Covered |
| Performance characteristics          | Chapter 7                 | ✅ Covered |
| Optimization guidance                | Chapter 7                 | ✅ Covered |
| Debugging and troubleshooting matrix | Chapter 8                 | ✅ Covered |
| Security and safety notes            | Chapter 9                 | ✅ Covered |
| Compatibility/runtime assumptions    | Chapter 10                | ✅ Covered |
| FAQ with at least 8 questions        | Chapter 11                | ✅ Covered |
| Reference appendix                   | Chapter 12                | ✅ Covered |
| Operational playbook                 | Chapters 13, 16, 20       | ✅ Covered |
| Maintainer notes                     | Chapters 14, 15           | ✅ Covered |
| Native escape hatches                | Chapter 17                | ✅ Covered |
| Transformation reference             | Chapter 18                | ✅ Covered |
| Known limitations and non-goals      | Chapter 19                | ✅ Covered |

---

### **7. Final API Classification**

This section classifies every `schema.js` surface by stability and intended use.

#### **Public, documented API**

| Surface                                   | Classification             | Use directly? |
| ----------------------------------------- | -------------------------- | ------------- |
| `Schema`                                  | Public class facade        | Yes           |
| `Schema.create(collectionName, callback)` | Public static async method | Yes           |
| `Schema.table(collectionName, callback)`  | Public static async method | Yes           |
| `Schema.drop(collectionName)`             | Public static async method | Yes           |

#### **Callback-local internal machinery**

| Surface                              | Classification           | Use directly?             |
| ------------------------------------ | ------------------------ | ------------------------- |
| `Blueprint`                          | Internal class           | No external import        |
| `table.index(columns, options = {})` | Internal callback method | Yes, inside callback only |
| `table.unique(columns)`              | Internal callback method | Yes, inside callback only |
| `table.string(column)`               | Internal callback helper | Yes, inside callback only |
| `table.build()`                      | Internal method          | No, do not call manually  |

#### **Adjacent APIs for escape hatches**

| Surface                                       | Use when                         |
| --------------------------------------------- | -------------------------------- |
| `Mongo.collection(name).createIndex(...)`     | Fail-fast single-index operation |
| `Mongo.collection(name).createIndexes([...])` | Multi-index command batching     |
| `Mongo.collection(name).listIndexes()`        | Verification                     |
| `Mongo.collection(name).indexInformation()`   | Compact index summary            |
| `Mongo.collection(name).dropIndex(name)`      | Index-only rollback              |
| `client.db(name).createCollection(...)`       | Explicit collection creation     |

---

### **8. Final Risk Assessment**

| Risk                                 | Severity      | Cause                                                       | Required mitigation                  |
| ------------------------------------ | ------------- | ----------------------------------------------------------- | ------------------------------------ |
| Wrong database target                | High          | Shared `Mongo` state and `"test"` fallback                  | Set DB explicitly                    |
| Partial index creation               | High          | `build()` warns and continues                               | Verify required indexes              |
| Accidental collection drop           | High          | `Schema.drop()` drops entire collection                     | Use `dropIndex()` for index rollback |
| Empty `create()` no-op               | Medium        | No queued indexes means no DB work                          | Use `db.createCollection(...)`       |
| Ignored helper options               | Medium        | `unique()` and `string()` helpers do not forward extra args | Use `table.index(...)`               |
| Async callback race                  | Medium        | Callback promise is not awaited                             | Keep callback synchronous            |
| Poor multi-tenant isolation          | Medium        | No per-call target options                                  | Use lower-level targeted APIs        |
| Performance limits with many indexes | Medium        | One awaited command per queued index                        | Use `createIndexes([...])`           |
| Misread field declarations           | Low to medium | `string()` name resembles schema typing                     | Document as index shorthand only     |

---

### **9. Documentation Maintenance Checklist**

When `schema.js` changes, update this documentation set if any of the following changes occur.

| Code change                                              | Documentation sections to revisit   |
| -------------------------------------------------------- | ----------------------------------- |
| `Schema.create()` starts calling `createCollection()`    | Chapters 1, 2, 4, 5, 10, 18, 19     |
| `Schema.create()` and `Schema.table()` diverge           | Chapters 3, 4, 11, 15               |
| Callback becomes awaited                                 | Chapters 2, 3, 5, 8, 11, 15, 19     |
| `Blueprint.build()` becomes fail-fast                    | Chapters 4, 7, 8, 9, 13, 15, 16, 19 |
| `Blueprint.build()` uses `createIndexes([...])` batching | Chapters 7, 15, 17, 18, 19          |
| `unique()` accepts options                               | Chapters 4, 5, 11, 18, 19           |
| `string()` gains field-definition behavior               | Chapters 1, 4, 11, 18, 19           |
| `Schema` accepts `{ client, dbName }`                    | Chapters 5, 9, 10, 17, 19           |
| `Schema.drop()` changes ignored-error handling           | Chapters 4, 8, 11, 15, 19           |
| `Migrator` gains rollback support                        | Chapters 11, 13, 16, 20             |

> **Note**
> Most changes to this file are contract changes, not just internal refactors, because the module is small and nearly every line affects public behavior.

---

### **10. Final Acceptance Statement**

`schema.js` is ready to be documented and used as a production migration helper under the following interpretation:

```text picker
Schema is a static, migration-oriented facade for declaring indexes
and dropping collections through RawMongo’s shared Mongo state.
```

It should **not** be documented or sold as:

```text picker
a full schema engine,
a validation layer,
an explicit collection creation API,
a transaction-aware migration system,
or a fail-fast index orchestration framework.
```

The production-safe path is clear:

1. connect the client
2. set the intended DB
3. declare indexes synchronously
4. use explicit names
5. verify critical indexes
6. throw on verification failure
7. use lower-level APIs for anything outside `Schema`’s narrow scope

That is the complete operational contract the current source supports.



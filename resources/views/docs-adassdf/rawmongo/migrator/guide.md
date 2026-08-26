---
title: Migration Authoring Guide
description: CHAPTER 10 — Migration Authoring Guide, Naming Rules & Anti-Patterns
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Migration Authoring Guide
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is about writing migration files that behave well with RawMongo’s shipped `Migrator`. The runner’s contract is narrow and very explicit: it scans one folder, keeps only top-level `.js` files, sorts them lexically, imports each pending file, instantiates the module’s `default` export with `new`, awaits `up()`, and only then inserts a repository row into `migrations`. That execution model should drive how you name files, structure code, and decide what belongs inside `up()` versus outside it. 

### **1. The Smallest Safe Mental Model for Migration Authors**

A migration file is not a magical framework artifact. To `Migrator`, it is just a JavaScript module loaded with dynamic `import(...)`. The runner then reads `module.default`, does `new MigrationClass()`, and calls `await instance.up()`. No constructor arguments are passed, no `db` object is injected, and `down()` is never invoked by `run()`. 

That gives you four authoring rules immediately:

| Rule                                   | Why it exists                                                                                |
| -------------------------------------- | -------------------------------------------------------------------------------------------- |
| Default-export one constructible value | `run()` uses `const MigrationClass = module.default; const instance = new MigrationClass();` |
| Put real work in `up()`                | `run()` only awaits `instance.up()`                                                          |
| Treat `down()` as optional/manual      | The shipped runner never calls it                                                            |
| Do not rely on constructor injection   | The runner instantiates with `new MigrationClass()` and no arguments                         |

> **Warning**
> A migration class like `constructor(db) { ... }` will still instantiate, but `db` will be `undefined` unless your own code handles that. The runner does not supply dependencies. 

### **2. What a Valid Migration File Actually Looks Like**

The bundled example is the safest convention to follow: a default-exported class with an `up()` method and, optionally, a `down()` method. RawMongo itself ships an example migration named `20251218201938_create_sessions_table.js` that does exactly this. 

```js picker
import { Schema } from '#rawmongo';

export default class CreateSessionsTable {
  async up() {
    await Schema.create('sessions', (collection) => {
      collection.index('expires_at', { expireAfterSeconds: 0 });
    });
  }

  async down() {
    await Schema.drop('sessions');
  }
}
```

#### **Why this shape is safe**

* the module has a `default` export,
* the export is constructible,
* `up()` is awaitable,
* `down()` exists for manual rollback workflows even though `Migrator` ignores it.  

#### **What the runner does not require**

Strictly speaking, the default export does not have to be a class. It only has to be something usable with `new`. Even so, a class is the best convention because it matches the bundled example and keeps `up()` / `down()` obvious and readable. 

---

### **3. Naming Rules: Ordering and Identity Come from the Filename**

`Migrator` computes pending work from two inputs:

1. filenames already stored in `migrations`, and
2. the current folder contents after `.filter(f => f.endsWith('.js')).sort()`. 

That means the filename does double duty:

* it controls **execution order**, and
* it is the migration’s **logical identity** in the repository. 

### **3.1 Recommended filename format**

Use a lexically sortable timestamp prefix followed by a stable descriptive suffix.

```text
20260101090000_create_users.js
20260101100000_backfill_user_status.js
20260101120000_add_unique_email_index.js
```

#### **Why this works**

Because the runner uses plain string sort, timestamp-style names naturally produce deterministic order without any custom parser. 

### **3.2 Rules to follow after release**

| Rule                                                       | Reason                                                           |
| ---------------------------------------------------------- | ---------------------------------------------------------------- |
| Never rename an applied migration file                     | Repository identity is the filename only                         |
| Keep basenames globally unique per target database         | The repository stores only `migration: file`, not folder path    |
| Do not put helper `.js` files in the migration folder root | The runner will treat them as migrations if pending              |
| Keep ordering intentional                                  | The runner does not understand dependencies beyond lexical order |

> **Warning**
> Two different folders that both contain `20260101000000_init.js` are not distinguishable to the repository if they target the same database. `Migrator` records only the basename, not the folder path. 

---

### **4. Keep All Real Side Effects Inside `up()`**

Because `Migrator` uses dynamic `import(...)`, the module body runs when the file is imported, before the runner ever calls `up()`. Then the runner constructs the default export and awaits `up()`. 

#### **Bad pattern**

```js picker
import { Mongo } from '#rawmongo';

// Top-level side effect: runs at import time
await Mongo.collection('users').drop();

export default class DropUsers {
  async up() {}
}
```

#### **Safe pattern**

```js picker
import { Mongo } from '#rawmongo';

export default class DropUsers {
  async up() {
    await Mongo.collection('users').drop();
  }
}
```

#### **Why this matters**

Top-level side effects are harder to reason about because they happen:

* before the success record is inserted,
* before `up()` acts as a clear boundary,
* and outside the normal “import → construct → up → record” mental model. 

> **Tip**
> Keep top-level code limited to imports, constants, and tiny pure helpers. Put database mutations inside `up()` and manual cleanup logic inside `down()`.

---

### **5. Choose the Right Authoring Style**

RawMongo gives migration files at least three practical styles:

1. `Schema`-based convenience migrations,
2. direct `Mongo.collection(...)` migrations,
3. `Mongo.table(...)` query-builder migrations.   

Each style is useful, but they have different safety characteristics.

#### **5.1 `Schema` for concise index-oriented migrations**

`Schema.create()` and `Schema.table()` build a `Blueprint` and then call `build()`, which creates indexes through `Mongo.collection(...).createIndex(...)`. That makes `Schema` nice for concise collection/index setup. 

```js picker
import { Schema } from '#rawmongo';

export default class AddSessionsTTLIndex {
  async up() {
    await Schema.table('sessions', (table) => {
      table.index('expires_at', { expireAfterSeconds: 0 });
    });
  }

  async down() {
    await Schema.drop('sessions');
  }
}
```

#### **5.2 Direct `Mongo.collection(...)` for fail-fast index work**

`Schema` catches index errors and logs warnings instead of rethrowing them. For critical indexes, direct collection calls are stricter because the error is not downgraded by `Blueprint.build()`. 

```js picker
import { Mongo } from '#rawmongo';

export default class AddUniqueEmailIndex {
  async up() {
    await Mongo.collection('users').createIndex(
      { email: 1 },
      { unique: true }
    );
  }
}
```

#### **5.3 `Mongo.table(...)` for data backfills**

`Mongo.table(name)` returns a `QueryBuilder`, and the builder exposes fluent filters plus `update()` / `insert()` / `delete()`. That is useful for backfills and one-off data normalization.  

```js picker
import { Mongo } from '#rawmongo';

export default class BackfillUserStatus {
  async up() {
    await Mongo.table('users')
      .whereNull('status')
      .update({ status: 'active' });
  }
}
```

> **Note**
> The builder’s `update(data)` method issues `updateMany(this._filter, { $set: data })`, so this style is appropriate for set-style backfills, not full-document replacement. 

---

### **6. The Most Important `Schema` Caveats**

`Schema` is convenient, but two implementation details matter a lot when you author migrations.

#### **6.1 `Schema.create()` does not explicitly create the collection**

The code comments say collection creation is implicit and the implementation simply builds indexes. If the blueprint contains no indexes, `build()` returns immediately. 

That means this migration is misleading:

```js picker
import { Schema } from '#rawmongo';

export default class CreateLogs {
  async up() {
    await Schema.create('logs');
  }
}
```

It looks like a collection-creation migration, but in the shipped implementation it does not explicitly call `createCollection()` and `Blueprint.build()` exits early when there are no indexes. 

#### **6.2 `Schema` index failures are warnings, not hard failures**

Inside `Blueprint.build()` each `createIndex(...)` call is wrapped in `try/catch`, logging either:

* `  └─ Indexed ...`
* or `  ⚠️ Failed index on ...` 

So a migration like this can still be recorded as applied if the only failure is an index error caught by `Schema`:

```js picker
import { Schema } from '#rawmongo';

export default class AddUniqueEmail {
  async up() {
    await Schema.table('users', (table) => {
      table.unique('email');
    });
  }
}
```

> **Warning**
> Use `Schema` for convenience when warning-and-continue behavior is acceptable. Use direct `Mongo.collection(...).createIndex(...)` when a failed index must abort the migration. 

---

### **7. Copy/Paste-Ready Authoring Templates**

### **7.1 Convenience template: index-backed collection setup**

```js picker
import { Schema } from '#rawmongo';

export default class CreateSessionsTable {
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

Use this when the migration’s main job is to introduce a collection plus one or more indexes, and warning-level index handling is acceptable.  

### **7.2 Fail-fast template: critical unique index**

```js picker
import { Mongo } from '#rawmongo';

export default class AddUniqueEmailIndex {
  async up() {
    await Mongo.collection('users').createIndex(
      { email: 1 },
      { unique: true }
    );
  }

  async down() {
    await Mongo.collection('users').dropIndex('email_1');
  }
}
```

Use this when a missing index is unacceptable and should stop the migration immediately. The index name `email_1` matches the current DB-level auto-name generation rule when no explicit name is supplied.  

### **7.3 Data backfill template**

```js picker
import { Mongo } from '#rawmongo';

export default class BackfillUserStatus {
  async up() {
    await Mongo.table('users')
      .whereNull('status')
      .update({ status: 'active' });
  }
}
```

Use this when you need to normalize existing documents rather than define indexes.  

### **7.4 Ordered three-step rollout template**

Split structural and data work into separate files rather than one giant migration.

```text
20260101090000_create_users.js
20260101100000_backfill_user_status.js
20260101110000_add_unique_email_index.js
```

This pattern works well because `Migrator` already guarantees lexical order. It keeps each file focused and makes failure boundaries easier to understand. 

---

### **8. Anti-Pattern Matrix**

| Anti-pattern                                                      | Why it is risky                                                     | Safer alternative                                                                         |
| ----------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Putting destructive work at module top level                      | Module body runs during `import(...)`, before `up()`                | Keep all mutations inside `up()`                                                          |
| Assuming `Schema.create('name')` always creates a collection      | `Blueprint.build()` returns immediately when there are no indexes   | Define at least one index, or use a DB-level explicit collection creation path            |
| Using `Schema` for non-negotiable indexes                         | `Schema` catches index errors and only warns                        | Use `Mongo.collection(...).createIndex(...)`                                              |
| Renaming an already applied file                                  | Repository identity is the filename only                            | Keep released filenames immutable                                                         |
| Reusing the same basename in multiple folders                     | Repository rows store only `migration: file`                        | Make basenames globally unique per target DB                                              |
| Expecting constructor DI inside migration classes                 | `Migrator` does `new MigrationClass()` with no arguments            | Resolve dependencies from imports like `Mongo` / `Schema`                                 |
| Hard-coding a different database in migration code without intent | Repository tracking and migration effects can land in different DBs | Stay on the same `Mongo` wiring path as `Migrator` unless you deliberately need otherwise |
| Writing one huge mixed DDL + backfill + constraint migration      | Failures become harder to repair and rerun safely                   | Split into ordered, smaller files                                                         |
| Running migrations on a hot request path                          | The runner does synchronous filesystem work and serial DB work      | Run migrations in deployment or startup scripts                                           |

> **Warning**
> The most subtle anti-pattern is “looks successful, but isn’t.” A migration can finish, get recorded in `migrations`, and still miss an expected index if it used `Schema` and the failure was only warned.  

---

### **9. Using RawMongo Wiring Correctly from Inside Migrations**

`Migrator.run()` reads and writes repository state through `Mongo.table('migrations')`, and `Mongo` resolves its client from `Mongo._client || Model._client` and its DB name from `Mongo._dbName || Model._dbName || "test"`. `MongoClient.connect()` wires those globals automatically.  

That leads to one strong recommendation for migration authors:

#### **Prefer imports that stay on the same RawMongo wiring path**

Good:

```js picker
import { Mongo, Schema } from '#rawmongo';
```

Less safe unless deliberate:

```js picker
// hard-codes a different database name than the migrator may be using
const db = Mongo.db('analytics');
```

#### **Why this matters**

If your migration mutates one database while `Migrator` records success in another, the repository will no longer describe the real state that `up()` changed. That mismatch is not prevented by the module. It is an authoring mistake.   

> **Note**
> This is also why constructor injection is not the right mental model here. The shared `Mongo` facade is the actual runtime binding path that `Migrator` itself uses.  

---

### **10. Advanced but Safe Authoring Patterns**

### **10.1 Idempotent index guard**

When you need to avoid duplicate work explicitly, inspect existing indexes first.

```js picker
import { Mongo } from '#rawmongo';

export default class EnsureEmailIndex {
  async up() {
    const col = Mongo.collection('users');
    const indexes = await col.listIndexes();

    if (!indexes.some((idx) => idx.name === 'email_1')) {
      await col.createIndex({ email: 1 });
    }
  }
}
```

This pattern is useful because `Migrator` itself only tracks filenames, not whether a partial manual fix already created the index you need. `Db.listIndexes()` and `Collection.listIndexes()` are both part of the driver layer. 

### **10.2 Separate structure from enforcement**

A mature rollout often works better as:

1. create collection / helper indexes,
2. backfill data,
3. add strict uniqueness or other enforcement. 

That ordering fits the runner’s lexical execution model and makes recovery simpler if step 2 or step 3 fails.

### **10.3 Keep `down()` honest**

Even though `Migrator` never calls `down()`, it still helps to write one when rollback is plausible.

Good `down()` candidates:

* dropping an index you created,
* dropping a collection added only by that migration,
* deleting clearly namespaced seed or setup rows.

Poor `down()` candidates:

* lossy backfills,
* destructive rewrites without a preserved source state,
* migrations that merge or collapse user data irreversibly.

> **Tip**
> Treat `down()` as a manual recovery aid, not as proof that every migration is fully reversible.

---

### **11. Author Checklist**

Before adding a migration file, verify all of these:

| Check                                                                           | Why it matters                                                      |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| The file is a top-level `.js` file in the migration folder                      | That is the only discovery rule `Migrator` uses                     |
| The filename is lexically sortable and globally unique                          | Ordering and identity both depend on the filename                   |
| The module default-exports a constructible class or function                    | The runner does `new MigrationClass()`                              |
| All real side effects live inside `up()`                                        | Module body executes at import time                                 |
| The migration uses `Schema`, `Mongo.collection`, or `Mongo.table` intentionally | Each style has different failure semantics                          |
| Critical indexes do not depend on warning-only behavior                         | `Schema` catches and logs index failures                            |
| The migration stays on the intended database binding path                       | The repository and the migration should describe the same target DB |
| `down()` is either meaningful or omitted deliberately                           | The runner ignores it, but manual workflows may not                 |

---

### **12. Chapter Summary**

Good `Migrator` authoring is mostly discipline around the runner’s exact control flow.

The key rules are simple:

* default-export a constructible migration type,
* keep all mutations inside `up()`,
* name files for lexical order and stable identity,
* use `Schema` for convenience,
* use direct `Mongo.collection(...)` calls for fail-fast critical indexes,
* use `Mongo.table(...)` for clear data backfills,
* and never forget that `Migrator` records success by filename only, after `up()` resolves.   



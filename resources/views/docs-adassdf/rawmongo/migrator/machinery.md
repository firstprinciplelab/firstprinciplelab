---
title: Internal Machinery
description: CHAPTER 8 — Important Internal Machinery, Extension Points & Maintainer Notes
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Internal Machinery
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is for maintainers, framework integrators, and teams that want to extend `Migrator` rather than only call `run()`. The file itself is small, but it relies on several non-obvious behaviors in adjacent RawMongo modules: `Mongo`’s constructor returns a `Collection`, `Collection.table()` returns a mutable `QueryBuilder`, the repository read path fully materializes applied filenames, and the repository write path injects `_id` client-side before sending the insert. Understanding that chain makes customization much safer.

### **1. Internal Dependency Map**

`migrator.js` contains almost no private machinery of its own. Most of its behavior is delegated outward.

| Dependency                                                | Role in `Migrator`                                      | What the code relies on                          | Stable?                                      |
| --------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------- |
| `fs`                                                      | Folder existence check, creation, and file listing      | `existsSync`, `mkdirSync`, `readdirSync`         | ✅ Node standard library                      |
| `path`                                                    | Default folder resolution and import specifier building | `resolve`, `join`                                | ✅ Node standard library                      |
| `Mongo`                                                   | Repository access for applied rows and inserts          | `Mongo.table('migrations')`                      | ✅ Public, but depends on shared global state |
| `Collection`                                              | Returned indirectly by `new Mongo(name)`                | `.table()` returns a `QueryBuilder`              | ✅ Public                                     |
| `QueryBuilder`                                            | Used indirectly for `pluck()` and `insert()`            | Mutable builder state, raw document behavior     | ✅ Public                                     |
| `MongoClient`                                             | Typical constructor input and global wiring source      | `.db(name)`, `connect()`, `close()`              | ✅ Public                                     |
| Migration files                                           | Executed units of work                                  | Default-exported constructible value with `up()` | ✅ Convention enforced at runtime             |
| `Schema` / `Mongo.collection(...)` inside migration files | Common authoring dependencies                           | Whatever `up()` chooses to do                    | ✅ Public adjacent APIs                       |

> **Note**
> `migrator.js` defines no module-level caches, no helper functions, and no private classes. Its most important “internal” behavior actually lives in other modules.

---

### **2. The Non-Obvious Return Chain That Makes `run()` Work**

The most important internal detail is this one:

#### **`Mongo` does not behave like a normal class constructor**

`Mongo.table(name)` works because the `Mongo` constructor returns a `Collection`, not a `Mongo` instance.

#### **Runtime object chain**

| Expression                  | Declared as                | Actual runtime result                                | Why it matters                                                      |
| --------------------------- | -------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------- |
| `new Mongo('migrations')`   | `Mongo` class construction | `Collection` instance                                | The constructor explicitly returns `client.db(...).collection(...)` |
| `Mongo.table('migrations')` | Static helper on `Mongo`   | `QueryBuilder` instance                              | It calls `new Mongo(name).table()`                                  |
| `Collection.table()`        | `Collection` method        | `QueryBuilder` instance                              | Repository reads and writes use the fluent builder                  |
| `QueryBuilder.insert(data)` | Builder write helper       | Insert result from `Collection.insertOne/insertMany` | `Migrator` ignores the returned insert metadata                     |

#### **ASCII flow**

```text picker
Migrator.run()
  -> Mongo.table('migrations')
      -> new Mongo('migrations')      // returns Collection
      -> Collection.table()           // returns QueryBuilder
      -> QueryBuilder.pluck()/insert()
```

#### **Why this matters for maintainers**

If you replace `Mongo.table(...)` inside a custom migrator, you are replacing more than a convenience call. You are changing:

* how the client is resolved,
* how the database name is resolved,
* whether you get a raw collection or a builder,
* whether repository operations inherit mutable builder state.

> **Warning**
> Do not assume `new Mongo('users') instanceof Mongo` is meaningful. In this codebase, `new Mongo(...)` is effectively a `Collection` factory.

---

### **3. Annotated Source Walkthrough**

#### **3.1 Constructor phase**

The constructor performs exactly three assignments:

```js picker
this.client = client;
this.db = client.db('test');
this.migrationsPath = path.resolve('./database/migrations');
```

#### **Immediate implications**

| Field            | Source                  | Used by shipped `run()`? | Notes                                                 |
| ---------------- | ----------------------- | -----------------------: | ----------------------------------------------------- |
| `client`         | Constructor argument    |          Indirectly only | Useful for subclasses                                 |
| `db`             | `client.db('test')`     |                       No | Stored but ignored by the base `run()` implementation |
| `migrationsPath` | CWD-based absolute path |                      Yes | Main instance-level extension point                   |

The constructor itself does **not**:

* connect the client,
* validate the folder,
* validate the migration repository,
* validate the migration file contract.

#### **3.2 Repository read path**

The first meaningful line in `run()` is:

```js picker
const ran = await Mongo.table('migrations').pluck('migration');
```

That expands into this call sequence:

| Step                        | Runtime object      | What happens                                       |
| --------------------------- | ------------------- | -------------------------------------------------- |
| `Mongo.table('migrations')` | `QueryBuilder`      | Builds a fresh builder from a raw collection       |
| `.pluck('migration')`       | `Promise<string[]>` | Adds a projection and reads all rows               |
| `pluck()`                   | Raw docs array      | Calls `select('migration')`, then `get()`          |
| `get()`                     | Raw docs array      | Calls `collection.find(filter, options).toArray()` |
| `toArray()`                 | Array               | Fully materializes the result set in memory        |

#### **Important nuances**

* No model class is attached, so repo rows are plain objects, not hydrated instances.
* No cache is enabled, even though `QueryBuilder` supports caching.
* No sort is applied to the repository read.
* Duplicate repo rows do not change the pending decision, because `includes(file)` only needs one match.

> **Tip**
> The base implementation uses a **fresh** builder for each repository interaction. That is a good pattern to preserve when subclassing, because `QueryBuilder` instances are mutable.

#### **3.3 File discovery phase**

After the repository read, `run()` does this:

```js picker
if (!fs.existsSync(this.migrationsPath)) {
  fs.mkdirSync(this.migrationsPath, { recursive: true });
}

const files = fs.readdirSync(this.migrationsPath)
  .filter((f) => f.endsWith('.js'))
  .sort();
```

#### **Observed behavior**

| Behavior                             | Source-level rule                     | Consequence                                                        |
| ------------------------------------ | ------------------------------------- | ------------------------------------------------------------------ |
| Missing folder is created            | `mkdirSync(..., { recursive: true })` | Typos can produce an empty folder rather than an immediate failure |
| Scan is top-level only               | `readdirSync(...)` only               | Nested migration folders are ignored                               |
| `.js` is the only accepted extension | `.endsWith('.js')`                    | `.mjs`, `.cjs`, `.ts` are ignored                                  |
| Ordering is lexical                  | Default `.sort()`                     | Timestamp-style filenames work well                                |

Pending files are then computed with:

```js picker
const pending = files.filter((f) => !ran.includes(f));
```

That means repository identity is the basename only.

#### **3.4 Execution phase**

For each pending file, the base implementation does:

```js picker
const module = await import(path.join(this.migrationsPath, file));
const MigrationClass = module.default;
const instance = new MigrationClass();
await instance.up();
```

#### **What is validated by code**

Nothing explicitly.

#### **What must be true at runtime**

| Requirement                          | Enforced how                        |
| ------------------------------------ | ----------------------------------- |
| Module must be importable            | `import(...)` must succeed          |
| `default` export must exist          | `module.default` must be usable     |
| Default export must be constructible | `new MigrationClass()` must succeed |
| Instance must have `up()`            | `await instance.up()` must succeed  |

#### **What the base implementation does not check**

* whether the default export is actually a class,
* whether `up` exists before calling it,
* whether `down` exists,
* whether the migration file has already changed since it was first applied.

> **Warning**
> Top-level module code runs during `import(...)`, before `up()` is called.

#### **3.5 Repository write path**

After `up()` succeeds, `run()` records the migration with:

```js picker
await Mongo.table('migrations').insert({
  migration: file,
  batch: 1,
  ran_at: new Date()
});
```

That expands into this write path:

| Step                        | Runtime object | What happens                                     |
| --------------------------- | -------------- | ------------------------------------------------ |
| `Mongo.table('migrations')` | `QueryBuilder` | Builds a fresh builder                           |
| `.insert(doc)`              | Insert result  | Delegates to `Collection.insertOne(doc)`         |
| `insertOne(doc)`            | Insert result  | Delegates to `insertMany([doc])`                 |
| `insertMany(docs)`          | Insert result  | Adds `_id` if missing, then sends insert command |

#### **Subtle but real side effect**

`Collection.insertMany(...)` mutates inserted documents by assigning `_id` when one is missing.

In the shipped `run()`, that mutation happens to a fresh object literal and is discarded immediately, so it is harmless. In custom code, it matters if you reuse the same object after insert.

---

### **4. Source-Level Behaviors That Are Easy to Miss**

#### **4.1 Fresh builders are intentional**

`QueryBuilder` is stateful. Methods such as:

* `select(...)`
* `where(...)`
* `orderBy(...)`
* `limit(...)`

mutate internal fields like `_filter` and `_options`.

The shipped migrator avoids leaking that state by creating a new builder each time:

```js picker
await Mongo.table('migrations').pluck('migration');
await Mongo.table('migrations').insert(...);
```

##### **Good pattern**

```js picker
const ran = await Mongo.table('migrations').pluck('migration');

await Mongo.table('migrations')
  .where('migration', '20260101090000_init.js')
  .delete();
```

##### **Avoid for unrelated operations**

```js picker
const repo = Mongo.table('migrations');

await repo.pluck('migration');
// repo now carries projection state

await repo.where('migration', '20260101090000_init.js').delete();
// same mutable builder instance reused for a different concern
```

> **Note**
> Reusing one builder can still appear to work in some cases, but that is incidental. The safer pattern is one fresh builder per logical query.

#### **4.2 Duplicate repo rows do not cause reruns**

If the `migrations` collection contains duplicate rows for the same filename, `ran.includes(file)` still returns `true`, so the file remains treated as already applied.

That means duplicates are bad repository hygiene, but they do **not** cause the file to run again.

#### **4.3 The module does not try to bust import caches**

The base implementation always imports the same path string for the same file:

```js picker
await import(path.join(this.migrationsPath, file));
```

It does not:

* append a cache-busting query string,
* vary the specifier,
* clear any loader cache,
* unload previously imported migration modules.

In a long-lived process, that means the migrator itself provides no special “reload edited file” behavior.

#### **4.4 Migration classes receive no injected dependencies**

The base runner does:

```js picker
const instance = new MigrationClass();
await instance.up();
```

It does **not** pass:

* the client,
* the db handle,
* a session,
* a logger,
* the repository collection,
* the current filename.

So migration files must source their own dependencies, typically through `Mongo`, `Schema`, or other module imports.

#### **4.5 The console logs mark useful failure boundaries**

The order is:

1. log `Migrating: <file>`,
2. import the file,
3. instantiate the class,
4. call `up()`,
5. write the repo row,
6. log `Migrated:  <file>`.

So if the last visible line is:

```text picker
Migrating: 20260101090000_add_index.js
```

the failure happened during one of these steps:

* import,
* class construction,
* `up()`,
* repository insert.

That is a narrow and useful diagnostic boundary.

---

### **5. Extension Surfaces Ranked by Safety**

The base file has no hidden plugin system. In practice, subclassing and field reassignment are the real extension model.

| Surface                                                         | What it lets you change                             | Safety            | Guidance                                                            |
| --------------------------------------------------------------- | --------------------------------------------------- | ----------------- | ------------------------------------------------------------------- |
| `migrationsPath` field                                          | Folder layout                                       | ✅ Low risk        | Easiest supported customization                                     |
| `ensureRepoExists()`                                            | Repository bootstrap and indexes                    | ✅ Low risk        | Keep it idempotent and fast                                         |
| `this.client` in subclasses                                     | Direct repo binding via the client                  | ⚠️ Medium         | Good for avoiding global `Mongo` state                              |
| Overriding `run()`                                              | Batch semantics, validation, logging, binding model | ⚠️ Medium to high | Preserve serial execution unless you intentionally change semantics |
| Switching repo identity away from filename                      | Pending detection model                             | ❌ High            | Requires repository migration and behavioral change                 |
| Reusing a single mutable `QueryBuilder` across read/write steps | Implementation convenience                          | ❌ High            | Easy to introduce hidden state bugs                                 |
| Depending on `Mongo._client` / `Mongo._dbName` directly         | Shared global state                                 | ❌ High            | Debug only, not a clean extension surface                           |

> **Warning**
> The safest customizations leave these invariants intact: top-level `.js` scan, lexical sort, serial loop, and “record success only after `up()` resolves.”

---

### **6. Source-Backed Customization Patterns**

### **6.1 Client-bound repository access**

This pattern removes the base class’s dependency on global `Mongo` state and keeps repository reads and writes bound to the constructor’s client.

```js picker
import fs from 'fs';
import path from 'path';
import { MongoClient, Migrator } from '#rawmongo';

class ClientBoundMigrator extends Migrator {
  repoCollection() {
    return this.client.db().collection('migrations');
  }

  async ensureRepoExists() {
    await this.repoCollection().createIndex(
      { migration: 1 },
      { unique: true }
    );
  }

  async run() {
    await this.ensureRepoExists();

    const ran = await this.repoCollection().table().pluck('migration');

    if (!fs.existsSync(this.migrationsPath)) {
      fs.mkdirSync(this.migrationsPath, { recursive: true });
    }

    const files = fs.readdirSync(this.migrationsPath)
      .filter((f) => f.endsWith('.js'))
      .sort();

    const pending = files.filter((f) => !ran.includes(f));

    if (pending.length === 0) {
      console.log('Nothing to migrate.');
      return;
    }

    console.log(`Found ${pending.length} pending migrations.`);

    for (const file of pending) {
      console.log(`Migrating: ${file}`);

      const mod = await import(path.join(this.migrationsPath, file));
      const MigrationClass = mod.default;

      if (typeof MigrationClass !== 'function') {
        throw new TypeError(`${file} must default-export a constructible class`);
      }

      const instance = new MigrationClass();

      if (typeof instance.up !== 'function') {
        throw new TypeError(`${file} must implement up()`);
      }

      await instance.up();

      await this.repoCollection().table().insert({
        migration: file,
        batch: 1,
        ran_at: new Date()
      });

      console.log(`Migrated:  ${file}`);
    }
  }
}

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new ClientBoundMigrator(client);
await migrator.run();

await client.close();
```

#### **What changed compared to the shipped implementation**

| Concern              | Shipped `Migrator`    | `ClientBoundMigrator`             |
| -------------------- | --------------------- | --------------------------------- |
| Repository binding   | Global `Mongo` facade | Constructor’s `client.db()`       |
| Repo index bootstrap | None                  | Unique index on `migration`       |
| Migration validation | Native failures only  | Clear explicit `TypeError` checks |

### **6.2 Real batch numbers**

This pattern keeps the overall shipped flow but makes `batch` meaningful.

```js picker
import fs from 'fs';
import path from 'path';
import { MongoClient, Migrator, Mongo } from '#rawmongo';

class RealBatchMigrator extends Migrator {
  async ensureRepoExists() {
    await Mongo.collection('migrations').createIndex(
      { migration: 1 },
      { unique: true }
    );
  }

  async nextBatchNumber() {
    const last = await Mongo.table('migrations')
      .orderBy('batch', 'desc')
      .orderBy('ran_at', 'desc')
      .first();

    return (last?.batch ?? 0) + 1;
  }

  async run() {
    await this.ensureRepoExists();

    const ran = await Mongo.table('migrations').pluck('migration');

    if (!fs.existsSync(this.migrationsPath)) {
      fs.mkdirSync(this.migrationsPath, { recursive: true });
    }

    const files = fs.readdirSync(this.migrationsPath)
      .filter((f) => f.endsWith('.js'))
      .sort();

    const pending = files.filter((f) => !ran.includes(f));

    if (pending.length === 0) {
      console.log('Nothing to migrate.');
      return;
    }

    const batch = await this.nextBatchNumber();

    console.log(`Found ${pending.length} pending migrations in batch ${batch}.`);

    for (const file of pending) {
      console.log(`Migrating: ${file}`);

      const mod = await import(path.join(this.migrationsPath, file));
      const MigrationClass = mod.default;
      const instance = new MigrationClass();

      await instance.up();

      await Mongo.table('migrations').insert({
        migration: file,
        batch,
        ran_at: new Date()
      });

      console.log(`Migrated:  ${file}`);
    }
  }
}

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new RealBatchMigrator(client);
await migrator.run();

await client.close();
```

> **Tip**
> If you override `run()`, decide deliberately whether you want to preserve the original “insert the repo row only after `up()` succeeds” rule. That rule is one of the base class’s most important semantics.

---

### **7. Not Part of the Stable API**

These surfaces are observable, but they are better treated as implementation details or debug aids than as contracts to build against.

| Surface                                         | Why it is internal-ish                                    | Guidance                                                 |
| ----------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------- |
| `this.db` on `Migrator`                         | Public field, but ignored by the shipped `run()`          | Do not treat it as the authoritative target DB           |
| `Mongo._client` / `Mongo._dbName`               | Shared global state used indirectly by `Mongo.table(...)` | Useful for debugging, not for clean application design   |
| `Model._client` / `Model._dbName`               | Fallback shared global state                              | Same caution as above                                    |
| `QueryBuilder._filter`, `_options`, `_pipeline` | Mutable internal state                                    | Create fresh builders instead of reaching into internals |
| Exact `console.log(...)` message text           | Operationally useful, but not a formal logging API        | Wrap `run()` if you need structured logs                 |
| Exact import-specifier construction             | Current implementation detail                             | Own portability and reload behavior if you customize it  |

> **Warning**
> The strangest adjacent behavior is still the `Mongo` constructor returning a `Collection`. It is real and relied on, but it is not a great thing to build type assumptions around.

---

### **8. Maintainer Checklist Before Changing `migrator.js`**

If you patch or fork the module, these are the changes most likely to alter behavior in important ways.

| Change                                                                | Why it matters                                                    | Safe default                                                         |
| --------------------------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------- |
| Replacing lexical `.sort()`                                           | Changes execution order                                           | Keep timestamp-style lexical ordering                                |
| Changing basename-only identity                                       | Changes rerun semantics and repo compatibility                    | Keep `migration: file` unless you also migrate repo history          |
| Reusing one builder across steps                                      | Risks state leakage from `select`, `where`, `limit`, or `orderBy` | Use fresh builders per logical query                                 |
| Moving repo insert before `up()`                                      | Marks failed migrations as applied                                | Keep insert after successful `up()`                                  |
| Parallelizing the loop                                                | Changes ordering, error isolation, and operational risk           | Keep `for...of` + `await`                                            |
| Depending on `this.db` in some paths and `Mongo.table(...)` in others | Can split repo access and migration work across DBs               | Pick one binding model and use it consistently                       |
| Catching and continuing after one failed file                         | Can run later migrations on top of partial earlier state          | Stop on first failure unless you have a stronger orchestration model |

---

### **9. Chapter Summary**

`Migrator` looks simple because the file is short, but the real behavior is spread across RawMongo’s collection, builder, and global-facade layers. The most important implementation facts are these:

* `Mongo.table('migrations')` works through a non-obvious constructor chain,
* `QueryBuilder` is mutable, so fresh builders are the safe pattern,
* repository rows are recorded through normal collection inserts, including client-side `_id` injection,
* migration classes are imported and constructed with no injected dependencies,
* the safest extension surfaces are `migrationsPath`, `ensureRepoExists()`, and carefully overridden `run()` implementations.

That makes `Migrator` easy to wrap, but only if you preserve the source-level invariants that the current module depends on.

Reply: “Begin Chapter 9” to continue.

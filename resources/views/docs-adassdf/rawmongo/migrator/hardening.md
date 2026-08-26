---
title: Hardening Patch Set
description: CHAPTER 12 — Hardening Patch Set, Safe Forking & Upgrade Path
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Hardening Patch Set
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is for maintainers who are no longer asking “how does `Migrator` work?” and are now asking “what is the safest way to patch it without changing its contract?” The source code points to a small, high-value hardening set: fix the RawNode helper mismatch, stop treating `Schema` like an instance API, explicitly bootstrap the migration repository, and add validation around imported migration modules. A deeper fork that removes the repository’s dependency on the global `Mongo` facade is also possible, but it should be treated as a deliberate design change rather than a casual cleanup.    

### **1. Patch Priority Matrix**

The table below focuses only on changes the code itself justifies today.

| Priority  | Patch target                 | Current code path                                                                       | Why it matters                                                                                               | Safest fix                                                       | Break risk |
| --------- | ---------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | ---------- |
| ✅ High    | `RawMongoManager.migrator()` | `new Migrator(this.db())`                                                               | `Migrator` immediately calls `client.db('test')`, so a `Db` argument does not match the constructor shape    | Pass the client, not the `Db`                                    | Low        |
| ✅ High    | `mongo.schema` helper        | `new Schema(this.db())`                                                                 | `Schema` exposes static `create`, `table`, and `drop`; the visible API is class-based, not instance-oriented | Bind `Schema` as a class, not as an instance helper              | Low        |
| ✅ High    | Repository bootstrap         | `ensureRepoExists()` is empty                                                           | No explicit collection creation, no index creation, no uniqueness protection                                 | Create the repo explicitly and add a unique index on `migration` | Low        |
| ✅ Medium  | Migration module validation  | Base `run()` does `new MigrationClass()` and `await instance.up()` with no prior checks | Failures are real, but they are less clear than they could be                                                | Add explicit validation of `default` export and `up()`           | Low        |
| ⚠️ Medium | Repository binding model     | Base `run()` reads and writes through `Mongo.table('migrations')`                       | The repo depends on shared global `Mongo` state instead of the stored `client`/`db` fields                   | Use a client-bound subclass or fork for repo access              | Medium     |
| ⚠️ High   | Repository identity model    | Pending detection is filename-only                                                      | Changing identity semantics breaks compatibility with existing `migrations` rows                             | Leave as-is unless you are migrating repository history too      | High       |

These priorities come directly from the `Migrator`, `Mongo`, `MongoClient`, `Schema`, and `MongoServiceProvider` source paths already covered in previous chapters. The key facts are unchanged: `run()` uses `Mongo.table('migrations')`, `Mongo` resolves through global shared state, `MongoClient.connect()` wires that shared state, `Schema` is static-only in the visible API, and `RawMongoManager.migrator()` currently passes a `Db` into `new Migrator(...)`.     

### **2. Minimal Provider Fixes That Preserve the Public Surface**

These two patches give the biggest return for the least behavioral change.

#### **2.1 Fix `RawMongoManager.migrator()`**

The shipped helper currently does this:

```js picker
migrator(dbName) {
  if (dbName) return new Migrator(this.db(dbName));
  if (!this._migrator) this._migrator = new Migrator(this.db());
  return this._migrator;
}
```

But `Migrator` currently expects a client-like object and immediately executes:

```js picker
this.db = client.db('test');
```

So the smallest constructor-shape fix is to pass the manager’s underlying client instead of its `Db` handle.  

```js picker
migrator() {
  if (!this._migrator) this._migrator = new Migrator(this._client);
  return this._migrator;
}
```

> **Warning**
> The `dbName` overload is not safely representable by the base `Migrator` design, because the base `run()` method ignores `this.db` and resolves the repository through `Mongo.table('migrations')`. A true per-database helper either needs a deeper fork of `Migrator` or explicit process-wide `Mongo.setDbName(...)` mutation before the run.  

#### **2.2 Fix `mongo.schema` to expose the class, not an instance**

The provider already binds the `Schema` class directly, which aligns with RawMongo’s root export surface. By contrast, the helper binding currently routes through `manager.schema()`, which constructs `new Schema(this.db())` even though the visible `Schema` API is static-only: `Schema.create(...)`, `Schema.table(...)`, and `Schema.drop(...)`.   

A safer container binding is:

```js picker
this.app.singleton('mongo.schema', () => Schema);
```

That keeps `mongo.schema` aligned with the documented and exported surface of the module instead of fabricating an instance-oriented helper that the source code does not actually define.  

> **Note**
> The same logic is why `app.resolve('Migrator')` and `app.resolve('Schema')` are the most trustworthy container bindings today: they return the exported classes themselves, not convenience instances whose constructor shapes may drift out of alignment.  

### **3. Conservative Hardening: A Source-Accurate `HardenedMigrator`**

The subclass below keeps the visible `Migrator` contract intact:

* same constructor shape,
* same `migrationsPath` field,
* same `run()` entry point,
* same serial order,
* same “record after `up()` succeeds” rule.

What it changes is operational safety:

* explicit repository creation,
* unique index on `migration`,
* client-bound repository reads/writes,
* clear validation of imported migration modules.    

```js picker
import fs from 'node:fs';
import path from 'node:path';
import { Migrator } from '#rawmongo';

export class HardenedMigrator extends Migrator {
  repo() {
    return this.client.db().collection('migrations');
  }

  async ensureRepoExists() {
    const db = this.client.db();

    const collections = await db.collections();
    const hasRepo = collections.some((col) => col.collectionName === 'migrations');

    if (!hasRepo) {
      await db.createCollection('migrations');
    }

    const indexes = await db.listIndexes('migrations');
    if (!indexes.some((idx) => idx.name === 'migration_1')) {
      await db.createIndex('migrations', { migration: 1 }, { unique: true });
    }
  }

  async run() {
    await this.ensureRepoExists();

    const ran = await this.repo().pluck('migration');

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
        throw new TypeError(
          `${file} must default-export a constructible migration type`
        );
      }

      const instance = new MigrationClass();

      if (typeof instance.up !== 'function') {
        throw new TypeError(`${file} must implement up()`);
      }

      await instance.up();

      await this.repo().insertOne({
        migration: file,
        batch: 1,
        ran_at: new Date()
      });

      console.log(`Migrated:  ${file}`);
    }
  }
}
```

#### **Why this subclass is still conservative**

It does **not** change:

* lexical filename ordering,
* top-level `.js` discovery,
* stop-on-first-error behavior,
* the repository row shape,
* filename-only identity,
* the decision to mark a migration as applied only after `up()` resolves. 

It **does** remove the repository’s dependency on `Mongo.table('migrations')` by replacing it with direct `Collection` helpers. That choice is grounded in the driver layer:

* `Db.collection(name)` returns a `Collection`,
* `Collection.pluck(field)` already exists,
* `Collection.insertOne(doc)` already exists,
* `Db.createCollection`, `Db.listIndexes`, and `Db.createIndex` are already present.    

#### **Why use raw `Collection` helpers instead of a `QueryBuilder` here**

`QueryBuilder` is intentionally mutable: it stores `_filter`, `_options`, `_pipeline`, and aggregation flags on the instance. That is useful for fluent application queries, but it is not necessary for the migration repository’s two simple operations: “pluck filenames” and “insert one row.” The direct `Collection` helpers keep the repository path smaller and avoid state leakage from reused builder instances.   

> **Warning**
> This subclass removes the hidden global dependency for repository access only. Migration bodies that use `Mongo` or `Schema` still rely on the global wiring established by `MongoClient.connect()`, because `Schema` uses `Mongo.collection(...)` internally and `Mongo` resolves from `Mongo._client || Model._client`.   

### **4. Changes to Avoid in a Conservative Fork**

Some edits look harmless but would silently change the module’s contract.

| Change                                                               | Why it is risky                                                        | Keep / avoid                                                   |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------- |
| Replacing lexical `.sort()` with custom ordering logic               | Changes execution order for existing migration sets                    | Avoid unless you are intentionally changing ordering semantics |
| Recording the repository row **before** `up()`                       | Marks failed migrations as applied                                     | Avoid                                                          |
| Parallelizing the `for...of` loop                                    | Changes ordering, race profile, and failure isolation                  | Avoid                                                          |
| Reusing one mutable `QueryBuilder` across unrelated repo operations  | Builder state accumulates projections, filters, and options            | Avoid                                                          |
| Changing repository identity away from `migration: file`             | Existing repository rows become semantically incompatible              | Avoid unless you also migrate repository history               |
| Treating `this.db` as the authoritative target DB in docs or helpers | Base `run()` does not use it                                           | Avoid                                                          |
| Using `manager.migrator(dbName)` as if it were truly per-database    | Base `Migrator` has no per-instance DB-selection mechanism for `run()` | Avoid without a deeper fork                                    |

These cautions are all direct consequences of the code already discussed: base `run()` sorts filenames lexically, records after `await instance.up()`, uses a serial `for...of` loop, computes pending state from filename membership, and routes through shared global `Mongo` state for its default repository path. `QueryBuilder` also stores mutable query state on the instance itself.    

### **5. Upgrade and Regression Checklist**

After applying a patch set like the one above, these are the checks worth automating.

#### **5.1 Constructor and integration checks**

| Check                                                                                      | Why                                                 |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| `new Migrator(client)` still works with a connected `MongoClient`                          | Preserves the published constructor shape           |
| `app.resolve('Migrator')` plus `app.resolve('mongoClient')` still produces a runnable pair | Uses the provider’s aligned class + client bindings |
| `mongo.schema` resolves to the `Schema` class, not a helper instance                       | Keeps container usage aligned with the visible API  |

The class bindings and legacy `mongoClient` binding already exist in the provider; the goal is to make helper usage consistent with those stable surfaces. 

#### **5.2 Repository checks**

| Check                                                  | Why                                                     |
| ------------------------------------------------------ | ------------------------------------------------------- |
| The `migrations` collection exists after the first run | Confirms explicit repository bootstrap                  |
| A unique index on `migration` exists                   | Protects against duplicate filename rows                |
| A second run produces `Nothing to migrate.`            | Confirms repository rows and file discovery still agree |

These checks are grounded in `Db.collections()`, `Db.listIndexes()`, `Db.createIndex()`, and the base runner’s existing no-op message.   

#### **5.3 Failure-path checks**

| Check                                                                            | Why                                            |
| -------------------------------------------------------------------------------- | ---------------------------------------------- |
| A file with no constructible default export fails before the repo row is written | Confirms the validation patch is active        |
| A file whose instance lacks `up()` fails before the repo row is written          | Confirms the migration contract is explicit    |
| Later files are not executed after one failure                                   | Preserves the serial stop-on-first-error model |

The last row is especially important because it preserves one of the base module’s most useful operational guarantees. 

#### **5.4 Migration-body compatibility checks**

| Check                                                                          | Why                                                               |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `Schema`-based migrations still run after `MongoClient.connect()`              | `Schema` still depends on the global `Mongo` facade               |
| Direct `Mongo.collection(...)` migrations still target the intended DB         | Confirms global DB wiring is still correct                        |
| Provider-managed lazy-connect apps call `connect()` / `ready()` before `run()` | `MongoClient.connect()` is what wires `Model` and `Mongo` globals |

Those checks follow from the current integration chain: `connect()` sets the shared client and default DB name, and both `Schema` and base `Mongo` use that shared state.   

### **6. Recommended Final State**

For most teams, the best end state is **not** a brand-new migration framework. It is this smaller, safer shape:

1. keep the exported `Migrator` class and constructor contract,
2. correct the provider helper mismatch,
3. expose `Schema` as a class binding,
4. explicitly create and index the migration repository,
5. validate imported migration modules before calling `up()`,
6. bind repository operations directly to the passed client if the global `Mongo` dependency is too implicit for your runtime.

That path preserves nearly all current behavior while removing the two clearest integration hazards and the most obvious repository weakness.    

### **7. Chapter Summary**

The safest way to maintain RawMongo’s `Migrator` is to patch around the edges first and redesign only when there is a proven need.

The code strongly supports this order of operations:

* fix `RawMongoManager.migrator()` so it passes a client, not a `Db`,
* stop treating `Schema` like an instance helper,
* harden the repository with explicit creation and a unique index,
* add migration-module validation,
* and only then consider a deeper client-bound fork for repository access.    

That keeps the public shape familiar, the operational model understandable, and the maintenance burden proportionate to what the source code actually implements today.



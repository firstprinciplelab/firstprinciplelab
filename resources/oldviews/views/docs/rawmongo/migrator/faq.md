---
title: FAQ 
description: CHAPTER 7 — FAQ & Reference Appendix
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: FAQ 
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter finishes the module-level documentation with two things teams usually need in practice: direct answers to the most common operational questions, and a compact appendix you can use as a quick-reference sheet during implementation, debugging, and deployment reviews.

### **1. FAQ**

#### **1.1 Does `Migrator.run()` use the `db` field created in the constructor?**

**No. ✅ Confirmed**

The constructor stores:

```js picker
this.db = client.db('test');
```

but `run()` reads and writes migration state through:

```js picker
Mongo.table('migrations')
```

So the actual target database is resolved from the global `Mongo` and `Model` wiring, not from `this.db`.

**Practical consequence:** if the wrong database is being used, changing `migrator.db` will not fix it. Change the connection string database or call `Mongo.setDbName(...)`.

---

#### **1.2 Do I need to call `connect()` before I construct `Migrator`?**

**Not strictly for construction, but yes before `run()`. ✅ Confirmed**

You can usually construct the class before connecting, because the constructor only calls `client.db('test')`. The real requirement appears when `run()` performs database work.

There are two common failure modes:

* missing global `Mongo` wiring
* connected client never established or already closed

**Best practice:** construct and connect the `MongoClient`, then create `Migrator`, then call `run()`.

```js picker
const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new Migrator(client);
await migrator.run();
```

---

#### **1.3 Where does the migrator look for files by default?**

**At `./database/migrations`, resolved to an absolute path at construction time. ✅ Confirmed**

The constructor sets:

```js picker
this.migrationsPath = path.resolve('./database/migrations');
```

That means:

* the default path is based on the current working directory,
* it becomes an absolute path immediately,
* later working-directory changes do not rewrite the stored value.

You can override it by assigning a new path before `run()`.

---

#### **1.4 What file extensions does the runner support?**

**Only top-level `.js` files. ✅ Confirmed**

Discovery is:

```js picker
fs.readdirSync(this.migrationsPath)
  .filter(f => f.endsWith('.js'))
  .sort();
```

So:

* `.js` files are considered,
* `.mjs`, `.cjs`, `.ts`, and other extensions are ignored,
* subdirectories are not traversed recursively.

---

#### **1.5 How does it decide whether a migration is pending?**

**By filename only. ✅ Confirmed**

The runner loads applied migration names from the `migrations` collection:

```js picker
const ran = await Mongo.table('migrations').pluck('migration');
```

Then it compares those names against the folder contents:

```js picker
const pending = files.filter(f => !ran.includes(f));
```

It does **not** compare:

* file contents,
* file hash,
* class name,
* `up()` body,
* `down()` body.

**Practical consequence:** renaming a previously run file makes it look new, while editing a previously run file in place does not make it pending again.

---

#### **1.6 Can I rename a migration file after it has already run?**

**You technically can, but you usually should not. ✅ Confirmed**

Because repository identity is the filename, renaming changes the migration’s logical identity from the runner’s point of view.

That means a renamed file will usually be treated as pending again.

**Safe rule:** once a migration filename has been released and recorded, treat it as immutable.

---

#### **1.7 Does `Migrator` support rollback or `down()` execution?**

**No built-in rollback support. ✅ Confirmed**

The runner only does:

1. import file
2. instantiate default export
3. call `up()`
4. insert repository row

It never calls `down()`.

A migration file may define `down()`, but rollback orchestration is manual unless you build it yourself outside `Migrator`.

---

#### **1.8 Does it support real migration batches?**

**No. ✅ Confirmed**

Each repository row is inserted with:

```js picker
batch: 1
```

There is no batch lookup, incrementing, grouping, or rollback-by-batch support in the current implementation.

The field exists, but it is a fixed placeholder in this module.

---

#### **1.9 Does the module automatically create the `migrations` collection or indexes on it?**

**Not explicitly. ✅ Confirmed**

`run()` calls:

```js picker
await this.ensureRepoExists();
```

but the shipped `ensureRepoExists()` method is empty.

So, by default, the module does **not** explicitly create:

* the `migrations` collection,
* an index on `migration`,
* a unique index on `migration`.

In practice, MongoDB’s normal lazy collection behavior is relied upon.

**Recommended hardening:** override `ensureRepoExists()` and create a unique index on `migration`.

---

#### **1.10 Can I point one process at several databases and reuse the same migrator logic?**

**Yes, but be careful. ✅ Confirmed**

The main risk is shared global state.

`MongoClient.connect()` rewires:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* `Model._dbName`
* `Mongo.setDbName(defaultDb)`

So in a single long-lived process, the latest connected client can change what `Mongo.table(...)` resolves to later.

**Safe pattern:** run migrations in a dedicated short-lived process for one target database at a time, or explicitly reset `Mongo.setClient(...)` and `Mongo.setDbName(...)` before each run.

---

#### **1.11 Can two migration folders share the same filenames?**

**Not safely if they target the same database. ✅ Confirmed**

The repository stores only the filename, not the folder path.

So these two files collide logically:

```text
core/20260101000000_init.js
billing/20260101000000_init.js
```

If one is recorded first, the other may later be treated as already applied even though it came from a different folder.

**Safe rule:** keep migration basenames globally unique per target database.

---

#### **1.12 Does `Schema.create()` always create the collection?**

**Not by itself in every case. ✅ Confirmed**

`Schema.create()` builds a `Blueprint` and then calls `blueprint.build()`.

Inside `Blueprint.build()`:

```js picker
if (this.indexes.length === 0) return;
```

So if your migration defines no indexes, `Schema.create()` does not explicitly call `createCollection()` and `build()` returns immediately.

**Practical consequence:** a `Schema.create()` migration with no indexes may not create anything at all.

---

#### **1.13 Are index-creation failures fatal when I use `Schema`?**

**No, not automatically. ✅ Confirmed**

Inside `Blueprint.build()`, each index creation is wrapped in `try/catch`:

```js picker
try {
  await col.createIndex(idx.key, idx.options);
  console.log(...)
} catch (e) {
  console.warn(...)
}
```

The error is logged, not rethrown.

That means:

* the migration can continue,
* `up()` can still resolve,
* `Migrator` can still record the migration as applied.

**Safe rule:** use direct `Mongo.collection(...).createIndex(...)` when an index failure must abort the migration.

---

#### **1.14 Can I use the `MongoServiceProvider` migrator binding as-is?**

**Use caution. ⚠️ Needs verification in your runtime, but the shown code does not align cleanly.**

`MongoServiceProvider` creates:

```js picker
new Migrator(this.db())
```

But `Migrator` expects a `client`-like object and immediately calls:

```js picker
client.db('test')
```

A `Db` instance exposes methods like `.collection(...)` and `.command(...)`; it does not expose `.db(...)`.

So based on the code shown, the safe constructor input is a `MongoClient`, not a `Db`.

---

### **2. Reference Appendix**

#### **2.1 Top-level export cheat sheet**

| Export     | Type  | Public? | Purpose                                                         |
| ---------- | ----- | ------: | --------------------------------------------------------------- |
| `Migrator` | class |     Yes | Runs pending migration files and records them in the repository |

---

#### **2.2 Public signatures**

```js picker
export class Migrator {
  constructor(client)
  async run()
  async ensureRepoExists()
}
```

| Member             | Signature                           | Returns         | Notes                                                 |
| ------------------ | ----------------------------------- | --------------- | ----------------------------------------------------- |
| constructor        | `new Migrator(client)`              | `Migrator`      | Stores `client`, sets `db`, resolves `migrationsPath` |
| `run`              | `await migrator.run()`              | `Promise<void>` | Main migration entry point                            |
| `ensureRepoExists` | `await migrator.ensureRepoExists()` | `Promise<void>` | Empty hook in the shipped implementation              |

---

#### **2.3 Instance field reference**

| Field            | Type   | Initial value                           | Used directly by `run()`? | Meaning                                          |
| ---------------- | ------ | --------------------------------------- | ------------------------: | ------------------------------------------------ |
| `client`         | any    | constructor argument                    |                        No | Stored reference to the passed client-like value |
| `db`             | `Db`   | `client.db('test')`                     |                        No | Stored DB handle, currently unused by `run()`    |
| `migrationsPath` | string | `path.resolve('./database/migrations')` |                       Yes | Folder scanned for migration files               |

> **Note**
> `migrationsPath` is the main practical extension point in the shipped module.

---

#### **2.4 Hard-coded defaults and conventions**

| Concern                       | Value / behavior                                     |
| ----------------------------- | ---------------------------------------------------- |
| Default migration folder      | `./database/migrations` resolved to an absolute path |
| Repository collection name    | `migrations`                                         |
| Supported migration extension | `.js` only                                           |
| Scan depth                    | Top-level only                                       |
| Execution order               | Lexical `.sort()` order                              |
| Repository identity           | Filename only                                        |
| Batch value                   | Always `1`                                           |
| Run timestamp                 | `new Date()`                                         |
| Logging sink                  | `console.log(...)` / `console.warn(...)`             |
| Built-in rollback             | None                                                 |
| Built-in dry-run              | None                                                 |
| Built-in repository bootstrap | None                                                 |

---

#### **2.5 Effective repository row shape**

After a successful migration, `run()` inserts:

```js picker
{
  migration: file,
  batch: 1,
  ran_at: new Date()
}
```

Typical stored shape:

| Field       | Type       | Source                                 |
| ----------- | ---------- | -------------------------------------- |
| `_id`       | `ObjectId` | Generated by the insert path if absent |
| `migration` | string     | Current filename                       |
| `batch`     | number     | Hard-coded literal `1`                 |
| `ran_at`    | `Date`     | Application process timestamp          |

---

#### **2.6 Minimum migration file contract**

A file is runnable by `Migrator` only if all of these are true:

| Requirement                     | Required? | Why                                 |
| ------------------------------- | --------: | ----------------------------------- |
| File is inside `migrationsPath` |       Yes | Only that folder is scanned         |
| File ends with `.js`            |       Yes | Discovery filters by `.js`          |
| File can be imported            |       Yes | `run()` uses dynamic `import(...)`  |
| Module has a `default` export   |       Yes | `run()` reads `module.default`      |
| Default export is constructible |       Yes | `run()` does `new MigrationClass()` |
| Constructed instance has `up()` |       Yes | `run()` awaits `instance.up()`      |
| `down()` exists                 |        No | The runner never calls it           |

Minimum valid example:

```js picker
export default class CreateUsers {
  async up() {
    // migration logic
  }
}
```

---

#### **2.7 Execution sequence reference**

The current `run()` method follows this exact order:

```text
1. await ensureRepoExists()
2. read applied filenames from migrations repository
3. create migration folder if missing
4. read top-level folder contents
5. filter to .js files
6. sort filenames lexically
7. compute pending filenames
8. if none, log "Nothing to migrate." and return
9. for each pending file:
   a. log "Migrating: <file>"
   b. import file
   c. instantiate default export
   d. await up()
   e. insert repository row
   f. log "Migrated:  <file>"
```

This is strictly serial. One file finishes before the next begins.

---

#### **2.8 Console message reference**

##### **From `Migrator`**

| Message                                       | When it appears                                          |
| --------------------------------------------- | -------------------------------------------------------- |
| `Nothing to migrate.`                         | No pending files are found                               |
| `Found ${pending.length} pending migrations.` | Pending files exist                                      |
| `Migrating: ${file}`                          | Immediately before executing one file                    |
| `Migrated:  ${file}`                          | After `up()` succeeds and the repository row is inserted |

##### **From `Schema` when used inside migrations**

| Message                                       | When it appears                                    |
| --------------------------------------------- | -------------------------------------------------- |
| `  └─ Indexed ${collectionName}: ...`         | An index was created successfully                  |
| `  ⚠️ Failed index on ${collectionName}: ...` | `createIndex(...)` failed and the error was caught |

---

#### **2.9 Error and message reference**

These are the most relevant exact strings exposed by adjacent modules used by `Migrator`.

| Exact message                                                                     | Source                            | When it happens                                               |
| --------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------- |
| `Mongo: Client not connected. Call Mongo.setClient(client) first.`                | `Mongo` constructor               | `run()` calls `Mongo.table(...)` without global client wiring |
| `Mongo: Client not connected.`                                                    | `Mongo.db(name)`                  | `Mongo.db(...)` is called without a configured client         |
| `Client must be connected before running operations`                              | `MongoClient.executeCommand(...)` | Commands are attempted before `connect()` or after close      |
| `Nothing to migrate.`                                                             | `Migrator.run()`                  | No pending migration files                                    |
| `authenticate() is not supported. Provide auth credentials in connection string.` | `Db.authenticate()`               | Adjacent DB API reminder; credentials belong in the URI       |

> **Note**
> That last message is not thrown by `Migrator` itself, but it matters because migration runs inherit the same client/authentication model.

---

#### **2.10 Integration map**

| Adjacent module | How `Migrator` uses it                                   | Important behavior                                                          |
| --------------- | -------------------------------------------------------- | --------------------------------------------------------------------------- |
| `MongoClient`   | Usually supplied as the constructor argument             | `connect()` auto-wires global `Mongo` and default DB name                   |
| `Mongo`         | Used directly in `run()` via `Mongo.table('migrations')` | Real repository DB resolution happens here                                  |
| `QueryBuilder`  | Reached indirectly through `Mongo.table(...)`            | `pluck('migration')` loads applied filenames; `insert(...)` records success |
| `Schema`        | Common migration-authoring helper                        | Convenient, but index failures are warning-only                             |
| `Db`            | Not used directly by `run()`                             | The constructor stores `client.db('test')`, but `run()` ignores it          |

---

#### **2.11 Stable vs non-stable surfaces**

##### **Public and stable enough to depend on**

| Surface                       | Status                   | Why                                            |
| ----------------------------- | ------------------------ | ---------------------------------------------- |
| `Migrator` export             | ✅ Confirmed              | Explicit public export                         |
| `new Migrator(client)`        | ✅ Confirmed              | Constructor-based public entry                 |
| `migrator.run()`              | ✅ Confirmed              | Main public execution path                     |
| `migrator.ensureRepoExists()` | ✅ Confirmed, but minimal | Public method, current body empty              |
| `migrator.migrationsPath`     | ✅ Confirmed              | Public writable instance field used by `run()` |

##### **Exposed, but treat as implementation detail**

| Surface                           | Status          | Why                                      |
| --------------------------------- | --------------- | ---------------------------------------- |
| `migrator.db`                     | ⚠️ Internal-ish | Stored publicly, but not used by `run()` |
| `Mongo._client`                   | ⚠️ Internal     | Shared global state                      |
| `Mongo._dbName`                   | ⚠️ Internal     | Shared global state                      |
| `Model._client` / `Model._dbName` | ⚠️ Internal     | Fallback global wiring path              |

---

#### **2.12 Deployment quick checklist**

| Check                                                                    | Why it matters                                                    |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Use a real `MongoClient` as the constructor input                        | The constructor calls `.db(name)` immediately                     |
| Call `await client.connect()` before `run()`                             | Required for actual database operations and global `Mongo` wiring |
| Confirm the effective target database                                    | `run()` uses global `Mongo`, not `this.db`                        |
| Set `migrationsPath` explicitly if your layout is non-default            | Prevent wrong-folder scans                                        |
| Keep only actual migration `.js` files in the folder root                | Discovery is extension-based and top-level only                   |
| Keep filenames unique and immutable after release                        | Repository identity is filename-only                              |
| Add a unique index on `migrations.migration` if you need stronger safety | The shipped `ensureRepoExists()` is empty                         |
| Use direct `createIndex(...)` for critical indexes                       | `Schema` downgrades index failures to warnings                    |
| Run one migrator per target database at a time                           | No lock or leader-election logic exists                           |
| Close the client in `finally`                                            | Prevent lingering pool resources                                  |

---

### **3. Final Chapter Summary**

The `Migrator` module is intentionally narrow: one exported class, one real execution method, one empty repository hook, and a handful of hard-coded conventions. The most important facts to keep in memory are these:

* `run()` uses global `Mongo` wiring, not `this.db`,
* pending state is determined by filename only,
* only top-level `.js` files are scanned,
* execution is strictly serial,
* rollback is not built in,
* batch tracking is not real batch tracking,
* repository hardening is your responsibility unless you override `ensureRepoExists()`.

That makes the module predictable, but only if you treat migrations as privileged deployment code and keep the surrounding runtime wiring disciplined.



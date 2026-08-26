---
title: Exhaustive API Reference
description: CHAPTER 2 — Exhaustive API Reference
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Exhaustive API Reference
---
*(Production-Grade, Enterprise-Level Documentation)*

---


This chapter documents the `Migrator` module’s actual public API, observable runtime behavior, extension points, and failure modes. The source code exposes one top-level export, one constructor, and two instance methods. The important implementation fact is that `run()` executes through the globally wired `Mongo` facade rather than through the instance’s `db` field.

### **1. API Surface Summary**

#### **Module export**

```js picker
export class Migrator {
  constructor(client) {}
  async run() {}
  async ensureRepoExists() {}
}
```

#### **Top-level export table**

| Export     | Type  | Purpose                                                                                | Stable?                   |
| ---------- | ----- | -------------------------------------------------------------------------------------- | ------------------------- |
| `Migrator` | Class | Runs pending migration files from disk and records them in the `migrations` collection | ✅ Confirmed public export |

#### **Class member table**

| Member                | Kind         | Purpose                                                                                             | Returns             | Notes                                           |
| --------------------- | ------------ | --------------------------------------------------------------------------------------------------- | ------------------- | ----------------------------------------------- |
| `constructor(client)` | constructor  | Stores the passed client, initializes instance fields, and resolves the default migration directory | `Migrator` instance | Immediately calls `client.db('test')`           |
| `run()`               | async method | Executes unapplied migration files in lexical order                                                 | `Promise<void>`     | Uses `Mongo.table('migrations')`, not `this.db` |
| `ensureRepoExists()`  | async method | Repository bootstrap hook                                                                           | `Promise<void>`     | Current implementation is a no-op               |

#### **Event table**

| Event | Payload | When it fires | Notes                                                                |
| ----- | ------- | ------------- | -------------------------------------------------------------------- |
| None  | —       | Never         | `Migrator` does not extend `EventEmitter` and emits no custom events |

#### **Options-object table**

This module does **not** expose any formal options object.

There is:

* no constructor options object,
* no `run(options)` signature,
* no path/config override API,
* no dry-run flag,
* no rollback flag,
* no logging adapter,
* no batching configuration.

---

### **2. Public API vs Internal Machinery**

#### **Public API**

The public API surface is small:

* `Migrator`
* `new Migrator(client)`
* `await migrator.run()`
* `await migrator.ensureRepoExists()`

#### **Important internal machinery**

The public behavior depends on these internal choices:

##### **Global `Mongo` facade resolution**

`run()` does not query through `this.db`. It queries through:

```js picker
Mongo.table('migrations')
```

That means the actual database/client resolution happens inside `Mongo`, which in turn resolves from shared global state such as `Mongo._client`, `Mongo._dbName`, `Model._client`, and `Model._dbName`.

##### **Filesystem-backed discovery**

Migration discovery is performed by Node filesystem APIs:

* `fs.existsSync(...)`
* `fs.mkdirSync(..., { recursive: true })`
* `fs.readdirSync(...)`

Only `.js` files are considered.

##### **Dynamic runtime loading**

Each pending migration file is loaded with dynamic `import(...)`, then the module’s `default` export is instantiated with `new`, and its `up()` method is awaited.

##### **Filename-based tracking**

Migration history is keyed only by filename. The repository document stores:

* `migration`
* `batch`
* `ran_at`

There is no checksum, hash, class name, or file-content fingerprint.

#### **Not part of the stable API**

The following are observable instance fields, but they behave more like exposed implementation state than formal, validated API contracts:

* `migrator.client`
* `migrator.db`
* `migrator.migrationsPath`

They are plain writable properties, not private fields and not accessor-backed. The current implementation only actively depends on `migrationsPath` during `run()`. The `db` field is initialized but currently unused by `run()`.

> **Warning**
> `this.db` is initialized as `client.db('test')` even if your real application database is something else. That field is **not** what `run()` uses for migration queries.

---

### **3. `Migrator` Class**

#### **What the class represents**

`Migrator` is a serial migration runner. It is not:

* a migration generator,
* a rollback engine,
* a transaction coordinator,
* a concurrent scheduler,
* a migration state visualizer.

It is a thin orchestrator that performs:

1. migration history lookup,
2. file discovery,
3. pending-file calculation,
4. sequential execution,
5. success recording.

#### **Runtime contract**

A usable `Migrator` instance depends on three separate things:

| Requirement                             | Needed for construction? | Needed for `run()`? | Notes                                             |
| --------------------------------------- | ------------------------ | ------------------- | ------------------------------------------------- |
| A `client` object with `.db(name)`      | Yes                      | Indirectly          | Constructor immediately calls `client.db('test')` |
| A globally wired `Mongo`/`Model` client | No                       | Yes                 | `run()` depends on `Mongo.table(...)` resolution  |
| An actually connected client            | No                       | Yes                 | Database operations eventually execute commands   |

---

### **4. `new Migrator(client)`**

#### **Signature**

```js picker
new Migrator(client)
```

#### **Parameters**

| Parameter | Type   | Required | Default | Meaning                                        | Notes                                                             |
| --------- | ------ | -------- | ------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| `client`  | object | Yes      | None    | A MongoClient-like object exposing `.db(name)` | In normal RawMongo usage, this should be a `MongoClient` instance |

#### **What the constructor does**

The constructor performs three assignments:

```js picker
this.client = client;
this.db = client.db('test');
this.migrationsPath = path.resolve('./database/migrations');
```

#### **Return value**

A new `Migrator` instance.

The constructor does **not** return a different object type.

#### **State changes**

After construction, the instance contains:

| Field            | Initial value                           | Meaning                                                          |
| ---------------- | --------------------------------------- | ---------------------------------------------------------------- |
| `client`         | the exact argument passed in            | Stored for reference and overrides/subclasses                    |
| `db`             | `client.db('test')`                     | A `Db` handle for the hard-coded `"test"` database               |
| `migrationsPath` | `path.resolve('./database/migrations')` | Absolute migration directory path, resolved at construction time |

#### **Side effects**

The constructor itself does **not**:

* connect the client,
* touch the filesystem,
* create the migration directory,
* query MongoDB,
* validate the migration folder,
* validate the migration repository.

It only resolves the path and assigns fields.

#### **Throws / errors**

The constructor performs no explicit validation. Failure behavior is native:

| Condition                              | Behavior                                    |
| -------------------------------------- | ------------------------------------------- |
| `client` is `undefined` / `null`       | Native `TypeError` when reading `client.db` |
| `client.db` is missing or not callable | Native `TypeError`                          |
| `path.resolve(...)` fails              | Unusual; would surface as a native error    |

> **Note**
> The constructor does **not** require the client to be connected yet. In this RawMongo codebase, `client.db(...)` can be called before `connect()`. The actual connection requirement appears later when `run()` executes database operations.

#### **Runtime environment**

Node.js only.

Reasons:

* imports `fs`
* imports `path`
* uses synchronous filesystem APIs
* dynamically imports local files from disk

#### **Examples**

##### **Example 1 — Standard construction**

```js picker
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new Migrator(client);
```

##### **Example 2 — Override the migration directory after construction**

```js picker
import path from 'node:path';
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new Migrator(client);
migrator.migrationsPath = path.resolve('./modules/billing/migrations');
```

> **Tip**
> `migrationsPath` is a plain writable field. The current implementation will honor whatever string is stored there when `run()` is called.

---

### **5. `await migrator.run()`**

#### **Signature**

```js picker
await migrator.run()
```

#### **Parameters**

This method takes no parameters.

#### **Return value**

`Promise<void>`

Behavior:

* resolves with `undefined` when all pending migrations finish successfully,
* resolves with `undefined` immediately when no pending migrations exist,
* rejects on the first uncaught failure.

#### **Exact execution model**

`run()` executes this sequence:

| Step | Behavior                                                                              | Observable effect                      |
| ---- | ------------------------------------------------------------------------------------- | -------------------------------------- |
| 1    | `await this.ensureRepoExists()`                                                       | Calls the repository hook              |
| 2    | `await Mongo.table('migrations').pluck('migration')`                                  | Reads previously applied filenames     |
| 3    | Ensures `migrationsPath` exists with `mkdirSync(..., { recursive: true })` if missing | May create the migration folder        |
| 4    | Reads directory contents with `readdirSync(...)`                                      | Loads all filenames from disk          |
| 5    | Filters to files ending in `.js`                                                      | Ignores non-JS files                   |
| 6    | Sorts filenames with default `.sort()`                                                | Lexical execution order                |
| 7    | Computes `pending = files.filter(f => !ran.includes(f))`                              | Filename-based pending set             |
| 8    | Logs and returns if no pending files exist                                            | Prints `Nothing to migrate.`           |
| 9    | For each pending file, serially                                                       | No parallel execution                  |
| 10   | Dynamically imports the file                                                          | Loads module code                      |
| 11   | Reads `module.default`, constructs `new MigrationClass()`                             | Expects a default-exported constructor |
| 12   | Awaits `instance.up()`                                                                | Applies the migration                  |
| 13   | Inserts a record into `migrations`                                                    | Persists success metadata              |
| 14   | Logs `Migrated:  <file>`                                                              | Console output                         |

#### **Ordering guarantee**

Execution is serial and deterministic for a fixed directory snapshot.

The code uses:

* a sorted array,
* a `for...of` loop,
* `await` inside the loop.

That means:

* one migration runs at a time,
* later migrations do not begin until the current one completes,
* the order is purely lexical by filename.

#### **What counts as an applied migration**

A migration is treated as applied if its filename is present in the array returned by:

```js picker
Mongo.table('migrations').pluck('migration')
```

This means the key is the filename only.

The runner does **not** compare:

* file contents,
* hash/checksum,
* class name,
* `up()` contents,
* `down()` contents.

#### **Repository document shape**

After a successful `up()`, the runner inserts this object:

```js picker
{
  migration: file,
  batch: 1,
  ran_at: new Date()
}
```

##### **Recorded fields**

| Field       | Type       | Value source                              | Notes                                            |
| ----------- | ---------- | ----------------------------------------- | ------------------------------------------------ |
| `migration` | string     | filename                                  | The file’s basename as returned by `readdirSync` |
| `batch`     | number     | constant `1`                              | There is no real batch incrementing logic        |
| `ran_at`    | `Date`     | `new Date()`                              | Timestamp created at insert time                 |
| `_id`       | `ObjectId` | added by underlying insert path if absent | Generated by the collection layer                |

#### **Migration file contract**

A discoverable migration file must satisfy all of these runtime expectations:

| Requirement                     | Required? | How it is used                          | Failure mode if missing               |
| ------------------------------- | --------- | --------------------------------------- | ------------------------------------- |
| File is inside `migrationsPath` | Yes       | `readdirSync(...)` reads it             | File is never discovered              |
| File ends with `.js`            | Yes       | `.filter(f => f.endsWith('.js'))`       | File is ignored                       |
| Module is importable            | Yes       | `await import(...)`                     | Import rejection                      |
| Module has a `default` export   | Yes       | `const MigrationClass = module.default` | Native construction failure           |
| Default export is constructible | Yes       | `new MigrationClass()`                  | Native `TypeError`                    |
| Instance has an `up()` method   | Yes       | `await instance.up()`                   | Native `TypeError` or runtime failure |
| Instance has a `down()` method  | No        | Never used by `run()`                   | Ignored even if present               |

#### **Side effects**

##### **Database side effects**

* reads from the `migrations` collection,
* inserts one repository row per successful migration,
* executes whatever each migration’s `up()` method does.

##### **Filesystem side effects**

* may create the migration directory if it does not exist,
* reads filenames from disk,
* dynamically loads code from pending files.

##### **Console side effects**

The method writes directly to `console.log`.

##### **Process/module side effects**

Dynamic imports execute the migration module code at load time, so any top-level code inside those files also runs.

#### **State changes**

##### **On the `Migrator` instance**

`run()` does not intentionally modify:

* `this.client`
* `this.db`
* `this.migrationsPath`

##### **Outside the instance**

`run()` may change:

* the filesystem, by creating the migration directory,
* MongoDB, by applying migrations and inserting repository rows,
* module loader state, by importing migration modules,
* console output, by logging progress.

#### **Emitted events**

None.

#### **Throws / errors**

`run()` has no internal `try/catch`, so it rejects immediately on the first failure.

##### **Exact and likely error sources**

| Source                                      | When it happens                                | Error shape / message                                                     |
| ------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------- |
| `Mongo.table('migrations')`                 | Global client wiring is missing                | `Error: Mongo: Client not connected. Call Mongo.setClient(client) first.` |
| `client.executeCommand(...)`                | Global client is wired but not connected       | `Error: Client must be connected before running operations`               |
| `fs.mkdirSync(...)` / `fs.readdirSync(...)` | Path is invalid or inaccessible                | Native filesystem error                                                   |
| `import(...)`                               | File cannot be imported or parsed              | Native import/module error                                                |
| `new MigrationClass()`                      | Default export is missing or not constructible | Native `TypeError`                                                        |
| `instance.up()`                             | `up` is missing or throws                      | Native `TypeError` or propagated application error                        |
| `Mongo.table('migrations').insert(...)`     | Repository insert fails                        | Propagated database/driver error                                          |

#### **Failure semantics**

##### **No rollback**

If `up()` partially changes the database and then throws, `run()` stops and does not attempt to undo that work.

##### **No compensation on insert failure**

If `up()` succeeds but the repository insert fails, the migration effects may already exist while the file is still considered pending on the next run.

##### **Stop-on-first-error**

Pending migrations after the failed file are not attempted.

##### **No result summary**

There is no success/failure report object. The method only resolves or rejects.

#### **Cleanup and resource lifecycle**

`run()` does **not**:

* open the client connection,
* close the client connection,
* clear imported modules,
* remove partially created repository rows,
* clean up failed migration effects.

The caller owns the client lifecycle.

#### **Observable console output**

These messages are hard-coded:

| Message                                       | When it appears                                          |
| --------------------------------------------- | -------------------------------------------------------- |
| `Nothing to migrate.`                         | No pending migrations exist                              |
| `Found ${pending.length} pending migrations.` | Before executing pending files                           |
| `Migrating: ${file}`                          | Immediately before importing/running a migration         |
| `Migrated:  ${file}`                          | After `up()` succeeds and the repository row is inserted |

#### **Examples**

##### **Example 1 — Standard execution**

```js picker
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new Migrator(client);
await migrator.run();

await client.close();
```

##### **Example 2 — Run a custom migration folder**

```js picker
import path from 'node:path';
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new Migrator(client);
migrator.migrationsPath = path.resolve('./packages/accounts/database/migrations');

await migrator.run();
await client.close();
```

> **Warning**
> Changing `migrationsPath` only changes file discovery. It does **not** change the repository collection name or the database used by `Mongo.table('migrations')`.

---

### **6. `await migrator.ensureRepoExists()`**

#### **Signature**

```js picker
await migrator.ensureRepoExists()
```

#### **Parameters**

This method takes no parameters.

#### **Return value**

`Promise<void>`

#### **Current behavior**

The current implementation body is empty:

```js picker
async ensureRepoExists() {
  // Just ensure the collection can be queried. 
  // In Mongo, lazy creation handles this, but we might want an index on 'migration'.
  // We skip explicit creation for simplicity as Mongo handles it.
}
```

So, as shipped, the method does nothing.

#### **Why the method exists**

It is best understood as an extension hook for repository bootstrap logic, such as:

* creating the `migrations` collection explicitly,
* creating an index on `migration`,
* creating a uniqueness constraint,
* performing repository-specific setup before the main run.

#### **Side effects**

None in the current implementation.

#### **State changes**

None in the current implementation.

#### **Throws / errors**

None in the current implementation.

An override may throw whatever its own code throws.

#### **Resource lifecycle**

No resource acquisition or cleanup happens in the shipped implementation.

#### **Examples**

##### **Example 1 — Direct call (currently a no-op)**

```js picker
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new Migrator(client);
await migrator.ensureRepoExists(); // currently does nothing
```

##### **Example 2 — Override to add a unique index**

```js picker
import { MongoClient, Migrator } from '#rawmongo';

class IndexedMigrator extends Migrator {
  async ensureRepoExists() {
    const repo = this.client.db().collection('migrations');
    await repo.createIndex({ migration: 1 }, { unique: true });
  }
}

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new IndexedMigrator(client);
await migrator.run();

await client.close();
```

> **Warning**
> If you override `ensureRepoExists()`, be careful with `this.db`. In the current constructor, `this.db` is always `client.db('test')`. If you want the connection string’s default database, use `this.client.db()` or explicitly realign the database yourself.

---

### **7. Instance Fields and Observable State**

Although not documented as formal API in code comments, the constructor creates three public instance properties.

#### **Field table**

| Field            | Type   | Initial value                            | Used by `run()`?                        | Notes                                   |
| ---------------- | ------ | ---------------------------------------- | --------------------------------------- | --------------------------------------- |
| `client`         | any    | constructor argument                     | Indirectly only in overrides/subclasses | No runtime validation                   |
| `db`             | `Db`   | `client.db('test')`                      | No                                      | Present but unused by `run()`           |
| `migrationsPath` | string | absolute path to `./database/migrations` | Yes                                     | Main extension point for custom folders |

#### **`client`**

This is the exact object passed into the constructor.

The class does not clone, wrap, or validate it.

#### **`db`**

This is set once during construction:

```js picker
client.db('test')
```

That means:

* it is hard-coded to `"test"`,
* it ignores the URL database name,
* it ignores `Mongo.setDbName(...)`,
* `run()` does not use it anyway.

This field is only useful if your own subclass or surrounding code decides to use it.

#### **`migrationsPath`**

This field is the only instance property that materially affects `run()`.

Important behaviors:

* it is resolved to an absolute path at construction time,
* its default is based on the process current working directory,
* you may reassign it before calling `run()`.

> **Note**
> Because `path.resolve('./database/migrations')` runs during construction, later changes to the process working directory do not retroactively change the already stored default path.

---

### **8. Compatibility Notes and Exact Guarantees**

#### **✅ Confirmed guarantees**

##### **Serial execution**

Only one migration is executed at a time.

##### **Lexical ordering**

Files run in default JavaScript string sort order.

##### **Filename-based history**

The repository key is the filename, not file contents.

##### **Automatic directory creation**

A missing migration directory is created automatically.

##### **Direct console logging**

Progress is written to `console.log`, with no logger abstraction.

##### **No built-in rollback path**

`down()` is not part of this runner’s execution path.

#### **⚠️ Needs verification**

##### **Cross-platform dynamic import path handling**

The code passes:

```js picker
path.join(this.migrationsPath, file)
```

directly into `import(...)`.

That is clearly the implementation, but the module does not normalize the path to a file URL. On typical POSIX-style paths this is often fine; cross-platform behavior, especially on Windows-style paths, is not explicitly handled in this file.

#### **🧪 Extension behavior**

Subclassing `Migrator` is possible because the class is exported normally and methods are not private. That said, the file does not define a broader subclassing contract beyond what JavaScript naturally allows.

---

### **9. Chapter Summary**

`Migrator` exposes a deliberately small API, but its runtime behavior has several important edges:

* the constructor stores a `db` field that `run()` does not use,
* `run()` depends on global `Mongo` wiring,
* migration discovery is CWD-based and `.js`-only,
* execution is serial and lexical,
* success tracking is filename-only,
* `ensureRepoExists()` is an empty hook, not an active repository initializer.

That is the complete public API surface of the module as it exists today.



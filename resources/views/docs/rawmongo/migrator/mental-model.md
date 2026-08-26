---
title: Mental Model
description: CHAPTER 1 — Overview, Mental Model & Quick Start
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Mental Model
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Migrator` is RawMongo’s file-based migration runner for Node.js. It scans a migration directory, loads pending `.js` files in lexical order, instantiates each file’s default export, calls `up()`, and records the filename in a hard-coded `migrations` collection. It sits in RawMongo’s tooling/migration layer, but its execution path actually depends on the globally wired `Mongo` facade rather than on the constructor’s `this.db` field during `run()`.   

### 1. Table of Contents

1. [What Migrator is](#2-what-migrator-is)
2. [When to use it vs not use it](#3-when-to-use-it-vs-not-use-it)
3. [Public surface at a glance](#4-public-surface-at-a-glance)
4. [Mental model](#5-mental-model)
5. [Quick start](#6-quick-start)
6. [Confirmed constraints and gotchas](#7-confirmed-constraints-and-gotchas)
7. [Chapter summary](#8-chapter-summary)

### 2. What Migrator Is

`Migrator` is a very small orchestration class with one real job: run unapplied migration files and record that they ran. The class stores three instance fields in its constructor:

| Field            | Set to                                  | Used by `run()`? | Meaning                                                                            |
| ---------------- | --------------------------------------- | ---------------: | ---------------------------------------------------------------------------------- |
| `client`         | the constructor argument                |  Indirectly only | Kept as a reference to the passed client-like object                               |
| `db`             | `client.db('test')`                     |               No | A default `Db` handle that the current `run()` implementation never reads          |
| `migrationsPath` | `path.resolve('./database/migrations')` |              Yes | Absolute path to the migration folder, resolved from the current working directory |

The module exports exactly one public symbol: `Migrator`. It is also re-exported from the RawMongo package root.  

#### What problem it solves

It gives RawMongo applications a deterministic startup/deployment-time way to:

* discover migration files,
* skip files already recorded in the repository collection,
* execute each pending migration’s `up()` method,
* persist a run record with `migration`, `batch`, and `ran_at`. 

#### Where it sits in the stack

`Migrator` is not a driver primitive like `MongoClient`, `Db`, or `Collection`. It is higher-level tooling built on top of the ORM-style `Mongo` facade and its query-builder shortcut `Mongo.table(...)`. That means it belongs to RawMongo’s migration/tooling layer, not the runtime CRUD layer.  

> Note
> The comment in the constructor says the default DB “can be config'd”, but this file exposes no constructor option or setter for that behavior. The runtime truth is simpler: `this.db` is always initialized with `client.db('test')`, and `run()` does not use it anyway. 

### 3. When to Use It vs Not Use It

#### Use it when

| Scenario                                                                 | Why `Migrator` fits                                                                                               |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| You want startup or deployment migrations from disk                      | It reads `./database/migrations`, filters `.js` files, sorts them, and runs pending ones in order.                |
| You want migration history stored in MongoDB                             | It records each successful file in the `migrations` collection through `Mongo.table('migrations').insert(...)`.   |
| Your app already connects with RawMongo’s `MongoClient.connect()`        | `connect()` auto-wires the global `Mongo` client and default DB name that `Migrator.run()` depends on.            |
| Your migration files call `Schema.create(...)` or other RawMongo helpers | This matches the included example migration pattern.                                                              |

#### Do not use it when

| Scenario                                                                                        | Why this module is the wrong fit                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| You need built-in rollback execution                                                            | `Migrator` never calls `down()`. A migration file may define it, but this runner ignores it.                                                                                                                                                                               |
| You need batch tracking that reflects actual runs                                               | Every inserted record uses `batch: 1`; there is no batch increment logic.                                                                                                                                                                                                  |
| You need locking, transactions, or race-safe parallel runners                                   | This module reads the applied list once, then runs files and inserts records without any lock or explicit transaction wrapper. That makes it a thin runner, not a deployment coordinator. This is an inference from the control flow, not a separately declared contract.  |
| You need browser, edge, or non-Node runtimes                                                    | The file imports `fs` and `path`, uses synchronous filesystem APIs, and dynamically imports local files from disk.                                                                                                                                                         |
| You want constructor options for DB name, repository collection, path, logging, or dry-run mode | None of those options exist in the current class.                                                                                                                                                                                                                          |

#### Nearby RawMongo alternatives

Use `Schema` inside migration files when the migration is about collection/index structure. Use `Mongo`, `Collection`, or `Db` when you want raw database commands. Use `Model` or `QueryBuilder` for normal application data access rather than deployment-time schema evolution.    

### 4. Public Surface at a Glance

#### Top-level export table

| Export     | Type  | Purpose                                                  | Stable?         |
| ---------- | ----- | -------------------------------------------------------- | --------------- |
| `Migrator` | Class | Runs pending migration files and records them in MongoDB | ✅ Public export |

`Migrator` is exported from `src/rawmongo/migration/migrator.js` and re-exported from `src/rawmongo/index.js`.  

#### Class member table

| Member                | Kind         | Purpose                                                                         | Returns             | Notes                                     |
| --------------------- | ------------ | ------------------------------------------------------------------------------- | ------------------- | ----------------------------------------- |
| `constructor(client)` | constructor  | Stores the client reference, initializes `db`, and sets the migration directory | `Migrator` instance | Expects a value with a `.db()` method     |
| `run()`               | async method | Executes pending migrations                                                     | `Promise<void>`     | Uses global `Mongo` wiring, not `this.db` |
| `ensureRepoExists()`  | async method | Placeholder hook for migration repository setup                                 | `Promise<void>`     | Current implementation is a no-op         |

#### Public API vs internal machinery

##### Public API

The class itself is the public API. In practical terms, the meaningful public entry point is `run()`. 

##### Important internal machinery

`run()` relies on:

* `Mongo.table('migrations')` to obtain a query builder,
* `QueryBuilder.pluck('migration')` to read applied migration names,
* `QueryBuilder.insert(...)` to write run records,
* Node’s `fs.existsSync`, `fs.mkdirSync`, `fs.readdirSync`,
* dynamic `import()` for loading each migration file.   

##### Not part of the stable API

`ensureRepoExists()` is technically public because JavaScript class methods are public by default, but in this file it acts like internal scaffolding. It contains comments about possible repository/index setup, yet currently performs no work. Document it as present, but do not rely on it for actual collection or index creation. 

### 5. Mental Model

Think of `Migrator` as a four-step runner:

1. Read the list of already-applied filenames from MongoDB.
2. Read the local migration directory from disk.
3. Compute the set difference.
4. For each pending file: import, instantiate, `up()`, then record success. 

#### Lifecycle

```text picker
new Migrator(client)
  ├─ this.client = client
  ├─ this.db = client.db('test')
  └─ this.migrationsPath = resolve('./database/migrations')

await migrator.run()
  ├─ await ensureRepoExists()          // currently no-op
  ├─ ran = Mongo.table('migrations').pluck('migration')
  ├─ ensure folder exists
  ├─ files = readdirSync(...).filter(.js).sort()
  ├─ pending = files not in ran
  ├─ if none: log "Nothing to migrate." and stop
  └─ for each pending file
       ├─ import(absolutePath)
       ├─ MigrationClass = module.default
       ├─ instance = new MigrationClass()
       ├─ await instance.up()
       ├─ insert { migration, batch: 1, ran_at: new Date() }
       └─ log success
```

#### Integration points

##### `Mongo`

This is the most important integration point. `Mongo.table(name)` creates a query builder by resolving the client from `Mongo._client` or `Model._client`, and the DB name from `Mongo._dbName`, `Model._dbName`, or `"test"`. `Migrator.run()` uses that path for both reads and writes. 

##### `MongoClient.connect()`

This is the easiest way to satisfy the previous requirement. `MongoClient.connect()` sets `Model.setClient(this)`, `Mongo.setClient(this)`, and also sets the default DB name from the connection-string pathname, falling back to `"test"`. 

##### `QueryBuilder`

`pluck()` projects a single field and returns an array of values. `insert()` forwards a single object to `collection.insertOne(...)` and an array to `insertMany(...)`. That is why `Migrator` can treat the migration repository as a simple list of filenames plus metadata. 

##### Migration file contract

Each migration file must:

* live in the migration folder,
* end with `.js`,
* be importable,
* provide a `default` export,
* be constructible with `new`,
* expose an async or sync `up()` method that can be awaited. 

#### ASCII flow with adjacent modules

```text picker
MongoClient.connect()
   │
   ├─ wires Mongo.setClient(...)
   └─ wires Mongo.setDbName(...)
            │
            ▼
      new Migrator(client)
            │
            ▼
         run()
            │
            ├─ Mongo.table('migrations').pluck('migration')
            │        │
            │        └─ QueryBuilder -> Collection -> MongoDB
            │
            ├─ fs/path scan of migration directory
            │
            └─ import(file) -> new defaultExport() -> up()
                     │
                     └─ Mongo.table('migrations').insert(...)
```

> Warning
> The database used by `run()` is determined by the globally configured `Mongo` facade, not by `this.db`. Passing a client into the constructor is necessary for construction, but it is not sufficient unless `Mongo` has also been wired. `MongoClient.connect()` does that automatically.   

> Warning
> The current `MongoServiceProvider` creates `new Migrator(this.db())`, but `Migrator` calls `client.db('test')` in its constructor. `Db` does not expose a `.db()` method, so that provider binding does not match this constructor as written. Treat that integration as incompatible unless your app overrides the behavior.   

### 6. Quick Start

#### Minimal working setup

The safest setup path is:

1. create a `MongoClient`,
2. call `connect()`,
3. create `Migrator` with that client,
4. call `run()`.  

```js
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new Migrator(client);
await migrator.run();

await client.close();
```

##### Expected behavior

If no pending migrations are found, the runner logs:

```text picker
Nothing to migrate.
```

If pending files exist, it logs progress like:

```text picker
Found 1 pending migrations.
Migrating: 20251218201938_create_sessions_table.js
Migrated:  20251218201938_create_sessions_table.js
```

Those strings are hard-coded in `run()`. 

#### Smallest valid migration file

This is the pattern the runner expects: a default-exported class with an `up()` method. The bundled example also includes `down()`, but the current `Migrator` never calls it.  

```js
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

The example above shows the intended naming convention: a lexically sortable timestamp prefix, then a descriptive name, then `.js`. That lines up with `Migrator`’s `.sort()`-based execution order.  

#### Changing the migration directory

There is no constructor option for this. The current code exposes `migrationsPath` as a plain instance field, so the practical way to change it is to reassign that property before calling `run()`. 

```js
import path from 'node:path';
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new Migrator(client);
migrator.migrationsPath = path.resolve('./modules/billing/migrations');

await migrator.run();
await client.close();
```

#### Manual global wiring

Use this only when you are not relying on `MongoClient.connect()` to wire the facade. The important requirement is that `Mongo.table(...)` can resolve a client and DB name.  

```js
import { MongoClient, Mongo, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

Mongo.setClient(client);
Mongo.setDbName('my_app');

const migrator = new Migrator(client);
await migrator.run();
```

### 7. Confirmed Constraints and Gotchas

#### ✅ Confirmed

##### `ensureRepoExists()` currently does nothing

The method exists, is awaited, and has comments about lazy collection creation and a possible index on `migration`, but the body is empty. No repository collection creation, no index creation, and no validation happen there. 

##### The repository collection name is hard-coded

`run()` always reads from and writes to `Mongo.table('migrations')`. There is no option to rename the collection. 

##### File discovery is CWD-based and `.js`-only

`migrationsPath` is `path.resolve('./database/migrations')`, which means resolution is based on the process working directory, not the location of `migrator.js`. Then `readdirSync` is filtered with `f.endsWith('.js')`. 

##### Ordering is purely lexical

`files.sort()` is the only ordering rule. Timestamp-prefixed filenames are therefore a convention that matches the code well.  

##### Success recording happens after `up()`

The runner inserts the migration record only after `await instance.up()`. If `up()` throws, the file is not marked as applied. If the record insert throws after `up()` succeeds, the migration’s effects may already be present while the repository row is absent. 

##### Batch numbers are not real batches

Every inserted record uses `batch: 1`. The inline comment explicitly calls this “simplified.” 

#### ⚠️ Operational cautions inferred from the code

##### Design migrations to be idempotent

This is not enforced by the module, but it is the safest operating assumption. Because the runner does not wrap each migration in a transaction, does not increment batches, and records success only after `up()` completes, a partial failure can make reruns re-execute a migration that already changed the database. 

##### Avoid concurrent runners unless you add external coordination

Inference: the module reads applied filenames once, then computes `pending`, then inserts records without any lock or unique-index setup in this file. That makes overlapping runs vulnerable to races. Serialize migration execution externally or add repository constraints in your own migration bootstrap. 

> Tip
> `Schema.create(...)` and `Schema.table(...)` are the right companions inside migration files when the migration is about collections or indexes. `Migrator` is only the runner. 

### 8. Chapter Summary

`Migrator` is intentionally minimal: one exported class, one meaningful entry point, a hard-coded repository collection, a CWD-based migration path, and a straightforward “import → instantiate → up → record” loop. The critical thing to remember is that `run()` depends on RawMongo’s globally wired `Mongo` facade, not on the constructor’s stored `db` field. That makes `MongoClient.connect()` the practical way to prepare the environment before running migrations.   

Reply: “Begin Chapter 2” to continue.

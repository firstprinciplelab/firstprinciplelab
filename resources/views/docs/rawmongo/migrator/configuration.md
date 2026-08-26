---
title: Configuration
description: CHAPTER 3 — Configuration, Runtime Wiring & Repository Semantics
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Configuration
---
*(Production-Grade, Enterprise-Level Documentation)*

---


`Migrator` has a small API, but its runtime configuration model is more implicit than it first appears. There is no formal options object, no CLI layer, and no environment parsing inside this module. Instead, behavior is controlled by a mix of constructor state, a writable instance path, global `Mongo`/`Model` wiring, and several hard-coded conventions such as the `migrations` collection name and `.js` file filtering. This chapter explains those rules in the order they actually affect execution.

### **1. There Is No Formal Options Object**

`Migrator` does **not** support any of the following:

* `new Migrator(client, options)`
* `migrator.run(options)`
* environment-variable parsing
* path/config files
* built-in logger injection
* built-in rollback flags
* built-in dry-run mode

The only meaningful configuration surfaces exposed by the code are:

1. the `client` passed to the constructor,
2. the instance field `migrationsPath`,
3. the globally wired `Mongo` and `Model` client/database state,
4. a small set of fixed conventions embedded directly in `run()`.

> **Note**
> Any environment-based or framework-based configuration happens **outside** this module, usually when your application constructs and connects the `MongoClient`.

---

### **2. What Is Actually Configurable**

#### **2.1 Adjustable runtime surfaces**

| Setting          | Type                    | Default                                 | How it is established                             | Used by                       | Notes                                                                 |
| ---------------- | ----------------------- | --------------------------------------- | ------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------- |
| `client`         | object with `.db(name)` | Required                                | `new Migrator(client)`                            | constructor, custom overrides | In normal RawMongo usage, this should be a `MongoClient`              |
| `db`             | `Db`                    | `client.db('test')`                     | constructor                                       | not used by `run()`           | Stored on the instance, but not consulted for repository reads/writes |
| `migrationsPath` | string                  | `path.resolve('./database/migrations')` | constructor, then optionally reassigned           | `run()`                       | Main per-instance path override                                       |
| `Mongo._client`  | shared client reference | `null` until set                        | `Mongo.setClient(...)` or `MongoClient.connect()` | `run()`                       | Primary client source for `Mongo.table(...)`                          |
| `Mongo._dbName`  | string                  | `null` until set                        | `Mongo.setDbName(...)` or `MongoClient.connect()` | `run()`                       | Primary database-name source                                          |
| `Model._client`  | shared fallback client  | `null` until set                        | `Model.setClient(...)` or `MongoClient.connect()` | `run()` fallback              | Used only if `Mongo._client` is not set                               |
| `Model._dbName`  | shared fallback db name | unset until assigned                    | assigned during `MongoClient.connect()`           | `run()` fallback              | Used only if `Mongo._dbName` is not set                               |

#### **2.2 Hard-coded conventions**

| Convention                 | Fixed value                                          | Operational effect                                          |
| -------------------------- | ---------------------------------------------------- | ----------------------------------------------------------- |
| Repository collection name | `"migrations"`                                       | Cannot be changed from `Migrator` itself                    |
| Migration folder default   | `./database/migrations` resolved to an absolute path | Based on the process working directory at construction time |
| File filter                | `.endsWith('.js')`                                   | Only `.js` files are considered                             |
| Directory scan             | `fs.readdirSync(...)`                                | Top-level scan only, no recursion                           |
| File order                 | default array `.sort()`                              | Execution order is lexical, not semantic                    |
| Batch value                | `1`                                                  | Stored batch number never increments                        |
| Run timestamp              | `new Date()`                                         | Timestamp comes from application process time               |
| Logging                    | `console.log(...)`                                   | No pluggable logger in this module                          |
| Rollback execution         | none                                                 | `down()` may exist but is ignored by `run()`                |

> **Warning**
> There is no supported way to rename the repository collection, switch to `.ts` files, change batch numbering, or enable recursive folder scanning from this module alone.

---

### **3. Client and Database Wiring**

This is the most important configuration topic in the entire module.

#### **3.1 Construction-time state vs run-time state**

The constructor stores this:

```js picker
this.client = client;
this.db = client.db('test');
this.migrationsPath = path.resolve('./database/migrations');
```

But `run()` does **not** use `this.db` when reading or writing migration history. Instead, it uses:

```js picker
Mongo.table('migrations')
```

That means the **effective** client and database used by `run()` are resolved through the global `Mongo` facade, not through the instance field `this.db`.

#### **3.2 Effective precedence during `run()`**

When `run()` executes, `Mongo.table('migrations')` resolves its collection like this:

```text
run()
  -> Mongo.table('migrations')
     -> new Mongo('migrations')
        client = Mongo._client || Model._client
        dbName = Mongo._dbName || Model._dbName || "test"
```

#### **3.3 Resolution table**

| Concern                                  | Resolution order                             | If unresolved                                                              |
| ---------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------- |
| Client used for repository access        | `Mongo._client` → `Model._client`            | Throws: `Mongo: Client not connected. Call Mongo.setClient(client) first.` |
| Database name used for repository access | `Mongo._dbName` → `Model._dbName` → `"test"` | Falls back to `"test"`                                                     |
| Instance `db` field                      | `client.db('test')` at construction          | Stored only; `run()` does not read it                                      |

#### **3.4 What `MongoClient.connect()` does for you**

`MongoClient.connect()` is the easiest way to satisfy `Migrator`’s runtime assumptions. It does all of the following automatically:

* connects the underlying pool,
* calls `Model.setClient(this)`,
* calls `Mongo.setClient(this)`,
* determines a default database name from the connection-string path,
* stores that database name on both the ORM/model side and the `Mongo` facade.

The default database-name rule is simple:

| Connection URL                     | Default database after `connect()` |
| ---------------------------------- | ---------------------------------- |
| `mongodb://127.0.0.1:27017/my_app` | `my_app`                           |
| `mongodb://127.0.0.1:27017`        | `test`                             |

#### **3.5 Recommended wiring path**

```js picker
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new Migrator(client);
await migrator.run();

await client.close();
```

This works because `connect()` wires the global `Mongo` state that `run()` later depends on.

#### **3.6 Manual wiring path**

Use this when you need to override the database used by `Mongo.table(...)` without changing the connection string itself.

```js picker
import { MongoClient, Mongo, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017');
await client.connect();

Mongo.setClient(client);
Mongo.setDbName('analytics');

const migrator = new Migrator(client);
await migrator.run();

await client.close();
```

> **Warning**
> Reassigning `migrator.db` does **not** redirect `run()` to another database. To change the actual migration target database, change the global `Mongo`/`Model` wiring or use a connection string whose default database is the one you want.

#### **3.7 Connected vs merely constructed clients**

A `Migrator` instance can be constructed before the client is connected, because the constructor only calls `client.db('test')`. The actual failure happens later, when a database operation runs.

There are two distinct failure modes:

| Situation                                             | Observed failure                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------------ |
| No global `Mongo` client has been wired               | `Mongo: Client not connected. Call Mongo.setClient(client) first.` |
| Global client exists, but the client is not connected | `Client must be connected before running operations`               |

#### **3.8 Framework integration caveat**

An adjacent RawMongo module, `MongoServiceProvider`, currently constructs a migrator like this:

```js picker
new Migrator(this.db())
```

That does **not** match `Migrator`’s constructor contract, because `Migrator` immediately calls `client.db('test')`, while a `Db` instance exposes `.collection(...)` and `.command(...)`, not `.db(...)`.

The safe constructor input for `Migrator` is a `MongoClient`-like object with a `.db(name)` method.

> **Warning**
> In practice, construct `Migrator` from a `MongoClient`, not from a `Db`, unless your application deliberately wraps or patches that behavior.

---

### **4. Filesystem Path Resolution and File Discovery**

#### **4.1 Default path behavior**

By default, the constructor sets:

```js picker
this.migrationsPath = path.resolve('./database/migrations');
```

Important implications:

* the stored path is absolute,
* it is resolved from the process working directory,
* the default is computed at construction time,
* later changes to the working directory do not change the already stored value.

#### **4.2 Missing directory behavior**

If the directory does not exist, `run()` creates it:

```js picker
fs.mkdirSync(this.migrationsPath, { recursive: true });
```

This means a first run against an empty project can create the directory and then immediately report that there is nothing to migrate.

#### **4.3 Discovery rules**

`run()` discovers migration files like this:

```js picker
fs.readdirSync(this.migrationsPath)
  .filter(f => f.endsWith('.js'))
  .sort();
```

That gives you these exact rules:

| Rule           | Confirmed behavior            |
| -------------- | ----------------------------- |
| Scan depth     | Top-level only                |
| File type      | Names ending in `.js` only    |
| Order          | Lexical string sort           |
| Hidden files   | Included if they end in `.js` |
| Subdirectories | Not traversed recursively     |
| Non-JS files   | Ignored                       |

#### **4.4 Why filename format matters**

Because the runner uses a plain lexical sort, timestamp-prefixed names are the safest convention:

```text
20260101090000_create_users.js
20260101100000_add_email_index.js
20260102120000_seed_roles.js
```

This is a convention, not a parser rule. The module does **not** extract or validate timestamps. It simply sorts strings.

#### **4.5 Custom path override**

`migrationsPath` is a plain writable instance field, so the supported practical override is to change it before `run()`:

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

#### **4.6 What changes cause a migration to run again**

Since the applied-state lookup is filename-based, the runner responds to file/repository changes like this:

| Change                                                   | Next `run()` behavior                                                       |
| -------------------------------------------------------- | --------------------------------------------------------------------------- |
| Add a new `.js` file that has no repository row          | The file is pending and will run                                            |
| Rename a file that was already recorded                  | The renamed file looks new and will run                                     |
| Edit the contents of a recorded file without renaming it | The file is still treated as already applied and will be skipped            |
| Delete a file that was previously recorded               | It has no effect on the pending set because it no longer appears in `files` |
| Delete a repository row while the file still exists      | The file becomes pending again                                              |
| Add a non-`.js` file                                     | It is ignored                                                               |

> **Warning**
> The repository treats migration filenames as the logical identity. It does not hash file contents, compare class names, or detect in-place edits.

---

### **5. Repository Collection Semantics**

#### **5.1 Repository access path**

Migration history is read and written through `Mongo.table('migrations')`, which means:

* the collection name is fixed to `migrations`,
* access goes through a `QueryBuilder`,
* there is no model hydration involved,
* there is no schema validation in this module,
* repository state is treated as plain documents.

#### **5.2 Read path**

Applied migration names are loaded with:

```js picker
const ran = await Mongo.table('migrations').pluck('migration');
```

`pluck('migration')` means the migrator only cares about the `migration` field values. Operationally, the repository behaves like a set of filenames.

#### **5.3 Write path**

After each successful `up()`, the module inserts:

```js picker
{
  migration: file,
  batch: 1,
  ran_at: new Date()
}
```

#### **5.4 Effective document shape**

| Field       | Source                                        | Type       | Notes                                                   |
| ----------- | --------------------------------------------- | ---------- | ------------------------------------------------------- |
| `_id`       | generated by collection insert path if absent | `ObjectId` | Added automatically by RawMongo’s insert implementation |
| `migration` | current filename                              | string     | This is the identity used for pending detection         |
| `batch`     | hard-coded literal                            | number     | Always `1` in this implementation                       |
| `ran_at`    | application-side `new Date()`                 | `Date`     | Comes from the app process clock, not the server        |

#### **5.5 What the module does not do for the repository**

`ensureRepoExists()` is awaited first, but the shipped implementation is empty. So, by default, `Migrator` does **not**:

* explicitly create the `migrations` collection,
* create an index on `migration`,
* create a unique constraint,
* validate repository rows,
* repair duplicates,
* compute batch numbers.

#### **5.6 Hardening the repository with `ensureRepoExists()`**

A common extension is to subclass `Migrator` and add a unique index on `migration`.

```js picker
import { MongoClient, Migrator, Mongo } from '#rawmongo';

class IndexedMigrator extends Migrator {
  async ensureRepoExists() {
    await Mongo.collection('migrations').createIndex(
      { migration: 1 },
      { unique: true }
    );
  }
}

const client = new MongoClient('mongodb://127.0.0.1:27017/my_app');
await client.connect();

const migrator = new IndexedMigrator(client);
await migrator.run();

await client.close();
```

> **Tip**
> Using `Mongo.collection('migrations')` inside `ensureRepoExists()` keeps repository setup aligned with the same global `Mongo` database resolution that `run()` uses.

> **Warning**
> If you instead use `this.client.db(...)` inside an override, choose the database name explicitly. The stored `this.db` field is always initialized from `client.db('test')`, which may not match the database that `run()` is actually using.

---

### **6. Migration File Contract**

A migration file is not validated ahead of time. The contract is enforced only by how `run()` loads and executes it.

#### **6.1 Required runtime shape**

| Requirement                                 | Required? | Why it matters                      |
| ------------------------------------------- | --------- | ----------------------------------- |
| File lives directly inside `migrationsPath` | Yes       | Only that directory is scanned      |
| Filename ends with `.js`                    | Yes       | Non-`.js` files are filtered out    |
| Module can be imported                      | Yes       | `await import(...)` must succeed    |
| Module has a `default` export               | Yes       | `run()` reads `module.default`      |
| Default export is constructible with `new`  | Yes       | `run()` does `new MigrationClass()` |
| Constructed instance has `up()`             | Yes       | `run()` does `await instance.up()`  |
| `up()` is synchronous or async              | Yes       | `await` accepts either              |
| `down()` exists                             | No        | `run()` never calls it              |

#### **6.2 Minimal valid migration**

```js picker
export default class CreateUsers {
  async up() {
    // apply changes here
  }
}
```

#### **6.3 Typical RawMongo-style migration**

```js picker
import { Schema } from '../../src/index.js';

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

This shape is conventional because it matches the bundled example, but the runner itself only requires a constructible default export with an `up()` method.

#### **6.4 Important execution semantics**

Each pending file is loaded and executed one at a time:

1. import module,
2. read `default`,
3. instantiate with `new`,
4. call `up()`,
5. insert repository row.

That means:

* constructor arguments are never supplied,
* any top-level module code runs at import time,
* a failure in one migration stops later migrations from starting,
* repository recording happens **after** `up()` succeeds.

> **Warning**
> If `up()` succeeds but the repository insert fails afterward, the database may already be changed while the file still appears pending on the next run.

---

### **7. Practical Configuration Presets**

These are not built-in modes. They are safe composition patterns using the configuration surfaces the module actually exposes.

#### **7.1 Local development**

Use a connection string that includes the intended database name, rely on `connect()` to wire `Mongo`, and keep the default migration folder.

```js picker
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/dev_app');
await client.connect();

const migrator = new Migrator(client);
await migrator.run();

await client.close();
```

**Why this is the simplest setup**

* database comes from the URL,
* `MongoClient.connect()` wires global state automatically,
* no manual path override is needed.

#### **7.2 Monorepo or package-local migrations**

Override `migrationsPath` per package or module.

```js picker
import path from 'node:path';
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/billing');
await client.connect();

const migrator = new Migrator(client);
migrator.migrationsPath = path.resolve('./packages/billing/database/migrations');

await migrator.run();
await client.close();
```

**Why this is useful**

* keeps migration files near the package that owns them,
* avoids forcing every module into one shared `./database/migrations` folder,
* works without changing `Migrator` internals.

#### **7.3 Production-hardening with repository protection**

Add repository setup logic before the first read.

```js picker
import path from 'node:path';
import { MongoClient, Migrator, Mongo } from '#rawmongo';

class SafeMigrator extends Migrator {
  async ensureRepoExists() {
    await Mongo.collection('migrations').createIndex(
      { migration: 1 },
      { unique: true }
    );
  }
}

const client = new MongoClient('mongodb://127.0.0.1:27017/prod_app');
await client.connect();

const migrator = new SafeMigrator(client);
migrator.migrationsPath = path.resolve('./database/migrations');

await migrator.run();
await client.close();
```

**Why this is safer**

* protects the repository from duplicate filename rows,
* keeps repository setup in the same place the runner already calls,
* does not require changing application code outside the migrator subclass.

#### **7.4 Isolated test runs**

Use a dedicated test database and a dedicated migration folder.

```js picker
import path from 'node:path';
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient('mongodb://127.0.0.1:27017/rawmongo_test');
await client.connect();

const migrator = new Migrator(client);
migrator.migrationsPath = path.resolve('./test/fixtures/migrations');

await migrator.run();

// test assertions here

await client.db().dropDatabase();
await client.close();
```

**Why this helps**

* keeps test migrations separate from application migrations,
* makes the run repeatable,
* avoids accidental writes into development data.

---

### **8. Configuration Checklist**

Before calling `run()`, verify these five things:

| Check                                                                           | Why it matters                                              |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| The `client` is a `MongoClient`-like object with `.db(name)`                    | Required by the constructor                                 |
| The client has been connected or globally wired through `MongoClient.connect()` | Required for actual database operations                     |
| The intended database is the one exposed by `Mongo._dbName` / `Model._dbName`   | `run()` uses global `Mongo`, not `this.db`                  |
| `migrationsPath` points at the right folder                                     | Discovery is path-based and top-level only                  |
| Filenames are lexically sortable and stable                                     | Ordering and applied-state identity both depend on filename |

---

### **9. Chapter Summary**

`Migrator` is configured more by convention than by API surface. The constructor stores a client, a default `db`, and a migration folder path, but the actual `run()` database resolution comes from globally wired `Mongo` state. File discovery is top-level, `.js`-only, and lexically ordered. Repository storage is fixed to the `migrations` collection and keyed by filename, with `batch: 1` and an application-side `ran_at` timestamp. Once those rules are clear, the module becomes predictable: pick the right client wiring, point `migrationsPath` at the correct folder, and keep migration filenames stable.


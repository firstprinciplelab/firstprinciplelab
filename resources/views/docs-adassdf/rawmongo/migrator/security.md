---
title: Security
description: CHAPTER 6 — Security, Safety, Compatibility & Runtime Assumptions
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Security
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Migrator` is small, but it sits on a high-trust boundary: it loads JavaScript from disk, executes it in-process, writes to MongoDB, and records success in a repository collection. That makes this chapter important. The module is safe to use in controlled deployment environments, but it does **not** sandbox code, validate untrusted paths, coordinate concurrent runners, or verify that migration file contents still match their recorded history.

### **1. Security Model at a Glance**

| Area                | Confirmed behavior                                                                                              | What is **not** provided                                                     | Why it matters                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Migration loading   | Loads every pending `.js` file with `import(...)`, instantiates the module’s `default` export, and calls `up()` | No sandbox, no signature/hash verification, no allow-list beyond `.js`       | Any writable migration file is executable code                                    |
| Migration folder    | Uses `migrationsPath`, defaulting to `path.resolve('./database/migrations')`                                    | No path validation, no project-root enforcement, no symlink/realpath checks  | A wrong or untrusted path can point the runner at the wrong code                  |
| Repository identity | Tracks applied state by filename in the `migrations` collection                                                 | No checksum, no file-content tracking, no batch sequencing beyond `batch: 1` | Renames rerun; in-place edits do not                                              |
| Database selection  | `run()` uses `Mongo.table('migrations')`, which resolves through global `Mongo`/`Model` state                   | No guarantee that `this.db` and global `Mongo` point at the same DB          | The repository can land in a different DB than you expect if globals are miswired |
| Failure handling    | Stops on the first uncaught failure                                                                             | No automatic rollback, no transaction envelope, no lock/leader election      | Partial success is possible                                                       |
| Logging             | Writes progress to `console.log`                                                                                | No structured logger, no redaction layer, no quiet mode                      | Migration filenames are exposed in logs                                           |

> **Warning**
> `Migrator` is not only a migration tracker. It is also a code loader and code executor.

---

### **2. What the Module Trusts**

#### **2.1 The constructor trusts the `client` argument immediately**

The constructor does this:

```js picker
this.client = client;
this.db = client.db('test');
```

There is no validation layer in front of that call.

That means the caller must supply a `MongoClient`-like object with a working `.db(name)` method. Passing a `Db` instance, `null`, or an incompatible wrapper will fail natively.

#### **2.2 `run()` trusts global `Mongo` wiring, not the stored `db` field**

This is the most important trust boundary in the module.

The constructor stores:

```js picker
this.db = client.db('test');
```

But `run()` reads and writes migration history through:

```js picker
Mongo.table('migrations')
```

So the actual repository target is determined by:

* `Mongo._client`
* `Mongo._dbName`
* `Model._client`
* `Model._dbName`

not by `this.db`.

#### **2.3 The folder path is trusted as-is**

`migrationsPath` is a plain writable instance field. `run()`:

* checks whether it exists,
* creates it recursively if it does not,
* scans it synchronously,
* imports pending `.js` files from it.

There is no built-in validation that the path:

* belongs to your project,
* is immutable,
* is deployment-controlled,
* contains only migration files.

#### **2.4 Every pending file is trusted as executable application code**

The runner assumes that each pending file:

* is safe to import,
* has a safe top-level body,
* default-exports a constructible value,
* implements a trustworthy `up()` method.

None of those assumptions are verified before execution.

> **Warning**
> Top-level module code runs at import time. A migration file can perform side effects before `up()` is even called.

---

### **3. Filesystem & Code-Execution Safety**

#### **3.1 Only `.js` files are considered**

Discovery is:

```js picker
fs.readdirSync(this.migrationsPath)
  .filter(f => f.endsWith('.js'))
  .sort();
```

That means:

| File type                                              | Behavior                         |
| ------------------------------------------------------ | -------------------------------- |
| `*.js`                                                 | Considered for execution         |
| `*.mjs`                                                | Ignored                          |
| `*.cjs`                                                | Ignored                          |
| Nested files in subfolders                             | Ignored                          |
| Helper files in the top-level folder that end in `.js` | Treated as migrations if pending |

A practical consequence is simple: keep only actual runnable migration files in the root migration directory.

#### **3.2 The runner does not verify file identity**

The module records only the filename:

```js picker
{
  migration: file,
  batch: 1,
  ran_at: new Date()
}
```

It does **not** record:

* a checksum,
* a content hash,
* a signature,
* a class name,
* a file path beyond the basename,
* a version number.

So the following are all possible:

| Change                                                          | Next run behavior                        |
| --------------------------------------------------------------- | ---------------------------------------- |
| Edit file contents without renaming                             | Still treated as already applied         |
| Rename a previously applied file                                | Treated as new and pending               |
| Use the same filename in two different folders targeting one DB | Repository identity collides by filename |
| Delete a repo row while the file still exists                   | File becomes pending again               |

#### **3.3 A wrong path may quietly create an empty directory**

If `migrationsPath` is wrong but writable, `run()` will create it:

```js picker
fs.mkdirSync(this.migrationsPath, { recursive: true });
```

and then possibly print:

```text
Nothing to migrate.
```

That is convenient for first-time setup, but it also means a typo can look like a harmless empty state instead of a failure.

> **Tip**
> In deployment scripts, print or validate the resolved `migrationsPath` before calling `run()`.

#### **3.4 There is no path hardening in the module**

The code does not perform:

* `realpath` normalization,
* symlink checks,
* ownership checks,
* permission checks,
* project-root checks,
* filename pattern checks beyond `.js`.

If your application exposes `migrationsPath` to external input, the validation responsibility is yours.

#### **3.5 Safe deployment wrapper**

Use a fixed, deployment-controlled path rather than a user-supplied one.

```js picker
import path from 'node:path';
import { MongoClient, Mongo, Migrator } from '#rawmongo';

class SafeMigrator extends Migrator {
  async ensureRepoExists() {
    await Mongo.collection('migrations').createIndex(
      { migration: 1 },
      { unique: true }
    );
  }
}

const client = new MongoClient(process.env.MONGO_URL);
await client.connect();

const migrator = new SafeMigrator(client);
migrator.migrationsPath = path.resolve('./database/migrations');

try {
  await migrator.run();
} finally {
  await client.close();
}
```

---

### **4. Database Integrity & Operational Safety**

#### **4.1 Repository integrity is filename-only**

The migration repository acts like a set of basenames, not a full migration manifest.

That is fine for small, disciplined deployments, but it has two important integrity limits:

1. it cannot prove that the file currently on disk is the same one that originally ran,
2. it cannot distinguish two different files that share the same basename.

#### **4.2 There is no built-in uniqueness constraint on the repository**

`ensureRepoExists()` is empty in the shipped implementation. So by default the module does **not** create:

* the collection explicitly,
* an index on `migration`,
* a unique index on `migration`.

That means repository consistency is partly a convention unless you harden it yourself.

#### **4.3 There is no transaction envelope around the migration loop**

The effective order is:

1. import file,
2. instantiate migration,
3. `await instance.up()`,
4. insert repository row.

No transaction coordinates those steps.

So these states are possible:

| Situation                                  | Result                                               |
| ------------------------------------------ | ---------------------------------------------------- |
| `up()` throws before writing anything      | File stays pending                                   |
| `up()` partially changes data, then throws | File stays pending, but DB may be partially changed  |
| `up()` succeeds, repository insert fails   | DB may be changed while the file still looks pending |
| Two runners race                           | Both may try to run the same pending file            |

#### **4.4 `Migrator` does not inject a DB or session into migration classes**

The runner does:

```js picker
const instance = new MigrationClass();
await instance.up();
```

No constructor arguments are passed, and no session is injected.

That means each migration file decides for itself how to access MongoDB. If one migration uses the globally wired `Mongo` facade and another manually uses a different client or DB, the runner does not enforce consistency between:

* the database being mutated by `up()`,
* the database where the `migrations` repository row is inserted.

> **Warning**
> The safest pattern is to keep your migration code on the same `Mongo` wiring path that the runner uses, unless you intentionally need something else.

#### **4.5 Multiple connected clients can overwrite global state**

`MongoClient.connect()` auto-wires:

* `Model.setClient(this)`
* `Mongo.setClient(this)`
* `Model._dbName = defaultDb`
* `Mongo.setDbName(defaultDb)`

That means the latest connected client can redirect later `Migrator.run()` calls in the same process unless you explicitly reset the globals.

This matters in:

* tests that connect multiple databases,
* multi-tenant admin tools,
* long-lived processes that reuse one runtime for several databases.

#### **4.6 `Schema` is convenient, but not fail-fast for index creation**

When migrations use `Schema.create()` or `Schema.table()`, `Blueprint.build()`:

* loops indexes serially,
* logs success with `console.log(...)`,
* catches index failures and logs `console.warn(...)`,
* does **not** rethrow those index errors.

So a migration can still be recorded as applied even if a critical index failed, as long as `up()` itself does not throw.

There is a second safety edge too:

* `Schema.create()` does **not** explicitly call `createCollection()`
* `Blueprint.build()` returns immediately when no indexes are defined

So a `Schema.create()` migration that defines no indexes does not, by itself, guarantee that a collection gets created.

#### **4.7 Use direct driver-style operations when failure must abort the run**

For critical uniqueness or safety constraints, prefer direct calls that fail hard:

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

---

### **5. Credentials, Logging & Secret Handling**

#### **5.1 Credentials are expected in the connection string**

The client layer parses credentials from the URI during `connect()` and passes them into SCRAM-SHA-256 authentication.

The database layer also makes this explicit: `Db.authenticate()` is not supported and throws:

```text
authenticate() is not supported. Provide auth credentials in connection string.
```

#### **5.2 `MongoClient` stores the raw URL string**

The constructor stores:

```js picker
this.url = url;
```

There is no redaction layer in `MongoClient` or `Migrator`.

That means:

* connection strings should be treated as secrets,
* wrapper scripts should avoid printing `client.url`,
* application logs should not dump the raw URI unless you redact it first.

#### **5.3 `Migrator` itself only logs filenames, not credentials**

The built-in log surface is limited to:

* pending count,
* `Migrating: <file>`,
* `Migrated:  <file>`,
* `Nothing to migrate.`

That is better than logging raw commands or connection metadata, but filenames themselves may still reveal internal rollout details or feature names.

#### **5.4 Migration code runs with normal process privileges**

Because migration files are regular imported modules, they run with the same process capabilities as the rest of your deployment script:

* filesystem access,
* environment-variable access,
* outbound network access,
* database credentials already loaded by the process.

That makes least-privilege deployment especially important.

> **Tip**
> Treat migration authorship and migration-directory write access as privileged operations.

---

### **6. Compatibility & Runtime Assumptions**

#### **6.1 Runtime compatibility matrix**

| Concern                                         | Status                            | What the code shows                                                                                                       |
| ----------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Node.js server runtime                          | ✅ Confirmed                       | `Migrator` uses `fs`, `path`, and dynamic `import()`. The client layer uses `net`, `tls`, `events`, and process metadata. |
| Browser / edge runtime                          | ❌ Not supported by this code      | No browser-compatible path exists in the module                                                                           |
| ES module-style migration files                 | ✅ Confirmed                       | The runner expects `import(...)` plus `module.default`                                                                    |
| CommonJS migration files                        | ⚠️ Needs verification             | No explicit interop handling appears in `migrator.js`                                                                     |
| `.js` migration files                           | ✅ Confirmed                       | Discovery uses `.endsWith('.js')`                                                                                         |
| `.mjs` / `.cjs` migration files                 | ❌ Ignored by discovery            | They do not match the filter                                                                                              |
| Filesystem access to the migration directory    | ✅ Required                        | `existsSync`, `mkdirSync`, `readdirSync` are part of every run                                                            |
| Single-host Mongo URI parsing                   | ✅ Confirmed                       | `MongoClient.connect()` extracts one `hostname` and one `port` from `new URL(this.url)`                                   |
| `mongodb+srv://` behavior                       | ⚠️ Limited in the shown code      | The code turns TLS on for `mongodb+srv:` but no SRV/TXT discovery logic appears                                           |
| Advanced TLS configuration                      | ⚠️ Needs verification / extension | The shown socket options include `host` and `port`; no CA/cert/key options are surfaced here                              |
| SCRAM-SHA-256 auth                              | ✅ Confirmed                       | `auth.js` implements `ScramSHA256`                                                                                        |
| Other auth mechanisms                           | ❌ Not shown in this code          | No alternate auth implementation appears                                                                                  |
| Modern MongoDB wire protocol                    | ✅ Confirmed                       | `protocol.js` supports only `OP_MSG (2013)` and the client sends `hello: 1`                                               |
| Older/non-OP_MSG environments                   | ❌ Outside the code shown          | The protocol throws on unsupported opcodes                                                                                |
| Multiple clients in one process                 | ⚠️ Shared global state            | `connect()` rewires `Mongo` and `Model` globals each time                                                                 |
| RawNode `MongoServiceProvider` migrator binding | ⚠️ Needs verification             | It passes `this.db()` into `new Migrator(...)`, but `Migrator` expects an object with `.db(name)`                         |

#### **6.2 MongoDB server assumptions inherited from the client**

The migrator depends on the underlying driver stack, which currently does all of the following:

* sends a `hello` handshake,
* speaks `OP_MSG`,
* authenticates with SCRAM-SHA-256 when credentials are present.

That means very old servers or proxies that depend on older wire-protocol behavior are outside the visible implementation here.

#### **6.3 URI and topology assumptions**

The client parsing path is intentionally simple:

* parse the URL with `new URL(...)`
* read one hostname
* read one port
* set TLS on if `options.tls` is true or the protocol is `mongodb+srv:`

No visible logic handles:

* replica-set seed lists,
* SRV DNS discovery,
* TXT option discovery,
* advanced topology resolution.

For `Migrator`, that matters because deployment compatibility is only as strong as the client path that reaches the database.

#### **6.4 Module-system assumption for migration files**

The bundled example migration uses:

```js picker
export default class CreateSessionsTable {
  async up() {}
}
```

That is the safest shape to follow.

It matches the runner’s expectations exactly:

* default export,
* constructible class,
* awaitable `up()` method.

#### **6.5 Platform caution for dynamic import paths**

⚠️ **Needs verification**

The runner passes `path.join(this.migrationsPath, file)` directly into `import(...)`.

That is clearly the implementation, but the file does not normalize the path to a file URL. On typical POSIX-style paths this is often acceptable; on other path formats, verify behavior in the exact Node runtime and platform you deploy.

---

### **7. Hardening Checklist**

| Control                                                            | Why it matters                                                | Practical way to do it with current code                                                       |
| ------------------------------------------------------------------ | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Use a dedicated deployment process                                 | Reduces accidental concurrent runs and global-state conflicts | Run migrations in a standalone script or job                                                   |
| Connect the right client before `run()`                            | `run()` depends on global `Mongo` wiring                      | Use `await client.connect()` or set `Mongo.setClient(...)` / `Mongo.setDbName(...)` explicitly |
| Fix `migrationsPath` to a known directory                          | Avoids wrong-folder execution                                 | Assign `path.resolve('./database/migrations')` or another constant path in code                |
| Restrict who can modify migration files                            | Pending files are executable code                             | Treat the migration folder as privileged deployment code                                       |
| Add a unique index on `migrations.migration`                       | Protects repository integrity                                 | Override `ensureRepoExists()` and create the index                                             |
| Keep filenames globally unique and immutable                       | Repository identity is filename-only                          | Use timestamp-prefixed names and never rename after release                                    |
| Avoid `Schema` for critical indexes unless warnings are acceptable | `Schema` logs index failures instead of rethrowing            | Use `Mongo.collection(...).createIndex(...)` for fail-fast paths                               |
| Run one migrator per target DB at a time                           | No lock or leader election is built in                        | Serialize migration jobs externally                                                            |
| Close the client in `finally`                                      | Prevents lingering pool resources                             | Wrap `run()` in `try/finally` and call `await client.close()`                                  |
| Verify the effective DB name in multi-client processes             | Globals are shared and rewired by `connect()`                 | Inspect your wiring order and set `Mongo.setDbName(...)` explicitly when needed                |

> **Warning**
> The module is intentionally minimal. Most production hardening comes from how you wrap it, not from knobs exposed inside `Migrator` itself.

---

### **8. Safe Operating Posture**

A good production posture for this module looks like this:

1. run it in a short-lived, deployment-only process,
2. connect exactly one intended client,
3. set a fixed migration folder,
4. add a unique repository index,
5. keep migration files immutable after release,
6. write critical migrations with fail-fast raw driver calls when needed,
7. treat the migration directory and connection string as secrets/privileged inputs.

That posture fits the code as written. It does not require inventing a larger framework around the module, but it does assume disciplined deployment practices.

---

### **9. Chapter Summary**

`Migrator` is trustworthy when you treat it as privileged deployment infrastructure, not as a casual helper. It trusts the filesystem, trusts pending `.js` files as executable code, trusts global `Mongo` wiring for database selection, and trusts filename-only repository state to decide what has already run. It does not sandbox, hash, lock, roll back, or validate much on your behalf.

The key compatibility assumptions are equally concrete:

* Node.js server runtime,
* `.js` migration files with default-exported constructible classes,
* a working globally wired `Mongo` client,
* a MongoDB server path supported by RawMongo’s `hello` + `OP_MSG` + SCRAM-SHA-256 stack,
* and a deployment environment where the migration folder and connection string are tightly controlled.



# **RawMongo — Migrator Documentation**

## **CHAPTER 15 — Runtime State Machine, Call Graph & State Transitions**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter describes `Migrator` as a running system rather than just a class API. The important implementation fact is that `Migrator` spans five different state domains at once: exported module state, globally wired `Mongo`/`Model` state, per-instance fields, filesystem state, and repository state in MongoDB. The class itself is publicly exported from RawMongo’s root `index.js`, while the actual execution path lives in `migration/migrator.js`.  

## **1. The Five Runtime State Domains**

The following table is the simplest accurate mental model of what `run()` touches.

| State domain           | Owned by                        | Concrete state                              | Created / changed by    |              Used by base `run()`? |
| ---------------------- | ------------------------------- | ------------------------------------------- | ----------------------- | ---------------------------------: |
| Package export surface | `index.js`                      | `Migrator`, `Schema` exports                | Module load time        |                         Indirectly |
| Global RawMongo wiring | `Mongo`, `Model`                | `_client`, `_dbName`                        | `MongoClient.connect()` |                                Yes |
| Migrator instance      | `new Migrator(client)`          | `client`, `db`, `migrationsPath`            | Constructor             | Yes, but `db` is not authoritative |
| Filesystem             | Node `fs` / `path`              | Migration folder, top-level `.js` filenames | `run()`                 |                                Yes |
| Repository state       | MongoDB `migrations` collection | `migration`, `batch`, `ran_at` rows         | `run()` inserts         |                                Yes |

This table is source-backed, not conceptual only: RawMongo exports `Migrator` from the root module, the constructor stores `client`, `db`, and `migrationsPath`, `run()` reads and writes through `Mongo.table('migrations')`, and the filesystem scan is performed through `fs.existsSync`, `fs.mkdirSync`, and `fs.readdirSync`.  

## **2. Pre-Run Snapshot**

A newly constructed migrator is not yet a running migration session. At that point, the instance only contains stored references and a resolved path:

```js
const migrator = new Migrator(client);

// instance state
migrator.client         // constructor argument
migrator.db             // client.db('test')
migrator.migrationsPath // absolute path to ./database/migrations
```

That does **not** mean the runtime is ready. The constructor stores `this.db = client.db('test')`, but base `run()` does not use `this.db` when reading or writing repository state. Instead, `run()` goes through `Mongo.table('migrations')`, so the real prerequisite is global `Mongo` wiring, not just instance construction.  

### **Pre-run readiness table**

| Condition                                   | Needed for construction | Needed for `run()` | Why                                                         |   |               |   |         |
| ------------------------------------------- | ----------------------: | -----------------: | ----------------------------------------------------------- | - | ------------- | - | ------- |
| `client` has `.db(name)`                    |                     Yes |                Yes | Constructor immediately calls `client.db('test')`           |   |               |   |         |
| Connection pool is connected                |                      No |                Yes | Repository read/write eventually require live DB operations |   |               |   |         |
| `Mongo._client` / `Model._client` are wired |                      No |                Yes | `Mongo.table(...)` resolves through shared global state     |   |               |   |         |
| Effective DB name is known                  |                      No |                Yes | `Mongo` resolves DB from `Mongo._dbName                     |   | Model._dbName |   | "test"` |
| Migration folder exists                     |                      No |                 No | `run()` will create it if missing                           |   |               |   |         |

This is why the cleanest setup path is still `await client.connect()` before `await migrator.run()`.  

> **Warning**
> `migrator.db` is real instance state, but it is not the state that drives repository reads and writes in the shipped implementation.  

## **3. What `MongoClient.connect()` Changes Before `run()`**

`MongoClient.connect()` is the bridge between a passive `MongoClient` instance and a runtime that `Migrator` can actually use. It parses the URL, creates and connects the pool, then auto-wires the ORM/facade globals:

```js
Model.setClient(this);
Mongo.setClient(this);

const defaultDb = parsed.pathname.length > 1 ? parsed.pathname.substring(1) : 'test';

Model._dbName = defaultDb;
Mongo.setDbName(defaultDb);
```

That means a successful `connect()` changes two categories of state:

1. driver state: a connected pool now exists, and
2. global ORM/facade state: `Model` and `Mongo` are pointed at the same client and default DB. 

### **State diff**

```text
Before connect()
  Mongo._client  = null
  Mongo._dbName  = null
  Model._client  = null or old value
  Model._dbName  = null or old value
  client pool    = not connected

After connect()
  Mongo._client  = this client
  Mongo._dbName  = URL pathname db or "test"
  Model._client  = this client
  Model._dbName  = URL pathname db or "test"
  client pool    = connected
```

Because `run()` later calls `Mongo.table('migrations')`, that wiring is not a side detail. It is the actual repository binding path.  

## **4. End-to-End Call Graph of `run()`**

The public method is small, but the real call graph crosses several modules.

### **4.1 Top-level flow**

```text
await migrator.run()
  -> await ensureRepoExists()            // no-op in shipped code
  -> read applied migration names
  -> ensure migration folder exists
  -> read and sort top-level .js files
  -> compute pending filenames
  -> if none: log and return
  -> for each pending file:
       -> import file
       -> construct default export
       -> await up()
       -> insert repository row
       -> log success
```

That flow is directly visible in `migrator.js`. 

### **4.2 Repository read path**

The first meaningful database operation is:

```js
const ran = await Mongo.table('migrations').pluck('migration');
```

That expands into this runtime chain:

```text
Mongo.table('migrations')
  -> new Mongo('migrations')
      -> resolves global client + db name
      -> returns raw Collection
  -> Collection.table()
      -> returns QueryBuilder
  -> QueryBuilder.pluck('migration')
```

The non-obvious step is `new Mongo('migrations')`: the `Mongo` constructor returns `client.db(dbName).collection(collectionName)` directly, so `Mongo` acts as a collection factory/facade, not as a normal long-lived object instance. `Collection.table()` then returns a new `QueryBuilder`.   

### **4.3 Filesystem scan path**

After the repository read, `run()` transitions into filesystem state:

```js
if (!fs.existsSync(this.migrationsPath)) {
  fs.mkdirSync(this.migrationsPath, { recursive: true });
}

const files = fs.readdirSync(this.migrationsPath)
  .filter(f => f.endsWith('.js'))
  .sort();
```

The resulting state is a lexically sorted array of top-level `.js` basenames only. No recursion, no `.mjs`, no `.ts`, and no semantic timestamp parsing are involved. 

### **4.4 Pending-state computation**

The pending set is the difference between repository filenames and folder filenames:

```js
const pending = files.filter(f => !ran.includes(f));
```

So the repository identity model is exactly “filename membership,” nothing more. The code does not compare file contents, hashes, classes, or `up()` bodies. 

## **5. Per-File Transition Timeline**

Once `pending.length > 0`, each file passes through the same serial lifecycle.

| Step | Code path                                     | Visible output             | Persistent state after step                                |
| ---- | --------------------------------------------- | -------------------------- | ---------------------------------------------------------- |
| 1    | `console.log(\`Migrating: ${file}`)`          | `Migrating: <file>`        | No DB state change yet                                     |
| 2    | `await import(path.join(...))`                | none                       | Module is loaded for this run                              |
| 3    | `const instance = new MigrationClass()`       | none                       | Migration instance now exists                              |
| 4    | `await instance.up()`                         | none unless migration logs | Migration-defined DB/filesystem side effects may now exist |
| 5    | `await Mongo.table('migrations').insert(...)` | none                       | Repository row is now written                              |
| 6    | `console.log(\`Migrated:  ${file}`)`          | `Migrated:  <file>`        | Success is visible and recorded                            |

The ordering matters. `up()` runs **before** the repository row is inserted, and the success log appears **after** the insert completes. That is the shipped contract. 

### **Per-file mini state machine**

```text
pending filename
  -> imported
  -> instantiated
  -> up() resolved
  -> repository row inserted
  -> marked complete by log output
```

If any uncaught failure occurs before the insert, the file remains logically pending on the next run. 

## **6. Observable Outcomes by Scenario**

The following table is the most useful runtime troubleshooting map.

| Scenario                                      | Last guaranteed visible message | Repository row written? |              Later files run? |
| --------------------------------------------- | ------------------------------- | ----------------------: | ----------------------------: |
| No pending files                              | `Nothing to migrate.`           |                      No |                            No |
| Successful pending file                       | `Migrated:  <file>`             |                     Yes | Yes, next pending file begins |
| Failure during import / construction / `up()` | Usually `Migrating: <file>`     |                      No |                            No |
| Failure during repository insert              | Usually `Migrating: <file>`     |                      No |                            No |

This follows directly from the serial `for...of` loop and the absence of any surrounding `try/catch` in `run()`. The method stops at the first uncaught failure, and the repository insert comes only after `await instance.up()`. 

> **Warning**
> The hardest failure mode is “`up()` succeeded, repository insert failed.” In that case, database effects may already exist while the file still appears pending on the next run. The ordering in `run()` makes that possible. 

## **7. What Persists After `run()` Returns**

`run()` is not a lifecycle owner. It performs work, then returns.

### **State that persists**

| State                                                         | Persists after `run()`? | Why                                            |
| ------------------------------------------------------------- | ----------------------: | ---------------------------------------------- |
| Client connection                                             |                     Yes | `run()` never calls `client.close()`           |
| Global `Mongo` / `Model` wiring                               |                     Yes | `connect()` sets it; `run()` does not clear it |
| `migrator.client` / `migrator.db` / `migrator.migrationsPath` |                     Yes | `run()` does not overwrite them                |
| Migration folder existence                                    |                     Yes | Missing folders may be created during `run()`  |
| Repository rows in `migrations`                               |                     Yes | Successful files are inserted into MongoDB     |

The “client stays open” point is especially important operationally. `MongoClient` does expose `close()`, and provider-managed apps expose manager teardown, but none of that is called by `Migrator.run()` itself.  

## **8. What `run()` Explicitly Does *Not* Do**

This chapter is about state transitions, so the absences matter too.

### **8.1 No explicit repository bootstrap**

`ensureRepoExists()` exists, is awaited, and has comments about lazy creation and possible indexing, but the shipped body is empty. No `Db.createCollection(...)` or repo index call appears in the base implementation. Adjacent `Db` APIs do support explicit collection creation, but `Migrator` does not call them.  

### **8.2 No sessions or transaction wrapper**

The wider driver stack supports `ClientSession`, `startTransaction()`, `withTransaction()`, and session-aware command injection. But `Migrator.run()` never starts a session, never passes session options, and never wraps the run in a transaction boundary.   

### **8.3 No connection shutdown**

`MongoClient.close()` exists, but `run()` does not call it. The caller or the surrounding service-provider lifecycle owns shutdown. 

### **8.4 No event emitter contract**

Unlike `MongoClient` and `ChangeStream`, `Migrator` does not extend `EventEmitter`. In the shipped file, `console.log(...)` is the built-in progress surface.   

## **9. Single-Page Runtime Diagram**

```text
new Migrator(client)
  ├─ client field stored
  ├─ db field = client.db('test')
  └─ migrationsPath = absolute ./database/migrations

await client.connect()
  ├─ pool connected
  ├─ Model.setClient(client)
  ├─ Mongo.setClient(client)
  ├─ default db from URL path or "test"
  ├─ Model._dbName = defaultDb
  └─ Mongo._dbName = defaultDb

await migrator.run()
  ├─ ensureRepoExists()                  // no-op
  ├─ Mongo.table('migrations').pluck(...)
  ├─ ensure folder exists
  ├─ readdirSync -> filter .js -> sort
  ├─ pending = files - ran
  ├─ none? -> "Nothing to migrate."
  └─ each pending file
       ├─ "Migrating: file"
       ├─ import(file)
       ├─ new defaultExport()
       ├─ await up()
       ├─ insert { migration, batch:1, ran_at }
       └─ "Migrated:  file"
```

Every line in that diagram is directly traceable to the shipped source.    

## **10. Chapter Summary**

The base `Migrator` is best understood as a thin serial state machine layered on top of RawMongo’s globally wired facade. The constructor stores instance fields, but `run()` crosses out of instance state almost immediately: repository access goes through `Mongo.table(...)`, effective database selection comes from the globals that `MongoClient.connect()` wires, filesystem state is scanned synchronously, and success is persisted only after each migration’s `up()` method resolves. That is the real runtime contract of the module.   

Reply: “Begin Chapter 16” to continue.

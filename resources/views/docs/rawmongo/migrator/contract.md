---
title: Complete Contract Summary
description: CHAPTER 13 — Complete Contract Summary, Final Checklist & Closing Notes
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Complete Contract Summary
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This final chapter compresses the `Migrator` module into one source-proven contract map. The public entry point is the `Migrator` class re-exported from RawMongo’s root `index.js`, and the actual behavioral contract lives almost entirely inside `migration/migrator.js`: construct with a client-like object, scan one folder for top-level `.js` files, run pending files in lexical order, and record success in the `migrations` collection only after `up()` resolves.  

### **1. Source-Proven Core Contract**

The table below is the shortest accurate description of what the shipped module guarantees.

| Contract point                                       | Status      | What the code proves                                                            | Operational meaning                                            |
| ---------------------------------------------------- | ----------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `Migrator` is a public RawMongo export               | ✅ Confirmed | Root `index.js` re-exports `./migration/migrator.js`                            | Stable import path for application code                        |
| Constructor accepts a client-like object             | ✅ Confirmed | `constructor(client)` stores `client` and immediately calls `client.db('test')` | Pass a real `MongoClient`-like object, not an arbitrary helper |
| `migrationsPath` defaults to `./database/migrations` | ✅ Confirmed | Constructor resolves that path immediately                                      | Default path is CWD-based and absolute                         |
| Repository collection name is fixed to `migrations`  | ✅ Confirmed | `run()` reads and writes through `Mongo.table('migrations')`                    | No built-in repo renaming knob                                 |
| Discovery is top-level `.js` only                    | ✅ Confirmed | `readdirSync(...).filter(f => f.endsWith('.js'))`                               | `.mjs`, `.cjs`, `.ts`, and nested folders are ignored          |
| Execution order is lexical                           | ✅ Confirmed | `files.sort()`                                                                  | Timestamp-prefixed filenames are the intended convention       |
| Applied-state identity is the filename               | ✅ Confirmed | `pending = files.filter(f => !ran.includes(f))`                                 | Renames rerun; in-place edits do not                           |
| Success is recorded after `up()`                     | ✅ Confirmed | Repository insert happens after `await instance.up()`                           | Partial-success recovery is an application concern             |
| `ensureRepoExists()` is a no-op                      | ✅ Confirmed | Method body contains comments only                                              | Repository bootstrap is left to subclasses/wrappers            |
| `batch` is not a real batch system                   | ✅ Confirmed | Inserted row always uses `batch: 1`                                             | Batch semantics are placeholder-only                           |

All of those behaviors are directly visible in the shipped `migrator.js` file. 

### **2. Cross-Module Boundary Map**

`Migrator` is small because it delegates heavily. The most important maintenance question is not “what does `Migrator` do?” but “which layer actually owns each part of the behavior?” That ownership boundary is clear once you follow the call chain.   

| Concern                     | Primary owner                                   | How `Migrator` relies on it                                                         | What to depend on                                                 |
| --------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| File discovery              | `Migrator`                                      | Uses `fs.existsSync`, `fs.mkdirSync`, `fs.readdirSync`, `path.resolve`, `path.join` | One folder, one lexical file list                                 |
| Pending-state lookup        | `Mongo` + `Collection.table()` + `QueryBuilder` | `Mongo.table('migrations').pluck('migration')`                                      | Shared global `Mongo` wiring matters                              |
| Effective target DB         | `MongoClient.connect()` + `Mongo.setDbName()`   | `run()` does **not** use `this.db` for repo I/O                                     | Connect first and trust the wired global DB                       |
| Migration execution         | Migration file itself                           | Dynamic import, `default` export, `new`, `up()`                                     | Authoring contract is runtime-enforced only                       |
| Repo persistence            | `Mongo.table(...).insert(...)`                  | Records `{ migration, batch: 1, ran_at: new Date() }`                               | Success marker is separate from migration side effects            |
| Explicit DB management APIs | `Db`                                            | Available for overrides and hardening                                               | `Db` can create collections, drop them, and enumerate collections |
| App lifecycle integration   | `RawMongoServiceProvider` / `RawMongoManager`   | Optional wrapper around client creation, connect, boot, and teardown                | Safe only when helper shape matches the module contract           |

The most important hidden boundary is this one: `run()` does not use the constructor’s stored `this.db` field for repository access. It uses `Mongo.table('migrations')`, and `Mongo` resolves its client from `Mongo._client || Model._client` plus its DB name from `Mongo._dbName || Model._dbName || "test"`. `MongoClient.connect()` is the call that wires those globals.   

> **Warning**
> A correct constructor argument is necessary, but it is not the full runtime contract. The base `run()` path still depends on the global `Mongo` facade being wired by `MongoClient.connect()`.  

### **3. Entry-Point Decision Table**

The source supports a few integration routes cleanly and a few only partially.

| Use case                                               | Recommended path                                                                                | Status      | Why                                                                                                  |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| Standalone deploy script                               | `new MongoClient(url)` → `await connect()` → `new Migrator(client)`                             | ✅ Best path | Matches the constructor shape and the global wiring model                                            |
| Provider-managed RawNode app                           | `const manager = app.resolve('mongo'); await manager.connect(); new Migrator(manager.client())` | ✅ Safe path | Reuses provider lifecycle but still passes the real client                                           |
| Container class binding                                | `app.resolve('Migrator')` then instantiate with a real client                                   | ✅ Safe path | Class binding matches the exported API                                                               |
| `app.resolve('mongo.migrator')` helper                 | Use only after patching                                                                         | ⚠️ Mismatch | Provider constructs `new Migrator(this.db())`, but `Migrator` immediately calls `client.db('test')`  |
| `app.resolve('mongo.schema')` as an instance-style API | Use caution                                                                                     | ⚠️ Mismatch | Provider constructs `new Schema(this.db())`, while the visible `Schema` API is static/class-oriented |

The provider helper mismatch is direct, not theoretical: `RawMongoManager.migrator()` passes `this.db()` into `new Migrator(...)`, while `Migrator` expects a client-like object and immediately calls `.db('test')` on it.  

#### **Canonical direct usage**

```js picker
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URL);
await client.connect();

const migrator = new Migrator(client);
await migrator.run();

await client.close();
```

#### **Canonical provider-safe usage**

```js picker
import { Migrator } from '#rawmongo';

const manager = app.resolve('mongo');
await manager.connect();

const migrator = new Migrator(manager.client());
await migrator.run();
```

> **Tip**
> Standardizing on “construct `Migrator` from a real `MongoClient`” removes almost all ambiguity around this module.

### **4. Non-Goals and Unsupported Expectations**

A large part of using `Migrator` safely is refusing to assume features the file does not implement. The following are **not** part of the shipped contract. 

| Assumption                              | Status                       | What the source actually does                        |
| --------------------------------------- | ---------------------------- | ---------------------------------------------------- |
| Built-in rollback orchestration         | ❌ Not provided               | `run()` never calls `down()`                         |
| Real migration batches                  | ❌ Not provided               | Each row is stored with `batch: 1`                   |
| Hash-based or checksum-based identity   | ❌ Not provided               | Filename alone determines applied state              |
| Recursive folder scanning               | ❌ Not provided               | Only one top-level directory is scanned              |
| Constructor/config options object       | ❌ Not provided               | No `options` object exists on `Migrator`             |
| Evented progress API                    | ❌ Not provided               | Logs go directly to `console.log`; no emitted events |
| Automatic repository bootstrap          | ❌ Not provided               | `ensureRepoExists()` is empty                        |
| Whole-run transaction management        | ❌ Not provided               | No session or transaction is started by `Migrator`   |
| Per-instance DB switching via `this.db` | ❌ Not how base `run()` works | Actual repo DB follows global `Mongo` state          |

One subtle point is worth calling out explicitly: the driver layer **does** support sessions and transaction helpers through `ClientSession`, but `migrator.js` never starts a session, never passes one into repository writes, and never injects one into migration classes. Transaction support exists in the stack; it is simply not integrated into `Migrator` itself.  

### **5. Final Production Sign-Off Checklist**

This is the shortest production checklist that still respects the actual source code.

| Check                            | Pass condition                                                                    | Why it matters                                             |
| -------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Connected client                 | `MongoClient.connect()` or provider `manager.connect()` / `ready()` completed     | This wires the global `Mongo` client and DB name           |
| Intended database                | Connection URL or explicit DB wiring matches the migration target                 | `run()` uses global `Mongo`, not `this.db`                 |
| Stable migration directory       | `migrationsPath` is correct, especially in monorepos                              | Wrong paths can create empty directories and look harmless |
| Filename discipline              | Top-level `.js`, lexically sortable, globally unique basenames                    | Ordering and identity both depend on the filename          |
| Repository hardening             | Unique index on `migration` added if duplicate protection matters                 | Shipped `ensureRepoExists()` does not do this              |
| Fail-fast authoring where needed | Critical indexes use direct collection/index calls when warnings are unacceptable | Avoid false-success states in migration bodies             |
| Single-runner discipline         | One migrator process per target DB at a time                                      | The shipped module does not implement locking              |
| Caller-owned shutdown            | Client is closed explicitly or provider teardown runs                             | `Migrator` does not manage connection shutdown             |

The checklist above is just a practical restatement of the code: base `run()` is serial, repo access flows through global `Mongo` state, repository bootstrap is empty by default, and the provider-managed path is safe only when it still hands `Migrator` a real client.   

### **6. Final Assessment**

Taken exactly as written, `Migrator` is a small deployment primitive, not a full migration framework. Its strengths are clarity and predictability: one exported class, one meaningful entry point, one folder scan, one pending-file diff, and one serial “import → instantiate → up → record” loop. Its weaknesses are equally deliberate: no rollback orchestration, no repository hardening by default, no batch system, and no abstraction over the global `Mongo` wiring path.   

For most teams, the cleanest long-term posture is simple:

* import `Migrator` from RawMongo’s root export surface,
* construct it from a real connected `MongoClient`,
* treat migration filenames as immutable release artifacts,
* keep `migrationsPath` explicit when the project layout is non-default,
* and patch provider helper bindings only where they do not match the actual constructor contracts.   

That is the complete, source-accurate contract of RawMongo’s shipped `migrator.js`.



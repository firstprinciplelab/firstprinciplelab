# **RawMongo — Schema / `schema.js` Documentation**

## **CHAPTER 15 — Behavioral Invariants, Regression Tests, and Safe Refactors**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter defines the parts of `schema.js` that should be treated as the module’s **behavioral contract**. It is written for maintainers, reviewers, and release engineers. `Schema` is publicly re-exported from RawMongo’s root entrypoint, but its runtime work is delegated through `Mongo`, `Collection`, and `Db`. That makes the module easy to read and easy to break accidentally with “small” refactors.  

# **1. The Public Contract That Should Not Drift Accidentally**

The current public surface is intentionally tiny.

| Contract item           | Current behavior                        | Why it matters                                              |
| ----------------------- | --------------------------------------- | ----------------------------------------------------------- |
| Public export           | `Schema` is a named root export         | Users are expected to import it from the package entrypoint |
| Public methods          | `create()`, `table()`, `drop()` only    | Anything else is internal machinery                         |
| `create()` vs `table()` | Same runtime flow                       | Their difference is semantic, not algorithmic               |
| `drop()`                | Direct drop with one ignored error case | Rollback behavior is intentionally narrow                   |
| Callback object         | Internal `Blueprint` instance           | The callback is not a raw `Collection`                      |

The source proves that `Schema` is exported from `index.js`, and that `create()`, `table()`, and `drop()` are the only public methods defined in `schema.js`. It also proves that `create()` and `table()` each instantiate a `Blueprint`, invoke the callback if present, and then call `await blueprint.build()`. `drop()` instead delegates directly to `Mongo.collection(collectionName).drop()` and only suppresses errors whose message includes `"ns not found"`.  

> **Warning**
> Changing any of those behaviors is not a harmless cleanup. It changes the public contract.

---

# **2. Definition-Time Invariants Inside the Callback**

The callback contract is small enough to test precisely.

| Invariant                    | Current rule                             | Visible effect                                       |
| ---------------------------- | ---------------------------------------- | ---------------------------------------------------- |
| `index('email')`             | Normalizes to `{ email: 1 }`             | Single-string fields always become ascending indexes |
| `index(objectSpec, options)` | Uses the object as-is                    | Compound and descending keys must use object form    |
| `unique(columns)`            | Calls `index(columns, { unique: true })` | No extra helper-level options are supported          |
| `string(column)`             | Returns a plain helper object            | Only `.index()` and `.unique()` are exposed          |
| `index()` return value       | Returns `this`                           | Chaining continues on the `Blueprint`                |
| Stored definitions           | Pushed into `this.indexes`               | Declaration order is preserved                       |
| Callback timing              | Invoked synchronously, not awaited       | `async` callbacks are outside the intended contract  |

`Blueprint.index()` normalizes only string input; otherwise it pushes `{ key, options }` directly into `this.indexes` and returns `this`. `unique()` is a thin wrapper over `index(..., { unique: true })`. `string()` returns a plain object literal that delegates back into `index()` and `unique()`, which is why chaining works but also why `string()` is not a field-definition system. 

> **Note**
> Because object-form keys and option objects are pushed directly into `this.indexes`, the current implementation stores references rather than deep clones.

---

# **3. Execution-Time Invariants**

The most important behavior of `schema.js` is not what it declares, but how it executes.

| Invariant             | Current rule                                              | Operational consequence                        |
| --------------------- | --------------------------------------------------------- | ---------------------------------------------- |
| Empty build           | `build()` returns immediately when `indexes.length === 0` | Empty `create()` / `table()` calls are no-ops  |
| Collection resolution | Happens through `Mongo.collection(this.collectionName)`   | `Schema` depends on shared RawMongo state      |
| Index execution model | One awaited `createIndex(...)` call per queued definition | This is sequential, not multi-index batching   |
| Success visibility    | `console.log(...)` per successful index                   | Lightweight built-in observability             |
| Failure visibility    | `console.warn(...)` per failed index                      | Failures are visible but non-fatal to the loop |
| Failure policy        | Warn and continue                                         | Partial success is possible                    |
| Return shape          | Public methods resolve `void`                             | No index metadata is returned                  |

The source does **not** show a batched `createIndexes([...])` call inside `Blueprint.build()`. Instead it loops over `this.indexes` and awaits `col.createIndex(idx.key, idx.options)` one at a time, logging success and warning on failure before moving on. 

That lower call path matters. `Collection.createIndex()` delegates to `Db.createIndex()`, which in turn wraps the request into `Db.createIndexes(collectionName, [{ key: indexSpec, ...options }])`. `Db.createIndexes()` generates an index name from `spec.key` when `name` is absent.  

> **Warning**
> The comment in `schema.js` says indexes are applied “in batch,” but the executable behavior is a sequential loop.

---

# **4. Integration Invariants Below `Schema`**

`Schema` is thin because it expects the rest of RawMongo to provide targeting, collection handles, and command execution.

## **4.1 Target resolution**

| Layer                             | Current rule                                              | Meaning for `Schema`                                    |               |   |                |                                    |         |                         |
| --------------------------------- | --------------------------------------------------------- | ------------------------------------------------------- | ------------- | - | -------------- | ---------------------------------- | ------- | ----------------------- |
| `Mongo.collection(name, options)` | Returns `new Mongo(name, options)`                        | `Schema` never talks to `Db` directly                   |               |   |                |                                    |         |                         |
| `Mongo` client resolution         | `options.client                                           |                                                         | Mongo._client |   | Model._client` | Shared global client state is used |         |                         |
| `Mongo` DB resolution             | `options.dbName                                           |                                                         | Mongo._dbName |   | Model._dbName  |                                    | "test"` | DB fallback is `"test"` |
| `MongoClient.connect()` wiring    | Calls `Model.setClient(this)` and `Mongo.setClient(this)` | Connect-time bootstrapping enables later `Schema` calls |               |   |                |                                    |         |                         |
| Default DB on connect             | URI path or `"test"`                                      | `Schema` inherits the URL DB unless overridden globally |               |   |                |                                    |         |                         |

The current `Mongo` constructor throws `Mongo: Client not connected. Call Mongo.setClient(client) first.` when no client can be resolved, and `MongoClient.connect()` is the path that usually fills in `Mongo._client` and the default DB name.  

## **4.2 What `Schema.create()` does not do**

`Db.createCollection(name, options = {})` exists in the driver, but `Schema.create()` never calls it. The current behavior of `Schema.create()` is therefore “declare indexes, then build,” not “always create the collection explicitly first.”  

## **4.3 Generated names happen below `Schema`**

When no `name` is supplied, `Db.createIndexes()` derives one from the key spec using the key-direction pairs. That behavior belongs to the driver layer, not to `schema.js`, but `Schema` depends on it whenever the user omits `name`. 

---

# **5. Migrator-Facing Invariants**

`Schema` is commonly used through `Migrator`, so changes in `schema.js` can affect migration bookkeeping.

| Invariant           | Current rule                                    | Why it matters                                                         |
| ------------------- | ----------------------------------------------- | ---------------------------------------------------------------------- |
| Migration discovery | Reads `.js` files in `./database/migrations`    | File naming and ordering are operationally meaningful                  |
| Execution order     | Alphabetical sort                               | Timestamped filenames become the ordering mechanism                    |
| Instantiation       | Dynamic import, then `new module.default()`     | Migration files are executable code, not metadata                      |
| Execution method    | Calls `await instance.up()`                     | `up()` is the contract `Migrator.run()` relies on                      |
| Recording point     | Records the migration **after** `up()` resolves | Partial success inside `Schema` can still lead to a recorded migration |
| Rollback path       | Not implemented in `run()`                      | `down()` may exist, but `run()` does not call it                       |

The runner logs pending migrations, imports each file, calls `await instance.up()`, and only then inserts a record into the `migrations` collection. That means `Schema.build()`’s warn-and-continue behavior can matter directly to migration correctness. 

> **Warning**
> A migration being recorded is not proof that every index declared inside it was created successfully.

---

# **6. Contract Test Matrix**

These are the tests that should pass before treating a `schema.js` refactor as behavior-preserving.

| Test name                      | What it verifies                                                    | Priority |
| ------------------------------ | ------------------------------------------------------------------- | -------- |
| Root export exists             | `Schema` remains publicly available from `index.js`                 | High     |
| `create()` / `table()` parity  | Both methods still share the same execution model                   | High     |
| Empty callback is a no-op      | No collection resolution happens when no indexes were queued        | High     |
| String key normalization       | `index('email')` still becomes `{ email: 1 }`                       | High     |
| `unique()` wrapper             | Still maps to `{ unique: true }`                                    | High     |
| `string()` helper chaining     | `.string(...).index()` and `.string(...).unique()` still work       | High     |
| Per-index continue on failure  | One failed index does not stop later queued ones                    | High     |
| `drop()` swallow rule          | Only `"ns not found"` is ignored                                    | High     |
| Name generation below `Schema` | Missing names are still generated by `Db.createIndexes()`           | Medium   |
| Connect-time ORM wiring        | `MongoClient.connect()` still sets the shared client and default DB | Medium   |
| Migrator record point          | Recording still happens after `up()` resolves                       | Medium   |

---

# **7. Copy/Paste Regression Tests**

## **7.1 Definition helpers and normalization**

```js
import assert from 'node:assert/strict';
import { Schema, Mongo } from './index.js';

const originalCollection = Mongo.collection;
const seen = [];

Mongo.collection = () => ({
  createIndex: async (key, options) => {
    seen.push({ key, options });
  }
});

try {
  await Schema.table('users', (table) => {
    table.index('email');
    table.unique('username');
    table.string('role').index().string('handle').unique();
  });

  assert.deepStrictEqual(seen, [
    { key: { email: 1 }, options: {} },
    { key: { username: 1 }, options: { unique: true } },
    { key: { role: 1 }, options: {} },
    { key: { handle: 1 }, options: { unique: true } }
  ]);
} finally {
  Mongo.collection = originalCollection;
}
```

### **What this test protects**

It protects string normalization, `unique()` semantics, `string()` chaining, and the fact that `index()` returns the underlying `Blueprint`.

---

## **7.2 Empty schema calls must stay side-effect free**

```js
import assert from 'node:assert/strict';
import { Schema, Mongo } from './index.js';

const originalCollection = Mongo.collection;
let touched = false;

Mongo.collection = () => {
  touched = true;
  return { createIndex: async () => {} };
};

try {
  await Schema.create('users', () => {});
  assert.equal(touched, false);
} finally {
  Mongo.collection = originalCollection;
}
```

### **What this test protects**

It protects the current `build()` short-circuit when `indexes.length === 0`.

---

## **7.3 Failure must warn and continue**

```js
import assert from 'node:assert/strict';
import { Schema, Mongo } from './index.js';

const originalCollection = Mongo.collection;
const originalLog = console.log;
const originalWarn = console.warn;

let calls = 0;
const logs = [];
const warns = [];

Mongo.collection = () => ({
  createIndex: async () => {
    calls += 1;
    if (calls === 1) throw new Error('boom');
  }
});

console.log = (...args) => logs.push(args.join(' '));
console.warn = (...args) => warns.push(args.join(' '));

try {
  await Schema.table('users', (table) => {
    table.index('a');
    table.index('b');
  });

  assert.equal(calls, 2);
  assert.equal(warns.length, 1);
  assert.equal(logs.length, 1);
} finally {
  Mongo.collection = originalCollection;
  console.log = originalLog;
  console.warn = originalWarn;
}
```

### **What this test protects**

It protects the current best-effort failure policy of `Blueprint.build()`.

---

## **7.4 `drop()` must ignore only missing namespaces**

```js
import assert from 'node:assert/strict';
import { Schema, Mongo } from './index.js';

const originalCollection = Mongo.collection;

try {
  Mongo.collection = () => ({
    drop: async () => {
      throw new Error('ns not found');
    }
  });

  await Schema.drop('users');

  Mongo.collection = () => ({
    drop: async () => {
      throw new Error('permission denied');
    }
  });

  await assert.rejects(
    () => Schema.drop('users'),
    /permission denied/
  );
} finally {
  Mongo.collection = originalCollection;
}
```

### **What this test protects**

It protects the narrow rollback-friendly behavior of `Schema.drop()`.

---

## **7.5 Generated names belong to the driver layer**

```js
import assert from 'node:assert/strict';
import { Db } from './index.js';

const seen = [];

const fakeClient = {
  executeCommand: async (dbName, cmd) => {
    seen.push({ dbName, cmd });
    return { ok: 1, cursor: { firstBatch: [] } };
  }
};

const db = new Db(fakeClient, 'app');

await db.createIndexes('users', [
  { key: { email: 1 } },
  { key: { tenant_id: 1, created_at: -1 } }
]);

assert.equal(seen[0].cmd.indexes[0].name, 'email_1');
assert.equal(seen[0].cmd.indexes[1].name, 'tenant_id_1_created_at_-1');
```

### **What this test protects**

It protects the lower-layer name-generation behavior that `Schema` currently relies on.

---

# **8. Safe Refactors vs Breaking Refactors**

Some edits are low-risk. Others change the contract immediately.

| Proposed change                                           | Safe as an internal cleanup? | Why                                                                 |
| --------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------- |
| Rename local variables inside `build()`                   | Usually yes                  | No contract change if behavior stays identical                      |
| Reformat logs without changing when they occur            | Usually yes                  | Observability stays functionally equivalent                         |
| Replace `string()` helper object with a real `Proxy`      | No                           | Changes helper shape and possibly debugging/inspection behavior     |
| Make `create()` call `createCollection()` first           | No                           | Empty `create()` calls would stop being no-ops                      |
| Await the callback                                        | No                           | `async` callbacks would begin working differently                   |
| Batch queued indexes into one `createIndexes([...])` call | No                           | Changes ordering, logging, and partial-failure behavior             |
| Throw on first failed index                               | No                           | Converts best-effort builds into fail-fast builds                   |
| Deep-clone keys/options before queueing                   | No                           | Removes the current by-reference behavior                           |
| Ignore more drop errors than `"ns not found"`             | No                           | Broadens rollback behavior beyond current contract                  |
| Add per-call `dbName` / `client` to `Schema` methods      | No                           | Expands the public API and changes current global-state assumptions |

> **Tip**
> If a refactor changes when database I/O begins, whether one failed index aborts the whole call, or how the target DB/client is selected, treat it as a contract change.

---

# **9. Release Review Checklist for `schema.js`**

Before shipping a change to this module, the reviewer should be able to answer **yes** to each item below.

| Review question                                                                                   | Yes means...                                             |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Is `Schema` still exported from the root entrypoint?                                              | Existing imports remain valid                            |
| Do `create()` and `table()` still share the same algorithm?                                       | No accidental semantic drift                             |
| Does `build()` still short-circuit on an empty queue?                                             | Empty schema calls remain safe no-ops                    |
| Are string keys still normalized to ascending single-field specs?                                 | Existing migration shorthand still works                 |
| Does `unique()` still mean `{ unique: true }` only?                                               | Helper semantics are preserved                           |
| Does `string(...).index()/unique()` still behave like shorthand only?                             | No accidental field-definition semantics were introduced |
| Does one failed index still allow later queued indexes to run?                                    | Best-effort behavior remains stable                      |
| Does `drop()` still ignore only `"ns not found"`?                                                 | Rollback behavior is unchanged                           |
| Does `Schema.create()` still avoid explicit `createCollection()` calls?                           | Collection-creation semantics stay stable                |
| Do integration tests still confirm root export, global target resolution, and migration ordering? | The surrounding stack contract still matches `schema.js` |

---

# **10. Final Guidance**

The best way to maintain `schema.js` safely is to think in terms of **contract preservation**, not file size. The file is small, but it sits on public exports, global client/DB resolution, migration execution order, and driver-layer name generation. The correct maintainer posture is:

* treat `Schema` as a thin public facade
* treat `Blueprint` as internal but behaviorally important
* preserve execution order and failure policy unless you intend a breaking change
* write tests around the current contract before attempting “cleanup” refactors

That approach keeps `schema.js` honest to what the source actually does today.      

Reply: “Begin Chapter 16” to continue.

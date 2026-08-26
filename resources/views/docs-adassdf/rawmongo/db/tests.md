---
title: Contract Tests
description: CHAPTER 9 — Contract Tests, Comment/Code Divergences, and Upgrade-Safe Expectations
section: rawmongo-db
docPath: 1.x/rawmongo/db
category: Contract Tests
tags: [rawmongo, db, database]
---
*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is for maintainers and production users who want to lock `Db` behavior down with source-proven tests. The earlier chapters described the API. This chapter shows which behaviors are safe to depend on, which are only current implementation details, and where executable code already diverges from nearby comments. For this module, that distinction matters because several surprising behaviors are visible only in code paths, not in doc comments.

### **1. Why This Chapter Exists**

`Db` is small, but it sits at a high-leverage boundary:

* `MongoClient` creates it
* `Collection` depends on it for wrappers and index proxies
* `Admin` is returned from it
* `AggregationCursor` and `ChangeStream` are created from it
* `Mongo` resolves back into it

That makes `Db` a good place for contract tests. A small behavior change here can alter collection access, command routing, lazy execution, watch semantics, and admin behavior all at once.

> Note
> The examples in this chapter are intentionally written as small unit-style tests using fake clients. They verify `Db` behavior without needing a live MongoDB server.

### **2. Executable Code vs Nearby Comments**

The project rule for this codebase is correct: prefer executable code over comments when they differ. In `Db` and its direct integration points, there are several places where the code is more trustworthy than nearby commentary.

#### **2.1 Divergence matrix**

| Area                         | Comment or implied meaning                                                 | Executable behavior                                                                     | Treat as public reality?         |                             |       |
| ---------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------- | --------------------------- | ----- |
| `Db.command()`               | Comment says default read/write concerns are injected                      | The method only calls `client.executeCommand(this.databaseName, command, options)`      | ✅ Yes                            |                             |       |
| `Db.admin()`                 | One nearby doc block says “Return a Db instance for the 'admin' database.” | The method returns `new Admin(this)`                                                    | ✅ Yes                            |                             |       |
| `ChangeStream` DB watch path | Comments discuss `$cmd` and possible alternatives                          | The actual cursor namespace used is `"<db>.1"`                                          | ⚠️ Current implementation detail |                             |       |
| `Admin.validateCollection()` | Comment discusses ambiguity about admin-vs-parent-db routing               | The implementation executes against `this.db.databaseName`, not forced `admin`          | ✅ Yes                            |                             |       |
| `Db.stats()`                 | Signature suggests general options object                                  | Only `options.scale` is used, and `                                                     |                                  | 1`forces falsy values to`1` | ✅ Yes |
| `Db.getSiblingDB(name)`      | Easy to assume current `Db` options carry across                           | It delegates to `client.db(name)`, so current constructor-time `Db` options are dropped | ✅ Yes                            |                             |       |

#### **2.2 Practical rule**

When comments and code disagree:

1. trust the executable path
2. write a contract test for the visible behavior
3. avoid coding against speculative intent

### **3. Cross-Module Contracts That `Db` Exposes**

These are the most important integration contracts around `Db`.

| Boundary                  | Source-proven behavior                                                                                      | Why it matters                                                            |
| ------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `MongoClient -> Db`       | `client.db(name)` returns `new Db(this, name)` with no second options argument                              | Constructor-time `Db` options are not forwarded by `MongoClient.db()`     |
| `Db -> Collection`        | `db.collection(name, options)` returns `new Collection(this, name, options)`                                | Wrapper construction is local and uncached                                |
| `Db -> Admin`             | `db.admin()` returns `new Admin(this)`                                                                      | Admin access is a helper object, not a db switch                          |
| `Db -> ChangeStream`      | `db.watch()` returns `new ChangeStream(this, pipeline, options)`                                            | Watch creation is lazy                                                    |
| `Db -> AggregationCursor` | `db.aggregate()` returns `new AggregationCursor(client, "<db>.1", pipeline, { ...options, aggregate: 1 })`  | Database aggregation is lazy and forced to `aggregate: 1`                 |
| `Collection -> Db`        | Collection index helpers proxy into `Db` index helpers                                                      | `Db` index semantics propagate upward into `Collection`                   |
| `Admin -> Db`             | `admin.command(...)` always targets `admin`, but `admin.validateCollection(...)` targets the parent db name | `db.admin()` has one important db-scoped exception in the adjacent module |
| `Mongo -> Db`             | `Mongo.db(name)` resolves to `client.db(name)` after client wiring                                          | Higher-level APIs still land back on real `Db` objects                    |

### **4. Contract Tests You Can Keep in Your Suite**

All tests below are based on the current executable source. They are useful both as documentation and as regression locks.

#### **4.1 `admin()` returns `Admin`, not `Db`**

```js picker
import assert from 'node:assert/strict';
import { Db } from '#rawmongo';

const fakeClient = {
  db(name) {
    return new Db(this, name);
  },
  async executeCommand() {
    return { ok: 1 };
  }
};

const db = new Db(fakeClient, 'app');
const admin = db.admin();

assert.equal(admin.constructor.name, 'Admin');
assert.notEqual(admin.constructor.name, 'Db');
```

This is the behavior downstream code should depend on.

---

#### **4.2 `getSiblingDB()` does not preserve constructor-time `Db` options**

```js picker
import assert from 'node:assert/strict';
import { Db } from '#rawmongo';

const fakeClient = {
  db(name) {
    return new Db(this, name);
  },
  async executeCommand() {
    return { ok: 1 };
  }
};

const source = new Db(fakeClient, 'app', { readPreference: 'secondary' });
const sibling = source.getSiblingDB('audit');

assert.equal(source.readPreference, 'secondary');
assert.equal(sibling.readPreference, 'primary');
assert.equal(sibling.getName(), 'audit');
```

This test proves that `getSiblingDB()` delegates to `client.db(name)` and drops the current instance’s constructor-time settings.

---

#### **4.3 `command()` forwards execution options separately**

```js picker
import assert from 'node:assert/strict';
import { Db } from '#rawmongo';

const calls = [];

const fakeClient = {
  db(name) {
    return new Db(this, name);
  },
  async executeCommand(dbName, command, options = {}) {
    calls.push({ dbName, command, options });
    return { ok: 1 };
  }
};

const db = new Db(fakeClient, 'app');
const fakeSession = { id: 's1' };

await db.command({ ping: 1 }, { session: fakeSession });

assert.deepEqual(calls[0], {
  dbName: 'app',
  command: { ping: 1 },
  options: { session: fakeSession }
});
```

This is the safest execution path when `session` or other execution options matter.

---

#### **4.4 Convenience helpers merge options into the command document**

```js picker
import assert from 'node:assert/strict';
import { Db } from '#rawmongo';

const calls = [];

const fakeClient = {
  db(name) {
    return new Db(this, name);
  },
  async executeCommand(dbName, command, options = {}) {
    calls.push({ dbName, command, options });
    return { ok: 1 };
  }
};

const db = new Db(fakeClient, 'app');
const fakeSession = { id: 's1' };

await db.createCollection('events', { session: fakeSession });

assert.equal(calls[0].dbName, 'app');
assert.deepEqual(calls[0].command, {
  create: 'events',
  session: fakeSession
});
assert.deepEqual(calls[0].options, {});
```

This is the behavior to expect from many `Db` convenience methods.

> Warning
> This test demonstrates why `db.createCollection('events', { session })` is not equivalent to `db.command({ create: 'events' }, { session })`.

---

#### **4.5 `stats()` only uses `scale`, and falsy scale becomes `1`**

```js picker
import assert from 'node:assert/strict';
import { Db } from '#rawmongo';

const calls = [];

const fakeClient = {
  db(name) {
    return new Db(this, name);
  },
  async executeCommand(dbName, command, options = {}) {
    calls.push({ dbName, command, options });
    return { ok: 1 };
  }
};

const db = new Db(fakeClient, 'app');

await db.stats({ scale: 0, session: { id: 'ignored' } });

assert.deepEqual(calls[0], {
  dbName: 'app',
  command: { dbStats: 1, scale: 1 },
  options: {}
});
```

This locks in the current implementation exactly.

---

#### **4.6 `createIndexes()` mutates original spec objects when `name` is missing**

```js picker
import assert from 'node:assert/strict';
import { Db } from '#rawmongo';

const fakeClient = {
  db(name) {
    return new Db(this, name);
  },
  async executeCommand() {
    return { ok: 1 };
  }
};

const db = new Db(fakeClient, 'app');

const specs = [
  { key: { email: 1 } },
  { key: { createdAt: -1 }, name: 'createdAt_desc' }
];

await db.createIndexes('users', specs);

assert.equal(specs[0].name, 'email_1');
assert.equal(specs[1].name, 'createdAt_desc');
```

This mutation is caller-visible and worth protecting with a test if other code depends on it.

---

#### **4.7 `getCollectionInfos(filter, options)` lets `options.filter` override the `filter` argument**

```js picker
import assert from 'node:assert/strict';
import { Db } from '#rawmongo';

const calls = [];

const fakeClient = {
  db(name) {
    return new Db(this, name);
  },
  async executeCommand(dbName, command, options = {}) {
    calls.push({ dbName, command, options });
    return { ok: 1, cursor: { firstBatch: [] } };
  }
};

const db = new Db(fakeClient, 'app');

await db.getCollectionInfos(
  { name: 'users' },
  { filter: { name: 'overridden' }, nameOnly: true }
);

assert.deepEqual(calls[0].command, {
  listCollections: 1,
  filter: { name: 'overridden' },
  nameOnly: true
});
```

This is a direct consequence of object spread order.

---

#### **4.8 `aggregate()` is lazy and forces database-scoped `aggregate: 1`**

```js picker
import assert from 'node:assert/strict';
import { Db } from '#rawmongo';

const calls = [];

const fakeClient = {
  db(name) {
    return new Db(this, name);
  },
  async executeCommand(dbName, command, options = {}) {
    calls.push({ dbName, command, options });
    return {
      ok: 1,
      cursor: {
        id: 0,
        firstBatch: []
      }
    };
  }
};

const db = new Db(fakeClient, 'app');

const cursor = db.aggregate([{ $currentOp: {} }], { batchSize: 25 });

assert.equal(calls.length, 0);

await cursor.toArray();

assert.equal(calls.length, 1);
assert.equal(calls[0].dbName, 'app');
assert.equal(calls[0].command.aggregate, 1);
assert.deepEqual(calls[0].command.pipeline, [{ $currentOp: {} }]);
```

This test verifies both laziness and the database-scoped command shape.

---

#### **4.9 `watch()` is lazy and prepends `$changeStream`**

```js picker
import assert from 'node:assert/strict';
import { Db } from '#rawmongo';

const calls = [];

const fakeClient = {
  db(name) {
    return new Db(this, name);
  },
  async executeCommand(dbName, command, options = {}) {
    calls.push({ dbName, command, options });
    return {
      ok: 1,
      cursor: {
        id: 0,
        firstBatch: []
      }
    };
  }
};

const db = new Db(fakeClient, 'app');
const stream = db.watch([{ $match: { operationType: 'insert' } }]);

assert.equal(stream.cursor, null);
assert.equal(calls.length, 0);

const hasNext = await stream.hasNext();

assert.equal(hasNext, false);
assert.equal(calls.length, 1);
assert.equal(calls[0].dbName, 'app');
assert.equal(calls[0].command.aggregate, 1);
assert.deepEqual(calls[0].command.pipeline[0], {
  $changeStream: { fullDocument: 'default' }
});
assert.deepEqual(calls[0].command.pipeline[1], {
  $match: { operationType: 'insert' }
});
```

This test proves the lazy start and pipeline rewriting behavior.

---

#### **4.10 `db.admin().validateCollection()` runs on the parent database, not forced `admin`**

```js picker
import assert from 'node:assert/strict';
import { Db } from '#rawmongo';

const calls = [];

const fakeClient = {
  db(name) {
    return new Db(this, name);
  },
  async executeCommand(dbName, command, options = {}) {
    calls.push({ dbName, command, options });
    return { ok: 1 };
  }
};

const db = new Db(fakeClient, 'app');
const admin = db.admin();

await admin.validateCollection('users');

assert.equal(calls[0].dbName, 'app');
assert.deepEqual(calls[0].command, { validate: 'users' });
```

This test is important because it differs from the general rule that `Admin.command()` targets `admin`.

---

#### **4.11 Collection index helpers are true proxies to `Db` index helpers**

```js picker
import assert from 'node:assert/strict';
import { Db } from '#rawmongo';

const fakeClient = {
  db(name) {
    return new Db(this, name);
  },
  async executeCommand() {
    return { ok: 1 };
  }
};

const db = new Db(fakeClient, 'app');
const users = db.collection('users');

let received = null;
db.createIndex = async (...args) => {
  received = args;
  return { ok: 1 };
};

await users.createIndex({ email: 1 }, { name: 'email_1' });

assert.deepEqual(received, [
  'users',
  { email: 1 },
  { name: 'email_1' }
]);
```

This confirms that collection-level index behavior inherits `Db` semantics.

### **5. What Downstream Code Can Safely Depend On**

#### **5.1 Stable, source-proven public behavior**

| Safe to depend on                                                         | Why                                    |
| ------------------------------------------------------------------------- | -------------------------------------- |
| `db.admin()` returns `Admin`                                              | Direct constructor call in `db.js`     |
| `db.getSiblingDB(name)` returns a fresh `Db` through `client.db(name)`    | Direct delegation in `db.js`           |
| `db.command()` forwards execution options separately                      | Direct call signature in `db.js`       |
| `db.collection(name)` performs no I/O                                     | Only local wrapper construction        |
| `db.aggregate()` and `db.watch()` are lazy                                | They only construct wrappers initially |
| `createIndexes()` mutates missing `name` fields onto original specs       | In-place write inside `db.js`          |
| `getCollectionInfos()` returns raw `firstBatch`                           | Direct return path in `db.js`          |
| `collections()` returns `Collection` wrappers built from `info.name` only | Direct map logic in `db.js`            |

#### **5.2 Publicly observable but better treated as implementation details**

| Current behavior                                                           | Why to be careful                                           |
| -------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Database aggregation namespace ends in `.1`                                | This is plumbing, not a user-facing contract                |
| DB watch also uses `.1` internally                                         | Same reason                                                 |
| `stats({ scale: 0 })` becomes `scale: 1`                                   | Observable now, but it is an implementation shortcut        |
| `options.filter` overrides the `filter` argument in `getCollectionInfos()` | Observable object spread order, but fragile to refactors    |
| `cursor.isClosed` shadows `cursor.isClosed()` in `AggregationCursor`       | Real today, but best treated as an implementation bug/quirk |

### **6. Upgrade-Safe Checklist for Maintainers**

When changing `db.js`, `admin.js`, `change_stream.js`, or `cursor.js`, these are the highest-value assertions to keep green.

| Keep verifying that…                                                                         | Because a change would affect…                                              |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `admin()` still returns `Admin`, not `Db`                                                    | All admin call sites                                                        |
| `command()` still forwards execution options separately                                      | Sessions and transaction propagation                                        |
| convenience helpers do not silently change option-routing semantics                          | Application correctness around `session`, `readConcern`, and similar fields |
| `createIndexes()` mutation behavior is either preserved or explicitly changed and documented | Callers that reuse spec arrays                                              |
| `collections()` still discards metadata and returns wrappers                                 | Code that expects wrapper objects                                           |
| `getCollectionInfos()` still returns raw metadata objects                                    | Introspection tooling                                                       |
| `aggregate()` and `watch()` remain lazy                                                      | Startup behavior and error timing                                           |
| `db.admin().validateCollection()` target database stays intentional                          | Admin integration correctness                                               |
| `Mongo.db(name)` continues to resolve back to `client.db(name)`                              | Higher-level ORM/driver interoperability                                    |

#### **6.1 Most likely breaking changes if `Db` is refactored**

| Refactor                                                        | Likely downstream break                                                |
| --------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Adding automatic read/write concern injection to `Db.command()` | Command-shape tests and behavior assumptions change                    |
| Making `getSiblingDB()` preserve constructor options            | Existing code that expects default `'primary'` on siblings changes     |
| Making convenience helpers pass execution options separately    | Session-sensitive tests and behavior change                            |
| Removing index-spec mutation in `createIndexes()`               | Callers that rely on generated `name` fields on original objects break |
| Changing database aggregate/watch namespace handling            | Cursor initialization internals and debug assumptions change           |

### **7. Final Operational Guidance**

For `Db`, the safest production posture is simple:

* depend on wrapper factories being local and cheap
* use `command()` or `executeDbAdminCommand()` when execution semantics matter
* treat helper `options` objects carefully because many are merged into command documents
* write small unit tests around the behaviors you actually depend on
* trust code over comments when they diverge

That approach matches the current source exactly and gives you the most upgrade-safe usage of this module.
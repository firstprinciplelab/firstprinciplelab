---
title: Testing Strategy
description: CHAPTER 9 — Testing Strategy, CI Gates & Release Runbooks
section: rawmongo-migrator
docPath: 1.x/rawmongo/migrator
category: Testing Strategy
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Migrator` is small, but it is not self-validating. The shipped class scans a top-level migration folder for `.js` files, computes pending state from filenames already stored in the `migrations` collection, executes each pending file serially, and only then inserts a repository row with `migration`, `batch: 1`, and `ran_at`. Because `run()` itself uses the globally wired `Mongo` facade rather than the instance’s stored `db` field, a migration test suite has to verify both the actual database effects and the runtime wiring, not just that `run()` returned without throwing.   

### **1. Why Migration Tests Need to Be Stricter Than Ordinary Unit Tests**

A normal unit test can often stop at “the method returned successfully.” `Migrator` needs stronger checks.

That is because the module’s success criteria are split across two places:

1. the migration file’s `up()` method, and
2. the repository insert that happens afterward. 

There is a second complication too: many migration files will use `Schema.create()` or `Schema.table()`, but `Schema.create()` does not explicitly call `createCollection()`, `Blueprint.build()` returns immediately when no indexes were defined, and index-creation failures are logged with `console.warn(...)` rather than rethrown. So a repository row by itself does **not** prove that the intended collection or index actually exists. 

> **Warning**
> A migration can be recorded as applied even when a critical index is missing, if the migration used `Schema` and the index failure was downgraded to a warning. 

### **2. The Minimum CI Contract**

A production-quality migration pipeline should prove all of the following before a release is accepted.

| Gate            | What to verify                                                                            | Why it matters                                                                       |
| --------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Wiring gate     | `await client.connect()` ran before `migrator.run()`                                      | `connect()` auto-wires `Model` and `Mongo`, and `run()` depends on that shared state |
| Discovery gate  | The expected folder is scanned and contains only intended top-level `.js` migration files | `run()` filters only `.js` and sorts lexically                                       |
| Repository gate | Expected rows were written to `migrations`                                                | Pending detection is filename-based                                                  |
| Effect gate     | Expected collections and indexes actually exist                                           | A repository row alone is not enough                                                 |
| No-op gate      | A second run prints `Nothing to migrate.`                                                 | This is the simplest proof that repository state and file state agree                |
| Failure gate    | A broken migration rejects, is not recorded, and later files do not run                   | The runner is serial and stop-on-first-error                                         |
| Isolation gate  | A disposable database can be dropped and rebuilt from the migration set                   | This is the safest end-to-end bootstrap test                                         |

The table above follows directly from the shipped code: `MongoClient.connect()` sets the shared client and default DB name, `run()` reads previously run names through `Mongo.table('migrations').pluck('migration')`, scans the migration folder with `readdirSync(...).filter(...).sort()`, and records success only after `await instance.up()` completes.   

### **3. Disposable-Database Smoke Test**

This is the baseline test every RawMongo project using `Migrator` should have.

```js picker
import assert from 'node:assert/strict';
import path from 'node:path';
import { MongoClient, Migrator, Mongo } from '#rawmongo';

async function captureConsole(fn) {
  const lines = [];
  const log = console.log;
  const warn = console.warn;

  console.log = (...args) => lines.push(args.map(String).join(' '));
  console.warn = (...args) => lines.push(args.map(String).join(' '));

  try {
    await fn();
    return lines;
  } finally {
    console.log = log;
    console.warn = warn;
  }
}

const client = new MongoClient('mongodb://127.0.0.1:27017/rawmongo_migrator_ci');
await client.connect();

try {
  await client.db().dropDatabase();

  const migrator = new Migrator(client);
  migrator.migrationsPath = path.resolve('./database/migrations');

  const firstRunLogs = await captureConsole(() => migrator.run());

  const repoRows = await Mongo.table('migrations')
    .orderBy('migration', 'asc')
    .get();

  assert(repoRows.length > 0, 'expected at least one recorded migration');
  assert(repoRows.every((row) => typeof row.migration === 'string'));
  assert(repoRows.every((row) => row.batch === 1));
  assert(repoRows.every((row) => row.ran_at), 'expected ran_at on every row');
  assert(firstRunLogs.some((line) => line.includes('Migrating:')));

  const secondRunLogs = await captureConsole(() => migrator.run());
  assert(
    secondRunLogs.some((line) => line.includes('Nothing to migrate.')),
    'expected second run to be a no-op'
  );

  console.log('Migrator smoke test passed.');
} finally {
  await client.close();
}
```

This test is valuable because it exercises the real contract, not a mocked one:

* `dropDatabase()` resets the test DB cleanly,
* `connect()` wires the shared `Mongo` state used by `run()`,
* `run()` must discover files, execute them, and insert repository rows,
* the second pass must compute an empty `pending` list and print `Nothing to migrate.`   

> **Tip**
> The second-run no-op check is the single highest-value regression test for this module. It proves that the repository row format and pending-file diff still line up with the migration folder. 

### **4. Assert Real Database State, Not Just Repository Rows**

After the first run, verify what the migration was supposed to change.

#### **4.1 Collection existence assertion**

The driver `Db` API exposes `collections()`, which returns `Collection` instances for the current database. That makes it a good post-migration assertion point. 

```js picker
import assert from 'node:assert/strict';

const collections = await client.db().collections();
const names = collections.map((c) => c.collectionName).sort();

assert(names.includes('sessions'), 'expected sessions collection to exist');
```

#### **4.2 Index assertion**

The `Collection` API exposes `listIndexes()`, so you can verify exactly which indexes were created. 

```js picker
import assert from 'node:assert/strict';

const indexes = await client.db().collection('sessions').listIndexes();

assert(
  indexes.some(
    (idx) => idx.key?.expires_at === 1 && idx.expireAfterSeconds === 0
  ),
  'expected TTL index on sessions.expires_at'
);
```

That particular assertion matches the bundled example migration, which uses `Schema.create('sessions', ...)` and defines an index on `expires_at` with `expireAfterSeconds: 0`. 

#### **4.3 Why this extra assertion matters**

If a migration used `Schema.create()` but defined no indexes, `Blueprint.build()` returns immediately and nothing in `Schema.create()` explicitly creates the collection. If a migration did define indexes but one `createIndex(...)` call failed, `Schema` logs a warning and keeps going. In both cases, a repository row is weaker evidence than the actual collection/index state. 

> **Warning**
> For migrations authored with `Schema`, the safest test pattern is: assert repository rows **and** assert collections/indexes **and** review any captured warnings. 

### **5. Stop-on-First-Error Regression Test**

`run()` is a serial `for...of` loop. It imports one file, constructs one migration class, awaits `instance.up()`, inserts one repository row, and then moves to the next file. That means a broken file should stop the run before later files execute. 

A useful regression test is to build a temporary migration folder with one valid file, one broken file, and one later file that should never run.

```js picker
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MongoClient, Migrator, Mongo } from '#rawmongo';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rawmongo-migrator-'));

fs.writeFileSync(
  path.join(tmpDir, '20260101000000_ok.js'),
  `
export default class OkMigration {
  async up() {}
}
`.trim()
);

fs.writeFileSync(
  path.join(tmpDir, '20260102000000_bad.js'),
  `
export default class BadMigration {}
`.trim()
);

fs.writeFileSync(
  path.join(tmpDir, '20260103000000_later.js'),
  `
export default class LaterMigration {
  async up() {}
}
`.trim()
);

const client = new MongoClient('mongodb://127.0.0.1:27017/rawmongo_migrator_failure_ci');
await client.connect();

try {
  await client.db().dropDatabase();

  const migrator = new Migrator(client);
  migrator.migrationsPath = tmpDir;

  await assert.rejects(async () => {
    await migrator.run();
  });

  const applied = await Mongo.table('migrations')
    .orderBy('migration', 'asc')
    .pluck('migration');

  assert.deepEqual(applied, ['20260101000000_ok.js']);
} finally {
  await client.close();
}
```

This catches several real regressions:

* the runner still stops on the first invalid migration,
* a broken file is not recorded as applied,
* later lexically sorted files are not run after the failure.  

### **6. Release Runbook for Production**

A safe production rollout for this module is straightforward.

#### **6.1 Recommended sequence**

1. Start a short-lived deployment process for one target database.
2. Construct a `MongoClient` with the intended database in the connection string, or set the shared DB name explicitly.
3. Call `await client.connect()` before `migrator.run()`.
4. Set `migrationsPath` explicitly if your layout is not the default.
5. Run `migrator.run()` before app traffic depends on the new schema.
6. Query the repository and any critical indexes as a post-deploy smoke check.
7. Close the client in `finally`.    

#### **6.2 Minimal release wrapper**

```js picker
import path from 'node:path';
import { MongoClient, Migrator } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URL);

try {
  await client.connect();

  const migrator = new Migrator(client);
  migrator.migrationsPath = path.resolve('./database/migrations');

  await migrator.run();
} finally {
  await client.close();
}
```

#### **6.3 Post-deploy smoke check**

```js picker
import assert from 'node:assert/strict';
import { Mongo } from '#rawmongo';

const rows = await Mongo.table('migrations').orderBy('migration', 'asc').get();
assert(rows.length > 0, 'expected at least one migration row after deploy');
```

### **7. Framework Integration Acceptance Check**

If you are using the RawNode `MongoServiceProvider`, add one integration test around its migrator binding before you depend on it operationally.

The reason is concrete: `Migrator` expects a constructor argument with a `.db(name)` method and immediately calls `client.db('test')`, but `MongoServiceProvider.migrator()` currently passes `this.db()` into `new Migrator(...)`. `this.db()` returns a `Db` instance, not a `MongoClient`, so the two pieces do not line up cleanly as written.  

> **Warning**
> If your app uses `manager.migrator()` from `MongoServiceProvider`, verify that constructor path in a real boot test. The safer baseline is still to construct `Migrator` from a `MongoClient` directly.  

### **8. Change-Management Rules for Migration Authors**

These rules fall directly out of the shipped implementation.

| Rule                                                                              | Why it matters                                                             |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Never rename a released migration file                                            | Repository identity is the filename only                                   |
| Keep basenames globally unique across migration folders                           | The repository stores only `migration: file`, not a folder path            |
| Keep only intended migration files in the folder root                             | The runner scans top-level `.js` files only                                |
| Prefer fail-fast index creation for critical indexes                              | `Schema` downgrades index failures to warnings                             |
| Always test a second run                                                          | It is the easiest proof that pending detection is correct                  |
| Validate physical DB state after `run()`                                          | Repository rows do not prove collections or indexes exist                  |
| Restart the process before rerunning an edited migration file in the same runtime | The runner re-imports by path and does not add any cache-busting specifier |

The first five rows are directly visible in the source: `.filter(f => f.endsWith('.js'))`, `.sort()`, filename-based pending diff, repository inserts with `migration: file`, and `Schema`’s warning-and-continue index behavior. The final row is a cautious operational rule based on the fact that the import specifier is stable for the same path.  

### **9. Chapter Summary**

For `Migrator`, good testing is not optional polish. It is part of the module’s safe operating model.

A strong pipeline should always do four things:

* rebuild a disposable database from the migration set,
* assert repository rows were written,
* assert actual collections and indexes exist,
* rerun the migrator and require a clean no-op result.   

Once those gates are in place, the remaining operational advice becomes much simpler: run one migrator per target database, connect explicitly, keep filenames immutable, and verify framework integration points before relying on them in deployment.  


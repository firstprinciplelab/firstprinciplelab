---
title: Contract Tests
description: CHAPTER 19 — Contract Tests and Verification Harnesses
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Contract Tests
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter defines practical tests that lock `MongoClient` behavior to the source code. These tests are not meant to prove MongoDB server compatibility in every environment. They are meant to protect RawMongo’s current module contract: constructor behavior, default database resolution, command routing, session injection, pool release, change-stream laziness, and lifecycle boundaries.

`MongoClient` is a good candidate for contract testing because the constructor is inert, `connect()` is the main side-effect boundary, and most driver work funnels through `executeCommand()`. The source shows the constructor storing `url`, `options`, and `s = { parsedUrl, pool }`; `connect()` creating the pool and wiring `Model` / `Mongo`; `db()` resolving a database wrapper; `startSession()` returning `ClientSession`; `close()` delegating to the pool; `executeCommand()` injecting `$db` and session fields; and `watch()` returning a `ChangeStream`.  

> **Warning**
> Some tests below intentionally inspect or replace `client.s.pool`. That is acceptable for contract tests, but it is not recommended for normal application code.

---

### **1. Test Strategy Overview**

Use three test layers.

| Layer                      | Requires MongoDB server? | Purpose                                                                      |
| -------------------------- | ------------------------ | ---------------------------------------------------------------------------- |
| No-network unit tests      | No                       | Verify constructor, wrapper creation, local session state, lazy stream state |
| Stubbed command-path tests | No                       | Verify `executeCommand()` mutation, session injection, release-on-error      |
| Live integration tests     | Yes                      | Verify actual `connect()`, `db().command(...)`, pool startup, and shutdown   |

The highest-value tests are no-network and stubbed command-path tests, because they catch accidental source-level behavior changes without requiring a database server in CI.

---

### **2. Suggested Test File Layout**

A simple structure works well:

```text picker
test/
  rawmongo/
    mongo_client.unit.test.js
    mongo_client.command-path.test.js
    mongo_client.integration.test.js
```

Recommended split:

| File                                | What belongs there                                             |
| ----------------------------------- | -------------------------------------------------------------- |
| `mongo_client.unit.test.js`         | constructor, `db()`, `startSession()`, `watch()` wrapper state |
| `mongo_client.command-path.test.js` | fake pool, fake connection, command mutation, release behavior |
| `mongo_client.integration.test.js`  | real `connect()`, `ping`, default database, `close()`          |

All examples below use Node’s built-in `node:test` and `node:assert/strict`.

---

### **3. No-Network Unit Tests**

These tests do not connect to MongoDB.

They verify the parts of `MongoClient` that are pure wrapper behavior.

#### **3.1 Constructor is inert**

The constructor should not parse the URL, create a pool, or connect.

```js picker
// test/rawmongo/mongo_client.unit.test.js
import test from "node:test";
import assert from "node:assert/strict";

import { MongoClient } from "../../src/rawmongo/index.js";

test("MongoClient constructor stores url/options and does not connect", () => {
  const client = new MongoClient("mongodb://localhost:27017/app", {
    minPoolSize: 2,
    maxPoolSize: 5,
    tls: false,
  });

  assert.equal(client.url, "mongodb://localhost:27017/app");
  assert.deepEqual(client.options, {
    minPoolSize: 2,
    maxPoolSize: 5,
    tls: false,
  });

  assert.equal(client.s.parsedUrl, null);
  assert.equal(client.s.pool, null);
});
```

Why this matters: constructor behavior is intentionally cheap. Real side effects begin at `connect()`.

---

#### **3.2 `db()` falls back to `"test"` before `connect()`**

Before `connect()` stores `s.parsedUrl`, no-argument `db()` cannot read the URI path. The source fallback is `"test"`.

```js picker
test("db() falls back to test before connect()", () => {
  const client = new MongoClient("mongodb://localhost:27017/app");

  const db = client.db();

  assert.equal(db.databaseName, "test");
  assert.equal(db.client, client);
});
```

#### **3.3 Explicit `db(name)` works before connect**

Explicit database selection does not require a live pool.

```js picker
test("db(name) returns a database wrapper without connecting", () => {
  const client = new MongoClient("mongodb://localhost:27017/app");

  const db = client.db("audit");

  assert.equal(db.databaseName, "audit");
  assert.equal(db.client, client);
  assert.equal(client.s.pool, null);
});
```

---

#### **3.4 `startSession()` creates local session state**

`startSession()` does not check connection state. It returns a `ClientSession` object with local transaction fields initialized by the session constructor. 

```js picker
test("startSession() creates local ClientSession state", () => {
  const client = new MongoClient("mongodb://localhost:27017/app");

  const session = client.startSession({ causalConsistency: true });

  assert.equal(session.client, client);
  assert.deepEqual(session.options, { causalConsistency: true });
  assert.equal(session.inTransaction, false);
  assert.equal(session.txnNumber, 0);
  assert.equal(session.isStartingTransaction, false);
  assert.equal(session.hasEnded, false);
  assert.ok(session.id);
});
```

---

#### **3.5 Session transaction state transitions are local**

`startTransaction()` mutates local flags before any server command is sent.

```js picker
test("startTransaction() mutates local session transaction state", () => {
  const client = new MongoClient("mongodb://localhost:27017/app");
  const session = client.startSession();

  session.startTransaction({ readConcern: { level: "snapshot" } });

  assert.equal(session.inTransaction, true);
  assert.equal(session.isStartingTransaction, true);
  assert.equal(session.txnNumber, 1);
  assert.deepEqual(session.txnOptions, {
    readConcern: { level: "snapshot" },
  });
});
```

#### **3.6 Session rejects invalid local transitions**

The session code throws exact local-state errors for invalid transaction usage. 

```js picker
test("startTransaction() rejects nested transactions", () => {
  const client = new MongoClient("mongodb://localhost:27017/app");
  const session = client.startSession();

  session.startTransaction();

  assert.throws(
    () => session.startTransaction(),
    /Transaction already in progress/
  );
});

test("commitTransaction() rejects when no transaction is active", async () => {
  const client = new MongoClient("mongodb://localhost:27017/app");
  const session = client.startSession();

  await assert.rejects(
    () => session.commitTransaction(),
    /No transaction in progress/
  );
});
```

---

#### **3.7 `watch()` creates a lazy `ChangeStream` wrapper**

`watch()` does not immediately create a cursor. The `ChangeStream` constructor starts with `cursor = null`, `isClosed = false`, and a `resumeToken` seeded from `resumeAfter || startAfter || null`. 

```js picker
test("watch() returns a lazy ChangeStream wrapper", () => {
  const client = new MongoClient("mongodb://localhost:27017/app");

  const resumeAfter = { token: 1 };
  const stream = client.watch([], { resumeAfter });

  assert.equal(stream.parent, client);
  assert.deepEqual(stream.pipeline, []);
  assert.deepEqual(stream.options, { resumeAfter });
  assert.equal(stream.cursor, null);
  assert.equal(stream.isClosed, false);
  assert.equal(stream.resumeToken, resumeAfter);
});
```

#### **3.8 `startAfter` seeds `resumeToken`**

```js picker
test("ChangeStream stores startAfter as initial resumeToken when resumeAfter is absent", () => {
  const client = new MongoClient("mongodb://localhost:27017/app");

  const startAfter = { token: "after" };
  const stream = client.watch([], { startAfter });

  assert.equal(stream.resumeToken, startAfter);
});
```

---

### **4. Stubbed Command-Path Tests**

These tests verify `executeCommand()` without connecting to a real server.

The command bridge only requires:

* `client.s.pool.acquire()`
* `client.s.pool.release(conn)`
* `conn.command(finalCommand, options)`

That makes it easy to test command mutation, session injection, and release behavior with a fake pool.

#### **4.1 Helper: fake command pool**

```js picker
function installFakePool(client, { commandImpl } = {}) {
  const state = {
    acquired: 0,
    released: 0,
    releasedConn: null,
    commands: [],
    options: [],
  };

  const conn = {
    async command(command, options) {
      state.commands.push(command);
      state.options.push(options);

      if (commandImpl) {
        return commandImpl(command, options);
      }

      return { ok: 1 };
    },
  };

  client.s.pool = {
    async acquire() {
      state.acquired++;
      return conn;
    },

    release(releasedConn) {
      state.released++;
      state.releasedConn = releasedConn;
    },
  };

  return state;
}
```

> **Note**
> This helper intentionally writes to `client.s.pool`. That is a test seam for the current implementation, not an application pattern.

---

#### **4.2 Pre-connect operations throw the exact client error**

```js picker
test("executeCommand() throws before a pool exists", async () => {
  const client = new MongoClient("mongodb://localhost:27017/app");

  await assert.rejects(
    () => client.executeCommand("app", { ping: 1 }),
    /Client must be connected before running operations/
  );
});
```

---

#### **4.3 `executeCommand()` injects `$db`**

```js picker
test("executeCommand() injects $db into the final command", async () => {
  const client = new MongoClient("mongodb://localhost:27017/app");
  const state = installFakePool(client);

  const result = await client.executeCommand("app", { ping: 1 });

  assert.deepEqual(result, { ok: 1 });
  assert.equal(state.acquired, 1);
  assert.equal(state.released, 1);
  assert.deepEqual(state.commands[0], {
    ping: 1,
    $db: "app",
  });
});
```

Why this matters: `executeCommand()` is the low-level bridge used by database and collection layers, and `$db` injection is central to its behavior. 

---

#### **4.4 `executeCommand()` forwards the original options object**

```js picker
test("executeCommand() forwards options to conn.command()", async () => {
  const client = new MongoClient("mongodb://localhost:27017/app");
  const state = installFakePool(client);

  const options = { customFlag: true };

  await client.executeCommand("app", { ping: 1 }, options);

  assert.equal(state.options[0], options);
});
```

---

#### **4.5 `executeCommand()` injects session id**

```js picker
test("executeCommand() injects session lsid when options.session exists", async () => {
  const client = new MongoClient("mongodb://localhost:27017/app");
  const state = installFakePool(client);

  const session = client.startSession();

  await client.executeCommand("app", { ping: 1 }, { session });

  assert.deepEqual(state.commands[0].lsid, {
    id: session.id,
  });
});
```

> **Warning**
> This test captures the current implementation exactly: `session.id` is already an object shaped like `{ id: UUID }`, and `executeCommand()` wraps it as `{ id: session.id }`.

---

#### **4.6 First transactional command gets transaction fields**

```js picker
test("first transaction command injects transaction metadata", async () => {
  const client = new MongoClient("mongodb://localhost:27017/app");
  const state = installFakePool(client);

  const session = client.startSession();
  session.startTransaction();

  await client.executeCommand(
    "app",
    { insert: "events" },
    { session }
  );

  const command = state.commands[0];

  assert.equal(command.$db, "app");
  assert.deepEqual(command.lsid, { id: session.id });
  assert.equal(command.autocommit, false);
  assert.equal(command.startTransaction, true);
  assert.equal(session.isStartingTransaction, false);
  assert.ok(command.txnNumber);
});
```

The first command in a transaction resets `session.isStartingTransaction` to `false`, so only that first command gets `startTransaction: true`. 

---

#### **4.7 Later transactional commands do not repeat `startTransaction`**

```js picker
test("later transaction commands do not repeat startTransaction", async () => {
  const client = new MongoClient("mongodb://localhost:27017/app");
  const state = installFakePool(client);

  const session = client.startSession();
  session.startTransaction();

  await client.executeCommand("app", { insert: "events" }, { session });
  await client.executeCommand("app", { insert: "events" }, { session });

  assert.equal(state.commands[0].startTransaction, true);
  assert.equal(state.commands[1].startTransaction, undefined);
  assert.equal(state.commands[1].autocommit, false);
});
```

---

#### **4.8 Connection release happens on command failure**

`executeCommand()` releases the acquired connection in `finally`, even when `conn.command(...)` throws.

```js picker
test("executeCommand() releases the connection when command fails", async () => {
  const client = new MongoClient("mongodb://localhost:27017/app");

  const state = installFakePool(client, {
    commandImpl() {
      throw new Error("server failed");
    },
  });

  await assert.rejects(
    () => client.executeCommand("app", { ping: 1 }),
    /server failed/
  );

  assert.equal(state.acquired, 1);
  assert.equal(state.released, 1);
  assert.ok(state.releasedConn);
});
```

This is one of the most important safety contracts in the module.

---

### **5. Pool Contract Tests**

The real `ConnectionPool` creates sockets, so full pool tests usually require either socket-level fakes or integration infrastructure. Still, several pool behaviors should be protected at the contract level:

| Contract                           | Source behavior                                                                        |
| ---------------------------------- | -------------------------------------------------------------------------------------- |
| acquire idle first                 | `available.pop()` is used before creating a new connection                             |
| create until max                   | a new connection is created when `inUse.size < maxPoolSize`                            |
| saturation timeout                 | wait queue rejects with `Connection pool wait queue timeout`                           |
| release returns idle               | `release(conn)` pushes non-destroyed connections back to `available` when pool is open |
| close destroys tracked connections | `close()` marks closed, destroys tracked connections, clears state                     |

The wait queue and release behavior are visible in the pool source. 

#### **5.1 Contract matrix for pool tests**

| Test                        | Requires real sockets?                         | Suggested approach                       |
| --------------------------- | ---------------------------------------------- | ---------------------------------------- |
| min/max normalization       | No, if constructor can be imported directly    | instantiate pool and inspect fields      |
| release pushes available    | No                                             | use fake connection object               |
| closed pool rejects acquire | No, if pool constructor is directly available  |                                          |
| saturation timeout          | Usually no, with stubbed `_createConnection()` | override `_createConnection()` in test   |
| handshake/auth behavior     | Yes or socket fake                             | integration / lower-level protocol tests |

> **Note**
> The `ConnectionPool` class belongs to the lower infrastructure module. Keep full pool tests in the pool module test suite, and cover only client-level pool interaction in `MongoClient` tests.

---

### **6. Live Integration Tests**

These tests require a running MongoDB-compatible server.

Use an environment variable so CI can skip them when unavailable:

```bash
RAWMONGO_TEST_URL="mongodb://localhost:27017/rawmongo_test" node --test
```

#### **6.1 Integration test guard**

```js picker
function requireMongoUrl() {
  const url = process.env.RAWMONGO_TEST_URL;

  if (!url) {
    return null;
  }

  return url;
}
```

#### **6.2 `connect()` returns the same client and resolves default DB**

```js picker
import test from "node:test";
import assert from "node:assert/strict";

import { MongoClient } from "../../src/rawmongo/index.js";

test("connect() returns this and db() resolves URL path after connect", async (t) => {
  const url = requireMongoUrl();

  if (!url) {
    t.skip("RAWMONGO_TEST_URL is not set");
    return;
  }

  const client = new MongoClient(url);

  try {
    const connected = await client.connect();

    assert.equal(connected, client);

    const parsed = new URL(url);
    const expectedDb =
      parsed.pathname.length > 1 ? parsed.pathname.slice(1) : "test";

    assert.equal(client.db().databaseName, expectedDb);
  } finally {
    await client.close();
  }
});
```

`connect()` returns `this`, stores the parsed URL, and the no-argument `db()` fallback then uses the URL path. 

---

#### **6.3 Basic command test**

```js picker
test("db().command({ ping: 1 }) succeeds after connect", async (t) => {
  const url = requireMongoUrl();

  if (!url) {
    t.skip("RAWMONGO_TEST_URL is not set");
    return;
  }

  const client = await new MongoClient(url).connect();

  try {
    const res = await client.db().command({ ping: 1 });
    assert.equal(res.ok, 1);
  } finally {
    await client.close();
  }
});
```

This verifies the public `Db.command(...)` path into `MongoClient.executeCommand(...)`.

---

#### **6.4 Close behavior test**

```js picker
test("operations after close fail through the closed pool path", async (t) => {
  const url = requireMongoUrl();

  if (!url) {
    t.skip("RAWMONGO_TEST_URL is not set");
    return;
  }

  const client = await new MongoClient(url).connect();

  await client.close();

  await assert.rejects(
    () => client.db().command({ ping: 1 }),
    /Pool is closed|Connection destroyed|closed/i
  );
});
```

> **Note**
> The exact post-close error can depend on where the failure is observed. The key contract is that `close()` does not reset `s.pool` to `null`; later work is no longer a “never connected” state.

---

### **7. Transaction Integration Tests**

Transaction tests should be separate from normal integration tests because they may require replica set or transaction-capable server configuration.

#### **7.1 Guarded transaction smoke test**

```js picker
test("withTransaction() can run command-level operations", async (t) => {
  const url = process.env.RAWMONGO_TRANSACTION_TEST_URL;

  if (!url) {
    t.skip("RAWMONGO_TRANSACTION_TEST_URL is not set");
    return;
  }

  const client = await new MongoClient(url).connect();
  const session = client.startSession();

  try {
    await session.withTransaction(async (session) => {
      const db = client.db();

      await db.command({
        insert: "transaction_events",
        documents: [{ kind: "smoke-test" }],
      }, { session });
    });
  } finally {
    session.endSession();
    await client.close();
  }
});
```

Why command-level operations are used: `Db.command(...)` forwards options into the client command bridge, and `executeCommand()` is where transaction metadata is visibly injected. 

---

### **8. Change Stream Integration Tests**

Change streams usually require a replica set or compatible deployment. Keep these tests opt-in.

#### **8.1 Guarded database-level watch smoke test**

```js picker
test("db.watch() creates a stream and can be closed", async (t) => {
  const url = process.env.RAWMONGO_CHANGE_STREAM_TEST_URL;

  if (!url) {
    t.skip("RAWMONGO_CHANGE_STREAM_TEST_URL is not set");
    return;
  }

  const client = await new MongoClient(url).connect();
  const stream = client.db().watch();

  try {
    assert.equal(stream.isClosed, false);
    assert.equal(stream.cursor, null);
  } finally {
    await stream.close();
    assert.equal(stream.isClosed, true);
    await client.close();
  }
});
```

This does not force an event to arrive. It verifies the wrapper lifecycle and close path.

#### **8.2 Client-level watch should be explicitly named in tests**

```js picker
test("client.watch() is the cluster-wide watch surface", async (t) => {
  const url = process.env.RAWMONGO_CLUSTER_WATCH_TEST_URL;

  if (!url) {
    t.skip("RAWMONGO_CLUSTER_WATCH_TEST_URL is not set");
    return;
  }

  const client = await new MongoClient(url).connect();
  const stream = client.watch();

  try {
    assert.equal(stream.parent, client);
  } finally {
    await stream.close();
    await client.close();
  }
});
```

`client.watch()` is the cluster-wide surface; `ChangeStream._initCursor()` sets `allChangesForCluster` when the parent is a `MongoClient`. 

---

### **9. Provider-Level Contract Tests**

When RawNode’s `MongoServiceProvider` is in use, test the provider separately from raw `MongoClient`.

The provider adds behavior that the raw client does not own:

| Provider behavior                | Why it needs separate tests                   |
| -------------------------------- | --------------------------------------------- |
| redacted `mongo.settings`        | raw `MongoClient` stores the original URL     |
| eager vs lazy connect            | provider boot policy, not raw client behavior |
| manager-level `_connected` state | not present in raw `MongoClient`              |
| connect/close timeouts           | provider wrapper behavior                     |
| cached manager handles           | provider-owned cache lifecycle                |
| teardown close handling          | provider lifecycle behavior                   |

`MongoServiceProvider` registers `mongo`, `mongo.settings`, `mongoClient`, `db`, helper bindings, and primitive class/type bindings. Its manager close path also clears provider-owned cached handles after closing the client. 

#### **9.1 Provider contract checklist**

| Test                     | Expected result                                            |
| ------------------------ | ---------------------------------------------------------- |
| resolve `mongo.settings` | URL is redacted                                            |
| resolve `mongoClient`    | returns manager’s raw client                               |
| resolve `db`             | returns manager default DB                                 |
| lazy boot                | does not connect until `mongo.ready()` / `mongo.connect()` |
| eager boot               | attempts connection during boot                            |
| teardown                 | calls manager close and clears manager-owned handles       |

---

### **10. Regression Checklist**

Use this checklist whenever `mongo_client.js`, `pool.js`, `session.js`, or `change_stream.js` changes.

| Behavior                                  | Test category          | Must remain true unless intentionally changed                |
| ----------------------------------------- | ---------------------- | ------------------------------------------------------------ |
| constructor is inert                      | unit                   | no parsed URL or pool before `connect()`                     |
| `db()` fallback before connect            | unit                   | no-arg `db()` returns `"test"` before parsed URL exists      |
| `connect()` returns `this`                | integration or stubbed | await-chainable client startup                               |
| URI path becomes default DB after connect | integration            | no-arg `db()` uses URL path after connect                    |
| `startSession()` is local                 | unit                   | creates session without pool requirement                     |
| session invalid states throw exact errors | unit                   | state-machine protection remains visible                     |
| `executeCommand()` requires pool          | unit                   | pre-connect operations throw exact client error              |
| `executeCommand()` injects `$db`          | stubbed                | all commands get target database                             |
| session injection shape                   | stubbed                | `lsid`, transaction fields, first-command flag               |
| release in `finally`                      | stubbed                | release happens on success and failure                       |
| `watch()` is lazy                         | unit                   | stream starts with `cursor = null`                           |
| client watch is cluster scope             | integration / internal | parent is client; `_initCursor()` sets cluster change stream |
| `close()` delegates to pool only          | integration / unit     | sessions/streams are not implicitly closed                   |

---

### **11. CI Recommendations**

#### **11.1 Fast CI lane**

Run on every commit:

```bash
node --test test/rawmongo/mongo_client.unit.test.js
node --test test/rawmongo/mongo_client.command-path.test.js
```

This lane needs no database server.

#### **11.2 Integration CI lane**

Run when a MongoDB service is available:

```bash
RAWMONGO_TEST_URL="mongodb://localhost:27017/rawmongo_test" \
  node --test test/rawmongo/mongo_client.integration.test.js
```

#### **11.3 Optional capability lanes**

Use explicit environment variables:

```bash
RAWMONGO_TRANSACTION_TEST_URL="mongodb://localhost:27017/rawmongo_txn_test" \
  node --test test/rawmongo/mongo_client.transaction.test.js

RAWMONGO_CHANGE_STREAM_TEST_URL="mongodb://localhost:27017/rawmongo_watch_test" \
  node --test test/rawmongo/mongo_client.change_stream.test.js
```

Keeping transaction and change-stream tests opt-in prevents false failures on deployments that do not support those server capabilities.

---

### **12. What Not to Freeze Accidentally**

Contract tests should protect intentional behavior, not accidental line-by-line implementation details.

Do freeze:

* public method return shapes,
* exact visible error messages where application code can see them,
* lifecycle boundaries,
* session injection behavior,
* release-on-error behavior,
* default database resolution.

Do not over-freeze:

* private field names beyond diagnostic contract tests,
* exact object identity of internal pool connections,
* exact timing of wait queue intervals unless testing the pool module itself,
* comments,
* event emission paths that are only partially wired,
* undocumented helper internals not relevant to `MongoClient`.

> **Tip**
> A good contract test fails when a user-visible behavior changes. A brittle test fails when a harmless refactor changes an internal implementation detail.

---

### **13. Minimal Contract Suite**

For a small project, start with this minimum:

```js picker
import test from "node:test";
import assert from "node:assert/strict";
import { MongoClient } from "../../src/rawmongo/index.js";

function installFakePool(client) {
  const state = { commands: [], released: 0 };

  const conn = {
    async command(command) {
      state.commands.push(command);
      return { ok: 1 };
    },
  };

  client.s.pool = {
    async acquire() {
      return conn;
    },
    release() {
      state.released++;
    },
  };

  return state;
}

test("constructor is inert", () => {
  const client = new MongoClient("mongodb://localhost:27017/app");

  assert.equal(client.s.parsedUrl, null);
  assert.equal(client.s.pool, null);
});

test("db() defaults to test before connect", () => {
  const client = new MongoClient("mongodb://localhost:27017/app");

  assert.equal(client.db().databaseName, "test");
});

test("executeCommand() requires a pool", async () => {
  const client = new MongoClient("mongodb://localhost:27017/app");

  await assert.rejects(
    () => client.executeCommand("app", { ping: 1 }),
    /Client must be connected before running operations/
  );
});

test("executeCommand() injects $db and releases connection", async () => {
  const client = new MongoClient("mongodb://localhost:27017/app");
  const state = installFakePool(client);

  await client.executeCommand("app", { ping: 1 });

  assert.deepEqual(state.commands[0], {
    ping: 1,
    $db: "app",
  });
  assert.equal(state.released, 1);
});

test("first transaction command injects transaction fields", async () => {
  const client = new MongoClient("mongodb://localhost:27017/app");
  const state = installFakePool(client);

  const session = client.startSession();
  session.startTransaction();

  await client.executeCommand("app", { insert: "events" }, { session });

  assert.equal(state.commands[0].autocommit, false);
  assert.equal(state.commands[0].startTransaction, true);
  assert.equal(session.isStartingTransaction, false);
});

test("watch() returns lazy stream", () => {
  const client = new MongoClient("mongodb://localhost:27017/app");
  const stream = client.watch();

  assert.equal(stream.parent, client);
  assert.equal(stream.cursor, null);
  assert.equal(stream.isClosed, false);
});
```

This compact suite protects the most important source-backed `MongoClient` contracts without requiring a live server.

---

### **14. Final Testing Rule**

The best `MongoClient` tests mirror the module’s real ownership boundaries:

```text picker
Constructor tests: no side effects.
Command-path tests: fake the pool.
Integration tests: connect to a real server.
Provider tests: test the manager/provider separately.
```

That split keeps tests fast, accurate, and maintainable. It also prevents application code from relying on internals while still letting the RawMongo project protect the exact behavior that `MongoClient` currently exposes.



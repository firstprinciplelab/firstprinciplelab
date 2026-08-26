---
title: Recipes & Real-World Patterns
description: CHAPTER 4 — Recipes & Real-World Patterns
section: rawmongo-session
docPath: rawmongo/session
category: Recipes & Real-World Patterns
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why this chapter is integration-heavy**

`ClientSession` is a small class. Most of its real value appears only when adjacent driver modules preserve `{ session }` all the way into `MongoClient.executeCommand(...)`.

That is why this chapter focuses on **real usage patterns**, not just isolated method calls.

> **Note**
> In this chapter, **“session-safe”** means: **the current RawMongo source preserves `options.session` as execution metadata**. It does **not** mean every MongoDB deployment will accept every command in every server-side context.

#### **Preferred paths used in this chapter**

| Use case          | Preferred path                                          | Avoid for transaction-critical work                                                           |
| ----------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| One-off commands  | `db.command(command, { session })`                      | helpers that flatten `options` into the command body                                          |
| Collection writes | `collection.execute(command, { session })`              | `insertOne`, `insertMany`, `updateOne`, `updateMany`, `replaceOne`, `deleteOne`, `deleteMany` |
| Read cursors      | `find(..., { session })`, `aggregate(..., { session })` | `cursor.count()` when session preservation matters                                            |
| Counts            | `db.command({ count: ... }, { session })`               | `countDocuments(...)`                                                                         |
| Admin commands    | `db.admin().command(..., { session })`                  | raw helper paths that do not preserve execution options                                       |
| Change streams    | `watch(..., { session })`                               | forgetting to close the stream afterward                                                      |

> **Warning**
> Chapter 3 established an important rule: many convenience helpers in `Collection` and `Db` currently **drop** or **flatten** `options.session`. These recipes deliberately use the paths that the source code actually preserves.

---

### **2. Recipe index**

| Recipe | Goal                                                     |
| ------ | -------------------------------------------------------- |
| 1      | Start a request-scoped session for a single command      |
| 2      | Run a manual transaction with explicit commit / abort    |
| 3      | Use `withTransaction()` for a compact transaction flow   |
| 4      | Preserve sessions for writes with `collection.execute()` |
| 5      | Run session-bound reads with `find()` / `findOne()`      |
| 6      | Count documents inside a session the correct way         |
| 7      | Run session-bound aggregations safely                    |
| 8      | Send admin commands through a session                    |
| 9      | Start a change stream with session forwarding            |
| 10     | Manually propagate cluster / operation time              |
| 11     | Clean up predictably under success and failure           |
| 12     | Recognize and replace session-unsafe helper calls        |

---

### **3. Recipe 1 — Start a request-scoped session for a single command**

#### **Scenario**

You want a logical session attached to one or more commands, but you do **not** need a transaction.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();
const session = client.startSession({ requestId: "req-42" });

try {
  const result = await db.command({ ping: 1 }, { session });
  console.log(result.ok); // usually 1
} finally {
  session.endSession();   // fire-and-forget
  await client.close();
}
```

#### **Why this works**

`client.startSession()` returns a new `ClientSession`, and `db.command(command, options)` forwards `options` to `MongoClient.executeCommand(...)`. That is the point where RawMongo actually attaches `lsid`.

#### **Gotchas**

`session.options` is just stored on the session object. The code in `session.js` does **not** interpret named keys from it.

`endSession()` is **not awaitable**. It sends `endSessions` best-effort and returns `undefined`.

#### **Best practices**

Use short-lived sessions for request-scoped work.

Always call `connect()` before issuing commands. Otherwise, command execution throws:

```text picker
Client must be connected before running operations
```

---

### **4. Recipe 2 — Run a manual transaction with explicit commit / abort**

#### **Scenario**

You want full control over transaction boundaries and error handling.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();
const session = client.startSession();

try {
  session.startTransaction();

  await db.command(
    {
      insert: "accounts",
      documents: [{ _id: 1, owner: "Ada", balance: 100 }],
      ordered: true,
    },
    { session }
  );

  await db.command(
    {
      update: "accounts",
      updates: [
        {
          q: { _id: 1 },
          u: { $inc: { balance: -25 } },
          upsert: false,
          multi: false,
        },
      ],
      ordered: true,
    },
    { session }
  );

  await session.commitTransaction();
} catch (err) {
  if (session.inTransaction) {
    await session.abortTransaction();
  }
  throw err;
} finally {
  session.endSession();
  await client.close();
}
```

#### **Why this works**

`startTransaction()` only flips local session state:

* `inTransaction = true`
* `isStartingTransaction = true`
* `txnNumber++`

The first later command that reaches `MongoClient.executeCommand(..., { session })` gets the transaction metadata injected.

#### **Gotchas**

`startTransaction()` does **not** send a command by itself.

If you call it twice without finishing the first transaction, it throws:

```text picker
Transaction already in progress
```

If the session already ended, it throws:

```text picker
Session has ended
```

#### **Best practices**

Keep the transactional unit small.

Use raw command paths like `db.command(..., { session })` when correctness matters more than convenience.

---

### **5. Recipe 3 — Use `withTransaction()` for a compact transaction flow**

#### **Scenario**

You want a simpler wrapper around start / commit / abort.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();
const session = client.startSession();

try {
  const result = await session.withTransaction(async (session) => {
    await db.command(
      {
        insert: "audit_logs",
        documents: [{ type: "LOGIN", userId: 123 }],
        ordered: true,
      },
      { session }
    );

    await db.command(
      {
        update: "users",
        updates: [
          {
            q: { _id: 123 },
            u: { $set: { lastSeenAt: new Date() } },
            upsert: false,
            multi: false,
          },
        ],
        ordered: true,
      },
      { session }
    );

    return { ok: true };
  });

  console.log(result); // { ok: true }
} finally {
  session.endSession();
  await client.close();
}
```

#### **Why this works**

`withTransaction(fn, options)` is a thin helper around:

1. `startTransaction(options)`
2. `await fn(session)`
3. `commitTransaction()` on success
4. `abortTransaction()` on callback failure

#### **Gotchas**

This helper has **no retry loop**.

If the callback throws, the original error is rethrown after best-effort abort.

If `commitTransaction()` throws, that commit error becomes the method failure.

#### **Best practices**

Use `withTransaction()` when you want cleaner control flow, but do **not** assume official-driver-style transient retry behavior.

---

### **6. Recipe 4 — Preserve sessions for writes with `collection.execute()`**

#### **Scenario**

You want collection-scoped command ergonomics, but you need the session to survive the call path.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();
const users = db.collection("users");
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await users.execute(
      {
        insert: "users",
        documents: [{ email: "ada@example.com", active: true }],
        ordered: true,
      },
      { session }
    );

    await users.execute(
      {
        update: "users",
        updates: [
          {
            q: { email: "ada@example.com" },
            u: { $set: { verified: true } },
            upsert: false,
            multi: false,
          },
        ],
        ordered: true,
      },
      { session }
    );

    await users.execute(
      {
        delete: "users",
        deletes: [{ q: { email: "old@example.com" }, limit: 1 }],
        ordered: true,
      },
      { session }
    );
  });
} finally {
  session.endSession();
  await client.close();
}
```

#### **Why this works**

`Collection.execute(command, options)` forwards the third `options` argument directly into `MongoClient.executeCommand(...)`.

That means `{ session }` remains execution metadata.

#### **Gotchas**

Do **not** assume the same behavior from:

* `insertOne`
* `insertMany`
* `updateOne`
* `updateMany`
* `replaceOne`
* `deleteOne`
* `deleteMany`

In the current source, those helpers do **not** preserve user `options.session` consistently.

#### **Best practices**

Use `collection.execute()` as the low-level escape hatch when you want collection naming convenience but need guaranteed session forwarding.

---

### **7. Recipe 5 — Run session-bound reads with `find()` and `findOne()`**

#### **Scenario**

You want cursor-based reads that keep the session attached during initialization and `getMore`.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();
const users = db.collection("users");
const session = client.startSession();

try {
  const cursor = users
    .find({ active: true }, { session })
    .sort({ _id: 1 })
    .limit(50);

  try {
    const docs = await cursor.toArray();
    console.log(docs);
  } finally {
    await cursor.close();
  }

  const oneUser = await users.findOne({ email: "ada@example.com" }, { session });
  console.log(oneUser);
} finally {
  session.endSession();
  await client.close();
}
```

#### **Why this works**

The cursor stores `options`, and its internal initialization / `getMore` paths forward execution options back into `client.executeCommand(...)`.

The cursor builders also strip `session` out of the command body, so it remains execution metadata rather than becoming a stray command field.

#### **Gotchas**

`cursor.count()` and `cursor.size()` are **not** the right tools when session preservation matters. In the current code, `count()` rebuilds a count command and executes it **without** forwarding cursor execution options.

#### **Best practices**

Prefer `find()` / `findOne()` / `findById()` / `findBy()` style helpers for session-bound reads, because they stay on the cursor-backed path.

Close cursors explicitly in long-running code, even if you already drained them.

---

### **8. Recipe 6 — Count documents inside a session the correct way**

#### **Scenario**

You need a count that is part of the same session-aware unit of work.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();
const session = client.startSession();

try {
  const res = await db.command(
    {
      count: "users",
      query: { active: true },
    },
    { session }
  );

  console.log(res.n);
} finally {
  session.endSession();
  await client.close();
}
```

#### **Why this works**

`db.command(..., { session })` is a proven execution path that preserves session metadata.

#### **Gotchas**

`collection.countDocuments(filter, { session })` is **not** equivalent in the current codebase.

Neither is `cursor.count()`.

Those helpers flatten options into the command or drop execution options on the way out.

#### **Best practices**

When count correctness must align with session attachment, use a raw count command.

If you need a helper-style count and session preservation does **not** matter, the convenience helpers are still fine for non-transactional code.

---

### **9. Recipe 7 — Run session-bound aggregations safely**

#### **Scenario**

You want an aggregation pipeline whose cursor lifecycle stays session-aware.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();
const orders = db.collection("orders");
const session = client.startSession();

try {
  const cursor = orders.aggregate(
    [
      { $match: { status: "open" } },
      { $group: { _id: "$customerId", total: { $sum: "$amount" } } },
      { $sort: { total: -1 } },
    ],
    { session, batchSize: 100 }
  );

  try {
    for await (const doc of cursor) {
      console.log(doc);
    }
  } finally {
    await cursor.close();
  }
} finally {
  session.endSession();
  await client.close();
}
```

#### **Why this works**

`collection.aggregate(pipeline, options)` creates an `AggregationCursor`, and that cursor forwards execution options through initialization and `getMore`.

#### **Gotchas**

Use cursor methods for cursor concerns:

* `batchSize(...)`
* `allowDiskUse(...)`

Do not assume every aggregation helper elsewhere in the stack preserves `options.session` unless it truly stays cursor-backed.

#### **Best practices**

Iterate with `for await...of` for larger result sets.

Use `toArray()` only when materializing the full result in memory is acceptable.

---

### **10. Recipe 8 — Send admin commands through a session**

#### **Scenario**

You need a server-level command, but you still want RawMongo to attach the session.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();
const admin = db.admin();
const session = client.startSession();

try {
  const ping = await admin.ping({ session });
  console.log("ping:", ping.ok);

  const buildInfo = await admin.buildInfo({ session });
  console.log("version:", buildInfo.version);
} finally {
  session.endSession();
  await client.close();
}
```

#### **Why this works**

`Admin.command(command, options)` delegates to `client.executeCommand("admin", command, options)`.

That preserves `options.session`.

#### **Gotchas**

The `Admin` class is a command helper, not a session manager.

It does not close sessions for you.

#### **Best practices**

Use `db.admin()` helpers for standard server introspection.

Drop to raw `admin.command(...)` when you need a custom admin command that the helper class does not wrap.

---

### **11. Recipe 9 — Start a change stream with session forwarding**

#### **Scenario**

You want the `watch(...)` setup command to carry a session.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();
const session = client.startSession();

try {
  const stream = db.collection("orders").watch([], {
    session,
    fullDocument: "default",
  });

  try {
    const change = await stream.next();
    console.log(change);
  } finally {
    await stream.close();
  }
} finally {
  session.endSession();
  await client.close();
}
```

#### **Why this works**

`watch(...)` ultimately builds an aggregation-backed `ChangeStream`, and that path preserves the `options` object through the underlying aggregation cursor.

#### **Gotchas**

A change stream is its **own** resource. `session.endSession()` does **not** close it.

You must close the stream explicitly.

#### **Best practices**

Use `await stream.next()` or `for await...of stream` for pull-based consumption.

Use evented consumption only when you intentionally want a long-lived stream listener.

---

### **12. Recipe 10 — Manually propagate cluster / operation time**

#### **Scenario**

Your application already has newer session timing metadata and you want to copy it into another session.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const sourceSession = client.startSession();
const targetSession = client.startSession();

try {
  // Only propagate values that your application has already populated.
  if (sourceSession.clusterTime) {
    targetSession.advanceClusterTime(sourceSession.clusterTime);
  }

  if (sourceSession.operationTime) {
    targetSession.advanceOperationTime(sourceSession.operationTime);
  }

  console.log(targetSession.clusterTime);
  console.log(targetSession.operationTime);
} finally {
  sourceSession.endSession();
  targetSession.endSession();
  await client.close();
}
```

#### **Why this works**

`advanceClusterTime(...)` and `advanceOperationTime(...)` only replace the current values when the incoming value is newer.

#### **Gotchas**

The provided RawMongo source does **not** show automatic population of these fields from command responses.

These methods are manual state helpers, not a complete causal-consistency system by themselves.

#### **Best practices**

Treat these methods as advanced coordination primitives.

Do not assume every session in the app will accumulate time metadata automatically.

---

### **13. Recipe 11 — Clean up predictably under success and failure**

#### **Scenario**

You want a production-safe control-flow skeleton that always leaves local session state in a known condition.

#### **Code**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();
const session = client.startSession();

try {
  session.startTransaction();

  try {
    await db.command(
      {
        insert: "jobs",
        documents: [{ type: "rebuild-cache" }],
        ordered: true,
      },
      { session }
    );

    await session.commitTransaction();
  } catch (err) {
    if (session.inTransaction) {
      await session.abortTransaction();
    }
    throw err;
  }
} finally {
  session.endSession();   // best-effort, not awaitable
  await client.close();
}
```

#### **Why this works**

This pattern respects the actual resource semantics of the code:

* transaction state is local until command execution,
* commit / abort are explicit,
* `abortTransaction()` is best-effort,
* `endSession()` is idempotent and fire-and-forget.

#### **Gotchas**

`endSession()` does **not** automatically abort an open transaction.

It also does not wait for server acknowledgement.

#### **Best practices**

Always settle the transaction **before** calling `endSession()`.

Treat `endSession()` as a cleanup signal, not as a durable server-acknowledged close step.

---

### **14. Recipe 12 — Recognize and replace session-unsafe helper calls**

#### **Scenario**

You already have working collection code, but now you need the same workflow to be session-preserving.

#### **Unsafe version**

```js picker
// These look convenient, but they do not reliably preserve { session } in the current source.
await users.insertOne({ email: "ada@example.com" }, { session });
await users.updateOne({ email: "ada@example.com" }, { $set: { active: true } }, { session });
await users.deleteOne({ email: "old@example.com" }, { session });
await users.countDocuments({ active: true }, { session });
await users.findOneAndUpdate(
  { email: "ada@example.com" },
  { $set: { verified: true } },
  { session, returnDocument: "after" }
);
```

#### **Replacement version**

```js picker
await users.execute(
  {
    insert: "users",
    documents: [{ email: "ada@example.com" }],
    ordered: true,
  },
  { session }
);

await users.execute(
  {
    update: "users",
    updates: [
      {
        q: { email: "ada@example.com" },
        u: { $set: { active: true } },
        upsert: false,
        multi: false,
      },
    ],
    ordered: true,
  },
  { session }
);

await users.execute(
  {
    delete: "users",
    deletes: [{ q: { email: "old@example.com" }, limit: 1 }],
    ordered: true,
  },
  { session }
);

const countRes = await db.command(
  { count: "users", query: { active: true } },
  { session }
);

const doc = await users.findOne({ email: "ada@example.com" }, { session });
```

#### **Why this works**

The replacement calls use the paths proven to preserve `options.session`:

* `collection.execute(...)`
* `db.command(...)`
* cursor-backed reads like `findOne(...)`

#### **Gotchas**

This is not merely stylistic.

In the current code, several helpers flatten `options` into the command body or stop passing execution options entirely.

#### **Best practices**

When adding transactions or logical sessions to existing code, audit the helper path instead of assuming every convenience method is session-aware.

---

### **15. Summary**

`ClientSession` is simple on purpose, but the surrounding driver paths are not equally session-aware.

The most practical production rule for this module is:

> **When session attachment matters, prefer `db.command(...)`, `collection.execute(...)`, cursor-backed reads / aggregations, and explicit cleanup.**

These recipes showed both halves of real `ClientSession` usage:

1. the **local state API** on the session object itself, and
2. the **integration paths** that actually turn that state into wire-level command metadata.

That distinction is the key to using RawMongo sessions correctly.


---
title: RCanonical Production Templates
description: CHAPTER 20 — Canonical Production Templates and Copy/Paste Reference
section: rawmongo-session
docPath: rawmongo/session
category: RCanonical Production Templates
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of this chapter**

This chapter provides canonical templates for using `ClientSession` safely in real RawMongo applications.

The goal is practical: give teams a small set of approved patterns they can copy, standardize, test, and enforce.

The templates below follow the source-proven rules established throughout this documentation:

* sessions start with `client.startSession()`,
* transaction-critical commands use session-preserving paths,
* `withTransaction()` is treated as a thin helper, not a retry engine,
* `endSession()` is called by the owner in `finally`,
* high-level ORM and builder APIs are used only where their session behavior is proven or intentionally bypassed.

> **Core rule**
>
> Use `ClientSession` as a driver-level coordination object. Keep transaction-sensitive transport on `db.command(...)`, `collection.execute(...)`, or cursor-backed `find(...)` / `aggregate(...)` paths.

---

### **2. Canonical template — session-scoped command**

Use this when you need a logical session but not a transaction.

```js picker
import { MongoClient } from "#rawmongo";

export async function runSessionCommand() {
  const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
  const db = client.db();
  const session = client.startSession();

  try {
    return await db.command({ ping: 1 }, { session });
  } finally {
    session.endSession();
    await client.close();
  }
}
```

#### **Why this template is approved**

| Part                                | Reason                                              |
| ----------------------------------- | --------------------------------------------------- |
| `client.startSession()`             | proven driver-session factory                       |
| `db.command(..., { session })`      | preserves execution options                         |
| `finally { session.endSession(); }` | caller owns session cleanup                         |
| `client.close()` last               | prevents pool shutdown before session work finishes |

#### **Use this for**

* request-scoped session commands,
* lightweight server checks,
* session-bound reads through raw commands,
* diagnostic probes.

---

### **3. Canonical template — manual transaction**

Use this when you want explicit control over commit and abort behavior.

```js picker
import { MongoClient } from "#rawmongo";

export async function runManualTransaction() {
  const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
  const db = client.db();
  const session = client.startSession();

  try {
    session.startTransaction();

    try {
      await db.command(
        {
          insert: "orders",
          documents: [{ number: "A-1001", status: "open" }],
          ordered: true
        },
        { session }
      );

      await db.command(
        {
          update: "inventory",
          updates: [
            {
              q: { sku: "SKU-1" },
              u: { $inc: { reserved: 1 } },
              upsert: false,
              multi: false
            }
          ],
          ordered: true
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
    session.endSession();
    await client.close();
  }
}
```

#### **Why this template is approved**

| Part                             | Reason                                                   |
| -------------------------------- | -------------------------------------------------------- |
| explicit `startTransaction()`    | local transaction state is armed intentionally           |
| raw `db.command(...)` writes     | session survives to `executeCommand(...)`                |
| guarded abort                    | avoids `No transaction in progress` after commit failure |
| session ended in outer `finally` | cleanup remains caller-owned                             |

> **Tip**
> This is the most transparent transaction template. Prefer it when debugging or when the team wants visible commit/abort control.

---

### **4. Canonical template — `withTransaction()` transaction**

Use this when concise control flow matters and the team understands that retries are not automatic.

```js picker
import { MongoClient } from "#rawmongo";

export async function runWithTransactionTemplate() {
  const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
  const db = client.db();
  const session = client.startSession();

  try {
    return await session.withTransaction(async (session) => {
      await db.command(
        {
          insert: "audit_logs",
          documents: [{ type: "ORDER_CREATED", orderNumber: "A-1001" }],
          ordered: true
        },
        { session }
      );

      await db.command(
        {
          update: "orders",
          updates: [
            {
              q: { number: "A-1001" },
              u: { $set: { audited: true } },
              upsert: false,
              multi: false
            }
          ],
          ordered: true
        },
        { session }
      );

      return { ok: true };
    });
  } finally {
    session.endSession();
    await client.close();
  }
}
```

#### **What this template guarantees locally**

| Guarantee                             | Source-aligned interpretation                          |
| ------------------------------------- | ------------------------------------------------------ |
| transaction starts before callback    | `withTransaction()` calls `startTransaction()` first   |
| callback error triggers abort attempt | only if `session.inTransaction` is still true          |
| successful callback triggers commit   | `commitTransaction()` is called after callback returns |
| session cleanup happens               | caller performs `endSession()` in `finally`            |

#### **What this template does not guarantee**

| Not guaranteed                     | Why                                                |
| ---------------------------------- | -------------------------------------------------- |
| automatic retry                    | `withTransaction()` does not implement retry loops |
| awaitable session end              | `endSession()` returns `undefined`                 |
| commit ambiguity resolution        | commit failure propagates after local flags clear  |
| automatic cursor or stream cleanup | session does not own cursors or streams            |

---

### **5. Canonical template — transaction wrapper**

Use this to standardize session ownership across a codebase.

```js picker
export async function runRawMongoTransaction(client, work, options = {}) {
  const session = client.startSession();

  try {
    return await session.withTransaction(async (session) => {
      return await work(session);
    }, options);
  } finally {
    session.endSession();
  }
}
```

#### **Example usage**

```js picker
await runRawMongoTransaction(client, async (session) => {
  const db = client.db("app");

  await db.command(
    {
      insert: "jobs",
      documents: [{ type: "email", status: "queued" }],
      ordered: true
    },
    { session }
  );
});
```

#### **Why this wrapper is approved**

It centralizes:

* session creation,
* transaction wrapper use,
* session cleanup,
* and ownership boundaries.

#### **Important boundary**

This wrapper does **not** make unsafe helpers safe.

Inside the callback, callers must still use approved session-preserving paths.

---

### **6. Canonical template — repository with session-safe writes**

Use this when a team wants application-level APIs that hide raw command shapes.

```js picker
export class OrderRepository {
  constructor(db) {
    this.orders = db.collection("orders");
  }

  async insertOneTx(doc, session) {
    return await this.orders.execute(
      {
        insert: this.orders.collectionName,
        documents: [doc],
        ordered: true
      },
      { session }
    );
  }

  async updateOneTx(filter, update, session) {
    return await this.orders.execute(
      {
        update: this.orders.collectionName,
        updates: [
          {
            q: filter,
            u: update,
            upsert: false,
            multi: false
          }
        ],
        ordered: true
      },
      { session }
    );
  }

  async deleteOneTx(filter, session) {
    return await this.orders.execute(
      {
        delete: this.orders.collectionName,
        deletes: [
          {
            q: filter,
            limit: 1
          }
        ],
        ordered: true
      },
      { session }
    );
  }

  findOpen(session) {
    return this.orders.find({ status: "open" }, { session });
  }
}
```

#### **Example service usage**

```js picker
await runRawMongoTransaction(client, async (session) => {
  const repo = new OrderRepository(client.db("app"));

  await repo.insertOneTx(
    { number: "A-1001", status: "open" },
    session
  );

  await repo.updateOneTx(
    { number: "A-1001" },
    { $set: { status: "confirmed" } },
    session
  );
});
```

#### **Why this template is useful**

| Benefit                    | Explanation                                             |
| -------------------------- | ------------------------------------------------------- |
| removes helper ambiguity   | services do not call unsafe collection helpers directly |
| standardizes command shape | writes always use `collection.execute(...)`             |
| keeps sessions explicit    | session is passed as a required parameter               |
| supports testing           | repository methods are easy to trace and assert         |

> **Tip**
> For larger applications, this repository pattern is the safest way to prevent accidental `insertOne(..., { session })` or `updateOne(..., { session })` use inside transactions.

---

### **7. Canonical template — model-aware transaction**

Use this when the application uses `Model`, but transaction-sensitive transport must stay on raw driver paths.

```js picker
import { Model } from "#rawmongo";

class User extends Model {}

export async function createUserWithSession(client, attrs) {
  const session = client.startSession();

  try {
    return await session.withTransaction(async (session) => {
      const users = User.native();

      await users.execute(
        {
          insert: users.collectionName,
          documents: [attrs],
          ordered: true
        },
        { session }
      );

      const raw = await users.findOne({ email: attrs.email }, { session });

      return raw ? new User(raw) : null;
    });
  } finally {
    session.endSession();
  }
}
```

#### **Why this template is approved**

| Layer                     | Role                                  |
| ------------------------- | ------------------------------------- |
| `MongoClient`             | owns session creation                 |
| `ClientSession`           | owns transaction state                |
| `Model.native()`          | exposes raw collection                |
| `collection.execute(...)` | preserves session for writes          |
| `new User(raw)`           | rehydrates model after transport work |

#### **Avoid this inside transactions**

```js picker
await User.create(attrs, { session });
await user.save({ session });
await user.delete({ session });
```

Those routes inherit collection convenience helper limitations.

---

### **8. Canonical template — session-bound streaming read**

Use this for large reads where `toArray()` would be too memory-heavy.

```js picker
export async function streamActiveUsers(client, handleUser) {
  const db = client.db("app");
  const users = db.collection("users");
  const session = client.startSession();

  const cursor = users
    .find({ active: true }, { session })
    .sort({ _id: 1 })
    .batchSize(500);

  try {
    for await (const user of cursor) {
      await handleUser(user);
    }
  } finally {
    await cursor.close();
    session.endSession();
  }
}
```

#### **Why this template is approved**

| Part                                      | Reason                                            |
| ----------------------------------------- | ------------------------------------------------- |
| `find(..., { session })`                  | cursor setup preserves execution options          |
| `for await...of`                          | avoids materializing all documents at once        |
| `cursor.close()`                          | explicit cursor cleanup                           |
| `session.endSession()` after cursor close | session is not ended while cursor is still active |

> **Note**
> Cursor close itself does not preserve session options for `killCursors`, but closing the cursor explicitly is still the correct resource-management step.

---

### **9. Canonical template — session-bound aggregation**

Use this for aggregation pipelines that should carry a session through cursor setup and batch fetching.

```js picker
export async function aggregateOpenOrders(client) {
  const db = client.db("app");
  const orders = db.collection("orders");
  const session = client.startSession();

  const cursor = orders.aggregate(
    [
      { $match: { status: "open" } },
      { $group: { _id: "$customerId", total: { $sum: "$amount" } } },
      { $sort: { total: -1 } }
    ],
    { session, batchSize: 100 }
  );

  try {
    const results = [];

    for await (const row of cursor) {
      results.push(row);
    }

    return results;
  } finally {
    await cursor.close();
    session.endSession();
  }
}
```

#### **Why this template is approved**

`aggregate(pipeline, { session })` creates an aggregation cursor that preserves execution options during initialization and `getMore`.

---

### **10. Canonical template — change stream with explicit ownership**

Use this when a change stream is started with a session.

```js picker
export async function readOneChange(client) {
  const db = client.db("app");
  const orders = db.collection("orders");
  const session = client.startSession();

  const stream = orders.watch([], {
    session,
    fullDocument: "default"
  });

  try {
    return await stream.next();
  } finally {
    await stream.close();
    session.endSession();
  }
}
```

#### **Evented variant**

```js picker
export async function runChangeListener(client, onChange) {
  const db = client.db("app");
  const orders = db.collection("orders");
  const session = client.startSession();

  const stream = orders.watch([], {
    session,
    fullDocument: "default"
  });

  try {
    stream.on("change", onChange);

    return {
      async close() {
        await stream.close();
        session.endSession();
      }
    };
  } catch (err) {
    await stream.close();
    session.endSession();
    throw err;
  }
}
```

#### **Why explicit close matters**

A change stream is its own long-lived resource. `session.endSession()` does not close it.

The safe order is:

```text
close change stream
then end session
```

---

### **11. Canonical template — count with session**

Use a raw command when count correctness must be tied to session forwarding.

```js picker
export async function countActiveUsers(client, session) {
  const db = client.db("app");

  const result = await db.command(
    {
      count: "users",
      query: { active: true }
    },
    { session }
  );

  return result.n;
}
```

#### **Avoid**

```js picker
await db.collection("users").countDocuments({ active: true }, { session });
```

#### **Reason**

The raw command path preserves `{ session }` as execution metadata. The helper path does not provide the same guarantee in the current source.

---

### **12. Canonical template — distinct with session**

Use `collection.execute(...)` for a session-preserving distinct command.

```js picker
export async function distinctUserRoles(client, session) {
  const users = client.db("app").collection("users");

  const result = await users.execute(
    {
      distinct: users.collectionName,
      key: "role",
      query: { active: true }
    },
    { session }
  );

  return result.values;
}
```

#### **Avoid**

```js picker
await users.distinct("role", { active: true }, { session });
```

#### **Reason**

The direct `execute(...)` call preserves execution options. The helper flattens option data into the command path.

---

### **13. Canonical template — find-and-modify with session**

Use `collection.execute(...)` when atomic find-and-modify behavior must carry a session.

```js picker
export async function claimNextJob(client, session) {
  const jobs = client.db("app").collection("jobs");

  const result = await jobs.execute(
    {
      findAndModify: jobs.collectionName,
      query: { status: "queued" },
      sort: { createdAt: 1 },
      update: { $set: { status: "claimed" } },
      new: true
    },
    { session }
  );

  return result.value ?? null;
}
```

#### **Avoid**

```js picker
await jobs.findOneAndUpdate(
  { status: "queued" },
  { $set: { status: "claimed" } },
  { session, returnDocument: "after" }
);
```

#### **Reason**

The direct command keeps `{ session }` in the execution-options position.

---

### **14. Canonical template — observed transaction**

Use this during production debugging or high-signal smoke tests.

```js picker
function sessionState(session) {
  return {
    hasEnded: session.hasEnded,
    inTransaction: session.inTransaction,
    txnNumber: session.txnNumber,
    isStartingTransaction: session.isStartingTransaction
  };
}

export async function runObservedTransaction(client, work, log = console) {
  const session = client.startSession();

  try {
    log.info?.("rawmongo.session.created", sessionState(session));

    const result = await session.withTransaction(async (session) => {
      log.info?.("rawmongo.transaction.started", sessionState(session));

      const value = await work(session);

      log.info?.("rawmongo.transaction.callback_completed", sessionState(session));

      return value;
    });

    log.info?.("rawmongo.transaction.committed", sessionState(session));

    return result;
  } catch (err) {
    log.error?.("rawmongo.transaction.failed", {
      message: err.message,
      ...sessionState(session)
    });

    throw err;
  } finally {
    session.endSession();

    log.info?.("rawmongo.session.end_requested", sessionState(session));
  }
}
```

#### **Safe logging guidance**

Log these fields:

```js picker
{
  hasEnded,
  inTransaction,
  txnNumber,
  isStartingTransaction
}
```

Avoid logging:

* raw command bodies,
* inserted documents,
* credentials,
* full connection URLs,
* unredacted filters,
* complete session objects with application metadata.

---

### **15. Canonical template — first-command assertion**

Use this in tests to prove the first intended transaction command used a session-preserving path.

```js picker
export async function assertFirstTransactionCommandConsumed(session, label) {
  if (session.isStartingTransaction) {
    throw new Error(
      `Expected "${label}" to consume the RawMongo transaction start marker, but it did not`
    );
  }
}
```

#### **Example**

```js picker
const session = client.startSession();
const users = client.db("app").collection("users");

try {
  session.startTransaction();

  await users.execute(
    {
      insert: users.collectionName,
      documents: [{ email: "ada@example.com" }],
      ordered: true
    },
    { session }
  );

  await assertFirstTransactionCommandConsumed(session, "users insert");

  await session.commitTransaction();
} catch (err) {
  if (session.inTransaction) {
    await session.abortTransaction();
  }

  throw err;
} finally {
  session.endSession();
}
```

#### **Why this works**

`session.isStartingTransaction` is cleared only when a session-bound transactional command reaches the command injection path.

If it remains `true`, the first intended operation did not preserve the session.

---

### **16. Canonical template — retry ownership with fresh sessions**

Use this as a structure for application-owned retry attempts.

```js picker
async function runTransactionAttempt(client, work) {
  const session = client.startSession();

  try {
    return await session.withTransaction(async (session) => {
      return await work(session);
    });
  } finally {
    session.endSession();
  }
}

export async function retryRawMongoTransaction(client, work, attempts = 3) {
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await runTransactionAttempt(client, work);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError;
}
```

#### **Why this ownership shape is approved**

Each retry attempt receives:

* a fresh `ClientSession`,
* fresh local transaction flags,
* a fresh `txnNumber` counter,
* a fresh `hasEnded` lifecycle,
* and independent cleanup.

> **Warning**
> This is an ownership template only. It does not implement MongoDB error-label-aware retry semantics.

---

### **17. Canonical do / do-not reference**

#### **Do**

```js picker
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await db.command(command, { session });
    await collection.execute(collectionCommand, { session });
  });
} finally {
  session.endSession();
}
```

#### **Do not**

```js picker
await session.withTransaction(async (session) => {
  await collection.insertOne(doc, { session });
  await collection.updateOne(filter, update, { session });
  await User.create(attrs, { session });
  await Mongo.table("users").update(data);
});
```

#### **Why**

The first version stays on session-preserving driver paths.

The second version uses convenience surfaces that either lose session execution metadata or do not expose a stable driver-session contract.

---

### **18. Final copy/paste checklist**

Before approving a `ClientSession` usage pattern, confirm:

| Check                       | Required result                                                        |
| --------------------------- | ---------------------------------------------------------------------- |
| session creation            | `client.startSession()`                                                |
| transaction wrapper         | manual transaction or `withTransaction()`                              |
| first transactional command | `db.command(...)` or `collection.execute(...)`                         |
| reads                       | cursor-backed `find(...)` / `aggregate(...)` when appropriate          |
| writes                      | raw command or `collection.execute(...)`                               |
| model usage                 | `Model.native()` for session-sensitive transport                       |
| query-builder usage         | avoided for transaction-critical writes/counts                         |
| cleanup                     | cursor/stream closed first, transaction settled, `endSession()` called |
| retry                       | application-owned, preferably fresh session per attempt                |
| testing                     | `isStartingTransaction` assertion for critical transaction paths       |

---

### **19. Summary**

This chapter condenses the full `ClientSession` documentation into reusable production templates.

The safest RawMongo session patterns are intentionally explicit:

* create sessions on `MongoClient`,
* keep transaction-critical writes on raw command paths,
* use cursor-backed reads for session-aware reading,
* close owned resources before ending the session,
* and treat higher-level helpers as convenience layers unless the source proves they preserve execution options.

These templates are not new APIs. They are application-side patterns built around what the source actually guarantees.




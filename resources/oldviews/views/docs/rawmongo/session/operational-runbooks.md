---
title: Operational Runbooks
description: CHAPTER 19 — Operational Runbooks and Incident Response
section: rawmongo-session
docPath: rawmongo/session
category: Operational Runbooks
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why this chapter exists**

`ClientSession` has a compact API, but production incidents around sessions usually involve more than the session object itself.

Typical problems include:

* a transaction write silently using a helper that dropped `{ session }`,
* `withTransaction()` surfacing a commit error without retrying,
* `endSession()` hiding cleanup failure,
* a long-running cursor or change stream holding resources longer than expected,
* or an ended session object being reused by application code.

This chapter provides practical runbooks for those situations.

> **Core incident rule**
>
> When a RawMongo session issue appears, investigate both:
>
> 1. the local `ClientSession` state, and
> 2. the command path that carried, dropped, flattened, or replaced `options.session`.

---

### **2. Incident response checklist**

Use this checklist first for any suspected session or transaction problem.

| Check                          | What to inspect                                                                   | Why                                                                    |
| ------------------------------ | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Client connected?              | `client.connect()` call order and `client.s.pool` existence                       | `executeCommand()` requires an initialized pool                        |
| Session owner clear?           | where `client.startSession()` is called and where `endSession()` is called        | prevents hidden lifecycle bugs                                         |
| Transaction active?            | `session.inTransaction`                                                           | determines whether abort can be safely attempted                       |
| First-command marker consumed? | `session.isStartingTransaction`                                                   | proves whether a session-preserving command reached `executeCommand()` |
| Helper path approved?          | actual method used: `db.command`, `collection.execute`, `find`, `aggregate`, etc. | many convenience helpers do not preserve sessions                      |
| Cleanup order correct?         | cursor/stream close → commit/abort → `endSession()` → client close                | avoids resource ownership confusion                                    |
| Error type local or server?    | exact error message                                                               | local guard errors and server command failures require different fixes |

---

### **3. Runbook — Transaction appears to commit, but writes are missing from the transaction**

#### **Symptoms**

* Transaction code runs without obvious local guard errors.
* Some writes appear outside the expected transaction boundary.
* `withTransaction()` returns or fails in a way that does not match the expected write behavior.
* `session.isStartingTransaction` may still be `true` until commit or abort.

#### **Most likely cause**

The first intended write used a helper that did not preserve `options.session`.

High-risk examples:

```js picker
await users.insertOne(doc, { session });
await users.updateOne(filter, update, { session });
await users.deleteOne(filter, { session });
await users.countDocuments(filter, { session });
await User.create(attrs, { session });
```

#### **How to confirm**

Add a temporary assertion after the intended first transactional command:

```js picker
session.startTransaction();

await users.insertOne({ name: "Ada" }, { session });

if (session.isStartingTransaction) {
  throw new Error("The intended first transaction command did not preserve the session");
}
```

If the assertion throws, the operation did not consume the first-command marker.

#### **Fix**

Replace risky helpers with proven session-preserving paths.

```js picker
await users.execute(
  {
    insert: users.collectionName,
    documents: [{ name: "Ada" }],
    ordered: true
  },
  { session }
);
```

For updates:

```js picker
await users.execute(
  {
    update: users.collectionName,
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
```

For deletes:

```js picker
await users.execute(
  {
    delete: users.collectionName,
    deletes: [{ q: filter, limit: 1 }],
    ordered: true
  },
  { session }
);
```

---

### **4. Runbook — `Transaction already in progress`**

#### **Symptoms**

```text picker
Transaction already in progress
```

#### **Cause**

`startTransaction()` was called while `session.inTransaction` was already `true`.

This can happen when:

* a transaction helper is nested accidentally,
* manual transaction code calls `startTransaction()` twice,
* error handling failed to commit or abort,
* or a reused session carries active local state.

#### **How to confirm**

Log a diagnostic snapshot before starting:

```js picker
console.log({
  inTransaction: session.inTransaction,
  isStartingTransaction: session.isStartingTransaction,
  txnNumber: session.txnNumber,
  hasEnded: session.hasEnded
});
```

#### **Fix**

Use one transaction boundary per session unit of work.

```js picker
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await db.command(commandA, { session });
    await db.command(commandB, { session });
  });
} finally {
  session.endSession();
}
```

Do not do this:

```js picker
await session.withTransaction(async (session) => {
  session.startTransaction(); // wrong: already started by withTransaction()
});
```

---

### **5. Runbook — `No transaction in progress`**

#### **Symptoms**

```text picker
No transaction in progress
```

This can come from either:

```js picker
await session.commitTransaction();
```

or:

```js picker
await session.abortTransaction();
```

#### **Cause**

The session’s local `inTransaction` flag is `false`.

Common causes:

* commit or abort was already called,
* `commitTransaction()` failed and cleared flags in `finally`,
* a shared catch block blindly calls abort after commit failure,
* transaction was never started,
* or an ended/reused session is in an unexpected local state.

#### **How to confirm**

Inspect immediately before commit or abort:

```js picker
console.log({
  inTransaction: session.inTransaction,
  isStartingTransaction: session.isStartingTransaction,
  hasEnded: session.hasEnded
});
```

#### **Fix**

Guard abort paths:

```js picker
catch (err) {
  if (session.inTransaction) {
    await session.abortTransaction();
  }

  throw err;
}
```

Do not blindly abort after a commit failure:

```js picker
try {
  await session.commitTransaction();
} catch (err) {
  // commitTransaction() already cleared local flags
  throw err;
}
```

---

### **6. Runbook — `Session has ended`**

#### **Symptoms**

```text picker
Session has ended
```

#### **Cause**

`startTransaction()` was called after `endSession()` set:

```js picker
session.hasEnded = true;
```

Only `startTransaction()` enforces this ended-state guard directly.

#### **How to confirm**

```js picker
console.log(session.hasEnded); // true
```

#### **Fix**

Treat ended sessions as dead. Create a fresh session.

```js picker
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await db.command(command, { session });
  });
} finally {
  session.endSession();
}
```

Do not reuse the same session object after `endSession()`.

---

### **7. Runbook — `withTransaction()` did not retry**

#### **Symptoms**

* A transient-looking command or commit error bubbles out.
* No second attempt appears in logs.
* Caller expected automatic transaction retry behavior.

#### **Cause**

`withTransaction()` in this module is intentionally minimal. It performs:

```text picker
startTransaction()
callback()
commitTransaction()
```

or:

```text picker
startTransaction()
callback throws
abortTransaction()
rethrow original error
```

It does not implement retry loops.

#### **Fix**

Own retries in application code and create a fresh session per attempt.

```js picker
async function runAttempt(client, work) {
  const session = client.startSession();

  try {
    return await session.withTransaction(async (session) => {
      return await work(session);
    });
  } finally {
    session.endSession();
  }
}

async function retryTransaction(client, work, attempts = 3) {
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await runAttempt(client, work);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError;
}
```

> **Warning**
> This structure demonstrates ownership only. It does not implement error-label-aware retry policy.

---

### **8. Runbook — Session cleanup appears successful, but server-side cleanup is uncertain**

#### **Symptoms**

* `session.endSession()` returns immediately.
* No error appears even if the client is closing.
* It is unclear whether `endSessions` reached the server.

#### **Cause**

`endSession()` is fire-and-forget:

```js picker
this.hasEnded = true;

this.client.executeCommand(
  "admin",
  { endSessions: [this.id] },
  { session: null }
).catch(() => {});
```

It returns `undefined` and swallows any failure.

#### **Fix**

Use cleanup ordering that gives the best chance of success, while still recognizing that acknowledgement is not exposed.

```js picker
try {
  // work
} finally {
  session.endSession();
  await client.close();
}
```

For transaction code, settle the transaction before ending the session:

```js picker
catch (err) {
  if (session.inTransaction) {
    await session.abortTransaction();
  }

  throw err;
} finally {
  session.endSession();
}
```

> **Note**
> There is no awaitable `endSession()` acknowledgement in the current API.

---

### **9. Runbook — Pool wait queue timeout during session-heavy workloads**

#### **Symptoms**

```text picker
Connection pool wait queue timeout
```

#### **Likely causes**

* too many concurrent commands,
* long-running transactions,
* unclosed cursors,
* unclosed change streams,
* small `maxPoolSize`,
* client closed or recycled unexpectedly,
* or high concurrency sharing session-bound resources.

#### **How to confirm**

Review:

* active transaction duration,
* open cursor and change-stream count,
* use of `toArray()` on large datasets,
* concurrency around `Promise.all(...)`,
* client and pool lifecycle,
* pool sizing in the connection URL or client options.

#### **Fix**

Keep transaction work short and sequential:

```js picker
await session.withTransaction(async (session) => {
  await db.command(commandA, { session });
  await db.command(commandB, { session });
});
```

Close cursors explicitly:

```js picker
const cursor = collection.find(filter, { session });

try {
  for await (const doc of cursor) {
    await handle(doc);
  }
} finally {
  await cursor.close();
}
```

Close change streams explicitly:

```js picker
const stream = collection.watch([], { session });

try {
  const change = await stream.next();
  console.log(change);
} finally {
  await stream.close();
}
```

---

### **10. Runbook — A change stream keeps running after session code finishes**

#### **Symptoms**

* Process continues to receive change events.
* App does not exit.
* Session cleanup ran, but stream work continues.
* A `change` event listener caused activity without an explicit `start()` call.

#### **Cause**

`ChangeStream` owns its own cursor-like resource. `session.endSession()` does not close it.

Also, evented mode can auto-start stream consumption when a `change` listener is attached.

#### **Fix**

Close the stream before ending the session.

```js picker
const session = client.startSession();
const stream = collection.watch([], { session });

try {
  stream.on("change", (change) => {
    console.log(change);
  });

  // application-specific lifetime
} finally {
  await stream.close();
  session.endSession();
}
```

For pull-based use:

```js picker
const stream = collection.watch([], { session });

try {
  const change = await stream.next();
  console.log(change);
} finally {
  await stream.close();
  session.endSession();
}
```

---

### **11. Runbook — Model transaction code is not session-correct**

#### **Symptoms**

Code like this appears in a transaction:

```js picker
await session.withTransaction(async (session) => {
  await User.create({ email: "ada@example.com" }, { session });
});
```

or:

```js picker
await user.save({ session });
```

#### **Cause**

`Model.create()`, `save()`, and `delete()` route through collection helpers such as `insertOne()`, `updateOne()`, and `deleteOne()`. Those are not the strongest session-preserving paths in the current source.

#### **Fix**

Use `Model.native()` for transport and hydrate models afterward.

```js picker
await session.withTransaction(async (session) => {
  const users = User.native();

  await users.execute(
    {
      insert: users.collectionName,
      documents: [{ email: "ada@example.com" }],
      ordered: true
    },
    { session }
  );

  const raw = await users.findOne({ email: "ada@example.com" }, { session });
  return raw ? new User(raw) : null;
});
```

---

### **12. Runbook — QueryBuilder transaction code is not session-correct**

#### **Symptoms**

Transaction code uses:

```js picker
await Mongo.table("users").insert(data);
await Mongo.table("users").update(data);
await Mongo.table("users").delete();
await Mongo.table("users").count();
```

#### **Cause**

`QueryBuilder` is not a stable driver-session abstraction in the shown source. It has no public `.session()` method, and its write/count helpers delegate to collection helpers that do not provide the strongest session preservation.

#### **Fix**

Use `Mongo.collection(...)` instead of `Mongo.table(...)` for transaction-critical work.

```js picker
const users = Mongo.collection("users");

await session.withTransaction(async (session) => {
  await users.execute(
    {
      insert: users.collectionName,
      documents: [data],
      ordered: true
    },
    { session }
  );
});
```

Use QueryBuilder for expressive non-transactional reads, not as the transaction authority.

---

### **13. Runbook — First-command marker remains `true`**

#### **Symptoms**

After a supposed transactional operation:

```js picker
session.isStartingTransaction === true
```

#### **Cause**

No command has reached `MongoClient.executeCommand(...)` with:

```js picker
options.session === session
```

while:

```js picker
session.inTransaction === true
```

Most likely, the helper dropped or flattened `options.session`.

#### **How to confirm**

Add a temporary tracer around `executeCommand()`:

```js picker
const original = client.executeCommand.bind(client);

client.executeCommand = async (dbName, command, options = {}) => {
  console.log({
    dbName,
    commandName: Object.keys(command)[0],
    hasSession: !!options.session,
    inTransaction: options.session?.inTransaction ?? null,
    isStartingTransaction: options.session?.isStartingTransaction ?? null
  });

  return original(dbName, command, options);
};
```

#### **Fix**

Replace the first transactional operation with an approved path:

```js picker
await db.command(command, { session });
```

or:

```js picker
await collection.execute(command, { session });
```

---

### **14. Runbook — First-command marker becomes `false`, but command still failed**

#### **Symptoms**

* The first transactional command throws.
* `session.isStartingTransaction` is now `false`.
* The application assumes the server must have accepted the transaction start.

#### **Cause**

The first-command marker is cleared during command construction inside `MongoClient.executeCommand(...)`, before the command result is known.

#### **Interpretation**

`isStartingTransaction === false` proves the command reached the session injection path.

It does **not** prove:

* server acceptance,
* durable write success,
* successful transaction start,
* or successful commit.

#### **Fix**

Handle the command failure normally:

```js picker
try {
  session.startTransaction();

  await db.command(command, { session });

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

---

### **15. Runbook — Raw command works, helper does not**

#### **Symptoms**

This works:

```js picker
await db.command(command, { session });
```

but this does not behave correctly in a transaction:

```js picker
await collection.updateOne(filter, update, { session });
```

#### **Cause**

Raw command paths preserve execution options. Several helpers rebuild commands and lose execution options.

#### **Fix**

Promote transaction-critical code to raw command paths.

```js picker
await collection.execute(
  {
    update: collection.collectionName,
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
```

#### **Prevention**

Adopt a repository wrapper that exposes only approved transaction methods.

```js picker
class UserRepository {
  constructor(db) {
    this.users = db.collection("users");
  }

  updateOneTx(filter, update, session) {
    return this.users.execute(
      {
        update: this.users.collectionName,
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
}
```

---

### **16. Incident logging template**

Use structured logs around transaction boundaries.

```js picker
function sessionState(session) {
  return {
    hasEnded: session.hasEnded,
    inTransaction: session.inTransaction,
    txnNumber: session.txnNumber,
    isStartingTransaction: session.isStartingTransaction
  };
}

async function runObservedTransaction(client, work, log = console) {
  const session = client.startSession();

  try {
    log.info?.("rawmongo.transaction.start", sessionState(session));

    const result = await session.withTransaction(async (session) => {
      return await work(session);
    });

    log.info?.("rawmongo.transaction.success", sessionState(session));
    return result;
  } catch (err) {
    log.error?.("rawmongo.transaction.error", {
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

#### **Do not log**

Avoid logging:

* full command payloads,
* connection URLs with credentials,
* raw inserted documents,
* sensitive filters,
* complete session objects containing application metadata.

---

### **17. Post-incident review template**

```md
# RawMongo ClientSession Incident Review

## Summary
- Date:
- Service:
- Endpoint / job:
- User-visible impact:

## Session lifecycle
- Where was `client.startSession()` called?
- Where was `endSession()` called?
- Was the session reused?
- Was cleanup inside `finally`?

## Transaction path
- Was `withTransaction()` or manual transaction control used?
- What was the first intended command?
- Did that command preserve `{ session }`?
- Was `session.isStartingTransaction` inspected?

## Helper audit
- Were any red-list helpers used?
- Was `Model.create/save/delete` used?
- Was `Mongo.table()` / `QueryBuilder` used?

## Failure classification
- Local guard error?
- Server command error?
- Commit error?
- Abort cleanup hidden?
- End-session cleanup hidden?
- Pool lifecycle error?

## Fix
- Replacement path:
- Tests added:
- Static rule added:
- Documentation updated:
```

---

### **18. Summary**

Operationally, `ClientSession` incidents are usually caused by one of four things:

1. **helper-path mismatch** — `{ session }` did not survive to `executeCommand(...)`,
2. **lifecycle mismatch** — session, cursor, stream, transaction, and client cleanup were ordered incorrectly,
3. **recovery mismatch** — the app expected retries or acknowledgement-strict cleanup that this module does not provide,
4. **ownership mismatch** — multiple async flows shared or ended the same mutable session object.

The fastest production response is to inspect local state, trace command dispatch, identify the helper path, and replace risky helpers with `db.command(...)` or `collection.execute(...)`.

That process aligns incident response with the source code instead of with assumptions from other drivers.



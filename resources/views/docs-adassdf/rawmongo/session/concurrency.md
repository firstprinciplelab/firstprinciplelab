---
title: Concurrency
description: CHAPTER 17 — Concurrency, Reuse, and Multi-Session Design
section: rawmongo-session
docPath: rawmongo/session
category: Concurrency
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why this chapter matters**

`ClientSession` is a mutable JavaScript object. It stores transaction state directly on instance fields such as `inTransaction`, `txnNumber`, `isStartingTransaction`, and `hasEnded`.

That means the module is easy to use in simple sequential flows, but it does **not** provide concurrency isolation by itself.

The safe production rule is:

> **Treat one `ClientSession` as owned by one logical unit of work at a time.**

A “unit of work” may be a request, a job, a transaction callback, a script step, or a short-lived change-stream setup. It should not be an application-wide singleton.

---

### **2. Confirmed concurrency properties**

The source proves several important things about concurrency and reuse.

| Property                                                                | Confirmed behavior                                       |
| ----------------------------------------------------------------------- | -------------------------------------------------------- |
| State fields are ordinary instance properties                           | no private slots, locks, queues, or atomic state machine |
| `startTransaction()` mutates local state synchronously                  | it immediately sets flags and increments `txnNumber`     |
| `executeCommand(...)` mutates `session.isStartingTransaction`           | the first in-transaction command path clears the flag    |
| `commitTransaction()` and `abortTransaction()` clear flags in `finally` | local cleanup happens even on command failure            |
| `endSession()` sets `hasEnded` immediately                              | server cleanup is fire-and-forget                        |
| no method serializes concurrent session usage                           | callers must control ordering                            |

> **Warning**
> The module does not contain a mutex, operation queue, or “session is busy” guard. If multiple async flows share the same session, they share the same mutable fields.

---

### **3. The core concurrency risk**

The highest-risk field is:

```js picker
session.isStartingTransaction
```

It is a one-shot marker. It starts as `true` after `startTransaction()` and is cleared by `MongoClient.executeCommand(...)` when the first session-bound transaction command is built.

That means concurrent commands inside a transaction compete for this first-command marker.

#### **Race model**

```text picker
session.startTransaction()
  │
  ├─ command A starts
  │    └─ waits for pool connection
  │
  └─ command B starts
       └─ waits for pool connection

whichever command reaches executeCommand's session injection first:
  ├─ receives startTransaction:true
  └─ clears session.isStartingTransaction = false
```

The code does not guarantee that the command you wrote first in source order becomes the first transaction command if you dispatch multiple operations concurrently.

---

### **4. Avoid parallel first commands inside a transaction**

#### **Unsafe pattern**

```js picker
const session = client.startSession();

try {
  session.startTransaction();

  await Promise.all([
    db.command(
      {
        insert: "audit",
        documents: [{ event: "A" }],
        ordered: true
      },
      { session }
    ),

    db.command(
      {
        insert: "audit",
        documents: [{ event: "B" }],
        ordered: true
      },
      { session }
    )
  ]);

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

#### **Why this is risky**

Both commands share the same session object. Only one command can consume `startTransaction: true`.

The code does not define which one wins. The winner depends on async scheduling and pool acquisition order.

#### **Safer pattern**

```js picker
const session = client.startSession();

try {
  session.startTransaction();

  await db.command(
    {
      insert: "audit",
      documents: [{ event: "A" }],
      ordered: true
    },
    { session }
  );

  await db.command(
    {
      insert: "audit",
      documents: [{ event: "B" }],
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
} finally {
  session.endSession();
}
```

> **Tip**
> Inside a transaction, prefer sequential `await` for operations that share the same `ClientSession`.

---

### **5. Sharing a session across concurrent non-transactional reads**

The source does not prevent concurrent non-transactional commands using the same session:

```js picker
const session = client.startSession();

try {
  const [a, b] = await Promise.all([
    db.command({ ping: 1 }, { session }),
    db.command({ buildInfo: 1 }, { session })
  ]);
} finally {
  session.endSession();
}
```

This is different from transactional concurrency because `isStartingTransaction` is not involved when `session.inTransaction === false`.

However, the module still provides no concurrency guard around:

* `hasEnded`,
* `clusterTime`,
* `operationTime`,
* `options`,
* or external mutation of the session object.

#### **Safer production interpretation**

| Scenario                                             | Recommended approach                                                         |
| ---------------------------------------------------- | ---------------------------------------------------------------------------- |
| simple non-transactional request with a few commands | sharing one short-lived session can be acceptable if lifecycle is controlled |
| transaction-bound work                               | use one session sequentially                                                 |
| independent concurrent jobs                          | use separate sessions                                                        |
| long-lived app-wide operations                       | do not share one global session                                              |
| mixed reads/writes with uncertain ordering           | use separate sessions or explicit sequencing                                 |

---

### **6. Do not pool `ClientSession` objects**

Session creation is cheap in this implementation:

```js picker
const session = client.startSession();
```

It creates a local object and a BSON UUID wrapper. It does not acquire a connection or talk to MongoDB.

Because of that, application-side session pooling is usually the wrong abstraction.

#### **Avoid**

```js picker
const sharedSession = client.startSession();

export function getSharedSession() {
  return sharedSession;
}
```

#### **Why this is unsafe**

A shared session can be:

* ended by one caller while another caller still uses it,
* left in a transaction by a failed caller,
* mutated through `txnOptions` or `options`,
* or reused after `hasEnded = true`.

#### **Use**

```js picker
export async function runWithSession(client, work) {
  const session = client.startSession();

  try {
    return await work(session);
  } finally {
    session.endSession();
  }
}
```

> **Note**
> Because `endSession()` is fire-and-forget, this wrapper standardizes local lifecycle cleanup. It does not make session ending acknowledgement-strict.

---

### **7. One session per request or job**

For application services, use request/job ownership.

#### **Recommended request-scoped pattern**

```js picker
export async function handleRequest(client, request) {
  const session = client.startSession({ requestId: request.id });

  try {
    const db = client.db("app");

    return await db.command(
      {
        find: "users",
        filter: { _id: request.userId },
        limit: 1
      },
      { session }
    );
  } finally {
    session.endSession();
  }
}
```

#### **Recommended job-scoped transaction pattern**

```js picker
export async function processJob(client, job) {
  const session = client.startSession({ jobId: job.id });
  const db = client.db("app");

  try {
    return await session.withTransaction(async (session) => {
      await db.command(
        {
          insert: "job_logs",
          documents: [{ jobId: job.id, status: "started" }],
          ordered: true
        },
        { session }
      );

      await db.command(
        {
          update: "jobs",
          updates: [
            {
              q: { _id: job.id },
              u: { $set: { status: "processed" } },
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
  }
}
```

#### **Why this works well**

The session has one owner, one lifecycle, and one clear cleanup point.

---

### **8. Do not end a session from a different owner**

A common bug is splitting ownership across helpers.

#### **Unsafe ownership split**

```js picker
async function createSession(client) {
  return client.startSession();
}

async function maybeCleanup(session) {
  session.endSession();
}

const session = await createSession(client);

await Promise.all([
  db.command({ ping: 1 }, { session }),
  maybeCleanup(session)
]);
```

#### **Why this is unsafe**

`endSession()` immediately sets:

```js picker
session.hasEnded = true;
```

but other command paths do not universally reject ended sessions. The result is ambiguous ownership: one branch believes cleanup happened, while another branch may still be dispatching work.

#### **Use one owner**

```js picker
const session = client.startSession();

try {
  await db.command({ ping: 1 }, { session });
} finally {
  session.endSession();
}
```

> **Warning**
> A session should have one owner responsible for ending it.

---

### **9. Do not share one session across nested services unless ownership is explicit**

Passing the same session through service layers is fine when it is deliberate.

#### **Good explicit ownership**

```js picker
async function createAuditRecord(db, session, event) {
  await db.command(
    {
      insert: "audit",
      documents: [event],
      ordered: true
    },
    { session }
  );
}

async function updateUserStatus(db, session, userId, status) {
  await db.command(
    {
      update: "users",
      updates: [
        {
          q: { _id: userId },
          u: { $set: { status } },
          upsert: false,
          multi: false
        }
      ],
      ordered: true
    },
    { session }
  );
}

async function runWorkflow(client, userId) {
  const session = client.startSession();
  const db = client.db("app");

  try {
    await session.withTransaction(async (session) => {
      await createAuditRecord(db, session, {
        type: "STATUS_CHANGE",
        userId
      });

      await updateUserStatus(db, session, userId, "active");
    });
  } finally {
    session.endSession();
  }
}
```

#### **Bad hidden ownership**

```js picker
async function updateUserStatus(db, userId, status) {
  const session = db.client.startSession();

  try {
    // hidden transaction/session lifecycle
  } finally {
    session.endSession();
  }
}
```

#### **Why hidden ownership is risky**

If inner services silently create or end sessions, outer transaction code cannot reason about:

* which operations share the same session,
* which session owns the transaction,
* when cleanup happens,
* and whether the first transaction command was actually the intended one.

---

### **10. Session reuse after transaction completion**

A `ClientSession` can technically start another transaction after a previous commit or abort, as long as `hasEnded` is still `false`.

The source allows this because `commitTransaction()` and `abortTransaction()` clear:

```js picker
this.inTransaction = false;
this.isStartingTransaction = false;
```

and `startTransaction()` only rejects when:

```js picker
this.inTransaction === true
```

or:

```js picker
this.hasEnded === true
```

#### **Allowed by local state**

```js picker
const session = client.startSession();

try {
  session.startTransaction();
  await db.command({ ping: 1 }, { session });
  await session.commitTransaction();

  session.startTransaction();
  await db.command({ ping: 1 }, { session });
  await session.commitTransaction();
} finally {
  session.endSession();
}
```

#### **Recommended production stance**

Even though sequential reuse is locally allowed, prefer short-lived sessions unless you have a specific reason to reuse one.

| Approach                                                 | Recommendation                              |
| -------------------------------------------------------- | ------------------------------------------- |
| one session per transaction                              | ✅ simplest                                  |
| one session per request containing multiple transactions | ⚠️ possible, but document ownership clearly |
| app-wide session reused forever                          | ❌ avoid                                     |
| session reused after `endSession()`                      | ❌ treat as dead                             |

---

### **11. Session reuse after failure**

After a failure, local state may not fully describe server reality.

Examples:

* a commit failure clears `inTransaction`,
* an abort failure is swallowed,
* first-command failure may leave `isStartingTransaction = false`,
* `endSession()` failure is hidden.

#### **Safer rule**

> **After a serious transaction failure, start a fresh session for the next unit of work.**

#### **Example**

```js picker
async function runUnit(client, work) {
  const session = client.startSession();

  try {
    return await session.withTransaction(work);
  } finally {
    session.endSession();
  }
}

try {
  await runUnit(client, async (session) => {
    await db.command(commandA, { session });
  });
} catch (err) {
  // Log and decide whether to retry at the application level.
}

await runUnit(client, async (session) => {
  await db.command(commandB, { session });
});
```

This avoids carrying ambiguous local state into later work.

---

### **12. Concurrency-safe retry ownership**

Because `withTransaction()` has no built-in retry loop, retries belong outside the session.

#### **Preferred retry shape**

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

async function retryTransaction(client, work, attempts = 3) {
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

#### **Why this is safer**

Each retry attempt receives:

* a fresh `ClientSession`,
* a fresh `txnNumber` sequence,
* a fresh `isStartingTransaction` flag,
* and a clean local ended-state.

> **Warning**
> The example above only demonstrates ownership structure. It does not implement error-label-aware MongoDB retry policy.

---

### **13. Avoid concurrent mutation of `options` and `txnOptions`**

The constructor and `startTransaction()` store option objects by reference.

#### **Risky pattern**

```js picker
const txnOptions = { label: "initial" };
const session = client.startSession();

session.startTransaction(txnOptions);

txnOptions.label = "changed-after-start";
```

Now:

```js picker
session.txnOptions.label === "changed-after-start"
```

#### **Safer pattern**

```js picker
const session = client.startSession({
  requestId: String(request.id)
});

session.startTransaction({
  label: "checkout"
});
```

For team code, treat options as immutable after passing them to the session.

---

### **14. Concurrency checklist**

Use this checklist when reviewing session-aware code.

| Question                                                                   | Safe answer |
| -------------------------------------------------------------------------- | ----------- |
| Does one async owner clearly create and end the session?                   | Yes         |
| Is the session avoided as a global singleton?                              | Yes         |
| Are transaction commands sequenced with `await`?                           | Yes         |
| Is `Promise.all(...)` avoided for the first commands inside a transaction? | Yes         |
| Are concurrent independent jobs using separate sessions?                   | Yes         |
| Is retry logic creating a fresh session per attempt?                       | Yes         |
| Are ended sessions treated as dead?                                        | Yes         |
| Are cursor and change-stream lifecycles separate from session lifecycle?   | Yes         |
| Are option objects treated as immutable after being passed in?             | Yes         |

---

### **15. Summary**

`ClientSession` is not a concurrent transaction manager. It is a mutable local coordination object.

The safe concurrency model is:

> **one session, one owner, one ordered unit of work.**

For non-transactional commands, concurrent use is not blocked by the source, but lifecycle ownership still matters. For transactions, sequential command ordering is the safest interpretation because `isStartingTransaction` is a shared one-shot flag consumed by the first session-bound command path that reaches `executeCommand(...)`.

Use fresh sessions for independent concurrent work, fresh sessions for retry attempts, and explicit cleanup at the owner boundary.



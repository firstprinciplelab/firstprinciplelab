---
title: Failure Semantics
description: CHAPTER 16 — Failure Semantics, Recovery Boundaries, and Safe Error Handling
section: rawmongo-session
docPath: rawmongo/session
category: Failure Semantics
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why this chapter exists**

`ClientSession` is easy to use when every command succeeds. Its most important production behavior, however, appears when something fails.

This chapter documents the exact failure semantics proven by `session.js` and its surrounding command-injection flow:

* which errors are thrown,
* which cleanup errors are hidden,
* when local flags are reset,
* when abort is skipped,
* and where application code must own recovery.

The central rule is:

> **`ClientSession` cleans up local flags aggressively, but it does not guarantee server-side recovery visibility.**

That design is simple and predictable locally, but it requires disciplined application-side error handling.

---

### **2. Failure semantics at a glance**

| Failure point                                    | What happens locally                                     | What is visible to caller                           | Does session auto-end? |
| ------------------------------------------------ | -------------------------------------------------------- | --------------------------------------------------- | ---------------------- |
| `startTransaction()` called while active         | no state change                                          | throws `Transaction already in progress`            | No                     |
| `startTransaction()` after `endSession()`        | no state change                                          | throws `Session has ended`                          | Already ended          |
| first transactional command fails                | `isStartingTransaction` may already be `false`           | command error propagates from caller’s command path | No                     |
| `commitTransaction()` called with no transaction | no command sent                                          | throws `No transaction in progress`                 | No                     |
| `commitTransaction()` command fails              | `inTransaction = false`, `isStartingTransaction = false` | commit error propagates                             | No                     |
| `abortTransaction()` called with no transaction  | no command sent                                          | throws `No transaction in progress`                 | No                     |
| `abortTransaction()` command fails               | `inTransaction = false`, `isStartingTransaction = false` | abort-command error is swallowed                    | No                     |
| `withTransaction()` callback throws              | abort attempted if `inTransaction` is still true         | original callback error is rethrown                 | No                     |
| `withTransaction()` commit throws                | commit clears `inTransaction`; abort is skipped          | commit error is rethrown                            | No                     |
| `endSession()` command fails                     | `hasEnded = true`                                        | error is swallowed                                  | Already marked ended   |

> **Warning**
> `withTransaction()` does **not** call `endSession()`. Session lifecycle remains caller-owned.

---

### **3. The exact `withTransaction()` error boundary**

`withTransaction(fn, options)` has a small but important structure:

```js picker
this.startTransaction(options);

try {
  const result = await fn(this);
  await this.commitTransaction();
  return result;
} catch (error) {
  if (this.inTransaction) {
    await this.abortTransaction();
  }
  throw error;
}
```

#### **3.1 What is inside the `try` block**

The following are inside the catch boundary:

* the callback,
* the commit call.

#### **3.2 What is outside the `try` block**

This is outside the catch boundary:

```js picker
this.startTransaction(options);
```

So if `startTransaction()` throws, `withTransaction()` does not attempt abort. That is reasonable because no new transaction was started by that failed call.

#### **3.3 Important consequence: commit failure does not trigger abort**

If `commitTransaction()` throws, it has already run its `finally` block:

```js picker
this.inTransaction = false;
this.isStartingTransaction = false;
```

Then control returns to the `catch` inside `withTransaction()`. The catch checks:

```js picker
if (this.inTransaction)
```

Because commit already cleared the flag, abort is skipped.

##### **Runtime meaning**

| Step                           | State                                         |
| ------------------------------ | --------------------------------------------- |
| callback succeeds              | `inTransaction` is still `true`               |
| commit starts                  | command is attempted                          |
| commit fails                   | commit `finally` sets `inTransaction = false` |
| `withTransaction()` catch runs | sees `inTransaction === false`                |
| abort decision                 | skipped                                       |
| thrown error                   | commit error                                  |

> **Warning**
> This helper does not implement commit-retry or post-commit recovery logic.

---

### **4. Failure timeline examples**

#### **4.1 Callback failure**

```js picker
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await db.command(
      {
        insert: "audit",
        documents: [{ event: "demo" }],
        ordered: true
      },
      { session }
    );

    throw new Error("business failure");
  });
} finally {
  session.endSession();
}
```

##### **Timeline**

| Step                                 | Local state / behavior                               |
| ------------------------------------ | ---------------------------------------------------- |
| `withTransaction()` starts           | calls `startTransaction()`                           |
| callback runs                        | application command executes                         |
| callback throws                      | catch block receives `business failure`              |
| catch checks `session.inTransaction` | usually `true`                                       |
| abort attempted                      | `abortTransaction()` sends abort command best-effort |
| abort command fails?                 | error is swallowed                                   |
| final thrown error                   | `business failure`                                   |

##### **What the caller sees**

```text
business failure
```

The caller does not see abort cleanup failure.

---

#### **4.2 Commit failure**

```js picker
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await db.command(
      {
        insert: "audit",
        documents: [{ event: "demo" }],
        ordered: true
      },
      { session }
    );
  });
} finally {
  session.endSession();
}
```

If the commit command fails, the local behavior is different from callback failure.

##### **Timeline**

| Step                       | Local state / behavior                             |
| -------------------------- | -------------------------------------------------- |
| callback succeeds          | no error yet                                       |
| `commitTransaction()` runs | commit command is sent                             |
| commit command throws      | error propagates from commit                       |
| commit `finally`           | clears `inTransaction` and `isStartingTransaction` |
| `withTransaction()` catch  | sees no active transaction                         |
| abort attempted?           | No                                                 |
| final thrown error         | commit error                                       |

##### **What the caller sees**

The caller sees the commit error, not an abort error.

> **Note**
> The code does not prove whether the server committed or did not commit when a commit error is thrown. Application code should treat commit failures as ambiguous unless external verification is performed.

---

#### **4.3 Abort failure**

```js picker
const session = client.startSession();

session.startTransaction();

try {
  await db.command(
    {
      insert: "audit",
      documents: [{ event: "demo" }],
      ordered: true
    },
    { session }
  );

  throw new Error("force abort");
} catch (err) {
  await session.abortTransaction();
  throw err;
} finally {
  session.endSession();
}
```

##### **Timeline**

| Step                      | Local state / behavior         |
| ------------------------- | ------------------------------ |
| transaction starts        | `inTransaction = true`         |
| application error occurs  | caller enters catch            |
| `abortTransaction()` runs | abort command is attempted     |
| abort command throws      | swallowed internally           |
| abort `finally`           | clears local transaction flags |
| original error            | rethrown by caller             |

##### **What the caller sees**

The caller sees only the original error unless application code separately instruments abort attempts.

---

#### **4.4 First command failure**

```js picker
const session = client.startSession();

try {
  session.startTransaction();

  await db.command(
    {
      insert: "users",
      documents: [{ name: "Ada" }],
      ordered: true
    },
    { session }
  );

  await session.commitTransaction();
} catch (err) {
  console.log(session.isStartingTransaction);

  if (session.inTransaction) {
    await session.abortTransaction();
  }

  throw err;
} finally {
  session.endSession();
}
```

##### **Important state detail**

If the command reaches `MongoClient.executeCommand(...)` with the session, `isStartingTransaction` is cleared during command construction before the command result is known.

That means after a failed first command:

| Field                   | Possible value |
| ----------------------- | -------------- |
| `inTransaction`         | `true`         |
| `isStartingTransaction` | `false`        |
| `txnNumber`             | incremented    |
| `hasEnded`              | `false`        |

##### **Interpretation**

`isStartingTransaction === false` proves the session injection path was reached. It does **not** prove the server accepted or completed the command.

---

### **5. Safe manual transaction pattern**

For production code that wants clearer control than `withTransaction()`, use an explicit manual pattern.

```js picker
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
}
```

#### **Why this is the safest local pattern**

| Design choice                             | Why it matches the code                                  |
| ----------------------------------------- | -------------------------------------------------------- |
| `startTransaction()` before command work  | arms local transaction state                             |
| raw `db.command(..., { session })`        | preserves execution options                              |
| `if (session.inTransaction)` before abort | avoids `No transaction in progress` after commit failure |
| `endSession()` in outer `finally`         | session lifecycle is always closed locally               |
| no reliance on helper retry               | matches actual `withTransaction()` behavior              |

---

### **6. Safe `withTransaction()` pattern**

`withTransaction()` is acceptable when the team understands its boundaries.

```js picker
const session = client.startSession();

try {
  const result = await session.withTransaction(async (session) => {
    await db.command(
      {
        insert: "orders",
        documents: [{ number: "A-1002", status: "open" }],
        ordered: true
      },
      { session }
    );

    return { inserted: true };
  });

  console.log(result);
} finally {
  session.endSession();
}
```

#### **Use it when**

| Use case                                        | Fit            |
| ----------------------------------------------- | -------------- |
| simple transaction control flow                 | ✅ Good         |
| callback error should trigger best-effort abort | ✅ Good         |
| caller owns session cleanup                     | ✅ Required     |
| automatic retry is required                     | ❌ Not provided |
| commit ambiguity must be resolved automatically | ❌ Not provided |

---

### **7. Recovery boundaries**

`ClientSession` does not include a complete recovery framework. The boundaries are explicit.

#### **7.1 What the module handles**

| Concern                               | Handled by `ClientSession`? | How                     |
| ------------------------------------- | --------------------------: | ----------------------- |
| duplicate transaction start guard     |                         Yes | throws                  |
| ended-session transaction start guard |                         Yes | throws                  |
| commit command dispatch               |                         Yes | sends admin command     |
| abort command dispatch                |                         Yes | sends admin command     |
| local flag cleanup after commit       |                         Yes | `finally`               |
| local flag cleanup after abort        |                         Yes | `finally`               |
| best-effort session end               |                         Yes | fire-and-forget command |

#### **7.2 What the application must handle**

| Concern                                  | Application-owned? | Why                                                     |
| ---------------------------------------- | -----------------: | ------------------------------------------------------- |
| choosing session-preserving helper paths |                Yes | many helpers lose sessions                              |
| retry policy                             |                Yes | no built-in retries                                     |
| commit ambiguity handling                |                Yes | commit error propagates after local flags clear         |
| logging cleanup failures                 |         Mostly yes | abort/end cleanup errors are swallowed                  |
| ending sessions                          |                Yes | `withTransaction()` does not end sessions               |
| closing cursors and streams              |                Yes | session does not own them                               |
| live deployment compatibility validation |                Yes | source proves local mechanics, not every server outcome |

---

### **8. Recommended error classification**

Since the module does not attach custom error classes, classify failures by **where they occur**.

#### **8.1 Local guard failures**

These are deterministic local misuse signals.

| Error text                                           | Recommended response                                                      |
| ---------------------------------------------------- | ------------------------------------------------------------------------- |
| `Transaction already in progress`                    | fix control flow; avoid starting a nested transaction on the same session |
| `Session has ended`                                  | create a fresh session                                                    |
| `No transaction in progress`                         | remove double commit/abort or guard with `session.inTransaction`          |
| `Client must be connected before running operations` | connect before command execution                                          |
| `Pool is closed`                                     | close the client later                                                    |

#### **8.2 Application callback failures**

These are errors thrown by your own code inside `withTransaction()`.

Recommended response:

* abort is attempted automatically by `withTransaction()` if local transaction state is still active,
* original error is rethrown,
* log the original error,
* do not assume abort failure would be visible.

#### **8.3 Commit failures**

These are special because local transaction state is cleared.

Recommended response:

* treat as an application-level failure requiring explicit handling,
* do not call `abortTransaction()` blindly afterward,
* verify business state externally when necessary,
* create a new session for any follow-up unit of work.

#### **8.4 Abort failures**

Abort command failures are not visible through `abortTransaction()`.

Recommended response:

* treat abort as best-effort,
* design transaction callbacks so the original error is enough for the caller,
* use external logging/tracing around command paths if cleanup visibility matters.

---

### **9. Logging and observability recommendations**

Because cleanup errors can be swallowed, application code should log around the operation boundaries it controls.

#### **9.1 Safe transaction logger**

```js picker
async function runLoggedTransaction(client, db, work, log = console) {
  const session = client.startSession();

  try {
    log.debug?.("rawmongo transaction starting");

    const result = await session.withTransaction(async (session) => {
      return await work(session);
    });

    log.debug?.("rawmongo transaction committed");
    return result;
  } catch (err) {
    log.error?.("rawmongo transaction failed", {
      message: err.message,
      inTransaction: session.inTransaction,
      isStartingTransaction: session.isStartingTransaction,
      hasEnded: session.hasEnded
    });

    throw err;
  } finally {
    session.endSession();
    log.debug?.("rawmongo session end requested");
  }
}
```

#### **9.2 What to avoid logging**

Do not log:

* raw connection URLs,
* full command bodies with sensitive filters,
* credentials,
* unredacted document payloads,
* full session objects if they contain user-provided metadata.

#### **9.3 Useful state to log**

These fields are usually safe and useful:

```js picker
{
  hasEnded: session.hasEnded,
  inTransaction: session.inTransaction,
  txnNumber: session.txnNumber,
  isStartingTransaction: session.isStartingTransaction
}
```

> **Tip**
> `isStartingTransaction` is especially useful. If it remains `true` after the intended first transactional command, that command did not reach the session-preserving execution path.

---

### **10. Anti-patterns and safer replacements**

#### **10.1 Blind abort after commit failure**

##### **Avoid**

```js picker
try {
  await session.commitTransaction();
} catch (err) {
  await session.abortTransaction(); // may throw "No transaction in progress"
  throw err;
}
```

##### **Use**

```js picker
try {
  await session.commitTransaction();
} catch (err) {
  // commitTransaction() already cleared local transaction flags
  throw err;
}
```

Or, if using a shared catch:

```js picker
catch (err) {
  if (session.inTransaction) {
    await session.abortTransaction();
  }

  throw err;
}
```

---

#### **10.2 Relying on `endSession()` to abort**

##### **Avoid**

```js picker
session.startTransaction();

await db.command(command, { session });

session.endSession(); // does not abort the transaction
```

##### **Use**

```js picker
session.startTransaction();

try {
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

#### **10.3 Reusing an ended session**

##### **Avoid**

```js picker
const session = client.startSession();

session.endSession();

await db.command({ ping: 1 }, { session });
```

##### **Use**

```js picker
const session = client.startSession();

try {
  await db.command({ ping: 1 }, { session });
} finally {
  session.endSession();
}
```

Create a new session for a new unit of work.

---

#### **10.4 Hiding a dropped session behind `withTransaction()`**

##### **Avoid**

```js picker
await session.withTransaction(async (session) => {
  await users.insertOne({ name: "Ada" }, { session });
});
```

In this source, `insertOne()` inherits `insertMany()` option replacement behavior, so the write is not the safest session-preserving path.

##### **Use**

```js picker
await session.withTransaction(async (session) => {
  await users.execute(
    {
      insert: users.collectionName,
      documents: [{ name: "Ada" }],
      ordered: true
    },
    { session }
  );
});
```

---

### **11. Safe recovery checklist**

When a transaction-bound operation fails, walk this checklist.

| Question                                                   | Why it matters                                                         |
| ---------------------------------------------------------- | ---------------------------------------------------------------------- |
| Did the intended first command preserve `{ session }`?     | otherwise transaction metadata may not have reached the server         |
| Is `session.inTransaction` still true?                     | determines whether abort can be called without local guard error       |
| Is `session.isStartingTransaction` still true?             | indicates no session-safe command consumed the first-command marker    |
| Did the error occur during callback work or during commit? | callback errors and commit errors have different recovery implications |
| Are you using a helper known to drop or flatten options?   | may explain missing transaction behavior                               |
| Have cursors or change streams been closed?                | session does not own them                                              |
| Has `endSession()` been called?                            | session lifecycle remains caller-owned                                 |
| Is a new unit of work using a fresh session?               | ended or failed sessions should not be reused                          |

---

### **12. Summary**

`ClientSession` has a clear local failure model:

* guard errors throw,
* commit errors propagate,
* abort cleanup errors are swallowed,
* end-session cleanup errors are swallowed,
* local transaction flags are cleared aggressively,
* and `withTransaction()` does not retry or end the session.

The production-safe interpretation is:

> **Use `ClientSession` as a local transaction coordinator, not as a complete recovery engine.**

Application code should own:

* session-safe command selection,
* retry policy,
* commit ambiguity handling,
* logging,
* cursor/stream cleanup,
* and final session lifecycle.

That division of responsibility matches the source and avoids over-promising behavior the module does not implement.


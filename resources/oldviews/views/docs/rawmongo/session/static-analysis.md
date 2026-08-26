---
title: Static Analysis
description: CHAPTER 18 — Static Analysis, Codebase Auditing, and Session-Safety Enforcement
section: rawmongo-session
docPath: rawmongo/session
category: Static Analysis
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Why this chapter exists**

`ClientSession` is straightforward when used directly:

```js
const session = client.startSession();
await db.command(command, { session });
```

The risk appears when a codebase grows and session-aware code spreads across services, repositories, models, builders, migrations, and helper utilities.

This chapter provides a practical audit and enforcement strategy for finding session-risky RawMongo usage before it reaches production.

The governing rule remains:

> **Session safety is proven only when `{ session }` survives as execution metadata into `MongoClient.executeCommand(...)`.**

So the static-analysis goal is not merely to find the word `session`. It is to find whether session-bearing code uses approved RawMongo paths.

---

# **2. Audit objective**

A codebase audit for `ClientSession` should answer five questions:

| Question                                              | Why it matters                                             |
| ----------------------------------------------------- | ---------------------------------------------------------- |
| Where are driver sessions created?                    | Sessions should start with `client.startSession()`         |
| Where are transactions started?                       | Transaction flows need stricter helper rules               |
| What is the first command after `startTransaction()`? | It should be a session-preserving path                     |
| Are risky helpers called with `{ session }`?          | This often indicates a false sense of transaction safety   |
| Are sessions ended by the owner?                      | Lifecycle should be explicit and local to the unit of work |

The audit should produce one of three outcomes for each session-aware call site:

| Outcome         | Meaning                                                |
| --------------- | ------------------------------------------------------ |
| ✅ Approved      | Uses a proven session-preserving path                  |
| ⚠️ Needs review | Session behavior depends on context or split lifecycle |
| ❌ Replace       | Uses a known session-losing or session-flattening path |

---

# **3. Approved pattern catalogue for static checks**

Static rules should recognize these as approved patterns.

## **3.1 Session creation**

```js
const session = client.startSession();
```

or:

```js
const session = client.startSession(options);
```

Approved because `MongoClient.startSession(options)` returns a `ClientSession`.

## **3.2 Safe command dispatch**

```js
await db.command(command, { session });
```

```js
await db.executeDbAdminCommand(command, { session });
```

```js
await db.admin().command(command, { session });
```

```js
await collection.execute(command, { session });
```

These are the strongest static approval targets because they preserve the execution-options object directly.

## **3.3 Safe cursor-backed read dispatch**

```js
collection.find(filter, { session });
```

```js
collection.findOne(filter, { session });
```

```js
collection.aggregate(pipeline, { session });
```

```js
db.aggregate(pipeline, { session });
```

```js
collection.watch(pipeline, { session });
```

These are approved for setup and iteration because they are cursor-backed and preserve options into initialization and `getMore`.

> **Note**
> `findOne(...)` is still classified as split behavior because the read path is session-aware, but the cursor cleanup command does not reuse the session options.

---

# **4. Red-list patterns to flag**

These calls should be flagged when they appear inside transaction-critical code or when passed `{ session }`.

## **4.1 Collection write helpers**

Flag these:

```js
collection.insertOne(doc, { session });
collection.insertMany(docs, { session });
collection.updateOne(filter, update, { session });
collection.updateMany(filter, update, { session });
collection.replaceOne(filter, replacement, { session });
collection.deleteOne(filter, { session });
collection.deleteMany(filter, { session });
collection.remove(filter, { session });
collection.bulkWrite(operations, { session });
```

## **Why**

The current source does not consistently preserve caller execution options through these helper paths.

## **Approved replacement**

```js
await collection.execute(command, { session });
```

---

## **4.2 Count, distinct, and find-and-modify helpers**

Flag these:

```js
collection.countDocuments(filter, { session });
collection.estimatedDocumentCount({ session });
collection.distinct(key, filter, { session });

collection.findOneAndUpdate(filter, update, { session });
collection.findOneAndReplace(filter, replacement, { session });
collection.findOneAndDelete(filter, { session });
collection.findAndModify({ session, ...options });
```

## **Why**

These helpers either flatten options into command bodies or dispatch without preserving the third execution-options argument.

## **Approved replacements**

```js
await db.command(
  { count: collection.collectionName, query: filter },
  { session }
);
```

```js
await collection.execute(
  { distinct: collection.collectionName, key, query: filter },
  { session }
);
```

```js
await collection.execute(
  {
    findAndModify: collection.collectionName,
    query: filter,
    update,
    new: true
  },
  { session }
);
```

---

## **4.3 ORM and query-builder write paths**

Flag these inside transaction-aware code:

```js
await User.create(attrs, { session });
await user.save({ session });
await user.delete({ session });

await Mongo.table("users").insert(data);
await Mongo.table("users").update(data);
await Mongo.table("users").delete();
await Mongo.table("users").count();
```

## **Why**

The high-level ORM and query-builder surfaces eventually route through helpers that are not the safest session-preserving command paths.

## **Approved replacement**

```js
const users = User.native();

await users.execute(
  {
    insert: users.collectionName,
    documents: [attrs],
    ordered: true
  },
  { session }
);
```

or:

```js
const users = Mongo.collection("users");

await users.execute(command, { session });
```

---

# **5. Static grep audit**

A lightweight first-pass audit can be done with simple text search.

> **Tip**
> These commands are examples for application repositories that consume RawMongo. They are not RawMongo runtime APIs.

## **5.1 Find all session creation sites**

```bash
grep -R "startSession" ./src ./app ./services
```

Review every result and confirm the session has a clear owner and a cleanup path.

## **5.2 Find transaction boundaries**

```bash
grep -R "startTransaction\|withTransaction\|commitTransaction\|abortTransaction" ./src ./app ./services
```

For each transaction flow, identify the first application command after `startTransaction()` or inside the `withTransaction()` callback.

## **5.3 Find suspicious `{ session }` helper usage**

```bash
grep -R "{[[:space:]]*session[[:space:]]*}" ./src ./app ./services
```

Then classify every match:

| Match type                                        | Action                        |
| ------------------------------------------------- | ----------------------------- |
| `db.command(..., { session })`                    | approve                       |
| `collection.execute(..., { session })`            | approve                       |
| `find` / `aggregate` / `watch` with `{ session }` | approve or note split cleanup |
| write helper with `{ session }`                   | replace                       |
| model save/create/delete with `{ session }`       | replace                       |
| query-builder write path                          | replace                       |

## **5.4 Find risky helper names**

```bash
grep -R "\.insertOne\|\.insertMany\|\.updateOne\|\.updateMany\|\.deleteOne\|\.deleteMany\|\.countDocuments\|\.findOneAndUpdate" ./src ./app ./services
```

This catches risky calls even when `{ session }` is passed through a variable:

```js
const options = { session };
await users.updateOne(filter, update, options);
```

---

# **6. AST-level lint strategy**

Text search is useful, but it misses indirect calls. For larger codebases, prefer an AST lint rule.

## **6.1 Rule: ban unsafe helpers when session is present**

### **Detect**

A call expression where:

* callee property name is in the unsafe list,
* and any argument object contains a `session` property,
* or any argument identifier is named `options`, `opts`, `sessionOptions`, or similar in a transaction-scoped function.

### **Unsafe method names**

```js
const UNSAFE_SESSION_HELPERS = new Set([
  "insertOne",
  "insertMany",
  "bulkWrite",
  "updateOne",
  "updateMany",
  "replaceOne",
  "deleteOne",
  "deleteMany",
  "remove",
  "countDocuments",
  "estimatedDocumentCount",
  "distinct",
  "findOneAndUpdate",
  "findOneAndReplace",
  "findOneAndDelete",
  "findAndModify",
  "save",
  "delete",
  "create"
]);
```

### **Report message**

```text
RawMongo session may not be preserved by this helper. Use db.command(..., { session }) or collection.execute(..., { session }) for transaction-critical code.
```

## **6.2 Rule: require cleanup after `startSession()`**

### **Detect**

A variable initialized from `.startSession(...)` with no nearby `.endSession()`.

### **Approved shape**

```js
const session = client.startSession();

try {
  // work
} finally {
  session.endSession();
}
```

### **Report message**

```text
RawMongo ClientSession should be ended by its owner in a finally block.
```

## **6.3 Rule: warn on `Promise.all` inside transaction callbacks**

### **Detect**

A `Promise.all(...)` inside:

```js
session.withTransaction(async (session) => {
  // ...
});
```

or after:

```js
session.startTransaction();
```

before commit/abort.

### **Why**

Parallel commands share `isStartingTransaction`, which is a one-shot mutable flag.

### **Report message**

```text
Avoid parallel first commands on the same RawMongo ClientSession inside a transaction. Sequence transaction commands with await unless ordering is explicitly safe.
```

---

# **7. Transaction first-command audit**

The most important transaction audit is identifying the first command after transaction start.

## **7.1 Manual review pattern**

For this code:

```js
await session.withTransaction(async (session) => {
  await users.insertOne(doc, { session });
  await users.updateOne(filter, update, { session });
});
```

The review should fail because the first intended command is `insertOne(...)`, which is not the approved transaction-safe write path.

## **Approved rewrite**

```js
await session.withTransaction(async (session) => {
  await users.execute(
    {
      insert: users.collectionName,
      documents: [doc],
      ordered: true
    },
    { session }
  );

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
});
```

## **7.2 Runtime assertion for the first command**

Static analysis should be paired with a lightweight integration assertion in tests.

```js
session.startTransaction();

await users.execute(
  {
    insert: users.collectionName,
    documents: [{ name: "Ada" }],
    ordered: true
  },
  { session }
);

if (session.isStartingTransaction) {
  throw new Error("The first transaction command did not preserve the session");
}
```

This is high-signal because `isStartingTransaction` is cleared only when a session-bound transaction command reaches the injection path.

---

# **8. Repository-layer enforcement**

The easiest way to enforce session safety is to hide raw convenience helpers behind a repository API.

## **8.1 Approved repository skeleton**

```js
export class UserRepository {
  constructor(db) {
    this.users = db.collection("users");
  }

  async insertOneTx(doc, session) {
    return this.users.execute(
      {
        insert: this.users.collectionName,
        documents: [doc],
        ordered: true
      },
      { session }
    );
  }

  async updateOneTx(filter, update, session) {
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

  async deleteOneTx(filter, session) {
    return this.users.execute(
      {
        delete: this.users.collectionName,
        deletes: [{ q: filter, limit: 1 }],
        ordered: true
      },
      { session }
    );
  }

  findActive(session) {
    return this.users.find({ active: true }, { session });
  }
}
```

## **8.2 Why this helps**

The service layer no longer chooses between safe and unsafe RawMongo helpers. It receives only session-safe methods.

```js
await session.withTransaction(async (session) => {
  await userRepository.insertOneTx({ email: "ada@example.com" }, session);
  await userRepository.updateOneTx({ email: "ada@example.com" }, { $set: { active: true } }, session);
});
```

---

# **9. Model-layer enforcement**

If an application uses `Model`, enforce the rule that models are for domain behavior, not transaction dispatch.

## **9.1 Approved model pattern**

```js
class User extends Model {}

async function createUserInTransaction(client, attrs) {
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

## **9.2 Banned model pattern inside transactions**

```js
await session.withTransaction(async (session) => {
  await User.create(attrs, { session });
});
```

## **Reason**

`User.create(...)` routes through model save logic and collection helper writes. It does not provide the same source-proven session preservation as `User.native().execute(...)`.

---

# **10. CI gate design**

A practical CI gate should combine static and runtime checks.

## **10.1 Static gate**

Fail CI when transaction files contain red-list helpers with session-like arguments.

Example rule categories:

| Rule                                                          | Severity         |
| ------------------------------------------------------------- | ---------------- |
| `insertOne(..., { session })` inside transaction code         | error            |
| `updateOne(..., { session })` inside transaction code         | error            |
| `deleteOne(..., { session })` inside transaction code         | error            |
| `Model.create(..., { session })` inside transaction code      | error            |
| `Mongo.table(...).update(...)` inside transaction code        | error            |
| `withTransaction(...)` callback containing `Promise.all(...)` | warning or error |
| `startSession()` without `finally { session.endSession(); }`  | warning or error |

## **10.2 Runtime smoke gate**

At least one integration test should assert that approved paths consume the first-command marker.

```js
const session = client.startSession();

try {
  session.startTransaction();

  await db.command(
    {
      insert: "session_smoke_tests",
      documents: [{ ok: true }],
      ordered: true
    },
    { session }
  );

  if (session.isStartingTransaction) {
    throw new Error("Approved session path did not consume transaction start flag");
  }

  await session.abortTransaction();
} finally {
  session.endSession();
}
```

## **10.3 Regression gate for known unsafe helpers**

A separate test can intentionally prove that risky helpers are not used for transaction correctness.

```js
const session = client.startSession();

try {
  session.startTransaction();

  await collection.insertOne({ unsafePathProbe: true }, { session });

  if (!session.isStartingTransaction) {
    throw new Error("insertOne behavior changed; update RawMongo session documentation and audit rules");
  }

  await session.abortTransaction();
} finally {
  session.endSession();
}
```

> **Warning**
> This regression test is about documenting current behavior. If the helper is later fixed to preserve sessions, the test should change together with the documentation and lint rules.

---

# **11. Audit report template**

Teams can use the following report structure when adopting `ClientSession`.

```md
# RawMongo ClientSession Audit Report

## Scope
- Repository:
- Branch / commit:
- Services reviewed:
- RawMongo module: src/rawmongo/driver/session.js

## Session creation sites
| File | Function | Owner | Cleanup present? | Notes |
|---|---|---|---|---|

## Transaction flows
| File | Function | First command | Approved path? | Notes |
|---|---|---|---|---|

## Risky helper usage
| File | Line | Helper | Session argument? | Replacement |
|---|---:|---|---|---|

## Cursor / stream lifecycle
| File | Resource | Closed explicitly? | Notes |
|---|---|---|---|

## Required changes
| Priority | Change |
|---|---|

## Signoff
- Reviewer:
- Date:
```

This makes session safety reviewable without requiring every reviewer to re-read the full driver implementation.

---

# **12. Rollout plan for existing applications**

## **Phase 1 — Inventory**

Find all:

* `startSession`
* `withTransaction`
* `startTransaction`
* `{ session }`
* red-list helper calls

## **Phase 2 — Classify**

Classify every session-bearing operation as:

* approved,
* split,
* unsafe,
* or unknown.

## **Phase 3 — Replace unsafe transaction paths**

Replace unsafe writes and atomic helpers with:

```js
db.command(..., { session })
```

or:

```js
collection.execute(..., { session })
```

## **Phase 4 — Add runtime smoke tests**

Prove the intended first transaction command consumes `isStartingTransaction`.

## **Phase 5 — Add static enforcement**

Prevent future regressions with lint rules, grep checks, or code-review gates.

## **Phase 6 — Document local standards**

Add a short internal standard:

```md
RawMongo transaction code must use client.startSession(), db.command(), collection.execute(), or cursor-backed read paths. Collection convenience writes and Model.create/save/delete are not approved inside transactions.
```

---

# **13. Summary**

`ClientSession` correctness is enforceable if the team audits for the right thing.

Do not merely search for the word `session`. Search for whether session-bearing calls stay on proven execution paths.

The best enforcement strategy is layered:

1. **static scan** for risky helper usage,
2. **repository wrappers** that expose only approved transaction methods,
3. **runtime smoke tests** that check `isStartingTransaction`,
4. **code-review rules** that ban unsafe helpers inside transaction code,
5. **clear ownership** for session cleanup.

That turns RawMongo’s local session object into a reliable production practice without pretending that every helper in the stack is equally session-aware.


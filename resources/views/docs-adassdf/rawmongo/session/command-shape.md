---
title: Command-Shape Appendix
description: CHAPTER 15 — Command-Shape Appendix and Option-Flow Taxonomy
section: rawmongo-session
docPath: rawmongo/session
category: Command-Shape Appendix
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why this appendix matters**

The most reliable way to understand `ClientSession` is to stop thinking in terms of “which API name sounds session-aware” and start thinking in terms of **command shape**.

In this codebase, every helper eventually falls into one of a few transport patterns:

* it **passes execution options through cleanly**,
* it **flattens options into the command body**,
* it **replaces execution options entirely**,
* it has **split behavior** across multiple internal steps,
* or it **duplicates** option data in both the command body and the execution-options argument.

That classification is more useful than method names when you need to predict whether `options.session` will actually survive to `MongoClient.executeCommand(dbName, command, options)`.

> **Tip**
> For `ClientSession`, the most important question is never “does this helper accept an `options` object?”
> It is: **“does this helper preserve the third argument to `executeCommand(...)`?”**

---

### **2. Transport taxonomy**

#### **2.1 Pass-through helpers**

These helpers preserve execution options exactly where `MongoClient.executeCommand(...)` expects them.

| Pattern                        | Example                                          | Session result                                        |
| ------------------------------ | ------------------------------------------------ | ----------------------------------------------------- |
| direct command pass-through    | `db.command(command, options)`                   | session preserved                                     |
| direct admin pass-through      | `admin.command(command, options)`                | session preserved                                     |
| direct collection pass-through | `collection.execute(command, options)`           | session preserved                                     |
| cursor-backed setup            | `find(..., options)` / `aggregate(..., options)` | session preserved during initialization and `getMore` |

##### **Canonical shape**

```js picker
return client.executeCommand(dbName, command, options);
```

This is the safest pattern in the entire driver.

---

#### **2.2 Flattening helpers**

These helpers spread option keys into the command body, then dispatch the command **without** preserving the third execution-options argument.

| Pattern                 | Example                              | Session result                          |
| ----------------------- | ------------------------------------ | --------------------------------------- |
| command-body flattening | `countDocuments(filter, options)`    | session lost as execution metadata      |
| command-body flattening | `distinct(key, filter, options)`     | session lost                            |
| command-body flattening | `db.createCollection(name, options)` | session flattened into the command body |
| command-body flattening | `findOneAndUpdate(...)`              | session flattened or dropped            |

##### **Canonical shape**

```js picker
const cmd = { someCommand: 1, ...options };
return this.execute(cmd);
```

This is the main reason many helpers are not transaction-safe.

---

#### **2.3 Replacing helpers**

These helpers do not merely flatten options. They replace the execution-options object with a new internal one.

| Pattern                              | Example                     | Session result                  |
| ------------------------------------ | --------------------------- | ------------------------------- |
| internal OP_MSG doc sequence payload | `insertMany(docs, options)` | session discarded               |
| derived write wrapper                | `insertOne(doc, options)`   | inherits `insertMany(...)` loss |

##### **Canonical shape**

```js picker
return this.execute(cmd, {
  documents: preparedDocs,
  identifier: "documents"
});
```

This is why `{ session }` passed into `insertMany(...)` never reaches the session injector.

---

#### **2.4 Split helpers**

These helpers preserve the session on one internal step but not another.

| Pattern                       | Example                                    | Session result                                                |
| ----------------------------- | ------------------------------------------ | ------------------------------------------------------------- |
| query + cleanup split         | `findOne(filter, options)`                 | `find` preserves session, `killCursors` close does not        |
| cursor lifecycle split        | `cursor.next()` / `_getMore()` / `close()` | read path preserves session, close path does not              |
| change stream lifecycle split | `watch(..., options)` then `close()`       | setup preserves session, close inherits cursor close behavior |

Split helpers are important because they are neither fully safe nor fully unsafe.

---

#### **2.5 Duplicating helpers**

These helpers put option keys into both places:

* inside the command body,
* and as the third execution-options argument.

| Pattern                                | Example                                   | Session result                                   |
| -------------------------------------- | ----------------------------------------- | ------------------------------------------------ |
| duplicated command + execution options | `Admin.validateCollection(name, options)` | session preserved, but option duplication exists |

This is unusual, but it is still better for sessions than flattening-only helpers because the execution-options argument remains intact.

---

### **3. The exact command pipeline**

Every session-relevant command in this driver passes through three distinct stages.

#### **3.1 Stage 1 — helper builds a command**

A helper builds some initial command object.

##### **Example**

```js picker
const cmd = {
  update: this.collectionName,
  updates: [
    {
      q: filter,
      u: update,
      upsert: options.upsert || false,
      multi: options.multi || false
    }
  ],
  ordered: options.ordered ?? true
};
```

At this stage there is usually **no `$db`**, and there may or may not be a separate `options` object left.

---

#### **3.2 Stage 2 — `MongoClient.executeCommand(...)` injects driver metadata**

`executeCommand(...)` always starts by building:

```js picker
const finalCommand = { ...command, $db: dbName };
```

If `options.session` exists, it then injects:

```js picker
finalCommand.lsid = { id: session.id };
```

If the session is in a transaction, it also injects:

```js picker
finalCommand.txnNumber = new BSON.Long(session.txnNumber);
finalCommand.autocommit = false;
```

And if `session.isStartingTransaction` is still `true`, it also injects:

```js picker
finalCommand.startTransaction = true;
session.isStartingTransaction = false;
```

> **Warning**
> The first-command flag is consumed **before** the command result is known.

---

#### **3.3 Stage 3 — low-level transport encodes the message**

At the protocol layer:

* the main command becomes **Section 0** of an OP_MSG,
* optional bulk document sequences become **Section 1** when `options.documents` and `options.identifier` are provided.

That means the third execution-options argument is not only for sessions. It is also where insert-style bulk payloads and cursor lazy-document behavior are carried to lower layers.

---

### **4. Exact worked command shapes**

This section shows the most important end-to-end shapes.

---

#### **4.1 Safe non-transactional session command**

##### **Application call**

```js picker
await db.command({ ping: 1 }, { session });
```

##### **Helper-built command**

```js picker
{ ping: 1 }
```

##### **Final command inside `executeCommand(...)`**

```js picker
{
  ping: 1,
  $db: "app",
  lsid: { id: session.id }
}
```

##### **Why this is safe**

`db.command(...)` preserves the third argument, so session injection happens exactly once and in the right place.

---

#### **4.2 First transactional write on a safe path**

##### **Application call**

```js picker
session.startTransaction();

await db.command(
  {
    insert: "users",
    documents: [{ name: "Ada" }],
    ordered: true
  },
  { session }
);
```

##### **Local session state before dispatch**

```js picker
{
  inTransaction: true,
  txnNumber: 1,
  isStartingTransaction: true
}
```

##### **Final command inside `executeCommand(...)`**

```js picker
{
  insert: "users",
  documents: [{ name: "Ada" }],
  ordered: true,
  $db: "app",
  lsid: { id: session.id },
  txnNumber: Long(1),
  autocommit: false,
  startTransaction: true
}
```

##### **Local session state after dispatch begins**

`isStartingTransaction` becomes `false`.

> **Note**
> In this codebase, that flag flip happens during command construction, not after confirmed success.

---

#### **4.3 Commit as the first session-bound transaction command**

This is allowed by the current implementation.

##### **Application call**

```js picker
session.startTransaction();
await session.commitTransaction();
```

##### **Final command shape**

```js picker
{
  commitTransaction: 1,
  $db: "admin",
  lsid: { id: session.id },
  txnNumber: Long(1),
  autocommit: false,
  startTransaction: true
}
```

##### **Why this is surprising**

Because `startTransaction()` is local-only, commit can accidentally become the first session-bound command if no earlier safe command used the session.

---

#### **4.4 `insertMany(...)` and why the session disappears**

##### **Application call**

```js picker
await collection.insertMany(
  [{ name: "Ada" }],
  { session, ordered: true }
);
```

##### **Collection helper behavior**

`insertMany(...)` builds:

```js picker
const cmd = {
  insert: this.collectionName,
  ordered: options.ordered ?? true
};
```

and dispatches with:

```js picker
{
  documents: preparedDocs,
  identifier: "documents"
}
```

##### **Final command inside `executeCommand(...)`**

```js picker
{
  insert: "users",
  ordered: true,
  $db: "app"
}
```

##### **Section 1 payload**

The actual documents travel separately as an OP_MSG document sequence under:

```js picker
identifier: "documents"
```

##### **Why the session is lost**

Because the third argument is no longer `{ session, ... }`. It has been replaced with `{ documents, identifier }`.

> **Warning**
> This is the clearest example of a helper that is operationally correct for bulk payload framing but not session-correct for transactions.

---

#### **4.5 `find(...)` with session and lazy cursor transport**

##### **Application call**

```js picker
const cursor = collection.find(
  { active: true },
  { session, batchSize: 100, comment: "audit-read" }
);
await cursor.next();
```

##### **Find command builder output**

`FindCursor._buildFindCommand()` removes `session` from the command body and returns:

```js picker
{
  find: "users",
  filter: { active: true },
  batchSize: 100,
  comment: "audit-read"
}
```

##### **Execution options built by `_initialize()`**

```js picker
{
  session,
  batchSize: 100,
  comment: "audit-read",
  lazyDocuments: true
}
```

##### **Final command inside `executeCommand(...)`**

```js picker
{
  find: "users",
  filter: { active: true },
  batchSize: 100,
  comment: "audit-read",
  $db: "app",
  lsid: { id: session.id }
}
```

##### **Why this path is special**

The cursor path is correctly split:

* command-level options like `batchSize` and `comment` stay in the command body,
* session stays in execution options,
* `lazyDocuments: true` is added only for the transport path.

That is the cleanest high-level read path in the driver.

---

#### **4.6 Aggregation cursor shape differs slightly from `find(...)`**

##### **Application call**

```js picker
const cursor = collection.aggregate(
  [{ $match: { active: true } }],
  { session, batchSize: 100, noCursorTimeout: true }
);
```

##### **Aggregation command builder output**

`AggregationCursor._buildAggCommand()` removes both:

* `session`
* `noCursorTimeout`

and builds:

```js picker
{
  aggregate: "users",
  pipeline: [{ $match: { active: true } }],
  cursor: { batchSize: 100 },
  batchSize: 100
}
```

##### **Execution options**

```js picker
{
  session,
  batchSize: 100,
  noCursorTimeout: true,
  lazyDocuments: true
}
```

##### **Important consequence**

Unlike the `find(...)` path, `noCursorTimeout` is explicitly stripped from the aggregation command builder in this file.

> **Warning**
> That does not make the call invalid, but it does mean aggregation option forwarding is not identical to find option forwarding.

---

#### **4.7 `findOne(...)` split behavior**

##### **Application call**

```js picker
await collection.findOne({ email: "ada@example.com" }, { session });
```

##### **Internal steps**

1. `find(filter, options).limit(1)`
2. `await cursor.next()`
3. `await cursor.close()`

##### **Session result**

| Step                                 | Session behavior |
| ------------------------------------ | ---------------- |
| initial `find`                       | preserved        |
| later `killCursors` during `close()` | not preserved    |

##### **Why this matters**

The read itself is session-aware. The cleanup command is not.

---

#### **4.8 `Admin.validateCollection(...)` duplicated-shape behavior**

##### **Application call**

```js picker
await db.admin().validateCollection("users", { session, full: true });
```

##### **Built command**

```js picker
{
  validate: "users",
  session,
  full: true
}
```

##### **Execution call**

```js picker
executeCommand(this.db.databaseName, cmd, options)
```

##### **Result**

`options.session` is still present for injection, but the command body also contains the spread option keys.

##### **Why this is notable**

It preserves sessions better than flattened helpers, but it is not as clean as a pure pass-through helper.

---

### **5. Execution-options key reference**

Only a small subset of third-argument execution-option keys has direct low-level meaning in the shown driver stack.

| Execution option key | Consumed by                       | Meaning in this codebase                                |
| -------------------- | --------------------------------- | ------------------------------------------------------- |
| `session`            | `MongoClient.executeCommand(...)` | enables `lsid` and transaction field injection          |
| `documents`          | protocol encode path              | OP_MSG Section 1 document sequence payload              |
| `identifier`         | protocol encode path              | document sequence field name, for example `"documents"` |
| `lazyDocuments`      | pool / cursor path                | defers BSON materialization for cursor batches          |
| `requestId`          | protocol encode path              | manual request id override                              |
| `moreToCome`         | protocol encode path              | OP_MSG flag                                             |
| `exhaustAllowed`     | protocol encode path              | OP_MSG flag                                             |

All other keys passed as execution options are only meaningful if some helper already copied them into the command body.

> **Tip**
> For practical reading: the third argument in this driver is mostly about **session**, **bulk payload framing**, and **cursor transport behavior**.

---

### **6. Safe rewrite heuristics**

When reviewing code, the fastest safe rewrite rules are these.

#### **6.1 If a helper spreads `...options` into the command body**

Assume `{ session }` is **not** being preserved correctly.

##### **Rewrite**

Use:

```js picker
await db.command(command, { session });
```

or:

```js picker
await collection.execute(command, { session });
```

---

#### **6.2 If a helper replaces the third argument**

Assume `{ session }` is gone unless it is explicitly re-added.

##### **Rewrite**

Keep the document sequence idea, but call a pass-through API directly.

---

#### **6.3 If a helper has multiple internal steps**

Check each one separately.

Typical split example:

* query/setup path may preserve session,
* cleanup path may not.

---

### **7. The cleanest mental model**

The driver becomes much easier to reason about if you classify every API call with one question:

> **What happens to the third argument before `executeCommand(...)` is reached?**

From that question, most behaviors fall out immediately:

* preserved third argument → session works,
* flattened options → session lost,
* replaced options → session lost,
* split internal flow → mixed behavior,
* duplicated flow → session preserved, but command body may contain extra option data.

---

### **8. Summary**

This chapter reduces the whole `ClientSession` integration problem to a transport rule:

> **Session correctness in RawMongo is command-shape correctness.**

The safest paths are the ones whose shape stays simple:

* `db.command(command, { session })`
* `admin.command(command, { session })`
* `collection.execute(command, { session })`
* cursor-backed `find(...)` and `aggregate(...)` for read flows

The unsafe paths are the ones that mutate the call contract before it reaches `executeCommand(...)`:

* flattening helpers,
* replacing helpers,
* and multi-step helpers with split cleanup behavior.

That command-shape lens is the most upgrade-safe way to interpret this module and its neighbors.



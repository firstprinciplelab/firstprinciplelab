---
title: Production Adoption Playbook
description: CHAPTER 12 — Production Adoption Playbook, Governance, and Final Recommendations
section: rawmongo-session
docPath: rawmongo/session
category: Production Adoption Playbook
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why this chapter matters**

This chapter turns the proven behavior of `ClientSession` into a **team-ready production standard**.

The key implementation truth is simple: `ClientSession` owns local session and transaction state, but the actual wire-level session behavior only appears when a call path reaches `MongoClient.executeCommand(dbName, command, options)` with `options.session` intact. `MongoClient.startSession()` creates the session, `withTransaction()` is only a thin convenience wrapper, and `endSession()` is fire-and-forget.  

That means RawMongo session correctness is not mainly a constructor problem. It is a **routing and governance problem**.

> **Warning**
> `MongoClient.connect()` auto-wires `Model` and `Mongo` to the connected client and default database, but that convenience wiring does **not** change the session behavior of higher-level helpers. `Model.create()`, `model.save()`, `model.delete()`, and many collection convenience writes still inherit the same helper-path limitations discussed in earlier chapters.   

---

### **2. Executive standard**

The safest enterprise rule for this module is:

> **Start sessions on `MongoClient`, perform transaction-critical work only on session-preserving driver paths, and treat ORM/query-builder layers as convenience layers rather than transaction authorities.**

#### **Decision table**

| Requirement                    | Team standard                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------- |
| Create a driver session        | `client.startSession()`                                                         |
| First command in a transaction | `db.command(...)` or `collection.execute(...)`                                  |
| Session-bound read path        | `find(...)`, `aggregate(...)`, or `watch(...)` with `{ session }`               |
| Session-bound admin command    | `db.admin().command(...)` or `db.executeDbAdminCommand(...)`                    |
| Model-aware transaction        | `Model.native()` plus raw collection commands                                   |
| Mongo facade usage             | `Mongo.collection(name)` is acceptable because it returns a raw `Collection`    |
| Retry policy                   | application-owned; do not assume `withTransaction()` retries                    |
| Cleanup order                  | close cursor/stream, settle transaction, call `endSession()`, close client last |

---

### **3. Approved usage policy**

The paths below are the safest approved surfaces for session-aware application code. They are the paths that preserve execution options in a way that allows `MongoClient.executeCommand(...)` to inject `lsid`, transaction fields, and the first-command `startTransaction` flag.    

#### **3.1 Green-list surfaces**

| Surface                                          | Status      | Why it is approved                          |
| ------------------------------------------------ | ----------- | ------------------------------------------- |
| `client.startSession()`                          | ✅ Confirmed | direct session factory                      |
| `db.command(command, { session })`               | ✅ Confirmed | forwards execution options directly         |
| `db.executeDbAdminCommand(command, { session })` | ✅ Confirmed | direct admin command path                   |
| `db.admin().command(command, { session })`       | ✅ Confirmed | direct admin command path                   |
| `collection.execute(command, { session })`       | ✅ Confirmed | direct collection command path              |
| `collection.find(filter, { session })`           | ✅ Confirmed | cursor-backed read path                     |
| `collection.aggregate(pipeline, { session })`    | ✅ Confirmed | cursor-backed aggregation path              |
| `collection.watch(pipeline, { session })`        | ✅ Confirmed | change stream built from aggregation cursor |
| `db.aggregate(pipeline, { session })`            | ✅ Confirmed | DB-level aggregation cursor                 |
| `db.watch(pipeline, { session })`                | ✅ Confirmed | change stream path                          |
| `client.watch(pipeline, { session })`            | ✅ Confirmed | cluster-level change stream path            |
| `Model.native()`                                 | ✅ Confirmed | returns the raw driver `Collection`         |
| `Mongo.collection(name, options)`                | ✅ Confirmed | returns the raw driver `Collection`         |

#### **3.2 Conditional surfaces**

| Surface                                       | Status         | Condition                                                                  |
| --------------------------------------------- | -------------- | -------------------------------------------------------------------------- |
| `session.withTransaction(fn, options)`        | ⚠️ Conditional | good for control flow, but it does **not** retry                           |
| `collection.findOne(filter, { session })`     | ⚠️ Conditional | query path is session-aware; follow-up close path is separate              |
| `Admin.validateCollection(name, { session })` | ⚠️ Conditional | preserves execution options, but also merges options into the command body |
| evented `watch(...).on('change', ...)`        | ⚠️ Conditional | valid, but auto-starts streaming and requires explicit close               |

> **Tip**
> For review purposes, treat `db.command(...)` and `collection.execute(...)` as the two “gold standard” write surfaces.

---

### **4. Disallowed patterns in transaction-critical code**

The following APIs are convenient, but they should be treated as **red-list** surfaces inside transaction-bound code in the current RawMongo implementation. They either flatten options into the command body, replace execution options with internal payload options, or omit the third execution-options argument entirely.     

#### **4.1 Red-list surfaces**

| Surface                                                                                                        | Why it is disallowed for transaction-critical work                                    |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `collection.insertOne(...)`                                                                                    | delegates to `insertMany(...)`, which discards caller execution options               |
| `collection.insertMany(...)`                                                                                   | uses internal `{ documents, identifier }` execution options instead of caller options |
| `collection.bulkWrite(...)`                                                                                    | routes through the same unsafe insert/update/delete helpers                           |
| `collection.updateOne(...)` / `updateMany(...)` / `replaceOne(...)`                                            | `_update()` dispatches without caller execution options                               |
| `collection.deleteOne(...)` / `deleteMany(...)` / `remove(...)`                                                | `_delete()` dispatches without caller execution options                               |
| `collection.countDocuments(...)` / `estimatedDocumentCount(...)`                                               | flattens options into the command body                                                |
| `collection.distinct(...)`                                                                                     | flattens options into the command body                                                |
| `collection.findOneAndUpdate(...)` / `findOneAndReplace(...)` / `findOneAndDelete(...)` / `findAndModify(...)` | command options are merged into the command body; execution options are not preserved |
| `QueryBuilder.insert()` / `update()` / `delete()` / `increment()` / `decrement()` / `count()`                  | builder write/count APIs do not expose a stable session surface                       |
| `Mongo.table(name)...` write flows                                                                             | inherit query-builder limitations                                                     |
| `Model.create(...)` / `model.save(...)` / `model.delete(...)`                                                  | inherit collection helper write limitations                                           |
| package-root `session` export                                                                                  | this is a different subsystem, not driver `ClientSession`                             |

> **Warning**
> The package root exports `session`, `SessionManager`, `MemoryStore`, `NativeStore`, and `MongoStore`, but those are application/session-store utilities, not `ClientSession`. Driver transactions must start with `MongoClient.startSession()`. 

---

### **5. Migration map**

When a codebase already uses convenience helpers, the safest migration strategy is **not** to patch helper behavior ad hoc. Replace the transaction-critical path with explicit driver commands.

The table below is the recommended migration map for this module. `Model.native()` and `Mongo.collection(...)` are especially useful here because they let you keep model/facade ergonomics while switching the actual transport path to a session-safe driver surface.  

#### **5.1 Recommended replacements**

| Current call                                         | Approved replacement                                                                                                                                      |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `collection.insertOne(doc, { session })`             | `collection.execute({ insert: collection.collectionName, documents: [doc], ordered: true }, { session })`                                                 |
| `collection.insertMany(docs, { session })`           | `collection.execute({ insert: collection.collectionName, documents: docs, ordered: true }, { session })`                                                  |
| `collection.updateOne(filter, update, { session })`  | `collection.execute({ update: collection.collectionName, updates: [{ q: filter, u: update, upsert: false, multi: false }], ordered: true }, { session })` |
| `collection.updateMany(filter, update, { session })` | `collection.execute({ update: collection.collectionName, updates: [{ q: filter, u: update, upsert: false, multi: true }], ordered: true }, { session })`  |
| `collection.deleteOne(filter, { session })`          | `collection.execute({ delete: collection.collectionName, deletes: [{ q: filter, limit: 1 }], ordered: true }, { session })`                               |
| `collection.deleteMany(filter, { session })`         | `collection.execute({ delete: collection.collectionName, deletes: [{ q: filter, limit: 0 }], ordered: true }, { session })`                               |
| `collection.countDocuments(filter, { session })`     | `db.command({ count: collection.collectionName, query: filter }, { session })`                                                                            |
| `collection.distinct(key, filter, { session })`      | `collection.execute({ distinct: collection.collectionName, key, query: filter }, { session })`                                                            |
| `collection.findOneAndUpdate(...)`                   | `collection.execute({ findAndModify: collection.collectionName, query: ..., update: ..., new: ... }, { session })`                                        |
| `Model.create(attrs, { session })`                   | `const col = ModelClass.native(); await col.execute(..., { session })`                                                                                    |
| `Mongo.table('users').update(...)`                   | `Mongo.collection('users').execute(..., { session })`                                                                                                     |

#### **5.2 Model-aware migration pattern**

```js picker
import { MongoClient, Model } from "#rawmongo";

class User extends Model {}

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const session = client.startSession();

try {
  const users = User.native();

  const created = await session.withTransaction(async (session) => {
    await users.execute(
      {
        insert: users.collectionName,
        documents: [{ email: "ada@example.com", active: true }],
        ordered: true
      },
      { session }
    );

    const raw = await users.findOne({ email: "ada@example.com" }, { session });
    return raw ? new User(raw) : null;
  });

  console.log(created?.toJSON());
} finally {
  session.endSession();
  await client.close();
}
```

> **Note**
> This is the recommended compromise for model-centric applications: keep `Model` for hydration and domain behavior, but use `native()` for the session-sensitive transport layer.

---

### **6. Recommended application-side wrapper layer**

The safest long-term team strategy is to build a **small application wrapper layer** around the approved driver surfaces and ban direct use of risky helpers inside transaction-bound services.

> **Note**
> The helpers below are **application-side examples**, not RawMongo public API.

#### **6.1 Minimal safe transaction wrapper**

```js picker
export async function runRawMongoTransaction(client, fn, options = {}) {
  const session = client.startSession();

  try {
    return await session.withTransaction(async (session) => {
      return await fn(session);
    }, options);
  } finally {
    session.endSession();
  }
}
```

##### **Why this wrapper is useful**

It standardizes:

* where sessions are created,
* where they are ended,
* and where transaction callbacks receive the session.

##### **What it does not change**

It does **not** add retries. `withTransaction()` remains a thin start/run/commit-or-abort helper. 

#### **6.2 Minimal repository rule**

A repository or data-access layer should expose only approved session-aware primitives.

```js picker
export class UserRepository {
  constructor(db) {
    this.col = db.collection("users");
  }

  async insertTx(doc, session) {
    return this.col.execute(
      {
        insert: this.col.collectionName,
        documents: [doc],
        ordered: true
      },
      { session }
    );
  }

  findActive(session) {
    return this.col.find({ active: true }, { session });
  }
}
```

##### **Why this helps**

It keeps unsafe helper methods out of service code and makes code review much simpler.

---

### **7. Governance rules for code review**

The module becomes much safer when teams adopt a small, explicit review standard.

#### **7.1 Pull-request checklist**

| Check                                                                                            | Required answer                                              |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Is the driver session created with `client.startSession()`?                                      | Yes                                                          |
| Is the first intended transactional operation on `db.command(...)` or `collection.execute(...)`? | Yes                                                          |
| Are transaction-critical writes avoiding collection convenience helpers?                         | Yes                                                          |
| Are `Model.create()`, `save()`, and `delete()` absent from transaction code?                     | Yes                                                          |
| Are `QueryBuilder` writes and counts absent from transaction code?                               | Yes                                                          |
| Is the package-root `session` subsystem avoided for driver transactions?                         | Yes                                                          |
| Is cleanup explicit?                                                                             | close cursor/stream, settle transaction, then `endSession()` |
| Is retry behavior owned by the application?                                                      | Yes                                                          |
| Are transaction options treated as guaranteed wire settings?                                     | No; validate separately if needed                            |

#### **7.2 Architecture rule**

| Layer                      | Recommended responsibility                   |
| -------------------------- | -------------------------------------------- |
| service / use-case layer   | session lifecycle and transaction boundaries |
| repository / DAO layer     | session-safe driver command execution        |
| model layer                | validation, hydration, domain behavior       |
| query-builder layer        | expressive non-transactional reads           |
| migration / schema tooling | operational tooling, not transaction façade  |

> **Tip**
> The more your team separates “session lifecycle” from “document mapping,” the easier this module is to use correctly.

---

### **8. What to standardize in a real codebase**

#### **8.1 Standardize these**

| Standard                                          | Why                             |
| ------------------------------------------------- | ------------------------------- |
| one approved transaction wrapper                  | removes ad hoc session handling |
| one approved repository pattern                   | removes helper-path ambiguity   |
| one migration table for unsafe helpers            | speeds up refactors             |
| one lint/review rule for transaction code         | prevents regressions            |
| one live integration test against your deployment | validates real server behavior  |

#### **8.2 Do not standardize these**

| Pattern                                             | Why not                 |
| --------------------------------------------------- | ----------------------- |
| “Everything may accept `{ session }`”               | false for this codebase |
| “The ORM layer is transaction-safe by default”      | not proven by source    |
| “`withTransaction()` retries for us”                | false                   |
| “`txnOptions` automatically shape the wire command” | not proven by source    |
| “`endSession()` confirms server acknowledgement”    | false                   |

---

### **9. Final recommendation**

`ClientSession` is a good fit for RawMongo applications that are willing to be explicit.

It is strongest when used as:

* a **driver-level coordination object**,
* paired with **approved command paths**,
* wrapped by a **small application-side policy layer**,
* and kept separate from high-level convenience APIs that were not designed as the transaction authority.  

It is a weaker fit when the application expects:

* full high-level helper parity,
* automatic retry orchestration,
* or implicit transaction correctness across ORM and query-builder surfaces.

#### **Final verdict matrix**

| Question                                                                             | Answer                                        |
| ------------------------------------------------------------------------------------ | --------------------------------------------- |
| Is `ClientSession` usable in production?                                             | ✅ Yes, with disciplined driver-path selection |
| Is it a full-stack transaction abstraction by itself?                                | ❌ No                                          |
| Should teams rely on convenience helpers inside transactions?                        | ❌ No                                          |
| Is `Model.native()` the right bridge from ORM code into session-safe transport code? | ✅ Yes                                         |
| Should deployment-critical transaction behavior be live-tested?                      | ⚠️ Yes                                        |

> **Warning**
> The code proves local session state management and command injection behavior, but exact deployment compatibility still deserves live verification, especially where your system depends on strict transaction semantics rather than on local driver state alone.  

---

### **10. Closing note**

The most productive way to adopt `src/rawmongo/driver/session.js` is to treat it neither as “too low level to use” nor as “high level enough to trust everywhere.”

Treat it as what the source shows it to be:

> **a precise driver session object that works best when your application codifies the right paths around it.**

That is the stable production posture for this module.




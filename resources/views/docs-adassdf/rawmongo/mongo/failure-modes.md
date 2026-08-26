---
title: Failure Modes
description: CHAPTER 17 — Failure Modes, Error Propagation, and Recovery Patterns
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Failure Modes
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

`Mongo` has only two errors of its own, but it frequently exposes errors from the downstream objects it returns. That distinction is important in production debugging.

A failure can originate from:

* `Mongo` itself during client resolution
* `MongoClient.executeCommand(...)` during command execution
* `Collection` write helpers after server command responses
* `QueryBuilder` retrieval helpers
* `Db` compatibility methods
* `ClientSession` transaction lifecycle
* `ChangeStream` event streaming

This chapter maps those failure points clearly so application code can catch, classify, and fix the right layer.

> **✅ Confirmed**
>
> `Mongo` only throws directly when it cannot resolve a client. After `Mongo` returns a `Collection`, `Db`, or `QueryBuilder`, later errors belong to those downstream modules.

---

### **2. Error Ownership Map**

| Failure source                       | Example API                                     | Error owner                    | Recovery owner                |
| ------------------------------------ | ----------------------------------------------- | ------------------------------ | ----------------------------- |
| No client for collection path        | `Mongo.get("users")`                            | `Mongo`                        | bootstrap / context selection |
| No client for db path                | `Mongo.db("admin")`                             | `Mongo`                        | bootstrap / context selection |
| Client not connected at command time | `users.findOne(...)` after invalid client state | `MongoClient`                  | connection lifecycle          |
| Server write failure                 | `users.insertOne(...)`                          | `Collection` / server response | command/data fix              |
| Missing builder collection           | `new QueryBuilder(null).explain()`              | `QueryBuilder`                 | builder construction          |
| No query result when required        | `firstOrFail()`                                 | `QueryBuilder`                 | caller expectation            |
| Unsupported auth method              | `db.authenticate()`                             | `Db`                           | use connection string auth    |
| Invalid transaction state            | `session.commitTransaction()` before start      | `ClientSession`                | transaction lifecycle         |
| Change stream runtime failure        | `stream.on("error", ...)`                       | `ChangeStream`                 | stream handler / resume logic |

---

### **3. Errors Thrown Directly by `Mongo`**

`Mongo` itself has two direct throw sites.

#### **3.1 Collection-resolution path: no client**

This affects:

```js picker
new Mongo("users");
Mongo.get("users");
Mongo.collection("users");
Mongo.table("users");
```

The constructor resolves:

```txt picker
options.client
→ Mongo._client
→ Model._client
```

If no client resolves, it throws:

```txt picker
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

Source: `mongo.js:26–31`.

##### **Example**

```js picker
try {
  const users = Mongo.get("users");
} catch (err) {
  console.error(err.message);
}
```

##### **Typical causes**

| Cause                                           | Explanation                                       |
| ----------------------------------------------- | ------------------------------------------------- |
| `MongoClient.connect()` was not called          | shared `Mongo._client` was never populated        |
| manual wiring omitted `Mongo.setClient(client)` | no explicit raw client state                      |
| only `dbName` was set                           | database name is not enough; a client is required |
| test cleanup cleared `Mongo._client`            | later test still expects shared state             |
| `Model._client` is also absent                  | fallback path cannot rescue the call              |

##### **Fix**

Preferred application fix:

```js picker
const client = await new MongoClient(url).connect();
const users = Mongo.get("users");
```

Scoped fix:

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "app"
});
```

---

#### **3.2 Explicit db path: no client**

This affects:

```js picker
Mongo.db("admin");
```

`Mongo.db(name)` resolves only:

```txt picker
Mongo._client
→ Model._client
```

If no client resolves, it throws:

```txt picker
Mongo: Client not connected.
```

Source: `mongo.js:77–80`.

##### **Example**

```js picker
try {
  const adminDb = Mongo.db("admin");
} catch (err) {
  console.error(err.message);
}
```

##### **Fix**

```js picker
await new MongoClient(url).connect();

const adminDb = Mongo.db("admin");
```

or:

```js picker
Mongo.setClient(client);

const adminDb = Mongo.db("admin");
```

> **Tip**
>
> The longer error message means a collection-style path failed.
> The shorter error message means `Mongo.db(...)` failed.

---

### **4. Downstream Command Execution Errors**

Once `Mongo` returns a downstream object, most real database work eventually reaches `MongoClient.executeCommand(...)`.

#### **4.1 Client not connected during command execution**

`MongoClient.executeCommand(dbName, command, options = {})` throws:

```txt picker
Client must be connected before running operations
```

when `this.s.pool` is missing.

Source: `mongo_client.js:128–129`.

##### **When this can happen**

This error is different from the `Mongo` no-client errors.

`Mongo` only checks that a client object exists. It does not prove the client has an active pool. A fake, stale, manually constructed, or closed-like client may pass `Mongo` resolution but fail later when a real operation runs.

##### **Example**

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "app"
});

await users.findOne({});
```

If `client` has no active pool, the failure occurs during command execution, not during `Mongo.collection(...)`.

##### **Fix**

Use a connected client:

```js picker
const client = await new MongoClient(url).connect();

const users = Mongo.collection("users", {
  client,
  dbName: "app"
});
```

---

### **5. Collection-Level Error Propagation**

Because `Mongo.get(...)` returns a raw `Collection`, collection methods may throw their own errors or propagate server error messages.

#### **5.1 `insertMany()` / `insertOne()` server error**

`insertOne(doc, options)` delegates to `insertMany([doc], options)`. `insertMany()` executes the insert command and then checks:

```js picker
if (res.ok === 0) throw new Error(res.errmsg);
```

Source: `collection.js:91–117`.

##### **Behavior**

If the server response has `ok === 0`, RawMongo throws an `Error` with the server-provided `errmsg`.

##### **Example**

```js picker
try {
  await Mongo.get("users").insertOne({ email: "alice@example.com" });
} catch (err) {
  console.error("insert failed:", err.message);
}
```

##### **Operational note**

`insertMany()` mutates input documents by assigning `_id` when `_id` is `undefined` or `null` before the command is executed.

Source: `collection.js:99–105`.

That means a failed insert may still leave `_id` assigned on the in-memory document.

```js picker
const doc = { email: "alice@example.com" };

try {
  await Mongo.get("users").insertOne(doc);
} catch {
  console.log(doc._id); // may already exist
}
```

> **Warning**
>
> Do not assume failed raw insert attempts leave input objects unchanged.

---

#### **5.2 `bulkWrite()` error behavior**

`Collection.bulkWrite(operations, options = {})` is a sequential loop over individual write helpers. Its error behavior depends on `ordered`.

Source: `collection.js:129–178`.

##### **Ordered mode**

Default:

```js picker
const ordered = options.ordered ?? true;
```

If an operation throws and `ordered` is true, the error is re-thrown immediately.

##### **Unordered mode**

If `ordered` is false, caught operation errors are ignored and the loop continues.

Source: `collection.js:174–176`.

##### **Example**

```js picker
await Mongo.get("users").bulkWrite(ops, {
  ordered: false
});
```

##### **Important caveat**

In unordered mode, the current implementation does not build a structured per-operation error report. It continues after failures and returns the accumulated success counters.

> **Warning**
>
> `bulkWrite(..., { ordered: false })` can hide individual operation errors in the current implementation.

##### **Safer production pattern**

When you need reliable per-operation failure accounting, avoid treating current `bulkWrite()` as equivalent to a native bulk command report. Use narrower operations, add explicit validation, or wrap operations with your own accounting.

---

#### **5.3 `findOneAndUpdate()` / atomic helper error behavior**

`findOneAndUpdate(filter, update, options = {})` executes `findAndModify` and checks:

```js picker
if (!res || res.ok === 0) {
  if (res && res.errmsg) throw new Error(res.errmsg);
}
```

Source: `collection.js:567–589`.

##### **Behavior**

| Response shape                                | Behavior                               |
| --------------------------------------------- | -------------------------------------- |
| `res` exists and `res.ok === 0` with `errmsg` | throws `Error(res.errmsg)`             |
| `res` is falsy                                | does not throw a specific custom error |
| `includeResultMetadata` is true               | returns the whole response             |
| `includeResultMetadata` is false or absent    | returns `res.value`                    |

##### **Example**

```js picker
try {
  const doc = await Mongo.get("users").findOneAndUpdate(
    { email },
    { $set: { active: true } },
    { returnDocument: "after" }
  );
} catch (err) {
  console.error(err.message);
}
```

##### **Important session caveat**

This method calls:

```js picker
this.client.executeCommand(this.dbName, cmd)
```

without forwarding the original `options` object as execute options.

Source: `collection.js:582`.

That means `options.session` is merged into the command body through `otherOptions`, but it is not passed as the third `executeCommand(..., options)` argument where RawMongo injects `lsid` and transaction fields.

> **Warning**
>
> Do not assume atomic collection helpers are transaction-aware just because an options object exists.

---

#### **5.4 `findAndModify()` raw legacy helper**

`findAndModify(options = {})` executes a raw command and throws:

```txt picker
res.errmsg
```

if `res.ok === 0`.

Source: `collection.js:603–610`.

##### **Example**

```js picker
try {
  const result = await Mongo.get("users").findAndModify({
    query: { email },
    update: { $set: { active: true } },
    new: true
  });
} catch (err) {
  console.error(err.message);
}
```

---

### **6. QueryBuilder Error Behavior Through `Mongo.table()`**

`Mongo.table(name)` returns a raw `QueryBuilder`. The most relevant builder-level errors are `explain()` and `firstOrFail()`.

#### **6.1 `QueryBuilder.explain()` with missing collection**

`explain()` begins with:

```js picker
if (!this.collection) throw new Error("QueryBuilder: Collection not set.");
```

Source: `builder.js:65–66`.

In ordinary `Mongo.table(name)` usage, a collection is attached because `Collection.table()` returns `new QueryBuilder(this)`.

Source: `collection.js:555–556`.

##### **Example**

```js picker
const builder = Mongo.table("users");
```

This path has a collection.

##### **Caveat**

`explain()` then calls:

```js picker
const { filter, options } = this.build();
```

Source: `builder.js:65–73`.

No `build()` method exists in the current `QueryBuilder` class. So even when a collection exists, `explain()` has a current implementation caveat.

> **⚠️ Current implementation caveat**
>
> `QueryBuilder.explain()` is present, but its body references a missing `build()` method.

---

#### **6.2 `firstOrFail()`**

`firstOrFail()` calls `first()`, then throws:

```txt picker
DocumentNotFound
```

when no document is returned.

Source: `builder.js:128–131`.

##### **Example**

```js picker
try {
  const user = await Mongo
    .table("users")
    .where("email", "missing@example.com")
    .firstOrFail();
} catch (err) {
  if (err.message === "DocumentNotFound") {
    // handle absent document
  }
}
```

##### **Important result-shape note**

Because `Mongo.table(...)` is raw-builder access, a successful `firstOrFail()` returns a plain document, not a model instance.

---

### **7. Db-Level Error Behavior Reached Through `Mongo.db()`**

#### **7.1 Unsupported runtime authentication method**

`Db.authenticate()` always throws:

```txt picker
authenticate() is not supported. Provide auth credentials in connection string.
```

Source: `db.js:223–226`.

##### **Example**

```js picker
try {
  await Mongo.db("app").authenticate();
} catch (err) {
  console.error(err.message);
}
```

##### **Correct pattern**

Provide credentials in the MongoDB connection string used by `MongoClient`.

```js picker
const client = await new MongoClient(
  "mongodb://user:password@127.0.0.1:27017/app"
).connect();
```

> **Warning**
>
> Avoid logging full connection strings that contain credentials.

---

#### **7.2 `logout()` does not throw by design**

`Db.logout()` returns:

```js picker
{ ok: 1 }
```

Source: `db.js:229–231`.

It is a no-op compatibility helper in the current code.

---

### **8. Session and Transaction Errors**

`Mongo` does not own sessions, but advanced `Mongo` workflows may use `MongoClient.startSession()` and `Db.command(..., { session })`.

#### **8.1 `startTransaction()` errors**

`ClientSession.startTransaction(options = {})` throws:

```txt picker
Transaction already in progress
```

if `this.inTransaction` is already true.

It throws:

```txt picker
Session has ended
```

if `this.hasEnded` is true.

Source: `session.js:39–45`.

##### **Example**

```js picker
const session = client.startSession();

session.startTransaction();

try {
  session.startTransaction();
} catch (err) {
  console.error(err.message); // Transaction already in progress
}
```

---

#### **8.2 `commitTransaction()` errors**

`commitTransaction()` throws:

```txt picker
No transaction in progress
```

when `this.inTransaction` is false.

Source: `session.js:53–54`.

##### **Example**

```js picker
try {
  await session.commitTransaction();
} catch (err) {
  console.error(err.message);
}
```

---

#### **8.3 `abortTransaction()` errors**

`abortTransaction()` also throws:

```txt picker
No transaction in progress
```

when `this.inTransaction` is false.

Source: `session.js:67–68`.

If a transaction exists, it sends `abortTransaction: 1`; command errors during abort are caught and ignored.

Source: `session.js:70–79`.

---

#### **8.4 `withTransaction()` propagation**

`withTransaction(fn, options = {})`:

1. starts a transaction
2. awaits `fn(this)`
3. commits on success
4. aborts on failure if still in a transaction
5. rethrows the original error

Source: `session.js:86–97`.

##### **Example**

```js picker
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await Mongo.db("app").command({
      insert: "audit_logs",
      documents: [{ action: "example", at: new Date() }]
    }, { session });

    throw new Error("stop");
  });
} catch (err) {
  console.error(err.message); // stop
}
```

> **✅ Confirmed**
>
> `withTransaction()` does not swallow the callback error. It rethrows it after abort handling.

---

### **9. ChangeStream Error Behavior**

`Mongo.get(name).watch()` returns a `ChangeStream`. The stream supports evented and async-iterator usage.

#### **9.1 Evented stream errors**

When a `"change"` listener is added, the change stream initializes a cursor and starts `_streamEvents()`.

Source: `change_stream.js:28–33`.

Inside `_streamEvents()`, errors are caught and emitted as `"error"` if the stream is not closed.

Source: `change_stream.js:119–128`.

##### **Correct evented pattern**

```js picker
const stream = Mongo.get("users").watch();

stream.on("change", (change) => {
  console.log(change);
});

stream.on("error", (err) => {
  console.error("change stream failed:", err);
});

stream.on("close", () => {
  console.log("change stream closed");
});
```

> **Warning**
>
> In evented usage, always attach an `"error"` listener.

---

#### **9.2 Async iteration errors**

The async iterator repeatedly calls `hasNext()` and `next()`.

Source: `change_stream.js:108–113`.

Errors from those calls propagate through the `for await` loop.

##### **Correct async-iterator pattern**

```js picker
const stream = Mongo.db("app").watch();

try {
  for await (const change of stream) {
    console.log(change);
  }
} catch (err) {
  console.error("watch failed:", err);
} finally {
  await stream.close();
}
```

#### **9.3 Close behavior**

`close()`:

* sets `isClosed = true`
* closes the underlying cursor if it exists
* emits `"close"`

Source: `change_stream.js:131–135`.

---

### **10. Error Classification Patterns**

#### **10.1 Bootstrap errors**

Match exact `Mongo` messages when handling startup or test setup.

```js picker
function isMongoBootstrapError(err) {
  return err?.message === "Mongo: Client not connected. Call Mongo.setClient(client) first."
      || err?.message === "Mongo: Client not connected.";
}
```

##### **Use for**

* missing app bootstrap
* bad test setup
* missing explicit `client`

---

#### **10.2 Not-found errors from builder reads**

```js picker
function isDocumentNotFound(err) {
  return err?.message === "DocumentNotFound";
}
```

##### **Use for**

```js picker
try {
  return await Mongo.table("users").where("_id", id).firstOrFail();
} catch (err) {
  if (isDocumentNotFound(err)) return null;
  throw err;
}
```

---

#### **10.3 Server-command errors**

Collection helpers often throw server-provided `errmsg`. These messages are not RawMongo-stable strings; they come from the database response.

```js picker
try {
  await Mongo.get("users").insertOne(doc);
} catch (err) {
  // Treat err.message as server/command detail, not a RawMongo API enum.
  throw err;
}
```

> **Tip**
>
> Use exact-message checks for RawMongo-authored errors only.
> Treat server-provided `errmsg` values as database output.

---

### **11. Recovery Pattern Matrix**

| Error / symptom                                                    | Safe recovery                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `Mongo: Client not connected. Call Mongo.setClient(client) first.` | connect with `MongoClient.connect()` or pass `{ client, dbName }`        |
| `Mongo: Client not connected.`                                     | connect or call `Mongo.setClient(client)` before `Mongo.db(...)`         |
| `Client must be connected before running operations`               | ensure client is connected and pool exists before using returned objects |
| `DocumentNotFound`                                                 | return `null`, 404, or domain-specific absence response                  |
| `authenticate() is not supported...`                               | move credentials into connection string                                  |
| `Transaction already in progress`                                  | avoid nested `startTransaction()` on same session                        |
| `Session has ended`                                                | create a new session                                                     |
| `No transaction in progress`                                       | call `startTransaction()` or use `withTransaction()`                     |
| change stream `"error"` event                                      | log, close, optionally recreate stream with persisted resume token       |
| insert/update server `errmsg`                                      | inspect command/data/index constraints and retry only when safe          |

---

### **12. Production Error-Handling Templates**

#### **12.1 Safe collection bootstrap wrapper**

```js picker
function collectionOrThrow(name, context = {}) {
  try {
    return Mongo.collection(name, context);
  } catch (err) {
    if (err.message === "Mongo: Client not connected. Call Mongo.setClient(client) first.") {
      throw new Error(`RawMongo collection "${name}" cannot be resolved before client bootstrap.`);
    }

    throw err;
  }
}
```

#### **12.2 Optional single-document read**

```js picker
async function findUserByEmail(email) {
  return Mongo
    .table("users")
    .where("email", email)
    .first();
}
```

This returns `null` when no result exists because `first()` returns `results[0] || null`.

Source: `builder.js:122–126`.

#### **12.3 Required single-document read**

```js picker
async function requireUserByEmail(email) {
  try {
    return await Mongo
      .table("users")
      .where("email", email)
      .firstOrFail();
  } catch (err) {
    if (err.message === "DocumentNotFound") {
      throw new Error(`User not found for email: ${email}`);
    }

    throw err;
  }
}
```

#### **12.4 Change stream with cleanup**

```js picker
const stream = Mongo.get("users").watch();

stream.on("change", (change) => {
  console.log("change:", change);
});

stream.on("error", async (err) => {
  console.error("stream error:", err);

  await stream.close();
});
```

---

### **13. What Not to Do**

#### **13.1 Do not catch all errors as connection errors**

```js picker
try {
  await Mongo.get("users").insertOne(doc);
} catch (err) {
  // Wrong: this may be a server write failure, not a bootstrap problem.
}
```

Instead, classify by layer:

```js picker
try {
  await Mongo.get("users").insertOne(doc);
} catch (err) {
  if (isMongoBootstrapError(err)) {
    // bootstrap/config issue
  } else {
    // command/server/application data issue
  }
}
```

#### **13.2 Do not assume raw builder absence is an exception**

```js picker
const user = await Mongo.table("users").where("email", email).first();
```

`first()` returns `null` when absent. Use `firstOrFail()` when absence should throw.

#### **13.3 Do not rely on unordered `bulkWrite()` for error reporting**

```js picker
await Mongo.get("users").bulkWrite(ops, { ordered: false });
```

Current unordered mode continues after errors but does not expose a structured list of those errors.

#### **13.4 Do not treat every `options` object as session-aware**

Some collection methods accept `options`, but only paths that pass `{ session }` into `executeCommand(..., options)` trigger RawMongo’s session injection.

For transaction-sensitive raw work, prefer:

```js picker
await Mongo.db("app").command(command, { session });
```

---

### **14. Chapter Summary**

`Mongo` error handling is simple at the facade layer and richer after handoff:

* `Mongo` throws only for missing client resolution
* `MongoClient.executeCommand(...)` throws when operations run without a connected pool
* `Collection` methods may throw server-provided `errmsg` values
* `QueryBuilder.firstOrFail()` throws `DocumentNotFound`
* `Db.authenticate()` is explicitly unsupported
* `ClientSession` enforces transaction state with exact errors
* `ChangeStream` emits evented errors and propagates async-iterator errors

The production rule is to classify failures by the object that owns them. Do not debug every downstream error as a `Mongo` problem. `Mongo` gets you to the object; that object owns the runtime behavior.



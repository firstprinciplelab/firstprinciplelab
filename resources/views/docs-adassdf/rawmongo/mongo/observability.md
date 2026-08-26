---
title: Observability
description: CHAPTER 18 — Observability, Diagnostics, and Safe Introspection
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Observability
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

`Mongo` has almost no observability surface of its own. That is a feature of its design, not an omission. The module resolves a client and database name, then returns a downstream object. Therefore, diagnostics must happen at the correct layer:

* use `Mongo` checks for bootstrap and context resolution
* use `Collection` inspection for collection-bound work
* use `QueryBuilder.dump()` for fluent query state
* use `MongoClient` events for pool-level `error` / `close`
* use `ChangeStream` events for live stream `change` / `error` / `close`
* use explicit logging around `Db.command(...)` or `Collection.execute(...)` when command visibility is needed

> **✅ Confirmed**
>
> `Mongo` is not `EventEmitter`-based, does not import the global `observer`, and does not emit logs or monitoring events directly.

---

### **2. Observability Boundary Map**

| Layer                | Observable from code?        | What you can inspect                                  | Notes                                     |
| -------------------- | ---------------------------- | ----------------------------------------------------- | ----------------------------------------- |
| `Mongo`              | Minimal                      | shared setup indirectly through success/failure       | no events, no logs                        |
| `MongoClient`        | Yes                          | `error` and `close` events                            | forwards pool events                      |
| `Db`                 | Yes by returned object state | `databaseName`, command call sites                    | no dedicated event surface in `Db`        |
| `Collection`         | Yes by returned object state | `dbName`, `collectionName`, `options`                 | raw collection operations live here       |
| `QueryBuilder`       | Yes                          | `_filter`, `_pipeline`, `_options` through `dump()`   | `dd()` exits the process                  |
| `Cursor`             | Partly                       | batch status helpers and iteration behavior           | cursor execution is lazy                  |
| `ChangeStream`       | Yes                          | `change`, `error`, `close`, `resumeToken`, `isClosed` | evented and async-iterator modes          |
| `observer` singleton | Exists                       | standalone `EventEmitter` export                      | not wired into `mongo.js` by current code |

---

### **3. What `Mongo` Itself Exposes for Diagnostics**

#### **3.1 No direct events**

`Mongo` is a class with static state and static helpers. It does **not** extend `EventEmitter`.

```js picker
Mongo.on("error", () => {});
```

That pattern is not supported by `mongo.js`.

#### **3.2 No direct logging**

The module does not call:

```js picker
console.log(...)
console.error(...)
observer.emit(...)
```

inside `mongo.js`.

That means a successful or failed collection resolution produces no diagnostic output unless the caller adds it.

#### **3.3 The only direct diagnostic signal is error text**

The two direct `Mongo` errors are:

```txt
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

and:

```txt
Mongo: Client not connected.
```

Use those messages to distinguish collection-style resolution failures from `Mongo.db(...)` failures.

#### **3.4 Best lightweight resolution check**

The safest way to confirm that `Mongo` can resolve a collection is to resolve it and inspect the returned `Collection`.

```js picker
const users = Mongo.get("users");

console.log(users.dbName);
console.log(users.collectionName);
```

This confirms the final database and collection context without reaching into `Mongo._client` or `Mongo._dbName`.

> **Tip**
>
> Prefer inspecting the returned object over reading internal static fields.

---

### **4. Inspecting Resolved Collections**

Once `Mongo` returns a collection, the useful diagnostic fields live on `Collection`.

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_a"
});

console.log({
  dbName: users.dbName,
  collectionName: users.collectionName,
  options: users.options
});
```

#### **4.1 What this proves**

| Field                  | Meaning                                          |
| ---------------------- | ------------------------------------------------ |
| `users.dbName`         | database name from the parent `Db`               |
| `users.collectionName` | collection name passed into `Db.collection(...)` |
| `users.options`        | options stored by the `Collection` constructor   |

#### **4.2 Important caveat**

The `options` object passed to `Mongo.collection(name, options)` is **not** forwarded as collection options by `mongo.js`. It is used for `client` and `dbName` resolution. Therefore:

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "tenant_a",
  customFlag: true
});
```

does not prove that `customFlag` reached `Collection.options`.

If collection-construction options matter, use a `Db` handle directly:

```js picker
const users = Mongo
  .db("tenant_a")
  .collection("users", { customFlag: true });
```

> **Warning**
>
> `Mongo.collection(...)` options and `Db.collection(...)` options are not the same option channel.

---

### **5. MongoClient-Level Runtime Events**

`MongoClient` extends `EventEmitter`. During `connect()`, it forwards pool events:

* pool `"error"` → client `"error"`
* pool `"close"` → client `"close"`

#### **5.1 Recommended runtime event hooks**

```js picker
const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

client.on("error", (err) => {
  console.error("RawMongo client error:", err);
});

client.on("close", () => {
  console.log("RawMongo client closed");
});
```

#### **5.2 What these events do and do not mean**

| Event   | Meaning                                            |
| ------- | -------------------------------------------------- |
| `error` | a pool-level error was forwarded by the client     |
| `close` | the pool emitted close and the client forwarded it |

There is no proven `MongoClient` command-monitoring event such as `commandStarted`, `commandSucceeded`, or `commandFailed` in the current code.

> **Note**
>
> For command-level observability, add logging around the command call sites you own.

---

### **6. QueryBuilder Diagnostics from `Mongo.table()`**

`Mongo.table(name)` returns a raw `QueryBuilder`. That builder exposes two debug helpers:

* `dump()`
* `dd()`

#### **6.1 `dump()`**

`dump()` prints:

* `"--- Query Builder Dump ---"`
* current filter
* current pipeline when aggregation mode is active
* current options

```js picker
Mongo
  .table("users")
  .where("active", true)
  .orderBy("_id", "desc")
  .dump();
```

Expected diagnostic shape:

```txt
--- Query Builder Dump ---
Filter: ...
Options: ...
```

If aggregation mode is active, `Pipeline:` is printed too.

#### **6.2 `dd()`**

`dd()` calls `dump()` and then exits the process:

```js picker
dd() {
  this.dump();
  process.exit(1);
}
```

Use it only for local debugging or short-lived scripts.

```js picker
Mongo
  .table("users")
  .where("active", true)
  .dd();
```

> **Warning**
>
> Do not use `dd()` in production request paths. It terminates the Node process.

#### **6.3 Safe builder inspection without process exit**

Prefer `dump()` during debugging:

```js picker
const query = Mongo
  .table("users")
  .where("active", true)
  .limit(10);

query.dump();

const rows = await query.get();
```

#### **6.4 Logging risk**

`dump()` prints the full filter and options. If filters contain credentials, tokens, personally sensitive values, or raw user input, they will be written to stdout.

> **Warning**
>
> Treat `dump()` output as sensitive operational data.

---

### **7. Collection and Cursor Diagnostics**

#### **7.1 Use direct collection methods for lean checks**

For quick health or context checks, use direct collection operations:

```js picker
const users = Mongo.get("users");

const exists = await users.exists({ active: true });
const count = await users.countDocuments({ active: true });

console.log({ exists, count });
```

These checks happen on the `Collection` layer, not inside `Mongo`.

#### **7.2 Use cursor iteration to observe large reads safely**

A cursor is lazy. `find()` returns a cursor; it does not materialize the full result set until iterated.

```js picker
const cursor = Mongo
  .get("events")
  .find({ processed: false })
  .batchSize(500);

for await (const event of cursor) {
  console.log(event._id);
}
```

#### **7.3 Cursor status helpers**

The cursor implementation includes helpers such as:

* `objsLeftInBatch()`
* `isExhausted()`
* `itcount()`

Example:

```js picker
const cursor = Mongo.get("users").find({ active: true }).batchSize(100);

console.log(await cursor.hasNext());
console.log(cursor.objsLeftInBatch());
```

#### **7.4 Important cursor caveat**

The cursor class stores an `isClosed` boolean property and also defines an `isClosed()` method. Because the instance property shadows the prototype method, do not rely on calling:

```js picker
cursor.isClosed()
```

as a stable diagnostic method in the current implementation.

Use iteration results, `hasNext()`, or `isExhausted()` instead.

> **⚠️ Current implementation caveat**
>
> Cursor closed-state inspection is safer through behavior and helper methods than through `cursor.isClosed()`.

---

### **8. Explain-Style Diagnostics**

#### **8.1 Collection-level explain wrapper exists**

`Collection.explain(verbosity)` returns an object with methods:

* `find(filter, options)`
* `aggregate(pipeline, options)`
* `count(filter, options)`

Example shape:

```js picker
const users = Mongo.get("users");

const countPlan = await users
  .explain("queryPlanner")
  .count({ active: true });
```

#### **8.2 Current caveat: cursor `explain()` is not proven**

`Collection.explain().find(...)` and `Collection.explain().aggregate(...)` call `cursor.explain(verbosity)`. In the current `cursor.js`, no `explain()` method is defined on the cursor classes.

That means the `count(...)` explain branch is code-backed through `self.execute({ explain: cmd, verbosity })`, but the `find(...)` and `aggregate(...)` explain branches depend on a cursor method that is not present in the uploaded source.

> **⚠️ Current implementation caveat**
>
> Prefer `Collection.explain().count(...)` or explicit `Db.command({ explain: ... })` when you need explain-style diagnostics in the current codebase.

#### **8.3 QueryBuilder `explain()` caveat**

`QueryBuilder.explain()` is also present, but it calls `this.build()`. No `build()` method is defined in the current `QueryBuilder` class.

Do not present this as a fully reliable diagnostic API without verifying or patching that helper.

#### **8.4 Explicit command-based explain**

When precision matters, use the `Db.command(...)` escape hatch:

```js picker
const plan = await Mongo.db("app").command({
  explain: {
    find: "users",
    filter: { active: true }
  },
  verbosity: "queryPlanner"
});
```

This path uses `Db.command(...)` directly and avoids the missing cursor/builder helper caveats.

---

### **9. Change Stream Observability**

`Mongo.get(name).watch()` returns a `ChangeStream`. This is the richest evented diagnostics surface reachable through `Mongo`.

#### **9.1 Evented monitoring**

```js picker
const stream = Mongo.get("users").watch();

stream.on("change", (change) => {
  console.log("change:", change);
});

stream.on("error", (err) => {
  console.error("change stream error:", err);
});

stream.on("close", () => {
  console.log("change stream closed");
});
```

#### **9.2 Auto-start behavior**

Adding a `"change"` listener starts the stream automatically through the `newListener` hook. Internally, the stream initializes its cursor and begins emitting changes.

#### **9.3 Async iterator monitoring**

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

#### **9.4 Resume token inspection**

`ChangeStream` stores a `resumeToken`:

* seeded from `options.resumeAfter` or `options.startAfter`
* updated from each change document’s `_id`

```js picker
const stream = Mongo.get("users").watch();

stream.on("change", (change) => {
  console.log("resume token:", stream.resumeToken);
});
```

> **Tip**
>
> If the application needs resumable streams after restart, persist the token outside RawMongo. The `ChangeStream` stores it in memory only.

---

### **10. The `observer` Singleton**

RawMongo includes:

```js picker
export const observer = new EventEmitter();
```

in `src/rawmongo/utils/observer.js`.

#### **10.1 What the code proves**

The singleton exists and is exported from its file.

#### **10.2 What the code does not prove**

The uploaded RawMongo source does **not** show `mongo.js`, `MongoClient`, `Db`, `Collection`, `QueryBuilder`, or `ChangeStream` emitting events through this `observer`.

Therefore, official `Mongo` documentation should not claim that operations are observable through the global `observer`.

> **Warning**
>
> Treat `observer` as an available utility export, not as an active instrumentation bus for `Mongo`.

---

### **11. Safe Command Logging Patterns**

Because no command monitoring hooks are currently exposed by `Mongo`, add logging at your own boundary.

#### **11.1 Logging around `Db.command(...)`**

```js picker
async function runLoggedCommand(dbName, command, options = {}) {
  const db = Mongo.db(dbName);

  console.log("RawMongo command start:", {
    dbName,
    commandName: Object.keys(command)[0]
  });

  try {
    const result = await db.command(command, options);

    console.log("RawMongo command ok:", {
      dbName,
      commandName: Object.keys(command)[0],
      ok: result?.ok
    });

    return result;
  } catch (err) {
    console.error("RawMongo command failed:", {
      dbName,
      commandName: Object.keys(command)[0],
      message: err.message
    });

    throw err;
  }
}
```

#### **11.2 Logging around raw collection operations**

```js picker
async function findOneLogged(collection, filter) {
  console.log("findOne start:", {
    dbName: collection.dbName,
    collectionName: collection.collectionName
  });

  const result = await collection.findOne(filter);

  console.log("findOne done:", {
    found: !!result
  });

  return result;
}

const users = Mongo.get("users");
const user = await findOneLogged(users, { email });
```

#### **11.3 Do not log raw secrets**

Avoid logging:

* full connection strings
* credentials
* raw authentication material
* user-provided filters without sanitization
* documents containing tokens or private values
* full command bodies in production

> **Warning**
>
> Raw filters and command documents can contain sensitive data. Redaction is the application’s responsibility.

---

### **12. Diagnostic Decision Matrix**

| Symptom                                      | First diagnostic action                        | Layer to inspect                  |
| -------------------------------------------- | ---------------------------------------------- | --------------------------------- |
| `Mongo.get(...)` throws before any query     | confirm client bootstrap                       | `Mongo` / `MongoClient.connect()` |
| operation hits wrong database                | inspect `collection.dbName`                    | returned `Collection`             |
| raw builder query returns unexpected results | call `query.dump()`                            | `QueryBuilder`                    |
| process exits during debugging               | search for `.dd()`                             | `QueryBuilder`                    |
| change stream silently stops                 | attach `"error"` and `"close"` listeners       | `ChangeStream`                    |
| large query uses too much memory             | replace `.get()` / `.toArray()` with iteration | `Cursor` / `QueryBuilder`         |
| command-level behavior unclear               | wrap `Db.command(...)` with logging            | `Db`                              |
| pool closes unexpectedly                     | attach client `"close"` handler                | `MongoClient`                     |
| pool emits runtime error                     | attach client `"error"` handler                | `MongoClient`                     |

---

### **13. Recommended Observability Standards**

#### **13.1 Application bootstrap**

```js picker
const client = await new MongoClient(url).connect();

client.on("error", (err) => {
  logger.error({ err }, "rawmongo client error");
});

client.on("close", () => {
  logger.warn("rawmongo client closed");
});
```

#### **13.2 Request or job context**

For each explicit context boundary, log only safe identifiers:

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: tenantDbName
});

logger.info({
  dbName: users.dbName,
  collectionName: users.collectionName
}, "rawmongo collection resolved");
```

#### **13.3 Builder debugging**

Use `dump()` locally:

```js picker
Mongo
  .table("orders")
  .where("status", "paid")
  .orderBy("_id", "desc")
  .dump();
```

Avoid `dd()` outside local debugging.

#### **13.4 Change stream monitoring**

Always attach an error handler:

```js picker
const stream = Mongo.get("orders").watch();

stream.on("error", (err) => {
  logger.error({ err }, "orders change stream error");
});
```

---

### **14. Chapter Summary**

`Mongo` is intentionally quiet. It exposes no event bus, no logger, and no active monitoring hooks. Observability comes from the object returned after `Mongo` completes its handoff:

* inspect `Collection.dbName` and `Collection.collectionName` for routing
* use `MongoClient` `error` / `close` events for runtime pool signals
* use `QueryBuilder.dump()` for fluent query state
* avoid `QueryBuilder.dd()` in production because it exits the process
* use `ChangeStream` `change` / `error` / `close` events for watch flows
* add explicit logging around `Db.command(...)` or application-owned collection wrappers when command visibility is required
* treat `observer` as an exported singleton, not as proven active instrumentation for `Mongo`

The safe rule is simple: **diagnose at the layer that owns the behavior.** `Mongo` resolves. The returned object executes.



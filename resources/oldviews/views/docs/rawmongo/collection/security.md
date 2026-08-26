---
title: Security
description: CHAPTER 8 — Security, Safety & Compatibility Notes
section: rawmongo-collection
docPath: rawmongo-collection
category: Security
sourceFile: src/rawmongo/driver/collection.js
# tags: [rawmongo, change-stream, realtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
`Collection` is a thin command-shaping layer. That is one of its strengths, but it also defines its security model very clearly: this module does **not** sanitize filters, updates, pipelines, or arbitrary option objects for you. It assumes the caller is trusted to build correct MongoDB command input, and it relies on `MongoClient`, the pool, the wire protocol, and the server itself for transport, authentication, and final command acceptance.

### **1. Security Posture of `Collection`**

#### **1.1 What this module does**

`Collection` gives you:

* namespace-aware CRUD helpers
* cursor-backed reads
* change streams
* collection management commands
* a bridge into `QueryBuilder`
* raw-ish escape hatches such as `execute()` and `findAndModify()`

#### **1.2 What this module does not do**

`Collection` does **not** provide:

* schema validation
* field allowlists
* operator stripping
* document redaction
* application authorization checks
* automatic safe defaults for untrusted input
* uniform session/transaction propagation across every helper

> **✅ Confirmed**
> `Collection` does not import or invoke RawMongo’s validator/schema layer. If you need validation, use the ORM/validation modules above the driver layer, not the bare `Collection` handle.

> **Warning**
> Treat every `filter`, `update`, `pipeline`, and `options` object passed into `Collection` as already trusted application input.

---

### **2. Trust Boundaries**

#### **2.1 Input surfaces that are forwarded directly**

The following collection inputs are passed through with little or no validation:

| Input type               | Public entry points                                                                                                                                              | Behavior                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `filter`                 | `find`, `findOne`, `countDocuments`, `distinct`, `deleteOne`, `deleteMany`, `findOneAndUpdate`, `findOneAndDelete`, helpers like `findBy`, `findAllBy`, `exists` | Used directly in commands or cursor builders                                                                   |
| `update` / `replacement` | `updateOne`, `updateMany`, `replaceOne`, `findOneAndUpdate`, `findOneAndReplace`                                                                                 | Forwarded directly into update-style commands                                                                  |
| `pipeline`               | `aggregate`, `watch`, `random`, `listSearchIndexes`, `latencyStats`                                                                                              | Used directly or embedded into aggregation                                                                     |
| raw command docs         | `execute`, `findAndModify`                                                                                                                                       | Sent as command bodies with almost no shaping                                                                  |
| option objects           | many helpers                                                                                                                                                     | Sometimes passed as execution options, sometimes merged into command bodies, sometimes only partially consumed |

#### **2.2 Consequence**

If a caller passes an unsafe object, `Collection` does not neutralize it. That includes:

* MongoDB operators in filters or updates
* unexpected command fields inside raw command helpers
* extra keys that overwrite already-built command fields in blind-merge helpers

##### **High-risk examples**

| Method family                                                  | Why it is high trust                        |
| -------------------------------------------------------------- | ------------------------------------------- |
| `execute(command, options)`                                    | raw command escape hatch                    |
| `findAndModify(options)`                                       | raw command wrapper                         |
| `mapReduce(map, reduce, options)`                              | sends stringified JavaScript source         |
| `findOneAndUpdate()` / `findOneAndDelete()`                    | merges extra options into the final command |
| `distinct()` / `countDocuments()` / `validate()` / `reIndex()` | spread `...options` into command bodies     |
| `configureQueryAnalyzer(options)`                              | spreads `...options` into an admin command  |

> **Warning**
> Blind command merges are convenient for trusted internal code, but they are the wrong place to pass through user-controlled option objects.

---

### **3. High-Trust and Privileged APIs**

#### **3.1 Raw command surfaces**

##### **`execute(command, options)`**

This is the cleanest low-level escape hatch. It is also the highest-trust public method in the module.

```js picker
await users.execute(
  {
    count: "users",
    query: { active: true }
  },
  {}
);
```

Use this only when the command document is fully application-owned.

##### **`findAndModify(options = {})`**

This helper sends:

```js picker
{
  findAndModify: this.collectionName,
  ...options
}
```

It is lower-level than `findOneAndUpdate()` and `findOneAndDelete()`. It is appropriate for internal command construction, not for passing arbitrary API input through unchanged.

#### **3.2 `mapReduce()` is server-side JavaScript-oriented**

`mapReduce(map, reduce, options)` calls `.toString()` on both function arguments and sends that string source in the command body.

```js picker
await users.mapReduce(
  function map() { emit(this.role, 1); },
  function reduce(key, values) { return Array.sum(values); },
  { out: { inline: 1 } }
);
```

That means:

* you are sending executable JavaScript source text to the server command surface
* there is no local safety wrapper around those functions
* there is no feature detection in this module

> **Warning**
> Treat `mapReduce()` as a privileged, deployment-sensitive API. It is not a safe place for dynamic user-authored logic.

#### **3.3 Admin-like collection helpers do not pre-check privileges**

Methods such as these issue commands directly and rely on the server to accept or reject them:

* `createSearchIndex`
* `createSearchIndexes`
* `dropSearchIndex`
* `updateSearchIndex`
* `getShardVersion`
* `analyzeShardKey`
* `configureQueryAnalyzer`
* `rename`
* `renameCollection`

`Collection` does not inspect server capabilities or user privileges before calling them.

---

### **4. Data Exposure & Minimization**

#### **4.1 `Collection` does not redact documents**

By default, read helpers return full documents unless you explicitly project fields.

##### **Reads that can return full documents**

| Method                                                           | Default data exposure                                                                     |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `find()`                                                         | full documents                                                                            |
| `findOne()`                                                      | full document                                                                             |
| `findById()` / `findBy()` / `findByEmail()` / `findByUsername()` | full document                                                                             |
| `findAllBy()`                                                    | array of full documents                                                                   |
| `latest()` / `oldest()`                                          | arrays of full documents                                                                  |
| `random()`                                                       | array of full documents from `$sample`                                                    |
| `watch()` with collection-level changes                          | change documents, potentially including full document content depending on `fullDocument` |

#### **4.2 Use projection aggressively**

##### **Safer pattern**

```js picker
const docs = await users
  .find({ active: true })
  .project({ _id: 1, email: 1, username: 1 })
  .toArray();
```

##### **Atomic projection path**

```js picker
const doc = await users.findOneAndUpdate(
  { email: "ada@example.com" },
  { $set: { lastSeenAt: new Date() } },
  {
    returnDocument: "after",
    projection: { _id: 1, email: 1, lastSeenAt: 1 }
  }
);
```

#### **4.3 `pluck()` is useful for one-field extraction**

`pluck(field, filter)` projects a single field and then resolves dotted paths in memory.

```js picker
const emails = await users.pluck("profile.email", { active: true });
```

This is a safer data-minimization helper than fetching full documents and mapping them yourself.

#### **4.4 Change streams can increase exposure**

`watch()` creates a `ChangeStream`, and the change-stream layer builds:

```js picker
{ $changeStream: { fullDocument: options.fullDocument || "default" } }
```

If you request a full-document mode such as update lookup, the stream may surface more document content than a minimal change-only workflow.

> **Warning**
> `Collection` does not add masking or redaction to change-stream payloads. Choose `fullDocument` modes deliberately.

---

### **5. Resource Safety & Operational Safeguards**

#### **5.1 Cursor ownership is part of safe usage**

`find()` and `aggregate()` return caller-owned cursors. Those cursors issue `killCursors` in `close()` when they still hold a live cursor id. That makes explicit cleanup important.

##### **Safe pattern**

```js picker
const cursor = users.find({ active: true }).batchSize(200);

try {
  for await (const doc of cursor) {
    // process doc
  }
} finally {
  await cursor.close();
}
```

#### **5.2 Convenience helpers are not equally cleanup-safe**

| Method                   | Cleanup behavior                                               | Safety note                                                           |
| ------------------------ | -------------------------------------------------------------- | --------------------------------------------------------------------- |
| `findOne()`              | creates a temporary cursor, reads one doc, then closes it      | no `try/finally`, so thrown `next()` errors bypass the explicit close |
| `find()` / `aggregate()` | caller owns cleanup                                            | safest when wrapped in `try/finally`                                  |
| `watch()`                | caller owns stream lifecycle                                   | always call `close()`                                                 |
| `chunk()`                | closes the cursor only on the explicit `false` early-stop path | callback errors bypass explicit cleanup                               |

#### **5.3 `chunk()` is operationally convenient, not defensive**

`chunk(size, callback)` is easy to use, but it does not have a `try/finally` guard around the cursor and it only treats `false` as a stop signal inside the full-batch branch.

That means:

* callback errors propagate directly
* explicit cursor close only happens on one early-stop path
* the final partial batch does not participate in the same stop contract

#### **5.4 `QueryBuilder.dd()` exits the process**

`Collection.table()` / `query()` return a `QueryBuilder`, and that builder exposes:

* `dump()` for console inspection
* `dd()` for dump-and-die debugging

`dd()` calls `process.exit(1)`.

> **Warning**
> Never use `collection.table().dd()` in a long-running server process unless you intentionally want that process to terminate.

---

### **6. Authentication, Credentials & Transport**

`Collection` itself does not parse credentials or perform authentication. It inherits those behaviors from `MongoClient`, `ConnectionPool`, and `ScramSHA256`.

#### **6.1 What the code proves**

| Area                                    | Confirmed behavior                                                       |
| --------------------------------------- | ------------------------------------------------------------------------ |
| Credential source                       | parsed from the connection URL in `MongoClient.connect()`                |
| Authentication mechanism proven by code | SCRAM-SHA-256                                                            |
| Auth timing                             | during connection/pool handshake, not per collection method              |
| TLS enablement                          | enabled when `options.tls` is truthy or the URL scheme is `mongodb+srv:` |
| Legacy DB auth helper                   | `Db.authenticate()` is explicitly unsupported                            |

#### **6.2 Practical guidance**

##### **Do**

* keep credentials in the connection string or client configuration
* prefer TLS-enabled deployments
* treat the full connection URL as sensitive

##### **Do not**

* log raw connection URLs
* expect `Collection` to upgrade transport security for you
* expect per-collection auth behavior

> **✅ Confirmed**
> `Collection` stores only `db`, `collectionName`, and `options`. It does not store decoded username/password fields itself.

> **Warning**
> If you connect with plain `mongodb://` and do not enable TLS through client options, `Collection` inherits that transport choice. This module does not override it later.

---

### **7. Compatibility & Runtime Assumptions**

#### **7.1 Runtime assumptions inherited by `Collection`**

| Area                     | Assumption                                           |
| ------------------------ | ---------------------------------------------------- |
| JavaScript module format | ESM-style `import` syntax                            |
| BSON resolution          | uses the `#bson` import alias                        |
| Event model              | relies on Node `EventEmitter`                        |
| Network I/O              | lower layers use raw `node:net` / `node:tls` sockets |
| Crypto                   | lower layers use `node:crypto`                       |
| Buffers                  | cursor/protocol/pool logic rely on Node `Buffer`     |
| Process control          | builder debugging can call `process.exit(1)`         |

#### **7.2 Practical meaning**

`Collection` is a **server-side Node.js module**, not a browser-native data layer.

It depends on runtime behavior such as:

* TCP/TLS sockets
* Node event emitters
* binary `Buffer` handling
* process-level termination in one debugging path

> **Warning**
> Do not treat this module as browser-compatible, service-worker-compatible, or edge-runtime-neutral based on the code shown here.

#### **7.3 Feature compatibility is server-dependent**

The following features are exposed by `Collection`, but this module does **not** locally detect whether the connected server or deployment supports them:

| Feature area                          | Public methods                                                                                          |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Change streams                        | `watch()`                                                                                               |
| Atlas Search indexes                  | `createSearchIndex`, `createSearchIndexes`, `dropSearchIndex`, `updateSearchIndex`, `listSearchIndexes` |
| Sharding / query analysis             | `getShardVersion`, `analyzeShardKey`, `configureQueryAnalyzer`, `getShardDistribution`                  |
| Server-side JavaScript-style commands | `mapReduce()`                                                                                           |
| Explain convenience path              | `explain()`                                                                                             |

Unsupported combinations fail at runtime through lower layers or server replies.

#### **7.4 Two important compatibility caveats**

##### **⚠️ Needs verification — session and transaction reliability**

There are two separate reasons to be careful here:

1. `Collection` does not forward execution options uniformly across all helpers.
2. The session implementation currently has a visible shape mismatch:

   * `ClientSession.id` is already `{ id: UUID }`
   * `MongoClient.executeCommand()` wraps again as `lsid = { id: session.id }`

For transaction-heavy production code, treat session support in this snapshot as needing verification.

##### **⚠️ Needs verification — explain helpers on `find()` and `aggregate()`**

`Collection.explain().find()` and `Collection.explain().aggregate()` call `cursor.explain(verbosity)`, but the provided cursor implementation does not define `explain()`.

That means those two convenience paths should not be treated as confirmed stable behavior without a corresponding cursor implementation.

---

### **8. Data-Model Compatibility Assumptions**

Some collection helpers make assumptions about your document shape.

#### **8.1 `_id` casting helpers**

`findById(id)` casts a valid string id to `ObjectId` before reading.

That is convenient when your `_id` values are real MongoDB `ObjectId`s. It is not appropriate when your collection intentionally stores `_id` as plain strings that happen to look like ObjectIds.

##### **Use this when**

* your `_id` values are `ObjectId`
* you want native-id semantics

##### **Avoid this when**

* your `_id` values are business-key strings
* you need exact string matching

#### **8.2 Insert helpers mutate input documents**

`insertMany()` assigns a new `_id` directly onto any input document whose `_id` is missing, and `insertOne()` inherits that behavior.

That mutation is convenient, but it is still a compatibility contract you should be aware of if the same object is reused elsewhere in your app.

#### **8.3 `latest()` and `oldest()` sort by `_id`**

These helpers do **not** inspect `createdAt` or any other application timestamp field.

They are appropriate only when `_id` ordering is the ordering you actually want.

---

### **9. Safe Usage Patterns**

#### **9.1 Build allowlisted filters instead of passing request objects through**

```js picker
function buildUserFilter(input = {}) {
  const filter = {};

  if (typeof input.email === "string") {
    filter.email = input.email;
  }

  if (typeof input.username === "string") {
    filter.username = input.username;
  }

  if (typeof input.active === "boolean") {
    filter.active = input.active;
  }

  return filter;
}

const docs = await users
  .find(buildUserFilter(req.query))
  .project({ _id: 1, email: 1, username: 1 })
  .toArray();
```

#### **9.2 Keep raw commands in a trusted internal boundary**

```js picker
async function trustedCountActive(collection, session) {
  return collection.execute(
    {
      count: collection.collectionName,
      query: { active: true }
    },
    {
      session
    }
  );
}
```

#### **9.3 Prefer explicit projection for user-facing responses**

```js picker
const publicUser = await users.findOne(
  { email: "ada@example.com" },
  { projection: { _id: 1, email: 1, username: 1 } }
);
```

#### **9.4 Always close long-lived cursors and streams**

```js picker
const stream = users.watch();

try {
  for await (const change of stream) {
    // process change
  }
} finally {
  await stream.close();
}
```

#### **9.5 Prefer `dump()` over `dd()` in shared runtimes**

```js picker
users
  .table()
  .where("active", true)
  .dump();
```

This gives you query visibility without exiting the process.

---

### **10. Assumptions to Avoid**

| Assumption                                                               | Reality in this module                                                       |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| “`Collection` validates my input.”                                       | It does not.                                                                 |
| “Raw helpers are safe for direct user input.”                            | They are not.                                                                |
| “Every helper forwards `session` correctly.”                             | Session routing is uneven across the module.                                 |
| “`watch()` is a harmless listener registration.”                         | Adding a `change` listener auto-starts the stream when no cursor exists yet. |
| “`findById()` always behaves like string matching.”                      | Valid string ids are cast to `ObjectId`.                                     |
| “`latest()` means newest by application timestamp.”                      | It means highest `_id`.                                                      |
| “`table().dd()` is only a log helper.”                                   | It terminates the process.                                                   |
| “Atlas Search / sharding / query-analyzer helpers are feature-detected.” | They are not.                                                                |
| “`mapReduce()` is just another safe aggregation helper.”                 | It stringifies and sends JavaScript source.                                  |

---

### **11. Summary**

`Collection` is intentionally thin, and that is the core message of this chapter.

It is a strong choice when you want:

* direct control
* low ceremony
* native-feeling collection operations
* easy access to cursors, change streams, and builder flows

It is **not** the right layer when you need:

* input validation
* secret redaction
* policy enforcement
* blanket protection against unsafe filters, updates, or command options

From a safety and compatibility standpoint, the most important rules are:

1. trust your inputs before they reach `Collection`
2. project fields deliberately
3. close cursors and change streams explicitly
4. keep raw command helpers inside trusted internal code
5. treat session/transaction-heavy usage as needing verification in this snapshot
6. assume a Node.js server runtime, not a browser runtime

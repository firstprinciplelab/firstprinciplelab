# RawMongo Documentation Format + Delivery Contract  
## *(Example-Driven, Chaptered, Production-Grade Edition)*

Use this when generating documentation for any **single RawMongo module**.

---

# 1) Mandatory format baseline

* Output must be **Markdown**.
* The document must follow the same **chaptered, premium-docs style** as the example:
  * prominent project/module header at the top
  * chapter headings like `CHAPTER 1 — ...`
  * numbered sections inside chapters
  * frequent use of:
    * short paragraphs
    * bullet lists
    * compact reference tables
    * runnable code fences (`js`, `bash`, `json`)
    * separators (`---`) to break long pages
* The documentation must feel like **official database-platform docs**, not a blog post.

---

# 2) Hard delivery rule

* Output **exactly one chapter per response**.
* Do **not** begin the next chapter in the same message.
* Each chapter must be complete and self-contained.
* End every chapter with:

`Reply: “Begin Chapter {N+1}” to continue.`

---

# 3) Chapter header template

Every chapter must start exactly in this style:

```md
# **RawMongo — <Module/File> Documentation**

## **CHAPTER <N> — <Chapter Title>**

*(Production-Grade, Enterprise-Level Documentation)*

---
```

---

# 4) Quality bar

The new documentation must be **clearer, stricter, and more technically trustworthy** than the example.

## Required quality upgrades

* No duplicate chapters
* No repeated sections
* No long walls of text without structure
* No invented API
* No vague “probably does this” language
* No undocumented assumptions presented as facts

## Uncertainty markers

Use these when needed:

* `✅ Confirmed`
* `⚠️ Needs verification`
* `🧪 Experimental / optional`

## Required engineering tone

Use deterministic language like:

* “`connect()` parses the URL and initializes the pool.”
* “`db()` returns a new `Db` wrapper.”
* “`executeCommand()` injects `$db` and session metadata before sending the command.”

Avoid hype.

---

# 5) RawMongo-specific content rules

The documentation must reflect the **actual layer** the target module belongs to.

## A) Driver/public runtime modules

Examples:

* `mongo_client.js`
* `db.js`
* `collection.js`
* `cursor.js`
* `session.js`
* `change_stream.js`
* `admin.js`

These docs must emphasize:

* resource ownership
* connection/session lifecycle
* command execution flow
* raw MongoDB semantics vs RawMongo conveniences
* cleanup and shutdown behavior
* transaction propagation when relevant

## B) Low-level infrastructure modules

Examples:

* `pool.js`
* `protocol.js`
* `auth.js`
* `observer.js`

These docs must emphasize:

* public API vs internal machinery
* socket/buffer/protocol/auth flow
* framing and batching behavior only as far as code proves
* what is stable vs internal-only
* operational caveats and failure modes

## C) ORM / higher-level modules

Examples:

* `mongo.js`
* `builder.js`
* `model.js`
* `validator.js`

These docs must emphasize:

* how the module sits above the driver
* convenience methods vs escape hatches
* caching, defaults, registries, shared state
* validation flow
* raw collection access when exposed

## D) Migration / tooling modules

Examples:

* `schema.js`
* `migrator.js`

These docs must emphasize:

* deployment-time usage
* idempotency expectations
* naming conventions
* ordering, rollback, and safety behavior only if the code shows it

## E) Storage / stream modules

Examples:

* `bucket.js`

These docs must emphasize:

* stream lifecycle
* chunking behavior
* metadata vs chunk storage
* upload/download/delete semantics
* cleanup and error propagation

## F) Provider / integration modules

Examples:

* `MongoServiceProvider.js`

These docs must emphasize:

* boot/register/teardown lifecycle
* configuration precedence
* lazy vs eager connect
* container bindings
* safe logging and failure behavior

---

# 6) Recommended chapter architecture

You may merge chapters for very small modules, but the overall structure must stay chaptered and comprehensive.

## Standard RawMongo chapter flow

### **CHAPTER 1 — Introduction & Core Philosophy**
What the module is, who it is for, what problem it solves, where it lives in RawMongo.

### **CHAPTER 2 — Installation & Setup**
Import paths, runtime assumptions, minimal setup, environment expectations, first runnable example.

### **CHAPTER 3 — Core Concepts & Mental Model**
Lifecycle, state, flow, internal algorithm, ASCII diagram.

### **CHAPTER 4 — Detailed Feature Documentation**
Major behaviors grouped by concern.

### **CHAPTER 5 — Resource Ownership, State, and Lifecycle**
Connections, cursors, sessions, transactions, streams, teardown, cleanup — when relevant.

### **CHAPTER 6 — Full API Reference**
Exhaustive signatures, parameters, defaults, return shapes, side effects, errors.

### **CHAPTER 7 — Configuration & Options Deep Dive**
All options, computed defaults, precedence rules, recommended presets.

### **CHAPTER 8 — Recipes & Real-World Patterns**
At least 8 real recipes relevant to the target module.

### **CHAPTER 9 — Performance & Best Practices**
Hot paths, memory behavior, batching, buffering, recommended usage patterns.

### **CHAPTER 10 — Examples Gallery**
Runnable examples, small to realistic.

### **CHAPTER 11 — Troubleshooting, Pitfalls & Debugging**
Symptom → Cause → Fix, common mistakes, inspection techniques.

### **CHAPTER 12 — Testing Strategies**
How to test the module correctly.

### **CHAPTER 13 — Security, Safety & Hardening**
Only when relevant, but be specific and practical.

### **CHAPTER 14 — FAQ**
At least 8 direct questions with direct answers.

### **CHAPTER 15 — Reference Appendix / Master Index**
Glossary, event names, lifecycle states, option shapes, command shapes.

---

# 7) Example opening style for a RawMongo module

At least the first chapter should read with this level of clarity and structure.

# **RawMongo — mongo_client.js Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`mongo_client.js` is RawMongo’s **primary driver entry point** — a server-side, pool-backed, EventEmitter-based module responsible for turning a MongoDB connection string into a connected RawMongo runtime.

It does more than just “connect to MongoDB.”  
This module sits at the center of several important responsibilities:

* parsing the MongoDB URL
* extracting credentials and connection parameters
* creating the underlying connection pool
* selecting the default database
* creating logical sessions
* executing raw commands
* enabling cluster-wide change streams
* auto-wiring RawMongo’s higher-level `Model` and `Mongo` layers to the active client

That makes it both a **driver primitive** and a **stack-wide integration point**.

Developers should use this module when they need an explicit client lifecycle: connect, choose a database, start sessions, execute commands, watch changes, and shut everything down predictably.

---

# **2. What Problem Does This Module Solve?**

Database clients in real applications must do more than expose a socket.

### **✔ Challenge 1 — Connection state must be explicit**

Applications need a clean transition from “I have a MongoDB URL” to “I have a connected, reusable client.”

### **✔ Challenge 2 — Pooling must be built in**

Opening a fresh connection per operation is not production-safe.

### **✔ Challenge 3 — Driver and ORM layers must agree on the same client**

If your low-level driver and your model/query layer are not bound to the same client, subtle bugs appear.

### **✔ Challenge 4 — Sessions and transactions must flow through commands**

Transaction metadata cannot be an afterthought. It must be attached consistently to outgoing commands.

### **✔ Challenge 5 — Shutdown must be predictable**

Pools and active resources must be closed deliberately.

---

# **This module solves all of that by acting as RawMongo’s runtime connection root.**

### **✓ URL-driven connection setup**

Host, port, credentials, auth database, and pool sizing come from the connection URL and options.

### **✓ Pool-backed command execution**

Commands borrow connections from a pool rather than creating one-off transport state.

### **✓ Session-aware command flow**

Logical session and transaction fields are attached during command execution when a session is provided.

### **✓ Global ORM wiring**

A successful connection also links RawMongo’s `Model` and `Mongo` helpers to the active client.

### **✓ Predictable teardown**

Closing the client closes the underlying pool.

---

# **3. Why This Design Exists**

RawMongo’s philosophy is:

### **“Use native MongoDB semantics, but make lifecycle behavior explicit.”**

This module therefore does **not** hide critical operational details.

It does not pretend that:

* sessions are automatic magic
* pools do not need management
* database selection is unrelated to connection setup
* the higher-level model layer should silently drift away from the driver layer

Instead, it centralizes those concerns in a single, explicit entry point.

---

# **4. Relationship to the Rest of RawMongo**

`MongoClient` sits near the center of the package.

### **It powers the driver layer**

* `Db`
* `Collection`
* `ClientSession`
* `ChangeStream`
* pool-backed command execution

### **It also bootstraps higher-level RawMongo helpers**

* `Model`
* `Mongo`

This makes it foundational even when the application mostly uses models or fluent query helpers.

---

# **5. Who Should Use This Module?**

Use this module when you want:

* an explicit connect / close lifecycle
* raw database and collection access
* sessions and transaction support
* cluster-wide watching
* one authoritative client for both driver and ORM layers

Do not treat this module as a replacement for `Collection`, `Db`, `QueryBuilder`, or `Model` when one of those abstractions is the better level for the task.

---

# **6. Summary**

`mongo_client.js` is the module where RawMongo runtime behavior begins.  
If your code needs to connect, transact, watch, execute, or shut down safely, this is the root of that lifecycle.

---

Reply: “Begin Chapter 2” to continue.

---

# 8) Example second chapter style

# **RawMongo — mongo_client.js Documentation**

## **CHAPTER 2 — Installation & Setup**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. File Location & Module Role**

In the RawMongo source tree, this module lives at:

```txt
src/rawmongo/driver/mongo_client.js
```

It is the primary client class for the driver layer.

This module is typically imported either directly from its file path or indirectly from RawMongo’s main export surface.

---

# **2. Runtime Requirements**

`mongo_client.js` is a **server-side module**.

### **It is designed for Node-style runtimes**

Because it depends on server-side primitives and transport infrastructure, it is not a browser module.

Use it in:

* RawNode applications
* Node.js services
* CLI tools
* workers and background jobs
* migration scripts
* integration tests

---

# **3. Minimal Setup**

### **Direct import example**

```js
import { MongoClient } from "./mongo_client.js";

const client = new MongoClient("mongodb://127.0.0.1:27017/my_app");

await client.connect();

const db = client.db();
console.log(db.databaseName);

await client.close();
```

### **What this does**

* constructs the client
* parses the URL during `connect()`
* initializes and connects the pool
* selects the default database from `/my_app`
* shuts down the pool with `close()`

---

# **4. Authenticated Setup**

```js
import { MongoClient } from "./mongo_client.js";

const client = new MongoClient(
  "mongodb://user:pass@127.0.0.1:27017/my_app?authSource=admin&minPoolSize=2&maxPoolSize=20"
);

await client.connect();

const db = client.db();
const session = client.startSession();

// ...work...

await client.close();
```

### **Why this matters**

This example shows the module’s preferred setup model:

* credentials come from the URL
* auth database comes from `authSource`
* pool sizing can come from query params
* the default DB comes from the URL path
* sessions are created from the connected client

---

# **5. Minimal Transaction-Oriented Setup**

```js
import { MongoClient } from "./mongo_client.js";

const client = new MongoClient("mongodb://127.0.0.1:27017/app");
await client.connect();

const session = client.startSession();

try {
  session.startTransaction();

  const db = client.db();
  const users = db.collection("users");

  await users.insertOne({ name: "Ada" }, { session });

  await session.commitTransaction();
} catch (err) {
  await session.abortTransaction();
  throw err;
} finally {
  session.endSession();
  await client.close();
}
```

This setup demonstrates the intended layering:

* `MongoClient` owns connection state
* `ClientSession` owns transaction state
* operations receive the session explicitly
* teardown remains explicit

---

# **6. Shutdown Pattern**

Production code should close the client deliberately.

```js
process.on("SIGINT", async () => {
  await client.close();
  process.exit(0);
});
```

This ensures pooled connections do not linger after process shutdown.

---

# **7. Summary**

Installation for RawMongo driver modules should always be documented in terms of:

* import path
* runtime requirements
* minimal setup
* authenticated setup
* resource shutdown

That keeps the docs practical and production-ready.

---

Reply: “Begin Chapter 3” to continue.

---

# 9) Example third chapter style

# **RawMongo — mongo_client.js Documentation**

## **CHAPTER 3 — Core Concepts & Mental Model**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. The Mental Model**

Think of `MongoClient` as the **root coordinator** for RawMongo runtime state.

It owns:

* the original URL
* constructor options
* parsed connection state
* the connection pool

It creates or feeds:

* `Db`
* `ClientSession`
* `ChangeStream`
* ORM wiring for `Model` and `Mongo`

---

# **2. High-Level Flow**

```txt
new MongoClient(url, options)
          │
          ▼
      connect()
          │
          ├─ parse URL
          ├─ extract credentials
          ├─ compute auth / pool settings
          ├─ create ConnectionPool
          ├─ connect pool
          ├─ wire Model + Mongo
          └─ determine default DB
          │
          ▼
   db() / startSession() / watch()
          │
          ▼
    executeCommand()
          │
          ├─ borrow pooled connection
          ├─ attach $db
          ├─ attach lsid when session exists
          ├─ attach txn metadata when in transaction
          ├─ send command
          └─ release connection
```

---

# **3. Internal State Shape**

At a high level, the client maintains state similar to:

```js
{
  url,
  options,
  s: {
    parsedUrl,
    pool
  }
}
```

This is important because the rest of the module derives behavior from that state:

* `db()` uses the parsed URL to choose a default database name
* command execution depends on the pool
* sessions depend on the client
* higher-level layers are wired during `connect()`

---

# **4. Session and Transaction Integration**

`MongoClient` itself does not own transaction state.  
That belongs to `ClientSession`.

But `MongoClient` is the module that **applies** session state to outgoing commands.

That separation is important:

* the client owns command transport
* the session owns logical session and transaction state
* command execution combines them

This is a strong documentation pattern for RawMongo modules:
**separate where state lives from where it is applied**

---

# **5. Change Stream Integration**

Cluster-wide `watch()` is not just another helper.  
It is an integration point between:

* client scope
* change stream creation
* admin-level aggregation behavior

For change-stream-capable modules, documentation should always explain:

* scope of watching
* whether the API is evented, iterable, or both
* resource ownership and `close()` behavior

---

# **6. Summary**

The mental model chapter should help the reader understand:

* what state the module owns
* what objects it creates
* how control flows through the module
* which neighboring modules it coordinates with

That turns API docs into real engineering docs.

---

Reply: “Begin Chapter 4” to continue.

---

# 10) Rules for the later chapters

For the remaining chapters, keep the same structural discipline as the example you shared, but adapt it to the module’s layer.

## API chapters must include

* export table
* class/member table where relevant
* options tables
* return values
* side effects
* cleanup/resource behavior
* errors and exceptions
* examples for every major API

## Recipe chapters must include

* at least 8 real recipes
* scenario
* code
* explanation
* gotchas
* best practices

## Troubleshooting chapter must include a matrix

| Symptom | Likely cause | How to confirm | Fix |
| ------- | ------------ | -------------- | --- |

## Security chapter must be specific

Good topics:

* credentials in URLs
* operator injection risks
* unsafe raw command execution
* admin command scope
* file upload boundaries
* log redaction
* cleanup on errors

## Performance chapter must be practical

Good topics:

* pool reuse
* cursor batching
* materialization vs iteration
* stream buffering
* handle caching
* connection wait queues
* memory costs of `.toArray()`-style APIs
* deployment-time costs for migration scanners

---

# 11) Consistency rules

Use consistent naming across all RawMongo docs:

* `client`
* `db`
* `collection`
* `filter`
* `update`
* `document`
* `options`
* `session`
* `transaction`
* `cursor`
* `pipeline`
* `builder`
* `model`
* `schema`
* `migration`
* `bucket`
* `change stream`
* `resume token`

Do not rename APIs to sound nicer than the code.

---

# 12) Final instruction to the documentation generator

When writing the actual docs:

* obey single-module scope
* use the source code as the source of truth
* do not invent APIs
* keep the chaptered example style above
* produce one chapter per response
* end every chapter with the continuation prompt

Start at:

```md
# **RawMongo — <Module/File> Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---
```
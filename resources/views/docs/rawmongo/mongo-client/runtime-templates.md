---
title: Runtime Templates
description: CHAPTER 20 — Copy/Paste Runtime Templates
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Runtime Templates
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---


*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter provides practical, source-aligned templates for using `MongoClient` safely in applications, tests, scripts, workers, and framework-managed environments.

These templates intentionally keep lifecycle ownership explicit:

```text
create client
  -> connect once
  -> use scoped handles
  -> close owned resources
  -> close client
```

They avoid undocumented behavior, avoid assuming that helper globals are isolated, and use command-level APIs where session propagation must be explicit.

---

### **1. Template Selection Table**

| Template                 | Use when                                      | Primary owner                    |
| ------------------------ | --------------------------------------------- | -------------------------------- |
| Basic service client     | One process owns one Mongo runtime            | Application startup/shutdown     |
| Repository factory       | A module should borrow a client               | Caller                           |
| Transactional operation  | Session/transaction metadata must be explicit | Operation scope                  |
| Change-stream worker     | Long-running watcher process                  | Worker runtime                   |
| Multi-database runtime   | One client works across several DBs           | Application                      |
| Multi-client runtime     | Separate clients are intentional              | Application                      |
| Test runtime             | Tests need isolation and cleanup              | Test harness                     |
| Provider-managed runtime | RawNode container owns lifecycle              | `MongoServiceProvider` / manager |
| Instrumented runtime     | App wants timing and safe logs                | Application wrapper              |

> **Warning**
> These examples do not use hidden background work. Every template performs its lifecycle work directly in the current runtime.

---

### **2. Basic Service Client Template**

Use this for a normal app or script where the application owns the client.

```js picker
import { MongoClient } from "#rawmongo";

export async function main() {
  const client = await new MongoClient(
    "mongodb://localhost:27017/app?minPoolSize=1&maxPoolSize=10"
  ).connect();

  try {
    const db = client.db(); // "app" after connect()
    const users = db.collection("users");

    const count = await users.countDocuments({});
    console.log({ count });
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
```

#### **Why this template is safe**

* `connect()` is awaited before real operations.
* `db()` resolves the URI-path database only after `connect()`.
* `close()` is called from `finally`.
* No helper globals are required.

---

### **3. Repository Factory Template**

Use this when a reusable module should not own connection lifecycle.

```js picker
// repositories/users.js
export function createUserRepository({ client, dbName = "app" }) {
  const users = client.db(dbName).collection("users");

  return {
    findByEmail(email) {
      return users.findOne({ email });
    },

    countActive() {
      return users.countDocuments({ active: true });
    },

    insertUser(document) {
      return users.insertOne(document);
    },
  };
}
```

Usage:

```js picker
import { MongoClient } from "#rawmongo";
import { createUserRepository } from "./repositories/users.js";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  const users = createUserRepository({ client, dbName: "app" });

  await users.insertUser({
    email: "a@example.com",
    active: true,
  });

  console.log(await users.findByEmail("a@example.com"));
} finally {
  await client.close();
}
```

#### **Ownership rule**

```text
Caller creates client.
Caller connects client.
Repository borrows client.
Caller closes client.
```

> **Tip**
> Repositories should generally receive `client` and `dbName` explicitly. That avoids accidental dependence on shared `Model` or `Mongo` state.

---

### **4. Transactional Operation Template**

Use command-level operations when transaction/session propagation must be explicit.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();
const db = client.db("app");
const session = client.startSession();

try {
  await session.withTransaction(async (session) => {
    await db.command({
      update: "accounts",
      updates: [
        {
          q: { owner: "A" },
          u: { $inc: { balance: -100 } },
          multi: false,
          upsert: false,
        },
      ],
      ordered: true,
    }, { session });

    await db.command({
      update: "accounts",
      updates: [
        {
          q: { owner: "B" },
          u: { $inc: { balance: 100 } },
          multi: false,
          upsert: false,
        },
      ],
      ordered: true,
    }, { session });

    await db.command({
      insert: "account_events",
      documents: [
        {
          type: "transfer",
          from: "A",
          to: "B",
          amount: 100,
        },
      ],
    }, { session });
  });
} finally {
  session.endSession();
  await client.close();
}
```

#### **Why this template is safe**

`Db.command(...)` forwards options into the client command bridge. `MongoClient.executeCommand(...)` is the code path where session metadata and transaction fields are visibly injected.

> **Warning**
> Do not assume every collection convenience method preserves caller-provided `session` options in the current implementation. Use `db.command(...)` or `client.executeCommand(...)` for transaction-critical flows.

---

### **5. Direct `executeCommand()` Template**

Use this only when you intentionally want the raw client-level bridge.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  const result = await client.executeCommand("app", {
    find: "users",
    filter: { active: true },
  });

  console.log(result);
} finally {
  await client.close();
}
```

#### **When to use this**

Use direct `executeCommand()` when:

* you need exact raw command shape,
* you need explicit database routing through `$db`,
* you understand that RawMongo returns the raw command result,
* you are intentionally bypassing higher-level helpers.

> **Warning**
> `executeCommand()` is an expert-level surface. It does not sanitize raw command documents or apply a command allowlist.

---

### **6. Change-Stream Worker Template**

Use database or collection watch by default. Use client-level watch only when cluster-wide visibility is intended.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

const stream = client.db("app").watch([], {
  fullDocument: "default",
});

try {
  for await (const change of stream) {
    console.log({
      operationType: change.operationType,
      namespace: change.ns,
      resumeToken: change._id,
    });

    // Persist change._id only after successful processing.
  }
} finally {
  await stream.close();
  await client.close();
}
```

#### **Cluster-wide variant**

```js picker
const clusterStream = client.watch([], {
  fullDocument: "updateLookup",
});
```

#### **Why this distinction matters**

```text
collection.watch(...) -> collection scope
db.watch(...)         -> database scope
client.watch(...)     -> cluster scope
```

> **Warning**
> `client.watch()` is the broadest watch path. It is not a shorthand for `db.watch()`.

---

### **7. Evented Change-Stream Template**

Use this when the process should react continuously to change events.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();
const stream = client.db("app").watch();

stream.on("change", (change) => {
  console.log("[change]", {
    operationType: change.operationType,
    namespace: change.ns,
    resumeToken: change._id,
  });
});

stream.on("error", (err) => {
  console.error("[change-stream-error]", err);
});

stream.on("close", () => {
  console.log("[change-stream-close]");
});

process.once("SIGINT", async () => {
  await stream.close();
  await client.close();
});
```

#### **Activation behavior**

Adding the first `"change"` listener activates the stream path. Without a listener or iterator call, a `ChangeStream` object can exist while its cursor is still uninitialized.

---

### **8. Multi-Database Template**

Use one client when several databases belong to the same runtime.

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  const appDb = client.db("app");
  const auditDb = client.db("audit");
  const jobsDb = client.db("jobs");

  await appDb.collection("users").insertOne({
    email: "a@example.com",
  });

  await auditDb.collection("entries").insertOne({
    event: "user-created",
    email: "a@example.com",
  });

  await jobsDb.collection("queue").insertOne({
    type: "send-welcome-email",
    email: "a@example.com",
  });
} finally {
  await client.close();
}
```

#### **Why this template is safe**

`client.db(name)` creates a database wrapper. It does not create another client or another lifecycle owner.

---

### **9. Multi-Client Template**

Use this only when separate clients are intentional.

```js picker
import { MongoClient } from "#rawmongo";

const primary = await new MongoClient("mongodb://localhost:27017/app").connect();
const audit = await new MongoClient("mongodb://localhost:27017/audit").connect();

try {
  const users = primary.db("app").collection("users");
  const entries = audit.db("audit").collection("entries");

  await users.insertOne({ email: "a@example.com" });
  await entries.insertOne({ event: "user-created" });
} finally {
  await audit.close();
  await primary.close();
}
```

#### **Important rule**

In multi-client code, prefer explicit handles:

```js picker
primary.db("app").collection("users");
audit.db("audit").collection("entries");
```

Avoid relying on shared helpers such as:

```js picker
Mongo.collection("users");
User.native();
```

unless the shared default client and database are intentionally controlled.

> **Warning**
> Each successful `connect()` rewires shared `Model` and `Mongo` defaults. Explicit handles are safer for isolation.

---

### **10. `Mongo` Convenience Template**

Use `Mongo` only after a client has already been connected and wired.

```js picker
import { MongoClient, Mongo } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  const users = Mongo.collection("users");

  await users.insertOne({
    email: "a@example.com",
    active: true,
  });

  console.log(await users.findOne({ email: "a@example.com" }));
} finally {
  await client.close();
}
```

#### **Explicit `Mongo` factory variant**

Use this in tests or multi-client code.

```js picker
const users = Mongo.collection("users", {
  client,
  dbName: "app",
});
```

#### **Why this template is safe**

The explicit variant avoids dependence on whichever client was most recently wired into shared static state.

---

### **11. `Model` Template With Raw Escape Hatch**

Use this when you want model-level convenience while preserving access to the raw collection.

```js picker
import { MongoClient, Model } from "#rawmongo";

class User extends Model {}

const client = await new MongoClient("mongodb://localhost:27017/app").connect();

try {
  await User.native().insertOne({
    email: "a@example.com",
    active: true,
  });

  const first = await User.first();
  console.log(first);

  const rawUsers = User.native();
  console.log(await rawUsers.countDocuments({}));
} finally {
  await client.close();
}
```

#### **Test cleanup variant**

```js picker
afterEach(async () => {
  User.clearCaches({ global: true });
  await client.close();
});
```

> **Tip**
> Use `Model.native()` when you need exact collection behavior without leaving the model’s resolved collection context.

---

### **12. Test Runtime Template**

Use explicit client and database values to keep tests isolated.

```js picker
import { MongoClient, Model, Mongo } from "#rawmongo";

class User extends Model {}

let client;

beforeEach(async () => {
  client = await new MongoClient(
    "mongodb://localhost:27017/rawmongo_test"
  ).connect();
});

afterEach(async () => {
  User.clearCaches({ global: true });
  await client.close();
});

test("creates and reads a user", async () => {
  const users = Mongo.collection("users", {
    client,
    dbName: "rawmongo_test",
  });

  await users.insertOne({
    email: "test@example.com",
  });

  const found = await users.findOne({
    email: "test@example.com",
  });

  expect(found.email).toBe("test@example.com");
});
```

#### **Why this template is safe**

* The test owns the client.
* The test names the database explicitly.
* `Mongo.collection(...)` receives explicit `{ client, dbName }`.
* Model caches are cleared during cleanup.

---

### **13. Provider-Managed Template**

Use this in a RawNode application where `MongoServiceProvider` owns lifecycle.

```js picker
const mongo = app.resolve("mongo");

await mongo.ready();

const db = app.resolve("db");
const settings = app.resolve("mongo.settings");

console.log({
  url: settings.url, // provider-redacted URL
  database: settings.database,
  minPoolSize: settings.minPoolSize,
  maxPoolSize: settings.maxPoolSize,
});

const users = db.collection("users");
console.log(await users.countDocuments({}));
```

#### **Why this template is safe**

The provider/manager layer owns:

* eager or lazy connection policy,
* redacted settings exposure,
* connect timeout handling,
* shutdown timeout handling,
* cached handle cleanup.

The raw `MongoClient` still owns the underlying pool.

> **Warning**
> In provider-managed apps, do not create extra raw clients unless isolation is intentional.

---

### **14. Instrumented Client Template**

Use this to time startup, commands, and shutdown without monkey-patching RawMongo internals.

```js picker
import { MongoClient } from "#rawmongo";

function redactMongoUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);

    if (url.username) url.username = "***";
    if (url.password) url.password = "***";

    return url.toString();
  } catch {
    return "<invalid-mongo-url>";
  }
}

async function connectMongo(url, options = {}) {
  const started = Date.now();
  const client = new MongoClient(url, options);

  try {
    await client.connect();

    console.log("[mongo.connect.ok]", {
      url: redactMongoUrl(client.url),
      durationMs: Date.now() - started,
      db: client.s.parsedUrl?.pathname?.slice(1) || "test",
    });

    return client;
  } catch (err) {
    console.error("[mongo.connect.fail]", {
      url: redactMongoUrl(url),
      durationMs: Date.now() - started,
      message: err.message,
    });

    throw err;
  }
}

async function timedCommand(db, command, options = {}) {
  const started = Date.now();
  const commandName = Object.keys(command)[0] || "unknown";

  try {
    const result = await db.command(command, options);

    console.log("[mongo.command.ok]", {
      db: db.databaseName,
      command: commandName,
      durationMs: Date.now() - started,
      ok: result?.ok,
    });

    return result;
  } catch (err) {
    console.error("[mongo.command.fail]", {
      db: db.databaseName,
      command: commandName,
      durationMs: Date.now() - started,
      message: err.message,
    });

    throw err;
  }
}

const client = await connectMongo("mongodb://localhost:27017/app");

try {
  await timedCommand(client.db("app"), { ping: 1 });
} finally {
  await client.close();
}
```

#### **Why this template is safe**

* It wraps public lifecycle boundaries.
* It redacts credentials in URLs.
* It logs command names, not full raw command bodies.
* It avoids monkey-patching `executeCommand()`.

---

### **15. Graceful Shutdown Template**

Use this when the runtime owns streams and sessions.

```js picker
import { MongoClient, Model } from "#rawmongo";

const client = await new MongoClient("mongodb://localhost:27017/app").connect();
const session = client.startSession();
const stream = client.db("app").watch();

async function shutdown() {
  try {
    await stream.close();
  } catch (err) {
    console.warn("[mongo.stream.close.warn]", err);
  }

  try {
    session.endSession();
  } catch (err) {
    console.warn("[mongo.session.end.warn]", err);
  }

  try {
    Model.clearCaches({ global: true });
  } catch (err) {
    console.warn("[mongo.model.cache.warn]", err);
  }

  await client.close();
}

process.once("SIGINT", async () => {
  await shutdown();
  process.exitCode = 0;
});

process.once("SIGTERM", async () => {
  await shutdown();
  process.exitCode = 0;
});
```

#### **Cleanup ownership**

| Resource           | Cleanup                  |
| ------------------ | ------------------------ |
| `ChangeStream`     | `await stream.close()`   |
| `ClientSession`    | `session.endSession()`   |
| `Model` caches     | `Model.clearCaches(...)` |
| `MongoClient` pool | `await client.close()`   |

> **Warning**
> `client.close()` closes the pool. It does not automatically close streams, end sessions, or clear model caches.

---

### **16. Safe URL Construction Template**

Use this when building a Mongo URL from environment variables.

```js picker
function buildMongoUrl({
  host = "localhost",
  port = 27017,
  database = "app",
  username,
  password,
  authSource,
  tls,
  minPoolSize,
  maxPoolSize,
}) {
  const auth =
    username && password
      ? `${encodeURIComponent(username)}:${encodeURIComponent(password)}@`
      : "";

  const url = new URL(`mongodb://${auth}${host}:${port}/${database}`);

  if (authSource) {
    url.searchParams.set("authSource", authSource);
  }

  if (minPoolSize != null) {
    url.searchParams.set("minPoolSize", String(minPoolSize));
  }

  if (maxPoolSize != null) {
    url.searchParams.set("maxPoolSize", String(maxPoolSize));
  }

  return {
    url: url.toString(),
    options: {
      tls: !!tls,
    },
  };
}

const { url, options } = buildMongoUrl({
  host: "localhost",
  port: 27017,
  database: "app",
  username: process.env.MONGO_USER,
  password: process.env.MONGO_PASSWORD,
  authSource: "admin",
  minPoolSize: 1,
  maxPoolSize: 10,
  tls: false,
});

const client = await new MongoClient(url, options).connect();
```

#### **Why this template is safe**

* Credentials are URL-encoded.
* `authSource` is placed in the URI query string.
* Pool size query params are visible to `MongoClient.connect()`.
* `tls` is passed as a constructor option, which the raw client reads.

---

### **17. Template Anti-Patterns**

| Anti-pattern                                                  | Replace with                                             |
| ------------------------------------------------------------- | -------------------------------------------------------- |
| Creating `new MongoClient(...)` inside every request          | One startup-owned client                                 |
| Calling `client.db()` before `connect()` and expecting URI DB | `await client.connect()` first, or pass explicit DB name |
| Logging `client.url` directly                                 | Redact username/password first                           |
| Using `client.watch()` for normal DB watchers                 | Use `client.db("name").watch()`                          |
| Letting repositories close borrowed clients                   | Close only in lifecycle owner                            |
| Assuming `close()` clears helper globals                      | Clear model caches or rewire explicitly                  |
| Assuming provider settings are raw constructor options        | Distinguish provider policy from raw client options      |

---

### **18. Final Template Rule**

The safest copy/paste rule is:

```text
Use MongoClient to own lifecycle.
Use Db to own database scope.
Use Mongo for raw convenience only after wiring.
Use Model for ORM behavior with native() as the escape hatch.
Use command-level operations when session behavior must be explicit.
Close each resource at the layer that owns it.
```

These templates are intentionally conservative. They align with the implementation’s real ownership boundaries and avoid relying on behavior that the source does not guarantee.


---
title: Production Runbooks
description: CHAPTER 16 — Production Runbooks & Incident Response
section: rawmongo-admin
docPath: 1.x/rawmongo/admin/production-runbooks
category: Production Runbooks
chapter: 1
# sourceFile: src/rawmongo/driver/admin.js
tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Purpose of This Chapter**

This chapter converts the source-level behavior of `driver/admin.js` into practical production runbooks. Earlier chapters established the API contract. This chapter answers a different question:

**When an `Admin` call fails, stalls, returns an unexpected shape, or affects the wrong database, what should an operator or maintainer check first?**

The answer starts with the module’s core design: `Admin` stores a `Db` reference, routes `command()` and the fixed wrappers through `executeCommand('admin', ...)`, and treats `validateCollection()` as the one db-scoped exception by calling `executeCommand(this.db.databaseName, ...)`. The actual connection, `$db` injection, session handling, and cleanup live below `Admin` in `MongoClient.executeCommand()`.

> **Note**
> These runbooks intentionally do not invent server-side MongoDB error messages. Where an error comes from the server rather than RawMongo source, this chapter labels it as deployment-dependent.

---

### **2. Runbook Index**

| Incident                                               | First suspect                       | Fastest source-backed check                               |
| ------------------------------------------------------ | ----------------------------------- | --------------------------------------------------------- |
| `Admin` call throws before reaching MongoDB            | disconnected client                 | `executeCommand()` throws if `this.s.pool` is missing     |
| `validateCollection()` checks the wrong database       | implicit or wrong parent `Db`       | inspect `admin.db.databaseName`                           |
| `admin.ping()` returns an object, not `true`           | raw reply passthrough               | `Admin` and `executeCommand()` do not normalize replies   |
| session-backed call changes later transaction behavior | first transactional command framing | `executeCommand()` clears `session.isStartingTransaction` |
| admin call stalls under load                           | pool pressure                       | pool acquisition can wait and eventually timeout          |
| admin command exposes too much diagnostic data         | raw reply logging                   | `Admin` does not redact                                   |
| replica-set status fails                               | server/topology/privilege issue     | `replSetGetStatus()` does no local topology guard         |
| teardown appears silent                                | best-effort session end             | `endSession()` swallows teardown errors                   |

---

### **3. Runbook 1 — `Admin` Call Fails Before Any Server Reply**

#### **Symptom**

An admin method throws:

```text picker
Client must be connected before running operations
```

#### **Source-proven cause**

Every `Admin` method eventually delegates to `MongoClient.executeCommand()`. That method checks whether `this.s.pool` exists and throws `"Client must be connected before running operations"` when it does not. This applies to `ping()`, `serverStatus()`, `buildInfo()`, `listDatabases()`, `replSetGetStatus()`, `command()`, and `validateCollection()`.

#### **Confirm**

Check the call sequence. The client must be connected before the admin operation:

```js picker
const client = new MongoClient("mongodb://127.0.0.1:27017/app");

// Wrong: no connect()
await client.db("app").admin().ping();
```

#### **Fix**

```js picker
const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

try {
  const reply = await client.db("app").admin().ping();
  console.log(reply);
} finally {
  await client.close();
}
```

`MongoClient.close()` closes the pool if one exists, while `Admin` itself has no close method and owns no closeable resource.

---

### **4. Runbook 2 — `validateCollection()` Hits the Wrong Database**

#### **Symptom**

Validation appears to run against `test`, the URL-path database, or another database you did not expect.

#### **Source-proven cause**

`validateCollection()` does not route through `Admin.command()` and does not force `'admin'`. It builds:

```js picker
const cmd = {
  validate: collectionName,
  ...options
};
```

then executes against:

```js picker
this.db.databaseName
```

So the parent `Db` controls the validation target. `MongoClient.db(dbName)` uses the explicit `dbName` when provided, otherwise it falls back to the connection-string path database or `"test"`.

#### **Confirm**

Log or inspect the parent database name:

```js picker
const db = client.db(); // may default to URL DB or "test"
const admin = db.admin();

console.log(admin.db.databaseName);
await admin.validateCollection("users");
```

#### **Fix**

Make the parent database explicit:

```js picker
const admin = client.db("app").admin();
await admin.validateCollection("users");
```

For stricter payload/options separation, use `Db.command()` instead:

```js picker
await client.db("app").command(
  { validate: "users" },
  { session }
);
```

`Db.command()` executes against `this.databaseName` and keeps `command` and `options` separate, unlike `Admin.validateCollection()`, which merges `...options` into the command body.

---

### **5. Runbook 3 — `validateCollection()` Uses the Wrong Collection Name**

#### **Symptom**

The first argument to `validateCollection(collectionName, options)` appears to be ignored or overridden.

#### **Source-proven cause**

The spread order is:

```js picker
{
  validate: collectionName,
  ...options
}
```

That means `options.validate` overwrites the `collectionName` argument. This is normal JavaScript object spread behavior and is directly present in the implementation.

#### **Confirm**

Search for broad option bags like this:

```js picker
await admin.validateCollection("users", {
  validate: "orders",
  full: true
});
```

The outgoing command body becomes:

```js picker
{
  validate: "orders",
  full: true
}
```

#### **Fix**

Do not pass `validate` inside the second argument. If the second argument is built dynamically, sanitize it before calling `validateCollection()`:

```js picker
const { validate, ...safeOptions } = maybeUserOptions;

await client
  .db("app")
  .admin()
  .validateCollection("users", safeOptions);
```

For command-level clarity, prefer:

```js picker
await client.db("app").command(
  { validate: "users", full: true },
  { session }
);
```

---

### **6. Runbook 4 — `ping()` Does Not Return `true`**

#### **Symptom**

Application code expects:

```js picker
const ok = await admin.ping();
if (ok) { ... }
```

but receives an object.

#### **Source-proven cause**

`ping()` is implemented as:

```js picker
return this.command({ ping: 1 }, options);
```

`Admin.command()` returns `this.db.client.executeCommand(...)`, and `executeCommand()` returns the raw result from `conn.command(finalCommand, options)`. There is no boolean conversion or result normalization in either layer.

#### **Confirm**

Inspect the raw reply:

```js picker
const reply = await admin.ping();
console.log(reply);
```

#### **Fix**

Normalize at your application boundary:

```js picker
async function healthcheck(client) {
  const reply = await client.db("app").admin().ping();

  return {
    ok: reply?.ok === 1,
    raw: reply
  };
}
```

> **Tip**
> Keep this normalization in one health or diagnostics module. Do not scatter raw reply assumptions across route handlers.

---

### **7. Runbook 5 — Session-Backed Admin Call Changes Transaction Behavior**

#### **Symptom**

A later command in the same transaction does not include `startTransaction: true`, or the session state appears to change after the first admin call.

#### **Source-proven cause**

`ClientSession.startTransaction()` sets `inTransaction = true`, increments `txnNumber`, and sets `isStartingTransaction = true`. Then `MongoClient.executeCommand()` checks `options.session`. If the session is in a transaction, it attaches `txnNumber` and `autocommit: false`; if `session.isStartingTransaction` is true, it also attaches `startTransaction: true` and immediately resets `session.isStartingTransaction = false`.

#### **Confirm**

Look for this sequence:

```js picker
const session = client.startSession();
session.startTransaction();

await client.db("app").admin().ping({ session });        // first transactional command
await client.db("app").admin().serverStatus({ session }); // later command
```

Only the first command carries `startTransaction: true`.

#### **Fix**

Treat this as expected transaction framing. Do not write code that expects `startTransaction` to appear on every command in a transaction. Also remember that `Admin` does not determine whether a given admin command is valid inside a server-side transaction; it only forwards the session to the client execution layer.

---

### **8. Runbook 6 — Admin Calls Stall or Timeout Under Load**

#### **Symptom**

Admin commands are slow during bursts of traffic, or a pool wait timeout appears.

#### **Source-proven cause**

`Admin` does not use a separate pool. All calls route into `MongoClient.executeCommand()`, which acquires a connection from the shared pool. The pool first reuses available connections, then creates new ones while under `maxPoolSize`, then enters a wait loop that can reject with:

```text picker
Connection pool wait queue timeout
```

after 5 seconds.

#### **Confirm**

Check whether admin calls happen on hot paths or in parallel with application CRUD calls using the same client.

Risky pattern:

```js picker
app.get("/status", async (req, res) => {
  const status = await client.db("app").admin().serverStatus();
  res.json(status);
});
```

This can put a potentially heavy raw admin reply on a high-traffic route.

#### **Fix**

Prefer small liveness probes for hot paths:

```js picker
app.get("/health", async (req, res) => {
  const reply = await client.db("app").admin().ping();
  res.json({ ok: reply?.ok === 1 });
});
```

Move heavier diagnostics to restricted, low-frequency tooling:

```js picker
async function collectDiagnostics(client) {
  const admin = client.db("app").admin();

  return {
    buildInfo: await admin.buildInfo(),
    serverStatus: await admin.serverStatus()
  };
}
```

---

### **9. Runbook 7 — `replSetGetStatus()` Fails in Some Environments**

#### **Symptom**

`admin.replSetGetStatus()` works in one deployment but fails in another.

#### **Source-proven cause**

The method simply sends:

```js picker
{ replSetGetStatus: 1 }
```

through `Admin.command()`, which targets `'admin'`. There is no local topology check, privilege check, or fallback logic in `admin.js`. Any rejection is therefore from the lower command/server path, not from a preflight guard in `Admin`.

#### **Confirm**

Check the environment before assuming a RawMongo bug:

```js picker
try {
  const repl = await client.db("app").admin().replSetGetStatus();
  console.dir(repl, { depth: null });
} catch (err) {
  console.error("Replica-set status command failed:", err);
}
```

#### **Fix**

Wrap this call in deployment-aware diagnostics code:

```js picker
async function maybeReplicaSetStatus(client) {
  const admin = client.db("app").admin();

  try {
    return {
      supported: true,
      status: await admin.replSetGetStatus()
    };
  } catch (error) {
    return {
      supported: false,
      error: error.message
    };
  }
}
```

> **⚠️ Needs verification**
> The exact server error text depends on MongoDB deployment, topology, and privileges. RawMongo source only proves that the command is forwarded.

---

### **10. Runbook 8 — Sensitive Data Appears in Logs**

#### **Symptom**

Operational logs include full `serverStatus()`, `buildInfo()`, or arbitrary `admin.command()` replies.

#### **Source-proven cause**

`Admin` returns raw replies. It does not redact, filter, or normalize the object returned by `executeCommand()`. `executeCommand()` itself returns the raw result from `conn.command(...)`.

#### **Confirm**

Search for direct logging:

```js picker
console.log(await admin.serverStatus());
console.dir(await admin.command(command), { depth: null });
logger.info(await admin.listDatabases());
```

#### **Fix**

Normalize and redact before logging:

```js picker
async function safeAdminHealthLog(client) {
  const reply = await client.db("app").admin().ping();

  return {
    ok: reply?.ok === 1
  };
}
```

For diagnostics, keep raw replies behind restricted tooling:

```js picker
async function restrictedDiagnostics(client) {
  const admin = client.db("app").admin();

  return {
    buildInfo: await admin.buildInfo(),
    serverStatus: await admin.serverStatus()
  };
}
```

> **Warning**
> `Admin.command()` is a trusted internal escape hatch. Do not expose it directly to request bodies, query parameters, or untrusted configuration.

---

### **11. Runbook 9 — Session Teardown Looks Silent**

#### **Symptom**

`session.endSession()` produces no visible error even when teardown might have failed.

#### **Source-proven cause**

`ClientSession.endSession()` sets `hasEnded = true`, sends `endSessions` to the `'admin'` database with `{ session: null }`, and intentionally swallows any resulting error with `.catch(() => {})`. This is not an `Admin` method, but it uses the same admin command path and matters when admin calls are session-backed.

#### **Confirm**

Check whether observability depends on `endSession()` throwing. It will not expose teardown errors from that fire-and-forget call.

#### **Fix**

Log or handle errors around the actual work, not around teardown:

```js picker
const session = client.startSession();

try {
  const reply = await client.db("app").admin().ping({ session });
  console.log(reply);
} catch (error) {
  console.error("Admin operation failed:", error);
  throw error;
} finally {
  session.endSession();
}
```

---

### **12. Incident Checklist**

Use this checklist during an `Admin` incident:

| Check                                                          | Why                                                                        |
| -------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Was `client.connect()` awaited?                                | `executeCommand()` throws if no pool exists                                |
| Was the correct parent `Db` used?                              | `validateCollection()` targets `this.db.databaseName`                      |
| Is the call one of the fixed wrappers or raw `command()`?      | Fixed wrappers route to `'admin'`; raw `command()` forwards caller payload |
| Was a broad `options` object passed to `validateCollection()`? | `...options` is merged into the command body                               |
| Was `{ session }` passed?                                      | `executeCommand()` injects `lsid` and possible transaction fields          |
| Is this the first command in a transaction?                    | `startTransaction: true` is one-shot and clears `isStartingTransaction`    |
| Are pool wait errors present?                                  | Admin calls share the same pool as other driver operations                 |
| Is raw reply data being logged?                                | `Admin` does no redaction or normalization                                 |

---

### **13. Safe Production Wrapper Pattern**

A small wrapper makes most incidents easier to prevent:

```js picker
export class SafeRawMongoAdmin {
  constructor(client, dbName) {
    this.client = client;
    this.dbName = dbName;
  }

  admin() {
    return this.client.db(this.dbName).admin();
  }

  async health() {
    const reply = await this.admin().ping();
    return { ok: reply?.ok === 1 };
  }

  async listDatabaseNames() {
    const reply = await this.admin().listDatabases();
    return (reply?.databases || []).map((db) => db.name);
  }

  async validateCollection(collectionName, options = {}) {
    const { validate, session, ...commandOptions } = options;

    return this.client.db(this.dbName).command(
      { validate: collectionName, ...commandOptions },
      session ? { session } : {}
    );
  }
}
```

This wrapper follows the source-proven shape of the module: use `Admin` for server-level wrappers, normalize raw replies at the service boundary, and use `Db.command()` for validation when payload/options separation matters.

---

### **14. Summary**

Production incidents around `driver/admin.js` usually come from one of four misunderstandings:

1. assuming `Admin` connects, closes, retries, redacts, or authorizes by itself
2. assuming every `Admin` method targets `'admin'`
3. assuming replies are normalized
4. forgetting that sessions and transactions are handled below `Admin`

The source gives a simpler model. `Admin` is a public, thin façade over `executeCommand()`. Most methods target `'admin'`; `validateCollection()` targets the parent database and merges `options` into the command body; `executeCommand()` owns `$db` injection, session framing, connection checkout, and connection release; `ClientSession` owns transaction state and best-effort teardown.

That is the runbook-level contract to use during production debugging.

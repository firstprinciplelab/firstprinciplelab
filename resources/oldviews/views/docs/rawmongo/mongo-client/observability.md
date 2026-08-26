---
title: Observability
description: CHAPTER 18 — Observability, Logging, and Safe Instrumentation
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Observability,
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents what can be observed from `MongoClient` safely, what is **not** instrumented by the module itself, and how to add application-level logging without changing RawMongo internals.

`MongoClient` is intentionally small. It does not include a metrics registry, tracing system, debug logger, command monitoring API, or built-in redaction layer. The observable surfaces are:

* awaited lifecycle calls such as `connect()` and `close()`,
* awaited database operations that route through `executeCommand()`,
* inherited `EventEmitter` behavior,
* `ChangeStream` events,
* provider-level logging when `MongoServiceProvider` is used,
* and internal state that can be read for diagnostics but should not be treated as stable public API.

---

### **1. Observability Surface Map**

| Surface                                           | Built into `MongoClient`?       | Stable for app use? | Best use                  |
| ------------------------------------------------- | ------------------------------- | ------------------- | ------------------------- |
| `await client.connect()` timing                   | ✅ Yes, by wrapping the call     | ✅ Yes               | startup latency           |
| `await client.close()` timing                     | ✅ Yes, by wrapping the call     | ✅ Yes               | shutdown latency          |
| `client.on("error")`                              | ✅ Relay is wired from pool      | ⚠️ Limited          | secondary diagnostics     |
| `client.on("close")`                              | ✅ Relay is wired from pool      | ⚠️ Limited          | secondary diagnostics     |
| `db.command(...)` timing                          | ✅ Available through public API  | ✅ Yes               | command-level metrics     |
| `client.executeCommand(...)` timing               | ✅ Callable, but internal-facing | ⚠️ Advanced         | low-level instrumentation |
| `ChangeStream` `"change"` / `"error"` / `"close"` | ✅ Yes                           | ✅ Yes               | watcher observability     |
| `client.s.pool.*` inspection                      | ✅ Code-visible                  | ❌ Internal          | incident debugging only   |
| provider logs                                     | ✅ In `MongoServiceProvider`     | ✅ Provider-level    | framework lifecycle logs  |
| redacted provider settings                        | ✅ In provider                   | ✅ Provider-level    | safe config display       |

> **Warning**
> Do not confuse “code-visible” with “public contract.” `client.s.pool`, `pool.available`, `pool.inUse`, `Model._client`, and `Mongo._client` are useful for debugging, but they are implementation details.

---

### **2. What `MongoClient` Emits**

`MongoClient` extends `EventEmitter`. During `connect()`, it attaches two relays from the pool:

```js picker
this.s.pool.on("error", (err) => this.emit("error", err));
this.s.pool.on("close", () => this.emit("close"));
```

That is the full client-level event behavior shown in this module.

#### **2.1 Supported event hooks**

```js picker
const client = await new MongoClient("mongodb://localhost:27017/app").connect();

client.on("error", (err) => {
  console.error("[mongo.client.error]", err);
});

client.on("close", () => {
  console.warn("[mongo.client.close]");
});
```

#### **2.2 Event limitation**

The relay exists, but the shown `ConnectionPool.close()` implementation does not visibly emit a pool-level `"close"` event. It marks the pool closed, destroys tracked connections, clears `available`, and clears `inUse`.

So this is the safe interpretation:

> `MongoClient` has event relay wiring, but `await client.close()` itself is the reliable shutdown signal.

Do not build production shutdown correctness around the client `"close"` event alone.

---

### **3. Change Stream Observability**

`ChangeStream` has the strongest event surface in this part of RawMongo.

It supports:

* `"change"` — emitted for delivered change documents in evented mode,
* `"error"` — emitted when `_streamEvents()` catches an error while the stream is active,
* `"close"` — emitted by `close()` after setting `isClosed = true` and closing the cursor if present.

#### **3.1 Evented stream logging**

```js picker
const stream = client.db("app").watch([], {
  fullDocument: "default"
});

stream.on("change", (change) => {
  console.log("[mongo.change]", {
    operationType: change.operationType,
    namespace: change.ns,
    hasResumeToken: !!change._id,
  });
});

stream.on("error", (err) => {
  console.error("[mongo.change.error]", err);
});

stream.on("close", () => {
  console.log("[mongo.change.close]");
});
```

#### **3.2 Iterator-mode checkpoint logging**

```js picker
const stream = client.db("app").watch();

try {
  for await (const change of stream) {
    console.log("[mongo.change.processed]", {
      operationType: change.operationType,
      resumeToken: change._id,
    });

    // Store change._id only after successful processing.
  }
} finally {
  await stream.close();
}
```

#### **3.3 Scope should be logged**

Because `client.watch()` is cluster-wide, always log the intended scope when creating a watcher.

```js picker
function watchDatabase(client, dbName, pipeline = [], options = {}) {
  console.log("[mongo.watch.start]", {
    scope: "database",
    dbName,
    fullDocument: options.fullDocument ?? "default",
  });

  return client.db(dbName).watch(pipeline, options);
}
```

For cluster-wide watch:

```js picker
console.warn("[mongo.watch.start]", {
  scope: "cluster",
  requiresAdminPrivileges: true,
});

const stream = client.watch();
```

> **Warning**
> `client.watch()` should be observable as a special event in your logs because it uses the broadest watch scope shown in the code.

---

### **4. Timing Startup and Shutdown**

`connect()` and `close()` are ordinary async methods, so the safest instrumentation is to wrap them at the application boundary.

#### **4.1 Startup timing**

```js picker
import { MongoClient } from "#rawmongo";

async function connectMongo(url, options = {}) {
  const started = Date.now();
  const client = new MongoClient(url, options);

  try {
    await client.connect();

    console.log("[mongo.connect.ok]", {
      durationMs: Date.now() - started,
      db: client.s.parsedUrl?.pathname?.slice(1) || "test",
      minPoolSize: client.s.pool?.minPoolSize,
      maxPoolSize: client.s.pool?.maxPoolSize,
    });

    return client;
  } catch (err) {
    console.error("[mongo.connect.fail]", {
      durationMs: Date.now() - started,
      message: err.message,
    });
    throw err;
  }
}
```

The `client.s.*` fields in this example are diagnostic fields. They are useful for logs during startup, but they should not become hard business logic.

#### **4.2 Shutdown timing**

```js picker
async function closeMongo(client) {
  const started = Date.now();

  try {
    await client.close();

    console.log("[mongo.close.ok]", {
      durationMs: Date.now() - started,
    });
  } catch (err) {
    console.error("[mongo.close.fail]", {
      durationMs: Date.now() - started,
      message: err.message,
    });
    throw err;
  }
}
```

> **Tip**
> In provider-managed apps, prefer the manager’s `close()` path because it adds timeout handling and clears provider-owned cached handles.

---

### **5. Timing Commands Safely**

The safest public command boundary is `Db.command(...)`, because it preserves database scope and forwards options to the client command bridge.

#### **5.1 Timed database command helper**

```js picker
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
```

Usage:

```js picker
const db = client.db("app");

await timedCommand(db, { ping: 1 });
await timedCommand(db, { count: "users", query: {} });
```

#### **5.2 Low-level command bridge instrumentation**

`client.executeCommand(...)` is callable, but the source comment describes it as the internal method used by `Db` and `Collection`. Use this only for advanced driver-level instrumentation.

```js picker
async function timedExecuteCommand(client, dbName, command, options = {}) {
  const started = Date.now();
  const commandName = Object.keys(command)[0] || "unknown";

  try {
    return await client.executeCommand(dbName, command, options);
  } finally {
    console.log("[mongo.executeCommand.done]", {
      dbName,
      command: commandName,
      durationMs: Date.now() - started,
    });
  }
}
```

> **Warning**
> Do not monkey-patch `client.executeCommand` globally unless you intentionally accept coupling to an internal-facing method. A wrapper function is easier to audit and remove.

---

### **6. Pool Snapshot Logging**

The pool exposes useful runtime state in the current implementation:

* `closed`
* `available`
* `inUse`
* `minPoolSize`
* `maxPoolSize`

These are internal fields, but they are very useful during incident response.

#### **6.1 Diagnostic pool snapshot**

```js picker
function poolSnapshot(client) {
  const pool = client?.s?.pool;

  return {
    hasPool: !!pool,
    closed: pool?.closed ?? null,
    idleConnections: pool?.available?.length ?? null,
    inUseConnections: pool?.inUse?.size ?? null,
    minPoolSize: pool?.minPoolSize ?? null,
    maxPoolSize: pool?.maxPoolSize ?? null,
  };
}
```

#### **6.2 Use snapshots only at boundaries**

Good places to log this:

* immediately after startup,
* when a command fails,
* before shutdown,
* when diagnosing pool wait queue timeouts.

```js picker
try {
  await client.db("app").command({ ping: 1 });
} catch (err) {
  console.error("[mongo.operation.fail]", {
    message: err.message,
    pool: poolSnapshot(client),
  });
  throw err;
}
```

> **Warning**
> Pool snapshots are diagnostics. Application behavior should not depend on `available.length` or `inUse.size` unless you control the exact RawMongo version and accept that internal coupling.

---

### **7. Redaction Rules**

`MongoClient` stores the original connection URL in `client.url`. If credentials are embedded in the URL, logging `client.url` exposes them.

#### **7.1 URL redaction helper**

```js picker
function redactMongoUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl) return rawUrl;

  try {
    const url = new URL(rawUrl);

    if (url.username) url.username = "***";
    if (url.password) url.password = "***";

    return url.toString();
  } catch {
    return "<invalid-mongo-url>";
  }
}
```

Usage:

```js picker
console.log("[mongo.config]", {
  url: redactMongoUrl(client.url),
});
```

#### **7.2 Command redaction helper**

Commands can contain sensitive fields. For example, database user creation uses a `pwd` field. Raw command execution also allows arbitrary command documents.

Use a shallow redactor before logging command payloads.

```js picker
function redactCommand(command) {
  const secretKeys = new Set([
    "pwd",
    "password",
    "pass",
    "secret",
    "token",
    "key",
    "credentials",
  ]);

  const out = {};

  for (const [key, value] of Object.entries(command || {})) {
    if (secretKeys.has(key.toLowerCase())) {
      out[key] = "***";
    } else {
      out[key] = value;
    }
  }

  return out;
}
```

Safer command logging:

```js picker
console.log("[mongo.command.start]", {
  command: Object.keys(command)[0] || "unknown",
  payload: redactCommand(command),
});
```

> **Warning**
> Avoid logging full raw commands in production unless redaction is applied. `executeCommand()` intentionally forwards raw command documents; it does not sanitize them for logs.

---

### **8. Provider-Level Observability**

When using `MongoServiceProvider`, the provider adds observability that the raw client does not have.

#### **8.1 Provider additions**

| Provider feature        | Purpose                                                 |
| ----------------------- | ------------------------------------------------------- |
| redacted settings view  | exposes `mongo.settings.url` as a redacted URL          |
| eager/lazy boot log     | reports whether Mongo connects during boot or on demand |
| connect timeout label   | wraps connect with a redacted label                     |
| shutdown timeout label  | wraps close with a redacted label                       |
| connected log           | logs redacted URL, database, and pool range             |
| close warning           | logs provider teardown close failures                   |
| manager `isConnected()` | reports manager-level connection state                  |

#### **8.2 Provider-safe logging**

```js picker
const mongo = app.resolve("mongo");
const settings = app.resolve("mongo.settings");

console.log("[mongo.settings]", {
  url: settings.url, // redacted by provider
  database: settings.database,
  minPoolSize: settings.minPoolSize,
  maxPoolSize: settings.maxPoolSize,
  eagerConnect: settings.eagerConnect,
});

await mongo.ready();
```

#### **8.3 Raw client vs provider manager state**

| Question                             | Raw `MongoClient` answer  | Provider manager answer               |
| ------------------------------------ | ------------------------- | ------------------------------------- |
| Is there a pool object?              | inspect `client.s.pool`   | not the manager’s main signal         |
| Did provider finish connecting?      | not tracked by raw client | `manager.isConnected()`               |
| Is URL redacted?                     | no                        | yes, through `mongo.settings`         |
| Are cached handles cleared on close? | no                        | manager clears its own cached handles |

> **Tip**
> In provider-managed applications, logs should prefer `mongo.settings` and manager lifecycle methods over raw `client.url` and raw internal state.

---

### **9. Suggested Metrics**

RawMongo does not register these metrics for you, but the API makes them straightforward to collect.

#### **9.1 Client lifecycle metrics**

| Metric                         | Type    | How to collect                                  |
| ------------------------------ | ------- | ----------------------------------------------- |
| `mongo_connect_duration_ms`    | timer   | wrap `client.connect()`                         |
| `mongo_connect_failures_total` | counter | increment in `connect()` catch                  |
| `mongo_close_duration_ms`      | timer   | wrap `client.close()`                           |
| `mongo_pool_closed`            | gauge   | diagnostic snapshot from `client.s.pool.closed` |

#### **9.2 Command metrics**

| Metric                           | Type    | How to collect                                           |
| -------------------------------- | ------- | -------------------------------------------------------- |
| `mongo_command_duration_ms`      | timer   | wrap `db.command(...)`                                   |
| `mongo_command_failures_total`   | counter | increment when command wrapper catches                   |
| `mongo_command_ok_total`         | counter | increment on success                                     |
| `mongo_pool_wait_timeouts_total` | counter | match error message `Connection pool wait queue timeout` |

#### **9.3 Change stream metrics**

| Metric                             | Type       | How to collect                                                 |
| ---------------------------------- | ---------- | -------------------------------------------------------------- |
| `mongo_change_events_total`        | counter    | increment on `"change"`                                        |
| `mongo_change_errors_total`        | counter    | increment on `"error"`                                         |
| `mongo_change_stream_closed_total` | counter    | increment on `"close"`                                         |
| `mongo_change_resume_token_seen`   | gauge/flag | update when `change._id` exists                                |
| `mongo_change_scope`               | label      | set to `collection`, `database`, or `cluster` at creation time |

#### **9.4 Session metrics**

| Metric                               | Type    | How to collect                                           |
| ------------------------------------ | ------- | -------------------------------------------------------- |
| `mongo_sessions_started_total`       | counter | wrap `startSession()`                                    |
| `mongo_transactions_started_total`   | counter | wrap `session.startTransaction()` or `withTransaction()` |
| `mongo_transactions_committed_total` | counter | increment after commit succeeds                          |
| `mongo_transactions_aborted_total`   | counter | increment after abort path                               |
| `mongo_session_state_errors_total`   | counter | match exact session-state errors                         |

> **Note**
> These are suggested application metrics. They are not built into RawMongo’s `MongoClient` module.

---

### **10. Alert Conditions**

Use exact source-visible error messages where possible.

| Alert condition              | Signal                                                             | Likely meaning                                                    |
| ---------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------- |
| repeated startup failure     | `connect()` rejects repeatedly                                     | URL, auth, TLS, server, or pool warm-up problem                   |
| pre-connect operations       | `Client must be connected before running operations`               | lifecycle bug                                                     |
| post-close operations        | `Pool is closed`                                                   | closed client still being used                                    |
| pool saturation              | `Connection pool wait queue timeout`                               | concurrency exceeds pool capacity or resources not being released |
| session misuse               | `Transaction already in progress`                                  | nested transaction start                                          |
| ended session reuse          | `Session has ended`                                                | session reused after cleanup                                      |
| invalid transaction boundary | `No transaction in progress`                                       | commit/abort called outside active transaction                    |
| unwired model layer          | `Database client not set. Call Model.setClient(client).`           | model used before client wiring                                   |
| unwired `Mongo` helper       | `Mongo: Client not connected. Call Mongo.setClient(client) first.` | raw helper used before client wiring                              |

A strong production signal is not one isolated error. It is a pattern: repeated errors from the same lifecycle boundary.

---

### **11. Safe Instrumentation Patterns**

#### **11.1 Prefer wrappers over monkey patches**

Good:

```js picker
await timedCommand(client.db("app"), { ping: 1 });
```

Riskier:

```js picker
const original = client.executeCommand.bind(client);

client.executeCommand = async (...args) => {
  // Works, but couples instrumentation to an internal-facing method.
  return original(...args);
};
```

#### **11.2 Keep command names, not full command bodies**

Good:

```js picker
console.log({
  command: Object.keys(command)[0],
  dbName,
});
```

Riskier:

```js picker
console.log(command);
```

#### **11.3 Log scope for watchers**

Good:

```js picker
console.log({ scope: "database", dbName: "app" });
const stream = client.db("app").watch();
```

Riskier:

```js picker
const stream = client.watch(); // cluster-wide, but log does not say so
```

#### **11.4 Treat internals as incident state**

Good:

```js picker
console.error({
  message: err.message,
  pool: poolSnapshot(client),
});
```

Riskier:

```js picker
if (client.s.pool.inUse.size > 10) {
  // business logic based on internal pool shape
}
```

---

### **12. Observability Checklist**

Before deploying `MongoClient` in a service, make sure the application logs or metrics can answer these questions:

| Question                                        | Recommended signal                                      |
| ----------------------------------------------- | ------------------------------------------------------- |
| Did startup connect successfully?               | wrapped `connect()` log                                 |
| Which database is the default?                  | parsed URI path or explicit DB name                     |
| Are credentials redacted?                       | redacted URL helper or provider `mongo.settings`        |
| Are commands failing by name?                   | timed `db.command(...)` wrapper                         |
| Is the pool closed?                             | diagnostic pool snapshot                                |
| Is the pool saturated?                          | wait queue timeout count + pool snapshot                |
| Are transactions failing due to local state?    | session-state error count                               |
| Are watchers collection, DB, or cluster scoped? | watch creation log                                      |
| Are streams closed during shutdown?             | stream `"close"` log                                    |
| Is shutdown complete?                           | wrapped `client.close()` log plus resource cleanup logs |

---

### **13. Final Observability Rule**

The safest instrumentation rule for this module is:

```text
Instrument public lifecycle boundaries first.
Inspect internals only when diagnosing an incident.
Never log raw secrets or raw command bodies without redaction.
```

That rule matches the implementation:

* `MongoClient` gives you clear async lifecycle methods,
* `Db.command()` gives you a stable database-scoped command boundary,
* `ChangeStream` gives you explicit event and iterator surfaces,
* `MongoServiceProvider` gives provider-level redacted settings and lifecycle logs,
* and internal state exists, but should remain diagnostic rather than architectural.



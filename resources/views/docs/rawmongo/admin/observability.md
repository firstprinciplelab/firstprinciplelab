---
title: Observability
description: CHAPTER 17 — Observability, Instrumentation & Logging Patterns
section: rawmongo-admin
docPath: 1.x/rawmongo/admin/observability
category: Observability
chapter: 1
sourceFile: src/rawmongo/driver/admin.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


### **1. Purpose of This Chapter**

`Admin` does not include a built-in observability subsystem. It does not extend `EventEmitter`, does not emit command lifecycle events, does not redact command replies, and does not expose timing hooks. The class is a thin public façade: it stores a `Db` reference, sends most methods through `command()`, and delegates command execution to `MongoClient.executeCommand(...)`.

That means production observability must be added **around** `Admin`, not expected **from** `Admin`.

This chapter documents safe instrumentation patterns that match the source:

* wrap `Admin` calls at the application boundary
* time calls externally
* normalize raw replies before logging
* listen to `MongoClient` events for pool-level failures
* avoid exposing `admin.command()` as a user-controlled diagnostics endpoint

---

### **2. What the Source Proves About Observability**

#### **2.1 `Admin` has no local event surface**

`Admin` is declared as a plain class:

```js picker
export class Admin {
  constructor(db) {
    this.db = db;
  }
}
```

It does not extend `EventEmitter`, and the file defines no `emit(...)`, `on(...)`, or event-name constants. Every operational method returns a promise from a delegated command path.

##### **Confirmed event table**

| Event | Payload | Source support                  | Notes                                       |
| ----- | ------- | ------------------------------- | ------------------------------------------- |
| none  | —       | `Admin` is a plain class        | No command-level events                     |
| none  | —       | no `emit()` calls in `admin.js` | No success/error lifecycle hooks            |
| none  | —       | no `EventEmitter` inheritance   | Listen on `MongoClient` instead when needed |

> **Warning**
> Do not document or depend on `admin.on("commandStarted", ...)`, `admin.on("error", ...)`, or similar hooks. They are not implemented in `driver/admin.js`.

---

#### **2.2 `MongoClient` does have an event surface**

`MongoClient` extends `EventEmitter`. During `connect()`, it creates a `ConnectionPool` and forwards pool `"error"` and `"close"` events to the client with `this.emit(...)`. That is the observable event surface proven by the source near this module’s execution path.

```js picker
client.on("error", (err) => {
  console.error("RawMongo client/pool error:", err);
});

client.on("close", () => {
  console.warn("RawMongo client/pool closed");
});
```

These are client-level events, not `Admin` events. They can help identify pool or connection lifecycle problems affecting admin calls, but they do not provide per-command timing or per-command payload details.

---

#### **2.3 Per-command execution happens below `Admin`**

`MongoClient.executeCommand()` is the execution seam. It verifies the pool exists, acquires a connection, builds `finalCommand = { ...command, $db: dbName }`, injects session and transaction metadata when `options.session` is present, calls `conn.command(finalCommand, options)`, and releases the connection in `finally`.

That gives observability code three stable facts:

| Fact                                                    | Observability implication                                                   |
| ------------------------------------------------------- | --------------------------------------------------------------------------- |
| `Admin` delegates to `executeCommand()`                 | Wrap the public method call to time it                                      |
| `executeCommand()` returns the raw result               | Normalize before logging                                                    |
| `executeCommand()` releases the connection in `finally` | Errors should not imply a checked-out connection was intentionally retained |

---

### **3. Recommended Instrumentation Boundary**

The safest boundary is a small application-owned wrapper. It should:

1. call a narrow `Admin` method
2. measure duration externally
3. return a normalized object
4. avoid logging full raw replies by default

```js picker
export class InstrumentedAdmin {
  constructor(client, dbName, logger = console) {
    this.client = client;
    this.dbName = dbName;
    this.logger = logger;
  }

  admin() {
    return this.client.db(this.dbName).admin();
  }

  async ping() {
    const startedAt = Date.now();

    try {
      const reply = await this.admin().ping();
      const durationMs = Date.now() - startedAt;

      const result = {
        ok: reply?.ok === 1,
        durationMs
      };

      this.logger.info?.("rawmongo.admin.ping", result);
      return result;
    } catch (error) {
      const durationMs = Date.now() - startedAt;

      this.logger.error?.("rawmongo.admin.ping.failed", {
        durationMs,
        message: error.message
      });

      throw error;
    }
  }
}
```

This pattern is source-consistent because `ping()` is just a wrapper over `{ ping: 1 }`, routed through `Admin.command()` to the `'admin'` database, while the raw reply is returned unchanged through the lower command path.

> **Tip**
> Put instrumentation in your application layer, not by monkey-patching `Admin`. The class is intentionally simple, and wrapping preserves that contract.

---

### **4. Safe Metrics Names**

The module does not define metrics names, counters, histograms, or labels. The following names are application conventions, not RawMongo built-ins.

| Metric name                           | Type              | Suggested labels                | Source-backed meaning                               |
| ------------------------------------- | ----------------- | ------------------------------- | --------------------------------------------------- |
| `rawmongo_admin_command_duration_ms`  | timer / histogram | `method`, `dbName`, `success`   | time around a public `Admin` method                 |
| `rawmongo_admin_command_errors_total` | counter           | `method`, `dbName`, `errorName` | caught errors around `Admin` calls                  |
| `rawmongo_admin_ping_ok`              | gauge / boolean   | `dbName`                        | normalized `reply?.ok === 1` from raw ping reply    |
| `rawmongo_client_pool_events_total`   | counter           | `event`                         | client-level forwarded `"error"` / `"close"` events |

##### **Example: generic method timer**

```js picker
async function timeAdminCall({ client, dbName, method, logger }) {
  const admin = client.db(dbName).admin();
  const startedAt = Date.now();

  try {
    const reply = await admin[method]();
    const durationMs = Date.now() - startedAt;

    logger.info("rawmongo.admin.command", {
      method,
      dbName,
      durationMs,
      success: true
    });

    return reply;
  } catch (error) {
    const durationMs = Date.now() - startedAt;

    logger.error("rawmongo.admin.command", {
      method,
      dbName,
      durationMs,
      success: false,
      errorName: error.name,
      message: error.message
    });

    throw error;
  }
}
```

Use this only with a trusted method name. Do not pass untrusted user input into `admin[method]`.

---

### **5. Redaction and Reply Normalization**

`Admin` returns raw command replies. It does not redact `serverStatus()`, does not reduce `listDatabases()` to names, and does not convert `ping()` to a boolean. The lower execution path also returns the raw result from the connection command call.

#### **5.1 Normalize `ping()`**

```js picker
async function getMongoHealth(client, dbName = "admin") {
  const reply = await client.db(dbName).admin().ping();

  return {
    ok: reply?.ok === 1
  };
}
```

#### **5.2 Normalize `listDatabases()`**

```js picker
async function listDatabaseNames(client, dbName = "admin") {
  const reply = await client.db(dbName).admin().listDatabases();

  return {
    ok: reply?.ok === 1,
    databases: (reply?.databases || []).map((db) => ({
      name: db.name
    }))
  };
}
```

#### **5.3 Avoid raw `serverStatus()` logging by default**

```js picker
async function getServerStatusSummary(client, dbName = "admin") {
  const status = await client.db(dbName).admin().serverStatus();

  return {
    ok: status?.ok === 1,
    host: status?.host,
    version: status?.version,
    process: status?.process
  };
}
```

> **Warning**
> The source does not provide a built-in redaction list. Any fields you log from raw admin replies are your application’s responsibility.

---

### **6. Observing the `validateCollection()` Exception**

`validateCollection()` needs separate observability labels because it does not follow the normal admin-database routing rule. It builds `{ validate: collectionName, ...options }` and executes against `this.db.databaseName`, not forced `'admin'`.

A safe wrapper should log both the parent database and the collection name, while avoiding broad option logging.

```js picker
async function validateWithAudit(client, dbName, collectionName, options = {}, logger = console) {
  const startedAt = Date.now();

  const { validate, session, ...commandOptions } = options;

  try {
    const reply = await client.db(dbName).command(
      { validate: collectionName, ...commandOptions },
      session ? { session } : {}
    );

    logger.info?.("rawmongo.collection.validate", {
      dbName,
      collectionName,
      durationMs: Date.now() - startedAt,
      ok: reply?.ok === 1
    });

    return reply;
  } catch (error) {
    logger.error?.("rawmongo.collection.validate.failed", {
      dbName,
      collectionName,
      durationMs: Date.now() - startedAt,
      message: error.message
    });

    throw error;
  }
}
```

This uses `Db.command()` intentionally. `Db.command()` executes against `this.databaseName` and keeps the command object separate from the execution options, unlike `Admin.validateCollection()`, which merges `...options` into the command body.

---

### **7. Client-Level Event Wiring**

Because `MongoClient` forwards pool `"error"` and `"close"` events, an operational service can wire client-level event logging once during startup.

```js picker
export function attachRawMongoClientLogging(client, logger = console) {
  client.on("error", (error) => {
    logger.error?.("rawmongo.client.error", {
      message: error.message,
      name: error.name
    });
  });

  client.on("close", () => {
    logger.warn?.("rawmongo.client.close", {
      message: "RawMongo client emitted close"
    });
  });
}
```

##### **What this does and does not cover**

| Covers                        | Does not cover               |
| ----------------------------- | ---------------------------- |
| pool-level error forwarding   | per-admin-command timing     |
| pool close forwarding         | raw admin reply redaction    |
| broad client health signals   | command payload tracing      |
| connection lifecycle symptoms | server-side command legality |

> **Note**
> These events come from `MongoClient`, not from `Admin`. Keep that distinction clear in logs and documentation.

---

### **8. Structured Logging Templates**

Use structured logs with stable, low-risk fields. Avoid logging raw command payloads unless you are inside restricted diagnostics tooling.

#### **8.1 Success log**

```js picker
{
  event: "rawmongo.admin.command",
  method: "ping",
  dbName: "app",
  targetDb: "admin",
  durationMs: 12,
  ok: true
}
```

#### **8.2 Failure log**

```js picker
{
  event: "rawmongo.admin.command.failed",
  method: "serverStatus",
  dbName: "app",
  targetDb: "admin",
  durationMs: 48,
  errorName: "Error",
  message: "Client must be connected before running operations"
}
```

The exact disconnected-client message comes from `MongoClient.executeCommand()`, which throws when no pool is available.

#### **8.3 Validation log**

```js picker
{
  event: "rawmongo.collection.validate",
  dbName: "app",
  collectionName: "users",
  targetDb: "app",
  durationMs: 95,
  ok: true
}
```

This log explicitly differs from normal `Admin` logs because validation targets the parent database in the implementation.

---

### **9. OpenTelemetry-Style Wrapper Pattern**

RawMongo does not provide OpenTelemetry integration in `admin.js`. A compatible application-level pattern is to wrap a narrow set of methods and annotate the span externally.

```js picker
async function tracedAdminPing(client, dbName, tracer) {
  return tracer.startActiveSpan("rawmongo.admin.ping", async (span) => {
    span.setAttribute("rawmongo.db_name", dbName);
    span.setAttribute("rawmongo.target_db", "admin");
    span.setAttribute("rawmongo.method", "ping");

    try {
      const reply = await client.db(dbName).admin().ping();

      span.setAttribute("rawmongo.ok", reply?.ok === 1);
      return { ok: reply?.ok === 1 };
    } catch (error) {
      span.recordException(error);
      span.setAttribute("rawmongo.error", true);
      throw error;
    } finally {
      span.end();
    }
  });
}
```

This does not depend on any RawMongo tracing hook. It simply wraps the public call and records metadata that is already known from the source: `ping()` routes to `'admin'`, while the parent `dbName` still identifies where the `Admin` helper was created.

---

### **10. What Not to Instrument**

#### **10.1 Do not log arbitrary `admin.command()` payloads**

`Admin.command()` forwards the caller-provided object to the `'admin'` database. Logging those payloads can expose privileged operational intent or sensitive command parameters. The method performs no local validation or redaction.

Prefer this:

```js picker
logger.info("rawmongo.admin.command", {
  method: "custom",
  targetDb: "admin",
  durationMs
});
```

Avoid this:

```js picker
logger.info("rawmongo.admin.command", {
  command
});
```

#### **10.2 Do not infer command success from promise resolution alone**

A resolved command returns the raw server reply. The module does not convert replies to booleans. Normalize according to your application’s expected success shape.

```js picker
const reply = await admin.ping();
const ok = reply?.ok === 1;
```

#### **10.3 Do not attach instrumentation to `Admin` internals**

Avoid monkey-patching `admin.command` globally. It is safer to wrap the call site or define an application-owned service, because `Admin` is public and intentionally small.

---

### **11. Observability Checklist**

| Check                           | Recommended action                                                           |
| ------------------------------- | ---------------------------------------------------------------------------- |
| Need command duration?          | Time the public `Admin` call externally                                      |
| Need pool lifecycle visibility? | Listen on `MongoClient` `"error"` and `"close"`                              |
| Need safe health output?        | Normalize `admin.ping()` to `{ ok }`                                         |
| Need database list output?      | Extract only database names or approved fields                               |
| Need validation diagnostics?    | Log `dbName` and `collectionName`, not broad options                         |
| Need transaction visibility?    | Log whether a session was intentionally passed; do not log session internals |
| Need full raw replies?          | Restrict to internal diagnostics tooling                                     |
| Need command tracing?           | Use an application wrapper; no built-in `Admin` tracing hook exists          |

---

### **12. Summary**

`driver/admin.js` is observable only through its public promise-returning methods and the lower client/pool machinery it uses. The module itself has no event emitter behavior, no metrics hooks, and no redaction pipeline. `MongoClient`, not `Admin`, exposes the relevant event surface by extending `EventEmitter` and forwarding pool `"error"` and `"close"` events.

The production-safe observability model is:

* wrap `Admin` calls externally
* record durations at the application boundary
* normalize raw replies before logging
* distinguish normal admin-database calls from `validateCollection()`’s parent-db behavior
* listen to client-level events for pool lifecycle signals
* keep raw `admin.command()` usage behind trusted internal diagnostics code

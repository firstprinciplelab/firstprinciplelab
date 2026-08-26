---
title: Known Limitations
description: CHAPTER 13 — Known Limitations, Behavioral Gaps, and Re-Audit Checklist
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Known Limitations
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter closes the `MongoClient` documentation set by documenting the edges that should **not** be mistaken for guaranteed driver parity. The code clearly shows a working pooled client, session bridge, change-stream entry point, and global ORM/helper wiring surface. It also shows a narrower option model, several implementation-specific shortcuts, and a few seams that should be re-audited before anyone treats them as stable compatibility guarantees across future versions.

### **1. The closing contract of this module**

The strongest code-backed reading of `MongoClient` is:

> **It is a runtime coordinator, not a full abstraction barrier.**

That matters because the class owns only a small internal state bag—`url`, `options`, and `s = { parsedUrl, pool }`—while `connect()` performs the heavy work of URL parsing, pool creation, pool warm-up, and global `Model` / `Mongo` rewiring. At runtime, `executeCommand()` becomes the low-level spine for command execution and session injection, and `watch()` delegates scope selection to `ChangeStream`.

#### **1.1 Confirmed boundaries**

| Area              | ✅ Confirmed behavior                                                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connection setup  | `connect()` parses the URL, builds a `ConnectionPool`, awaits `pool.connect()`, then wires `Model` and `Mongo` defaults                              |
| Default DB        | No-arg `db()` uses the parsed URL path after `connect()`, otherwise `"test"`                                                                         |
| Shutdown          | `close()` only delegates to `pool.close()` when a pool exists                                                                                        |
| Raw execution     | `executeCommand()` injects `$db` and optional session / transaction fields, then releases the acquired connection in `finally`                       |
| Cluster watch     | `client.watch()` creates a `ChangeStream` whose client-parent path sets `allChangesForCluster = true` and targets `admin.1`                          |
| Session lifecycle | `ClientSession` owns local transaction flags; commit/abort delegate back to `client.executeCommand("admin", ...)`; `endSession()` is fire-and-forget |
| Helper wiring     | `connect()` sets `Model.setClient(this)`, `Mongo.setClient(this)`, and pushes the URL-path DB into both helper layers                                |

---

### **2. Behaviors you should treat as implementation-specific**

These are not bugs by definition, but they are behaviors that deserve caution because they are more specific than the public API shape alone suggests.

#### **2.1 `connect()` is a real state transition, not a cheap retry/no-op**

The class does not keep a dedicated `_connected` flag or a `_connectPromise`. The only persistent connection state visible in `MongoClient` itself is `s.pool`, and `connect()` always reparses the URL, builds a new `ConnectionPool`, awaits warm-up, and rewires `Model` / `Mongo`. By contrast, `RawMongoManager` in `MongoServiceProvider.js` adds `_connected`, `_connectPromise`, timeout handling, and idempotent manager-level `connect()` / `ready()` orchestration on top of the raw client. That orchestration lives in the provider layer, not in `MongoClient` itself.

#### **2.2 Global helper wiring is one-way in the client itself**

`connect()` writes shared helper state through `Model.setClient(this)`, `Mongo.setClient(this)`, `Model._dbName = defaultDb`, and `Mongo.setDbName(defaultDb)`. `close()` does not undo any of that; it only closes the pool. This implies that helper resolution can continue pointing at the old client object until another client is wired explicitly, even though that client’s pool may already be closed.

> **Warning**
> In single-client apps this is convenient. In multi-client or long-running test environments, it is a shared-state boundary.

#### **2.3 Pool sizing is normalized more aggressively than the constructor suggests**

`MongoClient.connect()` reads `minPoolSize` and `maxPoolSize` from URI query params first and falls back to constructor options, but `ConnectionPool` then normalizes those values with `Math.max(1, min)` and `Math.max(this.minPoolSize, max)`. In other words, the effective minimum pool size in the shown code path is never below `1`, even if a caller hoped to represent `0`.

#### **2.4 Warm-up behavior is visible, but reusable-idle insertion is not**

The visible `ConnectionPool.connect()` implementation warms `minPoolSize` connections by calling `_createConnection()` in a loop and awaiting all of them. But `_createConnection()` itself only constructs the connection, installs a close listener, awaits `conn.connect()`, and returns the connection. In the code shown here, that warm-up path does not itself add the created connection to `available` or `inUse`. That is an important implementation detail to re-check if pool behavior is ever revised.

#### **2.5 Client-level event relay exists, but pool close emission is not shown**

`MongoClient.connect()` installs pool relays for `"error"` and `"close"`, but the shown `ConnectionPool.close()` implementation marks the pool closed, destroys tracked connections, and clears internal collections without calling `emit("close")`. So the relay wiring exists, but the demonstrated shutdown path does not independently prove that `await client.close()` will produce a client `"close"` event by itself.

---

### **3. Behaviors you should *not* assume**

#### **3.1 Do not assume transaction helper options are broadly consumed**

`ClientSession.startTransaction(options)` stores `txnOptions` on the session, but `MongoClient.executeCommand()` only consumes `session`, `session.inTransaction`, `session.txnNumber`, and `session.isStartingTransaction` when building command metadata. It does not read `session.txnOptions` in the shown code path. So transaction options are currently stored local state, not a broader command-shaping contract proven by this module.

#### **3.2 Do not assume every collection convenience writer preserves caller session/options**

`Collection.execute()` is capable of forwarding options directly to `client.executeCommand(...)`, but individual helpers matter. `insertMany()` sends only `{ documents, identifier: "documents" }`, and `_update()` builds a command and then calls `this.execute(cmd)` without forwarding the original `options` object. For transaction-critical code, the narrowest fully proven session-aware path remains `db.command(...)` or `client.executeCommand(...)`.

#### **3.3 Do not assume `client.watch()` is just a convenience alias for database watch**

The same `ChangeStream` class selects scope by parent type. Collection parents delegate to `parent.aggregate(...)`, database parents build an `AggregationCursor` on `${databaseName}.1`, and `MongoClient` parents force `allChangesForCluster = true` and target `admin.1`. So client-level watch is the broadest scope in the shown driver layer, not just another spelling of `db.watch()`.

#### **3.4 Do not assume helper caches clear themselves on close**

`Model.setClient()` bumps `Model._clientEpoch`, and `Model._collection()` caches collection handles by epoch, client, db name, and collection name. There is an explicit `Model.clearCaches()` hook, including global registry clearing when called with `{ global: true }`. That hook is code-backed; automatic unwinding on `client.close()` is not.

#### **3.5 Do not assume `Mongo` owns lifecycle**

`Mongo` resolves its client from `options.client || Mongo._client || Model._client` and throws when none is present. It is a shared convenience factory that returns `client.db(dbName).collection(collectionName)` directly. It does not connect, disconnect, or recover a closed pool on its own.

---

### **4. Re-audit checklist for future changes**

The following checklist is the safest way to review `MongoClient` changes over time.

#### **4.1 Core client checklist**

| Re-audit item                                 | Why it matters                                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `connect()` URL parsing and option precedence | This method currently defines host, port, TLS, auth, pool sizing, and default DB behavior                     |
| `connect()` global wiring                     | Any change here affects `Model`, `Mongo`, and shared helper defaults                                          |
| `close()` semantics                           | Today it closes only the pool; widening or narrowing that contract would affect helpers, tests, and providers |
| `executeCommand()` session injection          | This is where transaction metadata is actually attached                                                       |
| `watch()` scope                               | Client watch is currently cluster-wide by parent-type logic                                                   |

#### **4.2 Pool checklist**

| Re-audit item                       | Why it matters                                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| normalization of min/max pool sizes | Effective concurrency and startup behavior depend on it                                                    |
| warm-up path                        | Current code visibly creates warm connections but does not itself place them into tracked idle/in-use sets |
| wait-queue behavior                 | Saturation currently polls every 10 ms and rejects after 5 seconds                                         |
| event emission on close             | Client close relay behavior depends on pool-level emission paths                                           |

#### **4.3 Session and convenience API checklist**

| Re-audit item                             | Why it matters                                                      |
| ----------------------------------------- | ------------------------------------------------------------------- |
| `ClientSession` transaction state machine | Commit/abort/end are intentionally best-effort in specific places   |
| use of `txnOptions`                       | Stored today, but not consumed by `executeCommand()`                |
| collection helper option forwarding       | Session propagation is not equally visible across all write helpers |

#### **4.4 Framework integration checklist**

If your app uses `MongoServiceProvider`, re-audit the boundary between raw client behavior and manager-added behavior. The provider layer currently adds eager/lazy connection policy, connect/close timeouts, inflight connect memoization, safe redacted settings exposure, and cached helper teardown in `RawMongoManager.close()`. Those are useful guarantees, but they belong to the provider layer rather than the base `MongoClient` class.

---

### **5. Recommended maintenance stance**

#### **✅ Treat as stable enough for application code**

* `new MongoClient(url, options)`
* `await client.connect()`
* `client.db(name?)`
* `client.startSession()`
* `await client.close()`
* `client.watch(...)` with the explicit understanding that it is cluster-scoped today

#### **⚠️ Treat as code-proven but implementation-shaped**

* current option precedence for `authSource`, `minPoolSize`, `maxPoolSize`, and `tls`
* current pool warm-up and wait-queue behavior
* current relay wiring for client events
* current helper global rewiring side effects

#### **🧪 Re-check whenever internals change**

* convenience write helpers and session propagation
* model cache invalidation behavior
* provider-level orchestration and timeout wrappers

---

### **6. Final closeout**

The safest long-term reading of `MongoClient` is not “it behaves like every other driver in every corner case.” The safest reading is:

> **This module clearly owns lifecycle, command routing, and shared RawMongo runtime wiring — and its exact implementation details matter.**

That is why the most maintainable production posture is still the same one the code rewards today: connect deliberately, reuse the client, use `db.command(...)` or `executeCommand(...)` when transaction/session behavior must be explicit, prefer narrower watch scope unless cluster visibility is intended, and let provider-level wrappers add orchestration rather than assuming it already exists in the raw client.



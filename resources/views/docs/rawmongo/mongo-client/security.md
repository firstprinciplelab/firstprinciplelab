---
title: Security
description: CHAPTER 7 — Security, Operational Safety, and Compatibility
section: rawmongo-mongo-client
docPath: rawmongo/mongo-client
category: Security
sourceFile: src/rawmongo/driver/mongo_client.js
tags: [rawmongo, mongo-client, driver, runtime]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter covers the safety boundaries that matter when `MongoClient` is used in production: where credentials live, what transport security the code actually enables, which authentication path is implemented, which operations are intentionally “raw,” how shutdown behaves, and which runtimes the module clearly assumes. In this codebase, `MongoClient` is not just a convenience wrapper. It is the component that parses secrets from the URL, opens TCP/TLS sockets, initiates SCRAM authentication, forwards raw commands, and rewires shared `Model` / `Mongo` state. Those facts make its operational behavior security-relevant by design.

### **1. What This Module Protects Automatically — and What It Does Not**

`MongoClient` does provide several automatic safety behaviors.

It opens connections through a pool instead of creating ad-hoc sockets for each operation, injects session and transaction metadata only when a session is supplied, releases acquired pooled connections in `finally`, and relies on a connection layer that clears pending requests and buffered inbound data when a connection is destroyed.

It does **not** provide policy-level protection for you.

The module does not redact connection strings, does not validate or sanitize raw command documents before execution, does not narrow cluster-wide change-stream scope automatically, and does not unwind shared `Model` / `Mongo` globals when `close()` runs. Those are application responsibilities in the current implementation.

> **Warning**
> `MongoClient` stores the original connection string verbatim in `this.url`. If that URL embeds credentials, any application logging of `client.url` will expose them too.

---

### **2. Security and Compatibility Matrix**

| Area           | Code-backed reality                                                                       | Why it matters                                                       |
| -------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Credentials    | Read from URL username/password; forwarded only when both are truthy                      | Secret handling starts at the connection string                      |
| Auth source    | Read from URI query param `authSource`, defaulting to `admin`                             | Misplacing `authSource` can break auth assumptions                   |
| TLS            | Enabled by `options.tls` or when protocol is `mongodb+srv:`                               | Transport security is explicit, not automatic for plain `mongodb://` |
| Auth mechanism | SCRAM-SHA-256 is the implemented path shown                                               | Other auth mechanisms are not proven here                            |
| Raw commands   | `executeCommand()` passes command documents through after adding `$db` and session fields | Dangerous or admin-level commands stay dangerous                     |
| Cluster watch  | `client.watch()` becomes `allChangesForCluster` on `admin.1`                              | Much broader privilege/scope than DB or collection watch             |
| Shared globals | `connect()` rewires `Model` and `Mongo` defaults                                          | Multi-client apps can change shared state unintentionally            |
| Shutdown       | `close()` closes the pool only                                                            | Sessions, streams, and other resources still need explicit cleanup   |
| Runtime        | Depends on `node:events`, `node:net`, `node:tls`, `node:crypto`, `node:buffer`            | Server-side Node runtime is assumed                                  |

Each item below is expanded with the specific code paths that prove it.

---

### **3. Credentials, URL Handling, and Authentication Entry Points**

#### **3.1 Credentials are connection-string driven**

`connect()` parses the URL with `new URL(this.url)`, reads `parsed.username` and `parsed.password`, decodes them, and only builds a pool `auth` object when **both** username and password are present. `authSource` is read from the URI query string and otherwise defaults to `"admin"`. The module does not read `options.authSource` in this code path.

That has three direct implications:

1. a partially filled credential URL does not create an auth attempt,
2. `authSource` belongs in the URI query string for this module,
3. the original URL is a secret-bearing value and should be treated accordingly.

#### **3.2 Database-level `authenticate()` is not the supported path**

Adjacent `Db` code makes the module’s intended auth model explicit: `authenticate()` throws `"authenticate() is not supported. Provide auth credentials in connection string."` In other words, auth is expected to happen during connection bootstrap, not as a later database-level login step.

#### **3.3 Safer startup pattern**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(
  process.env.MONGO_URL,
  { tls: true }
).connect();

// Do not log client.url if the URL embeds credentials.
```

This example uses only the module’s proven configuration path and avoids duplicating secrets into application logs.

> **Tip**
> Put the intended database name and `authSource` into the URI itself when using this module, because that is where `connect()` actually reads them from.

---

### **4. TLS and Transport Security**

#### **4.1 What the code actually does**

At the client layer, TLS is turned on when either `options.tls` is truthy or the parsed URL protocol is `mongodb+srv:`. That computed `tls` flag is passed into `ConnectionPool`. The connection layer then chooses `tls.connect(...)` when `this.tls` is true and `net.connect(...)` otherwise. It also enables TCP keep-alive and disables Nagle’s algorithm with `setNoDelay(true)`.

#### **4.2 What is *not* shown**

The current code does **not** show custom TLS option forwarding such as CA bundles, client certificates, `rejectUnauthorized`, SNI overrides, or hostname-verification controls. `Connection.connect()` passes only `{ host, port }` into `tls.connect(...)` in the shown code path. ✅ Confirmed current scope.

#### **4.3 `mongodb+srv:` is only proven here as a TLS hint**

`MongoClient.connect()` still reads a single `hostname` and a single `port` from `new URL(this.url)`. The visible implementation proves that `mongodb+srv:` makes `tls` truthy, but it does **not** prove full SRV DNS discovery or multi-host topology resolution. ⚠️ Needs verification elsewhere in the codebase if such logic exists, because it is not present in this module path.

> **Warning**
> Do not document or rely on driver-style SRV topology behavior unless you have verified it outside this file. The `MongoClient` code shown here only proves single-host URL parsing plus a TLS hint for `mongodb+srv:`.

---

### **5. Authentication Model and Cryptographic Guarantees**

#### **5.1 Implemented mechanism: SCRAM-SHA-256**

The connection handshake sends `hello` first. If `this.options.auth` exists, the connection then creates `new ScramSHA256()` and executes authentication against `this.options.authSource || 'admin'`. That is the only authentication path proven in the current module stack.

The SCRAM implementation itself uses:

* a random base64 nonce from `crypto.randomBytes(24)`,
* `saslStart` with `mechanism: 'SCRAM-SHA-256'`,
* PBKDF2-HMAC-SHA-256 for the salted password derivation,
* server-nonce prefix validation,
* optional final server-signature verification when a `v=` value is present.

#### **5.2 Security-relevant checks that are visible**

The code throws when:

* SCRAM step 1 fails,
* the server nonce does not start with the client nonce,
* SCRAM step 2 fails,
* the final SCRAM continue fails,
* the handshake does not complete,
* the final server signature does not match the computed value.

That means the auth path is not a blind “send password and trust the server” flow. There are explicit integrity checks in the implementation.

#### **5.3 What is not shown**

No alternative mechanisms such as SCRAM-SHA-1, X.509, GSSAPI, or cloud-provider auth are shown in this path. Do not claim them as supported from this module alone. ✅ Confirmed limitation of the visible code path.

---

### **6. Raw Command Safety and Admin-Scope Risk**

#### **6.1 `executeCommand()` is intentionally raw**

`executeCommand(dbName, command, options)`:

* throws only when no pool exists,
* acquires a connection,
* copies the command and adds `$db`,
* injects session / transaction fields when `options.session` exists,
* forwards the command to `conn.command(finalCommand, options)`,
* returns the raw result,
* releases the connection in `finally`.

It does **not** enforce allowlists, sanitize command names, inspect operators, or downgrade admin commands into safer forms. That is why this method should be treated as an expert-level surface even though it is callable.

#### **6.2 Database-level commands are safer by scope, not by sanitization**

`Db.command()` simply forwards to `client.executeCommand(this.databaseName, command, options)`, and `Db.executeDbAdminCommand()` explicitly routes to the `admin` database. The safety difference is therefore one of **intent and scope**, not of extra validation in the wrapper.

#### **6.3 Safer pattern: keep scope narrow**

```js picker
import { MongoClient } from "#rawmongo";

const client = await new MongoClient(process.env.MONGO_URL, { tls: true }).connect();

try {
  // Narrow, database-scoped command
  const res = await client.db("app").command({ ping: 1 });
  console.log(res.ok);
} finally {
  await client.close();
}
```

Reserve direct admin commands and cluster-wide operations for code that truly needs them.

> **Warning**
> Because `executeCommand()` is raw pass-through, user-supplied command documents should be treated as sensitive input. This module does not perform command-policy enforcement for you.

---

### **7. Change Stream Privilege and Scope Safety**

#### **7.1 `client.watch()` is cluster-wide**

The `MongoClient.watch()` comment already says it watches changes across the entire cluster and requires admin privileges. The actual `ChangeStream` implementation proves that behavior: when the parent is a `MongoClient`, it sets `$changeStream.allChangesForCluster = true` and constructs an aggregation cursor against `admin.1`.

#### **7.2 Evented mode activates immediately**

`ChangeStream` starts streaming automatically when the first `"change"` listener is added. That means attaching a listener is an activation step, not just a passive subscription registration. The same class also supports explicit iterator usage through `next()`, `hasNext()`, and async iteration.

#### **7.3 Narrower alternatives exist**

If you need database-wide or collection-wide change streams, use `db.watch(...)` or `collection.watch(...)` instead of `client.watch(...)`. The `ChangeStream` class handles those parent types differently and does **not** set `allChangesForCluster` in those other branches.

```js picker
const stream = client.db("app").watch();
```

That is a materially safer default when the application does not need full cluster visibility.

---

### **8. Shared Global State and Multi-Client Safety**

`connect()` does more than connect. It also calls `Model.setClient(this)` and `Mongo.setClient(this)`, then sets the default database for both layers from the parsed URL path. That means one successful `MongoClient.connect()` changes the default client/database resolution used by RawMongo’s higher-level helpers.

`Model.setClient(client)` also bumps `Model._clientEpoch`, and `Model._collection()` caches collection handles against the active client, db name, collection name, and epoch. `Mongo` similarly stores client and default database in shared static fields. In a single-client app this is convenient. In a multi-client or multi-tenant process, it is a real safety boundary because later connections can redirect shared defaults for unrelated code paths.

> **Warning**
> `MongoClient.close()` does not unwind those shared `Model` / `Mongo` bindings. A closed client can still remain the globally wired default until you connect and wire another client explicitly.

---

### **9. Cleanup, Failure Containment, and Safe Shutdown**

#### **9.1 What is cleaned up automatically**

`executeCommand()` always releases its acquired connection in `finally`. At the lower level, `Connection.destroy(error)` rejects all pending requests, clears the pending-request map, clears buffered inbound data, destroys the socket, and emits `"close"`. Those are strong containment behaviors for failures and shutdown paths.

#### **9.2 What is *not* cleaned up automatically by `client.close()`**

`MongoClient.close()` only delegates to `this.s.pool.close()` when a pool exists. `ConnectionPool.close()` marks the pool closed, destroys tracked available and in-use connections, and clears its internal collections. It does **not** end sessions, close change streams, or clear shared ORM wiring in this module path.

`ClientSession.endSession()` is best-effort and fire-and-forget. It marks the session ended immediately and suppresses any rejection from the `endSessions` command path. `ChangeStream.close()` is explicit and separate; it closes its cursor if present and emits `"close"`.

#### **9.3 Recommended shutdown order**

```js picker
const client = await new MongoClient(process.env.MONGO_URL, { tls: true }).connect();
const session = client.startSession();
const stream = client.db("app").watch();

try {
  // application work
} finally {
  await stream.close(); // explicit stream lifecycle
  session.endSession(); // best-effort, fire-and-forget
  await client.close(); // closes the pool
}
```

This matches the ownership boundaries the code actually defines.

---

### **10. Compatibility and Runtime Assumptions**

#### **10.1 Confirmed runtime assumptions**

| Area                      | Status                           | Evidence                                                                 |
| ------------------------- | -------------------------------- | ------------------------------------------------------------------------ |
| Node/server runtime       | ✅ Confirmed                      | Uses `node:events`, `node:net`, `node:tls`, `node:crypto`, `node:buffer` |
| Browser support           | ❌ Not applicable from shown code | Direct socket and crypto dependencies                                    |
| ESM-style module usage    | ✅ Confirmed                      | `import` syntax, `.js` relative imports, `#bson` alias                   |
| Cluster-wide watch        | ✅ Confirmed                      | `client.watch()` uses `allChangesForCluster` on `admin.1`                |
| Full SRV discovery        | ⚠️ Needs verification            | Not shown in `MongoClient` path                                          |
| Alternate auth mechanisms | ⚠️ Needs verification            | Only SCRAM-SHA-256 is implemented here                                   |

These assumptions come directly from the import graph and runtime calls used by the module stack.

#### **10.2 Practical interpretation**

This module is clearly built for a server-side Node environment with direct socket access. It is not a browser-safe client, not an edge-runtime abstraction, and not a generic transport-neutral API. The visible implementation expects Node networking, Node TLS, Node crypto, `URL`, and `Buffer` semantics to be available at runtime.

---

### **11. Confirmed vs Not Proven**

#### **✅ Confirmed by code**

* credentials are read from the connection URL,
* `authSource` comes from the URI query string with default `"admin"`,
* TLS uses `tls.connect(...)` when enabled,
* the implemented auth path is SCRAM-SHA-256,
* `client.watch()` is cluster-wide and admin-scoped,
* `executeCommand()` is a raw command bridge,
* `connect()` rewires shared `Model` / `Mongo` globals,
* `close()` closes the pool but not sessions or change streams automatically.

#### **⚠️ Needs verification outside this module path**

* full `mongodb+srv:` DNS SRV discovery,
* TLS certificate customization / advanced TLS policy,
* authentication mechanisms beyond SCRAM-SHA-256,
* any browser, edge, or serverless runtime story beyond plain Node,
* automatic secret redaction at higher framework layers unless documented elsewhere.

---

### **12. Summary**

`MongoClient` is security-relevant because it is the exact layer where RawMongo turns a URL into a live authenticated transport, raw command executor, cluster watcher, and shared ORM runtime. The strongest code-backed safety guidance is therefore straightforward:

* keep secrets in the URL but **do not log the URL**,
* enable TLS deliberately,
* treat SCRAM-SHA-256 as the proven auth path,
* use `db.command(...)` or collection/database-scoped APIs before reaching for raw admin commands,
* prefer DB/collection watches over `client.watch()` unless cluster scope is truly required,
* remember that `connect()` changes shared `Model` / `Mongo` state,
* and close sessions / streams explicitly because `client.close()` only closes the pool.



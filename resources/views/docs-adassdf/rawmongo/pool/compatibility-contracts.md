---
title:  Compatibility Contracts
description: CHAPTER 19 — Unsupported Scenarios, Compatibility Contracts, and Deployment Boundaries
section: rawmongo-pool
docPath: rawmongo/pool/compatibility-contracts
category: Compatibility Contracts
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`pool.js` is a low-level single-endpoint MongoDB connection pool. It is not a full topology manager, retry engine, command validator, metrics system, or application lifecycle manager. This chapter defines the module’s deployment boundary: what the current source supports, what it does not support, and which assumptions must be made outside the module when using RawMongo in production or integration environments.

The safest way to operate this module is to treat it as:

```text picker
one host + one port
  ->
ready TCP/TLS connections
  ->
raw OP_MSG command channel
  ->
request/reply correlation
  ->
tracked borrow/release
```

Everything beyond that belongs above the pool or outside RawMongo’s current source.

---

### **1. Confirmed Runtime Boundary**

`pool.js` is Node/server infrastructure.

| Runtime capability                          | Supported by current source? | Notes                                                   |
| ------------------------------------------- | ---------------------------: | ------------------------------------------------------- |
| Node.js sockets                             |                          Yes | Uses `node:net`                                         |
| Node.js TLS sockets                         |                          Yes | Uses `node:tls`                                         |
| EventEmitter behavior                       |                          Yes | Uses `node:events`                                      |
| Browser runtime                             |                           No | Browsers do not expose the required TCP/TLS socket APIs |
| Edge/serverless runtime without raw sockets |                           No | Requires direct socket APIs                             |
| ESM-style import syntax                     |                          Yes | Source uses `import`                                    |
| CommonJS import style                       |                    Not shown | The source itself is ESM                                |
| MongoDB URI parsing                         |             Not in `pool.js` | Handled by `MongoClient`                                |
| BSON serialization/deserialization          |          Indirect dependency | Delegated through `protocol.js` / `#bson`               |

> **Warning**
> `pool.js` cannot run in environments that do not provide Node-compatible raw networking APIs.

---

### **2. Network and Topology Boundary**

### **2.1 Single-endpoint design**

The pool constructor accepts one effective endpoint:

```js picker
{
  host: 'localhost',
  port: 27017
}
```

It does not implement topology discovery.

| Topology feature                   | Implemented in `pool.js`? |
| ---------------------------------- | ------------------------: |
| one host + one port                |                       Yes |
| multiple seed hosts                |                        No |
| replica set discovery              |                        No |
| sharded-cluster topology awareness |                        No |
| server selection                   |                        No |
| read preference routing            |                        No |
| failover monitoring                |                        No |
| heartbeat loop                     |                        No |
| SRV record resolution              |                        No |
| load-balanced mode                 |                        No |

#### **Operational consequence**

If the configured host goes down, `pool.js` does not discover another host. Recovery requires higher-level logic, a new client/pool, an external proxy, DNS behavior, or infrastructure outside this file.

---

### **2.2 No SDAM implementation**

The source includes low-level connection creation and command execution, but not a Server Discovery and Monitoring implementation.

Do not assume the module can:

* discover primaries,
* follow elections,
* mark servers unknown,
* update topology descriptions,
* pin operations to selected servers,
* route reads to secondaries,
* select mongos instances.

> **Note**
> RawMongo higher layers may provide convenient APIs, but this pool module itself remains a single-endpoint pool.

---

### **3. Transport Security Boundary**

### **3.1 TLS is a boolean transport switch**

The pool supports:

```js picker
tls: true
```

which causes the internal connection to use `tls.connect(...)` instead of `net.connect(...)`.

### **3.2 What is not exposed by `ConnectionPool`**

The current pool construction path does not expose a rich TLS options surface.

| TLS concern                        | Exposed by current `ConnectionPool` source? |
| ---------------------------------- | ------------------------------------------: |
| on/off TLS switch                  |                                         Yes |
| custom CA bundle                   |                                          No |
| client certificate                 |                                          No |
| client private key                 |                                          No |
| custom `servername` / SNI override |                                          No |
| certificate pinning                |                                          No |
| custom TLS validation callback     |                                          No |
| minimum TLS version option         |                                          No |
| ALPN configuration                 |                                          No |

#### **Deployment consequence**

Use `tls: true` only when the default `tls.connect({ host, port })` behavior is sufficient for the deployment. If the environment requires custom CA material, client certificates, pinned trust, or advanced TLS controls, that support is not present in this module as written.

> **Warning**
> Do not document or configure custom TLS keys as if `pool.js` honors them. `_createConnection()` currently forwards only a small set of connection options.

---

### **4. Authentication Boundary**

### **4.1 Confirmed authentication path**

The pool supports optional authentication through the internal connection handshake:

```js picker
auth: {
  username: 'user',
  password: 'secret'
},
authSource: 'admin'
```

When `auth` is present, `Connection.handshake()` creates `ScramSHA256` and calls its `execute(...)` method.

### **4.2 Confirmed mechanism**

| Auth mechanism             | Supported by visible source? |
| -------------------------- | ---------------------------: |
| SCRAM-SHA-256              |                          Yes |
| SCRAM-SHA-1                |                           No |
| MONGODB-X509               |                           No |
| GSSAPI / Kerberos          |                           No |
| LDAP / PLAIN               |                           No |
| AWS IAM auth               |                           No |
| OIDC / workload identity   |                           No |
| speculative authentication |         No confirmed support |

### **4.3 Credential handling boundary**

The pool stores `options` by reference, and each new `Connection` receives `auth` and `authSource` from that object during `_createConnection()`.

#### **Operational rules**

* Treat the options object as immutable after pool construction.
* Do not log `pool.options`.
* Do not log `conn.options`.
* Do not log auth command payloads.
* Store secrets outside source code.

> **Warning**
> The module does not redact secrets automatically.

---

### **5. Wire Protocol Boundary**

### **5.1 OP_MSG-only expectation**

The active protocol integration expects MongoDB OP_MSG replies.

| Wire feature                    |                                    Supported by visible source? |
| ------------------------------- | --------------------------------------------------------------: |
| OP_MSG opcode `2013`            |                                                             Yes |
| legacy opcodes                  |                                                              No |
| OP_QUERY compatibility          |                                                              No |
| automatic opcode negotiation    |                                                              No |
| checksum verification           |                                       No confirmed verification |
| command compression             |                                                              No |
| network compression negotiation |                                                              No |
| exhaust cursor support          | Only flag forwarding is visible; no full exhaust handling layer |

### **5.2 Command encoding boundary**

`Connection.command(doc, options)` forwards command documents and selected protocol options to `WireProtocol.encode(...)`.

Confirmed low-level protocol options include:

* `requestId`
* `documents`
* `identifier`
* `moreToCome`
* `exhaustAllowed`

The pool does not verify that the command is legal for MongoDB. It only encodes and sends it.

---

### **6. Command Semantics Boundary**

`pool.js` does not know application semantics.

| Concern                            | Implemented by pool? | Correct layer                                   |
| ---------------------------------- | -------------------: | ----------------------------------------------- |
| adding `$db`                       |                   No | `MongoClient.executeCommand()` or direct caller |
| adding `lsid`                      |                   No | `MongoClient.executeCommand()`                  |
| adding transaction fields          |                   No | `MongoClient.executeCommand()`                  |
| validating filters                 |                   No | caller / higher API                             |
| validating update operators        |                   No | caller / higher API                             |
| adding `_id` to inserted documents |                   No | `Collection.insertMany()` path                  |
| choosing safe retry rules          |                   No | caller / higher retry layer                     |
| distinguishing idempotent commands |                   No | caller / higher retry layer                     |
| command authorization              |                   No | MongoDB server permissions                      |

#### **Direct pool rule**

When using `conn.command(...)` directly, send a complete command document:

```js picker
await conn.command({
  ping: 1,
  $db: 'admin'
});
```

Do not rely on the pool to infer the database or add session fields.

---

### **7. Pooling Boundary**

### **7.1 What pooling means here**

The pool tracks:

* `available` idle connections,
* `inUse` borrowed connections,
* `closed` lifecycle state,
* `connectionId` allocation.

It reuses idle tracked connections and creates new tracked connections while `inUse.size < maxPoolSize`.

### **7.2 What pooling does not mean here**

| Pooling feature                                       |                                  Implemented? |
| ----------------------------------------------------- | --------------------------------------------: |
| automatic minimum-pool maintenance                    |                                            No |
| idle connection pruning                               |                                            No |
| max idle time                                         |                                            No |
| background connection replenishment                   |                                            No |
| per-connection generation / stale generation handling |                                            No |
| FIFO wait queue                                       |                                            No |
| active waiter cancellation on close                   |                                            No |
| wait queue configuration                              |                                            No |
| pool metrics                                          |                                            No |
| pool health events                                    |                 No confirmed pool-level emits |
| true prefilled idle pool from `connect()`             | No, current warm-up connections are untracked |

> **Warning**
> `minPoolSize` is not a continuous maintenance target in the current source. It is used by `connect()` warm-up only, and that warm-up currently does not populate `available`.

---

### **8. Timeout and Cancellation Boundary**

### **8.1 What exists**

`acquire()` has a fixed wait timeout:

```text picker
Connection pool wait queue timeout
```

after approximately 5 seconds in the saturated wait path.

### **8.2 What does not exist**

| Timeout / cancellation feature | Implemented? |
| ------------------------------ | -----------: |
| per-command timeout            |           No |
| socket timeout duration setup  |           No |
| cancellation token             |           No |
| abort signal support           |           No |
| operation deadline propagation |           No |
| graceful command cancellation  |           No |
| automatic retry after timeout  |           No |

#### **Operational consequence**

A command promise can remain pending until:

* a matching reply arrives,
* the connection is destroyed,
* protocol decode fails,
* caller-side code destroys the connection.

Use caller-side deadlines if direct pool code needs fail-fast behavior.

---

### **9. Observability Boundary**

### **9.1 Confirmed observability**

Direct users can observe:

* connection `'error'`,
* connection `'close'`,
* promise rejection from `conn.command(...)`,
* promise rejection from `pool.acquire()`,
* visible diagnostic fields such as `pool.available.length` and `pool.inUse.size`.

### **9.2 Not built in**

| Observability feature       |                   Implemented? |
| --------------------------- | -----------------------------: |
| structured logger           |                             No |
| metrics counters            |                             No |
| pool wait-time histogram    |                             No |
| command latency metrics     |                             No |
| command monitoring events   |                             No |
| pool-level error forwarding | No confirmed emit in `pool.js` |
| tracing hooks               |                             No |
| redaction layer             |                             No |

> **Tip**
> Build observability above the pool. Do not assume this module emits production telemetry.

---

### **10. Resource Lifecycle Boundary**

### **10.1 What `pool.close()` owns**

`pool.close()` owns only tracked connections:

* tracked idle connections in `available`,
* tracked borrowed connections in `inUse`.

It destroys those connections and clears the two structures.

### **10.2 What `pool.close()` does not own**

| Resource                                                        | Closed by pool? |
| --------------------------------------------------------------- | --------------: |
| sessions                                                        |              No |
| cursors                                                         |              No |
| change streams                                                  |              No |
| model/global ORM state                                          |              No |
| user-created registries                                         |              No |
| untracked warm-up connections from current `connect()` behavior |              No |

#### **Shutdown implication**

Clean shutdown should close higher-level resources before closing the client/pool:

```text picker
change streams
  ->
cursors
  ->
sessions
  ->
client / pool
```

---

### **11. Deployment Profiles**

### **11.1 Supported profile: local single-node development**

```js picker
const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  maxPoolSize: 5
});
```

This fits the module well:

* one endpoint,
* no topology discovery needed,
* simple borrow/release,
* direct command testing.

### **11.2 Supported with caveats: authenticated single endpoint**

```js picker
const pool = new ConnectionPool({
  host: 'db.internal',
  port: 27017,
  tls: true,
  auth: {
    username: process.env.MONGO_USER,
    password: process.env.MONGO_PASS
  },
  authSource: 'admin',
  maxPoolSize: 10
});
```

This is supported when:

* SCRAM-SHA-256 is accepted by the server,
* default TLS behavior is sufficient,
* a single endpoint is correct for the deployment.

### **11.3 Not supported by this module alone: multi-host production topology**

Examples:

* replica set URI with multiple hosts,
* SRV-based cluster discovery,
* sharded cluster routing across multiple mongos instances,
* read preference routing,
* automatic primary failover.

These require capabilities not implemented in `pool.js`.

### **11.4 Not supported by this module alone: managed identities / advanced enterprise auth**

Examples:

* X.509 client certificate auth,
* Kerberos,
* cloud IAM auth,
* OIDC.

The visible auth helper is SCRAM-SHA-256.

---

### **12. Unsupported Assumptions Checklist**

Do not make these assumptions when documenting, using, or modifying `pool.js`.

| Assumption                                       | Reality in current source                                                   |
| ------------------------------------------------ | --------------------------------------------------------------------------- |
| `connect()` fills the idle pool                  | It warm-creates but does not track those connections                        |
| `minPoolSize` is maintained in the background    | No background maintenance exists                                            |
| `maxPoolSize` caps every live socket globally    | It caps tracked `acquire()` creation, not untracked warm-ups                |
| pool events are reliable observability           | Pool-level emits are not present in this file                               |
| a command has a timeout                          | No per-command timeout exists                                               |
| TLS options beyond boolean are honored           | They are not forwarded by `_createConnection()`                             |
| the pool understands sessions                    | Sessions are injected above it                                              |
| the pool validates MongoDB command shape         | It does not                                                                 |
| closing the client cleans every resource         | Sessions/cursors/change streams are not globally registered with the client |
| protocol decode supports every MongoDB wire mode | OP_MSG-only behavior is visible                                             |

---

### **13. Compatibility Risk Matrix**

| Deployment need                         | Fit with current `pool.js`                          | Risk        |
| --------------------------------------- | --------------------------------------------------- | ----------- |
| simple local development                | Good                                                | Low         |
| single endpoint with SCRAM-SHA-256      | Good with normal caveats                            | Low-medium  |
| TLS with default Node trust behavior    | Possible                                            | Medium      |
| TLS requiring custom trust/client certs | Not supported here                                  | High        |
| high-concurrency workload               | Possible with careful sizing and caller-side limits | Medium      |
| long-running commands                   | Requires caller-side timeout policy                 | Medium      |
| replica set failover                    | Not supported by this module alone                  | High        |
| sharded cluster routing                 | Not supported by this module alone                  | High        |
| managed identity auth                   | Not supported by visible auth source                | High        |
| production telemetry requirements       | Must be implemented above the pool                  | Medium-high |
| strict graceful shutdown                | Requires caller-side resource registry/order        | Medium      |

---

### **14. Safe Deployment Guidance**

### **14.1 Prefer `MongoClient` for application code**

Use `MongoClient` unless you are testing or extending low-level infrastructure. It provides the command-shaping layer that `pool.js` intentionally lacks.

```js picker
const client = new MongoClient('mongodb://localhost:27017/app');
await client.connect();

try {
  await client.db('admin').command({ ping: 1 });
} finally {
  await client.close();
}
```

### **14.2 Use direct `ConnectionPool` only with explicit constraints**

Direct users should ensure:

* one known endpoint is correct,
* every direct command includes `$db`,
* every borrow is released exactly once,
* timeouts are handled by caller policy,
* logging redacts credentials and payloads,
* shutdown order is explicit.

### **14.3 Put operational features above the pool**

Add these outside the module unless the source is intentionally changed:

* metrics,
* logging,
* concurrency limits,
* resource registries,
* command deadlines,
* retry policies,
* failover orchestration.

---

### **15. Maintainer Boundary Rule**

When deciding whether a feature belongs in `pool.js`, ask:

> **Is this required to create ready connections, send bytes, receive bytes, match replies, or release/destroy connections?**

If yes, it may belong in `pool.js`.

If no, it likely belongs above the pool.

| Feature                             | Likely layer                                       |
| ----------------------------------- | -------------------------------------------------- |
| fix request-id correlation          | `pool.js` + `protocol.js`                          |
| add pool-level event forwarding     | `pool.js`                                          |
| track warm-created connections      | `pool.js`                                          |
| add `$db` inference                 | not pool; caller/client layer                      |
| preserve session options in helpers | collection/db/cursor layer                         |
| retry writes                        | higher driver/application layer                    |
| track active cursors globally       | client/resource-management layer                   |
| advanced TLS configuration          | pool/connection constructor if intentionally added |
| full topology management            | separate topology/client layer                     |

---

### **16. Final Takeaway**

`pool.js` is deployable only within the boundaries its source actually implements:

```text picker
Node.js
  +
single endpoint
  +
optional boolean TLS
  +
optional SCRAM-SHA-256
  +
OP_MSG command/reply
  +
manual lifecycle discipline
```

It is not a topology manager, not an enterprise-auth framework, not a telemetry system, and not a command-semantics layer.

Keeping those boundaries explicit prevents incorrect production assumptions and keeps future patches focused on the right layer.



---
title: API Contract
description: CHAPTER 20 — Consolidated API Contract and Implementation Checklist
section: rawmongo-pool
docPath: rawmongo/pool/api-contract
category: API Contract
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter condenses the full `pool.js` documentation into a final operational contract. It is designed for maintainers and advanced users who need a single reference for what the module exposes, what it guarantees, what it does **not** guarantee, and what must be checked before relying on it directly.

`pool.js` exports one class:

```js picker
ConnectionPool
```

Everything else in the file, including the socket-backed `Connection` class, is implementation machinery even though direct pool users receive `Connection` instances from `acquire()`.

---

### **1. Final Module Contract**

`pool.js` is responsible for:

```text picker
single endpoint configuration
  ->
ready connection creation
  ->
borrow/release tracking
  ->
socket-backed command execution
  ->
request/reply correlation
  ->
connection teardown
```

It is **not** responsible for:

```text picker
URI parsing
topology discovery
server selection
retry policy
command validation
$db inference
session semantics
transaction ownership
cursor ownership
application metrics
resource registries
```

Those belong above the pool.

---

### **2. Export Contract**

| Export           | Type                     | Purpose                                                           | Stability                             |
| ---------------- | ------------------------ | ----------------------------------------------------------------- | ------------------------------------- |
| `ConnectionPool` | class                    | Manages tracked ready connections for one host/port endpoint      | ⚠️ File-level export, internal-facing |
| `Connection`     | internal class           | Socket-backed runtime returned by `acquire()`                     | Not exported                          |
| `protocol`       | module-private singleton | Shared `WireProtocol` helper used by all connections in this file | Not exported                          |

#### **Canonical import**

```js picker
import { ConnectionPool } from '#rawmongo';
```

#### **Preferred application import**

```js picker
import { MongoClient } from '#rawmongo';
```

Use `MongoClient` for normal application work. Use `ConnectionPool` directly only for driver internals, infrastructure tests, custom low-level command dispatch, or advanced debugging.

---

### **3. Constructor Contract**

### **`new ConnectionPool(options = {})`**

Creates a pool object. It does **not** open a socket by itself.

```js picker
const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  minPoolSize: 1,
  maxPoolSize: 10,
  tls: false
});
```

#### **Recognized pool options**

| Option        | Type      |                        Default | Effect                                             |
| ------------- | --------- | -----------------------------: | -------------------------------------------------- |
| `host`        | `string`  |                  `'localhost'` | Target endpoint host                               |
| `port`        | `number`  |                        `27017` | Target endpoint port                               |
| `minPoolSize` | `number`  |                            `1` | Warm-up count used by `connect()`                  |
| `minSize`     | `number`  |                          alias | Used only when `minPoolSize` is absent             |
| `maxPoolSize` | `number`  |                           `10` | Maximum tracked in-use creation threshold          |
| `maxSize`     | `number`  |                          alias | Used only when `maxPoolSize` is absent             |
| `tls`         | `boolean` |                        `false` | Chooses `tls.connect()` instead of `net.connect()` |
| `auth`        | `object`  |                           none | Forwarded to new `Connection` instances            |
| `authSource`  | `string`  | `'admin'` during auth fallback | Auth database used by SCRAM helper                 |

#### **Computed sizing**

```js picker
const min = options.minPoolSize ?? options.minSize ?? 1;
const max = options.maxPoolSize ?? options.maxSize ?? 10;

this.minPoolSize = Math.max(1, min);
this.maxPoolSize = Math.max(this.minPoolSize, max);
```

#### **Constructor guarantees**

| Guarantee                                 | Confirmed behavior                                  |
| ----------------------------------------- | --------------------------------------------------- |
| no network I/O                            | constructor only initializes state                  |
| zero-sized pool rejected by normalization | minimum is clamped to at least `1`                  |
| maximum cannot be below minimum           | maximum is clamped to effective minimum             |
| original options retained                 | `this.options` stores the original object reference |

> **Warning**
> Because `options` is stored by reference, treat the options object as immutable after construction and never log it raw.

---

### **4. Public Method Contract**

### **4.1 `pool.connect()`**

```js picker
await pool.connect();
```

#### **Current behavior**

`connect()` warm-creates `minPoolSize` ready connections by calling `_createConnection()` in parallel.

#### **Important caveat**

The warm-created connections are **not** stored in `available` or `inUse` in the current source.

| Aspect                     | Behavior                                                   |
| -------------------------- | ---------------------------------------------------------- |
| return value               | `Promise<void>`                                            |
| creates sockets            | Yes                                                        |
| runs `hello`               | Yes                                                        |
| runs auth when configured  | Yes                                                        |
| fills `available`          | No                                                         |
| marks connections `inUse`  | No                                                         |
| checked by `close()` later | No, unless the connection separately entered tracked state |

> **Warning**
> Do not treat `connect()` as a tracked idle-pool prefill in the current implementation.

---

### **4.2 `pool.acquire()`**

```js picker
const conn = await pool.acquire();
```

#### **Current behavior**

Borrows a ready internal `Connection`.

Order of resolution:

1. reject if pool is closed,
2. reuse one live connection from `available.pop()`,
3. create a new tracked connection when `inUse.size < maxPoolSize`,
4. otherwise poll every 10 ms until a connection becomes available,
5. reject after 5 seconds with `Connection pool wait queue timeout`.

| Aspect            | Behavior                            |
| ----------------- | ----------------------------------- |
| return value      | `Promise<Connection>`               |
| returned type     | internal socket-backed `Connection` |
| reuse order       | LIFO                                |
| wait queue style  | polling                             |
| wait timeout      | fixed 5 seconds                     |
| closed-pool error | `Pool is closed`                    |

#### **Direct-use rule**

Always pair a successful `acquire()` with exactly one release or destruction path.

```js picker
const conn = await pool.acquire();

try {
  return await conn.command({ ping: 1, $db: 'admin' });
} finally {
  if (!conn.isDestroyed) {
    pool.release(conn);
  }
}
```

---

### **4.3 `pool.release(conn)`**

```js picker
pool.release(conn);
```

#### **Current behavior**

Returns a live borrowed connection to the idle stack.

| Aspect                     | Behavior                                                     |
| -------------------------- | ------------------------------------------------------------ |
| return value               | `void`                                                       |
| removes from `inUse`       | Yes                                                          |
| pushes to `available`      | Only when connection is not destroyed and pool is not closed |
| closes socket              | No                                                           |
| validates ownership        | No                                                           |
| prevents duplicate release | No                                                           |

> **Warning**
> `release(conn)` is a bookkeeping operation. It does not prove that no command is still in flight on that connection.

---

### **4.4 `pool.close()`**

```js picker
await pool.close();
```

#### **Current behavior**

Marks the pool closed and destroys tracked connections.

| Aspect                                 | Behavior        |
| -------------------------------------- | --------------- |
| return value                           | `Promise<void>` |
| sets `closed = true`                   | Yes             |
| destroys tracked `available`           | Yes             |
| destroys tracked `inUse`               | Yes             |
| clears `available`                     | Yes             |
| clears `inUse`                         | Yes             |
| rejects future `acquire()`             | Yes             |
| closes sessions/cursors/change streams | No              |
| closes untracked warm-up connections   | No              |

#### **Post-close behavior**

```js picker
await pool.close();

await pool.acquire(); // throws Error('Pool is closed')
```

Treat a closed pool as terminal.

---

### **5. Internal Connection Contract**

`acquire()` returns an internal `Connection` object. It is not exported, but direct pool users interact with it.

### **5.1 Important members**

| Member                       | Kind     | Meaning                                          |
| ---------------------------- | -------- | ------------------------------------------------ |
| `id`                         | property | numeric id assigned by the pool                  |
| `isReady`                    | property | became ready after handshake/auth                |
| `isDestroyed`                | property | terminal teardown flag                           |
| `pendingRequests`            | `Map`    | request-id map for in-flight commands            |
| `command(doc, options = {})` | method   | send one MongoDB command                         |
| `destroy(error?)`            | method   | tear down connection and reject pending requests |
| `on('error', fn)`            | event    | low-level socket error path                      |
| `on('close', fn)`            | event    | connection teardown path                         |

### **5.2 Readiness contract**

A newly created connection is ready only after:

```text picker
socket connected
  ->
hello succeeded
  ->
optional SCRAM-SHA-256 auth succeeded
```

`acquire()` returns only after that path completes for newly created connections.

### **5.3 Liveness rule**

Use:

```js picker
!conn.isDestroyed
```

Do **not** use:

```js picker
conn.isReady
```

as a live-socket check. `isReady` is not reset by `destroy()`.

---

### **6. Command Contract**

### **`conn.command(doc, options = {})`**

Sends one OP_MSG command and resolves with the matching decoded reply.

```js picker
const reply = await conn.command({
  ping: 1,
  $db: 'admin'
});
```

#### **Direct command requirements**

| Requirement                                                | Why                                                            |
| ---------------------------------------------------------- | -------------------------------------------------------------- |
| include `$db` yourself                                     | direct pool command does not inject it                         |
| include session fields yourself if bypassing `MongoClient` | pool does not inject `lsid` or transaction fields              |
| release after all work settles                             | pool tracks borrowed handles, not individual command ownership |
| avoid duplicate explicit request ids                       | pending map can be overwritten                                 |

#### **Command options forwarded to protocol**

| Option           | Purpose                                                   |
| ---------------- | --------------------------------------------------------- |
| `requestId`      | explicit OP_MSG request id                                |
| `documents`      | OP_MSG Kind 1 document sequence payload                   |
| `identifier`     | document sequence identifier                              |
| `moreToCome`     | OP_MSG flag                                               |
| `exhaustAllowed` | OP_MSG flag                                               |
| `lazyDocuments`  | pool-side flag to skip eager cursor-batch materialization |

#### **Reply handling**

| Reply condition                    | Result                                         |   |                                           |
| ---------------------------------- | ---------------------------------------------- | - | ----------------------------------------- |
| matching reply with `ok !== 0`     | command promise resolves                       |   |                                           |
| matching reply with `ok === 0`     | command promise rejects with `Error(msg.errmsg |   | 'Unknown MongoDB Error', { cause: msg })` |
| protocol decode failure            | connection is destroyed                        |   |                                           |
| connection destroyed while pending | pending command rejects                        |   |                                           |

---

### **7. Error Contract**

### **7.1 Pool errors**

| Error text                           | Source                             |
| ------------------------------------ | ---------------------------------- |
| `Pool is closed`                     | `acquire()` after `close()`        |
| `Connection pool wait queue timeout` | saturated wait path in `acquire()` |

### **7.2 Connection errors**

| Error text             | Source                                                        |
| ---------------------- | ------------------------------------------------------------- |
| `Connection destroyed` | `command()` called after teardown                             |
| `Connection closed`    | pending requests rejected by destroy without explicit error   |
| `Socket timeout`       | socket timeout handler, if a timeout is configured externally |
| `Handshake failed`     | `hello` reply did not report success                          |

### **7.3 Protocol errors**

Common patterns include:

```text picker
Protocol: invalid message length <n>
Protocol: Unsupported OpCode <n>. Only OP_MSG (2013) is supported.
Protocol: unterminated CString
Protocol: invalid BSON size <n>
Protocol: truncated ...
```

Protocol errors destroy the connection.

### **7.4 Auth errors**

Visible SCRAM errors include:

```text picker
Auth Step 1 Failed: ...
Server nonce does not match client nonce (MITM attack?)
Auth Step 2 Failed: ...
Auth Finalize Failed: ...
Auth Handshake failed to complete.
Server signature verification failed
```

Authentication failure prevents the connection from becoming ready.

---

### **8. State Contract**

### **8.1 Pool state**

| Field          | Meaning                      | Stable public API? |
| -------------- | ---------------------------- | ------------------ |
| `options`      | original options object      | No                 |
| `host`         | endpoint host                | No                 |
| `port`         | endpoint port                | No                 |
| `minPoolSize`  | normalized minimum           | No                 |
| `maxPoolSize`  | normalized maximum           | No                 |
| `tls`          | transport flag               | No                 |
| `available`    | tracked idle connections     | No                 |
| `inUse`        | tracked borrowed connections | No                 |
| `connectionId` | numeric id source            | No                 |
| `closed`       | pool lifecycle flag          | No                 |

These fields are visible and useful for diagnostics, but they are not a stable public management interface.

### **8.2 Connection state**

| Field             | Meaning                   | Stable public API? |
| ----------------- | ------------------------- | ------------------ |
| `id`              | connection id             | No                 |
| `socket`          | underlying TCP/TLS socket | No                 |
| `pendingRequests` | in-flight command map     | No                 |
| `isReady`         | historical readiness flag | No                 |
| `isDestroyed`     | terminal state flag       | No                 |
| `_bufferedBytes`  | unread inbound bytes      | No                 |
| `_isPaused`       | inbound reads paused      | No                 |

---

### **9. Event Contract**

### **9.1 Pool events**

`ConnectionPool` extends `EventEmitter`, but this file does not emit pool-level events.

| Event     | Emitted by current `pool.js`? |
| --------- | ----------------------------: |
| `'error'` |  No confirmed pool-level emit |
| `'close'` |  No confirmed pool-level emit |

### **9.2 Connection events**

The internal `Connection` emits:

| Event     | When                  |
| --------- | --------------------- |
| `'error'` | socket error path     |
| `'close'` | destroy/teardown path |

For direct pool diagnostics, attach listeners to borrowed connections.

```js picker
conn.on('error', (err) => {
  console.error(err.message);
});

conn.on('close', () => {
  console.error('connection closed');
});
```

---

### **10. Integration Contract Above the Pool**

### **10.1 `MongoClient.executeCommand()` is the command-shaping layer**

This is where RawMongo adds:

* `$db`
* `lsid`
* `txnNumber`
* `autocommit`
* first-command `startTransaction`

The pool does not add those fields.

### **10.2 Cursor code chooses lazy batch handling**

Cursor initialization and `getMore` pass:

```js picker
lazyDocuments: true
```

so `pool.js` skips eager cursor-batch materialization.

### **10.3 Session correctness depends on option propagation above the pool**

For session-aware work, use APIs that preserve `options.session` as a separate execution option:

```js picker
await collection.execute(command, { session });
await db.command(command, { session });
await admin.command(command, { session });
```

Do not rely on collection helpers that merge or drop options unless their source path has been verified.

---

### **11. Safe Direct Usage Template**

This is the safest direct-pool skeleton.

```js picker
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017,
  maxPoolSize: 4
});

const conn = await pool.acquire();

try {
  const reply = await conn.command({
    ping: 1,
    $db: 'admin'
  });

  console.log(reply.ok);
} finally {
  if (!conn.isDestroyed) {
    pool.release(conn);
  }

  await pool.close();
}
```

#### **Why this template is safe**

| Practice                  | Benefit                           |
| ------------------------- | --------------------------------- |
| uses `acquire()` directly | creates tracked ready connection  |
| includes `$db`            | direct command is complete        |
| releases in `finally`     | prevents borrow leaks             |
| checks `isDestroyed`      | avoids returning dead connections |
| closes pool last          | destroys tracked resources        |

---

### **12. Safe High-Level Usage Template**

For application code, prefer this:

```js picker
import { MongoClient } from 'rawmongo';

const client = new MongoClient('mongodb://localhost:27017/app');

await client.connect();

try {
  const result = await client.db('admin').command({ ping: 1 });
  console.log(result.ok);
} finally {
  await client.close();
}
```

#### **Why this template is preferred**

| Behavior                   | Provided above the pool        |
| -------------------------- | ------------------------------ |
| URI parsing                | `MongoClient`                  |
| `$db` injection            | `MongoClient.executeCommand()` |
| session injection          | `MongoClient.executeCommand()` |
| acquire/release            | `MongoClient.executeCommand()` |
| normal package-root import | `index.js`                     |

---

### **13. Do / Do Not Reference**

### **13.1 Do**

| Practice                                              | Reason                                     |
| ----------------------------------------------------- | ------------------------------------------ |
| use `MongoClient` for normal app code                 | safer high-level lifecycle                 |
| use `ConnectionPool` directly for low-level tests     | exposes real pool behavior                 |
| include `$db` in direct commands                      | required by raw command path               |
| release exactly once                                  | no duplicate guard                         |
| close cursors/sessions/streams before client shutdown | cleanup needs live pool                    |
| inspect `err.cause` for server command failures       | raw MongoDB reply is preserved there       |
| classify `Protocol:` errors as connection-fatal       | current decode failure destroys connection |

### **13.2 Do not**

| Practice                                                       | Problem                            |
| -------------------------------------------------------------- | ---------------------------------- |
| do not assume `pool.connect()` fills `available`               | current warm-up is untracked       |
| do not use `isReady` as live-state check                       | it is not reset on destroy         |
| do not log `pool.options`                                      | credentials may be present         |
| do not rely on pool-level events                               | no pool emits confirmed            |
| do not abandon `pool.acquire()` promises with `Promise.race()` | can leak late-acquired connections |
| do not patch the pool to guess missing session semantics       | fix option propagation above it    |
| do not implement blind retries in the pool                     | pool lacks operation semantics     |

---

### **14. Final Compatibility Contract**

`pool.js` currently fits this environment:

```text picker
Node.js
  +
single MongoDB endpoint
  +
OP_MSG-capable server
  +
optional boolean TLS
  +
optional SCRAM-SHA-256 auth
  +
manual lifecycle discipline
```

It does not provide:

```text picker
replica-set topology management
SRV discovery
server selection
read preference routing
advanced TLS material
alternate auth mechanisms
command monitoring
built-in metrics
per-command timeout
automatic retries
global resource cleanup
```

---

### **15. Final Maintainer Checklist**

Before changing or relying on this module, verify:

| Check                                                                                       | Required answer |
| ------------------------------------------------------------------------------------------- | --------------- |
| Does a new acquired connection still mean connected + handshaken + authenticated if needed? | Yes             |
| Does every tracked borrow have a release or destroy path?                                   | Yes             |
| Does the pending-map request id match the encoded OP_MSG header request id?                 | Yes             |
| Does decode failure still reject pending work through connection teardown?                  | Yes             |
| Does `lazyDocuments: true` still skip eager materialization?                                | Yes             |
| Does direct command usage still require `$db`?                                              | Yes             |
| Are sessions still injected above the pool?                                                 | Yes             |
| Are cleanup and shutdown responsibilities still layered above the pool?                     | Yes             |
| Are any changed error messages documented?                                                  | Yes             |
| Are source-visible quirks either preserved or intentionally changed with tests?             | Yes             |

---

### **16. Closing Summary**

The complete contract of `pool.js` is intentionally narrow:

```text picker
ConnectionPool
  -> creates ready internal Connections
  -> lends them to callers
  -> accepts them back
  -> closes tracked connections

Connection
  -> owns one socket
  -> sends OP_MSG commands
  -> tracks pending requests
  -> decodes replies
  -> rejects pending work on teardown
```

Everything else — database context, sessions, transactions, retry safety, cursor ownership, resource registries, and production observability — belongs outside this module or above it in the RawMongo stack.

That boundary is the key to using and maintaining `pool.js` safely.




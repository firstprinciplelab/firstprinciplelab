---
title: Audit Map
description: CHAPTER 18 — Source Audit Map and Maintainer Handoff
section: rawmongo-pool
docPath: rawmongo/pool/audit-map
category: Audit Map
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is a maintainer handoff for `pool.js`. It condenses the documentation set into a practical source-audit map: what each source region owns, what adjacent modules assume about it, what must be checked before approving changes, and which behaviors should be described as current implementation details rather than stable application-facing guarantees.

The goal is to help a maintainer answer one question quickly:

> **“If I change this part of `pool.js`, what else must I re-check?”**

---

### **1. Module Responsibility Boundary**

`pool.js` owns low-level connection runtime behavior. It should remain focused on:

| Responsibility                                 | Owned by `pool.js`? | Notes                                           |
| ---------------------------------------------- | ------------------: | ----------------------------------------------- |
| TCP/TLS socket creation                        |                 Yes | Uses `net.connect()` or `tls.connect()`         |
| MongoDB `hello` handshake                      |                 Yes | Per new `Connection`                            |
| Optional SCRAM-SHA-256 authentication          |  Yes, via `auth.js` | Runs during connection startup                  |
| Request-id pending map                         |                 Yes | Per `Connection`                                |
| OP_MSG encoding/decoding handoff               |           Partially | Delegates actual protocol work to `protocol.js` |
| Borrow/release tracking                        |                 Yes | `available` + `inUse`                           |
| Pool shutdown for tracked connections          |                 Yes | `close()` destroys tracked connections          |
| `$db` injection                                |                  No | Done by `MongoClient.executeCommand()`          |
| Session / transaction field injection          |                  No | Done above the pool                             |
| Cursor lazy iteration                          |                  No | Chosen by cursor code via `lazyDocuments: true` |
| Retry policy                                   |                  No | Not implemented                                 |
| Command validation                             |                  No | Not implemented                                 |
| Resource registry for sessions/cursors/streams |                  No | Not implemented                                 |

> **Maintainer rule**
> Do not make `pool.js` compensate for command semantics that were lost above it. Fix option propagation and command shaping in the module that owns that API.

---

### **2. Source Region Audit Map**

### **2.1 Imports and module-private protocol singleton**

#### **Current source role**

The file imports Node networking/eventing modules, `WireProtocol`, and `ScramSHA256`. It creates one shared `WireProtocol` instance.

```js picker
const protocol = new WireProtocol();
```

#### **Why this matters**

All connections created by this file share the same protocol helper and request-id counter.

#### **Audit questions**

| Question                                           | Why it matters                                             |
| -------------------------------------------------- | ---------------------------------------------------------- |
| Did request-id generation change?                  | Pending-map correlation depends on it                      |
| Did protocol instance sharing change?              | Request-id scope changes from global-to-pool-file behavior |
| Did imports add browser-incompatible dependencies? | This module is Node/server-only                            |

---

### **2.2 Internal `Connection` constructor**

#### **Current source role**

Initializes:

* endpoint fields,
* socket state,
* pending request map,
* inbound chunk queue,
* backpressure thresholds,
* readiness and teardown flags.

#### **Key fields to preserve**

| Field                   | Purpose                           |
| ----------------------- | --------------------------------- |
| `pendingRequests`       | request-id → promise resolver map |
| `isReady`               | set after handshake/auth succeeds |
| `isDestroyed`           | terminal teardown guard           |
| `_chunks`               | inbound byte queue                |
| `_bufferedBytes`        | unread inbound byte count         |
| `_maxMessageSizeBytes`  | inbound framed-message ceiling    |
| `_maxMessagesPerTick`   | drain-loop fairness bound         |
| `_inboundHighWaterMark` | pause threshold                   |
| `_inboundLowWaterMark`  | resume threshold                  |

#### **Audit questions**

| Question                                      | Why it matters                                          |
| --------------------------------------------- | ------------------------------------------------------- |
| Are default watermarks still sane?            | Inbound burst behavior depends on them                  |
| Is `_bufferedBytes` still initialized to `0`? | Drain and backpressure logic depend on exact accounting |
| Are new fields reset in `destroy()`?          | Teardown must release resources deterministically       |

---

### **2.3 `Connection.connect()`**

#### **Current source role**

Creates the underlying socket and transitions the connection into ready state only after handshake/auth completes.

#### **Behavior to preserve unless intentionally changed**

| Behavior         | Current source contract                                      |
| ---------------- | ------------------------------------------------------------ |
| transport choice | `tls.connect()` when `tls` truthy; otherwise `net.connect()` |
| socket listeners | `'data'`, `'error'`, `'close'`, `'timeout'`                  |
| keepalive        | enabled with 30000 ms initial delay                          |
| TCP no-delay     | enabled                                                      |
| readiness        | `isReady = true` only after `handshake()` resolves           |
| returned value   | resolves with `this`                                         |

#### **Audit questions**

| Question                                           | Why it matters                                      |
| -------------------------------------------------- | --------------------------------------------------- |
| Are early socket errors cleanly handled?           | Current source has a known promise-rejection nuance |
| Did TLS option handling change?                    | Deployment/security docs must be updated            |
| Does readiness still mean handshake/auth complete? | `acquire()` relies on ready connections             |

---

### **2.4 `Connection.handshake()`**

#### **Current source role**

Runs the MongoDB startup sequence:

1. sends `hello`,
2. validates `ok`,
3. updates max message size from the server reply,
4. performs SCRAM-SHA-256 auth when credentials exist.

#### **Critical command shape**

```js picker
{
  hello: 1,
  $db: 'admin',
  client: {
    driver: { name: 'rawnode-rawmongo', version: '1.0.0' },
    os: { type: process.platform, architecture: process.arch }
  }
}
```

#### **Audit questions**

| Question                                               | Why it matters                                    |           |                                        |
| ------------------------------------------------------ | ------------------------------------------------- | --------- | -------------------------------------- |
| Is `hello` still sent before auth?                     | SCRAM runs after initial server negotiation       |           |                                        |
| Does auth still default to `authSource                 |                                                   | 'admin'`? | Auth behavior depends on that fallback |
| Are auth failures still fatal to connection readiness? | Failed auth must not produce reusable connections |           |                                        |
| Is `_maxMessageSizeBytes` still updated from `hello`?  | Later message framing uses this ceiling           |           |                                        |

---

### **2.5 `Connection.command()`**

#### **Current source role**

Sends one MongoDB command over the socket and returns a promise for the matching reply.

#### **Current sequence**

```text picker
check isDestroyed
  -> choose requestId
  -> encode command
  -> pendingRequests.set(requestId, ...)
  -> socket.write(buffer)
  -> wait for _drainIncoming()
```

#### **Audit questions**

| Question                                                           | Why it matters                                    |
| ------------------------------------------------------------------ | ------------------------------------------------- |
| Does pending-map insertion still occur before replies can resolve? | Race safety                                       |
| Does encoded header request id match pending-map key?              | Reply correlation                                 |
| Is `lazyDocuments` still stored per request?                       | Cursor behavior depends on it                     |
| Are write failures still rejected?                                 | Local send errors must reach caller               |
| Did outbound drain handling change?                                | Performance and backpressure docs must be updated |

> **Warning**
> Any request-id change must be audited together with `protocol.js`. Patching only `pool.js` or only `protocol.js` can break reply matching.

---

### **2.6 Inbound data path: `_onData()` and `_drainIncoming()`**

#### **Current source role**

Receives socket chunks, applies inbound backpressure, decodes complete messages, and resolves matching pending requests.

#### **Current decode sequence**

```text picker
data chunk
  -> enqueue chunk
  -> increase _bufferedBytes
  -> maybe socket.pause()
  -> drain loop
     -> peek message length
     -> validate length
     -> decodeFromReader(...)
     -> pendingRequests.get(responseTo)
     -> maybe materialize cursor batches
     -> resolve or reject
```

#### **Audit questions**

| Question                                                            | Why it matters                         |
| ------------------------------------------------------------------- | -------------------------------------- |
| Does `_bufferedBytes` remain exact?                                 | Frame availability checks depend on it |
| Are invalid message lengths still rejected?                         | Protocol sanity                        |
| Does decode failure still destroy the connection?                   | Current recovery boundary              |
| Is eager materialization still skipped for `lazyDocuments: true`?   | Cursor contract                        |
| Does the drain loop still yield after a bounded number of messages? | Event-loop fairness                    |

---

### **2.7 Reader helpers**

#### **Current source role**

The `Connection` instance acts as the streaming reader consumed by `WireProtocol.decodeFromReader(...)`.

#### **Important reader helpers**

| Helper                  | Required behavior                                 |
| ----------------------- | ------------------------------------------------- |
| `peekInt32LE()`         | read upcoming int32 without consuming             |
| `readInt32LE()`         | consume exactly 4 bytes                           |
| `readUInt32LE()`        | consume exactly 4 bytes and return unsigned value |
| `readUInt8()`           | consume exactly 1 byte                            |
| `readBytes(length)`     | consume exactly `length` bytes                    |
| `skip(length)`          | consume without returning                         |
| `skipCString(maxBytes)` | consume through null terminator within bounds     |

#### **Audit questions**

| Question                                             | Why it matters                               |
| ---------------------------------------------------- | -------------------------------------------- |
| Can `readBytes()` still return iovec objects?        | Cursor and protocol paths must tolerate that |
| Are fully consumed chunks released?                  | Memory retention behavior                    |
| Does `skipCString()` remain bounded?                 | Defensive protocol parsing                   |
| Does any helper mutate `_bufferedBytes` incorrectly? | Decode stream corruption risk                |

---

### **2.8 `Connection.destroy(error)`**

#### **Current source role**

Terminal connection cleanup.

#### **Required terminal effects**

| Effect            | Required result                       |
| ----------------- | ------------------------------------- |
| idempotence       | repeated calls do nothing after first |
| `isDestroyed`     | set to `true`                         |
| pending requests  | all rejected                          |
| `pendingRequests` | cleared                               |
| inbound buffers   | released                              |
| `socket`          | destroyed and nulled                  |
| event             | emits `'close'`                       |

#### **Audit questions**

| Question                                           | Why it matters                        |
| -------------------------------------------------- | ------------------------------------- |
| Are pending requests rejected exactly once?        | Promise correctness                   |
| Does socket cleanup handle already-closed sockets? | Idempotent teardown                   |
| Is `'close'` still emitted?                        | Pool cleanup listener depends on it   |
| Are large buffers dropped?                         | Memory release after protocol failure |

---

### **2.9 `ConnectionPool` constructor**

#### **Current source role**

Initializes endpoint, sizing, TLS, and tracking state.

#### **Current computed sizing behavior**

```js picker
const min = options.minPoolSize ?? options.minSize ?? 1;
const max = options.maxPoolSize ?? options.maxSize ?? 10;

this.minPoolSize = Math.max(1, min);
this.maxPoolSize = Math.max(this.minPoolSize, max);
```

#### **Audit questions**

| Question                                                    | Why it matters                                   |
| ----------------------------------------------------------- | ------------------------------------------------ |
| Are `minPoolSize` and `maxPoolSize` still clamped?          | Zero-sized pools are not currently supported     |
| Is `options` still stored by reference?                     | Credential mutation/logging caveats depend on it |
| Are `available` and `inUse` still the only tracked buckets? | Pool state model                                 |
| Does constructor still avoid network I/O?                   | Startup sequencing                               |

---

### **2.10 `ConnectionPool.connect()`**

#### **Current source role**

Warm-creates `minPoolSize` connections.

#### **Current caveat**

It awaits created connections but does not add them to `available` or `inUse`.

#### **Audit questions**

| Question                                                    | Why it matters                                |
| ----------------------------------------------------------- | --------------------------------------------- |
| Is warm-up still untracked?                                 | Existing docs/tests expect that current quirk |
| If changed, are warmed connections now closed by `close()`? | Shutdown completeness                         |
| If changed, does `maxPoolSize` now count warm connections?  | Capacity semantics                            |
| Does `connect()` reject cleanly on partial failure?         | Startup reliability                           |

> **Maintainer note**
> This is one of the safest places to improve behavior, but it is also a compatibility change. Document it clearly if changed.

---

### **2.11 `ConnectionPool.acquire()`**

#### **Current source role**

Borrows a ready tracked connection.

#### **Current sequence**

```text picker
if closed -> throw "Pool is closed"
if available has conn -> pop and return if live
else if inUse.size < maxPoolSize -> create tracked connection
else wait with polling until release or timeout
```

#### **Audit questions**

| Question                                          | Why it matters                               |
| ------------------------------------------------- | -------------------------------------------- |
| Does closed pool still reject immediately?        | Lifecycle correctness                        |
| Is reuse still LIFO?                              | Performance and behavior docs                |
| Does new connection creation still enter `inUse`? | Borrow tracking                              |
| Are waiters canceled on close?                    | Current source does not actively cancel them |
| Is wait timeout still 5 seconds?                  | Caller-visible error behavior                |

---

### **2.12 `ConnectionPool.release(conn)`**

#### **Current source role**

Returns a borrowed live connection to the idle stack.

#### **Current behavior**

```text picker
inUse.delete(conn)
  -> if !conn.isDestroyed && !closed
     -> available.push(conn)
```

#### **Audit questions**

| Question                                               | Why it matters                   |
| ------------------------------------------------------ | -------------------------------- |
| Does release still avoid destroyed connections?        | Prevents dead idle handles       |
| Does release still avoid idle return after pool close? | Shutdown correctness             |
| Is duplicate release still possible?                   | Current docs warn about it       |
| Are ownership checks added?                            | Would change direct-use behavior |

---

### **2.13 `ConnectionPool.close()`**

#### **Current source role**

Terminates the pool and destroys tracked connections.

#### **Current behavior**

* sets `closed = true`,
* destroys all tracked `available` connections,
* destroys all tracked `inUse` connections,
* clears `available`,
* clears `inUse`.

#### **Audit questions**

| Question                                                    | Why it matters                             |
| ----------------------------------------------------------- | ------------------------------------------ |
| Does `close()` remain idempotent enough for repeated calls? | Shutdown safety                            |
| Are tracked borrowed connections destroyed?                 | In-flight work must not hang               |
| Does it now close warm-created untracked connections?       | Behavior changes if `connect()` is fixed   |
| Are pending waiters rejected?                               | Current source does not explicitly do this |
| Does it emit pool-level `'close'`?                          | Current source does not                    |

---

### **3. Cross-Module Audit Map**

A change in `pool.js` can affect adjacent modules even when their code is untouched.

### **3.1 `mongo_client.js`**

#### **Depends on**

* `pool.connect()`
* `pool.acquire()`
* `pool.release(conn)`
* `pool.close()`
* assumed pool-level `"error"` / `"close"` events
* `conn.command(finalCommand, options)`

#### **Re-check when**

| If changed in `pool.js`  | Re-check in `mongo_client.js`      |
| ------------------------ | ---------------------------------- |
| pool events              | client event re-emission           |
| acquire/release behavior | `executeCommand()` lifecycle       |
| close semantics          | `MongoClient.close()`              |
| command options          | session/transaction injection path |

---

### **3.2 `cursor.js`**

#### **Depends on**

* `options.lazyDocuments === true`
* raw batch entries surviving lazy path,
* `Buffer` and iovec deserialization support,
* `executeCommand()` release behavior.

#### **Re-check when**

| If changed in `pool.js`           | Re-check in `cursor.js`                 |
| --------------------------------- | --------------------------------------- |
| eager/lazy materialization timing | `_initialize()`, `_getMore()`, `next()` |
| `readBytes()` return shape        | iovec handling                          |
| protocol decode error behavior    | cursor failure propagation              |
| connection teardown behavior      | `getMore` error handling                |

---

### **3.3 `auth.js`**

#### **Depends on**

* `connection.command(...)` being usable during handshake,
* SCRAM commands resolving/rejecting normally,
* server reply decode before readiness is marked.

#### **Re-check when**

| If changed in `pool.js`   | Re-check in `auth.js`    |
| ------------------------- | ------------------------ |
| handshake order           | SCRAM startup            |
| command send/receive path | SASL round trips         |
| error wrapping            | auth error messages      |
| request-id handling       | auth command correlation |

---

### **3.4 `protocol.js`**

#### **Depends on**

* reader methods implemented by `Connection`,
* `readBytes()` `Buffer`/iovec behavior,
* request id supplied through encode options,
* message length already checked by pool.

#### **Re-check when**

| If changed in `pool.js`     | Re-check in `protocol.js`    |
| --------------------------- | ---------------------------- |
| reader helper semantics     | all decode paths             |
| request-id selection        | `encode()`                   |
| materialization timing      | `materializeCursorBatches()` |
| section parsing assumptions | document sequence handling   |

---

### **3.5 `session.js`**

#### **Depends on indirectly**

* `MongoClient.executeCommand()` preserving session options,
* pool command execution not modifying session fields,
* admin transaction commands reaching server.

#### **Re-check when**

| If changed in `pool.js`     | Re-check in `session.js`      |
| --------------------------- | ----------------------------- |
| command failure propagation | commit/abort behavior         |
| close behavior              | end-session best effort       |
| acquire/release errors      | transaction command lifecycle |

---

### **4. Change Classification Guide**

Use this to decide how a patch should be reviewed.

| Change type             | Example                                       | Risk level                   |
| ----------------------- | --------------------------------------------- | ---------------------------- |
| documentation-only      | clarify direct `$db` requirement              | Low                          |
| diagnostic-only         | add safe snapshot helper outside source       | Low                          |
| pool bookkeeping        | track warm-created connections                | Medium                       |
| event behavior          | forward connection errors to pool             | Medium                       |
| command timeout         | add per-request timers                        | Medium-high                  |
| request id logic        | change `requestId` fallback semantics         | High                         |
| reader behavior         | change iovec/Buffer return shape              | High                         |
| decode/materialization  | change eager/lazy batch handling              | High                         |
| auth flow               | change handshake/auth sequencing              | High                         |
| cross-layer session fix | adjust session injection or helper forwarding | High, but belongs above pool |

---

### **5. Required Documentation Updates by Change**

When source behavior changes, update the corresponding documentation areas.

| Changed behavior                             | Documentation sections to update                               |
| -------------------------------------------- | -------------------------------------------------------------- |
| `connect()` starts tracking warm connections | lifecycle, configuration, tests, runbooks, limitation chapters |
| pool emits `"error"` / `"close"`             | observability, troubleshooting, events tables                  |
| request-id `0` edge fixed                    | protocol contract, FAQ, tests                                  |
| custom TLS options added                     | configuration, security, compatibility                         |
| request timeout added                        | API reference, error catalog, operational playbooks            |
| wait queue changed from polling to FIFO      | performance, troubleshooting, concurrency model                |
| duplicate-release guard added                | direct-use rules, invariant chapters                           |
| `isReady` reset on destroy                   | state glossary, debugging guidance                             |
| cursor materialization changed               | protocol/cursor chapters, performance guidance                 |

---

### **6. Maintainer Handoff Checklist**

Before approving a change to `pool.js`, answer these questions.

### **6.1 Connection readiness**

* Does a newly acquired connection still mean connected, handshaken, and optionally authenticated?
* Are failed handshakes/auth attempts prevented from entering idle reuse?
* Is `hello.maxMessageSizeBytes` still respected if present?

### **6.2 Borrow/release lifecycle**

* Does every tracked successful acquire have a clear release or destroy path?
* Does release avoid returning destroyed connections?
* Does close destroy both idle and borrowed tracked connections?
* Are warm-created connections accounted for consistently?

### **6.3 Request correlation**

* Is the pending-map key exactly the request id written to the OP_MSG header?
* Are explicit request ids handled consistently by both pool and protocol?
* Are pending requests deleted only after the response path is safe?

### **6.4 Decode and materialization**

* Does the reader cursor consume exactly the bytes decoded?
* Does decode failure remain connection-fatal unless intentionally changed?
* Does `lazyDocuments: true` still skip eager materialization?
* Do cursor paths still handle `Buffer` and iovec batch entries?

### **6.5 Error behavior**

* Are exact error messages changed?
* Do server command failures still preserve the raw reply in `err.cause`?
* Are pending requests rejected on teardown?
* Are cleanup failures swallowed only where the source explicitly intends that?

### **6.6 Cross-layer semantics**

* Does `MongoClient.executeCommand()` still inject `$db` above the pool?
* Are sessions and transactions still handled above the pool?
* Do helper APIs preserve execution options where expected?
* Does the pool remain free of ORM-specific logic?

---

### **7. Safe Patch Examples**

These are examples of changes that can be safe when implemented deliberately and tested.

### **7.1 Forward selected connection tuning options**

Current pool-created connections do not receive low-level tuning options such as watermarks. A safe patch could forward explicit keys from pool options into `new Connection(...)`.

#### **Review requirements**

* preserve existing defaults,
* document newly honored options,
* verify inbound pause/resume behavior,
* avoid forwarding credentials into logs.

### **7.2 Add duplicate-release protection**

A safe patch could prevent pushing the same live connection into `available` more than once.

#### **Review requirements**

* decide whether duplicate release is silently ignored or throws,
* document the behavior,
* test release-after-close,
* test release of destroyed connections.

### **7.3 Track warm-created connections**

A safe patch could make `connect()` place ready warm-created connections into `available`.

#### **Review requirements**

* decide whether warm-up counts toward `maxPoolSize`,
* ensure `close()` destroys those connections,
* ensure failed warm-up does not leave partial untracked connections,
* update all chapters that currently warn about untracked warm-up.

---

### **8. Dangerous Patch Examples**

These changes require full cross-module review.

### **8.1 Changing `readBytes()` to always return `Buffer`**

This can simplify protocol code but changes allocation behavior and cursor iovec expectations.

#### **Must re-check**

* protocol decode,
* cursor lazy deserialization,
* performance and memory behavior,
* split-buffer tests.

### **8.2 Moving `$db` injection into `Connection.command()`**

This would blur driver-layer and pool-layer responsibilities.

#### **Why dangerous**

The pool does not know the intended database unless the caller tells it. `MongoClient.executeCommand()` is the correct database-context layer.

### **8.3 Retrying commands inside the pool**

This is unsafe without operation semantics.

#### **Why dangerous**

The pool cannot know whether a command is idempotent, whether a write was applied, or whether a retry is safe.

### **8.4 Making pool close graceful by waiting for all pending commands**

This changes shutdown semantics.

#### **Must define**

* wait timeout,
* behavior for new acquisitions during drain,
* behavior for hung commands,
* interaction with cursor/session cleanup,
* whether borrowed connections can still be released during drain.

---

### **9. Final Maintainer Summary**

The safest mental model for `pool.js` maintenance is:

```text picker
ConnectionPool
  owns tracked connection availability

Connection
  owns one socket, one pending-request map, and one inbound reader

WireProtocol
  owns byte/message interpretation

MongoClient
  owns command context injection

Cursor / Session / ChangeStream
  own long-lived logical state
```

When that separation is preserved, the code is easier to test and reason about. When it is blurred, fixes in one layer can accidentally hide bugs in another.

`pool.js` should remain the low-level runtime boundary: ready connections in, encoded commands out, decoded replies matched back, and deterministic teardown when the channel fails.



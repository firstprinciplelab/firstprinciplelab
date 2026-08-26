---
title:  FAQ
description: CHAPTER 6 — FAQ and Reference Appendix
section: rawmongo-pool
docPath: rawmongo/pool/faq
category: FAQ
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter closes the code-faithful reference set for `pool.js`. It focuses on the questions a maintainer or advanced user is most likely to ask after reading the earlier chapters, then condenses the module into a source-truth appendix: exact defaults, forwarding behavior, internal state, error strings, and stability boundaries.

---

### **1. FAQ**

##### **Q1: Can I import `ConnectionPool` from `src/rawmongo/index.js`?**

No.

`ConnectionPool` is exported from `pool.js`, but it is **not** re-exported from RawMongo’s root `index.js`. The supported package-root connection entry point is `MongoClient`.

> **Confirmed**
> Direct low-level import path is the module file itself. Package-root export is not present.

---

##### **Q2: What does `acquire()` actually return?**

It returns the internal `Connection` object, not a raw `net.Socket` or `tls.TLSSocket`.

That handle exposes real runtime behavior such as:

* `conn.command(...)`
* `conn.destroy(...)`
* `conn.isReady`
* `conn.isDestroyed`
* `conn.on('error', ...)`
* `conn.on('close', ...)`

> **Warning**
> Because `acquire()` returns the internal connection wrapper directly, direct pool use is exposed to internal lifecycle behavior, not just a narrow public facade.

---

##### **Q3: Do I need to call `pool.connect()` before `pool.acquire()`?**

No.

`acquire()` can create a new ready connection on demand. In the current implementation, that is the more predictable direct-use path.

`connect()` only performs warm-up creation for `minPoolSize`. It does **not** populate `available` or `inUse` with those warm-created connections.

---

##### **Q4: Does `pool.connect()` actually prefill the idle pool?**

Not in the current source.

It creates `minPoolSize` connections in parallel and awaits them, but does not store them in `available` or `inUse`.

That means:

* `available.length` does not prove warm-up happened,
* `close()` does not iterate those untracked warm-created connections,
* repeated `connect()` calls can create more live connections again.

---

##### **Q5: Is `maxPoolSize` a hard cap on all live connections?**

Not strictly.

It is a cap only for the tracked creation path inside `acquire()`, because that logic compares `inUse.size < maxPoolSize`.

Warm-created connections from `connect()` are not tracked in `available` or `inUse`, so they can exist outside that bookkeeping.

> **Confirmed**
> In the current snapshot, total live connections can exceed the apparent tracked pool limit if `connect()` has already created untracked warm-ups.

---

##### **Q6: Do I need to include `$db` when I call `conn.command(...)` directly?**

Yes.

`Connection.command()` sends exactly the document you provide. It does not inject `$db`.

Higher layers do:

* `MongoClient.executeCommand()`
* `Db.command()`
* `Collection.execute()`

Those call paths add `$db` before the command reaches the pooled connection.

---

##### **Q7: Are sessions and transactions supported automatically when I use `ConnectionPool` directly?**

No.

Session and transaction metadata are injected above the pool, inside `MongoClient.executeCommand()`.

Direct `conn.command(...)` calls do not automatically add:

* `lsid`
* `txnNumber`
* `autocommit`
* `startTransaction`

Use higher-level APIs when you need session-aware execution.

---

##### **Q8: Does `release(conn)` close the connection?**

No.

`release(conn)` only:

1. removes the connection from `inUse`,
2. pushes it into `available` if it is still live and the pool is not closed.

It does not:

* destroy the socket,
* flush pending requests,
* validate ownership,
* prevent double-release.

> **Warning**
> Releasing the same live connection twice can place the same object into `available` twice.

---

##### **Q9: Does `close()` wait for in-flight commands to finish gracefully?**

No.

`close()` marks the pool closed, destroys all **tracked** connections in `available` and `inUse`, clears both collections, and returns.

When a connection is destroyed, every pending request on that connection is rejected immediately.

This is deterministic teardown, not graceful drain-and-wait behavior.

---

##### **Q10: Does the pool emit `'error'` or `'close'` events I can rely on?**

Not from this file.

`ConnectionPool` extends `EventEmitter`, but `pool.js` does not call `this.emit(...)` on the pool for those lifecycle events.

The internal `Connection` does emit:

* `'error'`
* `'close'`

For direct low-level use, attach listeners to the borrowed connection.

---

##### **Q11: Should I attach `conn.on('error', ...)` when using the pool directly?**

Yes.

The internal `Connection` emits `'error'` inside `_onError(err)` before it destroys itself.

That makes direct connection listeners the real low-level observability surface in this module.

---

##### **Q12: Are request timeouts built into `Connection.command()`?**

No.

There is no per-request timeout in `pendingRequests`. A request stays pending until one of these happens:

* a matching reply arrives,
* the connection is destroyed,
* the process handles the situation at a higher layer.

The socket timeout path also does not become active by itself here, because `pool.js` registers a `'timeout'` handler but does not call `socket.setTimeout(...)`.

---

##### **Q13: Can I call `connect()` after `close()`?**

`acquire()` cannot be used after `close()`; it throws `Pool is closed`.

`connect()` is different: the current implementation has **no closed-state guard** in `connect()`. That means `connect()` can still create new connections after `close()` has set `closed = true`.

> **Confirmed**
> This is a real lifecycle asymmetry in the current source.

---

##### **Q14: Can I set `minPoolSize` to `0`?**

No.

The constructor clamps the effective minimum to at least `1`, and clamps the maximum to at least that minimum.

So a zero-sized pool is not representable through this constructor.

---

##### **Q15: Can I forward low-level reader/backpressure knobs through `ConnectionPool` options?**

Not in the current implementation.

The internal `Connection` constructor supports fields such as:

* `maxMessageSizeBytes`
* `maxMessagesPerTick`
* `inboundHighWaterMark`
* `inboundLowWaterMark`

But `_createConnection()` only forwards:

* `id`
* `host`
* `port`
* `tls`
* `auth`
* `authSource`

So those lower-level knobs are not configurable through `ConnectionPool` right now.

---

##### **Q16: Can I use `conn.command(...)` for bulk-style OP_MSG document sequences?**

Yes.

`command()` forwards protocol options to `WireProtocol.encode(...)`, including:

* `documents`
* `identifier`
* `moreToCome`
* `exhaustAllowed`
* `requestId`

That is the low-level path for OP_MSG Kind 1 document sequences.

---

##### **Q17: Will request ids wrap forever without risk?**

Not perfectly.

`WireProtocol.nextRequestId()` increments with:

```js picker
(this.requestCounter = (this.requestCounter + 1) & 0x7fffffff)
```

That means it eventually wraps to `0`.

At that exact boundary, there is a source-visible edge:

1. `Connection.command()` can store pending state under request id `0`.
2. It passes `{ requestId: 0 }` into `protocol.encode(...)`.
3. `WireProtocol.encode()` uses `options.requestId || this.nextRequestId()`.
4. Because `0` is falsy, `encode()` generates a **different** request id for the outbound header.

That can desynchronize the pending map from the actual sent message exactly at wrap time.

> **Warning**
> This is a rare long-lived/high-throughput edge, but it is visible directly in the current code.

---

##### **Q18: Will eager cursor-batch materialization always return plain JS objects?**

Not guaranteed in every split-buffer case.

The current final `materializeCursorBatches()` path eagerly deserializes `Buffer` entries. It does not eagerly deserialize iovec-style entries.

That means:

* normal contiguous cases can materialize eagerly,
* lazy cursor paths handle `Buffer` and iovec documents during iteration,
* non-lazy eager materialization is not uniformly guaranteed for iovec-backed batch entries in the current snapshot.

---

### **2. Appendix A — Import and Stability Map**

#### **Primary import choices**

| Import target                                     | Use it for                                | Stable?                           |
| ------------------------------------------------- | ----------------------------------------- | --------------------------------- |
| `MongoClient` from `src/rawmongo/index.js`        | Normal application usage                  | ✅ Public package surface          |
| `ConnectionPool` from `src/rawmongo/core/pool.js` | Low-level driver and infrastructure usage | ⚠️ File-exported, internal-facing |
| internal `Connection`                             | Returned by `acquire()` only              | No                                |
| internal `WireProtocol` integration               | Encode/decode details                     | No                                |
| internal `ScramSHA256` integration                | Handshake auth details                    | No                                |

#### **Stable boundary summary**

| Area                                                                | Status                             |
| ------------------------------------------------------------------- | ---------------------------------- |
| `ConnectionPool` class export                                       | Visible from file                  |
| root-package export of `ConnectionPool`                             | Not present                        |
| internal `Connection` class                                         | Not exported                       |
| direct field access like `pool.available` or `conn.pendingRequests` | Observable, but not stable API     |
| pool-level events                                                   | Not emitted in this file           |
| connection-level events                                             | Emitted, but still internal-facing |

---

### **3. Appendix B — Exact Defaults and Computed Values**

#### **Pool constructor defaults**

| Field          | Source rule                                                                       | Effective default        |              |               |
| -------------- | --------------------------------------------------------------------------------- | ------------------------ | ------------ | ------------- |
| `host`         | `options.host                                                                     |                          | 'localhost'` | `'localhost'` |
| `port`         | `options.port                                                                     |                          | 27017`       | `27017`       |
| `tls`          | `options.tls                                                                      |                          | false`       | `false`       |
| `minPoolSize`  | `options.minPoolSize ?? options.minSize ?? 1`, then `Math.max(1, min)`            | `1`                      |              |               |
| `maxPoolSize`  | `options.maxPoolSize ?? options.maxSize ?? 10`, then `Math.max(minPoolSize, max)` | `10` when minimum is `1` |              |               |
| `closed`       | fixed initialization                                                              | `false`                  |              |               |
| `connectionId` | fixed initialization                                                              | `0`                      |              |               |
| `available`    | fixed initialization                                                              | `[]`                     |              |               |
| `inUse`        | fixed initialization                                                              | `new Set()`              |              |               |

#### **Connection runtime defaults**

| Field                         | Source rule                   | Effective default |                   |                                      |
| ----------------------------- | ----------------------------- | ----------------- | ----------------- | ------------------------------------ |
| `_maxMessageSizeBytes`        | `options.maxMessageSizeBytes  |                   | 64 * 1024 * 1024` | `64 MB` until `hello` may replace it |
| `_maxMessagesPerTick`         | `options.maxMessagesPerTick   |                   | 256`              | `256`                                |
| `_inboundHighWaterMark`       | `options.inboundHighWaterMark |                   | 16 * 1024 * 1024` | `16 MB`                              |
| `_inboundLowWaterMark`        | `options.inboundLowWaterMark  |                   | 8 * 1024 * 1024`  | `8 MB`                               |
| `socket keepalive delay`      | `setKeepAlive(true, 30000)`   | `30000 ms`        |                   |                                      |
| `TCP no-delay`                | `setNoDelay(true)`            | enabled           |                   |                                      |
| acquire wait polling interval | `setInterval(..., 10)`        | `10 ms`           |                   |                                      |
| acquire wait timeout          | `setTimeout(..., 5000)`       | `5000 ms`         |                   |                                      |
| auth database fallback        | `this.options.authSource      |                   | 'admin'`          | `'admin'`                            |
| handshake `$db`               | hardcoded in `hello` command  | `'admin'`         |                   |                                      |

> **Note**
> `hello.maxMessageSizeBytes`, when returned by the server, replaces the initial `64 MB` framing ceiling for that connection.

---

### **4. Appendix C — Option Forwarding Matrix**

#### **What `ConnectionPool` actually honors**

| Option passed to `ConnectionPool` | Used by pool constructor? | Forwarded to new `Connection`? | Notes                      |
| --------------------------------- | ------------------------- | ------------------------------ | -------------------------- |
| `host`                            | Yes                       | Yes                            | endpoint host              |
| `port`                            | Yes                       | Yes                            | endpoint port              |
| `tls`                             | Yes                       | Yes                            | boolean transport switch   |
| `minPoolSize`                     | Yes                       | No                             | pool sizing only           |
| `minSize`                         | Yes                       | No                             | alias for minimum          |
| `maxPoolSize`                     | Yes                       | No                             | pool sizing only           |
| `maxSize`                         | Yes                       | No                             | alias for maximum          |
| `auth`                            | Stored on `this.options`  | Yes                            | forwarded at creation time |
| `authSource`                      | Stored on `this.options`  | Yes                            | forwarded at creation time |

#### **What is stored but not forwarded as connection knobs**

| Option                                       | Stored on `pool.options`?          | Forwarded by `_createConnection()`? | Effect today                       |
| -------------------------------------------- | ---------------------------------- | ----------------------------------- | ---------------------------------- |
| `maxMessageSizeBytes`                        | Yes, if caller put it there        | No                                  | no effect through `ConnectionPool` |
| `maxMessagesPerTick`                         | Yes, if caller put it there        | No                                  | no effect through `ConnectionPool` |
| `inboundHighWaterMark`                       | Yes, if caller put it there        | No                                  | no effect through `ConnectionPool` |
| `inboundLowWaterMark`                        | Yes, if caller put it there        | No                                  | no effect through `ConnectionPool` |
| custom TLS material like `ca`, `cert`, `key` | possibly present in options object | No                                  | no effect through `ConnectionPool` |

#### **What `conn.command(..., options)` forwards to the protocol layer**

| Command option   | Used locally by `Connection.command()` | Forwarded to `WireProtocol.encode()`                     |
| ---------------- | -------------------------------------- | -------------------------------------------------------- |
| `requestId`      | Yes                                    | Yes                                                      |
| `lazyDocuments`  | Yes                                    | also forwarded in the spread, but encode does not use it |
| `documents`      | No                                     | Yes                                                      |
| `identifier`     | No                                     | Yes                                                      |
| `moreToCome`     | No                                     | Yes                                                      |
| `exhaustAllowed` | No                                     | Yes                                                      |

---

### **5. Appendix D — Method and Return Reference**

#### **Exported class**

| API                                | Signature   | Returns               | Notes                              |
| ---------------------------------- | ----------- | --------------------- | ---------------------------------- |
| `new ConnectionPool(options = {})` | constructor | `ConnectionPool`      | no network I/O                     |
| `pool.connect()`                   | async       | `Promise<void>`       | warm-creates untracked connections |
| `pool.acquire()`                   | async       | `Promise<Connection>` | returns internal connection handle |
| `pool.release(conn)`               | sync        | `void`                | bookkeeping only                   |
| `pool.close()`                     | async       | `Promise<void>`       | destroys tracked connections       |

#### **Important internal connection handle**

| API                               | Signature | Returns               | Notes                              |
| --------------------------------- | --------- | --------------------- | ---------------------------------- |
| `conn.connect()`                  | async     | `Promise<Connection>` | resolves with `this`               |
| `conn.handshake()`                | async     | `Promise<object>`     | returns `hello` reply              |
| `conn.command(doc, options = {})` | async     | `Promise<object>`     | resolves with decoded server reply |
| `conn.destroy(error?)`            | sync      | `void`                | rejects all pending requests       |
| `conn.on('error', fn)`            | event     | emitter chaining      | low-level socket failure path      |
| `conn.on('close', fn)`            | event     | emitter chaining      | teardown complete                  |

---

### **6. Appendix E — State Glossary**

#### **Pool state**

| Field               | Meaning                                       |
| ------------------- | --------------------------------------------- |
| `pool.options`      | original options object, stored by reference  |
| `pool.host`         | endpoint host                                 |
| `pool.port`         | endpoint port                                 |
| `pool.minPoolSize`  | normalized minimum warm-up count              |
| `pool.maxPoolSize`  | normalized maximum tracked creation size      |
| `pool.tls`          | transport mode flag                           |
| `pool.available`    | idle tracked connections                      |
| `pool.inUse`        | borrowed tracked connections                  |
| `pool.connectionId` | monotonically increasing connection id source |
| `pool.closed`       | terminal guard for `acquire()`                |

#### **Connection state**

| Field                  | Meaning                                             |
| ---------------------- | --------------------------------------------------- |
| `conn.options`         | per-connection creation options                     |
| `conn.id`              | numeric id assigned by the pool                     |
| `conn.host`            | endpoint host                                       |
| `conn.port`            | endpoint port                                       |
| `conn.tls`             | transport mode flag                                 |
| `conn.socket`          | underlying TCP/TLS handle or `null`                 |
| `conn.pendingRequests` | request-id map for in-flight operations             |
| `conn.isReady`         | handshake/auth completed successfully at least once |
| `conn.isDestroyed`     | teardown started or completed                       |
| `conn._chunks`         | inbound chunk queue                                 |
| `conn._chunkHead`      | current head chunk index                            |
| `conn._chunkOffset`    | current offset in head chunk                        |
| `conn._bufferedBytes`  | unread inbound bytes                                |
| `conn._isDraining`     | active drain-loop flag                              |
| `conn._isPaused`       | inbound socket reads paused due to high watermark   |

> **Warning**
> These visible fields are useful for inspection, but they are not a supported reconfiguration surface.

---

### **7. Appendix F — Exact Error Catalog**

#### **Pool-level errors**

| Error text                           | Where it comes from                        |
| ------------------------------------ | ------------------------------------------ |
| `Pool is closed`                     | `ConnectionPool.acquire()` after `close()` |
| `Connection pool wait queue timeout` | `ConnectionPool.acquire()` waiter timeout  |

#### **Connection lifecycle and send errors**

| Error text             | Where it comes from                                           |
| ---------------------- | ------------------------------------------------------------- |
| `Connection destroyed` | `Connection.command()` called after teardown                  |
| `Connection closed`    | `destroy()` rejects pending requests without a supplied error |
| `Socket timeout`       | `_onTimeout()`                                                |

#### **Handshake and auth errors**

| Error text                                                | Where it comes from                               |
| --------------------------------------------------------- | ------------------------------------------------- |
| `Handshake failed`                                        | `handshake()` when `hello` reply is falsy on `ok` |
| `Auth Step 1 Failed: ...`                                 | SCRAM `saslStart` reply had `ok === 0`            |
| `Server nonce does not match client nonce (MITM attack?)` | SCRAM nonce validation                            |
| `Auth Step 2 Failed: ...`                                 | SCRAM `saslContinue` reply had `ok === 0`         |
| `Auth Finalize Failed: ...`                               | final SCRAM continue reply had `ok === 0`         |
| `Auth Handshake failed to complete.`                      | final SCRAM step did not finish                   |
| `Server signature verification failed`                    | SCRAM final signature mismatch                    |

#### **Protocol and decode errors surfaced through this module**

| Error text pattern                                                   | Meaning                                       |
| -------------------------------------------------------------------- | --------------------------------------------- |
| `Protocol: invalid message length <n>`                               | framed reply length is too small or too large |
| `Protocol: message length mismatch (header=<a>, framed=<b>)`         | explicit decode length mismatch               |
| `Protocol: Unsupported OpCode <n>. Only OP_MSG (2013) is supported.` | non-OP_MSG reply                              |
| `Protocol: truncated Kind 0 section`                                 | incomplete OP_MSG body section                |
| `Protocol: truncated Kind 1 section`                                 | incomplete document-sequence section          |
| `Protocol: invalid BSON size <n>`                                    | invalid BSON body length                      |
| `Protocol: invalid section size <n>`                                 | invalid Kind 1 section length                 |
| `Protocol: truncated BSON in document sequence`                      | incomplete document payload in section        |
| `Protocol: unterminated CString`                                     | bounded CString scan failed                   |
| `Protocol: Unknown Section Kind <n>`                                 | unsupported OP_MSG section kind               |

> **Note**
> Any decode/materialization error in `_drainIncoming()` destroys the whole connection.

---

### **8. Appendix G — Direct-Use Checklist**

Use this checklist when calling `ConnectionPool` directly.

| Check                                                            | Why it matters                                        |
| ---------------------------------------------------------------- | ----------------------------------------------------- |
| Include `$db` in every raw command                               | the pool does not inject it                           |
| Acquire once, release once                                       | no duplicate-release guard                            |
| Release in `finally`                                             | mirrors `MongoClient.executeCommand()` behavior       |
| Do not release before all awaited work is finished               | the pool does not track your command ownership        |
| Attach `conn.on('error')` and `conn.on('close')` for diagnostics | pool-level events are not emitted here                |
| Prefer `acquire()` over `connect()` for predictable behavior     | `connect()` warm-ups are untracked                    |
| Use higher APIs for sessions and transactions                    | injection happens above the pool                      |
| Treat `pool.options` as immutable after construction             | future connection creation reads from it by reference |
| Do not assume request deadlines exist                            | this file does not implement them                     |
| Use `!conn.isDestroyed` as the liveness check                    | `isReady` is not reset on destroy                     |

---

### **9. Final Reference Summary**

`pool.js` is a narrow but important module:

* it exports one class, `ConnectionPool`,
* it actually returns internal `Connection` handles,
* it is endpoint-scoped rather than topology-aware,
* it performs handshake and optional SCRAM-SHA-256 auth per new connection,
* it correlates replies by request id,
* it applies inbound backpressure and framed decode checks,
* it does not provide pool-level event forwarding, request timeouts, background replenishment, idle pruning, or rich TLS configuration,
* and it contains a few source-visible lifecycle edges that matter in real use, especially around warm-up tracking and long-lived request id wraparound.

This closes the core documentation set for the module itself.




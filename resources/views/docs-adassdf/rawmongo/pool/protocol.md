---
title: Protocol
description: CHAPTER 10 — Protocol and Authentication Contracts
section: rawmongo-pool
docPath: rawmongo/pool/protocol
category: Protocol
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`pool.js` does not implement MongoDB by itself. It depends on two adjacent low-level modules for correctness:

* `protocol.js` for OP_MSG request encoding and reply decoding,
* `auth.js` for SCRAM-SHA-256 authentication during connection startup.

This chapter documents those contracts from the perspective of `pool.js`: what the pool assumes, what it forwards, what is eagerly vs lazily decoded, and which source-visible implementation edges matter to maintainers.

---

### **1. Why This Chapter Matters**

A change in `pool.js` can look safe and still break the driver if it violates either of these contracts:

1. **Protocol contract** — `Connection.command()` and `_drainIncoming()` must agree with `WireProtocol.encode(...)`, `nextRequestId()`, `decodeFromReader(...)`, and `materializeCursorBatches(...)`.
2. **Auth contract** — `Connection.handshake()` must pass the right shape into `ScramSHA256.execute(...)`, and readiness must remain “hello succeeded + optional auth succeeded.”

That means `pool.js` is only correct when these module boundaries remain aligned.

---

### **2. Protocol Contract Overview**

#### **Confirmed role split**

| Module        | Responsibility                                                                      | Used directly by `pool.js`? |
| ------------- | ----------------------------------------------------------------------------------- | --------------------------- |
| `pool.js`     | connection lifecycle, socket I/O, pending-request correlation                       | Yes                         |
| `protocol.js` | OP_MSG encode, request-id generation, decode, optional cursor-batch materialization | Yes                         |
| `auth.js`     | SCRAM-SHA-256 handshake over an existing connection                                 | Yes                         |

The pool creates one module-private protocol singleton:

```js picker
const protocol = new WireProtocol();
```

So all connections created by this file share the same request-id counter and the same protocol helper instance.

> **Note**
> Request ids are not connection-local in this implementation. They come from one shared `WireProtocol` object inside `pool.js`.

---

### **3. Outbound Command Contract with `WireProtocol.encode(...)`**

#### **3.1 What `Connection.command()` provides**

When a connection sends a command, it does this:

1. chooses a request id with `options.requestId || protocol.nextRequestId()`,
2. calls `protocol.encode(doc, { ...options, requestId })`,
3. stores `{ resolve, reject, lazyDocuments }` in `pendingRequests`,
4. writes the encoded buffer to the socket.

So `pool.js` depends on `WireProtocol.encode(...)` to accept:

* a main command document,
* optional Kind 1 document-sequence inputs,
* a specific request id,
* flag options like `moreToCome` and `exhaustAllowed`.

#### **3.2 What the encoder actually supports**

`WireProtocol.encode(command, options)` supports these caller-controlled inputs:

| Option           | Effect in protocol layer              | Used by pool?  |
| ---------------- | ------------------------------------- | -------------- |
| `requestId`      | header request id override            | Yes            |
| `documents`      | adds OP_MSG Kind 1 document sequence  | Yes, forwarded |
| `identifier`     | sequence identifier string for Kind 1 | Yes, forwarded |
| `moreToCome`     | sets OP_MSG bit 1                     | Yes, forwarded |
| `exhaustAllowed` | sets OP_MSG bit 16                    | Yes, forwarded |

It always emits:

* a standard 16-byte header,
* 4-byte flags,
* a Kind 0 section containing `BSON.serialize(command)`,
* optionally one Kind 1 section containing serialized `documents`.

#### **3.3 Command-shape implications for the pool**

The pool does **not** validate command semantics. It simply forwards the caller’s `doc` and `options` into the encoder.

That means:

* `$db` must already be present when needed,
* any document sequence must already be fully shaped,
* `documents` and `identifier` must be compatible with the command being sent.

> **Warning**
> `pool.js` is a transport layer. It does not know whether a given Kind 1 sequence is valid for `insert`, `update`, or any other command.

---

### **4. Request-ID and Reply-Correlation Contract**

#### **4.1 Shared request-id generator**

`WireProtocol.nextRequestId()` uses:

```js picker
(this.requestCounter = (this.requestCounter + 1) & 0x7fffffff)
```

That means request ids:

* start effectively at `1`,
* increment monotonically,
* wrap at the signed 31-bit boundary back to `0`.

#### **4.2 How the pool relies on it**

`Connection.command()` stores pending state by request id:

```js picker
this.pendingRequests.set(requestId, { resolve, reject, lazyDocuments });
```

Later, `_drainIncoming()` decodes a reply and does:

```js picker
const request = this.pendingRequests.get(msg.responseTo);
```

So the pool’s correctness depends on one invariant:

> the request id stored in `pendingRequests` must exactly match the request id actually written into the OP_MSG header.

#### **4.3 Source-visible edge: explicit request id `0`**

Both `Connection.command()` and `WireProtocol.encode()` use truthy/falsy logic:

```js picker
options.requestId || ...
```

That creates a rare but real wraparound edge.

##### **What can happen**

1. `nextRequestId()` returns `0`.
2. `Connection.command()` stores a pending entry under `0`.
3. `protocol.encode(..., { requestId: 0 })` treats `0` as falsy.
4. `encode()` generates a different request id for the actual header.

##### **Consequence**

Reply correlation can desynchronize exactly at that wrap point.

> **Warning**
> This is a source-visible correctness edge shared by `pool.js` and `protocol.js`. It is rare, but it is real.

---

### **5. Inbound Reader Contract with `decodeFromReader(...)`**

#### **5.1 What the pool provides as a reader**

`Connection` implements a streaming reader API specifically so `WireProtocol.decodeFromReader(...)` can parse directly from the chunk queue.

The reader contract available from `pool.js` is:

| Reader method           | Purpose                                       |
| ----------------------- | --------------------------------------------- |
| `peekInt32LE()`         | inspect upcoming int32 without consuming      |
| `readInt32LE()`         | consume signed int32                          |
| `readUInt32LE()`        | consume unsigned int32                        |
| `readUInt8()`           | consume one byte                              |
| `readBytes(length)`     | consume raw bytes as `Buffer` or iovec object |
| `skip(length)`          | consume bytes without returning them          |
| `skipCString(maxBytes)` | bounded CString skip helper                   |

#### **5.2 Why this matters**

`protocol.js` is not decoding from a contiguous socket buffer. It is decoding from the connection’s chunk queue.

So `pool.js` and `protocol.js` must agree on two things:

1. **reader semantics** — read/skip operations must advance exactly as the decoder expects,
2. **buffer semantics** — `readBytes(length)` may return either a contiguous `Buffer` or an iovec-like object.

#### **5.3 Zero-copy implication**

When the requested range is contiguous in the current chunk, `readBytes(length)` returns a `Buffer.subarray(...)`.

When the requested range spans multiple chunks, it returns:

```js picker
{ __iovec: 1, parts, length }
```

So any active decode path must tolerate both representations.

---

### **6. Active `protocol.js` Method Set and Why It Matters**

`protocol.js` contains duplicate definitions of several class methods, including:

* `materializeCursorBatches(...)`
* `_materializeBatch(...)`
* `decodeFromReader(...)`

In JavaScript class bodies, the **last** definition wins.

#### **6.1 Practical implication**

The active runtime behavior is controlled by the **last** versions in the file, not the earlier ones.

That matters because the earlier decode path is more defensive about iovec handling:

* it uses `_ensureBsonBuffer(...)`,
* it supports generic dotted identifiers,
* it reads Kind 1 identifiers through `_readCStringIdentifier(...)`.

The final decode path is different and becomes the actual runtime behavior.

#### **6.2 Why `pool.js` cares**

`Connection._drainIncoming()` always calls:

```js picker
protocol.decodeFromReader(this, msgLength);
```

So the pool’s inbound behavior is defined by the **last** `decodeFromReader(...)` in `protocol.js`, not by the first one that appears in the file.

> **Warning**
> Any documentation or patch review that reads only the first decoder definition will misunderstand the real runtime contract.

---

### **7. Active Decode Path: What `pool.js` Assumes**

The active `decodeFromReader(...)` performs these steps:

1. reads header fields,
2. verifies opcode is `2013` (`OP_MSG`),
3. reads flags,
4. loops through sections,
5. deserializes Kind 0 body with `BSON.deserialize(...)`,
6. parses Kind 1 document-sequence sections lazily into `firstBatch` / `nextBatch`,
7. returns `{ requestId, responseTo, flags, ...outBody }`.

#### **7.1 Important decode assumptions visible from source**

| Assumption                                                     | Why it matters to the pool                         |
| -------------------------------------------------------------- | -------------------------------------------------- |
| only `OP_MSG` is supported                                     | non-OP_MSG replies destroy the connection          |
| Kind 0 BSON can be deserialized directly from `readBytes(...)` | assumes a `Buffer`-compatible input                |
| Kind 1 sections are parsed as raw document buffers             | pool can later materialize them or leave them lazy |
| checksum, if present, is skipped but not verified              | the pool accepts the decoder’s trust model         |

#### **7.2 Connection-level effect**

If the decoder throws for any reason, `_drainIncoming()` does:

```js picker
this.destroy(e);
return;
```

So protocol decode failure is connection-fatal in `pool.js`.

---

### **8. Lazy vs Eager Deserialization Contract**

This is the most important runtime contract between `pool.js`, `protocol.js`, and `cursor.js`.

#### **8.1 Pool-side rule**

After decoding a reply, `_drainIncoming()` checks:

```js picker
if (!request.lazyDocuments) protocol.materializeCursorBatches(msg);
```

So:

* **non-lazy path** → eager materialization happens before the promise resolves,
* **lazy path** → raw cursor batch entries remain raw.

#### **8.2 What the active materializer does**

The final active `_materializeBatch(...)` eagerly deserializes only when the first batch element is a `Buffer`.

It bails out early when `batch[0]` is not a `Buffer`.

##### **Practical implication**

If a batch contains iovec-style entries from a cross-chunk read, the final active materializer does **not** eagerly deserialize them.

That creates a real split:

| Reply representation     | Non-lazy behavior                                         |
| ------------------------ | --------------------------------------------------------- |
| contiguous `Buffer` docs | eagerly deserialized                                      |
| iovec-backed docs        | not eagerly deserialized by the final active materializer |

#### **8.3 Why cursor paths still make sense**

Cursor code explicitly opts into `lazyDocuments: true` and later deserializes:

* `Buffer` values directly,
* iovec values by `Buffer.concat(parts, length)`.

So the lazy cursor path is the more robust document-consumption path in the current source.

> **Note**
> This is one reason cursor behavior should be tested separately from ordinary non-cursor command behavior.

---

### **9. Source-Visible Protocol Risk Areas**

These are not theoretical concerns. They are visible in the current source.

#### **9.1 Final decoder uses undeclared constants**

The active final `decodeFromReader(...)` references:

* `ID_CURSOR_FIRST_BATCH`
* `ID_CURSOR_NEXT_BATCH`

But the file defines:

* `ID_FIRST_BATCH_BYTES`
* `ID_NEXT_BATCH_BYTES`

and the `ID_CURSOR_*` constants appear only as commented-out lines.

##### **Potential consequence**

If the active Kind 1 path executes those references, it can throw a `ReferenceError`.

> **Warning**
> This is an adjacent-module protocol issue that directly affects `pool.js`, because decode errors in `_drainIncoming()` destroy the connection.

#### **9.2 Active decoder deserializes Kind 0 directly from `readBytes(...)`**

The active final decoder does:

```js picker
const bsonBuffer = reader.readBytes(bsonSize);
body = BSON.deserialize(bsonBuffer);
```

That assumes `readBytes(...)` returned a contiguous `Buffer`.

If the Kind 0 BSON body itself spans multiple chunks and `readBytes(...)` returns an iovec object instead, this active decode path is not using `_ensureBsonBuffer(...)` to coalesce it first.

##### **Why the pool maintainer should care**

This is another example where the first decoder definition looks more robust than the last active one.

#### **9.3 Duplicate method definitions change maintenance risk**

Because the file contains multiple definitions of the same methods, a maintainer can accidentally patch an earlier version and leave runtime behavior unchanged.

---

### **10. Authentication Contract with `ScramSHA256`**

#### **10.1 When auth runs**

Authentication is part of `Connection.handshake()`, not a separate pool-level phase.

The order is:

1. send `hello`,
2. verify `response.ok`,
3. update `_maxMessageSizeBytes` if present,
4. if `this.options.auth` exists, run `ScramSHA256.execute(...)`.

That means a connection is not marked ready until both handshake and optional authentication succeed.

#### **10.2 Credentials shape expected by `auth.js`**

`handshake()` calls:

```js picker
await auth.execute(this, {
  username: this.options.auth.username,
  password: this.options.auth.password,
  db: this.options.authSource || 'admin'
});
```

So the SCRAM helper expects:

| Key        | Meaning                          |
| ---------- | -------------------------------- |
| `username` | user name string                 |
| `password` | password string                  |
| `db`       | auth database, default `'admin'` |

#### **10.3 What the SCRAM helper requires from the connection**

`ScramSHA256.execute(connection, credentials)` assumes the provided connection object has a working:

```js picker
connection.command(...)
```

method that can send:

* `saslStart`,
* `saslContinue`,
* a final empty `saslContinue` if needed.

That is the auth contract from `auth.js` back into `pool.js`.

> **Note**
> Authentication is layered over ordinary `connection.command(...)`. There is no special auth transport path.

---

### **11. SCRAM Flow as Used by `pool.js`**

#### **11.1 Step-by-step**

The helper performs:

1. client-first message with random nonce,
2. `saslStart`,
3. parse server-first message,
4. compute PBKDF2/HMAC/SHA-256 proof,
5. `saslContinue`,
6. optional final `saslContinue`,
7. optional server-signature verification when `v=` is present.

#### **11.2 Cryptographic primitives used**

| Helper method                     | Purpose                             |
| --------------------------------- | ----------------------------------- |
| `_hi(password, salt, iterations)` | PBKDF2-HMAC-SHA-256                 |
| `_hmac(key, data)`                | HMAC-SHA-256                        |
| `_h(data)`                        | SHA-256                             |
| `_xor(a, b)`                      | client proof construction           |
| `_parsePayload(str)`              | comma-separated SCRAM field parsing |

#### **11.3 Connection-level dependency**

Every SCRAM round-trip is just another `connection.command(...)` call.

So if the pool’s request correlation, socket write path, or reply decode path is broken, auth breaks too.

---

### **12. Auth Failure Contract Visible to the Pool**

#### **12.1 Auth errors are fatal to connection readiness**

If `ScramSHA256.execute(...)` throws, `handshake()` rejects, and `connect()` does:

```js picker
this.destroy(err);
reject(err);
```

So a failed authentication attempt never produces a ready connection.

#### **12.2 Exact error messages surfaced by `auth.js`**

| Failure point                  | Error text                                                |
| ------------------------------ | --------------------------------------------------------- |
| first SCRAM step rejected      | `Auth Step 1 Failed: ${res1.errmsg}`                      |
| server nonce mismatch          | `Server nonce does not match client nonce (MITM attack?)` |
| second SCRAM step rejected     | `Auth Step 2 Failed: ${res2.errmsg}`                      |
| final ack rejected             | `Auth Finalize Failed: ${res3.errmsg}`                    |
| SCRAM not done after final ack | `Auth Handshake failed to complete.`                      |
| final signature mismatch       | `Server signature verification failed`                    |

These errors are not wrapped by the pool. They become the connection-startup failure reason.

---

### **13. Security and Correctness Boundaries Across the Three Modules**

#### **13.1 What `pool.js` enforces**

| Concern                                                  | Enforced by pool? |
| -------------------------------------------------------- | ----------------- |
| connection must finish handshake before `isReady = true` | Yes               |
| pending requests rejected on teardown                    | Yes               |
| framed message-length sanity                             | Yes               |
| inbound pause/resume backpressure                        | Yes               |
| per-request timeout                                      | No                |
| outbound drain strategy                                  | No                |
| TLS certificate policy                                   | No                |

#### **13.2 What `protocol.js` enforces**

| Concern                           | Enforced by protocol? |
| --------------------------------- | --------------------- |
| OP_MSG only                       | Yes                   |
| header and section parsing        | Yes                   |
| BSON size and section size sanity | Yes                   |
| checksum verification             | No                    |
| alternate wire opcodes            | No                    |

#### **13.3 What `auth.js` enforces**

| Concern                                        | Enforced by auth? |
| ---------------------------------------------- | ----------------- |
| SCRAM-SHA-256 handshake                        | Yes               |
| nonce prefix verification                      | Yes               |
| server signature verification when `v=` exists | Yes               |
| alternate auth mechanisms                      | No                |

---

### **14. Extension Rules for Maintainers**

When changing `pool.js`, keep these rules in mind.

#### **14.1 Safe changes**

These are generally safe if tested properly:

* improving pool bookkeeping without changing the `command()` contract,
* forwarding more connection-constructor tuning options,
* adding pool-level event forwarding,
* adding request timers without changing reply correlation shape.

#### **14.2 Dangerous changes**

These are high-risk because they cross module boundaries:

| Change                                                             | Why it is risky                                                |
| ------------------------------------------------------------------ | -------------------------------------------------------------- |
| changing `readBytes(...)` return shape                             | decoder and cursor paths depend on `Buffer` or iovec semantics |
| changing request-id generation rules                               | `pendingRequests` and `responseTo` matching depend on them     |
| changing eager vs lazy materialization timing                      | cursor initialization and iteration behavior depend on it      |
| changing auth to bypass `connection.command(...)`                  | breaks the current contract with `auth.js`                     |
| patching only an earlier duplicate decoder method in `protocol.js` | runtime behavior may remain unchanged                          |

#### **14.3 Best-maintained mental model**

Think of the three modules like this:

* `pool.js` owns **when** bytes are sent and matched,
* `protocol.js` owns **how** bytes become messages,
* `auth.js` owns **which** messages establish login.

If one of those boundaries blurs, maintenance risk goes up quickly.

---

### **15. Final Takeaway**

`pool.js` is correct only when three contracts stay aligned:

1. **request ids** generated, stored, encoded, and matched consistently,
2. **reply bytes** decoded according to the reader semantics `Connection` actually provides,
3. **authentication** executed over the same command channel the connection uses for all other operations.

That is the real low-level contract of the module.



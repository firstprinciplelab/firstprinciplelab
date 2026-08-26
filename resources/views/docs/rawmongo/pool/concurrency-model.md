---
title: Concurrency Model
description: CHAPTER 15 — Concurrency Model, Invariants, and Code Review Checklist
section: rawmongo-pool
docPath: rawmongo/pool/concurrency-model
category: Concurrency Model
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`pool.js` depends on a small set of invariants that make the whole driver stack work: tracked connections must move cleanly between idle and borrowed state, request ids must match replies exactly, the inbound reader cursor must never drift from `_bufferedBytes`, and teardown must be idempotent. The file does **not** enforce all of these invariants with hard runtime guards. Some are only preserved by convention and caller discipline. This chapter makes those assumptions explicit so maintainers can change the file safely.

---

### **1. Why Invariants Matter Here**

A pool bug in this module usually does not look like “the pool crashed.”

It usually appears as one of these:

* a request promise never resolves,
* a command suddenly fails with `Connection closed`,
* a connection becomes borrowable while work is still in flight,
* a cursor works until a split-buffer decode path is hit,
* shutdown appears clean locally but server-side cleanup did not happen.

That is why the most useful maintainer view of `pool.js` is not just “methods and options.” It is:

> **Which conditions must stay true for the rest of RawMongo to keep working?**

---

### **2. Pool-State Invariants**

`ConnectionPool` keeps only four real state buckets:

* `closed`
* `available`
* `inUse`
* `connectionId`

#### **2.1 Intended pool invariants**

| Invariant                                         | Intended meaning                                    | Enforced in code?             |
| ------------------------------------------------- | --------------------------------------------------- | ----------------------------- |
| `closed === true` means no future borrow          | `acquire()` must reject                             | Yes                           |
| every tracked borrowed connection is in `inUse`   | borrower ownership is represented there             | Mostly                        |
| every tracked idle connection is in `available`   | idle reuse comes only from there                    | Mostly                        |
| `available` should hold only reusable connections | destroyed entries should not stay there long        | Mostly, but not fully guarded |
| `connectionId` is monotonic                       | each newly created connection gets a new numeric id | Yes                           |

#### **2.2 What the current code does not fully enforce**

| Weak point             | Current source behavior                                                                 | Why it matters                                                      |
| ---------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| warm-up tracking       | `connect()` creates ready connections but does not place them in `available` or `inUse` | bookkeeping does not represent all live connections                 |
| duplicate release      | `release(conn)` has no duplicate guard                                                  | the same live object can be pushed into `available` more than once  |
| foreign-object release | `release(conn)` trusts its input                                                        | caller can pass an object not created by this pool                  |
| destroyed-idle scan    | `acquire()` checks only the single popped idle connection                               | destroyed entries deeper in `available` are not proactively skipped |
| waiter lifecycle       | pool has no explicit waiter registry                                                    | shutdown cannot actively reject existing waiters                    |

> **Warning**
> The pool’s tracked-state model is accurate only for connections that were created through `_createConnection()` and then actually entered `inUse` or `available`. Warm-created connections from `connect()` sit outside that model in the current implementation.

---

### **3. Connection-State Invariants**

The internal `Connection` object carries the real transport state.

#### **3.1 Core connection invariants**

| Invariant                                                        | Meaning                                                             | Enforced?                                                      |
| ---------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------- |
| `isDestroyed === true` is terminal                               | no further successful command path should exist                     | Yes                                                            |
| `socket === null` after destroy                                  | transport handle is no longer usable                                | Yes                                                            |
| `pendingRequests` contains one entry per unresolved sent request | reply matching depends on it                                        | Yes, except caller-supplied duplicate request ids can break it |
| request-map key must equal outbound header request id            | `responseTo` matching depends on exact equality                     | Intended, but request-id `0` edge weakens it                   |
| `isReady === true` only after `hello` and optional auth succeed  | “ready” means usable, not just connected                            | Yes                                                            |
| `destroy()` is idempotent                                        | repeated close/error paths must not double-reject or double-destroy | Yes                                                            |

#### **3.2 Important nuance: `isReady` is historical, not live**

`isReady` is set once after handshake/auth succeed. It is **not** reset on destroy.

So the safe liveness interpretation is:

```js picker
const live = !conn.isDestroyed;
```

not:

```js picker
const live = conn.isReady;
```

> **Note**
> `isReady` means “this connection became usable at least once.” It does not mean “this socket is still alive now.”

---

### **4. Request/Reply Correlation Invariants**

The most important correctness rule in this module is simple:

> **The request id stored in `pendingRequests` must be the same request id written into the OP_MSG header.**

#### **4.1 Why this is foundational**

`Connection.command()` stores pending state by request id.

`_drainIncoming()` resolves replies by:

```js picker
pendingRequests.get(msg.responseTo)
```

So any mismatch between:

* pending-map key,
* encoded header request id,
* decoded `responseTo`

breaks command completion.

#### **4.2 The current correlation chain**

```text picker
command()
  -> choose requestId
  -> encode(..., { requestId })
  -> pendingRequests.set(requestId, ...)
  -> write to socket

reply
  -> decodeFromReader(...)
  -> msg.responseTo
  -> pendingRequests.get(msg.responseTo)
```

#### **4.3 Known weak edge**

Both `Connection.command()` and `WireProtocol.encode()` use truthy/falsy logic for `requestId`.

That means explicit `0` is not handled as a stable explicit id in the current source.

| Edge                                            | Consequence                           |
| ----------------------------------------------- | ------------------------------------- |
| request counter wraps to `0`                    | pending map can store under `0`       |
| encoder treats `0` as falsy                     | header can use a different request id |
| reply arrives for header id, not pending-map id | request correlation can fail          |

> **Warning**
> This is rare, but it is a real invariant break at wraparound unless both sides are patched together.

---

### **5. Inbound Reader and Buffering Invariants**

The `Connection` object doubles as a zero-copy reader for `protocol.decodeFromReader(...)`.

#### **5.1 Queue invariants**

| Field            | Invariant                                              |
| ---------------- | ------------------------------------------------------ |
| `_chunks`        | holds unread or partially read inbound data chunks     |
| `_chunkHead`     | points at the current head chunk                       |
| `_chunkOffset`   | points at the unread position inside the head chunk    |
| `_bufferedBytes` | equals total unread bytes from `(head, offset)` onward |

#### **5.2 Reader invariants that must stay true**

| Reader method           | Must preserve                                                        |
| ----------------------- | -------------------------------------------------------------------- |
| `peekInt32LE()`         | does not consume bytes                                               |
| `readInt32LE()`         | consumes exactly 4 bytes                                             |
| `readUInt8()`           | consumes exactly 1 byte                                              |
| `readBytes(length)`     | consumes exactly `length` bytes, whether returning `Buffer` or iovec |
| `skip(length)`          | advances exactly `length` bytes                                      |
| `skipCString(maxBytes)` | consumes through the terminator, but never beyond the bounded region |

#### **5.3 Why `_bufferedBytes` matters**

`_drainIncoming()` uses `_bufferedBytes` to decide:

* whether at least 4 bytes exist for a header peek,
* whether a full framed message is buffered,
* whether socket pause/resume thresholds have been crossed.

If `_bufferedBytes` drifts from the actual unread byte count, decode behavior becomes unsafe.

#### **5.4 Pause/resume invariant**

| Condition                                             | Required behavior                         |
| ----------------------------------------------------- | ----------------------------------------- |
| `_bufferedBytes >= _inboundHighWaterMark`             | pause socket and set `_isPaused = true`   |
| `_bufferedBytes <= _inboundLowWaterMark` while paused | resume socket and set `_isPaused = false` |

This is not just performance tuning. It is part of the module’s memory-safety posture under inbound bursts.

---

### **6. Concurrency Model**

This file is not single-flight per connection. One `Connection` can carry multiple in-flight commands at once.

#### **6.1 What concurrency is actually supported**

| Level                                         | Current behavior          |
| --------------------------------------------- | ------------------------- |
| across pool connections                       | yes                       |
| multiple commands on one borrowed connection  | yes                       |
| multiple pending requests on one socket       | yes                       |
| request serialization per connection          | no                        |
| transaction/session pinning to one connection | no visible implementation |
| FIFO fairness in the wait queue               | no                        |

#### **6.2 What makes same-connection concurrency possible**

The connection stores one pending entry per request id, so overlapping commands on one socket are legal as long as:

* request ids stay distinct,
* the caller does not release the connection before all in-flight work settles.

#### **6.3 Caller-side invariant that is not enforced**

> **A borrowed connection must not be released while any of its caller-owned requests are still in flight.**

The pool does not track that. It only tracks that the connection object itself is currently borrowed or idle.

That means this is a caller bug:

```js picker
const conn = await pool.acquire();
const p = conn.command({ ping: 1, $db: 'admin' });
pool.release(conn); // too early
await p;
```

because the same connection can now be borrowed by another caller before the original command settles.

> **Warning**
> The pool tracks handle ownership, not command ownership.

---

### **7. Lifecycle Invariants Around Destroy**

`destroy()` is the one hard-stop operation in the file.

#### **7.1 Destroy invariants**

After the first successful call to `destroy(error)`:

| Field / structure | Required terminal condition                                |
| ----------------- | ---------------------------------------------------------- |
| `isDestroyed`     | `true`                                                     |
| `pendingRequests` | empty                                                      |
| `socket`          | `null`                                                     |
| `_chunks`         | empty                                                      |
| `_bufferedBytes`  | `0`                                                        |
| `_isDraining`     | `false`                                                    |
| `_isPaused`       | `false`                                                    |
| emitted events    | `'close'` emitted exactly once from the first destroy path |

#### **7.2 Why idempotence matters**

`destroy()` can be reached from:

* explicit caller teardown,
* socket `'error'`,
* socket `'close'`,
* socket `'timeout'`,
* handshake failure,
* protocol decode failure,
* eager materialization failure.

Without idempotence, one real network problem could cause multiple reject/close cascades.

---

### **8. Invariants the Caller Must Preserve**

These are not runtime-checked, but direct users of `ConnectionPool` must still follow them.

| Caller obligation                                    | Why it exists                                                |
| ---------------------------------------------------- | ------------------------------------------------------------ |
| release exactly once                                 | no duplicate-release guard exists                            |
| release only after all awaited work finishes         | pool does not track per-request ownership                    |
| never reuse a destroyed connection                   | `command()` rejects immediately once destroyed               |
| include `$db` on direct `conn.command(...)` calls    | the pool does not inject it                                  |
| use higher layers for sessions/transactions          | direct pool use does not inject `lsid` or transaction fields |
| treat `pool.options` as immutable after construction | future connection creation reads from it by reference        |
| do not assume `pool.connect()` prefilled `available` | warm-created connections are untracked in the current source |

---

### **9. Code Review Checklist by Change Type**

#### **9.1 If you touch `connect()`, `_createConnection()`, `acquire()`, `release()`, or `close()`**

Verify all of these:

* a new connection still becomes ready only after handshake/auth,
* tracked borrowed connections enter `inUse`,
* released live connections re-enter `available`,
* `closed` still blocks future `acquire()` calls,
* destroy/close still cannot leave tracked connections behind,
* warm-up semantics are either intentionally preserved or intentionally changed and documented.

#### **9.2 If you touch `command()`**

Verify:

* request ids are still unique in normal operation,
* explicit request ids still round-trip correctly,
* pending-map insertion still happens before reply resolution could occur,
* `lazyDocuments` semantics remain unchanged,
* pre-send destroyed-state rejection still works.

#### **9.3 If you touch `_onData()`, `_drainIncoming()`, or reader methods**

Verify:

* `_bufferedBytes` remains exact,
* `peek` does not consume,
* `read` and `skip` consume the right amount,
* pause/resume thresholds still work,
* decode failure still destroys the connection,
* eager materialization still happens only on non-lazy paths.

#### **9.4 If you touch `destroy()`**

Verify:

* it remains idempotent,
* all pending requests are rejected exactly once,
* buffered inbound data is dropped,
* socket is destroyed and nulled,
* `'close'` still fires once per connection lifetime.

---

### **10. Copy/Paste Invariant Helpers for Tests**

These helpers are useful for white-box regression tests.

```js picker
import assert from 'node:assert/strict';

export function assertPoolInvariants(pool) {
  assert.equal(typeof pool.closed, 'boolean');
  assert.ok(Array.isArray(pool.available));
  assert.ok(pool.inUse instanceof Set);
  assert.ok(Number.isInteger(pool.connectionId));
  assert.ok(pool.connectionId >= 0);

  for (const conn of pool.available) {
    assert.ok(conn, 'available contains null/undefined');
  }

  for (const conn of pool.inUse) {
    assert.ok(conn, 'inUse contains null/undefined');
  }
}

export function assertConnectionInvariants(conn) {
  assert.equal(typeof conn.isReady, 'boolean');
  assert.equal(typeof conn.isDestroyed, 'boolean');
  assert.ok(conn.pendingRequests instanceof Map);
  assert.ok(Number.isInteger(conn._bufferedBytes));
  assert.ok(conn._bufferedBytes >= 0);
  assert.ok(Array.isArray(conn._chunks));

  if (conn.isDestroyed) {
    assert.equal(conn.socket, null);
    assert.equal(conn.pendingRequests.size, 0);
  }
}
```

#### **What these helpers intentionally do not assert**

They do **not** assert:

* that `available` has no duplicates,
* that warm-created connections are tracked,
* that `isReady === false` after destroy,

because those are **not** true in the current implementation.

---

### **11. Red-Flag Changes**

These edits should trigger extra scrutiny because they touch cross-module invariants directly.

| Red flag                                                        | Why it is dangerous                                                                       |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| changing request-id selection logic in only one place           | pending-map and protocol header ids can diverge                                           |
| changing `readBytes()` return shape                             | `protocol.js` and cursor lazy BSON handling depend on `Buffer`/iovec semantics            |
| moving pending-map deletion earlier                             | materialization failures would no longer reject the still-tracked request through destroy |
| making `release()` smarter without defining ownership semantics | easy to create accidental double-borrow or ghost-idle states                              |
| changing when `lazyDocuments` is checked                        | cursor behavior depends on the current eager/lazy split                                   |
| resetting `isReady` on destroy without auditing callers         | some diagnostics may currently interpret it historically                                  |

> **Warning**
> The safest pool refactors are the ones that preserve invariants first and improve ergonomics second.

---

### **12. Final Takeaway**

The real contract of `pool.js` is not just its exported methods. It is the set of invariants that those methods preserve:

* tracked connections move between borrowed and idle state predictably,
* request ids and replies stay matched,
* unread-byte accounting stays exact,
* eager vs lazy reply handling stays intentional,
* and destroy remains the one reliable terminal boundary.

As long as those invariants stay intact, the higher layers above the pool can keep doing their job.



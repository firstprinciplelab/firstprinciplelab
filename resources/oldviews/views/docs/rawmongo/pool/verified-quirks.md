---
title:  Verified Quirks
description: CHAPTER 13 — Verified Quirks, Known Limitations, and Safe Refactor Boundaries
section: rawmongo-pool
docPath: rawmongo/pool/verified-quirks
category: Verified Quirks
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`pool.js` is small enough to understand completely, but the current source snapshot contains a handful of behaviors that are clearly part of the module’s real runtime contract and a smaller set of behaviors that should be treated as unstable implementation quirks. This chapter is a maintainer-facing issue register: it records what the code does today, separates pool-layer facts from adjacent-module bugs, and shows where fixes should land so the rest of RawMongo does not regress.

> **Note**
> This chapter does **not** invent a roadmap. It documents the current source and the safest patch boundaries implied by that source.

---

### **1. Confirmed Issue Register Inside `pool.js`**

These items are visible directly in the current `pool.js` implementation.

| Issue                                      | Current behavior                                                                                                                                      | Why it matters                                                                                                                                         | Status      |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| Warm-up tracking gap                       | `connect()` creates `minPoolSize` ready connections via `_createConnection()` and awaits them, but does not add them to `available` or `inUse`        | Startup can create real live connections that pool bookkeeping does not reflect, and `close()` only destroys tracked `available` / `inUse` connections | ✅ Confirmed |
| Pool-level event gap                       | Internal `Connection` objects emit `'error'` and `'close'`, but `ConnectionPool` itself does not forward those events in this file                    | `MongoClient.connect()` subscribes to pool `"error"` / `"close"` events that `pool.js` does not emit itself                                            | ✅ Confirmed |
| Polling wait queue                         | `acquire()` uses a `setInterval(..., 10)` poll and a 5-second timeout instead of an explicit FIFO waiter queue                                        | Saturation behavior is simple but coarse, and fairness is not queue-based                                                                              | ✅ Confirmed |
| Waiter cleanup gap                         | The successful waiter path clears the interval, but the timeout created for the same waiter is not explicitly cleared                                 | The promise still settles correctly, but timer lifecycle is untidy and there is no explicit waiter registry to cancel on pool shutdown                 | ✅ Confirmed |
| Timeout handler without configured timeout | `Connection.connect()` installs a socket `'timeout'` listener, but this file does not call `socket.setTimeout(...)`                                   | In this module alone, no automatic socket-timeout policy is actually activated                                                                         | ✅ Confirmed |
| Outbound backpressure stub                 | `command()` checks the boolean return from `socket.write(buffer)` but does not queue or await `'drain'`                                               | Outbound flow control relies entirely on Node’s socket buffering in the current source                                                                 | ✅ Confirmed |
| `isReady` is not a liveness flag           | `isReady` becomes `true` after handshake/auth succeeds, but `destroy()` does not reset it                                                             | The real terminal state check is `isDestroyed`, not `isReady`                                                                                          | ✅ Confirmed |
| Hidden connection tuning                   | `Connection` supports message-size and watermark knobs, but `_createConnection()` forwards only `id`, `host`, `port`, `tls`, `auth`, and `authSource` | Advanced `Connection` tuning is not actually configurable through `ConnectionPool` today                                                               | ✅ Confirmed |

> **Warning**
> The warm-up tracking gap is the most important pool-only quirk in the current source. It affects startup expectations, max-pool reasoning, and shutdown completeness.

---

### **2. Cross-Module Mismatches That Can Look Like Pool Bugs**

Several observable problems around `pool.js` are real, but they are not caused by the pool layer itself. They originate in `MongoClient`, `ClientSession`, `Collection`, `Cursor`, or `protocol.js`.

| Symptom                                                            | Actual source behavior                                                                                                                                                                          | Fix belongs in                                                            | Status                                                                                                               |                                 |             |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ----------- |
| Reply-correlation edge at request-id wrap                          | `Connection.command()` and `WireProtocol.encode()` both use `options.requestId                                                                                                                  |                                                                           | ...`; when the counter wraps to `0`, falsy handling can desynchronize the pending-map id from the outbound header id | `pool.js` **and** `protocol.js` | ✅ Confirmed |
| Nested `lsid` shape                                                | `ClientSession` stores `this.id = { id: UUID }`, then `MongoClient.executeCommand()` injects `finalCommand.lsid = { id: session.id }`, producing a nested shape                                 | `session.js` and `mongo_client.js`                                        | ⚠️ Source-visible mismatch                                                                                           |                                 |             |
| Commit failure does not trigger later abort in `withTransaction()` | `withTransaction()` aborts only while `inTransaction` is still true, but `commitTransaction()` clears `inTransaction` in `finally` even when commit fails                                       | `session.js`                                                              | ✅ Confirmed                                                                                                          |                                 |             |
| Best-effort cleanup after shutdown                                 | `endSession()` is fire-and-forget and swallows errors; cursor and change-stream close paths also use best-effort server cleanup                                                                 | `session.js`, `cursor.js`, `change_stream.js`, plus caller shutdown order | ✅ Confirmed                                                                                                          |                                 |             |
| Global ORM wiring persists after close                             | `MongoClient.connect()` globally wires `Model` and `Mongo`, but `MongoClient.close()` only closes the pool and does not unwind ORM globals                                                      | `mongo_client.js`, `model.js`, `mongo.js`                                 | ✅ Confirmed                                                                                                          |                                 |             |
| Session/transaction data disappears in helper APIs                 | Many `Collection` / `Db` / cursor helper methods merge `...options` into the command body or forward only a subset, so execution options do not reach `MongoClient.executeCommand()` separately | `collection.js`, `db.js`, `cursor.js`                                     | ✅ Confirmed                                                                                                          |                                 |             |
| Protocol implementation ambiguity                                  | `protocol.js` contains duplicate `decodeFromReader()`, `materializeCursorBatches()`, and `_materializeBatch()` definitions, and visible decode paths use inconsistent identifier constants      | `protocol.js` first, then pool/cursor regression coverage                 | ✅ Confirmed                                                                                                          |                                 |             |

> **Warning**
> The nested `lsid` issue is especially important to classify correctly. The pool only transmits the command it is given. The mismatch is introduced **before** the command reaches `conn.command(...)`.

---

### **3. Stable Enough to Rely On vs Unsafe to Rely On**

The current source is usable, but not every visible behavior should be treated as a dependable contract.

#### **Reasonably safe to rely on today**

| Behavior                                                            | Why it is stable enough in the current source                                                   |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `acquire()` returns a ready connection                              | New connections are not returned until socket connect, `hello`, and optional SCRAM auth succeed |
| Tracked idle reuse is LIFO                                          | `available.pop()` is the direct reuse path                                                      |
| `close()` destroys tracked `available` and `inUse` connections      | The method body does exactly that and clears both collections                                   |
| `lazyDocuments: true` suppresses eager cursor-batch materialization | `_drainIncoming()` checks `request.lazyDocuments` before materializing                          |
| Decode or materialization failure destroys the whole connection     | `_drainIncoming()` catches and routes failures into `destroy(e)`                                |

#### **Unsafe to rely on as a long-term contract**

| Behavior                                       | Why it should be treated as unstable                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `connect()` as a true prefill of the idle pool | Warm-created connections are not tracked in `available`                                          |
| Pool-level `"error"` / `"close"` emissions     | The pool class does not emit them in this file even though callers listen for them               |
| Explicit `requestId: 0` behavior               | Falsy handling in both pool and protocol code makes wraparound semantics unstable                |
| Duplicate protocol method ordering             | Runtime behavior depends on which duplicate class method definition appears last                 |
| Current helper-level session propagation gaps  | These are clearly implementation details of adjacent helper methods, not a clean public contract |
| Persistent ORM globals after `client.close()`  | This is observable, but should be treated as lifecycle debt, not as a supported design guarantee |

---

### **4. Do Not Patch the Wrong Layer**

A large part of maintaining `pool.js` safely is recognizing when the pool is **not** the right fix location.

| Problem you see                                                                    | Wrong patch                                                                      | Correct patch boundary                                                                                                         |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Session fields missing on `updateOne()`, `insertMany()`, or `count()` helper paths | Teach `Connection.command()` to inspect command bodies for ad-hoc session fields | Fix option propagation in `collection.js`, `db.js`, or `cursor.js` so `options.session` reaches `MongoClient.executeCommand()` |
| `lsid` shape looks wrong on the wire                                               | Change BSON/protocol code first                                                  | Fix `ClientSession.id` and/or the `MongoClient.executeCommand()` injection shape                                               |
| Cursor decode breaks on split buffers                                              | Force `pool.js` to coalesce everything eagerly                                   | Fix `protocol.js` and keep it aligned with `cursor.js` lazy/iovec handling                                                     |
| `Model` or `Mongo` still points at a closed client                                 | Teach `ConnectionPool.close()` to know about ORM globals                         | Fix lifecycle ownership in `mongo_client.js`, `model.js`, and `mongo.js`                                                       |
| Higher layers expect pool `"error"` / `"close"` events                             | Add logging in unrelated modules                                                 | Either forward events at the pool layer or stop subscribing to events the pool does not emit                                   |
| Startup pool size feels inconsistent                                               | Change caller assumptions only                                                   | Decide whether `ConnectionPool.connect()` should actually track warmed connections                                             |

> **Tip**
> The safest maintainer habit is this: when a bug seems “near the pool,” first ask whether the pool was actually given the right command, options, or lifecycle ownership in the first place.

---

### **5. Stabilization Order for Maintainers**

If the goal is to harden the current module family without breaking behavior elsewhere, the source suggests a safe order.

#### **Recommended order**

| Step | What to stabilize first                                                                         | Why this should come first                                                                    |
| ---- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 1    | Collapse `protocol.js` to one authoritative decode/materialization path                         | `pool.js` and `cursor.js` both depend on the live reader/materialization contract             |
| 2    | Fix explicit request-id `0` handling in both `Connection.command()` and `WireProtocol.encode()` | Reply correlation is a foundational correctness rule                                          |
| 3    | Decide the pool contract for warm-up tracking and pool-level event forwarding                   | `MongoClient.connect()` already assumes semantics here that the pool does not fully implement |
| 4    | Repair session shape and helper-level execution-option forwarding above the pool                | This is where logical command correctness actually lives                                      |
| 5    | Decide lifecycle policy for ORM globals and best-effort cleanup after close                     | These are application-facing lifecycle semantics, not wire-level mechanics                    |

#### **Why this order is safer than patching randomly**

Protocol cleanup first reduces ambiguity. Once the decode/materialization contract is single-path and explicit, request-id and pool bookkeeping changes are much easier to reason about. Only after those lower-level behaviors are stable is it safe to tighten session propagation, transaction behavior, or global ORM lifecycle rules.

---

### **6. Regression Gates After Each Class of Fix**

Earlier chapters already covered broader testing strategy. For these specific issue classes, the minimum regression coverage should stay aligned with the source.

| Change area                             | Minimum regression checks                                                                                   |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Protocol decode/materialization cleanup | raw `ping`, cursor initialization, `getMore`, split-buffer/iovec decode, non-lazy materialization           |
| Request-id handling                     | forced wraparound test, concurrent in-flight commands on one connection, pending-map correlation            |
| Warm-up/event semantics                 | `connect()`, `acquire()`, `release()`, `close()`, and client-side event-forwarding expectations             |
| Session/transaction shape               | first transactional command, commit/abort, `withTransaction()` failure cases, explicit session command path |
| Helper option propagation               | `insertMany`, update/delete helpers, atomic find-and-modify helpers, cursor `count()`, `killCursors` path   |
| ORM lifecycle behavior                  | connect → use `Model`/`Mongo` → close → reconnect flow, cache invalidation, stale client handling           |

> **Warning**
> A passing low-level `ping` is not enough to validate a refactor in this module family. The highest-risk regressions live in cursor laziness, helper option propagation, session shaping, and shutdown semantics.

---

### **7. Final Maintainer Summary**

The current `pool.js` source is usable and coherent, but it sits in the middle of a few real fault lines:

* a **pool-only** bookkeeping gap around warm-up and event forwarding,
* a **protocol contract** that is complicated by duplicate decoder/materializer definitions,
* and several **higher-layer shaping bugs or mismatches** that the pool merely transmits rather than creates.

The safest way to maintain this module is to preserve one core rule:

> **`pool.js` should stay responsible for connection readiness, borrow/release, socket I/O, decode handoff, and pending-request correlation — not for reconstructing command semantics that were already lost above it.**

That rule keeps patches small, testable, and aligned with the actual architecture in the source.



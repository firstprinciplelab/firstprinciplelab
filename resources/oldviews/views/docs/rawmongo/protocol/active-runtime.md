---
title: Active Runtime Path
description: CHAPTER 15 — Active Runtime Path vs Shadowed Helpers
section: rawmongo-protocol
docPath: rawmongo/protocol
category: Active Runtime Path
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter answers the most important maintenance question in the current `protocol.js` snapshot:

**Which implementation actually runs?**

That matters here more than in most modules, because `protocol.js` contains **duplicate class methods** for `decodeFromReader()`, `materializeCursorBatches()`, and `_materializeBatch()`. In practice, the file contains both an earlier, helper-rich implementation and a later, simpler override. The later class methods are the effective runtime path, even though the earlier ones are still present in the source. At the same time, the file comment still says the class is “Completely stateless,” while the constructor clearly initializes mutable instance state.

> **Warning**
> In this file, reading from the top down is not enough. For duplicated method names, the **last class definition wins**.

---

### **1. Runtime Precedence Map**

#### **1.1 What is duplicated**

| Surface                      | Earlier implementation     | Later implementation            | Effective at runtime |
| ---------------------------- | -------------------------- | ------------------------------- | -------------------- |
| `decodeFromReader()`         | helper-rich reader decode  | simplified bottom decode        | later version        |
| `materializeCursorBatches()` | in-place mutation variant  | reassignment variant            | later version        |
| `_materializeBatch()`        | earlier eager materializer | Buffer-headed fast-bail variant | later version        |

`encode()`, `nextRequestId()`, the constructor, file constants, `BufferReader`, `_assignSequence()`, `_readCStringIdentifier()`, `_ensureBsonBuffer()`, and `_coalesceIovecToScratch()` are not duplicated in the same way, but some of those helpers are no longer used by the active bottom path.

#### **1.2 Safe mental model**

Use this rule when reading or editing the file:

```text picker
single-definition code = stable source of behavior
duplicate method names = bottom-most definition is the live one
earlier helpers = still real code, but may now be bypassed
```

That rule is what explains why `protocol.js` simultaneously contains:

* a more robust decode/materialization strategy, and
* a narrower active runtime path.

---

### **2. The Parts of `protocol.js` That Are Not Shadowed**

These areas are defined once and therefore are easier to trust as direct source of truth.

#### **2.1 Constants and primitive infrastructure**

The file defines:

* `OP_MSG = 2013`
* `FLAG_CHECKSUM_PRESENT`
* `FLAG_MORE_TO_COME`
* `FLAG_EXHAUST_ALLOWED`
* `ID_FIRST_BATCH_BYTES`
* `ID_NEXT_BATCH_BYTES`
* the internal `BufferReader` helper

Those definitions are not shadowed later in the file.

#### **2.2 Constructor and request IDs**

The constructor initializes mutable instance state:

* `requestCounter`
* `_idScratch`
* `_slab`
* `_slabOffset`

and `nextRequestId()` increments the counter with a `0x7fffffff` mask. So the class is observably stateful even though the comment says otherwise.

#### **2.3 Encode path**

`encode()` has one effective implementation. It:

1. BSON-serializes the command into Section Kind `0`
2. optionally builds one Section Kind `1` sequence using `options.documents` and `options.identifier`
3. writes the 16-byte header
4. writes flags
5. writes section bytes into a final contiguous `Buffer`

This part of the file is not affected by the duplicate decode/materialization issue.

> **Note**
> The duplicate-method problem is primarily a **decode/materialization** problem, not an encode problem.

---

### **3. The Earlier Helper-Rich Path**

The earlier implementation is still present in the class and reveals the more complete design.

#### **3.1 Earlier `decodeFromReader()`**

The earlier reader-based decode path:

* validates message length and opcode
* decodes the body through `_ensureBsonBuffer(...)`
* reads Section Kind `1` identifiers through `_readCStringIdentifier(...)`
* stores document sequences as raw `Buffer` or iovec views
* uses `_assignSequence(...)` to attach them either immediately or later via `pendingSequences`
* returns `{ requestId, responseTo, flags, ...out }` at the end

The important detail here is not just correctness. It is **shape preservation**:

* contiguous BSON stays a `Buffer`
* split BSON is normalized only when deserialize actually needs a contiguous view
* sequence identifiers can be attached generically, not just as cursor batches

#### **3.2 Earlier helper machinery**

The earlier path relies on four important helpers:

| Helper                      | What it does                                                             |
| --------------------------- | ------------------------------------------------------------------------ |
| `_assignSequence()`         | attaches sequences to `body.cursor`, a dotted path, or a top-level field |
| `_readCStringIdentifier()`  | parses the CString and fast-matches `firstBatch` / `nextBatch`           |
| `_ensureBsonBuffer()`       | accepts either a `Buffer` or an iovec-like view before BSON deserialize  |
| `_coalesceIovecToScratch()` | coalesces iovec parts into a reusable scratch slab or an exact buffer    |

This helper set is a coherent design. It matches the pool’s reader behavior, where `readBytes(n)` may return either a contiguous `Buffer` or an iovec-like split view.

#### **3.3 Earlier eager materialization**

The earlier eager materializer also handles both forms of raw batch data:

* `Buffer` entries are deserialized directly
* iovec entries are coalesced through `_coalesceIovecToScratch(...)` and then deserialized

That is the eager-materialization behavior most consistent with the pool’s zero-copy reader.

> **Tip**
> When reading the file for intent, the earlier helper-rich path is often the clearest statement of what the transport layer was trying to support.

---

### **4. The Active Bottom Path**

The code that actually runs is the later override.

#### **4.1 Active `materializeCursorBatches()`**

The active bottom version:

* checks `msg.cursor`
* reassigns `cursor.firstBatch = this._materializeBatch(cursor.firstBatch)`
* reassigns `cursor.nextBatch = this._materializeBatch(cursor.nextBatch)`
* returns the same `msg` reference

The active bottom `_materializeBatch()` also behaves differently from the earlier design:

* it returns early if the batch is empty
* it returns early if `batch[0]` is not a `Buffer`
* it only deserializes `Buffer` entries
* it does not explicitly handle iovec entries

#### **4.2 Active `decodeFromReader()`**

The active bottom reader path still performs the same high-level job, but it is narrower:

* it reads the body BSON as `reader.readBytes(bsonSize)`
* it passes that value straight to `BSON.deserialize(...)`
* it parses Kind `1` identifiers inline, byte by byte
* it accumulates only `firstBatch` and `nextBatch`
* it attaches those arrays to `body.cursor` only at the end
* it then returns `{ requestId, responseTo, flags, ...outBody }`

That means the active bottom path no longer uses:

* `_ensureBsonBuffer(...)`
* `_readCStringIdentifier(...)`
* `_assignSequence(...)` for generic sequence placement
* the earlier iovec-aware eager materializer

#### **4.3 The active Section Kind `1` mismatch**

The most visible active-path inconsistency is this:

* the live top-of-file constants are `ID_FIRST_BATCH_BYTES` and `ID_NEXT_BATCH_BYTES`
* the active bottom reader compares against `ID_CURSOR_FIRST_BATCH` and `ID_CURSOR_NEXT_BATCH`
* those `ID_CURSOR_*` names are only commented out near the top of the file

That is not just a style issue. It means the active bottom Kind `1` decode path is internally inconsistent in this snapshot.

> **Warning**
> Encode-side Section Kind `1` support is clearly present. Active bottom **decode-side** Section Kind `1` handling should be treated as a source-snapshot caveat.

---

### **5. Side-by-Side Behavioral Differences**

#### **5.1 Decode/materialization differences**

| Concern                         | Earlier helper-rich path                           | Active bottom path                               |
| ------------------------------- | -------------------------------------------------- | ------------------------------------------------ |
| Body BSON normalization         | `_ensureBsonBuffer(...)` before deserialize        | direct `BSON.deserialize(reader.readBytes(...))` |
| Kind `1` identifier parsing     | `_readCStringIdentifier(...)`                      | inline byte matching                             |
| Cursor batch matching constants | `ID_FIRST_BATCH_BYTES` / `ID_NEXT_BATCH_BYTES`     | `ID_CURSOR_*` names                              |
| Generic sequence placement      | `_assignSequence(...)` supports dotted identifiers | only local `firstBatch` / `nextBatch` attachment |
| Eager batch iovec support       | yes                                                | no explicit support                              |
| Batch array handling            | mutate entries in place                            | reassign arrays, but still mutate entries        |

These are real behavioral differences, not just implementation-style differences.

#### **5.2 What still stays the same**

Despite the duplication, both paths still share these broad rules:

* only `OP_MSG` is supported
* frame-length validation exists
* unknown section kinds throw
* checksum trailers are skipped rather than verified
* raw decode returns a top-level object that shallow-spreads the body into header metadata

---

### **6. Why the Driver Still Mostly Works**

#### **6.1 `pool.js` uses one shared `WireProtocol` instance**

The connection layer creates one module-level `WireProtocol` instance and reuses it across command send/receive flow. It stores pending requests by `requestId`, tracks a `lazyDocuments` flag per request, and calls `protocol.decodeFromReader(this, msgLength)` on incoming frames. For non-lazy requests it then calls `protocol.materializeCursorBatches(msg)` before resolving the promise.

#### **6.2 The cursor layer compensates for eager-path narrowness**

`cursor.js` deliberately opts into `lazyDocuments: true` during `_initialize()` and `_getMore()`. Then `next()` deserializes one document at a time and explicitly supports both:

* `Buffer` documents
* iovec-like `{ __iovec: 1, parts, length }` documents through `_coalesceIovec(...)`

This is why large cursor reads remain healthier than the active eager materializer might suggest: the lazy cursor path does not rely on the active bottom `_materializeBatch()` to handle split views.

#### **6.3 The package root still treats `WireProtocol` as internal infrastructure**

RawMongo’s package-root `index.js` exports `MongoClient`, `Db`, `Collection`, `Admin`, ORM types, migration tools, and GridFS types, but it does not export `WireProtocol`. That matches the maintenance reality of this file: it is source-level infrastructure, not a promoted public entry point.

---

### **7. What to Preserve in a Cleanup**

A cleanup should not blindly restore the earlier code just because it is richer. It should preserve the contracts the rest of the stack already depends on.

#### **7.1 Must-preserve outcomes**

| Outcome                                                     | Why it matters                                    |
| ----------------------------------------------------------- | ------------------------------------------------- |
| `encode()` keeps current `OP_MSG` framing                   | used by all outgoing commands                     |
| `pool.js` can still decide eager vs lazy reply handling     | request-level behavior depends on `lazyDocuments` |
| cursor lazy iteration still accepts `Buffer` and iovec docs | large read paths depend on it                     |
| non-cursor command paths can still receive plain JS objects | compatibility with ordinary command callers       |

Those behaviors are visible across `protocol.js`, `pool.js`, and `cursor.js`, so any refactor needs to be tested across module boundaries, not just inside `protocol.js`.

#### **7.2 Cleanest refactor direction**

The safest maintenance direction is:

1. keep exactly **one** `decodeFromReader()`
2. keep exactly **one** `materializeCursorBatches()` and `_materializeBatch()`
3. restore body-view normalization for split BSON reads
4. use one consistent identifier-matching scheme for Kind `1`
5. decide explicitly whether eager materialization should support iovec views

That would make the file match the transport contract already exposed by `pool.js` much more closely.

> **Tip**
> The earlier helper-rich path is the better blueprint for iovec-aware decode, but the final refactor still needs to preserve the actual eager/lazy behavior expected by `pool.js` and `cursor.js`.

---

### **8. Chapter Summary**

`protocol.js` currently contains **two stories**:

* an earlier, helper-rich, iovec-aware decode/materialization design
* a later, narrower active runtime path that shadows part of that design

The runtime truth is:

* `encode()` is straightforward and single-defined
* the class is stateful despite its comment
* the live `decodeFromReader()` is the bottom one
* the live eager materializer is the bottom one
* the earlier helpers still exist, but the active bottom path no longer fully uses them
* `pool.js` and `cursor.js` are the reason the driver still behaves reasonably despite that split, especially on lazy cursor paths

That makes this file a classic maintenance hotspot: not because the protocol layer is conceptually unclear, but because **the source currently preserves both the intended implementation and the effective implementation in the same class body**.


---
title: Streaming Reader Contract
description: CHAPTER 14 — Streaming Reader Contract, Chunk-Queue Semantics, and Zero-Copy Boundaries
section: rawmongo-protocol
docPath: rawmongo/protocol
category: Streaming Reader Contract
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter focuses on the part of `protocol.js` that only makes full sense when read together with `pool.js`: the **reader-based decode path**. `WireProtocol.decodeFromReader()` is not a general parser for arbitrary streams. It expects a very specific destructive reader contract, and RawMongo’s `Connection` class is the concrete implementation of that contract over a chunk queue. This is where frame parsing, chunk boundaries, iovec-style split reads, backpressure, and lazy cursor behavior meet.  

> **Note**
> The transport path in `pool.js` is built around **one shared `WireProtocol` instance**, not one protocol object per request. That is the runtime context for everything in this chapter. 

---

### **1. Why This Chapter Matters**

`decode(buffer)` is easy to understand because it wraps a contiguous `Buffer` in the internal `BufferReader`. The real driver, however, does not normally concatenate every socket payload into one giant message buffer. Instead, `Connection` keeps a queue of incoming chunks and lets `WireProtocol.decodeFromReader()` walk that queue directly. That design is the foundation for RawMongo’s “zero-copy when possible, coalesce only when necessary” transport strategy.  

The key consequence is simple:

* **`decode(buffer)`** is the contiguous compatibility path.
* **`decodeFromReader()`** is the live socket path.
* The live path is only correct if the reader implementation satisfies the exact assumptions `protocol.js` makes.  

---

### **2. The `Connection` Chunk Queue**

#### **2.1 State held by the queue**

`Connection` stores inbound socket bytes in these fields:

| Field            | Purpose                                             | Meaning                                                   |
| ---------------- | --------------------------------------------------- | --------------------------------------------------------- |
| `_chunks`        | Incoming chunk queue                                | Array of received `Buffer` objects                        |
| `_chunkHead`     | Current chunk index                                 | Which chunk is currently being read                       |
| `_chunkOffset`   | Byte offset inside current chunk                    | Where the next read begins                                |
| `_bufferedBytes` | Total readable bytes from the current cursor onward | Used for framing and backpressure                         |
| `_headerScratch` | Temporary 4-byte buffer                             | Used only when a length header straddles chunk boundaries |

This design avoids `Buffer.concat(...)` on every inbound packet and lets the parser treat the connection itself as a destructive reader. 

#### **2.2 Queue normalization**

Before many reads, `Connection` calls `_normalizeReadState()`. That method:

* skips fully consumed chunks
* nulls out old chunk slots
* resets the queue when fully drained
* occasionally compacts the array when the head has advanced far enough

This is an important ownership detail: the queue is not just append-only. It actively drops references to already-consumed buffers so they can be garbage-collected sooner. That is part of the transport layer’s memory hygiene, not the protocol layer’s logic. 

---

### **3. The Reader Contract Expected by `decodeFromReader()`**

#### **3.1 Required methods**

The active reader-based protocol path expects the reader to provide:

| Method           | Meaning                                               | Destructive? |
| ---------------- | ----------------------------------------------------- | ------------ |
| `peekInt32LE()`  | Read a 32-bit little-endian integer without advancing | No           |
| `readInt32LE()`  | Read and consume a signed 32-bit integer              | Yes          |
| `readUInt32LE()` | Read and consume an unsigned 32-bit integer           | Yes          |
| `readUInt8()`    | Read and consume one byte                             | Yes          |
| `readBytes(n)`   | Return the next `n` bytes                             | Yes          |
| `skip(n)`        | Advance by `n` bytes without returning them           | Yes          |

That same contract is implemented twice in this codebase:

* by the internal `BufferReader` in `protocol.js`, for contiguous `Buffer` decode
* by `Connection` in `pool.js`, for live socket decode across the chunk queue  

#### **3.2 Why `peekInt32LE()` matters**

The framing path in `pool.js` peeks the next message length before deciding whether enough bytes are buffered to decode a full frame. The protocol path also uses peeks inside section parsing to inspect BSON sizes and section sizes before consuming them. So `peekInt32LE()` is not optional in practice. A reader that consumes on peek would immediately desynchronize the frame parser.  

---

### **4. How `Connection` Implements Each Reader Primitive**

#### **4.1 `peekInt32LE()`**

`Connection._peekInt32LE()` has two cases:

* **fast path:** the 4-byte integer is fully contained in the current chunk, so it reads directly from that chunk
* **boundary path:** the 4-byte integer straddles chunks, so it copies exactly 4 bytes into `_headerScratch` and reads from that scratch buffer

This is a narrow but important optimization: message-length peeks do not force full-frame coalescing. Only the 4-byte header word is copied when it crosses a boundary. 

#### **4.2 `readInt32LE()` and `readUInt32LE()`**

`readInt32LE()` simply delegates to `_peekInt32LE()` and then consumes 4 bytes. `readUInt32LE()` converts the signed read into unsigned form with `>>> 0`. That means the reader’s integer semantics are intentionally minimal: the protocol layer gets little-endian integers without needing to know anything about the chunk queue itself. 

#### **4.3 `readUInt8()`**

The byte reader operates directly on the current chunk and advances `_chunkOffset` by one. When that consumes the last byte of the current chunk, the slot is nulled and the head advances. That makes single-byte section-kind and CString parsing cheap when the current chunk already contains the needed bytes. 

#### **4.4 `readBytes(length)`**

This is the most important reader method in the whole stack.

##### **Contiguous case**

If the requested byte range fits entirely within the current chunk, `_readBytes(length)` returns a `Buffer.subarray(...)` view. That is the true zero-copy path. No coalescing happens. 

##### **Split-across-chunks case**

If the requested range spans chunks, `_readBytes(length)` returns an object shaped like:

```js picker
{ __iovec: 1, parts, length }
```

where `parts` is an array of `Buffer.subarray(...)` slices covering the requested range. The reader still advances by the full length, but it does **not** eagerly allocate one combined `Buffer`. 

##### **Why that matters**

This is the exact boundary where “zero-copy transport” stops being a trivial story. A caller receiving `readBytes(n)` cannot blindly assume it got a contiguous `Buffer`. On the live path, it may have received an iovec-like split view instead. 

#### **4.5 `skip(length)`**

`skip(length)` delegates to `_consumeBytes(length)`, which advances the queue cursor and drops fully consumed chunk references. The protocol layer uses this for checksum trailers and for section-size fields it has already peeked.  

---

### **5. How `_drainIncoming()` Uses the Reader Contract**

#### **5.1 Frame admission**

`_drainIncoming()` only attempts decode when:

1. at least 4 bytes are buffered
2. the peeked `msgLength` is sane
3. at least `msgLength` bytes are currently buffered

That means framing happens *before* `decodeFromReader()` runs. The protocol layer receives a reader positioned at the start of a complete message, plus `msgLength` as `expectedLength`. This is why the protocol path can detect header/frame mismatches. 

#### **5.2 Decode and request matching**

Once a full frame is present, the connection does:

```js picker
const msg = protocol.decodeFromReader(this, msgLength);
const request = this.pendingRequests.get(msg.responseTo);
```

So the protocol layer owns binary interpretation, but the connection layer owns:

* request correlation by `responseTo`
* whether the decoded message should be eagerly materialized
* whether the promise is resolved or rejected 

#### **5.3 Eager vs lazy boundary**

`Connection.command()` stores a `lazyDocuments` boolean with each pending request. `_drainIncoming()` then branches like this:

* if `lazyDocuments` is **false**, call `protocol.materializeCursorBatches(msg)`
* if `lazyDocuments` is **true**, leave cursor batches raw

This is the critical ownership split between `pool.js` and `cursor.js`. The protocol layer provides the decode and materialization helpers, but the connection layer decides whether to invoke eager materialization for a given request.  

---

### **6. The Zero-Copy Boundary Matrix**

#### **6.1 What stays zero-copy**

| Situation                              | What the reader returns                    | Immediate cost             |
| -------------------------------------- | ------------------------------------------ | -------------------------- |
| Message length header inside one chunk | direct chunk read                          | no allocation              |
| Section body inside one chunk          | `Buffer.subarray(...)`                     | no coalescing              |
| Sequence document inside one chunk     | `Buffer.subarray(...)`                     | no coalescing              |
| Full decode via `decode(buffer)`       | `Buffer.subarray(...)` from `BufferReader` | contiguous by construction |

#### **6.2 What becomes split-view / iovec**

| Situation                             | Reader return shape                 | Who must handle it                                                                 |
| ------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------- |
| Body BSON spans chunks on live decode | `{ __iovec: 1, parts, length }`     | active protocol path should normalize it, but the current bottom override does not |
| Sequence BSON doc spans chunks        | `{ __iovec: 1, parts, length }`     | eager path or lazy cursor path must coalesce before BSON deserialize               |
| Lazy cursor doc spans chunks          | iovec-like value in the batch array | `cursor.next()` handles it with `_coalesceIovec()`                                 |

This is the core transport truth for `protocol.js`: the queue reader is zero-copy-friendly, but consumers of `readBytes(n)` must still be prepared for **split views** on the live path.  

---

### **7. Where the Current Source Snapshot Is Strong**

#### **7.1 Pool-side framing and backpressure are explicit**

`Connection` maintains:

* `_maxMessageSizeBytes`
* `_maxMessagesPerTick`
* `_inboundHighWaterMark`
* `_inboundLowWaterMark`

and uses them to:

* reject suspicious frame lengths
* limit how many messages are processed per drain cycle
* pause the socket when inbound buffering grows too large
* resume once buffered bytes drop below the low watermark

So the **transport control loop** around `decodeFromReader()` is intentionally defensive and not delegated to the protocol file itself.  

#### **7.2 Cursor lazy parsing is explicitly iovec-aware**

`cursor.next()` checks both:

* `Buffer.isBuffer(doc)`
* `doc && doc.__iovec === 1`

and uses `_coalesceIovec(doc)` before `BSON.deserialize(...)` for split views. That makes the lazy cursor consumption path robust even when reply batches span chunk boundaries. `cursor.js` also allocates its own `_bsonSlab` scratch space for these coalesces, so it does not depend on the protocol instance’s slab.  

---

### **8. Where the Current Source Snapshot Is Fragile**

#### **8.1 The earlier helper-rich reader path knew about iovecs**

Earlier in `protocol.js`, the class still contains:

* `_ensureBsonBuffer(view)`
* `_coalesceIovecToScratch(iovec)`
* `_readCStringIdentifier(reader, maxBytes)`
* an earlier `materializeCursorBatches()` / `_materializeBatch()` pair that handled both `Buffer` and iovec-backed batch entries

That earlier path is more consistent with `pool.js` returning iovec-like values from `_readBytes(length)`.  

#### **8.2 The active bottom override is narrower**

The active bottom `materializeCursorBatches()` / `_materializeBatch()` pair now bails fast when the first batch element is not a `Buffer`, and the active bottom `decodeFromReader()` directly uses `reader.readBytes(bsonSize)` for the body before `BSON.deserialize(...)`. That is weaker than the earlier helper-based path for split-view inputs.  

#### **8.3 Section Kind `1` still has the documented constant mismatch**

At the top of the file, the live byte constants are `ID_FIRST_BATCH_BYTES` and `ID_NEXT_BATCH_BYTES`, while the active bottom `decodeFromReader()` compares against `ID_CURSOR_FIRST_BATCH` and `ID_CURSOR_NEXT_BATCH`, which appear only as commented-out declarations. So the live streaming reader path remains especially fragile around active Section Kind `1` decoding in this snapshot.  

> **Warning**
> The queue reader in `pool.js` is internally coherent. The main fragility is the **interaction** between that reader and the later shadowing overrides in `protocol.js`.

---

### **9. Safe Mental Model for Maintainers**

#### **9.1 Think in three layers**

```text
socket chunks
   ↓
Connection reader contract
   ↓
WireProtocol.decodeFromReader()
   ↓
raw message object with possible raw/iovec batch docs
   ↓
either eager materialization in pool.js
or lazy per-doc parsing in cursor.js
```

This model avoids the most common maintenance mistake: assuming the protocol file alone determines final document shape. It does not. The chunk queue, the reader contract, the protocol decode path, the pool’s eager/lazy decision, and the cursor’s lazy coalescing all participate.  

#### **9.2 Safe custom-reader rule**

If you implement a replacement reader for `decodeFromReader()`, make sure all of the following are true:

| Rule                                                                                                                 | Why                                                               |
| -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `peekInt32LE()` never consumes bytes                                                                                 | framing depends on it                                             |
| `readBytes(n)` returns exactly `n` bytes worth of data                                                               | BSON size accounting depends on exact boundaries                  |
| split reads are either returned as contiguous `Buffer`s or the protocol path is restored to iovec-safe normalization | otherwise body deserialization may fail on live split-view inputs |
| `skip(n)` advances precisely `n` bytes                                                                               | checksum and section-size logic depend on it                      |

---

### **10. Practical Guidance for Future Cleanup**

#### **10.1 Best cleanup target**

The cleanest long-term design is:

* keep the pool’s chunk queue and reader contract
* keep zero-copy `Buffer.subarray(...)` reads for contiguous ranges
* keep iovec-style split reads for cross-chunk ranges
* restore **one** authoritative protocol decode path that always normalizes body BSON safely and handles sequence identifiers consistently

That would make the transport and protocol layers tell the same story again. The ingredients already exist in the file; they are just split between an earlier helper-rich implementation and a later shadowing override.  

#### **10.2 Test cases that matter most**

| Test                                                                 | Why                                           |
| -------------------------------------------------------------------- | --------------------------------------------- |
| Section Kind `0` body BSON split across two chunks                   | proves body-view normalization is correct     |
| cursor batch document split across chunks with `lazyDocuments: true` | proves cursor lazy path remains healthy       |
| eager non-cursor batch materialization with iovec-backed docs        | proves pool + protocol eager path are aligned |
| message-length peek split across chunks                              | proves `_headerScratch` path still works      |

---

### **11. Chapter Summary**

The real runtime story of `protocol.js` is not “parse one buffer.” It is:

* `pool.js` keeps a **chunk queue**
* `Connection` exposes that queue as a **destructive reader**
* `WireProtocol.decodeFromReader()` parses from that reader
* contiguous reads stay zero-copy as `Buffer.subarray(...)`
* split reads become **iovec-like views**
* `pool.js` decides whether to eagerly materialize cursor batches
* `cursor.js` is the final iovec-aware fallback for lazy per-document BSON parsing   

That means the most important design boundary for this module is not just **encode vs decode**. It is **contiguous bytes vs split-view bytes**. Understanding that boundary is the key to correctly maintaining `protocol.js`, correctly testing it, and correctly deciding whether a bug belongs in `protocol.js`, `pool.js`, or `cursor.js`.



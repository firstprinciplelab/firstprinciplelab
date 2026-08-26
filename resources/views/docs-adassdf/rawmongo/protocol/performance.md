---
title: Performance Characteristics
description: CHAPTER 5 — Performance Characteristics and Optimization Guidance
section: rawmongo-protocol
docPath: rawmongo/protocol
category: Performance Characteristics
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter describes the performance profile that the code actually shows. It does **not** invent benchmark numbers, throughput claims, or hidden optimizations. The goal is to explain where `WireProtocol` allocates, where it avoids copies, where it defers work, and which adjacent RawMongo modules determine whether replies stay lazy or are eagerly materialized.   

> **Note**
> `protocol.js` contains duplicate method definitions. As covered in earlier chapters, the **last class definitions win** at runtime. That matters here because the file contains both a richer helper-based path and a later, simpler active path. Performance guidance in this chapter follows the **effective bottom-of-file behavior**, while also calling out the earlier helper path when it explains the intended optimization strategy.  

---

### **1. Performance Model at a Glance**

#### **1.1 Hot-path summary**

| Path                             | Main work                                                         | Allocation profile                                                      | Best fit                            |
| -------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------- |
| `nextRequestId()`                | Integer increment + bitmask                                       | No meaningful allocation                                                | Every request                       |
| `encode()` body-only             | BSON serialize command + build final frame                        | One BSON body buffer + one final frame buffer                           | Small/typical commands              |
| `encode()` with Section Kind `1` | BSON serialize each document + build sequence + build final frame | Per-document BSON buffers + one section buffer + one final frame buffer | Insert-style batched writes         |
| `decodeFromReader()`             | Parse header, scan sections, deserialize body, keep sequences raw | Minimal on contiguous reads; more complex when chunk boundaries appear  | Streaming socket path               |
| `decode(buffer)`                 | BufferReader decode + eager cursor batch materialization          | Similar to decode + extra eager deserialization                         | Tests and compatibility paths       |
| `materializeCursorBatches()`     | Deserialize each batch entry                                      | One JS object per BSON document                                         | Non-lazy command callers            |
| `cursor.next()` lazy path        | Deserialize one document at a time                                | One JS object per consumed doc                                          | Large result sets / streaming reads |

#### **1.2 Practical performance story**

`WireProtocol` is optimized around three ideas:

1. **Serialize once, then frame once** for outgoing messages.
2. **Read from a zero-copy chunk queue** on the inbound path whenever possible.
3. **Keep cursor batches lazy** until a higher layer decides to materialize them.   

That design is why the protocol layer matters even though it is not a package-root export. It is the place where RawMongo either preserves bytes as bytes or turns them into JavaScript objects immediately.

---

### **2. Encode Path Characteristics**

#### **2.1 Body-only commands**

For a body-only message, `encode()` does three meaningful pieces of work:

1. `BSON.serialize(command)`
2. allocate the final message `Buffer`
3. copy the serialized body into the final frame

It also writes the 16-byte standard header, a 4-byte flags field, and a 1-byte Section Kind `0` marker. The code intentionally skips checksum generation to reduce overhead.  

##### **What this means**

* Body-only commands are straightforward and predictable.
* There is still one full BSON serialization pass and one copy into the final wire buffer.
* The protocol layer does not attempt scatter/gather output; it builds one contiguous frame.

#### **2.2 Sequence-bearing commands**

When `options.documents` and `options.identifier` are present, `encode()` becomes more allocation-heavy:

* each document is serialized with `BSON.serialize(doc)`
* the serialized docs are collected in `docsBuffers`
* a dedicated Section Kind `1` buffer is allocated
* those docs are copied into the Section Kind `1` buffer
* the Section Kind `1` buffer is then copied into the final message buffer  

##### **Transient memory implication**

For a large `insertMany()`-style operation, the code can temporarily hold:

* the original input documents
* `docsBuffers`
* `section1Buffer`
* the final wire frame

That is efficient from a protocol-shaping standpoint, but it is **not** a constant-memory encode path.

> **Warning**
> `Collection.insertMany()` uses this Section Kind `1` path by passing `documents: preparedDocs` and `identifier: "documents"`, while `bulkWrite()` loops over operations one by one instead of collapsing them into one protocol batch. For large homogeneous inserts, `insertMany()` is the protocol-efficient path in this codebase. 

#### **2.3 Fixed outbound overhead**

The fixed framing overhead for each encoded message is small and deterministic:

* 16-byte standard header
* 4-byte flags field
* 1-byte section kind before the body
* optional Section Kind `1` wrapper bytes

This overhead is negligible for large documents and more noticeable for very small commands such as `ping`, `hello`, or simple metadata operations. 

---

### **3. Decode Path Characteristics**

#### **3.1 The intended fast path**

RawMongo’s pool layer is built to let `WireProtocol.decodeFromReader()` consume bytes directly from a chunk queue without concatenating every incoming packet:

* `_chunks`, `_chunkHead`, `_chunkOffset`, and `_bufferedBytes` track inbound data
* `_peekInt32LE()` reads the common-case header directly from the current chunk
* only a 4-byte scratch copy is used when the length header straddles chunk boundaries
* `_readBytes(length)` returns a `Buffer.subarray(...)` when the requested range is contiguous
* if the requested range spans chunks, `_readBytes(length)` returns an iovec-like `{ __iovec: 1, parts, length }` view instead of eagerly concatenating bytes 

That is the core zero-copy performance story in the transport layer.

#### **3.2 Where deserialization actually happens**

The effective reader-based decode path:

* fully deserializes the Section Kind `0` body
* keeps Section Kind `1` documents as raw `Buffer`/iovec views
* leaves the choice between eager and lazy cursor-batch parsing to the connection layer and cursor layer  

This separation is important:

* command metadata becomes usable immediately
* cursor payloads can remain raw until needed
* non-cursor APIs can still preserve historical “plain object” behavior by explicitly materializing batches after decode

#### **3.3 `decode(buffer)` vs `decodeFromReader()`**

`decode(buffer)` is the simpler path:

* it wraps the input in `BufferReader`
* it decodes from one contiguous `Buffer`
* it then eagerly calls `materializeCursorBatches(msg)` before returning 

That makes `decode(buffer)` a good compatibility/test path, but not the most streaming-efficient path for live sockets.

##### **Rule of thumb**

* Use **`decodeFromReader()`** in transport code.
* Use **`decode(buffer)`** when you already have a complete contiguous frame and want predictable test behavior.

---

### **4. Eager vs Lazy BSON Work**

#### **4.1 Non-cursor command paths**

In `pool.js`, the pending request metadata stores `lazyDocuments`, and `_drainIncoming()` decides whether to call `protocol.materializeCursorBatches(msg)` after decoding. If `lazyDocuments` is false, the pool eagerly turns batch entries into JS objects before resolving the request.  

##### **Result**

Ordinary driver callers can keep receiving already-materialized objects without knowing anything about raw BSON buffers.

#### **4.2 Cursor paths**

`cursor.js` deliberately forces `lazyDocuments: true` for the initial command and `getMore()`. Then `next()` deserializes only the one document it is about to return. If the raw entry is an iovec-like value, the cursor coalesces it into a contiguous buffer first. Once a batch is exhausted, the cursor replaces it with `[]` to help garbage collection. 

##### **Result**

Large scans and change-stream-style flows avoid the worst “deserialize an entire batch right now” burst.

#### **4.3 Tradeoff matrix**

| Strategy                     | CPU timing                                           | Peak memory                 | Latency to first doc           | Best for                                   |
| ---------------------------- | ---------------------------------------------------- | --------------------------- | ------------------------------ | ------------------------------------------ |
| Eager materialization        | Higher upfront                                       | Higher per batch            | Good for already-small replies | Non-cursor command APIs                    |
| Lazy cursor parsing          | Spread over iteration                                | Lower immediate parse burst | Very good                      | Large scans, streaming reads, long cursors |
| `toArray()` on a lazy cursor | Spread parse work, but still accumulates all results | Potentially very high       | Good initially, costly overall | Small/medium result sets only              |

> **Tip**
> `for await...of` is the most memory-predictable public read pattern in this codebase because it keeps both transport decoding and BSON conversion incremental. `toArray()` is simpler, but it intentionally trades memory for convenience. 

---

### **5. Memory, Copies, and GC Behavior**

#### **5.1 Reusable scratch state inside `WireProtocol`**

The constructor allocates:

* `requestCounter`
* `_idScratch`
* `_slab`
* `_slabOffset` 

The earlier helper-based path shows the intended optimization story:

* `_readCStringIdentifier()` grows and reuses `_idScratch`
* `_coalesceIovecToScratch()` reuses `_slab` for smaller merges and allocates exact-sized buffers for larger merges above `256 * 1024` bytes
* the default slab target is `64 * 1024` bytes 

#### **5.2 Snapshot caveat: some scratch optimizations are bypassed by the effective bottom overrides**

In this source snapshot, the later `decodeFromReader()` and `materializeCursorBatches()` definitions override the earlier helper-rich versions. That means the hot public path no longer uses `_readCStringIdentifier()` or the iovec-aware eager materializer, even though those helpers still exist in the file.  

##### **Practical implication**

* the file still contains a clear optimization design
* the effective runtime path does **not** fully benefit from all of it
* `cursor.js` compensates for this on the lazy path because it has its own iovec coalescing slab

#### **5.3 Inbound retention behavior**

Because the pool uses zero-copy subarrays and iovec views, raw BSON payloads can retain references to underlying chunk buffers until they are either:

* materialized into JS objects, or
* dropped after iteration progresses

This is usually a good trade: it avoids unnecessary copies. But it also means very large cursor batches can keep inbound chunk memory alive longer if the caller consumes them slowly. The cursor’s `batch = []` reset after exhaustion is an explicit GC aid.  

---

### **6. Integration-Level Tuning Guidance**

#### **6.1 Reuse the protocol instance**

RawMongo already does this correctly in `pool.js` with a module-level `const protocol = new WireProtocol();`. Reuse preserves request ID continuity and avoids repeated scratch allocation. 

#### **6.2 Prefer `insertMany()` over `bulkWrite()` for pure insert throughput**

When the workload is “many inserts, same collection,” `insertMany()` is the more protocol-efficient path because it uses one command body plus one document sequence. `bulkWrite()` in this codebase loops through operations sequentially instead of collapsing them into a single protocol batch. 

##### **Recommendation**

For very large insert workloads, chunk your own arrays into reasonable `insertMany()` batches instead of sending one enormous batch or routing everything through `bulkWrite()`.

#### **6.3 Prefer lazy cursor iteration for large reads**

Good:

```js picker
for await (const doc of collection.find(filter).batchSize(500)) {
  // process one doc at a time
}
```

Less memory-friendly:

```js picker
const docs = await collection.find(filter).toArray();
```

The first form lets RawMongo keep BSON parsing incremental. The second eventually materializes the whole result set in memory. 

#### **6.4 Tune `batchSize` intentionally**

`cursor.js` defaults `getMore` to `batchSize: this.options.batchSize || 1000`. Larger batches reduce round trips but increase:

* raw-buffer retention time
* eager materialization burst cost
* GC pressure when the consumer eventually accumulates results 

##### **Heuristic**

* **Smaller batch size** for low-memory or latency-sensitive streaming consumers
* **Larger batch size** for throughput-oriented scans when memory headroom is acceptable

#### **6.5 Know where transport tuning actually lives**

The connection layer exposes meaningful internal knobs:

* `_maxMessageSizeBytes`
* `_maxMessagesPerTick`
* `_inboundHighWaterMark`
* `_inboundLowWaterMark`

These limit burst processing, cap framing size, and apply inbound backpressure by pausing the socket when buffering falls behind. 

However, the shown `MongoClient.connect()` path forwards only the higher-level pool sizing and TLS/auth inputs to `ConnectionPool`; it does **not** expose those lower-level framing/backpressure knobs directly. 

#### **6.6 Outbound backpressure is only partially addressed**

`Connection.command()` writes the encoded buffer with `socket.write(buffer)`. If the write does not flush, the code only leaves a comment that more complex drain logic could be implemented for very high throughput. There is no fully developed outbound queueing strategy in the shown code. 

> **Warning**
> For sustained write-heavy workloads, inbound parsing is more explicitly protected than outbound buffering in this snapshot.

---

### **7. Snapshot-Specific Caveats That Affect Performance**

#### **7.1 Duplicate methods change the effective cost model**

The file contains two different decode/materialization strategies:

* an earlier helper-rich path that supports `_ensureBsonBuffer()`, `_readCStringIdentifier()`, generic sequence assignment, and iovec-aware eager materialization
* a later active path that is simpler and cheaper in some cases, but also less capable in others  

#### **7.2 Current Section Kind `1` caveat**

The active bottom `decodeFromReader()` references `ID_CURSOR_FIRST_BATCH` / `ID_CURSOR_NEXT_BATCH`, while the file’s live byte constants are `ID_FIRST_BATCH_BYTES` / `ID_NEXT_BATCH_BYTES` and the `ID_CURSOR_*` variants are commented out. This is not just a correctness caveat; it also means you should not treat the active bottom Section Kind `1` path as a stable performance baseline in this snapshot.  

#### **7.3 Why the lazy cursor path is still important**

Even with the caveat above, `cursor.js` still performs its own lazy `Buffer`/iovec-to-object conversion per document. That makes the cursor layer the most resilient large-read path in the current codebase. 

---

### **8. Recommended Operating Patterns**

| Goal                                 | Recommended pattern                    | Why                                  |
| ------------------------------------ | -------------------------------------- | ------------------------------------ |
| Lowest complexity for protocol tests | `decode(buffer)` on contiguous frames  | Avoids streaming-reader ambiguity    |
| Lowest peak memory for large reads   | `for await...of` with lazy cursor docs | Per-document deserialize             |
| Better insert batching               | `insertMany()` with manual chunking    | One protocol sequence per batch      |
| Better fairness under inbound bursts | Keep `_maxMessagesPerTick` bounded     | Prevent event-loop hogging           |
| Safer long-lived streams             | Moderate `batchSize`                   | Less retained raw-buffer memory      |
| High write volume                    | Watch socket backpressure externally   | Outbound drain logic is only stubbed |

---

### **9. Chapter Summary**

`WireProtocol` is fast when used the way RawMongo’s stack expects:

* one reused protocol instance
* streaming decode through the pool’s zero-copy reader
* lazy cursor materialization for large result sets
* explicit eager materialization only for non-cursor compatibility paths

The biggest performance wins in the code are not “magic optimizations.” They are ordinary but effective choices:

* avoid concatenating every inbound packet
* defer BSON work for cursor batches
* reuse scratch buffers where the active path allows it
* cap burst processing per tick
* pause inbound reads when buffering gets too large  

The biggest performance risks are also clear:

* oversized insert batches can create large transient buffers during encode
* `toArray()` can erase the benefits of lazy decode
* outbound backpressure handling is not fully implemented
* duplicate bottom-of-file overrides change which optimizations actually run in this source snapshot   



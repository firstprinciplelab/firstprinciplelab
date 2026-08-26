---
title: State, Mutation, and Lifecycle Semantics
description: CHAPTER 11 — State, Mutation, and Lifecycle Semantics
section: rawmongo-protocol
docPath: rawmongo/protocol
category: State, Mutation, and Lifecycle Semantics
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]
---


*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter explains **who owns what** when `WireProtocol` is used in the real RawMongo stack: which objects are newly allocated, which ones are mutated in place, which bytes stay lazy, and when surrounding modules release or discard them. This matters because `protocol.js` is low-level infrastructure, the class is **stateful**, and some of its most important behaviors are intentionally **destructive** or **in-place**.

> **Warning**
> `WireProtocol.decodeFromReader()` consumes the supplied reader destructively. It is not a peek-only parser.

> **Warning**
> `materializeCursorBatches(msg)` mutates `msg` in place and returns the **same message reference**, not a cloned copy and not `this`.

---

### **1. Ownership Snapshot**

#### **1.1 Method-level ownership table**

| API / path                                 | Allocates new objects?                                   | Mutates inputs?                         | Mutates protocol instance?                                   | Returns                         |
| ------------------------------------------ | -------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------ | ------------------------------- |
| `new WireProtocol()`                       | Yes                                                      | No                                      | Initializes instance state                                   | New `WireProtocol`              |
| `nextRequestId()`                          | No meaningful allocation                                 | No                                      | Yes, updates `requestCounter`                                | `number`                        |
| `encode(command, options)`                 | Yes, BSON buffers and final frame buffer                 | No                                      | Sometimes, if auto-generating request ID                     | New `Buffer`                    |
| `decodeFromReader(reader, expectedLength)` | Yes, deserialized body object and batch arrays as needed | Yes, consumes `reader`                  | No intentional instance-state mutation in active bottom path | New top-level reply object      |
| `decode(buffer)`                           | Yes, internal `BufferReader` plus reply object           | No input mutation                       | No intentional instance-state mutation                       | New top-level reply object      |
| `materializeCursorBatches(msg)`            | Only BSON result objects for materialized docs           | Yes, mutates `msg.cursor.*Batch` arrays | No                                                           | Same `msg` reference            |
| `_materializeBatch(batch)`                 | BSON result objects                                      | Yes, mutates `batch[i]` entries         | No                                                           | Same array reference            |
| `_coalesceIovecToScratch(iovec)`           | Sometimes                                                | No public input mutation                | Yes, updates `_slab` / `_slabOffset`                         | `Buffer` view or exact `Buffer` |

#### **1.2 Practical meaning**

The protocol layer has **three different ownership styles**:

1. **Pure output allocation** on `encode()`
2. **Destructive stream consumption** on `decodeFromReader()`
3. **In-place object mutation** on `materializeCursorBatches()`

That combination is deliberate. It avoids unnecessary copies in the hot path, but it also means callers need to know whether they still want raw batches or already-materialized documents.

---

### **2. `WireProtocol` Instance State**

#### **2.1 The class is stateful**

Despite the file comment calling it “Completely stateless,” the constructor initializes mutable fields:

| Field            |            Initial value | How it changes                                                                               |
| ---------------- | -----------------------: | -------------------------------------------------------------------------------------------- |
| `requestCounter` |                      `0` | Incremented by `nextRequestId()` and by `encode()` when `requestId` is not supplied truthily |
| `_idScratch`     | `Buffer.allocUnsafe(64)` | Can grow in `_readCStringIdentifier()`                                                       |
| `_slab`          |                   `null` | Allocated and reused by `_coalesceIovecToScratch()`                                          |
| `_slabOffset`    |                      `0` | Advanced as scratch slab slices are handed out                                               |

#### **2.2 Why that state exists**

The state is there for two reasons:

* **request correlation**, via `requestCounter`
* **allocation reuse**, via `_idScratch` and `_slab`

This is not “business state,” but it is real mutable runtime state.

#### **2.3 Request ID lifecycle**

`nextRequestId()` does:

```js picker
return (this.requestCounter = (this.requestCounter + 1) & 0x7fffffff);
```

That means:

* the first generated ID is `1`
* the counter wraps through a 31-bit mask
* after `2147483647`, the next value becomes `0`

> **Warning**
> `encode()` uses `options.requestId || this.nextRequestId()`. An explicit `requestId: 0` is treated as “not provided” and gets replaced with an auto-generated value.

---

### **3. Encode-Side Mutation Rules**

#### **3.1 `encode()` does not mutate the command**

`encode(command, options)` serializes the given command and optional `documents`, but it does not write back into either input object.

##### **What it allocates**

* a BSON buffer for the body
* one BSON buffer per document in `options.documents`
* an optional Section Kind `1` buffer
* the final wire frame buffer

##### **What it does not change**

* `command`
* `options`
* `options.documents`
* any document inside `options.documents`

#### **3.2 Example: command input remains untouched**

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const cmd = { ping: 1, $db: 'admin' };
const docs = [{ name: 'Ada' }];

const before = JSON.stringify({ cmd, docs });

protocol.encode(cmd, {
  identifier: 'documents',
  documents: docs,
  requestId: 7
});

const after = JSON.stringify({ cmd, docs });

console.log(before === after); // true
```

#### **3.3 Adjacent-layer mutation still happens elsewhere**

The fact that `encode()` is input-pure does **not** mean the whole stack is input-pure.

##### **Important adjacent example**

`Collection.insertMany()` mutates user documents by adding `_id` when missing:

```js picker
if (doc._id === undefined || doc._id === null) {
  doc._id = new ObjectId();
}
```

Then it passes those already-mutated documents into the protocol layer as `options.documents`.

> **Note**
> If your inserted documents gain `_id`, that happened in `collection.js`, not in `protocol.js`.

---

### **4. Decode-Side Ownership Rules**

#### **4.1 `decodeFromReader()` consumes bytes**

The reader contract is intentionally destructive:

* `readInt32LE()`, `readUInt32LE()`, `readUInt8()`, and `readBytes(n)` consume bytes
* `skip(n)` advances the cursor
* the returned message does not retain a stable link back to the reader

That makes `decodeFromReader()` appropriate for a connection-owned chunk queue, not for repeatable parsing of the same stream window.

#### **4.2 `decode()` is non-destructive to the input `Buffer`**

`decode(buffer)` wraps the input in an internal `BufferReader`, so the original `Buffer` is not modified. But the returned message can still be mutated immediately afterward, because `decode()` calls `materializeCursorBatches(msg)` before returning.

#### **4.3 Top-level return object is new, but nested semantics vary**

The returned value from both decode paths is a new top-level object shaped like:

```js picker
{
  requestId,
  responseTo,
  flags,
  ...body
}
```

##### **That means**

* the wrapper object is new
* the `body` fields are shallow-spread into that wrapper
* nested structures like `cursor` become part of the returned message object
* later in-place batch materialization mutates those nested arrays

#### **4.4 Header/body collision rule**

Because the body is shallow-spread **after** the header metadata, a body field named `requestId`, `responseTo`, or `flags` overwrites the header-derived value in the returned object.

> **Warning**
> If you need trusted header metadata, capture it before additional transformation or change the shape to `{ header, body }` in your own fork.

---

### **5. In-Place Batch Materialization**

#### **5.1 What `materializeCursorBatches()` actually does**

The active bottom implementation:

```js picker
if (Array.isArray(cursor.firstBatch)) cursor.firstBatch = this._materializeBatch(cursor.firstBatch);
if (Array.isArray(cursor.nextBatch)) cursor.nextBatch = this._materializeBatch(cursor.nextBatch);
return msg;
```

That means:

* the same `msg` object is returned
* the same batch arrays are mutated
* the method is **not** chainable on the protocol instance

#### **5.2 What `_materializeBatch()` actually does**

The active bottom version:

* returns the array unchanged when it is empty
* returns the array unchanged when `batch[0]` is **not** a `Buffer`
* otherwise loops through the array and replaces `Buffer` entries with `BSON.deserialize(v)`

##### **Implication**

This is not a fully generic raw-view materializer.

| Batch shape                              | Result                                                      |
| ---------------------------------------- | ----------------------------------------------------------- |
| `[]`                                     | unchanged                                                   |
| `Buffer[]`                               | becomes `Object[]`                                          |
| `Object[]`                               | unchanged                                                   |
| array whose first item is not a `Buffer` | unchanged, even if later entries are `Buffer` or iovec-like |
| iovec-backed entries                     | not handled by the active bottom eager path                 |

#### **5.3 Example: in-place mutation is observable**

```js picker
import BSON from '#bson';
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const msg = {
  cursor: {
    firstBatch: [BSON.serialize({ _id: 1, name: 'Ada' })]
  }
};

const out = protocol.materializeCursorBatches(msg);

console.log(out === msg); // true
console.log(msg.cursor.firstBatch[0].name); // 'Ada'
```

> **Warning**
> If another part of your code still expects raw `Buffer` entries, do not call `materializeCursorBatches(msg)` on that shared message object.

#### **5.4 Safe copy pattern when you need both raw and materialized views**

```js picker
const raw = protocol.decodeFromReader(reader, msgLength);

const copy = {
  ...raw,
  cursor: raw.cursor && {
    ...raw.cursor,
    firstBatch: Array.isArray(raw.cursor.firstBatch) ? raw.cursor.firstBatch.slice() : raw.cursor.firstBatch,
    nextBatch: Array.isArray(raw.cursor.nextBatch) ? raw.cursor.nextBatch.slice() : raw.cursor.nextBatch
  }
};

protocol.materializeCursorBatches(copy);

// raw keeps raw batches
// copy gets eager objects where the active materializer supports them
```

This works because the array references are copied before in-place materialization happens.

---

### **6. Sequence and Body Attachment Semantics**

#### **6.1 Batches are attached only if a body exists by the end**

The active bottom `decodeFromReader()` keeps `firstBatch` and `nextBatch` in local variables, then attaches them only here:

```js picker
if (body && (firstBatch || nextBatch)) {
  if (!body.cursor) body.cursor = {};
  if (firstBatch) body.cursor.firstBatch = firstBatch;
  if (nextBatch) body.cursor.nextBatch = nextBatch;
}
```

##### **Meaning**

* sequences parsed **before** the body are preserved and later attached if a body appears
* sequences parsed **after** the body are also attached
* but if no body exists at all by the end of parsing, those local batch arrays are not attached to the returned object

#### **6.2 Multiple bodies are not explicitly rejected**

The active bottom path simply assigns:

```js picker
body = BSON.deserialize(bsonBuffer);
```

every time it sees Section Kind `0`.

##### **Meaning**

There is no explicit guard against multiple body sections. The last parsed body would replace the earlier `body` variable.

#### **6.3 Multiple cursor-batch sequences accumulate**

The active bottom path uses:

```js picker
target = nextBatch || (nextBatch = []);
target = firstBatch || (firstBatch = []);
```

So multiple sequences classified into the same target array are appended into the existing array, not overwritten.

> **Note**
> This describes the active bottom method body as written. In the current source snapshot, the same Kind `1` path also has the already-documented identifier-constant mismatch, so treat all active Kind `1` decode behavior with care.

---

### **7. Internal Scratch Buffers and Temporary Views**

#### **7.1 `_idScratch` ownership**

`_readCStringIdentifier()` uses `_idScratch` as a reusable temporary buffer while reading sequence identifiers.

##### **Behavior**

* starts with length `64`
* grows when needed
* stores bytes temporarily
* decodes a UTF-8 identifier only when it is not one of the common fast-path names

This scratch buffer is internal-only. No stable public API exposes it.

#### **7.2 `_slab` ownership**

`_coalesceIovecToScratch()` may return:

* an exact newly allocated `Buffer` when the iovec is large
* or a `subarray(...)` view into a reusable internal slab for smaller merges

##### **Why this exists**

It is designed for **immediate** `BSON.deserialize(...)` use, not for persistent user-held storage.

> **Warning**
> Scratch-backed coalesced buffers are internal ephemeral helpers. Do not design external code around their long-term identity or lifetime.

#### **7.3 Cursor has its own separate scratch slab**

`cursor.js` duplicates the same basic idea for lazy BSON parsing:

* `_bsonSlab`
* `_bsonSlabOffset`
* `_coalesceIovec(iovec)`

That means cursor lazy parsing does **not** depend on the protocol instance’s scratch slab.

---

### **8. Connection and Pool Lifecycle Around the Protocol Layer**

#### **8.1 Request ownership while a command is in flight**

`Connection.command()`:

1. chooses a request ID
2. encodes the message
3. stores `{ resolve, reject, lazyDocuments }` in `pendingRequests`
4. writes the frame to the socket

At that moment:

* the connection owns the transport state
* the pending request entry owns the completion callbacks
* the caller owns only the returned promise

#### **8.2 Pending request removal timing is deliberate**

In `_drainIncoming()`, the request is deleted **after** successful decode and optional materialization:

```js picker
if (!request.lazyDocuments) protocol.materializeCursorBatches(msg);
this.pendingRequests.delete(msg.responseTo);
```

##### **Why this matters**

If eager materialization throws, the request is still present in `pendingRequests`, and `destroy(error)` will reject it as part of full connection teardown.

> **Tip**
> This is a subtle but important ownership rule: decode and eager batch materialization are treated as part of the in-flight request lifecycle, not as post-processing after ownership has already been released.

#### **8.3 Connection teardown is aggressive and cleanup-oriented**

`destroy(error)`:

* marks the connection destroyed
* rejects every pending request
* clears `pendingRequests`
* clears buffered inbound chunks
* resets chunk cursor state
* destroys the socket
* emits `close`

That means raw unread bytes and pending promises are not retained after destruction.

#### **8.4 Pool release happens in `finally`**

`MongoClient.executeCommand()` does:

```js picker
const conn = await this.s.pool.acquire();
try {
  return await conn.command(finalCommand, options);
} finally {
  this.s.pool.release(conn);
}
```

##### **Meaning**

Connection ownership is returned to the pool whether the command:

* succeeds
* fails with a server reply
* fails during protocol decode
* fails because the connection was destroyed

---

### **9. Cursor Lifecycle Around Raw Batches**

#### **9.1 Lazy-document ownership contract**

For cursors:

* `_initialize()` and `_getMore()` force `lazyDocuments: true`
* the pool skips eager `protocol.materializeCursorBatches(msg)`
* `cursor.next()` owns the BSON conversion of one document at a time

This is a cross-module contract, not a protocol-only feature.

#### **9.2 Batch release behavior**

When `next()` consumes the last document in the current batch, it does:

```js picker
this.batch = [];
this._batchIndex = 0;
```

##### **Why**

This helps garbage collection on large result sets by dropping references to the fully consumed batch array.

#### **9.3 `close()` vs local reset**

`close()`:

* marks the cursor closed
* sends `killCursors` if the cursor ID is non-zero
* ignores kill errors

`rewind()`:

* resets local cursor state
* does not perform a kill before resetting
* returns `this`

That distinction belongs to `cursor.js`, but it matters because it determines when raw batch data can still be retained by a live server cursor.

---

### **10. Edge-Case Matrix**

| Situation                                    | Code path                           | Ownership / mutation effect                                        |
| -------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------ |
| `requestId` omitted                          | `encode()` / `Connection.command()` | Protocol instance counter advances                                 |
| `requestId: 0` supplied                      | `encode()` / `Connection.command()` | Value is not preserved; auto-generated ID is used                  |
| `decode(buffer)` used                        | `decode()`                          | Returned message may already have materialized cursor batches      |
| `decodeFromReader()` used directly           | `decodeFromReader()`                | Returned message keeps raw batches unless caller materializes them |
| `materializeCursorBatches(msg)` called twice | active bottom materializer          | Second call is mostly a no-op once arrays are already objects      |
| Batch starts with non-`Buffer`               | active bottom `_materializeBatch()` | Whole batch is returned unchanged                                  |
| Message has cursor batches but no body       | active bottom `decodeFromReader()`  | Batches are not attached to the final returned object              |
| Connection decode or materialization throws  | `_drainIncoming()`                  | Connection is destroyed; all pending requests are rejected         |
| Insert documents receive `_id` values        | `Collection.insertMany()`           | User documents are mutated before protocol encode                  |
| Cursor finishes a batch                      | `cursor.next()`                     | Batch reference is cleared to help GC                              |

---

### **11. Recommended Usage Boundaries**

#### **11.1 Use direct protocol mutation intentionally**

Good use cases:

* tests where you want to prove in-place batch materialization
* connection-layer code that intentionally chooses eager vs lazy behavior
* protocol diagnostics where destructive reader consumption is expected

#### **11.2 Avoid accidental shared-state bugs**

Avoid these patterns:

* sharing one decoded message object across code that disagrees on raw vs materialized batches
* assuming `decode()` preserves raw cursor batches
* depending on `requestId: 0` as an explicit stable override
* treating internal scratch buffers as long-lived public data

#### **11.3 Best practice**

If you need:

* **immutable decode output**, clone before materialization
* **low-memory large reads**, keep cursor paths lazy
* **simple object replies**, let the pool eagerly materialize non-cursor batches

---

### **12. Chapter Summary**

`WireProtocol` is not just a serializer/parser. It is a small stateful runtime object with very specific ownership rules:

* `encode()` allocates new wire buffers and leaves inputs untouched
* `decodeFromReader()` consumes the reader destructively
* `decode()` preserves the input `Buffer` but eagerly materializes cursor batches before returning
* `materializeCursorBatches(msg)` mutates the same message object in place
* `Connection` keeps pending request ownership until decode and optional materialization succeed
* `destroy()` aggressively rejects pending work and frees buffered inbound state
* `cursor.js` owns the lazy per-document BSON conversion path and explicitly clears consumed batches

Those lifecycle and mutation rules are the difference between using `protocol.js` safely as infrastructure and accidentally treating it like an immutable high-level API.



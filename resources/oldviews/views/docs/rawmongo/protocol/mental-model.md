---
title: Protocols
description: CHAPTER 1 — Overview, Scope, Mental Model, and Quick Start
section: rawmongo-protocol
docPath: rawmongo/protocol
category: RawMongo Protocol
sourceFile: src/rawmongo/core/protocol.js
# tags: [rawmongo, protocol, op-msg, wire-protocol]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **Table of Contents**

| Chapter | Title                                                 |
| ------- | ----------------------------------------------------- |
| 1       | Overview, scope, mental model, and quick start        |
| 2       | Exhaustive API reference                              |
| 3       | Configuration, flags, and decode/encode behavior      |
| 4       | Recipes and integration patterns                      |
| 5       | Performance characteristics and optimization guidance |
| 6       | Troubleshooting and debugging matrix                  |
| 7       | Security, compatibility, FAQ, and reference appendix  |

---

### **1. Introduction**

`protocol.js` is RawMongo’s low-level **wire-format codec** for MongoDB **`OP_MSG`** messages. Its job is narrow and foundational: turn JavaScript command documents into raw binary frames for the socket, then turn framed replies back into JavaScript objects or lazy cursor-batch payloads. In the current codebase, this module sits in the **core/infrastructure layer**, directly underneath the connection pool, and above the raw socket read/write path. It is not re-exported from RawMongo’s top-level `src/rawmongo/index.js`, so it should be treated as a **source-level internal module**, not a primary application-facing API.   

A practical way to think about `WireProtocol` is this: `MongoClient`, `Db`, `Collection`, and `Cursor` express *what* MongoDB operation should happen; `WireProtocol` expresses *how that operation is serialized onto the wire* and *how the reply is parsed back*. RawMongo’s `Connection` in `pool.js` owns the socket and request/response lifecycle, but `WireProtocol` owns the message bytes.  

> **Note**
> The file comment says the handler is “Completely stateless,” but the actual class is **not** stateless. Each instance keeps mutable `requestCounter`, `_idScratch`, `_slab`, and `_slabOffset` fields. This documentation follows the executable code, not the comment. 

---

### **2. Export & Stability Snapshot**

#### **2.1 Top-level export table**

| Export         | Type  | Purpose                                     | Stable?                                                                         |
| -------------- | ----- | ------------------------------------------- | ------------------------------------------------------------------------------- |
| `WireProtocol` | Class | Encodes and decodes MongoDB `OP_MSG` frames | ⚠️ Internal/source-level export; **not** re-exported by `src/rawmongo/index.js` |

`protocol.js` has **one** public export from the file itself: `WireProtocol`. There is **no default export**. RawMongo’s package entry exports driver, ORM, migration, and GridFS surfaces, but not `WireProtocol`.  

#### **2.2 Public API vs internal machinery**

##### **Public API**

`WireProtocol` exposes these user-callable methods from the file:

* `constructor()`
* `nextRequestId()`
* `encode(command, options?)`
* `decodeFromReader(reader, expectedLength?)`
* `decode(buffer)`
* `materializeCursorBatches(msg)`

These are callable because they are class methods. That said, only the class export itself is public at file scope; RawMongo’s main package surface does not advertise this module.  

##### **Important internal machinery**

The file also contains important helpers that explain the public behavior:

| Symbol                      | Kind            | Why it exists                                            | Stable? |
| --------------------------- | --------------- | -------------------------------------------------------- | ------- |
| `BufferReader`              | Internal class  | Supports `decode(buffer)` compatibility path             | No      |
| `isIovec()`                 | Internal helper | Detects chunk-spanning zero-copy views                   | No      |
| `_materializeBatch()`       | Internal method | Eagerly BSON-deserializes cursor batch entries           | No      |
| `_assignSequence()`         | Internal method | Earlier sequence-assignment helper still present in file | No      |
| `_readCStringIdentifier()`  | Internal method | Earlier CString identifier parser still present in file  | No      |
| `_ensureBsonBuffer()`       | Internal method | Earlier iovec-to-Buffer helper still present in file     | No      |
| `_coalesceIovecToScratch()` | Internal method | Earlier reusable scratch coalescer                       | No      |

##### **Not part of the stable API**

Module constants such as `OP_MSG`, `FLAG_*`, `ID_*`, slab sizes, and all underscore-prefixed helpers should be treated as implementation details. The file also contains **shadowed duplicate method definitions**, which is a strong signal that direct external dependence on internals would be fragile. 

---

### **3. What Problem This Module Solves**

Without `protocol.js`, RawMongo’s connection layer would need to manually build MongoDB message headers, flags, sections, BSON payload boundaries, and response parsing logic in multiple places. `WireProtocol` centralizes that work into one reusable codec:

* It writes a standard 16-byte MongoDB message header.
* It serializes the body command as BSON section kind `0`.
* It can append an optional document sequence as section kind `1`.
* It parses framed replies back into `{ requestId, responseTo, flags, ...body }`.
* It optionally materializes cursor batch arrays from raw `Buffer` payloads into JavaScript objects. 

This separation matters because the rest of RawMongo’s core stack is layered around it:

* `pool.js` uses one `WireProtocol` instance to assign request IDs, encode outgoing commands, decode incoming frames, and eagerly materialize cursor batches for non-lazy paths. 
* `cursor.js` deliberately opts into `lazyDocuments: true`, receives raw batch entries, and BSON-deserializes those entries only when `next()` actually consumes them. 

That division lets RawMongo keep ordinary command paths simple while preserving a lazy, lower-allocation path for cursor iteration.  

---

### **4. When to Use It vs Not Use It**

#### **4.1 Use `WireProtocol` when…**

| Scenario                                              | Why this module fits                                                            |
| ----------------------------------------------------- | ------------------------------------------------------------------------------- |
| You are extending RawMongo’s socket/connection layer  | This is the module `pool.js` already relies on for frame serialization/parsing  |
| You need to test exact `OP_MSG` bytes                 | `encode()` gives you a raw `Buffer`; `decode()` can round-trip body-only frames |
| You are debugging request/response correlation        | The class owns request IDs and exposes parsed `responseTo` values               |
| You are experimenting with lazy cursor batch handling | The reader-based path is where raw batch payloads enter the system              |

#### **4.2 Do not use `WireProtocol` when…**

| Scenario                                       | Use this instead                              |
| ---------------------------------------------- | --------------------------------------------- |
| Application CRUD, queries, indexes, commands   | `MongoClient`, `Db`, `Collection`, `Cursor`   |
| Model or ORM-style document workflows          | `Model`, `Mongo`, `QueryBuilder`, `Validator` |
| Authentication, handshake, or socket lifecycle | `pool.js` and `auth.js`                       |
| Non-`OP_MSG` wire protocol work                | Not supported by this file                    |

`WireProtocol` only supports **`OP_MSG` (`2013`)**. The active decode path throws if the opcode is anything else. That makes it the right tool for RawMongo’s modern command path, but the wrong tool if you need legacy MongoDB opcodes or a general-purpose protocol stack. 

---

### **5. Mental Model**

#### **5.1 High-level lifecycle**

A `WireProtocol` instance is meant to be **reused**. It accumulates request IDs and keeps reusable scratch buffers to reduce per-message allocations. RawMongo’s pool layer follows exactly that pattern by creating one shared instance and using it across all connection activity.  

##### **Lifecycle in plain English**

1. A caller asks for a request ID.
2. `encode()` turns a command into an `OP_MSG` buffer.
3. The socket writes that buffer.
4. The connection layer frames incoming bytes.
5. `decodeFromReader()` parses the next complete message.
6. For ordinary command paths, the pool may eagerly materialize cursor batches.
7. For cursor paths, raw batch entries stay lazy until `cursor.next()` consumes them.  

#### **5.2 ASCII flow diagram**

```text picker
JS command document
        |
        v
WireProtocol.encode()
        |
        v
raw OP_MSG Buffer
        |
        v
Connection.socket.write(...)
        |
        v
incoming socket chunks
        |
        v
Connection reader contract
(peek/read/skip/readBytes)
        |
        v
WireProtocol.decodeFromReader()
        |
        +------------------------------+
        |                              |
        v                              v
plain command reply            cursor reply with firstBatch/nextBatch
        |                              |
        |                      lazy Buffer[] / iovec-like views
        |                              |
        v                              v
pool.js resolves request        pool.js eager materialize OR
                                cursor.js lazy per-document BSON parse
```

#### **5.3 State held by each instance**

| Field            | Purpose                           | Notes                                                           |
| ---------------- | --------------------------------- | --------------------------------------------------------------- |
| `requestCounter` | Incrementing request ID source    | Wrapped with `& 0x7fffffff`                                     |
| `_idScratch`     | Reusable identifier scratch space | Used by the earlier CString reader helper still present in file |
| `_slab`          | Reusable scratch buffer           | Used by earlier iovec coalescing helper still present in file   |
| `_slabOffset`    | Current offset into `_slab`       | Mutable per instance                                            |

There is no `close()`, `reset()`, or explicit cleanup method on `WireProtocol`. Its lifecycle is ordinary JavaScript object lifetime. 

#### **5.4 Integration points**

| Adjacent module | How it integrates                                                                                                           |
| --------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `pool.js`       | Instantiates one `WireProtocol`, uses `nextRequestId()`, `encode()`, `decodeFromReader()`, and `materializeCursorBatches()` |
| `cursor.js`     | Sets `lazyDocuments: true` and lazily BSON-deserializes batch entries from `firstBatch`/`nextBatch`                         |
| `index.js`      | Does **not** re-export `WireProtocol`                                                                                       |
| `#bson`         | External dependency used for BSON `serialize()` / `deserialize()`                                                           |

   

#### **5.5 Reader contract**

`decodeFromReader()` is not tied to a Node stream object. It expects any object that provides this minimal interface:

| Required method  | Purpose                                   |
| ---------------- | ----------------------------------------- |
| `peekInt32LE()`  | Peek upcoming message or BSON length      |
| `readInt32LE()`  | Consume signed 32-bit little-endian int   |
| `readUInt32LE()` | Consume unsigned 32-bit little-endian int |
| `readUInt8()`    | Consume one byte                          |
| `readBytes(n)`   | Consume `n` bytes                         |
| `skip(n)`        | Advance without reading                   |

In RawMongo, `Connection` in `pool.js` implements that contract directly over its chunk queue.  

---

### **6. Source-Truth Implementation Notes**

> **Warning**
> `protocol.js` contains repeated definitions of `decodeFromReader`, `materializeCursorBatches`, and `_materializeBatch`. In JavaScript class bodies, the **later definitions win**. This documentation describes the **effective bottom-of-file definitions**, not the earlier shadowed ones. 

That matters because the earlier, shadowed methods are more featureful: they include generic section-identifier assignment and iovec-aware eager materialization. Those earlier helpers still exist on the class, but they are no longer on the main execution path used by the active bottom-of-file overrides. 

> **Warning**
> The active bottom `decodeFromReader()` currently references `ID_CURSOR_FIRST_BATCH` and `ID_CURSOR_NEXT_BATCH`, but the file only defines `ID_FIRST_BATCH_BYTES` and `ID_NEXT_BATCH_BYTES`; the `ID_CURSOR_*` names are commented out. Based on the active method body, Section Kind `1` decoding should be treated as a current implementation issue in this source snapshot. 

#### **6.1 Effective scope of the active implementation**

✅ **Confirmed**

* Outgoing encode path supports only `OP_MSG`.
* Encode can include a kind `0` body and an optional kind `1` document sequence.
* Decode parses standard header fields, flags, and section kinds `0` and `1`.
* `decode(buffer)` exists for compatibility/test-style buffer decoding and eagerly materializes cursor batches.
* Reader-based decode is the path used by the connection pool.  

⚠️ **Needs special care in this snapshot**

* The file comment calling the class “Completely stateless” is not accurate.
* The duplicate method definitions mean you must read the file from the bottom up for `decodeFromReader()` and `materializeCursorBatches()`.
* Kind `1` decode behavior should not be documented as fully working without noting the active identifier-name issue above. 

---

### **7. Quick Start**

#### **7.1 Import path**

Because RawMongo’s package entry does not re-export `WireProtocol`, import it from the module file path, not from `src/rawmongo/index.js`.  

```js picker
import { WireProtocol } from '#rawmongo';
```

#### **7.2 Minimal body-only round trip**

This is the safest quick start because it exercises only section kind `0`, which the active implementation clearly supports.

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 7 }
);

const msg = protocol.decode(wire);

console.log(msg.requestId);  // 7
console.log(msg.responseTo); // 0
console.log(msg.flags);      // 0
console.log(msg.ping);       // 1
console.log(msg.$db);        // 'admin'
```

What this demonstrates:

* `encode()` writes a full `OP_MSG` frame.
* `decode()` uses the internal `BufferReader`.
* The decoded return shape is the header metadata plus the BSON body fields merged into one object. 

#### **7.3 Encode a command with a document sequence**

This matches how bulk-like operations use section kind `1`.

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { insert: 'users', ordered: true, $db: 'app' },
  {
    requestId: 8,
    identifier: 'documents',
    documents: [
      { name: 'Ada' },
      { name: 'Grace' }
    ]
  }
);

// `wire` is ready to send over a socket.
console.log(wire.length);
```

> **Note**
> In this source snapshot, this example is safe as an **encode** example. Do not present it as a fully reliable encode+decode round trip without first addressing the active Section Kind `1` decode issue described above. 

#### **7.4 How RawMongo actually uses it**

This simplified pattern mirrors `Connection.command()` plus the pool’s incoming decode path.

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

// outgoing
const requestId = protocol.nextRequestId();
const wire = protocol.encode({ hello: 1, $db: 'admin' }, { requestId });

// ... socket.write(wire)

// incoming
// connection reader must implement:
// peekInt32LE, readInt32LE, readUInt32LE, readUInt8, readBytes, skip
const msg = protocol.decodeFromReader(reader, framedMessageLength);

// optionally materialize cursor batches on non-lazy paths
protocol.materializeCursorBatches(msg);
```

In the real stack, `pool.js` does the eager materialization step only when the caller did **not** request `lazyDocuments`, and `cursor.js` then lazily BSON-deserializes batch entries during iteration when `lazyDocuments: true` is enabled.  

---

### **8. Runtime Assumptions**

`protocol.js` is best understood as **Node/server-side infrastructure**. The file uses `Buffer` directly and depends on RawMongo’s `#bson` resolver. In RawMongo itself, it is consumed from the `net`/`tls`-based connection pool, not from browser-facing code. It can be reused in tests or other Buffer-capable environments, but the codebase does not present it as a browser-safe surface.  

---

### **9. Chapter Summary**

`Protocol` is RawMongo’s `OP_MSG` codec: narrow, important, and intentionally close to the socket layer. Use it when you are working on RawMongo’s transport internals, protocol tests, or low-level diagnostics. Do not use it as an application abstraction when `MongoClient`, `Db`, `Collection`, `Cursor`, `Model`, or `QueryBuilder` already give you the right surface. The critical source-truth details for this module are that it is **stateful**, **not re-exported from the package root**, and in this snapshot its **effective active decode path is shaped by bottom-of-file duplicate overrides**, including a current Section Kind `1` naming issue that should be documented, not hidden.   




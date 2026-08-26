---
title: Final Reference Compendium
description: CHAPTER 20 — Final Reference Compendium and Maintainer Quick Sheets
section: rawmongo-protocol
docPath: rawmongo/protocol
category: Final Reference Compendium
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is the compact final reference for `protocol.js`. It gathers the operational facts, source-level contracts, known caveats, and maintainer decision points from the full documentation set into one place. It is intended for quick review before editing, testing, or debugging RawMongo’s wire protocol layer.

> **Note**
> This chapter does not introduce new API. It summarizes the confirmed behavior and maintenance boundaries of the current source snapshot.

---

### **1. Module Identity**

| Item                   | Value                                        |
| ---------------------- | -------------------------------------------- |
| File                   | `src/rawmongo/core/protocol.js`              |
| Layer                  | Core infrastructure / wire protocol          |
| Primary class          | `WireProtocol`                               |
| Primary job            | Encode and decode MongoDB `OP_MSG` frames    |
| Package-root export    | Not exported from RawMongo’s root `index.js` |
| Runtime style          | Node/server-side, `Buffer`-based             |
| Main consumer          | `pool.js` / `Connection`                     |
| Adjacent lazy consumer | `cursor.js`                                  |
| BSON dependency        | `#bson`                                      |

`WireProtocol` is best treated as a **source-level infrastructure module**, not as an application-facing driver API.

---

### **2. One-Screen API Reference**

#### **2.1 Export table**

| Export         | Type  | Purpose                             | Stable?                     |
| -------------- | ----- | ----------------------------------- | --------------------------- |
| `WireProtocol` | Class | Encodes and decodes `OP_MSG` frames | ⚠️ Source-level export only |

#### **2.2 Method quick sheet**

| Method                | Signature                                  | Returns                | Mutates                      |
| --------------------- | ------------------------------------------ | ---------------------- | ---------------------------- |
| Constructor           | `new WireProtocol()`                       | `WireProtocol`         | Initializes instance state   |
| Request ID            | `nextRequestId()`                          | `number`               | `requestCounter`             |
| Encode                | `encode(command, options = {})`            | `Buffer`               | May advance `requestCounter` |
| Reader decode         | `decodeFromReader(reader, expectedLength)` | decoded message object | Consumes reader              |
| Buffer decode         | `decode(buffer)`                           | decoded message object | Does not mutate input buffer |
| Batch materialization | `materializeCursorBatches(msg)`            | same `msg` reference   | Mutates `msg.cursor.*Batch`  |

#### **2.3 Internal helpers**

| Helper                      | Purpose                                           | Public API? |
| --------------------------- | ------------------------------------------------- | ----------- |
| `BufferReader`              | Contiguous-buffer reader used by `decode(buffer)` | No          |
| `_assignSequence()`         | Generic sequence attachment helper                | No          |
| `_readCStringIdentifier()`  | CString identifier parser                         | No          |
| `_ensureBsonBuffer()`       | Buffer/iovec normalization helper                 | No          |
| `_coalesceIovecToScratch()` | Split-view coalescing helper                      | No          |
| `_materializeBatch()`       | Batch BSON-to-object conversion helper            | No          |

---

### **3. Encode Quick Reference**

#### **3.1 Supported options**

| Option           | Type            | Default                   | Effect                                  |
| ---------------- | --------------- | ------------------------- | --------------------------------------- |
| `requestId`      | `number`        | auto-generated when falsy | Header request ID                       |
| `documents`      | `Array<object>` | omitted                   | Optional Section Kind `1` payload       |
| `identifier`     | `string`        | omitted                   | CString identifier for Section Kind `1` |
| `moreToCome`     | `boolean`       | `false`                   | Sets flag bit `1 << 1`                  |
| `exhaustAllowed` | `boolean`       | `false`                   | Sets flag bit `1 << 16`                 |

#### **3.2 Fixed encode behavior**

| Field             | Value / behavior                               |
| ----------------- | ---------------------------------------------- |
| Opcode            | Always `2013` / `OP_MSG`                       |
| `responseTo`      | Always `0` on outgoing requests                |
| Section Kind `0`  | Always present                                 |
| Section Kind `1`  | Optional; at most one                          |
| Checksum          | Never written                                  |
| Command mutation  | `encode()` does not mutate `command`           |
| Document mutation | `encode()` does not mutate `options.documents` |

#### **3.3 Basic encode template**

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 1 }
);
```

#### **3.4 Sequence encode template**

```js picker
const wire = protocol.encode(
  { insert: 'users', ordered: true, $db: 'app' },
  {
    identifier: 'documents',
    documents: [
      { _id: 1, name: 'Ada' },
      { _id: 2, name: 'Grace' }
    ]
  }
);
```

> **Warning**
> Section Kind `1` **encode** is implemented. Active Section Kind `1` **decode** has a known source-snapshot issue around identifier constants.

---

### **4. Decode Quick Reference**

#### **4.1 Return shape**

```js picker
{
  requestId,
  responseTo,
  flags,
  ...body
}
```

##### **Important consequence**

Because body fields are shallow-spread after header metadata, a body field named `requestId`, `responseTo`, or `flags` can overwrite the header-derived value.

#### **4.2 `decode(buffer)`**

Use for:

* contiguous full frames
* unit tests
* body-only round trips
* deterministic local fixtures

```js picker
const msg = protocol.decode(wire);
```

Behavior:

1. validates `Buffer`
2. validates minimum length
3. wraps with internal `BufferReader`
4. calls `decodeFromReader(reader, buffer.length)`
5. calls `materializeCursorBatches(msg)`
6. returns decoded message

#### **4.3 `decodeFromReader(reader, expectedLength)`**

Use for:

* live socket integration
* `pool.js` chunk-queue parsing
* destructive reader-based decode

Reader must implement:

```js picker
{
  peekInt32LE(),
  readInt32LE(),
  readUInt32LE(),
  readUInt8(),
  readBytes(n),
  skip(n)
}
```

> **Warning**
> `decodeFromReader()` consumes the reader. Do not reuse the same reader position after calling it.

---

### **5. Wire Frame Quick Sheet**

#### **5.1 Body-only message**

```text
+------------------+ 0
| messageLength    | int32
+------------------+ 4
| requestId        | int32
+------------------+ 8
| responseTo       | int32, outgoing = 0
+------------------+ 12
| opCode           | int32, 2013
+------------------+ 16
| flags            | uint32
+------------------+ 20
| kind = 0         | uint8
+------------------+ 21
| BSON body        |
+------------------+
```

#### **5.2 Message with document sequence**

```text
standard header
flags
kind = 0
BSON body
kind = 1
sectionSize int32
identifier CString
BSON doc 1
BSON doc 2
...
```

Section Kind `1`’s internal `sectionSize` includes:

* its own 4-byte size field
* identifier bytes
* terminating NUL
* BSON documents

It does **not** include the leading section-kind byte.

---

### **6. Error Quick Reference**

#### **6.1 Direct `decode(buffer)` errors**

| Error text                          | Meaning                         |
| ----------------------------------- | ------------------------------- |
| `Protocol: buffer must be a Buffer` | Non-Buffer passed to `decode()` |
| `Protocol: Message too short`       | Buffer shorter than 16 bytes    |

#### **6.2 Reader/protocol errors**

| Error text                                                          | Meaning                                          |
| ------------------------------------------------------------------- | ------------------------------------------------ |
| `Protocol: message length mismatch (header=..., framed=...)`        | Header length differs from provided frame length |
| `Protocol: invalid message length ...`                              | Structurally invalid frame length                |
| `Protocol: Unsupported OpCode ... Only OP_MSG (2013) is supported.` | Non-`OP_MSG` frame                               |
| `Protocol: truncated Kind 0 section`                                | Not enough bytes for body BSON size              |
| `Protocol: invalid BSON size ...`                                   | Body BSON size is impossible                     |
| `Protocol: truncated Kind 1 section`                                | Not enough bytes for sequence size               |
| `Protocol: invalid section size ...`                                | Sequence size is impossible                      |
| `Protocol: unterminated CString`                                    | Section Kind `1` identifier did not terminate    |
| `Protocol: truncated BSON in document sequence`                     | Sequence document is incomplete                  |
| `Protocol: invalid document size ...`                               | Sequence document size is impossible             |
| `Protocol: Unknown Section Kind ...`                                | Unsupported section kind                         |

#### **6.3 Runtime caveat error**

| Error                                    | Meaning                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------- |
| `ReferenceError` involving `ID_CURSOR_*` | Active bottom Section Kind `1` decode path references names not defined in live scope |

---

### **7. Known Snapshot Caveats**

#### **7.1 Duplicate method definitions**

The file contains duplicate definitions of:

* `decodeFromReader()`
* `materializeCursorBatches()`
* `_materializeBatch()`

The **later** definitions are active at runtime.

#### **7.2 Stateless comment is inaccurate**

The class is stateful:

* `requestCounter`
* `_idScratch`
* `_slab`
* `_slabOffset`

#### **7.3 Active Section Kind `1` decode mismatch**

Live constants:

```js picker
ID_FIRST_BATCH_BYTES
ID_NEXT_BATCH_BYTES
```

Active bottom decode references:

```js picker
ID_CURSOR_FIRST_BATCH
ID_CURSOR_NEXT_BATCH
```

The `ID_CURSOR_*` variants are not live constants in the current source snapshot.

#### **7.4 Split-body BSON risk**

`pool.js` can return iovec-like split views from `readBytes(n)`, but the active bottom body decode path does not consistently normalize those through `_ensureBsonBuffer()` before `BSON.deserialize(...)`.

#### **7.5 Active eager materializer is narrower than earlier helper path**

The active bottom `_materializeBatch()` mainly handles `Buffer[]` batches. The earlier helper-rich implementation handled iovec-backed entries too.

---

### **8. Cross-Module Boundary Quick Sheet**

| Behavior                                       | Owner             |
| ---------------------------------------------- | ----------------- |
| Binary `OP_MSG` layout                         | `protocol.js`     |
| Socket creation and lifecycle                  | `pool.js`         |
| Chunk queue and reader contract                | `pool.js`         |
| Request tracking by `requestId` / `responseTo` | `pool.js`         |
| Eager vs lazy materialization decision         | `pool.js`         |
| Lazy per-document BSON parse                   | `cursor.js`       |
| `$db` injection                                | `mongo_client.js` |
| Session/transaction field injection            | `mongo_client.js` |
| Transaction state                              | `session.js`      |
| Insert `_id` generation                        | `collection.js`   |
| SCRAM auth commands and proof checks           | `auth.js`         |
| Package-root exports                           | `index.js`        |

---

### **9. Public API Boundary Quick Sheet**

#### **9.1 Do use direct protocol imports for**

* protocol tests
* transport-layer maintenance
* byte-level diagnostics
* RawMongo internal refactors

```js picker
import { WireProtocol } from '#rawmongo';
```

#### **9.2 Do not use it for**

* application CRUD
* model workflows
* schema validation
* transactions
* authentication setup
* change streams
* production command monitoring
* public package-level API contracts

Use the driver-facing surfaces instead:

```js picker
import { MongoClient } from './src/rawmongo/index.js';
```

---

### **10. Decision Matrix**

#### **10.1 Where should a change go?**

| Desired change                             | Correct file                                         |
| ------------------------------------------ | ---------------------------------------------------- |
| Change flags or frame bytes                | `protocol.js`                                        |
| Add iovec-safe BSON normalization          | `protocol.js`                                        |
| Fix Section Kind `1` decode                | `protocol.js`                                        |
| Change request timeout or socket lifecycle | `pool.js`                                            |
| Change backpressure behavior               | `pool.js`                                            |
| Change when batches are eager/lazy         | `pool.js` + `cursor.js`                              |
| Change cursor iteration behavior           | `cursor.js`                                          |
| Change insert batching                     | `collection.js`                                      |
| Change `$db` injection                     | `mongo_client.js`                                    |
| Change transaction field injection         | `mongo_client.js` / `session.js`                     |
| Add command monitoring                     | `mongo_client.js` / `pool.js`, with redaction policy |
| Promote `WireProtocol` to package root     | `index.js`, with explicit stability decision         |

#### **10.2 Should `protocol.js` own this?**

| Question                                      | If yes                | If no                          |
| --------------------------------------------- | --------------------- | ------------------------------ |
| Is it about `OP_MSG` header bytes?            | `protocol.js`         | another layer                  |
| Is it about Section Kind `0` / `1` parsing?   | `protocol.js`         | another layer                  |
| Is it about BSON byte views?                  | `protocol.js`         | another layer                  |
| Is it about command meaning or permissions?   | not `protocol.js`     | higher layer/server            |
| Is it about user-facing result normalization? | not `protocol.js`     | driver-facing module           |
| Is it about logging sensitive commands?       | not raw `protocol.js` | telemetry layer with redaction |

---

### **11. Maintainer Checklist**

Before editing `protocol.js`:

* [ ] Identify whether the method is duplicated.
* [ ] Confirm which definition is active.
* [ ] Preserve body-only encode/decode behavior.
* [ ] Preserve `OP_MSG` opcode behavior unless intentionally changing protocol support.
* [ ] Preserve request/reply correlation expectations.
* [ ] Preserve pool eager/lazy behavior.
* [ ] Preserve cursor lazy parsing behavior.
* [ ] Decide whether eager materialization must support iovec views.
* [ ] Keep command shaping out of protocol code.
* [ ] Keep logging/redaction out unless designing telemetry deliberately.

Before merging a protocol refactor:

* [ ] Body-only round-trip test passes.
* [ ] Header layout test passes.
* [ ] Flag encoding test passes.
* [ ] Request ID wrap test passes.
* [ ] Invalid opcode test passes.
* [ ] Unknown section kind test passes.
* [ ] Section Kind `1` decode test passes or remains explicitly documented as known issue.
* [ ] Split-body BSON test passes or remains explicitly documented as known issue.
* [ ] Cursor lazy `Buffer` and iovec parse tests pass.
* [ ] Pool eager/lazy materialization branch tests pass.

---

### **12. Minimal Golden Tests**

#### **12.1 Header layout**

```js picker
import assert from 'node:assert/strict';
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 42 }
);

assert.equal(wire.readInt32LE(0), wire.length);
assert.equal(wire.readInt32LE(4), 42);
assert.equal(wire.readInt32LE(8), 0);
assert.equal(wire.readInt32LE(12), 2013);
assert.equal(wire.readUInt8(20), 0);
```

#### **12.2 Body-only round trip**

```js picker
const msg = protocol.decode(wire);

assert.equal(msg.requestId, 42);
assert.equal(msg.responseTo, 0);
assert.equal(msg.flags, 0);
assert.equal(msg.ping, 1);
assert.equal(msg.$db, 'admin');
```

#### **12.3 In-place materialization**

```js picker
import BSON from '#bson';

const reply = {
  cursor: {
    firstBatch: [
      BSON.serialize({ _id: 1, name: 'Ada' })
    ]
  }
};

const out = protocol.materializeCursorBatches(reply);

assert.equal(out, reply);
assert.equal(reply.cursor.firstBatch[0].name, 'Ada');
```

---

### **13. Safe Diagnostics Quick Sheet**

#### **13.1 Log this**

```js picker
{
  event: 'rawmongo.protocol.decode',
  requestId: msg.requestId,
  responseTo: msg.responseTo,
  flags: msg.flags,
  ok: msg.ok,
  hasCursor: !!msg.cursor,
  firstBatchLength: msg.cursor?.firstBatch?.length,
  firstBatchShape: 'buffer'
}
```

#### **13.2 Do not log this**

```js picker
{
  fullCommand,
  rawFrame,
  authPayload,
  insertedDocuments,
  updateDocuments,
  rawDecodedDocuments
}
```

#### **13.3 Safe command summary**

```js picker
function summarizeCommand(command) {
  const name = Object.keys(command || {}).find((key) => !key.startsWith('$'));

  return {
    commandName: name || 'unknown',
    db: typeof command?.$db === 'string' ? command.$db : undefined,
    hasSession: !!command?.lsid,
    hasTransaction: !!command?.txnNumber || command?.autocommit === false
  };
}
```

---

### **14. Unsupported Feature Quick Sheet**

`protocol.js` does **not** support:

* legacy MongoDB opcodes
* compression
* checksum verification
* multiple outgoing Section Kind `1` sequences
* command validation
* schema validation
* operator injection protection
* authorization checks
* retries
* reconnects
* socket lifecycle
* public package-root import
* command telemetry
* redaction
* CRUD result normalization

Those omissions are intentional boundaries unless RawMongo explicitly redesigns the module.

---

### **15. Final Architecture Summary**

`protocol.js` is the byte-level middle of RawMongo’s driver stack:

```text
Driver / ORM APIs
  - MongoClient
  - Db
  - Collection
  - Cursor
  - Model
        |
        v
Command shaping
  - $db
  - session
  - transaction
  - CRUD command bodies
        |
        v
Connection / pool
  - sockets
  - pending requests
  - chunk queue
  - backpressure
        |
        v
WireProtocol
  - OP_MSG header
  - flags
  - sections
  - BSON body decode
  - cursor-batch materialization helper
        |
        v
Raw socket bytes
```

The protocol layer should stay focused on that middle slice.

---

### **16. Final Chapter Summary**

The complete documentation set establishes these core truths:

* `WireProtocol` is a low-level, `Buffer`-based `OP_MSG` codec.
* It is exported from `protocol.js`, but not from RawMongo’s package root.
* It is stateful despite the current “stateless” comment.
* `encode()` is straightforward and single-defined.
* Decode/materialization currently have duplicate method definitions; the later definitions win.
* Section Kind `1` encode is present, but active decode has a source-snapshot mismatch.
* `pool.js` owns socket lifecycle, request tracking, chunk queues, and eager/lazy policy.
* `cursor.js` owns lazy per-document BSON parsing.
* `mongo_client.js` owns `$db`, session, and transaction field injection.
* `protocol.js` should not become a command validator, telemetry system, authentication layer, or public application API by accident.

That is the final maintainer rule: **keep wire concerns in `protocol.js`, keep policy concerns above it, and make every stabilization change prove that the pool and cursor contracts still hold.**


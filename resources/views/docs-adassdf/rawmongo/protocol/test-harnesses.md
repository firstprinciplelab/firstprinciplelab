---
title: Test Harnesses
description: CHAPTER 16 — Test Harnesses, Fixtures, and Protocol-Level Validation
section: rawmongo-protocol
docPath: rawmongo/protocol
category: Test Harnesses
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]
---
*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents **source-level validation patterns** for `protocol.js`. It does not add public API. It gives maintainers copy/paste-ready fixtures for proving the current `WireProtocol` behavior, detecting accidental regressions, and isolating known snapshot issues around duplicate decode paths, Section Kind `1`, and split-buffer/iovec handling.

> **Note**
> These examples target the source-level module directly. `WireProtocol` is exported from `protocol.js`, and the file imports BSON from `#bson`; it is not a high-level driver API. The constructor initializes mutable fields even though the file comment calls the handler “Completely stateless.” 

---

### **1. Test Scope**

#### **1.1 What these fixtures validate**

| Fixture group                  | Validates                                                                     | Status                                |
| ------------------------------ | ----------------------------------------------------------------------------- | ------------------------------------- |
| Header encode tests            | `messageLength`, `requestId`, `responseTo`, opcode, flags, first section kind | ✅ Confirmed                           |
| Request ID tests               | Increment and `0x7fffffff` wrap behavior                                      | ✅ Confirmed                           |
| Flag tests                     | `moreToCome` and `exhaustAllowed` bit writing                                 | ✅ Confirmed                           |
| Body-only round trip           | `encode()` + `decode(buffer)` for Section Kind `0` only                       | ✅ Confirmed                           |
| Buffer decode input validation | `decode(buffer)` guard errors                                                 | ✅ Confirmed                           |
| Materialization tests          | `materializeCursorBatches(msg)` in-place behavior                             | ✅ Confirmed                           |
| Reader contract tests          | Custom destructive reader compatibility                                       | ✅ Confirmed for contiguous body reads |
| Section Kind `1` decode tests  | Active bottom sequence decode path                                            | ⚠️ Known snapshot issue               |
| Split body BSON reader tests   | `decodeFromReader()` with iovec body view                                     | ⚠️ Known snapshot issue               |

#### **1.2 Why source-level tests matter**

`protocol.js` currently contains duplicate definitions of `decodeFromReader()`, `materializeCursorBatches()`, and `_materializeBatch()`. The later definitions are the active runtime path. That makes regression tests especially important: a refactor can accidentally preserve an earlier helper while changing the actual bottom method that runs.  

---

### **2. Minimal Test Harness Setup**

#### **2.1 Suggested imports**

```js picker
import assert from 'node:assert/strict';
import BSON from '#bson';
import { WireProtocol } from '#rawmongo';
```

#### **2.2 Shared constants for tests**

```js picker
const OP_MSG = 2013;
const FLAG_MORE_TO_COME = 1 << 1;
const FLAG_EXHAUST_ALLOWED = 1 << 16;
const FLAG_CHECKSUM_PRESENT = 1 << 0;
```

These mirror the file-local constants used by `protocol.js`. The module itself does not export those constants. 

> **Warning**
> Do not import private constants by rewriting the module under test. For test readability, duplicate numeric constants locally and assert against the wire bytes.

---

### **3. Frame Inspection Utility**

This helper is useful in every protocol test that receives a complete frame `Buffer`.

```js picker
function inspectOpMsgHeader(buffer) {
  assert.equal(Buffer.isBuffer(buffer), true, 'expected Buffer');
  assert.ok(buffer.length >= 21, 'expected header + flags + first section kind');

  return {
    messageLength: buffer.readInt32LE(0),
    requestId: buffer.readInt32LE(4),
    responseTo: buffer.readInt32LE(8),
    opCode: buffer.readInt32LE(12),
    flags: buffer.readUInt32LE(16),
    firstSectionKind: buffer.readUInt8(20),
    bodyBsonSize: buffer.readInt32LE(21),
  };
}
```

`encode()` writes the standard header, then flags, then Section Kind `0`, and optionally appends a Section Kind `1` buffer. The code writes `responseTo` as `0`, writes `OP_MSG`, conditionally ORs the two supported outgoing flags, and intentionally skips checksum generation. 

---

### **4. Body-Only Encode Fixture**

#### **4.1 Test**

```js picker
const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 42 }
);

const header = inspectOpMsgHeader(wire);

assert.equal(header.messageLength, wire.length);
assert.equal(header.requestId, 42);
assert.equal(header.responseTo, 0);
assert.equal(header.opCode, OP_MSG);
assert.equal(header.flags, 0);
assert.equal(header.firstSectionKind, 0);
assert.equal(header.bodyBsonSize, wire.length - 21);
```

#### **4.2 What this proves**

| Assertion                       | Meaning                                             |
| ------------------------------- | --------------------------------------------------- |
| `messageLength === wire.length` | Frame header describes the whole buffer             |
| `requestId === 42`              | Explicit truthy request ID is preserved             |
| `responseTo === 0`              | Client requests are encoded with no response target |
| `opCode === 2013`               | `encode()` emits only `OP_MSG`                      |
| `flags === 0`                   | No flags are set by default                         |
| `firstSectionKind === 0`        | Section Kind `0` is always first                    |

---

### **5. Request ID Fixture**

#### **5.1 Increment and wraparound**

```js picker
const protocol = new WireProtocol();

assert.equal(protocol.nextRequestId(), 1);
assert.equal(protocol.nextRequestId(), 2);

protocol.requestCounter = 0x7ffffffe;

assert.equal(protocol.nextRequestId(), 0x7fffffff);
assert.equal(protocol.nextRequestId(), 0);
```

`nextRequestId()` stores `(requestCounter + 1) & 0x7fffffff`, so the value wraps back to `0` after `2147483647`. 

#### **5.2 `requestId: 0` behavior**

```js picker
const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 0 }
);

assert.equal(wire.readInt32LE(4), 1);
```

> **Note**
> This confirms current behavior, not necessarily a desirable long-term contract. `encode()` uses `options.requestId || this.nextRequestId()`, so explicit `0` is treated as “not provided.” 

---

### **6. Flag Encoding Fixture**

#### **6.1 Test**

```js picker
const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  {
    requestId: 1,
    moreToCome: true,
    exhaustAllowed: true,
  }
);

const flags = wire.readUInt32LE(16);

assert.equal((flags & FLAG_MORE_TO_COME) !== 0, true);
assert.equal((flags & FLAG_EXHAUST_ALLOWED) !== 0, true);
assert.equal((flags & FLAG_CHECKSUM_PRESENT) !== 0, false);
```

#### **6.2 What this proves**

| Assertion                 | Meaning                            |
| ------------------------- | ---------------------------------- |
| `MORE_TO_COME` bit set    | `options.moreToCome` is wired      |
| `EXHAUST_ALLOWED` bit set | `options.exhaustAllowed` is wired  |
| checksum bit not set      | `encode()` does not emit checksums |

`encode()` writes flags after the standard header and before the Section Kind `0` body. It sets only `moreToCome` and `exhaustAllowed` from options. 

---

### **7. Body-Only Round-Trip Fixture**

#### **7.1 Test**

```js picker
const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 7 }
);

const msg = protocol.decode(wire);

assert.equal(msg.requestId, 7);
assert.equal(msg.responseTo, 0);
assert.equal(msg.flags, 0);
assert.equal(msg.ping, 1);
assert.equal(msg.$db, 'admin');
```

#### **7.2 What this proves**

This proves the safest current round trip:

```text
body-only command object
        ↓
WireProtocol.encode()
        ↓
contiguous OP_MSG Buffer
        ↓
WireProtocol.decode()
        ↓
plain decoded message object
```

`decode(buffer)` validates the input, creates a `BufferReader`, delegates to `decodeFromReader(reader, buffer.length)`, then calls `materializeCursorBatches(msg)` before returning. 

> **Tip**
> Keep this test body-only. The active bottom Section Kind `1` decode path has a known identifier-constant mismatch in this snapshot. 

---

### **8. Decode Input Validation Fixture**

#### **8.1 Non-buffer input**

```js picker
const protocol = new WireProtocol();

assert.throws(
  () => protocol.decode('not a buffer'),
  /Protocol: buffer must be a Buffer/
);
```

#### **8.2 Too-short buffer**

```js picker
const protocol = new WireProtocol();

assert.throws(
  () => protocol.decode(Buffer.alloc(15)),
  /Protocol: Message too short/
);
```

`decode(buffer)` explicitly throws these two errors before creating the internal `BufferReader`. 

---

### **9. Document Sequence Encode Fixture**

#### **9.1 Test the outgoing shape without decoding it**

```js picker
const protocol = new WireProtocol();

const wire = protocol.encode(
  { insert: 'users', ordered: true, $db: 'app' },
  {
    requestId: 9,
    identifier: 'documents',
    documents: [
      { _id: 1, name: 'Ada' },
      { _id: 2, name: 'Grace' },
    ],
  }
);

const bodySize = wire.readInt32LE(21);
const section1Start = 21 + bodySize;

assert.equal(wire.readUInt8(section1Start), 1);

const section1Size = wire.readInt32LE(section1Start + 1);
assert.ok(section1Size >= 4 + 'documents'.length + 1);

const identifierStart = section1Start + 5;
const identifierEnd = wire.indexOf(0, identifierStart);
const identifier = wire.subarray(identifierStart, identifierEnd).toString('utf8');

assert.equal(identifier, 'documents');
```

#### **9.2 Why this test avoids decode**

`encode()` clearly supports one optional Section Kind `1` by serializing each `options.documents` entry, writing an identifier CString, and appending all document BSON buffers after the Section Kind `0` body. 

The active bottom decode path, however, references `ID_CURSOR_FIRST_BATCH` and `ID_CURSOR_NEXT_BATCH`, while the live top-of-file constants are `ID_FIRST_BATCH_BYTES` and `ID_NEXT_BATCH_BYTES`; the `ID_CURSOR_*` declarations are commented out.  

> **Warning**
> Test outgoing Section Kind `1` layout directly. Do not treat Section Kind `1` encode/decode round-trips as confirmed in this source snapshot.

---

### **10. Materialization Fixture**

#### **10.1 In-place conversion of `Buffer[]` batches**

```js picker
const protocol = new WireProtocol();

const msg = {
  cursor: {
    firstBatch: [
      BSON.serialize({ _id: 1, name: 'Ada' }),
      BSON.serialize({ _id: 2, name: 'Grace' }),
    ],
    nextBatch: [],
  },
};

const out = protocol.materializeCursorBatches(msg);

assert.equal(out, msg);
assert.equal(msg.cursor.firstBatch[0].name, 'Ada');
assert.equal(msg.cursor.firstBatch[1].name, 'Grace');
```

#### **10.2 Already-materialized arrays stay unchanged**

```js picker
const protocol = new WireProtocol();

const doc = { _id: 1, name: 'Ada' };
const msg = {
  cursor: {
    firstBatch: [doc],
  },
};

protocol.materializeCursorBatches(msg);

assert.equal(msg.cursor.firstBatch[0], doc);
```

The active bottom materializer returns the same `msg`, reassigns `cursor.firstBatch` and `cursor.nextBatch` from `_materializeBatch()`, bails out when the batch is empty or the first entry is not a `Buffer`, and deserializes `Buffer` entries in place. 

---

### **11. Reader Contract Fixture**

#### **11.1 Minimal contiguous reader**

```js picker
function makeContiguousReader(buffer) {
  let offset = 0;

  return {
    peekInt32LE() {
      return buffer.readInt32LE(offset);
    },
    readInt32LE() {
      const value = buffer.readInt32LE(offset);
      offset += 4;
      return value;
    },
    readUInt32LE() {
      const value = buffer.readUInt32LE(offset);
      offset += 4;
      return value;
    },
    readUInt8() {
      return buffer[offset++];
    },
    readBytes(n) {
      const out = buffer.subarray(offset, offset + n);
      offset += n;
      return out;
    },
    skip(n) {
      offset += n;
    },
    get offset() {
      return offset;
    },
  };
}
```

#### **11.2 Reader decode test**

```js picker
const protocol = new WireProtocol();

const wire = protocol.encode(
  { hello: 1, $db: 'admin' },
  { requestId: 11 }
);

const reader = makeContiguousReader(wire);
const msg = protocol.decodeFromReader(reader, wire.length);

assert.equal(msg.requestId, 11);
assert.equal(msg.hello, 1);
assert.equal(reader.offset, wire.length);
```

The active `decodeFromReader()` requires a reader with `peekInt32LE()`, integer reads, `readUInt8()`, `readBytes(n)`, and `skip(n)`. It consumes the reader destructively while parsing header, flags, and sections. 

---

### **12. Protocol Error Fixtures**

#### **12.1 Length mismatch**

```js picker
const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 1 }
);

const reader = makeContiguousReader(wire);

assert.throws(
  () => protocol.decodeFromReader(reader, wire.length + 1),
  /Protocol: message length mismatch/
);
```

#### **12.2 Unsupported opcode**

```js picker
const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 1 }
);

wire.writeInt32LE(9999, 12);

assert.throws(
  () => protocol.decode(wire),
  /Protocol: Unsupported OpCode 9999\. Only OP_MSG \(2013\) is supported\./
);
```

#### **12.3 Unknown section kind**

```js picker
const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 1 }
);

// First section kind is at byte 20.
wire[20] = 9;

assert.throws(
  () => protocol.decode(wire),
  /Protocol: Unknown Section Kind 9/
);
```

The active reader path validates length mismatch, rejects non-`OP_MSG` opcodes, and throws on unknown section kinds.  

---

### **13. Known-Issue Fixtures**

These are valuable as **expected-failure** or **todo** tests.

#### **13.1 Section Kind `1` decode expected failure**

##### **Why it fails in this snapshot**

The active bottom Section Kind `1` decode path references:

```js picker
ID_CURSOR_FIRST_BATCH
ID_CURSOR_NEXT_BATCH
```

but the defined constants are:

```js picker
ID_FIRST_BATCH_BYTES
ID_NEXT_BATCH_BYTES
```

and the `ID_CURSOR_*` declarations are commented out.  

##### **Suggested test label**

```js picker
// TODO(protocol): enable after active Kind 1 identifier constants are fixed.
// Expected current behavior: ReferenceError when active Kind 1 decode path runs.
```

#### **13.2 Split body BSON expected failure**

##### **Why it is risky in this snapshot**

The earlier helper-rich `decodeFromReader()` used:

```js picker
body = BSON.deserialize(this._ensureBsonBuffer(bsonView));
```

and `_ensureBsonBuffer()` handles either `Buffer` or iovec-like values.  

The active bottom method instead does:

```js picker
body = BSON.deserialize(bsonBuffer);
```

where `bsonBuffer` is the direct return value of `reader.readBytes(bsonSize)`. 

##### **Suggested test label**

```js picker
// TODO(protocol): enable after active reader decode restores BSON view normalization.
// Expected current behavior: split body BSON may fail if readBytes(n) returns iovec.
```

---

### **14. Pool and Cursor Integration Fixtures**

#### **14.1 Pool eager-vs-lazy decision**

A source-level integration test for `pool.js` should verify that non-lazy requests materialize cursor batches and lazy requests do not. `pool.js` owns the shared `WireProtocol` instance, pending-request tracking, and `lazyDocuments` flag storage. 

##### **Expected behavior**

| Pending request metadata | Pool behavior                                  |
| ------------------------ | ---------------------------------------------- |
| `lazyDocuments !== true` | calls `protocol.materializeCursorBatches(msg)` |
| `lazyDocuments === true` | leaves cursor batches raw                      |

#### **14.2 Cursor lazy parse fixture**

The cursor layer explicitly handles both raw `Buffer` documents and iovec-backed documents during `next()`, then returns either the transformed or plain document. 

```js picker
// Source-level cursor tests should assert:
//
// 1. cursor initialization sends options.lazyDocuments === true
// 2. Buffer batch entries are BSON.deserialize(...)'d in next()
// 3. iovec batch entries are coalesced before BSON.deserialize(...)
// 4. consumed batches are cleared to help GC
```

> **Note**
> This belongs in cursor integration tests, not pure protocol tests, because `cursor.js` owns lazy per-document materialization. 

---

### **15. Recommended Test Organization**

```text
test/
  rawmongo/
    core/
      protocol.encode.test.js
      protocol.decode-buffer.test.js
      protocol.decode-reader.test.js
      protocol.materialize.test.js
      protocol.known-issues.test.js
    integration/
      pool.lazy-documents.test.js
      cursor.lazy-bson.test.js
```

#### **15.1 Suggested coverage table**

| File                             | Test focus                                                              |
| -------------------------------- | ----------------------------------------------------------------------- |
| `protocol.encode.test.js`        | Header bytes, flags, Section Kind `0`, outgoing Section Kind `1` layout |
| `protocol.decode-buffer.test.js` | `decode(buffer)` input validation and body-only round trip              |
| `protocol.decode-reader.test.js` | Destructive reader behavior and error paths                             |
| `protocol.materialize.test.js`   | In-place cursor-batch materialization                                   |
| `protocol.known-issues.test.js`  | Expected-failure tests for active Kind `1` decode and split body BSON   |
| `pool.lazy-documents.test.js`    | Eager/lazy materialization branch                                       |
| `cursor.lazy-bson.test.js`       | Per-document lazy BSON parse for `Buffer` and iovec entries             |

---

### **16. Maintenance Gates**

A change to `protocol.js` should be treated as safe only when these gates pass.

| Gate                     | Required outcome                                                   |
| ------------------------ | ------------------------------------------------------------------ |
| Body-only encode/decode  | Still passes                                                       |
| Request IDs              | Increment and wrap behavior unchanged unless intentionally changed |
| Flags                    | `moreToCome` and `exhaustAllowed` still encode correctly           |
| Buffer decode validation | Same explicit errors, or documentation updated                     |
| Reader contract          | Contiguous reader still works                                      |
| Materialization          | `Buffer[]` batches still become object arrays in place             |
| Cursor lazy path         | Cursor still parses raw docs lazily                                |
| Known issues             | Either fixed with tests or still explicitly documented             |

> **Warning**
> Removing duplicate methods is a good cleanup target, but only if the surviving implementation preserves the cross-module behavior that `pool.js` and `cursor.js` depend on.

---

### **17. Chapter Summary**

The safest protocol test suite is layered:

1. **Pure encode tests** for header bytes, flags, and section layout
2. **Pure decode tests** for body-only contiguous frames
3. **Reader tests** for destructive parsing and frame errors
4. **Materialization tests** for in-place cursor-batch conversion
5. **Known-issue tests** for active Section Kind `1` decode and split body BSON
6. **Integration tests** for pool eager/lazy behavior and cursor lazy parsing

That structure matches the code’s real boundaries: `protocol.js` owns bytes and BSON views, `pool.js` owns request correlation and eager/lazy policy, and `cursor.js` owns lazy per-document BSON conversion.   



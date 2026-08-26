---
title: OP_MSG Frame Anatomy
description: CHAPTER 10 — OP_MSG Frame Anatomy and Worked Binary Walkthroughs
section: rawmongo-protocol
docPath: rawmongo/protocol
category: OP_MSG Frame Anatomy
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter explains the **exact binary shape** that `WireProtocol` writes and reads. It is intentionally concrete: offsets, byte counts, section boundaries, and how those bytes relate to the higher driver layers. It avoids invented hex dumps by using **symbolic sizes** and small inspection helpers you can run directly against the current source snapshot.

> **Note**
> Source-truth anchors for this chapter come primarily from `protocol.js` lines **7–20, 26–37, 46–69, 82–159, 179–439, 446–657**, plus `pool.js` lines **11–48, 89–280, 355–520**, `cursor.js` lines **58–141, 163–231**, and `mongo_client.js` lines **36–89, 128–161**.

---

### **1. Binary Constants and Primitive Building Blocks**

#### **1.1 Protocol constants**

`protocol.js` defines these core values at file scope:

| Constant                |                       Value | Meaning                                             |
| ----------------------- | --------------------------: | --------------------------------------------------- |
| `OP_MSG`                |                      `2013` | The only opcode this module encodes and accepts     |
| `FLAG_CHECKSUM_PRESENT` |                    `1 << 0` | Incoming message includes a trailing checksum       |
| `FLAG_MORE_TO_COME`     |                    `1 << 1` | Outgoing flag supported by `encode()`               |
| `FLAG_EXHAUST_ALLOWED`  |                   `1 << 16` | Outgoing flag supported by `encode()`               |
| `ID_FIRST_BATCH_BYTES`  | `Buffer.from('firstBatch')` | Fast-path identifier bytes for reply cursor batches |
| `ID_NEXT_BATCH_BYTES`   |  `Buffer.from('nextBatch')` | Fast-path identifier bytes for reply cursor batches |

These definitions are the source of truth for all frame layout described below. (`protocol.js`, lines 7–20)

#### **1.2 Standard header size**

Every MongoDB wire message written here begins with a **16-byte standard header**:

| Offset | Size | Field           |
| -----: | ---: | --------------- |
|    `0` |    4 | `messageLength` |
|    `4` |    4 | `requestId`     |
|    `8` |    4 | `responseTo`    |
|   `12` |    4 | `opCode`        |

After that, `OP_MSG` adds:

| Offset | Size | Field         |
| -----: | ---: | ------------- |
|   `16` |    4 | `flags`       |
|   `20` |   1+ | first section |

That is why the decode path subtracts **20 bytes** before section parsing: `16` header bytes plus `4` flag bytes. (`protocol.js`, lines 137–148, 181–201, 506–529)

#### **1.3 Reader contract**

The binary reader API expected by `decodeFromReader()` is:

| Method           | Purpose                                                                                         |
| ---------------- | ----------------------------------------------------------------------------------------------- |
| `peekInt32LE()`  | Look ahead at an upcoming size without consuming bytes                                          |
| `readInt32LE()`  | Consume a signed 32-bit little-endian integer                                                   |
| `readUInt32LE()` | Consume an unsigned 32-bit little-endian integer                                                |
| `readUInt8()`    | Consume one byte                                                                                |
| `readBytes(n)`   | Consume `n` bytes, returning either a contiguous `Buffer` or a split-view on the streaming path |
| `skip(n)`        | Advance without reading                                                                         |

The internal `BufferReader` used by `decode(buffer)` implements that same contract over a contiguous `Buffer`. (`protocol.js`, lines 26–37, 648–657)

---

### **2. Outgoing Frame Anatomy**

#### **2.1 Body-only `OP_MSG` layout**

For a simple command with no document sequence, `encode()` writes this:

```text picker
0                   4                   8                  12                 16                 20
+-------------------+-------------------+-------------------+-------------------+-------------------+
| messageLength     | requestId         | responseTo = 0    | opCode = 2013     | flags             |
+-------------------+-------------------+-------------------+-------------------+-------------------+
| kind = 0          | BSON command body ...                                                     ...
+-------------------+--------------------------------------------------------------------------...
```

##### **Exact encode order**

1. Serialize the command as BSON.
2. Allocate one final `Buffer`.
3. Write the standard header.
4. Write the `flags`.
5. Write section kind `0`.
6. Copy the BSON command body. (`protocol.js`, lines 82–159)

#### **2.2 Body + document-sequence layout**

When `options.documents` is non-empty and `options.identifier` is truthy, `encode()` appends one Section Kind `1`:

```text picker
Header (16)
Flags  (4)
Kind 0 (1)
BSON body
Kind 1 (1)
Section 1 size int32
Identifier CString (utf8 + 0x00)
BSON doc #1
BSON doc #2
...
```

##### **Important size rule**

The **Section Kind `1` size field** includes:

* its own 4-byte int32
* the identifier bytes
* the terminating NUL
* all BSON documents

It does **not** include the leading 1-byte section-kind marker.

That is why the code computes:

```js picker
const payloadSize = idLength + docsTotalLength;
const section1TotalSize = 4 + payloadSize;
section1Buffer = Buffer.allocUnsafe(1 + section1TotalSize);
```

(`protocol.js`, lines 96–126)

#### **2.3 What `messageLength` includes**

The final `messageLength` written into bytes `0..3` is:

```js picker
16 + 4 + (1 + section0Size) + section1Size
```

Where:

* `16` = standard header
* `4` = flags
* `1 + section0Size` = kind byte + BSON body
* `section1Size` = full optional Section Kind `1` buffer length, including its own kind byte

(`protocol.js`, lines 133–159)

---

### **3. Fixed Header and Flag Rules**

#### **3.1 Fixed outbound values**

`encode()` hardcodes these fields:

| Field            | Written value           |
| ---------------- | ----------------------- |
| `responseTo`     | `0`                     |
| `opCode`         | `2013`                  |
| checksum flag    | never set by `encode()` |
| checksum trailer | never written           |

It conditionally sets only these outgoing flags:

| Option           |       Bit |
| ---------------- | --------: |
| `moreToCome`     |  `1 << 1` |
| `exhaustAllowed` | `1 << 16` |

(`protocol.js`, lines 137–157)

#### **3.2 Request ID generation lives on the instance**

Although the file comment says the class is “Completely stateless,” the instance keeps `requestCounter` and advances it through:

```js picker
return (this.requestCounter = (this.requestCounter + 1) & 0x7fffffff);
```

So the header’s `requestId` is instance-driven unless a truthy `options.requestId` is supplied. (`protocol.js`, lines 46–69)

> **Warning**
> `requestId: 0` is not preserved as a real explicit value, because `encode()` uses `options.requestId || this.nextRequestId()`.

---

### **4. Worked Walkthrough: Body-Only Command**

#### **4.1 Example command**

```js picker
{ ping: 1, $db: 'admin' }
```

Encoded with:

```js picker
const protocol = new WireProtocol();
const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 42 }
);
```

#### **4.2 Offset map**

Let:

* `B = BSON.serialize({ ping: 1, $db: 'admin' })`
* `S0 = B.length`

Then the final frame is:

| Offset range    | Bytes | Meaning                           |
| --------------- | ----: | --------------------------------- |
| `0..3`          |     4 | `messageLength = 16 + 4 + 1 + S0` |
| `4..7`          |     4 | `requestId = 42`                  |
| `8..11`         |     4 | `responseTo = 0`                  |
| `12..15`        |     4 | `opCode = 2013`                   |
| `16..19`        |     4 | `flags = 0`                       |
| `20`            |     1 | section kind `0`                  |
| `21..(21+S0-1)` |  `S0` | BSON body                         |

#### **4.3 Copy/paste inspection helper**

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 42 }
);

console.log({
  messageLength: wire.readInt32LE(0),
  requestId: wire.readInt32LE(4),
  responseTo: wire.readInt32LE(8),
  opCode: wire.readInt32LE(12),
  flags: wire.readUInt32LE(16),
  firstSectionKind: wire.readUInt8(20),
  bodyBsonSize: wire.readInt32LE(21)
});
```

##### **What this proves**

* The first section begins at byte `20`.
* The BSON body begins at byte `21`.
* The BSON body itself still starts with its own BSON-size int32 at byte `21`. (`protocol.js`, lines 85–88, 150–153)

---

### **5. Worked Walkthrough: Insert-Style Sequence Frame**

#### **5.1 Example**

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { insert: 'users', ordered: true, $db: 'app' },
  {
    requestId: 7,
    identifier: 'documents',
    documents: [
      { _id: 1, name: 'Ada' },
      { _id: 2, name: 'Grace' }
    ]
  }
);
```

#### **5.2 Symbolic sizes**

Let:

* `B0 = BSON.serialize({ insert: 'users', ordered: true, $db: 'app' })`
* `S0 = B0.length`
* `ID = Buffer.from('documents', 'utf8')`
* `IDL = ID.length + 1`
* `D1 = BSON.serialize({ _id: 1, name: 'Ada' })`
* `D2 = BSON.serialize({ _id: 2, name: 'Grace' })`
* `DT = D1.length + D2.length`
* `SEC1_TOTAL = 4 + IDL + DT`

Then:

* the Section Kind `1` buffer length is `1 + SEC1_TOTAL`
* the whole message length is `16 + 4 + (1 + S0) + (1 + SEC1_TOTAL)`

#### **5.3 Section Kind `1` offset map**

| Relative offset inside Section Kind `1` |       Bytes | Meaning                |
| --------------------------------------: | ----------: | ---------------------- |
|                                     `0` |           1 | kind byte `1`          |
|                                  `1..4` |           4 | `section1TotalSize`    |
|                    `5..(5+ID.length-1)` | `ID.length` | identifier bytes       |
|                               next byte |           1 | `0x00` terminator      |
|                               remaining |    variable | BSON docs back-to-back |

#### **5.4 Inspection helper**

```js picker
import { WireProtocol } from '#rawmongo';

function readCString(buf, start) {
  let end = start;
  while (buf[end] !== 0) end++;
  return {
    value: buf.subarray(start, end).toString('utf8'),
    end
  };
}

const protocol = new WireProtocol();

const wire = protocol.encode(
  { insert: 'users', ordered: true, $db: 'app' },
  {
    requestId: 7,
    identifier: 'documents',
    documents: [
      { _id: 1, name: 'Ada' },
      { _id: 2, name: 'Grace' }
    ]
  }
);

const bodySize = wire.readInt32LE(21);
const section1Start = 21 + bodySize;

const kind1 = wire.readUInt8(section1Start);
const section1Size = wire.readInt32LE(section1Start + 1);
const identifier = readCString(wire, section1Start + 5);

console.log({
  kind1,
  section1Size,
  identifier: identifier.value
});
```

##### **Expected meaning**

* `kind1 === 1`
* `identifier === 'documents'`

> **Note**
> This encode-side layout is clearly implemented in the current snapshot. The active bottom decode path for Section Kind `1` has a separate caveat documented later in this chapter. (`protocol.js`, lines 96–126, 506–642)

---

### **6. Incoming Frame Anatomy**

#### **6.1 Shared decode structure**

Both reader-based decode implementations follow the same top-level structure:

1. Read `messageLength`
2. Optionally compare against `expectedLength`
3. Read `requestId`
4. Read `responseTo`
5. Read `opCode`
6. Require `opCode === OP_MSG`
7. Read `flags`
8. Compute remaining section budget
9. Parse section kinds until `remaining === 0`
10. Skip trailing checksum bytes if the checksum-present bit was set
11. Return `{ requestId, responseTo, flags, ...body }`

This is visible in both the earlier helper-rich implementation and the later active bottom override. (`protocol.js`, lines 179–291, 506–642)

#### **6.2 Remaining-byte accounting**

The reader path computes:

```js picker
let remaining = msgLength - 20 - (hasChecksum ? 4 : 0);
```

That `20` is not arbitrary:

* `16` bytes header
* `4` bytes flags

After that, every section kind byte and every section payload byte is manually subtracted from `remaining` as parsing advances. (`protocol.js`, lines 181–201, 523–529)

#### **6.3 Kind `0` on the wire**

The decode loop expects Kind `0` to look like:

```text picker
1 byte  kind = 0
4 bytes BSON size (inside the BSON object itself)
N bytes BSON object
```

So once the kind byte is consumed, the next 4 bytes are read indirectly by `peekInt32LE()` from the BSON payload itself. (`protocol.js`, lines 212–224, 538–550)

#### **6.4 Kind `1` on the wire**

The decode loop expects Kind `1` to look like:

```text picker
1 byte  kind = 1
4 bytes sectionSize
CString identifier
BSON doc 1
BSON doc 2
...
```

The helper-rich earlier path:

* reads the identifier through `_readCStringIdentifier()`
* stores raw doc views
* attaches them via `_assignSequence()`
  (`protocol.js`, lines 227–287, 322–395)

The later active bottom path:

* matches identifier bytes inline
* tries to classify them as `firstBatch` or `nextBatch`
* stores raw doc views into `firstBatch` / `nextBatch` arrays
  (`protocol.js`, lines 552–642)

---

### **7. Earlier Reader Path vs Active Bottom Reader Path**

This file contains **two different reader-based decode strategies**. The later one wins at runtime.

#### **7.1 Earlier helper-rich path**

The earlier implementation is more general in two important ways:

| Capability                   | Earlier path                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| Kind `0` body normalization  | Uses `_ensureBsonBuffer()` before `BSON.deserialize(...)`                           |
| Kind `1` identifier decoding | Uses `_readCStringIdentifier()` with `ID_FIRST_BATCH_BYTES` / `ID_NEXT_BATCH_BYTES` |
| Sequence assignment          | Uses `_assignSequence()` for cursor batches and generic dotted identifiers          |
| Eager materialization helper | Has an iovec-aware `_materializeBatch()` in the same file section                   |

(`protocol.js`, lines 179–439)

#### **7.2 Active bottom path**

The later active override is simpler:

| Capability                   | Active bottom path                                                                            |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| Kind `0` body normalization  | Directly passes `reader.readBytes(bsonSize)` into `BSON.deserialize(...)`                     |
| Kind `1` identifier decoding | Matches bytes inline                                                                          |
| Sequence assignment          | Only builds `firstBatch` / `nextBatch` arrays, then attaches to `body.cursor`                 |
| Eager materialization        | Active bottom `_materializeBatch()` only fast-bails based on the first entry being a `Buffer` |

(`protocol.js`, lines 471–657)

> **Warning**
> The active bottom path is the one that actually runs, because it appears later in the class body.

---

### **8. Checksum Handling**

#### **8.1 Decode behavior**

If the checksum-present flag is set:

* decode subtracts 4 bytes from the remaining section budget
* decode skips the trailing 4 bytes after section parsing

It does **not** verify the checksum value. (`protocol.js`, lines 196–201, 289, 629, 181–201, 523–529)

#### **8.2 Encode behavior**

`encode()` explicitly does **not** write checksum bytes and does not set the checksum flag. (`protocol.js`, lines 143–148)

##### **Binary consequence**

This codec is:

* **checksum-tolerant on decode**
* **checksum-free on encode**

---

### **9. How Cursor Batches Reach Application Code**

#### **9.1 Non-lazy command paths**

For ordinary command callers, the pool does:

1. `protocol.decodeFromReader(this, msgLength)`
2. look up the pending request by `msg.responseTo`
3. if `!request.lazyDocuments`, call `protocol.materializeCursorBatches(msg)`
4. resolve the promise with a JS-object reply

(`pool.js`, lines 180–280)

#### **9.2 Lazy cursor paths**

For cursors, `cursor.js` opts into `lazyDocuments: true`, so the pool leaves raw batch entries alone. Then `cursor.next()` deserializes each document one at a time, handling both contiguous `Buffer` entries and `__iovec === 1` entries. (`pool.js`, lines 89–158, 180–280; `cursor.js`, lines 58–141, 163–231)

#### **9.3 Why that matters for binary layout**

The same reply frame can be observed in two different application-visible shapes:

| Path        | Batch representation after decode                                   |
| ----------- | ------------------------------------------------------------------- |
| non-lazy    | `Object[]` after eager materialization                              |
| lazy cursor | raw `Buffer[]` or iovec-backed entries until `next()` consumes them |

So the wire shape is stable, but the **post-decode object shape** depends on the caller path.

---

### **10. Snapshot Caveats That Matter for Frame Work**

#### **10.1 Active Kind `1` identifier mismatch**

At the top of the file, the live byte constants are:

* `ID_FIRST_BATCH_BYTES`
* `ID_NEXT_BATCH_BYTES`

But the active bottom `decodeFromReader()` compares against:

* `ID_CURSOR_FIRST_BATCH`
* `ID_CURSOR_NEXT_BATCH`

Those `ID_CURSOR_*` names are only commented out near the top of the file. (`protocol.js`, lines 14–16, 39–44, 582–595 in the inspected snapshot)

##### **Practical effect**

* Outgoing Section Kind `1` layout is still clearly encoded.
* The active bottom Kind `1` decode path should be treated carefully in this snapshot.

#### **10.2 Active bottom Kind `0` body path dropped `_ensureBsonBuffer()`**

The earlier path does:

```js picker
body = BSON.deserialize(this._ensureBsonBuffer(bsonView));
```

The active bottom path does:

```js picker
body = BSON.deserialize(bsonBuffer);
```

That matters because `pool.js` can return split iovec-style values from its streaming reader when bytes cross chunk boundaries. (`protocol.js`, lines 212–224, 538–550; `pool.js`, lines 355–520)

> **Warning**
> For contiguous `decode(buffer)` calls, this is not a problem because `BufferReader.readBytes()` always returns a `Buffer.subarray(...)`. For live streaming decode, it is a real snapshot concern.

---

### **11. Minimal Frame Inspector Utility**

This small helper is useful when maintaining `protocol.js` or validating a refactor.

```js picker
export function inspectOpMsgFrame(buffer) {
  if (!Buffer.isBuffer(buffer)) throw new TypeError('buffer must be a Buffer');
  if (buffer.length < 21) throw new Error('Need at least 21 bytes');

  const messageLength = buffer.readInt32LE(0);
  const requestId = buffer.readInt32LE(4);
  const responseTo = buffer.readInt32LE(8);
  const opCode = buffer.readInt32LE(12);
  const flags = buffer.readUInt32LE(16);
  const firstSectionKind = buffer.readUInt8(20);

  return {
    messageLength,
    requestId,
    responseTo,
    opCode,
    flags,
    firstSectionKind
  };
}
```

##### **Use**

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();
const wire = protocol.encode({ ping: 1, $db: 'admin' }, { requestId: 1 });

console.log(inspectOpMsgFrame(wire));
```

---

### **12. Chapter Summary**

`WireProtocol` writes and reads a compact, modern MongoDB `OP_MSG` frame with this stable high-level structure:

* 16-byte standard header
* 4-byte flags field
* required Section Kind `0` BSON body
* optional Section Kind `1` document sequence

The most important binary truths in the current snapshot are:

* `messageLength` includes the whole frame
* Section Kind `1`’s internal size includes its own int32 but not the leading kind byte
* `responseTo` is always `0` on outgoing client frames
* decode subtracts `20` bytes before section parsing because header + flags are already consumed
* checksum is skipped on decode, never written on encode
* the file still contains both a helper-rich decode path and a later active override, so **binary behavior must be read from the bottom override first**
* the active bottom Kind `1` reader path has a constant-name mismatch that should be treated as a snapshot caveat, not as polished final behavior



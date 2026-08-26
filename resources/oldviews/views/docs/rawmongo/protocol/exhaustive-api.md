---
title: Exhaustive API Reference
description: CHAPTER 2 — Exhaustive API Reference
section: rawmongo-protocol
docPath: rawmongo/protocol
category: Exhaustive API Reference
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Effective API Surface**

> **Warning**
> This file contains duplicate class-method definitions. In JavaScript class bodies, the **last definition wins**. The effective public behavior in this source snapshot comes from the **bottom** definitions of `materializeCursorBatches()`, `_materializeBatch()`, and `decodeFromReader()`.

> **Warning**
> The file comment describes `WireProtocol` as “Completely stateless,” but the constructor initializes mutable instance state: `requestCounter`, `_idScratch`, `_slab`, and `_slabOffset`.

#### **1.1 Top-level export table**

| Export         | Type  | Purpose                                                        | Stable?                                                       |
| -------------- | ----- | -------------------------------------------------------------- | ------------------------------------------------------------- |
| `WireProtocol` | Class | Encodes MongoDB `OP_MSG` requests and decodes `OP_MSG` replies | ⚠️ File-level export only; not a package-root RawMongo export |

#### **1.2 `WireProtocol` class member matrix**

| Member                                     | Kind            | Purpose                                                                      | Returns                     | Notes                                                                                 |
| ------------------------------------------ | --------------- | ---------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------- |
| `constructor()`                            | Constructor     | Initializes request ID state and scratch buffers                             | `WireProtocol` instance     | Stateful instance                                                                     |
| `requestCounter`                           | Field           | Stores the last issued request ID                                            | —                           | Starts at `0`; mutated by `nextRequestId()` and sometimes indirectly by `encode()`    |
| `_idScratch`                               | Field           | Scratch buffer for identifier parsing                                        | —                           | Internal only                                                                         |
| `_slab`                                    | Field           | Temporary coalescing slab                                                    | —                           | Internal only; not used by the active bottom decode path                              |
| `_slabOffset`                              | Field           | Current write offset into `_slab`                                            | —                           | Internal only                                                                         |
| `nextRequestId()`                          | Method          | Generates the next request ID                                                | `number`                    | Wraps with `& 0x7fffffff`                                                             |
| `encode(command, options = {})`            | Method          | Builds one outgoing `OP_MSG` request frame                                   | `Buffer`                    | Always writes Section Kind `0`, optionally one Section Kind `1`                       |
| `decodeFromReader(reader, expectedLength)` | Method          | Decodes one framed `OP_MSG` from a destructive reader                        | `object`                    | Active Kind `1` path has a snapshot caveat documented below                           |
| `decode(buffer)`                           | Method          | Convenience decode for one complete `Buffer` frame                           | `object`                    | Delegates to `decodeFromReader()`, then eagerly materializes top-level cursor batches |
| `materializeCursorBatches(msg)`            | Method          | Converts `msg.cursor.firstBatch` / `nextBatch` buffers into objects in place | Same `msg` reference        | Mutates input; not fluent on the protocol instance                                    |
| `_materializeBatch(batch)`                 | Internal method | Converts one batch array in place                                            | `Array`                     | Active version only fast-paths arrays whose first element is a `Buffer`               |
| `_assignSequence(body, identifier, docs)`  | Internal method | Assigns sequence docs to a body object                                       | `void`                      | Present but bypassed by the active bottom `decodeFromReader()`                        |
| `_readCStringIdentifier(reader, maxBytes)` | Internal method | Parses a CString identifier and matches common names                         | `{ identifier, bytesRead }` | Present but bypassed by the active bottom `decodeFromReader()`                        |
| `_ensureBsonBuffer(view)`                  | Internal method | Normalizes a BSON view to a `Buffer`                                         | `Buffer`                    | Present but bypassed by the active bottom `decodeFromReader()`                        |
| `_coalesceIovecToScratch(iovec)`           | Internal method | Merges iovec parts into a contiguous buffer                                  | `Buffer`                    | May return borrowed scratch-backed views                                              |

#### **1.3 Event table**

| Event | Payload | When it fires | Notes                                      |
| ----- | ------- | ------------- | ------------------------------------------ |
| None  | —       | Never         | `WireProtocol` is not `EventEmitter`-based |

#### **1.4 Decoded message return shape**

Both `decodeFromReader()` and `decode()` return a shallow top-level object shaped like this:

```js picker
{
  requestId,
  responseTo,
  flags,
  ...bodyFields
}
```

| Property                                 | Type              | Meaning                    | Notes                                                                                                       |
| ---------------------------------------- | ----------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `requestId`                              | `number`          | Header request ID          | Read from the wire header                                                                                   |
| `responseTo`                             | `number`          | Header `responseTo` value  | Read from the wire header                                                                                   |
| `flags`                                  | `number`          | Raw `OP_MSG` flags bitmask | Returned as an unsigned 32-bit number                                                                       |
| `...bodyFields`                          | object properties | BSON body fields           | Passed through directly from `BSON.deserialize()`                                                           |
| `cursor.firstBatch` / `cursor.nextBatch` | `Array`           | Cursor batch payloads      | May contain raw buffers, iovec-like values, or materialized objects depending on entry point and path taken |

> **Note**
> Because the return value is built as `{ requestId, responseTo, flags, ...body }`, any BSON body field named `requestId`, `responseTo`, or `flags` will **overwrite** the header-derived value in the returned object.

---

### **2. Public API**

#### **2.1 `constructor()`**

```js picker
new WireProtocol()
```

| Aspect              | Details                                                                           |
| ------------------- | --------------------------------------------------------------------------------- |
| Parameters          | None                                                                              |
| Returns             | A new `WireProtocol` instance                                                     |
| Side effects        | Allocates `_idScratch` with `Buffer.allocUnsafe(64)`                              |
| State changes       | Initializes `requestCounter = 0`, `_idScratch`, `_slab = null`, `_slabOffset = 0` |
| Input mutation      | None                                                                              |
| Emitted events      | None                                                                              |
| Throws / errors     | No explicit module-defined throws                                                 |
| Cleanup / lifecycle | No `close()`, `destroy()`, or `dispose()` method exists                           |
| Runtime             | Requires a `Buffer`-capable environment                                           |

##### **What it does**

Creates a reusable protocol codec instance. Despite the file comment, this instance is **stateful** because it stores request ID state and scratch-buffer state.

##### **Why it exists**

The class is designed to be reused by a connection layer so request IDs can be issued centrally and scratch memory can be reused across decode/materialization helpers.

##### **Example**

```js picker
import { WireProtocol } from '#rawmongoo';

const protocol = new WireProtocol();
```

---

#### **2.2 `nextRequestId()`**

```js picker
nextRequestId()
```

| Aspect              | Details                                                  |
| ------------------- | -------------------------------------------------------- |
| Parameters          | None                                                     |
| Returns             | `number`                                                 |
| Side effects        | Updates `this.requestCounter`                            |
| State changes       | `requestCounter = (requestCounter + 1) & 0x7fffffff`     |
| Input mutation      | None                                                     |
| Emitted events      | None                                                     |
| Throws / errors     | No explicit module-defined throws                        |
| Cleanup / lifecycle | None                                                     |
| Runtime             | No special requirements beyond a `WireProtocol` instance |

##### **What it does**

Generates the next request ID and stores it back on the instance.

##### **Exact behavior**

* Initial state: `requestCounter = 0`
* First call returns `1`
* Values are masked with `0x7fffffff`
* After `2147483647`, the next value becomes `0`

##### **Why it exists**

Outgoing requests need a request ID so later replies can be matched by `responseTo`.

##### **Example**

```js picker
const protocol = new WireProtocol();

console.log(protocol.nextRequestId()); // 1
console.log(protocol.nextRequestId()); // 2
```

---

#### **2.3 `encode(command, options = {})`**

```js picker
encode(command, options = {})
```

##### **Aspect summary**

| Aspect              | Details                                                                             |
| ------------------- | ----------------------------------------------------------------------------------- |
| Parameters          | `command`: BSON-serializable document; `options`: encode controls                   |
| Returns             | `Buffer` containing one complete `OP_MSG` frame                                     |
| Side effects        | May increment `requestCounter`; allocates BSON buffers and one output frame buffer  |
| State changes       | `requestCounter` changes only when `options.requestId` is falsy                     |
| Input mutation      | None; `command` and `options.documents` are read only                               |
| Emitted events      | None                                                                                |
| Throws / errors     | No explicit protocol-level validation throws; runtime/BSON errors can still surface |
| Cleanup / lifecycle | Caller owns the returned `Buffer`                                                   |
| Runtime             | Requires `Buffer` and `#bson`                                                       |

##### **Options object**

| Option           | Type            | Default            | Meaning                                     | Notes                                               |                                    |                                        |
| ---------------- | --------------- | ------------------ | ------------------------------------------- | --------------------------------------------------- | ---------------------------------- | -------------------------------------- |
| `requestId`      | `number`        | `options.requestId |                                             | nextRequestId()`                                    | Request ID written into the header | Falsy `0` is treated as “not provided” |
| `documents`      | `Array<object>` | Omitted            | Optional Section Kind `1` document sequence | Used only when non-empty and `identifier` is truthy |                                    |                                        |
| `identifier`     | `string`        | Omitted            | CString identifier for Section Kind `1`     | Typical example: `"documents"`                      |                                    |                                        |
| `moreToCome`     | `boolean`       | `false`            | Sets the `MORE_TO_COME` flag                | Any truthy value sets the bit                       |                                    |                                        |
| `exhaustAllowed` | `boolean`       | `false`            | Sets the `EXHAUST_ALLOWED` flag             | Any truthy value sets the bit                       |                                    |                                        |

##### **Flags written by this method**

| Flag             |       Bit | Written by `encode()`? | How                                |
| ---------------- | --------: | ---------------------- | ---------------------------------- |
| Checksum present |  `1 << 0` | No                     | There is no checksum encode option |
| More to come     |  `1 << 1` | Yes                    | `options.moreToCome`               |
| Exhaust allowed  | `1 << 16` | Yes                    | `options.exhaustAllowed`           |

##### **What it does**

Builds one outgoing MongoDB `OP_MSG` request with:

1. A standard 16-byte header
2. A 4-byte flags field
3. A required Section Kind `0` BSON body
4. An optional Section Kind `1` sequence containing `identifier + BSON docs`

##### **Exact behavior**

* `responseTo` is always written as `0`
* The opcode is always `2013` (`OP_MSG`)
* Section order is fixed:

  * Kind `0` first
  * optional Kind `1` second
* At most **one** Section Kind `1` is supported by this method
* Sequence document order is preserved from `options.documents`
* Unknown option keys are ignored
* No checksum trailer is written

##### **Return value**

A raw `Buffer` ready to hand to a socket or lower transport layer.

##### **Normalization behavior**

None. The method serializes the input command and optional sequence docs exactly through `BSON.serialize()` and writes protocol bytes around them.

##### **Side effects and state changes**

* If `options.requestId` is falsy, `nextRequestId()` is called
* If `options.requestId` is truthy, the instance counter is not advanced by this method
* No input objects are mutated

##### **Throws / errors**

This method contains no explicit `throw` statements, but these failures can surface:

| Source                                                                     | Condition                                                                                | Visible behavior               |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------ |
| `BSON.serialize(command)`                                                  | Command is not serializable by the BSON implementation                                   | Error from the BSON dependency |
| `options.documents.map(...)`                                               | `documents` passes the truthy/length check but is not an actual array-like with `.map()` | JavaScript `TypeError`         |
| `Buffer.from(options.identifier, 'utf8')` / `writeInt32LE()` / allocations | Invalid coercion, invalid numeric range, or allocation failure                           | Runtime/engine error           |

##### **Important notes**

> **Note**
> `requestId` handling is based on `options.requestId || this.nextRequestId()`. An explicit `requestId: 0` is **not preserved** and will be replaced by an auto-generated ID.

> **Note**
> Kind `1` **encoding** is generic, but the active Kind `1` **decoding** path in this source snapshot is not symmetrical. See `decodeFromReader()` below.

##### **Example: body-only request**

```js picker
import { WireProtocol } from '#rawmongoo';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 7 }
);

console.log(Buffer.isBuffer(wire)); // true
```

##### **Example: request with a document sequence**

```js picker
import { WireProtocol } from '#rawmongoo';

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

console.log(wire.length);
```

---

#### **2.4 `decodeFromReader(reader, expectedLength)`**

```js picker
decodeFromReader(reader, expectedLength)
```

##### **Aspect summary**

| Aspect              | Details                                                                                        |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| Parameters          | `reader`: destructive framed-message reader; `expectedLength`: optional exact frame length     |
| Returns             | New top-level object containing header metadata plus shallow-spread body fields                |
| Side effects        | Consumes bytes from `reader`; skips checksum bytes if present                                  |
| State changes       | No intentional mutation of `WireProtocol` instance in the active bottom method                 |
| Input mutation      | The reader is advanced destructively                                                           |
| Emitted events      | None                                                                                           |
| Throws / errors     | Explicit protocol errors are thrown for malformed frames; BSON/runtime errors can also surface |
| Cleanup / lifecycle | Reader ownership remains with the caller                                                       |
| Runtime             | Requires a reader implementing the contract below plus `#bson`                                 |

##### **Reader contract**

| Reader method    | Used for                                                    | Must consume bytes? |
| ---------------- | ----------------------------------------------------------- | ------------------- |
| `peekInt32LE()`  | Looking ahead at message, section, or BSON sizes            | No                  |
| `readInt32LE()`  | Reading message length, `requestId`, `responseTo`, `opCode` | Yes                 |
| `readUInt32LE()` | Reading flags                                               | Yes                 |
| `readUInt8()`    | Reading section kinds and CString bytes                     | Yes                 |
| `readBytes(n)`   | Reading BSON body bytes and sequence document bytes         | Yes                 |
| `skip(n)`        | Skipping section size fields and checksum trailers          | Yes                 |

##### **What it does**

Reads one `OP_MSG` from a streaming/destructive reader and returns:

* header metadata (`requestId`, `responseTo`, `flags`)
* merged BSON body fields from Section Kind `0`
* raw batch arrays from Section Kind `1` when that path succeeds

##### **Exact behavior**

* Validates header length and opcode
* Reads flags
* If the checksum-present bit is set, subtracts 4 bytes from the remaining section budget and skips the trailing checksum without verifying it
* Deserializes Kind `0` eagerly with `BSON.deserialize(...)`
* Attempts to classify Kind `1` identifiers as cursor `firstBatch` or `nextBatch`
* Attaches batch arrays under `body.cursor.firstBatch` and/or `body.cursor.nextBatch`
* Returns a new object built as `{ requestId, responseTo, flags, ...body }`

##### **Protocol errors thrown directly by this method**

| Condition                                              | Error text                                                                          |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Header length does not match provided `expectedLength` | `Protocol: message length mismatch (header=${msgLength}, framed=${expectedLength})` |
| Header length is structurally invalid                  | `Protocol: invalid message length ${msgLength}`                                     |
| Opcode is not `OP_MSG`                                 | `Protocol: Unsupported OpCode ${opCode}. Only OP_MSG (2013) is supported.`          |
| Kind `0` section too short to contain a BSON size      | `Protocol: truncated Kind 0 section`                                                |
| Kind `0` BSON size is invalid                          | `Protocol: invalid BSON size ${bsonSize}`                                           |
| Kind `1` section too short to contain its size         | `Protocol: truncated Kind 1 section`                                                |
| Kind `1` section size is invalid                       | `Protocol: invalid section size ${sectionSize}`                                     |
| CString in Kind `1` does not terminate in bounds       | `Protocol: unterminated CString`                                                    |
| Sequence BSON payload is truncated                     | `Protocol: truncated BSON in document sequence`                                     |
| Sequence document size is invalid                      | `Protocol: invalid document size ${docSize}`                                        |
| Section kind is not recognized                         | `Protocol: Unknown Section Kind ${kind}`                                            |

##### **Additional runtime errors that can surface**

| Source                              | Condition                                   | Visible behavior                                                                                                          |
| ----------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `BSON.deserialize(...)`             | Malformed or incompatible BSON bytes        | Error from the BSON dependency                                                                                            |
| Active Kind `1` identifier matching | Any executed Kind `1` path in this snapshot | JavaScript `ReferenceError` because `ID_CURSOR_FIRST_BATCH` / `ID_CURSOR_NEXT_BATCH` are not defined in active file scope |

##### **Snapshot caveats**

> **Warning**
> The active bottom `decodeFromReader()` references `ID_CURSOR_FIRST_BATCH` and `ID_CURSOR_NEXT_BATCH`, but those names are commented out in file scope rather than defined. As written, entering the active Kind `1` path raises a JavaScript `ReferenceError`.

> **Warning**
> The earlier shadowed version of `decodeFromReader()` used `_ensureBsonBuffer()` and generic `_assignSequence()` logic. The active bottom method no longer does that.

> **Note**
> The active bottom method passes `reader.readBytes(bsonSize)` directly to `BSON.deserialize()` for Kind `0`. It does **not** normalize iovec-style values with `_ensureBsonBuffer()` first.

##### **Normalization behavior**

Very little. The method:

* deserializes the Section Kind `0` BSON document
* passes body fields through unchanged
* does not normalize MongoDB result semantics
* does not verify checksums
* does not materialize cursor batch documents into objects

##### **Input and output mutation**

* The `reader` is consumed destructively
* A new top-level result object is returned
* Nested structures inside the body are reused from the deserialized body object

##### **Non-obvious behaviors**

| Behavior                                             | Practical effect                                                                                      |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Body is spread after header metadata                 | Body keys can overwrite `requestId`, `responseTo`, or `flags` in the returned object                  |
| No explicit guard against multiple Kind `0` sections | A later Kind `0` body would replace the earlier `body` variable                                       |
| If no body is decoded                                | Returned object is header-only; any collected batch arrays are not returned unless attached to a body |
| Checksum bit is honored only for skipping            | No checksum validation is performed                                                                   |

##### **Example: decoding from a minimal reader**

```js picker
import { WireProtocol } from '#rawmongoo';

function makeReader(buffer) {
  let offset = 0;

  return {
    peekInt32LE() {
      return buffer.readInt32LE(offset);
    },
    readInt32LE() {
      const v = buffer.readInt32LE(offset);
      offset += 4;
      return v;
    },
    readUInt32LE() {
      const v = buffer.readUInt32LE(offset);
      offset += 4;
      return v;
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
    }
  };
}

const protocol = new WireProtocol();
const wire = protocol.encode({ hello: 1, $db: 'admin' }, { requestId: 42 });

const msg = protocol.decodeFromReader(makeReader(wire), wire.length);

console.log(msg.hello);      // 1
console.log(msg.requestId);  // 42
```

---

#### **2.5 `decode(buffer)`**

```js picker
decode(buffer)
```

##### **Aspect summary**

| Aspect              | Details                                                                                        |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| Parameters          | `buffer`: one complete `OP_MSG` frame as a `Buffer`                                            |
| Returns             | Decoded message object                                                                         |
| Side effects        | Creates an internal `BufferReader`; eagerly materializes top-level cursor batches after decode |
| State changes       | No intentional mutation of `WireProtocol` instance state                                       |
| Input mutation      | None; the input `Buffer` is read, not mutated                                                  |
| Emitted events      | None                                                                                           |
| Throws / errors     | Explicit errors for non-`Buffer` / too-short input, plus all `decodeFromReader()` errors       |
| Cleanup / lifecycle | None                                                                                           |
| Runtime             | Requires `Buffer`                                                                              |

##### **What it does**

Convenience entry point for decoding a contiguous, already-complete message buffer.

Internally it:

1. Verifies the input is a `Buffer`
2. Verifies `buffer.length >= 16`
3. Wraps the buffer in the internal `BufferReader`
4. Calls `decodeFromReader(reader, buffer.length)`
5. Calls `materializeCursorBatches(msg)`
6. Returns the decoded message

##### **Direct errors thrown by this method**

| Condition                             | Error text                          |
| ------------------------------------- | ----------------------------------- |
| Input is not a `Buffer`               | `Protocol: buffer must be a Buffer` |
| Input length is shorter than 16 bytes | `Protocol: Message too short`       |

##### **Additional errors**

Everything documented for `decodeFromReader()` can also surface here.

##### **Important notes**

> **Note**
> `decode(buffer)` requires `buffer.length` to exactly match the frame length stored in the message header, because it passes `buffer.length` as `expectedLength`.

> **Tip**
> For body-only or otherwise contiguous full frames, this is the least surprising decode entry point in this source snapshot because the internal `BufferReader` always returns contiguous `Buffer` subarrays.

> **Warning**
> This method still uses the active bottom `decodeFromReader()`, so the Kind `1` snapshot caveat still applies.

##### **Normalization behavior**

This method adds one extra normalization step beyond `decodeFromReader()`:

* it calls `materializeCursorBatches(msg)` after decode

That means top-level `cursor.firstBatch` / `cursor.nextBatch` arrays are eagerly converted from raw `Buffer` entries into JavaScript objects **when** the active materializer recognizes them.

##### **Example: round-trip body-only request**

```js picker
import { WireProtocol } from '#rawmongoo';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 7 }
);

const msg = protocol.decode(wire);

console.log(msg.requestId); // 7
console.log(msg.ping);      // 1
console.log(msg.$db);       // 'admin'
```

---

#### **2.6 `materializeCursorBatches(msg)`**

```js picker
materializeCursorBatches(msg)
```

##### **Aspect summary**

| Aspect              | Details                                                                                      |
| ------------------- | -------------------------------------------------------------------------------------------- |
| Parameters          | `msg`: decoded message-like object                                                           |
| Returns             | The same `msg` reference                                                                     |
| Side effects        | Mutates `msg.cursor.firstBatch` and/or `msg.cursor.nextBatch` in place                       |
| State changes       | No mutation of `WireProtocol` instance state                                                 |
| Input mutation      | Yes; batch array elements are replaced with deserialized objects                             |
| Emitted events      | None                                                                                         |
| Throws / errors     | No explicit protocol-level throws; BSON errors can surface while deserializing batch entries |
| Cleanup / lifecycle | None                                                                                         |
| Runtime             | Requires `#bson` if materialization actually occurs                                          |

##### **What it does**

Looks for this shape:

```js picker
msg.cursor.firstBatch
msg.cursor.nextBatch
```

If either property is an array, it passes that array to the active `_materializeBatch()`.

##### **Exact behavior**

* If `msg` is falsy, returns it unchanged
* If `msg.cursor` is missing or not an object, returns `msg` unchanged
* If `cursor.firstBatch` is an array, replaces it with `_materializeBatch(cursor.firstBatch)`
* If `cursor.nextBatch` is an array, replaces it with `_materializeBatch(cursor.nextBatch)`
* Returns the original `msg` reference

##### **What the active `_materializeBatch()` actually does**

The active bottom implementation:

* assumes `batch` is an array
* returns the array immediately if it is empty
* returns the array immediately if `batch[0]` is **not** a `Buffer`
* otherwise iterates the array and replaces each `Buffer` entry with `BSON.deserialize(v)`

##### **Practical consequences**

| Situation                                                                | Result                                             |
| ------------------------------------------------------------------------ | -------------------------------------------------- |
| Batch contains `Buffer[]`                                                | Entries are converted to objects                   |
| Batch is already `Object[]`                                              | Left unchanged                                     |
| Batch is empty                                                           | Left unchanged                                     |
| Batch contains iovec-like objects instead of `Buffer` as the first entry | Left unchanged by the active bottom implementation |
| Batch is mixed and starts with a non-`Buffer`                            | Entire batch is left unchanged                     |

##### **Normalization behavior**

Only top-level cursor batches are normalized, and only through the active `_materializeBatch()` rules above. Generic document sequences elsewhere in a decoded body are ignored by this method.

##### **Important note**

> **Note**
> This method returns `msg`, **not** `this`. It is not chainable on the `WireProtocol` instance.

##### **Example**

```js picker
import BSON from '#bson';
import { WireProtocol } from '#rawmongoo';

const protocol = new WireProtocol();

const msg = {
  cursor: {
    firstBatch: [
      BSON.serialize({ _id: 1, name: 'Ada' })
    ],
    nextBatch: []
  }
};

protocol.materializeCursorBatches(msg);

console.log(msg.cursor.firstBatch[0].name); // 'Ada'
```

---

### **3. Important Internal Machinery**

#### **3.1 Internal symbols table**

| Symbol                                     | Kind            | Used by the active public path?             | Purpose                                                           | Notes                                              |
| ------------------------------------------ | --------------- | ------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------- |
| `BufferReader`                             | Internal class  | Yes, by `decode(buffer)`                    | Minimal destructive reader over one contiguous `Buffer`           | Not exported                                       |
| `isIovec(v)`                               | File helper     | No, not by the active bottom public methods | Detects `{ __iovec: 1, parts: [...] }` shapes                     | Still relevant to unused helpers                   |
| `_materializeBatch(batch)`                 | Internal method | Yes                                         | Buffer-batch materialization                                      | Active bottom version is the one that runs         |
| `_assignSequence(body, identifier, docs)`  | Internal method | No                                          | Generic assignment of sequence docs, including dotted identifiers | Bypassed by the active bottom `decodeFromReader()` |
| `_readCStringIdentifier(reader, maxBytes)` | Internal method | No                                          | CString parsing with fast-path identifier matching                | Bypassed by the active bottom `decodeFromReader()` |
| `_ensureBsonBuffer(view)`                  | Internal method | No                                          | Converts Buffer/iovec-like views into a `Buffer`                  | Bypassed by the active bottom `decodeFromReader()` |
| `_coalesceIovecToScratch(iovec)`           | Internal method | No                                          | Coalesces iovec parts using a reusable slab or exact allocation   | Returns temporary contiguous buffers               |

#### **3.2 `BufferReader`**

`BufferReader` is a tiny compatibility adapter used only by `decode(buffer)`.

##### **Behavior summary**

| Method           | Behavior                                           |
| ---------------- | -------------------------------------------------- |
| `peekInt32LE()`  | Reads `int32` at current offset without advancing  |
| `readInt32LE()`  | Reads `int32` and advances by 4                    |
| `readUInt32LE()` | Reads `uint32` and advances by 4                   |
| `readUInt8()`    | Reads one byte and advances by 1                   |
| `readBytes(n)`   | Returns `buffer.subarray(...)` and advances by `n` |
| `skip(n)`        | Advances by `n`                                    |

Because `readBytes(n)` always returns a contiguous `Buffer` subarray, `decode(buffer)` avoids the iovec-normalization risk that exists in the active bottom `decodeFromReader()`.

#### **3.3 `_assignSequence(body, identifier, docs)`**

Internal helper for attaching decoded sequence docs to the body.

##### **Behavior**

* If `identifier` is `"firstBatch"` or `"nextBatch"`, writes to `body.cursor[identifier]`
* If `identifier` contains dots, creates nested objects along the path
* Otherwise writes `body[identifier] = docs`

##### **Why it matters**

This is the more generic sequence-assignment path, but the active bottom `decodeFromReader()` no longer uses it.

#### **3.4 `_readCStringIdentifier(reader, maxBytes)`**

Internal CString parser that:

* reads bytes until `0x00`
* refuses to read beyond `maxBytes`
* grows `_idScratch` when needed
* fast-matches the byte sequences for `firstBatch` and `nextBatch`
* otherwise decodes the identifier as UTF-8

##### **Return shape**

```js picker
{ identifier, bytesRead }
```

This is another helper left behind from the earlier, more generic reader-based decode implementation.

#### **3.5 `_ensureBsonBuffer(view)`**

Normalizes a BSON view before deserialization:

* returns the value unchanged when it is already a `Buffer`
* coalesces iovec-like values with `_coalesceIovecToScratch(iovec)`
* otherwise throws:

```js picker
Protocol: expected BSON buffer view
```

The active bottom `decodeFromReader()` does **not** call this helper.

#### **3.6 `_coalesceIovecToScratch(iovec)`**

Internal coalescing helper for iovec-like values.

##### **Behavior**

| Case                        | Result                                                              |
| --------------------------- | ------------------------------------------------------------------- |
| `iovec.length === 0`        | Returns `Buffer.allocUnsafe(0)`                                     |
| `iovec.length > 256 * 1024` | Allocates and returns an exact-sized `Buffer`                       |
| Smaller iovec               | Reuses or allocates `_slab`, returns a subarray view into that slab |

##### **Why it matters**

This helper is intended for short-lived BSON deserialize inputs. For small coalesces it can return a borrowed view into internal scratch memory, which is one reason it should be treated as internal-only machinery.

---

### **4. Not Part of the Stable API**

The following symbols are implementation details and should not be treated as stable application API:

| Symbol                                                 | Role                                   |
| ------------------------------------------------------ | -------------------------------------- |
| `OP_MSG`                                               | Fixed opcode constant (`2013`)         |
| `FLAG_CHECKSUM_PRESENT`                                | Decode-side checksum bit               |
| `FLAG_MORE_TO_COME`                                    | Flag bit written by `encode()`         |
| `FLAG_EXHAUST_ALLOWED`                                 | Flag bit written by `encode()`         |
| `ID_FIRST_BATCH_BYTES` / `ID_NEXT_BATCH_BYTES`         | Earlier fast-path identifier constants |
| `DEFAULT_SLAB_BYTES` / `MAX_SLAB_BYTES`                | Scratch coalescing thresholds          |
| `requestCounter`, `_idScratch`, `_slab`, `_slabOffset` | Mutable instance internals             |
| All underscore-prefixed methods                        | Internal implementation details        |

> **Warning**
> The file also contains commented-out `ID_CURSOR_*` declarations while the active bottom `decodeFromReader()` still references `ID_CURSOR_FIRST_BATCH` / `ID_CURSOR_NEXT_BATCH`. That mismatch is part of the current source snapshot and should be treated as an implementation issue, not as supported API.



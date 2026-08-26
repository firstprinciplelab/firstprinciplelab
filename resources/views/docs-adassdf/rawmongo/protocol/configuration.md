---
title: Configuration
description: CHAPTER 3 — Configuration, Flags, and Decode/Encode Behavior
section: rawmongo-protocol
docPath: rawmongo/protocol
category: Configuration
sourceFile: src/rawmongo/core/protocol.js
# tags: [rawmongo, protocol, op-msg, wire-protocol]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`protocol.js` has a deliberately small configuration surface. There are **no constructor options**, **no global setters**, and **no package-level configuration hooks**. Almost all behavior is controlled per call through `encode(command, options)`, through the reader contract passed into `decodeFromReader(reader, expectedLength)`, and through surrounding integration code in `pool.js` and `cursor.js`.

> **Note**
> ✅ Confirmed: the effective behavior in this file comes from the **last** definitions of `decodeFromReader()`, `materializeCursorBatches()`, and `_materializeBatch()`.

> **Warning**
> ⚠️ This source snapshot contains duplicate method definitions plus a live Section Kind `1` decode issue. The configuration details below describe the **actual effective code**, not the earlier shadowed helpers.

---

### **1. Configuration Model**

#### **1.1 Configuration surfaces**

| Surface                             | Where it is defined                                | Consumed by                       | Default                                               | Notes                                                                     |
| ----------------------------------- | -------------------------------------------------- | --------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------- |
| Constructor config                  | `new WireProtocol()`                               | `WireProtocol`                    | None                                                  | No parameters are accepted                                                |
| Encode options                      | `encode(command, options)`                         | `WireProtocol.encode()`           | Per-option defaults                                   | This is the main configuration surface                                    |
| Decode framing guard                | `decodeFromReader(reader, expectedLength)`         | `WireProtocol.decodeFromReader()` | Optional                                              | Only used to validate framed length                                       |
| Buffer decode                       | `decode(buffer)`                                   | `WireProtocol.decode()`           | No options                                            | Convenience path                                                          |
| Eager vs lazy batch materialization | `options.lazyDocuments` in surrounding driver code | `pool.js` / `cursor.js`           | Eager for normal command paths, lazy for cursor paths | **Not** a protocol option, but it affects how decoded batches are exposed |

#### **1.2 What is not configurable**

| Capability                                          | Status in this module | Notes                                                       |
| --------------------------------------------------- | --------------------- | ----------------------------------------------------------- |
| Constructor tuning                                  | Not supported         | No constructor parameters exist                             |
| Global protocol flags                               | Not supported         | No static/global configuration API                          |
| Alternate opcodes                                   | Not supported         | Only `OP_MSG` is encoded/decoded                            |
| Checksum writing                                    | Not supported         | Decode can skip a checksum trailer; encode never writes one |
| Checksum verification                               | Not supported         | Checksum is skipped, not validated                          |
| Compression                                         | Not supported         | No compression/decompression path in this file              |
| Custom `responseTo` on outgoing requests            | Not supported         | Encode always writes `0` for client requests                |
| Multiple explicit Section Kind `1` blocks on encode | Not supported         | Encode can write at most one sequence section               |

---

### **2. Constructor and Instance-Level Defaults**

#### **2.1 Constructor behavior**

```js picker
const protocol = new WireProtocol();
```

The constructor accepts no arguments and initializes these instance fields:

| Field            |            Initial value | Purpose                                    |
| ---------------- | -----------------------: | ------------------------------------------ |
| `requestCounter` |                      `0` | Source for auto-generated request IDs      |
| `_idScratch`     | `Buffer.allocUnsafe(64)` | Internal identifier parsing scratch buffer |
| `_slab`          |                   `null` | Internal iovec coalescing slab             |
| `_slabOffset`    |                      `0` | Offset into `_slab`                        |

##### **Implications**

* There is **no user-facing constructor configuration**.
* Reuse is expected; the instance is stateful.
* Request ID generation depends on instance lifetime.

> **Note**
> The file comment says the class is “Completely stateless,” but the executable code clearly maintains mutable instance state.

---

### **3. Encode Options Deep Dive**

#### **3.1 Options table**

`encode(command, options = {})` recognizes only the following keys:

| Option           | Type            | Default            | What it changes                    | Notes                                               |                    |                                        |
| ---------------- | --------------- | ------------------ | ---------------------------------- | --------------------------------------------------- | ------------------ | -------------------------------------- |
| `requestId`      | `number`        | `options.requestId |                                    | nextRequestId()`                                    | Header `requestId` | Falsy `0` is treated as “not provided” |
| `documents`      | `Array<object>` | Omitted            | Adds Section Kind `1`              | Ignored unless non-empty and `identifier` is truthy |                    |                                        |
| `identifier`     | `string`        | Omitted            | CString label for Section Kind `1` | Typical value is `"documents"`                      |                    |                                        |
| `moreToCome`     | `boolean`       | `false`            | Sets flag bit `1 << 1`             | No additional behavior in this file                 |                    |                                        |
| `exhaustAllowed` | `boolean`       | `false`            | Sets flag bit `1 << 16`            | No additional behavior in this file                 |                    |                                        |

Unknown keys are ignored.

#### **3.2 `requestId`**

##### **Exact default**

If `options.requestId` is falsy, `encode()` calls:

```js picker
this.nextRequestId()
```

That means these values are **not preserved**:

```js picker
{ requestId: 0 }
{ requestId: null }
{ requestId: undefined }
{ requestId: false }
```

##### **Exact behavior**

* `requestId` is written into the standard MongoDB header.
* `responseTo` is always written as `0`.
* The instance counter advances only when the final `requestId` was not truthy.

##### **Important integration detail**

In normal driver usage, `pool.js` resolves the request ID **before** calling `encode()`:

```js picker
const requestId = options.requestId || protocol.nextRequestId();
const buffer = protocol.encode(doc, { ...options, requestId });
```

That means:

* request ID generation usually happens in the connection layer first
* `encode()` typically receives an already-populated `requestId`
* the counter is not incremented twice

> **Warning**
> `requestId: 0` is not a stable override. Both `pool.js` and `encode()` use truthy checks, not `??` or explicit `undefined` checks.

#### **3.3 `documents` + `identifier`**

These two options control whether a Section Kind `1` document sequence is emitted.

##### **When Section Kind `1` is written**

A sequence section is encoded only when all of the following are true:

```js picker
options.documents &&
options.documents.length > 0 &&
options.identifier
```

##### **What this means in practice**

* `documents: []` does not emit a sequence section.
* `identifier: ''` does not emit a sequence section.
* `documents` without `identifier` does not emit a sequence section.
* `identifier` without non-empty `documents` does not emit a sequence section.

##### **Wire layout of Section Kind `1`**

```text picker
+---------+-------------------+----------------------+------------------+
| 1 byte  | 4 bytes int32     | CString identifier   | BSON docs...     |
| kind=1  | section size      | utf8 + 0x00          | back-to-back     |
+---------+-------------------+----------------------+------------------+
```

The encoded `section size` includes:

* the 4-byte size field itself
* the identifier bytes plus the NUL terminator
* all BSON document bytes

It does **not** include the leading 1-byte section kind.

##### **Actual RawMongo usage**

`collection.js` uses this pattern for insert batches:

```js picker
const cmd = {
  insert: this.collectionName,
  ordered: options.ordered ?? true,
};

await this.execute(cmd, {
  documents: preparedDocs,
  identifier: "documents",
});
```

That is the important distinction:

* command fields such as `insert` and `ordered` stay in the **body document**
* actual documents go into the **protocol sequence section**

> **Note**
> `WireProtocol` does not move fields out of the body for you. If the caller puts a large `documents` array inside the command body and also passes `options.documents`, both are independent inputs.

#### **3.4 `moreToCome` and `exhaustAllowed`**

These are the only outgoing flag controls recognized by `encode()`.

| Flag option      |       Bit | Default | Encode behavior                         |
| ---------------- | --------: | ------- | --------------------------------------- |
| `moreToCome`     |  `1 << 1` | `false` | Bit is OR’d into the 32-bit flags field |
| `exhaustAllowed` | `1 << 16` | `false` | Bit is OR’d into the 32-bit flags field |

##### **What this module proves**

* The bits are written.
* No additional encode-side or decode-side policy is attached to them in this file.

##### **What this module does not prove**

* Any higher-level state machine for exhaust mode
* Special response handling tied to `moreToCome`
* Automatic streaming semantics beyond raw flag writing

#### **3.5 Non-options that are commonly mistaken for protocol options**

| Name                                               | Where it belongs                | Consumed by protocol? | Notes                                                      |
| -------------------------------------------------- | ------------------------------- | --------------------- | ---------------------------------------------------------- |
| `lazyDocuments`                                    | Connection/cursor integration   | No                    | Used by `pool.js` and `cursor.js`                          |
| `ordered`                                          | Command body                    | No                    | Regular MongoDB command field                              |
| `$db`                                              | Command body                    | No                    | Must be part of the command document, not protocol options |
| `readConcern`, `comment`, `batchSize`, `collation` | Command body / higher-level API | No                    | Forwarded as command fields, not protocol settings         |

---

### **4. Exact Encode Layout**

#### **4.1 Message structure**

Every outgoing frame built by `encode()` has this structure:

```text picker
+----------------------+----------------------------------------------+
| Standard Header      | 16 bytes                                     |
| - messageLength      | int32 LE                                     |
| - requestId          | int32 LE                                     |
| - responseTo         | int32 LE (always 0 on outgoing client msgs)  |
| - opCode             | int32 LE (always 2013 / OP_MSG)              |
+----------------------+----------------------------------------------+
| flags                | uint32 LE                                    |
+----------------------+----------------------------------------------+
| section kind 0       | 1 byte (always written)                      |
| section 0 body       | BSON.serialize(command)                      |
+----------------------+----------------------------------------------+
| section kind 1       | optional                                     |
| section 1 payload    | identifier + sequence docs                   |
+----------------------+----------------------------------------------+
```

#### **4.2 Ordering rules**

`encode()` always writes sections in this order:

1. Section Kind `0`
2. Optional Section Kind `1`

There is no support for:

* multiple sequence sections
* reordering sections
* omitting Section Kind `0`

#### **4.3 Fixed values**

| Field            | Value written by `encode()` |
| ---------------- | --------------------------- |
| `opCode`         | `2013`                      |
| `responseTo`     | `0`                         |
| checksum flag    | Never set                   |
| checksum trailer | Never written               |

#### **4.4 Example**

```js picker
import { WireProtocol } from './src/rawmongo/core/protocol.js';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  {
    requestId: 41,
    moreToCome: false,
    exhaustAllowed: false
  }
);
```

---

### **5. Decode Controls and Behavior**

#### **5.1 Reader-based decode**

```js picker
decodeFromReader(reader, expectedLength)
```

This is the zero-copy transport-oriented entry point used by the connection layer.

##### **Reader contract**

| Method           | Required | Purpose                                           |
| ---------------- | -------- | ------------------------------------------------- |
| `peekInt32LE()`  | Yes      | Look ahead at upcoming message/BSON sizes         |
| `readInt32LE()`  | Yes      | Read signed 32-bit LE integers                    |
| `readUInt32LE()` | Yes      | Read unsigned 32-bit LE integers                  |
| `readUInt8()`    | Yes      | Read section kind bytes and CString bytes         |
| `readBytes(n)`   | Yes      | Read raw bytes for BSON bodies/docs               |
| `skip(n)`        | Yes      | Skip fixed-size regions such as checksum trailers |

##### **`expectedLength`**

This is an optional framing guard.

| Case                                         | Behavior                                                            |
| -------------------------------------------- | ------------------------------------------------------------------- |
| `expectedLength` omitted                     | Decode trusts the header length except for minimum sanity checks    |
| `expectedLength` provided and matches header | Decode continues                                                    |
| `expectedLength` provided and differs        | Throws `Protocol: message length mismatch (header=..., framed=...)` |

In `pool.js`, the connection peeks the message length first, then passes that same framed length into `decodeFromReader()`.

#### **5.2 Buffer-based decode**

```js picker
decode(buffer)
```

This is the simpler compatibility/test path.

##### **Behavior**

* Requires a `Buffer`
* Requires `buffer.length >= 16`
* Wraps the input in the internal `BufferReader`
* Calls `decodeFromReader(reader, buffer.length)`
* Calls `materializeCursorBatches(msg)` afterward

##### **Practical result**

For contiguous frames, this path is simpler and more predictable than the streaming reader path because `BufferReader.readBytes()` always returns a `Buffer` subarray.

---

### **6. Decode Semantics by Section Type**

#### **6.1 Header decode**

Both decode paths read the standard header fields:

| Field           | Decode behavior                                     |
| --------------- | --------------------------------------------------- |
| `messageLength` | Read first; optionally compared to `expectedLength` |
| `requestId`     | Returned in output object                           |
| `responseTo`    | Returned in output object                           |
| `opCode`        | Must equal `2013`, otherwise error                  |
| `flags`         | Returned in output object                           |

#### **6.2 Checksum flag behavior**

The decode path checks:

```js picker
const hasChecksum = (flags & FLAG_CHECKSUM_PRESENT) !== 0;
```

If set:

* 4 bytes are removed from the remaining section budget
* 4 trailing bytes are skipped after section parsing

What does **not** happen:

* checksum validation
* checksum calculation
* checksum exposure to callers

> **Note**
> Encode never writes a checksum trailer, but decode can tolerate an incoming checksum trailer by skipping it.

#### **6.3 Section Kind `0`**

Section Kind `0` is treated as the main BSON body.

##### **Behavior**

* Must have at least 4 bytes available for a BSON size
* BSON size must be `>= 5`
* BSON size must fit inside the remaining section bytes
* The bytes are deserialized with `BSON.deserialize(...)`
* The resulting object becomes `body`

##### **Returned shape**

The final return value is:

```js picker
{
  requestId,
  responseTo,
  flags,
  ...body
}
```

##### **Consequence**

A body field named `requestId`, `responseTo`, or `flags` would overwrite the header-derived value in the returned object.

#### **6.4 Section Kind `1`**

The active bottom `decodeFromReader()` attempts to parse Kind `1` as a cursor batch sequence by matching the identifier bytes against `firstBatch` / `nextBatch` markers.

##### **Intended flow in the active method**

Textually, the method tries to:

1. read the section size
2. read the identifier CString
3. classify it as first-batch or next-batch
4. collect raw BSON document buffers
5. attach them under `body.cursor.firstBatch` or `body.cursor.nextBatch`

##### **Effective source-snapshot problem**

The active method references these identifiers:

```js picker
ID_CURSOR_FIRST_BATCH
ID_CURSOR_NEXT_BATCH
```

Those names are **not defined** in live file scope. The only defined byte constants are:

```js picker
ID_FIRST_BATCH_BYTES
ID_NEXT_BATCH_BYTES
```

##### **Practical consequence**

If the active bottom Kind `1` reader path is entered in this snapshot, it should be treated as broken.

> **Warning**
> ✅ Confirmed: Kind `1` **encoding** exists.
> ⚠️ Effective Kind `1` **decoding** in the active bottom `decodeFromReader()` is not safe in this snapshot because it references undefined constants.

##### **Why this matters**

* `encode()` can emit Section Kind `1`
* `decode(buffer)` and `decodeFromReader()` both rely on the same active Kind `1` logic
* encode/decode symmetry for document sequences is therefore not guaranteed in this source snapshot

---

### **7. Lazy vs Eager Materialization**

#### **7.1 Where eager/lazy behavior is actually controlled**

`WireProtocol` itself does not accept a `lazyDocuments` option. The surrounding driver chooses whether to materialize decoded batch entries.

| Layer                         | Behavior                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `pool.js` normal command path | Calls `protocol.materializeCursorBatches(msg)` unless `lazyDocuments === true` |
| `cursor.js`                   | Forces `lazyDocuments: true` for initialize and getMore requests               |
| `cursor.next()`               | Deserializes each batch document lazily when consumed                          |

#### **7.2 Effective behavior matrix**

| Entry path                    | Section `0` body                | Cursor batches                               | Notes                                                |
| ----------------------------- | ------------------------------- | -------------------------------------------- | ---------------------------------------------------- |
| `decode(buffer)`              | Eager BSON deserialize          | Then eager `materializeCursorBatches()`      | Best path for contiguous full-frame decode           |
| `decodeFromReader()` alone    | Eager BSON deserialize for body | Leaves batch entries raw                     | Caller decides whether to materialize                |
| `pool.js` normal command path | Reader-based decode             | Eager materialization unless `lazyDocuments` | Preserves object-returning behavior when it succeeds |
| `cursor.js` path              | Reader-based decode             | Leaves batch entries raw                     | `next()` deserializes one doc at a time              |

#### **7.3 What the active `materializeCursorBatches()` actually handles**

The effective bottom implementation materializes only when:

* the batch is an array
* the batch is non-empty
* `batch[0]` is a `Buffer`

Then it loops through the array and deserializes only entries that are `Buffer` instances.

##### **Implications**

| Batch shape                                                        | Result                                                             |
| ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `[]`                                                               | No change                                                          |
| `Buffer[]`                                                         | Entries become objects                                             |
| `Object[]`                                                         | No change                                                          |
| first entry is not a `Buffer`                                      | Whole batch is returned as-is                                      |
| mixed array with first entry `Buffer` and later iovec-like entries | `Buffer` entries are materialized; non-`Buffer` entries remain raw |

> **Warning**
> The earlier shadowed `_materializeBatch()` handled iovec inputs. The active bottom `_materializeBatch()` does not.

---

### **8. Effective Behavior in This Source Snapshot**

This section separates **confirmed working behavior** from **current edge-case issues created by the active bottom overrides**.

#### **8.1 Confirmed body-only behavior**

| Scenario                                                   | Status      | Notes                                                |
| ---------------------------------------------------------- | ----------- | ---------------------------------------------------- |
| Encode body-only `OP_MSG`                                  | ✅ Confirmed | Stable in current file                               |
| Decode contiguous body-only `Buffer` with `decode(buffer)` | ✅ Confirmed | Uses `BufferReader`, then eager materialization pass |
| Reader-based decode when Section `0` bytes are contiguous  | ✅ Confirmed | `BSON.deserialize` receives a `Buffer`               |

#### **8.2 Current decode caveats**

| Scenario                                               | Status                                         | Why                                                                                                                                   |
| ------------------------------------------------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Reader-based decode when Section `0` BSON spans chunks | ⚠️ Risky / likely broken                       | Active bottom `decodeFromReader()` passes `reader.readBytes(bsonSize)` directly to `BSON.deserialize()` without `_ensureBsonBuffer()` |
| Active Kind `1` decode path                            | ⚠️ Broken in this snapshot                     | References undefined `ID_CURSOR_FIRST_BATCH` / `ID_CURSOR_NEXT_BATCH`                                                                 |
| Eager materialization of iovec-backed batch entries    | ⚠️ Incomplete in current bottom implementation | Active `_materializeBatch()` only fast-paths `Buffer`-headed arrays                                                                   |

#### **8.3 Why these caveats exist**

The file still contains earlier helper methods that would have addressed these cases:

| Helper                        | What it would solve                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------ |
| `_ensureBsonBuffer()`         | Normalizing iovec-backed BSON bodies before deserializing                                  |
| `_readCStringIdentifier()`    | Safe identifier parsing and `firstBatch`/`nextBatch` matching using defined byte constants |
| `_assignSequence()`           | Generic assignment of decoded sequence docs                                                |
| earlier `_materializeBatch()` | Deserializing both `Buffer` and iovec entries                                              |

Those helpers remain in the class, but the later bottom overrides are the active code paths.

---

### **9. Configuration Recipes**

#### **9.1 Stable body-only encode**

```js picker
import { WireProtocol } from './src/rawmongo/core/protocol.js';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 7 }
);
```

Use this pattern for:

* protocol tests
* header verification
* simple command frames

#### **9.2 Insert command with document sequence**

```js picker
import { WireProtocol } from './src/rawmongo/core/protocol.js';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { insert: 'users', ordered: true, $db: 'app' },
  {
    identifier: 'documents',
    documents: [
      { name: 'Ada' },
      { name: 'Grace' }
    ]
  }
);
```

Use this pattern when large document arrays should be carried as a Section Kind `1` sequence instead of living inside the command body.

#### **9.3 Framed reader decode with mismatch protection**

```js picker
const msgLength = reader.peekInt32LE();
const msg = protocol.decodeFromReader(reader, msgLength);
```

This is the pattern RawMongo’s connection layer uses to guard against framed-length/header-length disagreement.

#### **9.4 Lazy cursor materialization is external**

```js picker
// Protocol itself does not consume lazyDocuments.
// The surrounding driver code does.
const response = await client.executeCommand(dbName, cmd, {
  lazyDocuments: true
});
```

That flag is meaningful only because:

* `pool.js` skips eager `materializeCursorBatches(msg)` when it sees `lazyDocuments: true`
* `cursor.js` later deserializes individual docs in `next()`

---

### **10. Recommended Usage Boundaries**

#### **10.1 Safe patterns**

* Reuse one `WireProtocol` instance per connection layer or test harness
* Use `encode()` for body-only commands freely
* Use `decode(buffer)` for contiguous protocol tests
* Pass `expectedLength` into `decodeFromReader()` when you already have framed boundaries

#### **10.2 Patterns to treat carefully in this snapshot**

* Relying on reader-based Section Kind `1` decode
* Assuming iovec-spanning body BSON is normalized before deserialize
* Assuming eager materialization will fully convert mixed/iovec-backed cursor batches

---

### **11. Chapter Summary**

`protocol.js` is configured almost entirely per call. The only true protocol options are `requestId`, `documents`, `identifier`, `moreToCome`, and `exhaustAllowed` on `encode()`, plus the optional framing guard `expectedLength` on `decodeFromReader()`. Everything else that looks like “configuration” lives outside the module, especially `lazyDocuments`, which is handled by `pool.js` and `cursor.js`.

The most important source-truth details are these:

* there are **no constructor options**
* outgoing messages are always **`OP_MSG`**
* checksum support is **decode-skip only**, not encode or verify
* Section Kind `1` **encoding exists**
* the active bottom Section Kind `1` **decode path is currently unsafe in this snapshot**
* reader-based decode no longer normalizes iovec-backed body BSON before calling `BSON.deserialize()`



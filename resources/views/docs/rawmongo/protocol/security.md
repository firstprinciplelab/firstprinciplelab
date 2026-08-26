---
title: Security
description: CHAPTER 7 — Security, Compatibility, FAQ, and Reference Appendix
section: rawmongo-protocol
docPath: rawmongo/protocol
category: Security
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This final chapter covers the operational boundaries of `protocol.js`: what security properties the code actually provides, what it leaves to higher layers, which runtimes it assumes, and the small set of facts you usually need when revisiting this file later.

> **Warning**
> `WireProtocol` is a **low-level transport codec**, not a policy layer. It serializes and deserializes MongoDB `OP_MSG` traffic. It does **not** validate whether a command is safe, authorized, or appropriate for your application.

> **Note**
> This chapter completes the planned 7-chapter set for `protocol.js`.

---

### **1. Security and Safety Notes**

#### **1.1 Security posture matrix**

| Area              | What the code does                                               | What the code does not do                                              | Operational meaning                                                       |
| ----------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Opcode surface    | Encodes and decodes only `OP_MSG`                                | Does not support legacy MongoDB opcodes                                | Narrower attack surface than a multi-opcode codec                         |
| Frame sanity      | Rejects impossible message lengths and unsupported opcodes       | Does not prove message authenticity                                    | Good corruption/desync defense, not cryptographic protection              |
| Checksum handling | Skips an incoming checksum trailer when the checksum flag is set | Does not verify the checksum and does not emit one on encode           | Integrity depends on TCP/TLS and MongoDB server behavior, not this module |
| Command handling  | Serializes any BSON-serializable command document it is given    | Does not validate command intent, field allowlists, or operator safety | Application validation must happen above the protocol layer               |
| Auth boundary     | Can carry SCRAM commands like any other command                  | Does not implement SCRAM itself                                        | Authentication belongs to `auth.js` and the connection layer              |
| Logging           | Emits no protocol logs or observer events by default             | Does not redact if you add your own logging                            | Any custom tracing must redact sensitive command fields                   |
| Lazy raw batches  | Can leave cursor docs as raw `Buffer` or iovec-like values       | Does not sanitize raw batch content                                    | Do not treat lazy batch payloads as application-safe objects              |
| Memory allocation | Uses `Buffer.allocUnsafe()` in hot paths for speed               | Does not zero-fill scratch/output allocations first                    | Safe only because the code writes the returned output before exposing it  |

#### **1.2 What this module protects against**

✅ **Confirmed**

* Invalid or suspicious frame lengths are rejected.
* Unsupported opcodes are rejected immediately.
* Unknown section kinds are rejected.
* Truncated BSON and malformed section sizes are rejected.
* The pool destroys the connection on decode failure, which is the right safety posture for a corrupted stream.

These are **protocol integrity checks**, not authorization checks.

#### **1.3 What this module does not protect against**

✅ **Confirmed**

* Malicious or unsafe command content
* Operator injection in user-built command documents
* Logging of secrets or auth payloads
* Checksum tampering
* Server-side privilege misuse
* Application-level data validation errors

If you pass this layer a dangerous command, it will serialize it.

#### **1.4 TLS and authentication boundaries**

`protocol.js` does not know whether the underlying socket is plain TCP or TLS. That decision is made in `pool.js`. Likewise, SCRAM-SHA-256 is implemented in `auth.js`, not in `protocol.js`.

##### **Practical consequence**

* Transport confidentiality is a **socket/pool** concern.
* Credential handling is a **client/auth** concern.
* `WireProtocol` is only the byte formatter/parser in the middle.

> **Note**
> When used through RawMongo’s driver path, credentials come from the MongoDB URI in `MongoClient.connect()`, and SCRAM payloads are sent as normal commands through `connection.command(...)`.

#### **1.5 Safe logging and redaction**

The protocol layer itself does not log anything. That is good by default. The risk appears when you add custom tracing around `encode()`, `decodeFromReader()`, or `Connection.command()`.

##### **Fields worth redacting**

| Field                             | Why                           |
| --------------------------------- | ----------------------------- |
| `payload`                         | Used by SCRAM auth commands   |
| `lsid`                            | Logical session identifier    |
| `txnNumber`                       | Transaction metadata          |
| `startTransaction` / `autocommit` | Transaction state details     |
| Full connection URI               | May contain username/password |

##### **Minimal redaction helper**

```js picker
function redactCommandForLogs(command) {
  if (!command || typeof command !== 'object') return command;

  const out = { ...command };

  if ('payload' in out) out.payload = '[redacted]';
  if ('lsid' in out) out.lsid = '[redacted]';
  if ('txnNumber' in out) out.txnNumber = '[redacted]';

  return out;
}
```

> **Warning**
> Do not log raw `saslStart` / `saslContinue` payloads in production diagnostics.

#### **1.6 Header/body collision safety**

The decoded return shape is:

```js picker
{
  requestId,
  responseTo,
  flags,
  ...body
}
```

That means a body document containing keys named `requestId`, `responseTo`, or `flags` will overwrite the header-derived values in the returned object.

##### **Why this matters**

This is not a transport exploit by itself, but it can confuse diagnostics, correlation checks, and any code that assumes those top-level properties always came from the wire header.

> **Warning**
> If you need trusted header metadata, capture it before shallow-spreading body fields or adjust the module to return `{ header, body }`.

#### **1.7 `allocUnsafe()` usage**

The file uses `Buffer.allocUnsafe()` for:

* `_idScratch`
* coalescing slabs
* section buffers
* final message buffers

This is a performance choice.

##### **Safety interpretation**

* Returned wire buffers are fully written before they are exposed.
* Scratch buffers are internal-only.
* You should not inspect or depend on unwritten scratch contents.

---

### **2. Compatibility and Runtime Assumptions**

#### **2.1 Runtime matrix**

| Requirement                   | Status                               | Why it matters                                                                      |
| ----------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------- |
| ESM-compatible runtime        | Required                             | The file uses `import` / `export` syntax                                            |
| `Buffer` support              | Required                             | Encoding, decoding, scratch buffers, and BSON views all depend on it                |
| `#bson` resolver              | Required                             | The file imports `BSON` from `#bson`                                                |
| Node-style driver environment | Required for integrated RawMongo use | The surrounding stack uses `node:net`, `node:tls`, `node:events`, and `node:crypto` |
| Package-root import           | Not available                        | `WireProtocol` is not re-exported from `src/rawmongo/index.js`                      |
| Legacy opcode compatibility   | Not supported                        | Only `OP_MSG` is handled                                                            |

#### **2.2 Import assumption**

Use a direct file import, not the package root.

```js picker
import { WireProtocol } from '#rawmongo';
```

This is because RawMongo’s top-level `index.js` exports driver, ORM, migration, cache, JWT, session, and GridFS surfaces, but not `WireProtocol`.

#### **2.3 Server/protocol compatibility**

| Assumption                                         | Effective behavior                   |
| -------------------------------------------------- | ------------------------------------ |
| Server replies are `OP_MSG`                        | Supported                            |
| Server or proxy expects non-`OP_MSG` traffic       | Unsupported                          |
| Incoming reply may include checksum trailer        | Supported only as “skip, not verify” |
| Message length is sane and within connection limit | Required                             |
| Section kinds are `0` or `1`                       | Required                             |

#### **2.4 Reader compatibility contract**

`decodeFromReader(reader, expectedLength)` assumes the caller provides a destructive reader with exactly these methods:

| Method           | Required | Notes                                       |
| ---------------- | -------- | ------------------------------------------- |
| `peekInt32LE()`  | Yes      | Must not consume bytes                      |
| `readInt32LE()`  | Yes      | Must consume 4 bytes                        |
| `readUInt32LE()` | Yes      | Must consume 4 bytes                        |
| `readUInt8()`    | Yes      | Must consume 1 byte                         |
| `readBytes(n)`   | Yes      | Must return exactly `n` bytes worth of data |
| `skip(n)`        | Yes      | Must advance exactly `n` bytes              |

#### **2.5 Snapshot-specific compatibility caveat**

> **Warning**
> In this source snapshot, the active bottom `decodeFromReader()` directly passes the Section Kind `0` body from `reader.readBytes(bsonSize)` into `BSON.deserialize(...)`.

That means:

* `decode(buffer)` is the safest decode path for contiguous whole frames.
* A custom reader that returns iovec-like values for body BSON is unsafe in the active bottom path.
* The earlier helper `_ensureBsonBuffer()` exists, but the active bottom `decodeFromReader()` does not call it.

#### **2.6 Browser and edge-runtime compatibility**

✅ **Confirmed for integrated RawMongo use**
This module belongs to a Node/server-side stack.

Why:

* the surrounding transport path is built on `net` / `tls`
* authentication uses Node `crypto`
* the module relies on `Buffer`
* the package surface does not present `WireProtocol` as a browser abstraction

⚠️ **Needs verification for standalone reuse**
A non-Node runtime with compatible `Buffer` behavior and a working `#bson` resolver might be able to run the file in isolation, but that is **not** shown or supported by the provided codebase.

---

### **3. FAQ**

#### **Q1. Is `WireProtocol` part of RawMongo’s main public API?**

No. It is exported from `src/rawmongo/core/protocol.js`, but it is **not** re-exported from `src/rawmongo/index.js`. Treat it as a source-level internal/infrastructure module.

#### **Q2. Can I import `WireProtocol` from `rawmongo/index.js` or the package root?**

No. Use the file path directly.

#### **Q3. Is `WireProtocol` really stateless?**

No. The file comment says “Completely stateless,” but the executable code keeps mutable instance fields: `requestCounter`, `_idScratch`, `_slab`, and `_slabOffset`.

#### **Q4. Does this module support anything other than `OP_MSG`?**

No. Encode always writes opcode `2013`, and decode throws if the incoming opcode is anything else.

#### **Q5. Does `WireProtocol` verify MongoDB checksums?**

No. If the checksum-present flag is set, decode subtracts 4 bytes from the remaining section budget and skips the trailer. It does not verify the checksum value.

#### **Q6. Does `encode()` add `$db`, session IDs, transaction fields, or `_id` values for me?**

No. Those are higher-layer responsibilities.

* `$db`, `lsid`, `txnNumber`, and transaction flags are injected by `MongoClient.executeCommand()`
* `_id` creation for insert documents happens in `Collection.insertMany()`

`WireProtocol` only serializes the final command it receives.

#### **Q7. Does this module perform authentication?**

No. Authentication is implemented by `ScramSHA256` in `auth.js`, which sends `saslStart` and `saslContinue` commands through the normal connection command path.

#### **Q8. Are decoded cursor batches always plain JavaScript objects?**

No.

* `decode(buffer)` eagerly calls `materializeCursorBatches(msg)`
* `decodeFromReader()` alone leaves batch docs raw
* `pool.js` decides whether to materialize them eagerly
* `cursor.js` opts into lazy per-document BSON parsing

#### **Q9. Can I safely pass `requestId: 0` to `encode()`?**

Not as a stable explicit override. The code uses:

```js picker
const requestId = options.requestId || this.nextRequestId();
```

So `0` is treated as “not provided,” and an auto-generated request ID is used instead.

#### **Q10. Can the decoded body overwrite header metadata?**

Yes. Because the return object is built with `{ requestId, responseTo, flags, ...body }`, a body field with the same name wins.

#### **Q11. Does this file emit events or hook into the global `observer`?**

No. `WireProtocol` is not an `EventEmitter`, and the provided snapshot does not wire protocol activity into the global `observer`.

#### **Q12. Is Section Kind `1` decode reliable in this source snapshot?**

Use caution. The active bottom `decodeFromReader()` references `ID_CURSOR_FIRST_BATCH` and `ID_CURSOR_NEXT_BATCH`, but the live file defines `ID_FIRST_BATCH_BYTES` and `ID_NEXT_BATCH_BYTES` while the `ID_CURSOR_*` forms are commented out. Encode-side Section Kind `1` support is present; decode-side symmetry is not reliable in this snapshot.

---

### **4. Reference Appendix**

#### **4.1 File identity**

| Item                  | Value                                     |
| --------------------- | ----------------------------------------- |
| Module file           | `src/rawmongo/core/protocol.js`           |
| Layer                 | Core infrastructure / wire protocol       |
| Primary purpose       | Encode and decode MongoDB `OP_MSG` frames |
| Top-level file export | `WireProtocol`                            |
| Package-root export   | None                                      |

#### **4.2 Effective public signatures**

| Signature                                  | Returns        | Notes                                                  |
| ------------------------------------------ | -------------- | ------------------------------------------------------ |
| `new WireProtocol()`                       | `WireProtocol` | No constructor options                                 |
| `nextRequestId()`                          | `number`       | Increments and masks with `0x7fffffff`                 |
| `encode(command, options = {})`            | `Buffer`       | Writes one complete `OP_MSG` request                   |
| `decodeFromReader(reader, expectedLength)` | `object`       | Reader-based decode path                               |
| `decode(buffer)`                           | `object`       | Convenience decode for contiguous full frames          |
| `materializeCursorBatches(msg)`            | `msg`          | Mutates `msg.cursor.firstBatch` / `nextBatch` in place |

#### **4.3 Active options and flags**

##### **`encode()` options**

| Option           | Type            | Default                   | Effect                                  |
| ---------------- | --------------- | ------------------------- | --------------------------------------- |
| `requestId`      | `number`        | Auto-generated when falsy | Header request ID                       |
| `documents`      | `Array<object>` | Omitted                   | Optional Section Kind `1` docs          |
| `identifier`     | `string`        | Omitted                   | CString identifier for Section Kind `1` |
| `moreToCome`     | `boolean`       | `false`                   | Sets flag bit `1 << 1`                  |
| `exhaustAllowed` | `boolean`       | `false`                   | Sets flag bit `1 << 16`                 |

##### **File-local constants**

| Constant                |        Value | Meaning                                       |
| ----------------------- | -----------: | --------------------------------------------- |
| `OP_MSG`                |       `2013` | Supported MongoDB opcode                      |
| `FLAG_CHECKSUM_PRESENT` |     `1 << 0` | Incoming checksum trailer present             |
| `FLAG_MORE_TO_COME`     |     `1 << 1` | Outgoing flag option                          |
| `FLAG_EXHAUST_ALLOWED`  |    `1 << 16` | Outgoing flag option                          |
| `DEFAULT_SLAB_BYTES`    |  `64 * 1024` | Small coalescing slab target                  |
| `MAX_SLAB_BYTES`        | `256 * 1024` | Threshold for exact large coalesce allocation |

#### **4.4 Reader contract reference**

```js picker
{
  peekInt32LE(): number,
  readInt32LE(): number,
  readUInt32LE(): number,
  readUInt8(): number,
  readBytes(n): Buffer | { __iovec: 1, parts: Buffer[], length: number },
  skip(n): void
}
```

> **Note**
> The active bottom `decodeFromReader()` is most reliable when `readBytes(n)` returns a contiguous `Buffer` for Section Kind `0` body BSON.

#### **4.5 Exact active error catalogue**

| Error text                                                                          | Where it comes from                          |
| ----------------------------------------------------------------------------------- | -------------------------------------------- |
| `Protocol: buffer must be a Buffer`                                                 | `decode(buffer)` input validation            |
| `Protocol: Message too short`                                                       | `decode(buffer)` short-frame validation      |
| `Protocol: message length mismatch (header=${msgLength}, framed=${expectedLength})` | `decodeFromReader()`                         |
| `Protocol: invalid message length ${msgLength}`                                     | `decodeFromReader()` and pool framing sanity |
| `Protocol: Unsupported OpCode ${opCode}. Only OP_MSG (2013) is supported.`          | `decodeFromReader()`                         |
| `Protocol: truncated Kind 0 section`                                                | `decodeFromReader()`                         |
| `Protocol: invalid BSON size ${bsonSize}`                                           | `decodeFromReader()`                         |
| `Protocol: truncated Kind 1 section`                                                | `decodeFromReader()`                         |
| `Protocol: invalid section size ${sectionSize}`                                     | `decodeFromReader()`                         |
| `Protocol: unterminated CString`                                                    | Active bottom `decodeFromReader()`           |
| `Protocol: truncated BSON in document sequence`                                     | `decodeFromReader()`                         |
| `Protocol: invalid document size ${docSize}`                                        | `decodeFromReader()`                         |
| `Protocol: Unknown Section Kind ${kind}`                                            | `decodeFromReader()`                         |

##### **Internal/helper error texts still present in the file**

| Error text                                         | Status                                       |
| -------------------------------------------------- | -------------------------------------------- |
| `Protocol: unterminated CString in Kind 1 section` | Present in `_readCStringIdentifier()` helper |
| `Protocol: expected BSON buffer view`              | Present in `_ensureBsonBuffer()` helper      |

These helper errors are part of the file’s internal machinery, but not part of the current active bottom public decode path unless the implementation is changed.

#### **4.6 Adjacent module map**

| Module                   | Owns                                                               | `protocol.js` relation                                                               |
| ------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `core/pool.js`           | Sockets, framing, request tracking, backpressure                   | Primary caller of `encode()`, `decodeFromReader()`, and `materializeCursorBatches()` |
| `core/auth.js`           | SCRAM-SHA-256 handshake                                            | Sends auth commands through the normal protocol path                                 |
| `driver/mongo_client.js` | URI parsing, pool lifecycle, session/transaction command injection | Finalizes commands before they are encoded                                           |
| `driver/cursor.js`       | Lazy cursor document parsing and `getMore`                         | Depends on raw batch preservation when `lazyDocuments: true`                         |
| `index.js`               | Public package exports                                             | Does **not** re-export `WireProtocol`                                                |

#### **4.7 Stable vs non-stable summary**

| Symbol or behavior                                                                                  | Stable public API?                    |
| --------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `WireProtocol` file export                                                                          | ⚠️ Source-level only                  |
| `encode()` / `decode()` / `decodeFromReader()`                                                      | ⚠️ Callable, but not package-root API |
| `requestCounter`                                                                                    | No                                    |
| `_idScratch`, `_slab`, `_slabOffset`                                                                | No                                    |
| `_assignSequence()`, `_readCStringIdentifier()`, `_ensureBsonBuffer()`, `_coalesceIovecToScratch()` | No                                    |
| File-local constants                                                                                | No                                    |

---

### **5. Final Summary**

`protocol.js` is a focused `OP_MSG` codec with strong framing checks, no policy layer, no event surface, and no package-root stability guarantee. It is safe and useful when treated as infrastructure:

* use it for byte-level transport work
* do not rely on it for command validation or redaction
* assume Node/server-side integration
* prefer direct file import
* remember that eager vs lazy cursor parsing is decided above it
* treat Section Kind `1` decode carefully in this source snapshot

That makes `WireProtocol` a good internal foundation for RawMongo’s transport path, but not the layer where application safety, auth policy, schema validation, or command governance should live.


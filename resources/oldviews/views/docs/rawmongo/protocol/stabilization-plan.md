---
title: Stabilization Plan
description: CHAPTER 18 — Stabilization Plan, Extension Boundaries, and Safe Refactor Strategy
section: rawmongo-protocol
docPath: rawmongo/protocol
category: Stabilization Plan
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]

---
*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents how to stabilize `protocol.js` without changing what the surrounding RawMongo stack relies on. It is written for maintainers who need to clean up the current source snapshot, especially the duplicate method definitions, the active Section Kind `1` decode mismatch, and the split-buffer/iovec boundary between `pool.js`, `protocol.js`, and `cursor.js`.

> **Warning**
> This chapter is a **maintenance guide**, not a description of current public API. `WireProtocol` remains a source-level infrastructure export, not a package-root RawMongo export.

---

### **1. Stabilization Goal**

The current file already contains most of the pieces needed for a coherent implementation:

* `OP_MSG` constants and flags
* request ID generation
* body-only `OP_MSG` encode/decode
* optional Section Kind `1` encode
* reader-based decode
* iovec helper functions
* eager cursor-batch materialization
* lazy cursor compatibility through `pool.js` and `cursor.js`

The stabilization goal is not to redesign RawMongo’s driver. It is to make the existing protocol layer internally consistent.

#### **1.1 Desired end state**

| Area                         | Desired state                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| Method definitions           | Exactly one `decodeFromReader()`, one `materializeCursorBatches()`, and one `_materializeBatch()` |
| Section Kind `1` identifiers | One consistent identifier naming scheme                                                           |
| Split-buffer handling        | Active decode path can safely handle `Buffer` and iovec-like views                                |
| Eager materialization        | Policy is explicit: either Buffer-only or Buffer+iovec, documented either way                     |
| Public boundary              | `WireProtocol` remains internal/source-level unless explicitly exported from `index.js`           |
| Cross-module behavior        | `pool.js` and `cursor.js` keep their eager/lazy division                                          |

---

### **2. Current Facts to Preserve**

#### **2.1 Stable current behavior**

These are the parts of the current source that should be preserved unless a deliberate breaking change is intended.

| Behavior                                                         | Why preserve it                                                           |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `encode()` writes only `OP_MSG`                                  | All current transport usage assumes opcode `2013`                         |
| outgoing `responseTo` is `0`                                     | Normal client request behavior in this implementation                     |
| Section Kind `0` is always present                               | Every command body is serialized this way                                 |
| optional Section Kind `1` encode uses `documents` + `identifier` | `insertMany()` depends on this pattern                                    |
| `decode(buffer)` remains a compatibility/test path               | Useful for contiguous-frame fixtures                                      |
| `decodeFromReader()` remains the live socket path                | `pool.js` calls it directly                                               |
| `materializeCursorBatches(msg)` mutates in place                 | `pool.js` relies on eager transformation for non-lazy requests            |
| cursor paths remain lazy                                         | `cursor.js` forces `lazyDocuments: true` and parses documents in `next()` |

The source shows `WireProtocol` defining `OP_MSG`, the flags, `BufferReader`, stateful request counters, and the encode/decode machinery; `pool.js` imports one shared `WireProtocol` instance and controls pending requests and lazy/eager materialization; `cursor.js` handles lazy `Buffer`/iovec deserialization in `next()`.   

#### **2.2 Known issues not to preserve accidentally**

| Current source issue                                             | Why not preserve it                               |
| ---------------------------------------------------------------- | ------------------------------------------------- |
| duplicate method definitions                                     | file order should not determine protocol behavior |
| “Completely stateless” comment                                   | constructor and request counter prove otherwise   |
| active bottom Kind `1` decode uses undefined `ID_CURSOR_*` names | source mismatch                                   |
| active bottom body decode skips `_ensureBsonBuffer()`            | unsafe when live reader returns split views       |
| active bottom eager materializer ignores iovec entries           | inconsistent with zero-copy reader design         |

---

### **3. Refactor Boundary Rules**

#### **3.1 What belongs in `protocol.js`**

`protocol.js` may safely own:

| Concern                                         | Belongs here?       | Reason                         |
| ----------------------------------------------- | ------------------- | ------------------------------ |
| `OP_MSG` header layout                          | Yes                 | binary protocol framing        |
| flags encoding/decoding                         | Yes                 | wire format                    |
| Section Kind `0` body serialization             | Yes                 | wire format                    |
| Section Kind `1` sequence serialization/parsing | Yes                 | wire format                    |
| BSON view normalization before deserialize      | Yes                 | protocol decode safety         |
| cursor-batch materialization helper             | Yes                 | decode post-processing helper  |
| request ID generation                           | Yes, current design | already stateful in this class |

#### **3.2 What does not belong in `protocol.js`**

| Concern                                                         | Owning module     |
| --------------------------------------------------------------- | ----------------- |
| `$db` injection                                                 | `mongo_client.js` |
| `lsid`, `txnNumber`, `autocommit`, `startTransaction` injection | `mongo_client.js` |
| socket lifecycle                                                | `pool.js`         |
| request promise tracking                                        | `pool.js`         |
| inbound backpressure                                            | `pool.js`         |
| insert `_id` generation                                         | `collection.js`   |
| cursor iteration and lazy per-document parsing                  | `cursor.js`       |
| SCRAM authentication                                            | `auth.js`         |
| package-root export policy                                      | `index.js`        |

`MongoClient.executeCommand()` is the layer that injects `$db` and session/transaction fields before the command reaches `Connection.command()`, while SCRAM commands are built in `auth.js` and sent through the normal connection command path.  

---

### **4. Safe Cleanup Sequence**

#### **4.1 Step 1 — Freeze the encode path**

Do not start by rewriting `encode()`.

The encode path is the least ambiguous part of the file. It already:

* serializes the command body
* optionally serializes document sequences
* writes header fields
* writes flags
* writes the output frame

##### **Maintenance rule**

Keep body-only and Section Kind `1` encode tests green before changing decode.

```js picker
const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 1 }
);

assert.equal(wire.readInt32LE(12), 2013);
assert.equal(wire.readUInt8(20), 0);
```

#### **4.2 Step 2 — Choose one `decodeFromReader()`**

The file should have exactly one active reader decode implementation.

##### **Preferred source direction**

The better long-term base is the helper-rich behavior because it aligns with `pool.js` returning either contiguous `Buffer` slices or iovec-like split views.

The active decode path should:

```js picker
const bsonView = reader.readBytes(bsonSize);
body = BSON.deserialize(this._ensureBsonBuffer(bsonView));
```

rather than directly assuming `reader.readBytes(...)` returned a `Buffer`.

> **Warning**
> This is a maintenance recommendation. The current active bottom method does not consistently follow this safer path.

#### **4.3 Step 3 — Align Section Kind `1` identifier constants**

The file currently defines:

```js picker
const ID_FIRST_BATCH_BYTES = Buffer.from('firstBatch');
const ID_NEXT_BATCH_BYTES = Buffer.from('nextBatch');
```

The active bottom decode path references different `ID_CURSOR_*` names that are commented out. Stabilization should choose one naming scheme.

##### **Recommended minimal rule**

Use the live constants that already exist:

```js picker
ID_FIRST_BATCH_BYTES
ID_NEXT_BATCH_BYTES
```

##### **Why**

The helper `_readCStringIdentifier()` already understands the live byte constants. Reusing that helper avoids maintaining a second inline identifier parser.

#### **4.4 Step 4 — Decide eager materialization policy**

There are two possible stable policies.

##### **Option A — Buffer-only eager materialization**

This matches the active bottom behavior more closely.

| Result                                 | Consequence                                                     |
| -------------------------------------- | --------------------------------------------------------------- |
| Simpler implementation                 | fewer branches                                                  |
| iovec batches remain raw on eager path | non-lazy command callers may receive raw split views if present |
| cursor path still robust               | cursor handles iovec lazily                                     |

##### **Option B — Buffer + iovec eager materialization**

This matches the earlier helper-rich behavior and the pool’s zero-copy reader design more closely.

| Result                              | Consequence                                                   |
| ----------------------------------- | ------------------------------------------------------------- |
| More complete eager decode          | ordinary command callers receive JS objects more consistently |
| Slightly more code                  | needs `_ensureBsonBuffer()` / `_coalesceIovecToScratch()`     |
| Better integration with split reads | aligns with live `pool.js` behavior                           |

##### **Recommended direction**

Use **Option B** unless there is a deliberate reason to expose raw iovec views to non-cursor callers.

`pool.js` can return iovec-like values when `readBytes(n)` spans chunks, and `cursor.js` already has its own lazy iovec coalescing path. That makes Buffer+iovec materialization the more internally consistent eager policy.  

#### **4.5 Step 5 — Keep cursor laziness separate**

Do not move cursor lazy parsing into `protocol.js`.

The current design is useful:

```text
protocol.js
  decode frame and preserve raw batch entries

pool.js
  decide eager vs lazy per pending request

cursor.js
  parse one raw document at a time
```

That split avoids eager BSON work for large result sets and keeps cursor memory behavior under `cursor.js`.

---

### **5. Candidate Internal Shape**

> **Warning**
> This section shows a safe **refactor shape**, not current source. It is included to define maintenance direction without inventing new public API.

#### **5.1 One authoritative body decode helper**

```js picker
_readBodyDocument(reader, remaining) {
  if (remaining < 4) throw new Error('Protocol: truncated Kind 0 section');

  const bsonSize = reader.peekInt32LE();

  if (bsonSize < 5 || bsonSize > remaining) {
    throw new Error(`Protocol: invalid BSON size ${bsonSize}`);
  }

  const bsonView = reader.readBytes(bsonSize);
  return {
    body: BSON.deserialize(this._ensureBsonBuffer(bsonView)),
    bytesRead: bsonSize,
  };
}
```

##### **Why this shape is safe**

* validates the BSON size
* consumes exactly the BSON document bytes
* supports both contiguous and split views
* keeps error text close to current behavior

#### **5.2 One authoritative sequence decode helper**

```js picker
_readDocumentSequence(reader, remaining) {
  if (remaining < 4) throw new Error('Protocol: truncated Kind 1 section');

  const sectionSize = reader.peekInt32LE();

  if (sectionSize < 5 || sectionSize > remaining) {
    throw new Error(`Protocol: invalid section size ${sectionSize}`);
  }

  reader.skip(4);

  const { identifier, bytesRead } = this._readCStringIdentifier(reader, sectionSize - 4);
  let sectionRemaining = sectionSize - 4 - bytesRead;
  const docs = [];

  while (sectionRemaining > 0) {
    if (sectionRemaining < 4) {
      throw new Error('Protocol: truncated BSON in document sequence');
    }

    const docSize = reader.peekInt32LE();

    if (docSize < 5 || docSize > sectionRemaining) {
      throw new Error(`Protocol: invalid document size ${docSize}`);
    }

    docs.push(reader.readBytes(docSize));
    sectionRemaining -= docSize;
  }

  return {
    identifier,
    docs,
    bytesRead: sectionSize,
  };
}
```

##### **Why this shape is safe**

* centralizes Section Kind `1` size handling
* uses the existing identifier helper
* leaves docs raw so pool/cursor policy can decide materialization later

#### **5.3 One authoritative materializer**

```js picker
_materializeBatch(batch) {
  if (!Array.isArray(batch) || batch.length === 0) return batch;

  for (let i = 0; i < batch.length; i++) {
    const value = batch[i];

    if (Buffer.isBuffer(value)) {
      batch[i] = BSON.deserialize(value);
    } else if (isIovec(value)) {
      batch[i] = BSON.deserialize(this._coalesceIovecToScratch(value));
    }
  }

  return batch;
}
```

##### **Why this shape is safe**

* preserves in-place mutation
* preserves same-array return
* handles already-materialized objects by leaving them alone
* aligns eager behavior with the pool reader’s split-view output

---

### **6. What Not to Change Accidentally**

#### **6.1 Do not change command shaping**

Avoid adding logic like this inside `protocol.js`:

```js picker
command.$db = dbName;
command.lsid = session.id;
```

Those fields are not protocol responsibilities. They belong above the transport layer.

#### **6.2 Do not make `decodeFromReader()` async**

The current reader contract is synchronous and destructive. Making it async would ripple into `pool.js` drain logic and request resolution behavior.

#### **6.3 Do not emit events from `WireProtocol` without a policy decision**

`WireProtocol` currently emits no events. Adding events creates questions this module does not currently answer:

* what payload is safe to emit?
* should command bodies be redacted?
* should raw BSON buffers be exposed?
* should `pool.js` or `MongoClient` forward those events?

Telemetry belongs at a documented integration boundary, not as an accidental protocol side effect.

#### **6.4 Do not normalize command replies beyond BSON/materialization**

`protocol.js` should not transform:

```js picker
{ n: 1, ok: 1 }
```

into:

```js picker
{ acknowledged: true, matchedCount: 1 }
```

That kind of normalization belongs to `collection.js`, `db.js`, or other driver-facing modules.

---

### **7. Regression Matrix for Stabilization**

#### **7.1 Required protocol tests**

| Test                                  | Must pass after cleanup                      |
| ------------------------------------- | -------------------------------------------- |
| body-only encode header layout        | Yes                                          |
| body-only `decode(buffer)` round trip | Yes                                          |
| explicit request ID                   | Yes                                          |
| request ID auto-increment and wrap    | Yes                                          |
| outgoing `moreToCome` flag            | Yes                                          |
| outgoing `exhaustAllowed` flag        | Yes                                          |
| checksum-present decode skip          | Yes, if currently supported path is retained |
| invalid opcode error                  | Yes                                          |
| unknown section kind error            | Yes                                          |
| malformed BSON size error             | Yes                                          |

#### **7.2 Required integration tests**

| Test                                                                          | Owning modules                   |
| ----------------------------------------------------------------------------- | -------------------------------- |
| `insertMany()` still sends Section Kind `1` document sequence                 | `collection.js` + `protocol.js`  |
| non-lazy command cursor batches still become objects                          | `pool.js` + `protocol.js`        |
| cursor initialization still passes `lazyDocuments: true`                      | `cursor.js` + `pool.js`          |
| cursor `next()` still parses `Buffer` docs lazily                             | `cursor.js`                      |
| cursor `next()` still parses iovec docs lazily                                | `cursor.js`                      |
| session transaction command still receives final command fields before encode | `mongo_client.js` + `session.js` |

#### **7.3 Required known-issue closure tests**

| Current issue                           | Closure test                                                              |
| --------------------------------------- | ------------------------------------------------------------------------- |
| `ID_CURSOR_*` mismatch                  | Section Kind `1` reply with `firstBatch` decodes without `ReferenceError` |
| missing body iovec normalization        | body BSON split across two chunks decodes correctly                       |
| duplicate methods                       | static/source inspection confirms one definition per method               |
| iovec eager materialization uncertainty | explicit test documents chosen policy                                     |

---

### **8. Compatibility Notes for Consumers**

#### **8.1 If using only public RawMongo APIs**

Most application users should not notice the stabilization if these stay true:

* `MongoClient`
* `Db`
* `Collection`
* `Cursor`
* `ChangeStream`
* `Model`

keep the same external behavior.

#### **8.2 If importing `WireProtocol` directly**

Direct source-level users may notice:

| Change                                            | Impact                                             |
| ------------------------------------------------- | -------------------------------------------------- |
| duplicate methods removed                         | no API change if names/signatures stay             |
| Kind `1` decode fixed                             | previously failing cases may start working         |
| iovec materialization added                       | some raw split views may become JS objects earlier |
| header/body collision fixed by a new return shape | breaking if return shape changes                   |

> **Warning**
> Do not change the decoded return shape from `{ requestId, responseTo, flags, ...body }` unless you are deliberately accepting a compatibility break. The safer first stabilization pass is to keep the return shape and fix internal decode consistency.

---

### **9. Refactor Decision Table**

| Proposed change                                   | Safe in first cleanup?            | Reason                                  |
| ------------------------------------------------- | --------------------------------- | --------------------------------------- |
| Remove duplicate shadowed methods                 | Yes                               | Reduces ambiguity                       |
| Use `_ensureBsonBuffer()` in active decode        | Yes                               | Aligns with chunk-reader behavior       |
| Use `_readCStringIdentifier()` for Kind `1`       | Yes                               | Uses existing helper and live constants |
| Make eager materializer iovec-aware               | Yes, if documented                | Aligns with pool zero-copy reads        |
| Add package-root export for `WireProtocol`        | No, separate API decision         | Would promote internal API              |
| Change decoded return shape to `{ header, body }` | No, separate breaking change      | Could affect internal callers           |
| Add command redaction/logging inside protocol     | No, separate observability design | Security implications                   |
| Move lazy cursor parse into protocol              | No                                | Breaks current layer split              |

---

### **10. Stabilization Checklist**

Before calling `protocol.js` stabilized, confirm the following:

* [ ] only one `decodeFromReader()` exists
* [ ] only one `materializeCursorBatches()` exists
* [ ] only one `_materializeBatch()` exists
* [ ] class comment no longer says “Completely stateless” unless state is removed
* [ ] Section Kind `1` decode uses live constants or one shared helper
* [ ] body BSON decode handles `Buffer` and iovec-like views
* [ ] eager materialization policy is documented and tested
* [ ] cursor lazy behavior still passes
* [ ] pool eager/lazy branch still passes
* [ ] package-root export boundary is unchanged unless explicitly intended

---

### **11. Chapter Summary**

The safest stabilization strategy is conservative:

1. Preserve `encode()` behavior.
2. Remove duplicate method definitions.
3. Restore iovec-safe body decode.
4. Align Section Kind `1` identifier parsing with the live constants.
5. Choose and test one eager materialization policy.
6. Keep cursor laziness in `cursor.js`.
7. Keep command shaping in `mongo_client.js`.
8. Keep public exports unchanged unless RawMongo deliberately promotes `WireProtocol`.

That approach fixes the real maintenance risks in `protocol.js` without turning a low-level codec into a high-level driver policy layer.



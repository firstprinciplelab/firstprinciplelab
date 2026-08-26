---
title: Non-Goals
description: CHAPTER 19 — Non-Goals, Unsupported Features, and Compatibility Boundaries
section: rawmongo-protocol
docPath: rawmongo/protocol
category: Non-Goals
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]

---
*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter defines what `protocol.js` **does not** support. These boundaries are as important as the API itself because `WireProtocol` is a low-level codec, not a complete MongoDB driver implementation, not a command validator, and not a general-purpose wire-protocol framework.

> **Warning**
> Do not treat unsupported behavior as “missing convenience.” In this module, many omissions are intentional layer boundaries. Adding those behaviors to `protocol.js` would move policy into the wrong layer.

---

### **1. Non-Goal Summary**

| Area                                           | Supported by `protocol.js`? | Owning layer if needed                   |
| ---------------------------------------------- | --------------------------: | ---------------------------------------- |
| `OP_MSG` encode/decode                         |                       ✅ Yes | `protocol.js`                            |
| Legacy MongoDB opcodes                         |                        ❌ No | Not implemented                          |
| Socket lifecycle                               |                        ❌ No | `pool.js`                                |
| TLS/plain TCP selection                        |                        ❌ No | `pool.js`                                |
| Authentication algorithm                       |                        ❌ No | `auth.js`                                |
| `$db` injection                                |                        ❌ No | `mongo_client.js`                        |
| Session/transaction metadata injection         |                        ❌ No | `mongo_client.js` / `session.js`         |
| CRUD command construction                      |                        ❌ No | `collection.js`, `db.js`, cursor classes |
| Reply normalization into driver result objects |                        ❌ No | driver-facing modules                    |
| Schema validation                              |                        ❌ No | `validator.js`, ORM/model layer          |
| Query/operator sanitization                    |                        ❌ No | application or higher RawMongo layer     |
| Logging / telemetry / redaction                |                        ❌ No | surrounding instrumentation              |
| Browser transport                              |                        ❌ No | not shown by this codebase               |
| Package-root public API                        |                        ❌ No | `index.js` does not export it            |

---

### **2. Unsupported Wire Protocol Features**

#### **2.1 Legacy opcodes**

`WireProtocol` only supports MongoDB `OP_MSG`.

It does **not** encode or decode:

| Opcode family                 | Status        |
| ----------------------------- | ------------- |
| `OP_QUERY`                    | Not supported |
| `OP_REPLY`                    | Not supported |
| `OP_INSERT`                   | Not supported |
| `OP_UPDATE`                   | Not supported |
| `OP_DELETE`                   | Not supported |
| `OP_GET_MORE` legacy form     | Not supported |
| `OP_KILL_CURSORS` legacy form | Not supported |

##### **Practical effect**

All operations must be expressed as command documents inside `OP_MSG`.

For example, RawMongo does not use a legacy wire-level `OP_GET_MORE`. It sends a command document like:

```js picker
{
  getMore: cursorId,
  collection: collectionName,
  batchSize: 1000,
  $db: dbName
}
```

That command is then encoded as a body-only `OP_MSG`.

---

#### **2.2 Compression**

`protocol.js` does not implement compression.

There is no handling for:

* compressed wire messages
* compression negotiation
* compressor selection
* decompression before decode
* compression after encode

##### **Practical effect**

If compression is added later, it should be designed as a transport/protocol extension with explicit ownership. It should not be silently hidden inside unrelated command construction code.

---

#### **2.3 Checksum generation and verification**

The module can **skip** an incoming checksum trailer when the checksum-present flag is set, but it does not verify the checksum value.

It also does not write checksums on outgoing messages.

| Direction    | Behavior                                                             |
| ------------ | -------------------------------------------------------------------- |
| Encode       | no checksum flag, no checksum trailer                                |
| Decode       | checksum flag recognized only so the trailing 4 bytes can be skipped |
| Verification | not implemented                                                      |

> **Warning**
> Do not document checksum handling as integrity protection. In this source snapshot, checksum behavior is framing tolerance only.

---

#### **2.4 Multiple outgoing document sequences**

`encode()` supports at most one Section Kind `1` document sequence.

The supported shape is:

```js picker
protocol.encode(command, {
  identifier: 'documents',
  documents: [...]
});
```

It does not support:

```js picker
protocol.encode(command, {
  sequences: [
    { identifier: 'documents', documents: [...] },
    { identifier: 'updates', documents: [...] }
  ]
});
```

##### **Practical effect**

If a future MongoDB command needs multiple sequence sections, `encode()` must be extended deliberately. The current options object does not model that.

---

### **3. Unsupported Command Semantics**

#### **3.1 No command validation**

`WireProtocol` does not know whether a command is valid MongoDB syntax.

It will serialize any BSON-serializable object it receives:

```js picker
protocol.encode({ totallyNotACommand: true, $db: 'app' });
```

The protocol layer does not reject that shape. If the command is invalid, the server may reply with `ok: 0`, and the connection layer will reject the pending command promise using the server reply.

#### **3.2 No collection or database validation**

The protocol layer does not check:

* whether a database exists
* whether a collection exists
* whether collection names are legal
* whether namespace strings are valid
* whether an operation is allowed on a system collection

Those are server-side or higher-layer concerns.

#### **3.3 No write-model normalization**

`WireProtocol` does not translate high-level write models.

It does not convert this:

```js picker
[
  { insertOne: { document: { name: 'Ada' } } },
  { updateOne: { filter: { name: 'Ada' }, update: { $set: { active: true } } } }
]
```

into MongoDB write commands.

In this codebase, `bulkWrite()` loops through higher-level CRUD helpers rather than building one protocol-level mixed write batch.

---

### **4. Unsupported Security and Policy Features**

#### **4.1 No operator-injection protection**

This module does not inspect filters or update documents.

It does not block:

```js picker
{ $where: '...' }
{ password: { $ne: null } }
{ $expr: ... }
```

It simply serializes command documents.

##### **Correct layer**

Operator validation or allowlisting belongs in:

* application code
* schema/validator layer
* ORM/model layer
* repository/service layer

not in `protocol.js`.

---

#### **4.2 No redaction**

The protocol layer does not redact:

* SCRAM `payload`
* full command bodies
* inserted documents
* update operators
* filters
* session IDs
* transaction numbers

##### **Practical effect**

If you add instrumentation around `encode()` or `Connection.command()`, you must redact there.

Safe diagnostic shape:

```js picker
{
  commandName: 'find',
  db: 'app',
  hasSession: true,
  hasTransaction: false,
  messageLength: 184
}
```

Unsafe diagnostic shape:

```js picker
{
  command: fullCommandDocument,
  rawFrame: encodedBuffer
}
```

---

#### **4.3 No authorization checks**

`WireProtocol` does not know whether the authenticated user is allowed to run the command. It does not know:

* current user
* roles
* privileges
* auth database
* read/write concern policy
* administrative command policy

MongoDB server authorization and higher-layer application rules handle those concerns.

---

### **5. Unsupported Runtime Environments**

#### **5.1 Browser runtime**

The module relies on `Buffer` and is integrated into a Node/server-side stack that uses socket-oriented code in adjacent modules.

It is not documented as browser-compatible.

##### **Why**

The surrounding RawMongo implementation uses Node-style infrastructure such as:

* socket transport
* TLS/plain TCP connection handling
* `Buffer`
* Node crypto through authentication
* EventEmitter-style internals

A standalone bundler might polyfill some pieces, but the provided source does not establish browser support.

#### **5.2 Edge/serverless limitations**

`protocol.js` itself is only a codec, but the complete RawMongo driver stack expects long-lived socket behavior through the pool.

That means deployment environments with restricted TCP sockets, restricted TLS sockets, or short-lived isolates may not support the full driver stack even if the protocol file can be parsed.

> **Note**
> This is a runtime/deployment boundary, not a protocol-method option.

---

### **6. Unsupported Import Contracts**

#### **6.1 No package-root export**

`WireProtocol` is exported from `protocol.js`, but not from the package-root `index.js`.

Application code should not expect this to work:

```js picker
import { WireProtocol } from 'rawmongo';
```

The source-level form is:

```js picker
import { WireProtocol } from '#rawmongo';
```

#### **6.2 No stability promise for internals**

These are not stable API:

```js picker
protocol.requestCounter
protocol._idScratch
protocol._slab
protocol._slabOffset
protocol._assignSequence(...)
protocol._readCStringIdentifier(...)
protocol._ensureBsonBuffer(...)
protocol._coalesceIovecToScratch(...)
```

They are useful for debugging, tests, and maintenance, but they should not be treated as application-facing features.

---

### **7. Unsupported Reply Transformations**

#### **7.1 No CRUD result normalization**

`protocol.js` returns decoded message objects. It does not transform server replies into driver-style result objects.

For example, it does not turn:

```js picker
{
  ok: 1,
  n: 3,
  nModified: 2
}
```

into:

```js picker
{
  acknowledged: true,
  matchedCount: 3,
  modifiedCount: 2
}
```

That belongs to `collection.js`.

#### **7.2 No cursor object construction**

`WireProtocol` does not create `FindCursor`, `AggregationCursor`, or `ChangeStream` instances.

It only decodes replies that may contain:

```js picker
{
  cursor: {
    id,
    ns,
    firstBatch,
    nextBatch
  }
}
```

Cursor lifecycle belongs to `cursor.js`.

#### **7.3 No automatic `getMore` behavior**

When a decoded reply contains a non-zero cursor ID, `WireProtocol` does not automatically fetch more results.

That behavior belongs to cursor classes, which explicitly build `getMore` commands.

---

### **8. Unsupported Error-Recovery Behavior**

#### **8.1 No automatic retry**

If decode fails, `WireProtocol` throws. It does not retry, resynchronize, or skip bytes.

The connection layer treats protocol decode failures as connection-level faults.

##### **Why**

After a frame parser loses trust in stream boundaries, continuing on the same socket is unsafe. The correct recovery strategy is connection teardown, not local parser recovery.

#### **8.2 No automatic reconnect**

`WireProtocol` does not reconnect sockets.

Reconnect or pool replacement behavior must be handled outside this module.

#### **8.3 No server selection**

The module does not choose a server, read preference, topology member, or replica-set node.

It receives bytes from a connection that was already selected by surrounding code.

---

### **9. Unsupported BSON Policy**

#### **9.1 No BSON schema enforcement**

The protocol layer uses BSON serialization/deserialization but does not enforce schema shape.

It does not validate:

* required fields
* optional fields
* value ranges
* enum values
* collection-specific schemas
* model definitions

#### **9.2 No custom BSON transformations**

The module does not expose hooks like:

```js picker
serializeDocument(doc, context)
deserializeDocument(buffer, context)
```

All BSON conversion goes through the imported BSON dependency.

#### **9.3 No deep clone guarantee**

`decode()` and `decodeFromReader()` return decoded objects and may mutate cursor batch arrays through materialization. The module does not promise immutable results.

---

### **10. Extension Boundary Matrix**

If you need to add a feature, this table shows where it should usually go.

| Feature request                             | Best starting module                                       |
| ------------------------------------------- | ---------------------------------------------------------- |
| Add support for another MongoDB wire opcode | `protocol.js`, but this is a major design change           |
| Add protocol compression                    | `protocol.js` + `pool.js`                                  |
| Add command monitoring events               | `pool.js` / `mongo_client.js`, not raw `protocol.js` alone |
| Add safe command redaction                  | telemetry/instrumentation layer                            |
| Add schema validation                       | `validator.js` / `model.js`                                |
| Add operator allowlisting                   | application/service layer or ORM layer                     |
| Add transaction behavior                    | `session.js` / `mongo_client.js`                           |
| Add cursor retry behavior                   | `cursor.js` + connection/pool policy                       |
| Add public import for `WireProtocol`        | `index.js`, with explicit API stability decision           |
| Add support for multiple document sequences | `protocol.js` encode/decode options                        |

---

### **11. Good Extension Examples**

#### **11.1 Good: add command monitoring above protocol**

A good command-monitoring design would wrap command execution:

```js picker
client.on('commandStarted', event => {
  // event contains redacted summary
});
```

That belongs above `WireProtocol` because it needs:

* command name
* database name
* request ID
* redaction policy
* result status
* duration

`WireProtocol.encode()` alone does not know the full lifecycle.

#### **11.2 Good: add iovec-safe materialization inside protocol**

This belongs in `protocol.js` because it is about converting raw BSON byte views into JavaScript objects.

A stable materializer can support both:

```js picker
Buffer
```

and:

```js picker
{ __iovec: 1, parts, length }
```

without changing command semantics.

#### **11.3 Good: add multiple sequence-section support explicitly**

This would belong in `protocol.js`, but it should be modeled explicitly:

```js picker
protocol.encode(command, {
  sequences: [
    { identifier: 'documents', documents: docs }
  ]
});
```

It should not be hidden behind ambiguous extra option keys.

---

### **12. Bad Extension Examples**

#### **12.1 Bad: inject `$db` inside `encode()`**

Do not make `encode()` do this:

```js picker
command.$db = options.dbName;
```

That would mix command routing with wire encoding.

#### **12.2 Bad: redact by mutating the command before serialization**

Do not do this inside protocol diagnostics:

```js picker
delete command.payload;
```

That would change the command being sent.

Redaction must happen on a copy used only for logs.

#### **12.3 Bad: automatically deserialize every nested buffer**

Do not deep-walk arbitrary decoded replies looking for BSON buffers. The protocol layer only has documented behavior around cursor batches. Deep automatic conversion could corrupt legitimate binary data.

#### **12.4 Bad: retry malformed frames**

Do not catch `Protocol:` errors and continue reading from the same stream as if nothing happened. A malformed frame means the connection state may be desynchronized.

---

### **13. Non-Goal Checklist**

Before adding code to `protocol.js`, ask:

* Is this about binary `OP_MSG` layout?
* Is this about BSON byte views?
* Is this about request ID/header fields?
* Is this about Section Kind `0` or Section Kind `1` parsing?
* Is this about materializing decoded cursor batch bytes?

If the answer is **no**, the change probably belongs somewhere else.

---

### **14. Chapter Summary**

`protocol.js` is intentionally narrow. It supports:

* `OP_MSG`
* Section Kind `0`
* optional outgoing Section Kind `1`
* reader-based decode
* buffer-based decode
* request IDs
* cursor-batch materialization helpers

It does **not** support:

* legacy opcodes
* compression
* checksum verification
* command validation
* auth algorithms
* schema validation
* operator safety
* logging/redaction
* retries
* reconnects
* public package-root import stability

That narrowness is a strength. Keeping `protocol.js` focused prevents the wire codec from becoming a hidden policy layer and keeps RawMongo’s architecture easier to maintain.


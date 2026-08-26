---
title: RawMongo Protocol Main Features
description: Production reference for RawMongo WireProtocol, covering MongoDB OP_MSG encoding, decoding, request ids, flags, BSON command sections, document sequences, cursor batches, zero-copy reader integration, validation, testing, and enterprise hardening.
version: 1.x
category: RawMongo
canonical: /docs/1.x/rawmongo/protocol/features
---

**Production reference for `src/rawmongo/core/protocol.js`, the RawMongo wire-protocol layer responsible for MongoDB OP_MSG BSON encoding, reply decoding, request id generation, document sequences, cursor batch attachment, and low-allocation transport integration.**

---

### Feature Map

```txt picker
WireProtocol
├── identity
│   ├── low-level MongoDB OP_MSG handler
│   ├── stateless command encoder/decoder
│   ├── BSON serializer/deserializer bridge
│   ├── request id generator
│   └── transport-facing binary primitive
│
├── constants
│   ├── OP_MSG = 2013
│   ├── FLAG_CHECKSUM_PRESENT
│   ├── FLAG_MORE_TO_COME
│   ├── FLAG_EXHAUST_ALLOWED
│   ├── firstBatch identifier
│   ├── nextBatch identifier
│   ├── default iovec merge slab bytes
│   └── max iovec merge slab bytes
│
├── encode(command, options)
│   ├── serialize command body as BSON
│   ├── create section kind 0
│   ├── optionally create section kind 1
│   ├── serialize document sequences
│   ├── write OP_MSG header
│   ├── write request id
│   ├── write flags
│   └── return socket-ready Buffer
│
├── decodeFromReader(reader, expectedLength)
│   ├── read OP_MSG header
│   ├── validate message length
│   ├── validate opcode
│   ├── read flags
│   ├── parse kind 0 BSON body
│   ├── parse kind 1 document sequences
│   ├── attach cursor batches
│   └── return command result object
│
├── decode(buffer)
│   ├── compatibility/test helper
│   ├── wraps BufferReader
│   ├── delegates to decodeFromReader()
│   └── materializes cursor batches
│
└── materialization helpers
    ├── materializeCursorBatches(msg)
    ├── _materializeBatch(batch)
    ├── _assignSequence(body, identifier, docs)
    ├── _readCStringIdentifier(reader, maxBytes)
    ├── _ensureBsonBuffer(view)
    └── _coalesceIovecToScratch(iovec)
```

---

### 1. Protocol Identity

`WireProtocol` is the low-level MongoDB wire protocol class used by RawMongo’s connection layer.

```js picker
import { WireProtocol } from '#rawmongo/core/protocol.js';

const protocol = new WireProtocol();
```

In normal RawMongo applications, it is used internally:

```txt picker
MongoClient
  ↓
ConnectionPool
  ↓
Connection
  ↓
WireProtocol
```

Direct imports are most useful for:

```txt picker
core driver tests
wire format tests
protocol benchmarks
connection-layer experiments
internal RawMongo development
```

---

### 2. What the Protocol Layer Owns

RawMongo Protocol owns binary message shape, not database semantics.

It owns:

```txt picker
OP_MSG header creation
OP_MSG header parsing
request id generation
response id extraction
protocol flags
BSON section 0 encoding/decoding
section 1 document-sequence encoding/decoding
cursor batch placement
binary validation errors
```

It does not own:

```txt picker
socket lifecycle
TLS
SCRAM authentication
connection pooling
server selection
retry strategy
query building
model hydration
schema validation
application authorization
```

Those responsibilities live in the pool, client, collection, cursor, model, or auth layers.

---

### 3. OP_MSG Support

RawMongo Protocol is built around MongoDB `OP_MSG`.

```js picker
const OP_MSG = 2013;
```

The decoder rejects unsupported op codes:

```txt picker
Unsupported OpCode X. Only OP_MSG (2013) is supported.
```

This keeps RawMongo focused on the command protocol path used by modern MongoDB servers.

---

### 4. Request IDs

Every client message needs a request id so MongoDB replies can be correlated to pending operations.

```js picker
const id = protocol.nextRequestId();
```

The implementation increments an internal counter and masks it to a positive 31-bit integer.

```txt picker
requestCounter = (requestCounter + 1) & 0x7fffffff
```

Typical usage inside a connection:

```txt picker
requestId = protocol.nextRequestId()
pendingRequests.set(requestId, promiseHandlers)
socket.write(protocol.encode(command, { requestId }))
...
responseTo = decoded.responseTo
pendingRequests.get(responseTo).resolve(decoded)
```

---

### 5. `encode(command, options)`

`encode()` turns a JavaScript command object into a socket-ready OP_MSG buffer.

```js picker
const packet = protocol.encode({
  ping: 1,
  $db: 'admin',
});
```

Signature:

```ts
encode(command: object, options?: {
  documents?: object[];
  identifier?: string;
  requestId?: number;
  moreToCome?: boolean;
  exhaustAllowed?: boolean;
}): Buffer
```

The encoded message contains:

```txt picker
standard message header
  ├── messageLength
  ├── requestId
  ├── responseTo = 0 for client requests
  └── opCode = OP_MSG

OP_MSG flags
  ├── MORE_TO_COME if enabled
  └── EXHAUST_ALLOWED if enabled

section kind 0
  └── BSON command document

optional section kind 1
  └── document sequence
```

---

### 6. Command Body Encoding

The command object is serialized as BSON and written as OP_MSG section kind 0.

```js picker
const packet = protocol.encode({
  find: 'users',
  filter: { active: true },
  limit: 10,
  $db: 'app',
});
```

Conceptual message body:

```txt picker
kind: 0
bson: {
  find: 'users',
  filter: { active: true },
  limit: 10,
  $db: 'app'
}
```

Higher-level APIs create commands like this automatically.

```js picker
await Mongo.db('app').users
  .find({ active: true })
  .limit(10)
  .toArray();
```

---

### 7. Document Sequences

`encode()` supports OP_MSG section kind 1 for document sequences.

```js picker
const packet = protocol.encode(
  {
    insert: 'users',
    ordered: true,
    $db: 'app',
  },
  {
    identifier: 'documents',
    documents: [
      { name: 'Alice' },
      { name: 'Bob' },
    ],
  }
);
```

Section kind 1 contains:

```txt picker
kind byte = 1
section size
identifier CString
BSON document
BSON document
BSON document
...
```

This is used by write-heavy paths such as `insertMany()`.

---

### 8. Protocol Flags

The protocol supports OP_MSG flags:

```txt picker
FLAG_CHECKSUM_PRESENT = 1 << 0
FLAG_MORE_TO_COME    = 1 << 1
FLAG_EXHAUST_ALLOWED = 1 << 16
```

Encoding supports:

```js picker
protocol.encode(command, {
  moreToCome: true,
  exhaustAllowed: true,
});
```

Checksum support is intentionally conservative: the decoder recognizes the checksum-present flag and skips the checksum trailer, but checksum verification is not currently performed.

---

### 9. Message Header Layout

Every encoded packet starts with the standard MongoDB message header.

```txt picker
int32 messageLength
int32 requestId
int32 responseTo
int32 opCode
```

For client requests:

```txt picker
responseTo = 0
opCode     = 2013
```

For server responses, `responseTo` points back to the client request id.

---

### 10. `decodeFromReader(reader, expectedLength)`

`decodeFromReader()` decodes a framed OP_MSG reply from a reader object.

```js picker
const msg = protocol.decodeFromReader(connection, expectedLength);
```

The reader must provide:

```txt picker
peekInt32LE()
readInt32LE()
readUInt32LE()
readUInt8()
readBytes(length)
skip(length)
```

This reader-based API lets RawMongo decode directly from the connection’s chunk queue.

```txt picker
socket data chunks
  ↓
Connection chunk queue
  ↓
reader interface
  ↓
WireProtocol.decodeFromReader()
```

---

### 11. Length Validation

The decoder validates the message length before trusting the packet.

It checks:

```txt picker
expectedLength mismatch
message length smaller than header
negative remaining payload length
```

Example failure:

```txt picker
Protocol: message length mismatch (header=120, framed=96)
```

This helps detect corrupted framing, parser bugs, truncated network reads, and invalid test fixtures.

---

### 12. Opcode Validation

The decoder reads the opcode from the header and rejects unsupported operations.

```txt picker
Protocol: Unsupported OpCode 2004. Only OP_MSG (2013) is supported.
```

RawMongo currently focuses on `OP_MSG`, not legacy wire-protocol operations.

---

### 13. Section Kind 0 Decode

Section kind 0 is the main BSON command result.

```txt picker
kind = 0
BSON document
```

The decoder validates the BSON size before deserializing.

```txt picker
if bsonSize < 5       → invalid BSON size
if bsonSize > payload → invalid BSON size
```

Result example:

```js picker
{
  requestId: 42,
  responseTo: 41,
  flags: 0,
  ok: 1,
  cursor: {
    id: 0,
    ns: 'app.users',
    firstBatch: []
  }
}
```

---

### 14. Section Kind 1 Decode

Section kind 1 carries a named document sequence.

```txt picker
kind = 1
sectionSize
identifier CString
document
document
document
```

The current effective decoder recognizes cursor batch identifiers:

```txt picker
firstBatch
nextBatch
```

and attaches the documents to:

```txt picker
result.cursor.firstBatch
result.cursor.nextBatch
```

---

### 15. Cursor Batch Decoding

MongoDB may return cursor documents as document sequences. RawMongo Protocol recognizes the common cursor sequence names.

```txt picker
firstBatch → cursor.firstBatch
nextBatch  → cursor.nextBatch
```

This feeds RawMongo cursor behavior:

```js picker
const cursor = Mongo.db('app').users.find({ active: true });

const first = await cursor.next();
const all = await cursor.toArray();
```

The cursor layer can consume these batches without caring about OP_MSG sections.

---

### 16. Lazy Document Materialization

The reader-based path can return document sequence entries as raw BSON buffers, delaying deserialization until cursor consumption.

```txt picker
OP_MSG reply
  ↓
raw BSON batch buffers
  ↓
cursor batch storage
  ↓
BSON.deserialize when materialized
```

This reduces allocation pressure when large result sets are fetched but not immediately converted into JavaScript objects.

---

### 17. `materializeCursorBatches(msg)`

`materializeCursorBatches()` converts raw cursor batch BSON buffers into JavaScript objects in-place.

```js picker
const msg = protocol.decodeFromReader(reader, expectedLength);

protocol.materializeCursorBatches(msg);

console.log(msg.cursor.firstBatch[0]);
```

This is useful when a command path wants eager compatibility behavior.

---

### 18. `decode(buffer)`

`decode()` is the buffer-based compatibility helper.

```js picker
const result = protocol.decode(buffer);
```

It:

```txt picker
validates the input is a Buffer
creates a BufferReader
calls decodeFromReader(reader, buffer.length)
materializes cursor batches
returns the decoded message
```

Use it for:

```txt picker
unit tests
fixtures
protocol snapshots
benchmark isolation
low-level debugging
```

---

### 19. BufferReader

`BufferReader` is the simple internal reader used by `decode(buffer)`.

It exposes:

```txt picker
peekInt32LE()
readInt32LE()
readUInt32LE()
readUInt8()
readBytes(n)
skip(n)
```

This keeps `decodeFromReader()` generic: the same protocol decoder can work with a full buffer reader or the connection’s chunk-queue reader.

---

### 20. Connection Reader Integration

The pool’s `Connection` exposes the same reader interface used by the protocol.

```txt picker
Connection.peekInt32LE()
Connection.readInt32LE()
Connection.readUInt32LE()
Connection.readUInt8()
Connection.readBytes(length)
Connection.skip(length)
```

That means the protocol does not need to know whether bytes came from:

```txt picker
a single full buffer
multiple socket chunks
a BSON document split across packets
```

The connection owns chunk buffering. The protocol owns binary meaning.

---

### 21. Error Model

Protocol errors are explicit `Error` objects with clear messages.

Common messages include:

```txt picker
Protocol: buffer must be a Buffer
Protocol: Message too short
Protocol: invalid message length <n>
Protocol: message length mismatch (...)
Protocol: Unsupported OpCode <n>. Only OP_MSG (2013) is supported.
Protocol: truncated Kind 0 section
Protocol: invalid BSON size <n>
Protocol: truncated Kind 1 section
Protocol: invalid section size <n>
Protocol: unterminated CString
Protocol: truncated BSON in document sequence
Protocol: invalid document size <n>
Protocol: Unknown Section Kind <n>
```

These errors should normally be surfaced through the connection, pool, or MongoClient layer.

---

### 22. Security Posture

RawMongo Protocol treats untrusted bytes carefully.

It validates:

```txt picker
message sizes
section sizes
BSON document sizes
section kind values
CString termination
opcode support
```

Production guidance:

```txt picker
use TLS for remote MongoDB connections
keep max message-size limits aligned with server hello response
log protocol errors as transport/security diagnostics
close/destroy broken sockets after protocol parse failure
avoid exposing direct protocol decode to untrusted application endpoints
```

---

### 23. Performance Posture

RawMongo Protocol is designed for the hot path.

Performance choices:

```txt picker
Buffer.allocUnsafe for packet allocation
single packet allocation during encode
BSON section body copied once into final message
request id generated without object allocation
reader-based decode avoids mandatory Buffer.concat
cursor batches can remain lazy
identifier matching can avoid unnecessary string work in optimized paths
```

The protocol works best when paired with:

```txt picker
ConnectionPool LIFO socket reuse
bounded response-drain loops
inbound backpressure
cursor batch iteration
GridFS streams
async application logic
```

---

### 24. Production Recipes

#### Recipe: low-level ping packet test

```js picker
import { WireProtocol } from '#rawmongo/core/protocol.js';

const protocol = new WireProtocol();

const packet = protocol.encode({
  ping: 1,
  $db: 'admin',
});

if (!Buffer.isBuffer(packet)) {
  throw new Error('Expected protocol packet to be a Buffer');
}
```

---

#### Recipe: command packet with explicit request id

```js picker
const requestId = protocol.nextRequestId();

const packet = protocol.encode(
  {
    find: 'users',
    filter: { active: true },
    $db: 'app',
  },
  {
    requestId,
  }
);
```

This is how a connection can store request-specific promise handlers before writing to the socket.

---

#### Recipe: document sequence packet

```js picker
const packet = protocol.encode(
  {
    insert: 'audit_logs',
    ordered: false,
    $db: 'app',
  },
  {
    identifier: 'documents',
    documents: [
      { action: 'login', created_at: new Date() },
      { action: 'logout', created_at: new Date() },
    ],
  }
);
```

This is the low-level shape behind collection-level bulk-style document sends.

---

#### Recipe: decode a fixture buffer

```js picker
const result = protocol.decode(replyBuffer);

if (result.ok !== 1) {
  throw new Error(result.errmsg || 'MongoDB command failed');
}
```

`decode()` is the best choice when your test already has the full response as one buffer.

---

#### Recipe: decode from a connection reader

```js picker
const expectedLength = connection.peekInt32LE();

if (connection.bufferedBytes >= expectedLength) {
  const result = protocol.decodeFromReader(connection, expectedLength);
  protocol.materializeCursorBatches(result);
}
```

The connection should own framing and buffering. The protocol should own OP_MSG decoding.

---

### 25. Observability Guidance

Protocol-level metrics are usually collected by the connection or client layer, but the protocol determines useful measurement points.

Recommended metrics:

```txt picker
rawmongo_protocol_encode_total
rawmongo_protocol_decode_total
rawmongo_protocol_decode_errors_total
rawmongo_protocol_packet_bytes_total
rawmongo_protocol_document_sequences_total
rawmongo_protocol_cursor_batches_total
rawmongo_protocol_materialized_documents_total
rawmongo_protocol_decode_duration_ms
```

Recommended log fields for protocol errors:

```txt picker
connectionId
requestId
responseTo
messageLength
expectedLength
opCode
flags
sectionKind
error.message
```

Do not log raw document payloads in production unless you have explicit redaction and compliance controls.

---

### 26. Testing Strategy

#### Unit tests

Test `encode()` with:

```txt picker
simple command
explicit request id
moreToCome flag
exhaustAllowed flag
document sequence with one document
document sequence with many documents
empty or missing document sequence
```

Test `decode()` with:

```txt picker
valid OP_MSG response
short message
invalid opcode
invalid message length
truncated section
invalid BSON size
invalid document sequence size
checksum-present flag
```

---

#### Integration tests

Test through `MongoClient`:

```js picker
const client = new MongoClient(process.env.MONGO_URI);
await client.connect();

const result = await client.db('admin').command({ ping: 1 });

await client.close();
```

This validates:

```txt picker
protocol encode
socket write
server response
protocol decode
request correlation
pool release
```

---

#### Cursor tests

Test lazy and materialized batches:

```js picker
const docs = await Mongo.db('app').users
  .find({ active: true })
  .batchSize(2)
  .toArray();
```

Validate:

```txt picker
firstBatch attached
nextBatch attached
cursor id handled
getMore path works
batches materialize correctly
```

---

### 27. Benchmarking Strategy

Useful benchmark targets:

```txt picker
encode ping command
encode find command
encode insert with document sequence
buffer decode simple command reply
reader decode cursor reply
cursor batch materialization
large batch decode
split-chunk reader decode
```

Example benchmark outline:

```js picker
const protocol = new WireProtocol();
const command = { ping: 1, $db: 'admin' };

const start = performance.now();

for (let i = 0; i < 100_000; i++) {
  protocol.encode(command);
}

const elapsed = performance.now() - start;
console.log({ elapsed });
```

Keep protocol benchmarks separate from socket, server, and BSON document-complexity benchmarks so results stay meaningful.

---

### 28. Compatibility Notes

RawMongo Protocol aims for practical OP_MSG compatibility for RawMongo’s production command workload.

Supported today:

```txt picker
OP_MSG command requests
section kind 0 command bodies
section kind 1 document sequences
request id generation
responseTo extraction
cursor firstBatch / nextBatch attachment
reader-based decoding
buffer-based decoding
cursor batch materialization
```

Not currently positioned as:

```txt picker
legacy OP_QUERY / OP_REPLY compatibility layer
standalone public MongoDB protocol library
server selection implementation
retryable-write policy engine
checksum verification engine
compression engine
```

Those may be added or hardened separately if RawMongo expands its low-level driver scope.

---

### 29. Current Implementation Boundary and Hardening Note

The current uploaded `protocol.js` includes multiple definitions of some class methods, including `decodeFromReader()` and cursor-batch materialization helpers. In JavaScript classes, the last method definition wins.

For production release hygiene, keep one canonical implementation that preserves the strongest behavior:

```txt picker
reader-based decode
length validation
OP_MSG validation
generic document sequence assignment
iovec-aware BSON materialization
cursor firstBatch/nextBatch fast path
buffer decode compatibility
```

Recommended cleanup before final public release:

```txt picker
remove older duplicate method definitions
keep iovec-aware materialization
keep generic identifier assignment
keep firstBatch/nextBatch fast path
add tests proving the final method definitions are active
```

This is a source-hygiene note, not a user-facing API limitation for normal application code.

---

### 30. API Reference

#### `new WireProtocol()`

Creates a protocol encoder/decoder instance.

```js picker
const protocol = new WireProtocol();
```

---

#### `nextRequestId()`

Returns the next positive 31-bit request id.

```js picker
const requestId = protocol.nextRequestId();
```

---

#### `encode(command, options)`

Encodes a command into a socket-ready OP_MSG `Buffer`.

```js picker
const packet = protocol.encode(command, options);
```

Options:

```txt picker
requestId
moreToCome
exhaustAllowed
documents
identifier
```

---

#### `decodeFromReader(reader, expectedLength)`

Decodes an OP_MSG response from a streaming reader.

```js picker
const result = protocol.decodeFromReader(reader, expectedLength);
```

Reader contract:

```txt picker
peekInt32LE()
readInt32LE()
readUInt32LE()
readUInt8()
readBytes(length)
skip(length)
```

---

#### `decode(buffer)`

Decodes a complete OP_MSG response from one `Buffer`.

```js picker
const result = protocol.decode(buffer);
```

---

#### `materializeCursorBatches(msg)`

Materializes raw cursor batch documents into JavaScript objects in-place.

```js picker
protocol.materializeCursorBatches(result);
```

---

### 31. Production Checklist

Before relying on RawMongo Protocol in production driver paths, validate:

```txt picker
[ ] OP_MSG encode works for ping, find, insert, update, delete, aggregate
[ ] document sequence encode works for insertMany
[ ] request id correlation works through Connection
[ ] decode rejects malformed message lengths
[ ] decode rejects unsupported opcodes
[ ] decode rejects truncated sections
[ ] cursor firstBatch and nextBatch attach correctly
[ ] cursor batches materialize correctly
[ ] split-chunk reader path is tested
[ ] iovec/coalescing behavior is tested if enabled
[ ] protocol errors destroy or quarantine broken sockets
[ ] protocol payloads are not logged without redaction
[ ] duplicate method definitions are removed before public release
```

---

### 32. Best Practices

Use `WireProtocol` directly only for core driver work.

For application work, prefer:

```js picker
Mongo.db('app').users.find({ active: true });
Mongo.rawDb('app').collection('users');
User.query().where('active', true);
```

For driver work:

```js picker
const packet = protocol.encode(command, options);
const result = protocol.decodeFromReader(reader, expectedLength);
```

Keep the protocol layer:

```txt picker
small
binary-focused
test-heavy
allocation-conscious
semantics-light
transport-friendly
```

That separation is what lets RawMongo be expressive at the top and fast at the bottom.

---
title: RawMongo Protocol
description: Production-grade MongoDB OP_MSG wire-protocol engine for RawMongo, powering BSON command encoding, request IDs, document sequences, cursor batch decoding, and low-allocation transport internals.
version: 1.x
canonical: /docs/1.x/rawmongo/protocol
---


**RawMongo Protocol is the binary wire engine that turns RawMongo commands into MongoDB OP_MSG packets and turns MongoDB replies back into usable driver results.**

It is the deepest layer of RawMongo’s driver stack. It does not know about models, controllers, route handlers, migrations, or query-builder syntax. It owns the low-level MongoDB message format: request ids, OP_MSG headers, flags, BSON command bodies, document sequences, cursor batches, and safe binary decoding.

Most applications never call `WireProtocol` directly. They use `Mongo`, `MongoClient`, `Db`, `Collection`, `Cursor`, `Model`, or `QueryBuilder`. But every database operation eventually passes through this protocol layer.

```txt picker
Mongo.table('users').where('active', true).get()
  ↓
Collection.find({ active: true })
  ↓
MongoClient.executeCommand('app', { find: 'users', filter: ... })
  ↓
Connection.command(command, options)
  ↓
WireProtocol.encode(command, options)
  ↓
TCP/TLS socket.write(buffer)
  ↓
MongoDB server
  ↓
WireProtocol.decodeFromReader(reader, messageLength)
  ↓
RawMongo cursor / command result
```

The result is a zero-dependency protocol engine built on Node.js `Buffer` and RawMongo’s own connection reader.

---

### View Official Documentation

You are reading the official RawNode documentation page for:

```txt picker
http://localhost:3000/docs/1.x/rawmongo/protocol
```

Related RawMongo pages:

```txt picker
/docs/1.x/rawmongo
/docs/1.x/rawmongo/mongo-client
/docs/1.x/rawmongo/pool
/docs/1.x/rawmongo/auth
/docs/1.x/rawmongo/db
/docs/1.x/rawmongo/collection
/docs/1.x/rawmongo/cursor
/docs/1.x/rawmongo/change-stream
/docs/1.x/rawmongo/admin
```

---

### What RawMongo Protocol Is

**RawMongo Protocol is RawMongo’s MongoDB OP_MSG encoder and decoder.**

It is responsible for:

```txt picker
JavaScript command object
  → BSON command body
  → OP_MSG wire message
  → socket write buffer

socket response bytes
  → OP_MSG header validation
  → section parsing
  → BSON body decoding
  → cursor batch attachment
  → command result object
```

It is intentionally small, focused, and stateless from the perspective of database semantics. It does not choose servers, authenticate users, open sockets, retry commands, hydrate models, or run query logic. Those responsibilities belong to higher layers.

```txt picker
Mongo facade      → developer-facing shell/native/fluent API
MongoClient       → connection lifecycle and command execution
ConnectionPool    → TCP/TLS socket ownership and request correlation
Connection        → framed socket reader and pending request map
WireProtocol      → OP_MSG binary encode/decode
BSON              → document serialization/deserialization
```

---

### Strongest Selling Points

#### 1. Built for MongoDB OP_MSG

RawMongo Protocol focuses on modern MongoDB `OP_MSG` command traffic.

```js picker
import { WireProtocol } from '#rawmongo/core/protocol.js';

const protocol = new WireProtocol();

const packet = protocol.encode({
  ping: 1,
  $db: 'admin',
});

socket.write(packet);
```

This keeps the protocol layer lean and optimized for the command path used by modern MongoDB operations.

---

#### 2. Direct BSON command encoding

RawMongo Protocol serializes command documents directly into BSON-backed OP_MSG section 0.

```js picker
const message = protocol.encode({
  find: 'users',
  filter: { active: true },
  limit: 25,
  $db: 'app',
});
```

The application writes JavaScript objects. RawMongo turns them into the binary message MongoDB expects.

---

#### 3. Document sequence support for bulk operations

MongoDB OP_MSG can carry a command body plus a document sequence. RawMongo uses this for high-throughput document operations such as inserts.

```js picker
const packet = protocol.encode(
  {
    insert: 'users',
    ordered: false,
    $db: 'app',
  },
  {
    identifier: 'documents',
    documents: [
      { name: 'Alice', active: true },
      { name: 'Bob', active: true },
    ],
  }
);
```

This avoids stuffing every document into the command body and aligns with MongoDB’s wire-protocol document-sequence shape.

---

#### 4. Request id generation

Each encoded message receives an incremental request id.

```js picker
const requestId = protocol.nextRequestId();

const packet = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId }
);
```

The connection layer uses this request id to correlate each MongoDB reply to the promise waiting for that command.

```txt picker
requestId      → sent by client
responseTo     → returned by server
pendingRequests.get(responseTo) → resolve correct operation
```

---

#### 5. Streaming-reader decode path

RawMongo Protocol can decode from a reader interface rather than requiring a fully concatenated response buffer.

```js picker
const message = protocol.decodeFromReader(connection, expectedLength);
```

The connection provides these reader methods:

```txt picker
peekInt32LE()
readInt32LE()
readUInt32LE()
readUInt8()
readBytes(length)
skip(length)
```

This lets the pool parse messages from its chunk queue while minimizing unnecessary buffer concatenation.

---

#### 6. Cursor batch awareness

MongoDB cursor replies commonly contain `firstBatch` and `nextBatch` document sequences. RawMongo Protocol recognizes these names and attaches them to `result.cursor`.

```txt picker
server document sequence: firstBatch
  → result.cursor.firstBatch

server document sequence: nextBatch
  → result.cursor.nextBatch
```

That makes the protocol layer a direct foundation for `FindCursor`, `AggregationCursor`, `toArray()`, `for await`, `next()`, and `hasNext()`.

---

#### 7. Lazy cursor batch materialization

The protocol path can keep cursor batch documents as raw BSON buffers until the cursor actually needs them.

```txt picker
response arrives
  ↓
firstBatch stored as raw BSON buffers
  ↓
cursor requests document
  ↓
BSON.deserialize only when needed
```

This is important for large result sets. It reduces eager object allocation and lets cursor consumption decide how many documents must become JavaScript objects.

---

#### 8. Buffer-based decode for tests and compatibility

For test suites, low-level diagnostics, and direct packet assertions, the protocol also supports buffer-based decoding.

```js picker
const result = protocol.decode(buffer);
```

This path is useful when the complete OP_MSG response is already available as one buffer.

---

#### 9. Defensive binary validation

The decoder validates message shape before trusting it.

It checks:

```txt picker
message length
expected length mismatch
minimum OP_MSG size
unsupported op codes
invalid BSON section sizes
truncated sections
unterminated CStrings
invalid document sizes
unknown section kinds
```

That makes protocol failures explicit and easier to debug.

---

#### 10. No dependency stack

RawMongo Protocol uses:

```txt picker
Node.js Buffer
RawMongo BSON import
small reader helpers
plain JavaScript classes
```

There is no protocol parser package, no networking framework, and no external driver abstraction layer between RawMongo and the wire format.

---

### Quick Usage

#### Normal application usage

Most applications do not instantiate `WireProtocol` manually.

```js picker
import { Mongo } from '#rawmongo';

const users = await Mongo.db('app').users
  .find({ active: true })
  .limit(25)
  .toArray();
```

This still uses the protocol layer internally.

---

#### Direct protocol usage for internal tests

```js picker
import { WireProtocol } from '#rawmongo/core/protocol.js';

const protocol = new WireProtocol();

const requestId = protocol.nextRequestId();

const packet = protocol.encode(
  {
    ping: 1,
    $db: 'admin',
  },
  {
    requestId,
  }
);

console.log(packet.length);
```

Use direct protocol access for driver tests, benchmarks, and transport-level diagnostics — not for normal app code.

---

#### Bulk insert packet shape

```js picker
const packet = protocol.encode(
  {
    insert: 'events',
    ordered: false,
    comment: 'seed event stream',
    $db: 'analytics',
  },
  {
    identifier: 'documents',
    documents: [
      { type: 'page_view', path: '/', created_at: new Date() },
      { type: 'signup', user_id: 'u_123', created_at: new Date() },
    ],
  }
);
```

Higher-level RawMongo APIs build this shape for you:

```js picker
await Mongo.db('analytics').events.insertMany(
  [
    { type: 'page_view', path: '/' },
    { type: 'signup', user_id: 'u_123' },
  ],
  {
    ordered: false,
    comment: 'seed event stream',
  }
);
```

---

### Where It Fits in RawMongo

```txt picker
┌──────────────────────────────────────────────┐
│ Application / Controller / Service            │
└─────────────────────┬────────────────────────┘
                      │
┌─────────────────────▼────────────────────────┐
│ Mongo / Model / QueryBuilder                  │
└─────────────────────┬────────────────────────┘
                      │
┌─────────────────────▼────────────────────────┐
│ Db / Collection / Cursor                      │
└─────────────────────┬────────────────────────┘
                      │
┌─────────────────────▼────────────────────────┐
│ MongoClient.executeCommand()                  │
└─────────────────────┬────────────────────────┘
                      │
┌─────────────────────▼────────────────────────┐
│ ConnectionPool / Connection                   │
└─────────────────────┬────────────────────────┘
                      │
┌─────────────────────▼────────────────────────┐
│ WireProtocol.encode/decodeFromReader          │
└─────────────────────┬────────────────────────┘
                      │
┌─────────────────────▼────────────────────────┐
│ MongoDB server                                │
└──────────────────────────────────────────────┘
```

The protocol layer is small by design. It is the part of RawMongo that should be easy to test, easy to reason about, and hard to accidentally couple to framework features.

---

### Enterprise Use Cases

#### High-throughput API workloads

RawMongo Protocol powers the command path for every request that touches MongoDB.

```txt picker
HTTP request
  → controller
  → collection command
  → pooled socket
  → OP_MSG
  → MongoDB reply
```

Because the protocol works directly with buffers and reader primitives, it avoids unnecessary middleware layers in the hot path.

---

#### Bulk ingestion

Document sequences make RawMongo efficient for bulk-style writes.

```js picker
await Mongo.collection('events').insertMany(events, {
  ordered: false,
  writeConcern: { w: 'majority' },
  comment: 'daily ingest batch',
});
```

The collection layer sends document arrays through protocol section 1.

---

#### Cursor-heavy exports

For reporting, exports, background jobs, and streaming pipelines, lazy cursor batch behavior matters.

```js picker
for await (const doc of Mongo.db('app').logs.find({ level: 'error' }).batchSize(1000)) {
  await writeExportRow(doc);
}
```

The protocol layer attaches raw batch data to cursor replies; cursor code controls materialization and consumption.

---

#### Driver benchmarking

Protocol-level testing can isolate BSON/OP_MSG performance from query-builder, model, or application overhead.

```js picker
const packet = protocol.encode({ ping: 1, $db: 'admin' });
```

This is useful when validating RawMongo’s transport design.

---

#### Transport hardening

Because the protocol layer validates message sizes and section boundaries, it is the correct place to harden raw binary assumptions.

```txt picker
invalid message length       → protocol error
unsupported opcode           → protocol error
truncated BSON section       → protocol error
invalid document size        → protocol error
unterminated CString         → protocol error
```

---

### Production Positioning

RawMongo Protocol should be treated as an **internal production primitive**.

Use the public APIs for application development:

```js picker
Mongo.db('app').users.find({ active: true });
Mongo.rawDb('app').collection('users');
User.query().where('active', true);
```

Use protocol directly only when building:

```txt picker
RawMongo core tests
wire-protocol benchmarks
custom connection experiments
driver internals
transport diagnostics
```

---

### Current Implementation Boundaries

RawMongo Protocol is intentionally focused on modern command traffic.

Current public expectations:

```txt picker
OP_MSG command encoding
OP_MSG reply decoding
BSON command body serialization
Section 1 document sequences
request id generation
cursor batch attachment
buffer-based decode
reader-based decode
cursor batch materialization
```

Not intended as the user-facing API for:

```txt picker
query building
model hydration
authentication
connection pooling
server selection
schema validation
transactions by itself
retryable writes by itself
```

Those are owned by other RawMongo layers.

> Implementation note: the uploaded protocol source currently contains repeated definitions for `decodeFromReader()` and cursor-batch materialization helpers. JavaScript class method resolution uses the last definition. Before public release, keep the strongest final implementation in one place so the iovec-aware and generic document-sequence behavior cannot be shadowed by an older duplicate method.

---

### The RawMongo Protocol Promise

RawMongo Protocol exists so RawMongo can stay:

```txt picker
fast at the socket boundary
clear at the driver boundary
safe at the binary boundary
small at the dependency boundary
friendly at the application boundary
```

It is not the part developers see first — but it is one of the reasons the parts they do see can feel fast, native, and dependable.

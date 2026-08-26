---
title: Integration Patterns
description: CHAPTER 4 — Recipes and Integration Patterns
section: rawmongo-protocol
docPath: rawmongo/protocol
category: Integration Patterns
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter turns `WireProtocol` from a reference API into working patterns. The examples move from direct frame-level use to the real call paths RawMongo uses in `pool.js`, `collection.js`, `cursor.js`, `mongo_client.js`, and `change_stream.js`.

### **1. Integration Patterns at a Glance**

#### **1.1 Where `WireProtocol` actually sits**

| Caller / layer                        | What it prepares before protocol runs                                          | Protocol entry point                | What happens after decode                                         |
| ------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------- | ----------------------------------------------------------------- |
| `Connection.handshake()`              | Builds a body-only `hello` command                                             | `encode()` / `decodeFromReader()`   | Response is matched by `responseTo`                               |
| `MongoClient.executeCommand()`        | Adds `$db`; may also add session / transaction fields                          | `Connection.command()` → `encode()` | Reply comes back as a plain message object                        |
| `Collection.insertMany()`             | Adds missing `_id` values, then passes `documents` + `identifier: "documents"` | `encode()`                          | Server reply is a normal body document                            |
| Non-cursor command paths in `pool.js` | Track `requestId`, frame lengths, lazy/eager mode                              | `decodeFromReader()`                | `materializeCursorBatches(msg)` runs unless `lazyDocuments: true` |
| `FindCursor` / `AggregationCursor`    | Force `lazyDocuments: true` on initial and `getMore` commands                  | `decodeFromReader()`                | `cursor.next()` lazily BSON-deserializes each document            |
| `ChangeStream`                        | Wraps an `AggregationCursor`                                                   | Same as cursor path                 | Same lazy-per-document behavior                                   |

#### **1.2 End-to-end flow**

```text picker
Db / Collection / Cursor / Session
               |
               v
MongoClient.executeCommand()
               |
               v
Connection.command()
               |
               v
WireProtocol.encode()
               |
               v
socket.write(...)
               |
               v
incoming socket chunks
               |
               v
Connection reader contract
               |
               v
WireProtocol.decodeFromReader()
               |
      +--------+--------+
      |                 |
      v                 v
eager materialize   leave raw batch docs
(non-cursor path)   (cursor path)
      |                 |
      v                 v
 caller gets objects   cursor.next() deserializes lazily
```

> **Note**
> `WireProtocol` does not add `$db`, `_id`, session IDs, transaction fields, or cursor semantics. It only serializes the final command document and decodes the reply frame.

---

### **2. Recipes**

#### **2.1 Recipe 1 — Round-trip a body-only frame in a unit test**

Use this when you want the safest direct protocol test in the current source snapshot.

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { ping: 1, $db: 'admin' },
  { requestId: 42 }
);

const msg = protocol.decode(wire);

console.log(msg.requestId);  // 42
console.log(msg.responseTo); // 0
console.log(msg.flags);      // 0
console.log(msg.ping);       // 1
console.log(msg.$db);        // 'admin'
```

##### **Why this works**

* `encode()` always writes a full `OP_MSG` request frame.
* `decode(buffer)` wraps the frame in the internal `BufferReader`.
* Body-only messages avoid the current Section Kind `1` decode caveat in this snapshot.

> **Tip**
> When you decode an outgoing request buffer, `responseTo` is still `0`. That is expected because client requests are encoded with `responseTo = 0`.

---

#### **2.2 Recipe 2 — Reuse one `WireProtocol` instance per transport**

This matches how `pool.js` uses the module.

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

export function send(socket, command, options = {}) {
  const requestId = options.requestId || protocol.nextRequestId();
  const wire = protocol.encode(command, { ...options, requestId });

  socket.write(wire);
  return requestId;
}
```

##### **Why this works**

A `WireProtocol` instance is stateful. Reusing it preserves:

* monotonic request ID generation
* scratch-buffer reuse for identifier parsing
* scratch-buffer reuse for iovec coalescing helpers

> **Warning**
> Do not create a fresh `WireProtocol` for every message unless you intentionally want request IDs to restart from `1` and scratch memory reuse to disappear.

---

#### **2.3 Recipe 3 — Encode an insert-style request with a document sequence**

This is the direct low-level way to use Section Kind `1`.

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const wire = protocol.encode(
  {
    insert: 'users',
    ordered: true,
    $db: 'app'
  },
  {
    requestId: 7,
    identifier: 'documents',
    documents: [
      { _id: 1, name: 'Ada' },
      { _id: 2, name: 'Grace' }
    ]
  }
);

console.log(Buffer.isBuffer(wire)); // true
console.log(wire.readInt32LE(12));  // 2013 (OP_MSG)
```

##### **Why this works**

* the command body stays in Section Kind `0`
* the array passed in `documents` is written into one Section Kind `1`
* the sequence identifier is the CString `"documents"`

##### **What `WireProtocol` does not do here**

* it does not generate `_id`
* it does not validate MongoDB command semantics
* it does not move array fields out of the body automatically

> **Note**
> In this codebase, Section Kind `1` is most visibly used for insert-style writes. The protocol layer itself is generic, but higher layers decide when to use it.

---

#### **2.4 Recipe 4 — Use `Collection.insertMany()` to drive the same sequence path**

This is the application-facing way RawMongo reaches the same protocol behavior.

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://localhost:27017/app').connect();

try {
  const users = client.db().collection('users');

  const result = await users.insertMany([
    { name: 'Ada' },
    { name: 'Grace' }
  ]);

  console.log(result.acknowledged); // true
  console.log(result.insertedCount); // server reply n
  console.log(result.insertedIds);   // _id values filled in by Collection.insertMany()
} finally {
  await client.close();
}
```

##### **What happens underneath**

`Collection.insertMany()`:

1. mutates each input document to add `_id` when missing
2. builds the body command:

   ```js picker
   { insert: this.collectionName, ordered: options.ordered ?? true }
   ```
3. calls:

   ```js picker
   this.execute(cmd, {
     documents: preparedDocs,
     identifier: 'documents'
   })
   ```
4. `WireProtocol.encode()` turns that into one `OP_MSG` with a sequence section

> **Warning**
> In this codebase, `bulkWrite()` does **not** collapse many write models into one protocol-level batch. It loops over higher-level operations. Do not assume it uses the same single-frame sequence path as `insertMany()`.

---

#### **2.5 Recipe 5 — Correlate requests and replies with `requestId` / `responseTo`**

This is the core transport pattern used by `Connection.command()` and `_drainIncoming()`.

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();
const pendingRequests = new Map();

function send(socket, doc, options = {}) {
  const requestId = options.requestId || protocol.nextRequestId();
  const wire = protocol.encode(doc, { ...options, requestId });

  return new Promise((resolve, reject) => {
    pendingRequests.set(requestId, {
      resolve,
      reject,
      lazyDocuments: options.lazyDocuments === true
    });

    socket.write(wire);
  });
}

function onFramedMessage(reader, msgLength) {
  const msg = protocol.decodeFromReader(reader, msgLength);
  const request = pendingRequests.get(msg.responseTo);

  if (!request) return;

  if (!request.lazyDocuments) {
    protocol.materializeCursorBatches(msg);
  }

  pendingRequests.delete(msg.responseTo);

  if (msg.ok === 0) {
    request.reject(new Error(msg.errmsg || 'Unknown MongoDB Error', { cause: msg }));
  } else {
    request.resolve(msg);
  }
}
```

##### **Why this works**

* the outgoing request ID becomes the server reply’s `responseTo`
* `pool.js` stores pending resolvers by request ID
* eager batch materialization is delayed until after frame decode, and skipped for lazy cursor paths

> **Tip**
> The real pool deletes the pending entry **after** successful decode and optional materialization. That lets connection teardown reject still-tracked requests if materialization throws.

---

#### **2.6 Recipe 6 — Preserve eager object batches for ordinary command APIs**

Non-cursor APIs expect plain JavaScript objects, not raw BSON buffers.

##### **Low-level pattern**

```js picker
const msg = protocol.decodeFromReader(reader, msgLength);
protocol.materializeCursorBatches(msg);

// msg.cursor.firstBatch / nextBatch are now Object[] when they were Buffer[].
```

##### **Higher-level example**

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://localhost:27017/app').connect();

try {
  const res = await client.db('app').command({ listCollections: 1 });

  console.log(Array.isArray(res.cursor.firstBatch)); // true
  console.log(typeof res.cursor.firstBatch[0]);      // 'object' (when a collection exists)
} finally {
  await client.close();
}
```

##### **Why this works**

`pool.js` checks the pending request metadata:

* if `lazyDocuments !== true`, it calls `protocol.materializeCursorBatches(msg)`
* that preserves old “already parsed objects” behavior for ordinary command callers

> **Note**
> The active materializer only targets top-level `msg.cursor.firstBatch` and `msg.cursor.nextBatch`. It is not a generic deep BSON-walk.

---

#### **2.7 Recipe 7 — Keep cursor batches lazy and deserialize one document at a time**

This is how `FindCursor`, `AggregationCursor`, and `ChangeStream` avoid eager whole-batch parsing.

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://localhost:27017/app').connect();

try {
  const cursor = client
    .db('app')
    .collection('users')
    .find({ active: true })
    .batchSize(100);

  for await (const doc of cursor) {
    console.log(doc);
  }
} finally {
  await client.close();
}
```

##### **What happens underneath**

`AbstractCursor._initialize()` and `_getMore()` call:

```js picker
this.client.executeCommand(dbName, cmd, {
  ...this.options,
  lazyDocuments: true
});
```

That causes `pool.js` to:

* decode the frame
* **skip** eager `materializeCursorBatches(msg)`

Then `cursor.next()` does lazy per-document work:

* if the batch entry is a `Buffer`, it calls `BSON.deserialize(doc)`
* if the batch entry is an iovec-like object, it coalesces then deserializes it

##### **Where this same pattern is reused**

* `collection.find()`
* `collection.aggregate()`
* `collection.watch()`
* `db.watch()`
* `client.watch()`

Because `ChangeStream` wraps an `AggregationCursor`, it inherits the same lazy batch flow.

---

#### **2.8 Recipe 8 — Let `MongoClient.executeCommand()` finalize `$db`, session, and transaction fields**

`WireProtocol` should serialize the **final** command, not invent command fields itself.

```js picker
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://localhost:27017/app').connect();
const session = client.startSession();

try {
  session.startTransaction();

  await client.executeCommand(
    'app',
    {
      find: 'users',
      filter: { active: true }
    },
    { session }
  );

  await session.commitTransaction();
} catch (err) {
  await session.abortTransaction();
  throw err;
} finally {
  session.endSession();
  await client.close();
}
```

##### **Why this matters to the protocol layer**

Before the command reaches `Connection.command()`, `MongoClient.executeCommand()` may inject:

* `$db`
* `lsid`
* `txnNumber`
* `autocommit: false`
* `startTransaction: true` on the first in-transaction command

`WireProtocol.encode()` then serializes whatever final document it is given.

> **Tip**
> If you are already going through `MongoClient.executeCommand()`, `Db.command()`, or `Collection.execute()`, do not re-add `$db` or session fields manually at the protocol layer.

---

#### **2.9 Recipe 9 — Encode the initial `hello` handshake request**

The first real message on a new connection uses the same body-only protocol path.

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const helloCmd = {
  hello: 1,
  $db: 'admin',
  client: {
    driver: { name: 'rawnode-rawmongo', version: '1.0.0' },
    os: { type: process.platform, architecture: process.arch }
  }
};

const requestId = protocol.nextRequestId();
const wire = protocol.encode(helloCmd, { requestId });

console.log(wire.readInt32LE(12)); // 2013
```

##### **Why this matters**

This shows the real separation of concerns:

* handshake command construction belongs to `pool.js`
* authentication belongs to `auth.js`
* protocol framing belongs to `WireProtocol`

> **Note**
> `WireProtocol` does not know that this is a handshake. It only sees a BSON command document.

---

#### **2.10 Recipe 10 — Fail fast on malformed frames and reject all in-flight work**

This is the operational safety pattern used in the connection layer.

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();
const pendingRequests = new Map();

function processOneFrame(reader, maxMessageSizeBytes) {
  const msgLength = reader.peekInt32LE();

  if (msgLength < 16 || msgLength > maxMessageSizeBytes) {
    throw new Error(`Protocol: invalid message length ${msgLength}`);
  }

  const msg = protocol.decodeFromReader(reader, msgLength);
  const request = pendingRequests.get(msg.responseTo);

  if (!request) return;

  if (!request.lazyDocuments) {
    protocol.materializeCursorBatches(msg);
  }

  pendingRequests.delete(msg.responseTo);

  if (msg.ok === 0) {
    request.reject(new Error(msg.errmsg || 'Unknown MongoDB Error', { cause: msg }));
  } else {
    request.resolve(msg);
  }
}

function destroy(socket, error) {
  for (const [, req] of pendingRequests) {
    req.reject(error || new Error('Connection closed'));
  }
  pendingRequests.clear();
  socket.destroy();
}
```

##### **Why this works**

`pool.js` does three important things:

1. validates message length before decode
2. destroys the connection if decode or materialization throws
3. rejects every pending request on teardown

That prevents a partially corrupted stream from silently poisoning later replies.

> **Warning**
> A protocol error is treated as a connection-level failure, not a single-request failure. That is the correct posture for framed socket protocols.

---

### **3. Snapshot-Specific Guardrails**

These are not abstract cautions. They come directly from the current `protocol.js` source snapshot.

#### **3.1 Prefer `decode(buffer)` or contiguous body reads in custom readers**

The active bottom `decodeFromReader()` currently does:

```js picker
const bsonBuffer = reader.readBytes(bsonSize);
body = BSON.deserialize(bsonBuffer);
```

That means a custom reader that returns an iovec-like value for a split Section Kind `0` body is unsafe in this snapshot.

##### **Safe options**

* use `decode(buffer)` when you already have a contiguous full frame
* or make your custom `readBytes(n)` return a contiguous `Buffer` for body BSON

```js picker
readBytes(n) {
  const out = Buffer.allocUnsafe(n);
  // copy n bytes from your chunk queue into `out`
  return out;
}
```

> **Warning**
> The earlier helper `_ensureBsonBuffer()` still exists in the file, but the active bottom `decodeFromReader()` no longer calls it.

#### **3.2 Do not rely on Section Kind `1` decode round-trips in this snapshot**

The active bottom `decodeFromReader()` references `ID_CURSOR_FIRST_BATCH` and `ID_CURSOR_NEXT_BATCH`, but the file defines only `ID_FIRST_BATCH_BYTES` and `ID_NEXT_BATCH_BYTES`.

##### **Practical consequence**

Treat this as:

* **safe for encode-side outgoing sequences**
* **not safe for generic encode+decode sequence round-trip tests**

##### **Safer test pattern**

Inspect the outgoing frame rather than round-tripping it through the active Kind `1` decode path.

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

const wire = protocol.encode(
  { insert: 'users', $db: 'app' },
  {
    requestId: 9,
    identifier: 'documents',
    documents: [{ _id: 1, name: 'Ada' }]
  }
);

console.log(wire.readInt32LE(12)); // 2013
console.log(wire[20]);             // 0 => first section kind is body
console.log(wire.includes(Buffer.from('documents\0', 'utf8'))); // true
```

#### **3.3 Do not expect the protocol layer to mutate documents for you**

`WireProtocol` is intentionally narrow.

It does **not**:

* add missing `_id`
* add `$db`
* inject session fields
* add transaction fields
* convert write models into batch protocol messages

Those behaviors live in:

* `Collection.insertMany()`
* `MongoClient.executeCommand()`
* `ClientSession`
* higher driver/ORM layers

---

### **4. Chapter Summary**

`WireProtocol` becomes most useful when you pair it with the right surrounding layer:

* use direct `encode()` / `decode()` for controlled body-only frame tests
* use one shared instance per transport
* use `documents` + `identifier` for outgoing insert-style sequence sections
* let `pool.js` decide eager vs lazy batch materialization
* let `MongoClient.executeCommand()` finalize command fields before encoding
* treat malformed protocol data as a connection failure, not a recoverable single-request error

The most important practical constraint in this source snapshot is that **body-only direct use is solid, outgoing sequence encoding is solid, but reader-based Section Kind `1` decode should be treated carefully**.



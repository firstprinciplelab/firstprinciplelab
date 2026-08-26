---
title: Cross-Module Call Flows
description: CHAPTER 9 — Cross-Module Call Flows and Ownership Boundaries
section: rawmongo-protocol
docPath: rawmongo/protocol
category: Cross-Module Call Flows
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]
---

 *(Production-Grade, Enterprise-Level Documentation)*

---

This chapter explains **where `protocol.js` starts and stops** in the real RawMongo runtime. The file is important, but it does not own command construction, cursor policy, session injection, authentication, or package exports. Those responsibilities are split across `collection.js`, `db.js`, `mongo_client.js`, `pool.js`, `cursor.js`, `session.js`, `auth.js`, and `index.js`. Reading `protocol.js` in isolation is not enough to understand how RawMongo actually behaves on the wire.

> **Note**
> This chapter is intentionally about **integration truth**, not new API surface. It shows how the surrounding modules feed `WireProtocol`, and which layer you must change when behavior needs to move.

---

### **1. Ownership Matrix**

#### **1.1 Who owns what**

| Module            | Owns                                                                                                                     | Does **not** own                                                                | Source anchor                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- | --------------------------------------------------- |
| `protocol.js`     | `OP_MSG` encode/decode, section parsing, request ID generation, raw-to-object batch materialization helpers              | `$db`, sessions, transaction policy, auth flow, socket lifecycle, pool behavior | `protocol.js` lines 82–159, 179–354, 506–658        |
| `pool.js`         | Socket I/O, chunk queue, framing, request correlation, inbound backpressure, eager-vs-lazy materialization decision      | BSON command shaping, session metadata injection, collection semantics          | `pool.js` lines 11, 27–48, 89–158, 180–280, 355–520 |
| `mongo_client.js` | URI parsing, pool creation, `$db` injection, session/transaction field injection, default DB, top-level command dispatch | Raw binary protocol encoding                                                    | `mongo_client.js` lines 36–89, 128–161              |
| `collection.js`   | Collection-level CRUD API, `insertMany()` batching choice, `_id` generation for inserts                                  | Binary frame building, socket writes                                            | `collection.js` lines 33–35, 41–55, 91–127, 129–179 |
| `cursor.js`       | Async iteration, `getMore`, lazy per-document BSON parsing, cursor lifecycle                                             | Header decode, socket framing                                                   | `cursor.js` lines 70–104, 107–141, 163–231          |
| `session.js`      | Session state, transaction state, `commitTransaction()`, `abortTransaction()`, `endSession()`                            | Injection of transaction fields into outgoing commands                          | `session.js` lines 16–33, 39–110                    |
| `auth.js`         | SCRAM-SHA-256 conversation and proof/signature checks                                                                    | General `OP_MSG` codec logic                                                    | `auth.js` flow used via `pool.js` handshake path    |
| `index.js`        | Package-root public exports                                                                                              | Direct export of `WireProtocol`                                                 | `index.js` lines 11–61                              |

#### **1.2 The practical consequence**

When something changes, the correct file depends on **what kind of behavior it is**:

* Change **message bytes or section parsing** in `protocol.js`.
* Change **when commands get `$db`, `lsid`, `txnNumber`, or `startTransaction`** in `mongo_client.js`.
* Change **socket framing, pending request handling, or eager/lazy batch policy** in `pool.js`.
* Change **cursor consumption behavior** in `cursor.js`.
* Change **insert batching semantics** in `collection.js`.
* Change **authentication messages** in `auth.js`.
* Change **what is publicly importable from the package root** in `index.js`.

---

### **2. End-to-End Flow: Ordinary Command**

#### **2.1 Call path**

For an ordinary database or collection command, the stack is:

```text picker
Db.command(...) / Collection.execute(...)
            ↓
MongoClient.executeCommand(dbName, command, options)
            ↓
Connection.command(finalCommand, options)
            ↓
WireProtocol.encode(finalCommand, protocolOptions)
            ↓
socket.write(buffer)
            ↓
Connection._drainIncoming()
            ↓
WireProtocol.decodeFromReader(connectionReader, msgLength)
            ↓
optional protocol.materializeCursorBatches(msg)
            ↓
resolved reply object
```

#### **2.2 What each layer contributes**

##### **`Db` / `Collection`**

These layers decide the logical command and target namespace.

```js
async execute(command, options = {}) {
  return this.db.client.executeCommand(this.db.databaseName, command, options);
}
```

They do **not** build wire frames.

##### **`MongoClient.executeCommand()`**

This is the last high-level command-shaping step before the transport layer. It:

* clones the command into `finalCommand`
* injects `$db`
* optionally injects session and transaction fields
* acquires a connection from the pool
* delegates to `conn.command(finalCommand, options)`

##### **`Connection.command()`**

This is where transport bookkeeping begins. It:

* allocates or accepts a request ID
* calls `protocol.encode(...)`
* stores `{ resolve, reject, lazyDocuments }` in `pendingRequests`
* writes the encoded `Buffer` to the socket

##### **`WireProtocol.encode()`**

This is the first point where the request becomes binary. It writes:

* 16-byte standard header
* flags
* Section Kind `0`
* optional Section Kind `1`

##### **`Connection._drainIncoming()`**

This is where the reply is framed, parsed, matched, and optionally materialized.

It:

* peeks `msgLength`
* validates it against `_maxMessageSizeBytes`
* calls `protocol.decodeFromReader(this, msgLength)`
* looks up the pending request by `msg.responseTo`
* eagerly calls `protocol.materializeCursorBatches(msg)` unless `lazyDocuments` was requested
* resolves or rejects the stored promise

> **Tip**
> The protocol layer does not decide eager-vs-lazy cursor materialization on its own. The pool does.

---

### **3. Insert Flow: Why `insertMany()` Uses Section Kind `1`**

#### **3.1 Application-facing path**

`Collection.insertMany()` is the clearest example of a higher layer deliberately using protocol features.

It performs three important actions before `WireProtocol` runs:

1. It mutates each input document to add `_id` when missing.
2. It builds a compact body command:

   ```js picker
   { insert: this.collectionName, ordered: options.ordered ?? true }
   ```
3. It passes the actual documents separately through protocol options:

   ```js picker
   {
     documents: preparedDocs,
     identifier: "documents"
   }
   ```

#### **3.2 Resulting wire shape**

That becomes:

```text picker
Section Kind 0:
  { insert: <collection>, ordered: <bool>, $db: <db> }

Section Kind 1:
  identifier = "documents"
  docs = BSON(document1) + BSON(document2) + ...
```

This is not an automatic transformation inside `protocol.js`. The decision is made in `collection.js`, and `protocol.js` merely serializes the structure it was given.

#### **3.3 Why this boundary matters**

If you want to change how insert batching works, the first file to inspect is **`collection.js`**, not `protocol.js`.

For example:

* changing `_id` generation belongs in `collection.js`
* changing `ordered` defaults belongs in `collection.js`
* changing how a document sequence is physically encoded belongs in `protocol.js`

> **Warning**
> `bulkWrite()` in this codebase does **not** collapse mixed operations into one protocol-level write batch. It loops through operations and calls the higher-level CRUD methods one by one.

---

### **4. Cursor Flow: Lazy Documents Are a Cross-Module Contract**

#### **4.1 Why cursors are special**

Cursors deliberately avoid the eager behavior used for ordinary command replies.

The contract is split across **three** layers:

| Layer       | Responsibility                                                              |
| ----------- | --------------------------------------------------------------------------- |
| `cursor.js` | Forces `lazyDocuments: true` on initial and `getMore` commands              |
| `pool.js`   | Skips `protocol.materializeCursorBatches(msg)` when `lazyDocuments` is true |
| `cursor.js` | Deserializes each document lazily in `next()`                               |

#### **4.2 Initialization path**

In `_initialize()` and `_getMore()`, the cursor code builds execution options like this:

```js
const execOptions =
  this.options && typeof this.options === 'object'
    ? { ...this.options, lazyDocuments: true }
    : { lazyDocuments: true };
```

That flag is then passed into `this.client.executeCommand(...)`.

#### **4.3 Transport effect**

`Connection.command()` stores that flag in `pendingRequests`:

```js
const lazyDocuments = options && options.lazyDocuments === true;
this.pendingRequests.set(requestId, { resolve, reject, lazyDocuments });
```

Then `_drainIncoming()` checks it:

```js
if (!request.lazyDocuments) protocol.materializeCursorBatches(msg);
```

So for cursor paths:

* `decodeFromReader()` parses the reply
* raw batch entries remain raw
* the pool does **not** eagerly turn them into JS objects

#### **4.4 Consumption effect**

`cursor.next()` then performs per-document lazy parse:

```js
if (Buffer.isBuffer(doc)) {
  doc = BSON.deserialize(doc);
} else if (doc && doc.__iovec === 1) {
  doc = BSON.deserialize(this._coalesceIovec(doc));
}
```

That means `cursor.js` has its **own** iovec-coalescing logic, separate from `protocol.js`.

#### **4.5 Why this matters for maintainers**

If you change eager/lazy cursor behavior in `protocol.js` only, you have not changed the full system. The actual behavior is a coordinated design across:

* `protocol.js`
* `pool.js`
* `cursor.js`

> **Note**
> This is also why cursor iteration remains healthier than eager non-cursor materialization in the current source snapshot: the cursor layer explicitly handles both `Buffer` and iovec-backed documents when consuming them.

---

### **5. Session and Transaction Flow**

#### **5.1 Session state is not protocol state**

`ClientSession` owns:

* `id`
* `inTransaction`
* `txnNumber`
* `isStartingTransaction`
* `hasEnded`

It does **not** directly write those values onto wire frames.

#### **5.2 Injection happens in `MongoClient.executeCommand()`**

Just before the connection is asked to send a command, `MongoClient.executeCommand()` injects transaction/session metadata into `finalCommand`:

* `lsid = { id: session.id }`
* `txnNumber = new BSON.Long(session.txnNumber)`
* `autocommit = false`
* `startTransaction = true` on the first transactional command only

Then it resets `session.isStartingTransaction = false`.

#### **5.3 Commit and abort**

`ClientSession.commitTransaction()` and `abortTransaction()` do not bypass the driver stack. They call:

```js
this.client.executeCommand("admin", { commitTransaction: 1 }, { session: this })
this.client.executeCommand("admin", { abortTransaction: 1 }, { session: this })
```

So transaction commands still go through:

* command shaping
* pool acquisition
* `Connection.command()`
* `WireProtocol.encode()`

#### **5.4 What `protocol.js` sees**

From the protocol layer’s perspective, there is no such thing as a “session command” or “transaction command.” There is only a final BSON document that already includes fields such as `lsid`, `txnNumber`, `autocommit`, or `startTransaction`.

> **Tip**
> If transaction fields are wrong on the wire, the first file to inspect is usually `mongo_client.js`, not `protocol.js`.

---

### **6. Handshake and Authentication Flow**

#### **6.1 First connection step**

When a `Connection` opens, `pool.js` runs:

1. `hello`
2. optional authentication

The initial `hello` command is built in `handshake()` and sent through the same `command()` path as any other command.

#### **6.2 Framing limit update**

After the `hello` reply, `pool.js` updates `_maxMessageSizeBytes` from the server response when available. That means framing safety in `_drainIncoming()` depends partly on the handshake result, not just constructor defaults.

#### **6.3 Authentication path**

If credentials exist, `pool.js` constructs `new ScramSHA256()` and calls `auth.execute(this, credentials)`.

`ScramSHA256.execute(...)` then sends `saslStart` / `saslContinue` commands using `connection.command(...)`.

So the auth stack is layered like this:

```text picker
ScramSHA256
    ↓ builds auth commands
Connection.command(...)
    ↓
WireProtocol.encode(...)
    ↓
socket
```

#### **6.4 Important boundary**

`protocol.js` does **not** implement:

* nonce generation
* SCRAM proof generation
* server signature verification

Those behaviors belong to `auth.js`.

> **Warning**
> `WireProtocol` can carry credential-bearing commands, but it does not redact, validate, or interpret them.

---

### **7. Change Streams Reuse the Cursor Path**

#### **7.1 Change stream construction**

`ChangeStream` is not a separate transport system. It wraps cursor infrastructure.

Depending on whether the parent is a `Collection`, `Db`, or `MongoClient`, `change_stream.js` builds an aggregation-style cursor and then consumes it.

#### **7.2 Why this matters**

Because change streams sit on top of aggregation cursors, they inherit:

* `lazyDocuments: true`
* `getMore`
* per-document BSON parse in `cursor.next()`
* transport decode through `WireProtocol`

So a protocol-level cursor batch change can affect:

* `find()`
* `aggregate()`
* `watch()` on a collection
* `watch()` on a database
* cluster-wide `watch()` from `MongoClient`

---

### **8. Export Boundary and Intended Import Path**

#### **8.1 Package root behavior**

RawMongo’s `index.js` exports:

* `MongoClient`
* `Db`
* `Collection`
* `Admin`
* ORM classes
* migration classes
* GridFS bucket
* BSON types

It does **not** export `WireProtocol`.

#### **8.2 Practical meaning**

That tells you how the codebase intends the module to be used:

* `MongoClient`, `Db`, `Collection`, `Cursor`, and `Model` are promoted surfaces
* `WireProtocol` is file-level infrastructure

So the correct mental model is:

```text picker
public driver / ORM APIs
        above
    transport internals
        above
     raw socket
```

and `protocol.js` lives in the **transport internals** layer.

> **Note**
> Direct imports from `src/rawmongo/core/protocol.js` are possible at source level, but the package root does not advertise them as the supported application surface.

---

### **9. Change Checklist: Which File Should You Edit?**

| Desired behavior change                                                                            | Primary file      | Why                                         |
| -------------------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------- |
| Change `OP_MSG` flags, section bytes, request/response framing, checksum handling, or decode logic | `protocol.js`     | This is the binary codec                    |
| Change request tracking, backpressure, inbound chunk handling, or eager/lazy batch decision        | `pool.js`         | This owns socket and pending-request policy |
| Change `$db`, `lsid`, `txnNumber`, `autocommit`, or `startTransaction` injection                   | `mongo_client.js` | This is where final commands are shaped     |
| Change `_id` generation for inserts or whether inserts use protocol document sequences             | `collection.js`   | This owns collection-level CRUD semantics   |
| Change cursor batch consumption strategy or per-document BSON parsing                              | `cursor.js`       | This owns iteration behavior                |
| Change SCRAM flow, nonce logic, or signature checks                                                | `auth.js`         | This owns authentication semantics          |
| Make `WireProtocol` importable from the package root                                               | `index.js`        | This owns public exports                    |

---

### **10. Source Anchors for This Chapter**

These are the most relevant code regions behind the integration behaviors described above.

| File              | Key lines | What they show                                                                              |
| ----------------- | --------- | ------------------------------------------------------------------------------------------- |
| `protocol.js`     | 82–159    | encode path, flags, section writing                                                         |
| `protocol.js`     | 179–354   | earlier helper-rich reader decode, generic sequence assignment, iovec-aware materialization |
| `protocol.js`     | 442–658   | duplicate bottom overrides, active materialization and active reader decode                 |
| `pool.js`         | 11, 18–48 | shared `WireProtocol` instance and connection state                                         |
| `pool.js`         | 89–158    | handshake and `Connection.command()`                                                        |
| `pool.js`         | 180–280   | framed reply handling and eager/lazy decision                                               |
| `pool.js`         | 355–520   | reader contract and iovec-returning `_readBytes()`                                          |
| `mongo_client.js` | 36–89     | URI parsing and pool setup                                                                  |
| `mongo_client.js` | 128–161   | `$db`, `lsid`, `txnNumber`, `autocommit`, `startTransaction` injection                      |
| `collection.js`   | 33–35     | collection command delegation                                                               |
| `collection.js`   | 99–127    | `insertMany()` `_id` mutation and protocol document sequence use                            |
| `cursor.js`       | 70–104    | lazy per-document BSON parse in `next()`                                                    |
| `cursor.js`       | 163–231   | `_initialize()` / `_getMore()` forcing `lazyDocuments: true`                                |
| `session.js`      | 39–110    | transaction state transitions and admin commands                                            |
| `index.js`        | 11–61     | package-root exports excluding `WireProtocol`                                               |

---

### **11. Chapter Summary**

`protocol.js` is the **wire codec**, not the whole driver.

RawMongo’s real runtime behavior emerges from a layered pipeline:

* `Collection` and `Db` decide **what command to run**
* `MongoClient.executeCommand()` decides **what metadata must be injected**
* `Connection.command()` decides **how the command becomes an in-flight request**
* `WireProtocol` decides **how bytes are written and parsed**
* `pool.js` decides **whether cursor batches stay raw or get eagerly materialized**
* `cursor.js` decides **how lazy batches become documents during iteration**
* `auth.js` decides **how SCRAM commands are generated and verified**
* `index.js` decides **which surfaces are public**

That boundary map is the key to changing the right file, documenting the right guarantee, and avoiding the most common maintenance mistake around `protocol.js`: expecting it to own behavior that is actually defined somewhere else.



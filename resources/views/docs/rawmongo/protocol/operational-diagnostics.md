---
title: Operational Diagnostics
description: CHAPTER 17 — Operational Diagnostics, Safe Instrumentation, and Telemetry Boundaries
section: rawmongo-protocol
docPath: rawmongo/protocol
category: Operational Diagnostics
sourceFile: src/rawmongo/core/protocol.js
tags: [rawmongo, protocol, op-msg, wire-protocol]

---
*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents how to observe `protocol.js` safely in development and production. The module itself does **not** provide a logger, event emitter, observer hook, metrics registry, tracing span, or redaction layer. Operational visibility therefore has to be added around the protocol boundary: before `encode()`, after `decodeFromReader()`, inside the connection drain loop, or inside cursor iteration. The surrounding code confirms that `WireProtocol` is imported into `pool.js` as a shared instance, while `Connection` owns the socket, chunk queue, request tracking, and eager/lazy materialization decision. 

> **Warning**
> Do not log raw command documents blindly. `WireProtocol` can carry authentication payloads, session metadata, transaction fields, and application data. The protocol layer does not redact them for you.

---

### **1. Observability Boundaries**

#### **1.1 What `WireProtocol` exposes**

| Surface                                    | Observable data                                          | Built-in telemetry? |
| ------------------------------------------ | -------------------------------------------------------- | ------------------- |
| `nextRequestId()`                          | generated request ID                                     | No                  |
| `encode(command, options)`                 | outgoing frame length, request ID, flags, section layout | No                  |
| `decodeFromReader(reader, expectedLength)` | incoming header, flags, body, cursor batches             | No                  |
| `decode(buffer)`                           | decoded contiguous frame                                 | No                  |
| `materializeCursorBatches(msg)`            | batch shape before/after materialization                 | No                  |

The module imports `BSON` and defines `WireProtocol`, but it does not import or extend `EventEmitter`. It also defines its own internal `BufferReader` for contiguous decode, not a telemetry wrapper. 

#### **1.2 Where telemetry can be added safely**

| Location                                  | Why it is useful                                                              | Risk level                                 |
| ----------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------ |
| Around `Connection.command()`             | Captures outgoing request ID, command name, frame size, write result          | Medium; command data may be sensitive      |
| Around `_drainIncoming()`                 | Captures frame length, decode result, response correlation, eager/lazy branch | Medium; reply bodies may contain user data |
| Around `protocol.encode()` in tests       | Captures exact frame bytes and header fields                                  | Low in fixture-only contexts               |
| Around `protocol.decode(buffer)` in tests | Captures decode failures deterministically                                    | Low in fixture-only contexts               |
| Around `cursor.next()`                    | Captures lazy BSON parse shape and cursor consumption                         | Medium; documents are user data            |

`pool.js` is the primary runtime integration point because it imports one shared `WireProtocol`, manages pending requests, and holds the chunk queue and backpressure state. 

---

### **2. What Not to Log**

#### **2.1 Sensitive command fields**

The protocol layer receives the final command document after higher layers have shaped it. `MongoClient.executeCommand()` injects `$db`, and when a session is present it can add `lsid`, `txnNumber`, `autocommit`, and `startTransaction` before the command reaches the connection/protocol layer. 

| Field or value                    | Why to avoid raw logging          |
| --------------------------------- | --------------------------------- |
| Full MongoDB URI                  | May contain username and password |
| `payload`                         | Used by SCRAM auth commands       |
| `lsid`                            | Session identifier                |
| `txnNumber`                       | Transaction metadata              |
| `startTransaction` / `autocommit` | Transaction state                 |
| Insert/update/delete documents    | Application data                  |
| Raw BSON buffers                  | May contain any user or auth data |

#### **2.2 Authentication payloads**

`auth.js` sends `saslContinue` commands with a `payload` field through `connection.command(...)`, and also handles final SCRAM server-signature verification. That means protocol-level tracing can see credential-bearing authentication messages as ordinary command traffic. 

> **Warning**
> Any telemetry wrapper around `Connection.command()` or `WireProtocol.encode()` must redact or omit `payload`.

#### **2.3 Raw decoded documents**

Cursor iteration can deserialize raw `Buffer` or iovec-backed documents inside `cursor.next()`. The cursor code explicitly supports both raw buffer and `__iovec === 1` entries before returning a document to the caller. 

> **Tip**
> For cursor diagnostics, log the **batch shape** and sizes, not document contents.

---

### **3. Safe Redaction Helpers**

#### **3.1 Command-name extraction**

This helper identifies the MongoDB command name without logging the full command body.

```js picker
function commandName(command) {
  if (!command || typeof command !== 'object') return 'unknown';

  for (const key of Object.keys(command)) {
    if (!key.startsWith('$')) return key;
  }

  return 'unknown';
}
```

##### **Example**

```js picker
commandName({ find: 'users', filter: { active: true }, $db: 'app' });
// "find"
```

#### **3.2 Safe command summary**

```js picker
function summarizeCommand(command) {
  return {
    commandName: commandName(command),
    db: typeof command?.$db === 'string' ? command.$db : undefined,
    hasSession: !!command?.lsid,
    hasTransaction: !!command?.txnNumber || command?.autocommit === false,
    startsTransaction: command?.startTransaction === true,
  };
}
```

This summary records routing and transaction state without exposing filters, update documents, auth payloads, or inserted data.

#### **3.3 Field-level redactor**

```js picker
function redactCommand(command) {
  if (!command || typeof command !== 'object') return command;

  const out = { ...command };

  if ('payload' in out) out.payload = '[redacted]';
  if ('lsid' in out) out.lsid = '[redacted]';
  if ('txnNumber' in out) out.txnNumber = '[redacted]';

  // Avoid logging user data by default.
  if ('filter' in out) out.filter = '[redacted]';
  if ('query' in out) out.query = '[redacted]';
  if ('updates' in out) out.updates = '[redacted]';
  if ('deletes' in out) out.deletes = '[redacted]';

  return out;
}
```

> **Note**
> This is a documentation recipe, not a built-in RawMongo utility. `protocol.js` does not ship this helper.

---

### **4. Frame-Level Diagnostics Without Payload Dumps**

#### **4.1 Outgoing frame header inspector**

Use this only on an encoded frame `Buffer`.

```js picker
function inspectOutgoingFrame(buffer) {
  if (!Buffer.isBuffer(buffer)) {
    throw new TypeError('buffer must be a Buffer');
  }

  if (buffer.length < 21) {
    throw new Error('OP_MSG frame is too short for header + flags + first section kind');
  }

  return {
    messageLength: buffer.readInt32LE(0),
    requestId: buffer.readInt32LE(4),
    responseTo: buffer.readInt32LE(8),
    opCode: buffer.readInt32LE(12),
    flags: buffer.readUInt32LE(16),
    firstSectionKind: buffer.readUInt8(20),
    actualLength: buffer.length,
  };
}
```

#### **4.2 Safe encode diagnostic wrapper**

```js picker
import { WireProtocol } from '#rawmongo';

const protocol = new WireProtocol();

function encodeWithDiagnostics(command, options = {}, log = console.debug) {
  const started = Date.now();
  const frame = protocol.encode(command, options);
  const header = inspectOutgoingFrame(frame);

  log({
    event: 'rawmongo.protocol.encode',
    elapsedMs: Date.now() - started,
    command: summarizeCommand(command),
    requestId: header.requestId,
    messageLength: header.messageLength,
    flags: header.flags,
    firstSectionKind: header.firstSectionKind,
    hasDocumentSequence: !!(options.documents && options.documents.length && options.identifier),
  });

  return frame;
}
```

##### **Why this is safer**

It logs:

* command name
* database name
* request ID
* frame length
* flags
* whether Section Kind `1` was used

It does **not** log:

* full command body
* inserted documents
* filters
* updates
* auth payloads

---

### **5. Decode Diagnostics**

#### **5.1 Safe decoded-message summary**

```js picker
function summarizeDecodedMessage(msg) {
  const firstBatch = msg?.cursor?.firstBatch;
  const nextBatch = msg?.cursor?.nextBatch;

  return {
    requestId: msg?.requestId,
    responseTo: msg?.responseTo,
    flags: msg?.flags,
    ok: msg?.ok,
    hasCursor: !!msg?.cursor,
    firstBatchLength: Array.isArray(firstBatch) ? firstBatch.length : undefined,
    nextBatchLength: Array.isArray(nextBatch) ? nextBatch.length : undefined,
    firstBatchShape: describeBatch(firstBatch),
    nextBatchShape: describeBatch(nextBatch),
  };
}

function describeBatch(batch) {
  if (!Array.isArray(batch)) return undefined;
  if (batch.length === 0) return 'empty';

  const first = batch[0];

  if (Buffer.isBuffer(first)) return 'buffer';
  if (first && first.__iovec === 1) return 'iovec';
  if (first && typeof first === 'object') return 'object';

  return typeof first;
}
```

#### **5.2 Reader decode wrapper**

```js picker
function decodeReaderWithDiagnostics(protocol, reader, expectedLength, log = console.debug) {
  const started = Date.now();

  try {
    const msg = protocol.decodeFromReader(reader, expectedLength);

    log({
      event: 'rawmongo.protocol.decode',
      elapsedMs: Date.now() - started,
      expectedLength,
      message: summarizeDecodedMessage(msg),
    });

    return msg;
  } catch (err) {
    log({
      event: 'rawmongo.protocol.decode.error',
      elapsedMs: Date.now() - started,
      expectedLength,
      error: err.message,
      protocolError: typeof err.message === 'string' && err.message.startsWith('Protocol:'),
    });

    throw err;
  }
}
```

> **Warning**
> In the live `pool.js` path, a protocol decode error is not just a bad reply object. It can trigger connection destruction and pending request rejection. Keep diagnostic wrappers side-effect-free unless you are deliberately patching connection internals.

---

### **6. Connection-Level Metrics**

#### **6.1 Useful counters**

| Metric                                    | Increment when                                         | Source layer                 |
| ----------------------------------------- | ------------------------------------------------------ | ---------------------------- |
| `rawmongo_command_started_total`          | before `Connection.command()` writes a frame           | `pool.js`                    |
| `rawmongo_command_succeeded_total`        | pending request resolves with `ok !== 0`               | `pool.js`                    |
| `rawmongo_command_failed_total`           | server reply has `ok === 0` or command promise rejects | `pool.js`                    |
| `rawmongo_protocol_decode_errors_total`   | `decodeFromReader()` throws                            | `pool.js` / protocol wrapper |
| `rawmongo_connection_destroyed_total`     | `Connection.destroy()` runs                            | `pool.js`                    |
| `rawmongo_cursor_docs_deserialized_total` | `cursor.next()` converts raw BSON to object            | `cursor.js`                  |

#### **6.2 Useful gauges**

| Metric                      | Meaning                                  | Source field                |
| --------------------------- | ---------------------------------------- | --------------------------- |
| `rawmongo_pending_requests` | in-flight requests on a connection       | `conn.pendingRequests.size` |
| `rawmongo_buffered_bytes`   | bytes waiting in the inbound chunk queue | `conn._bufferedBytes`       |
| `rawmongo_chunk_count`      | retained inbound chunks                  | `conn._chunks.length`       |
| `rawmongo_pool_available`   | idle pool connections                    | `pool.available.length`     |
| `rawmongo_pool_in_use`      | checked-out pool connections             | `pool.inUse.size`           |

`pool.js` owns the connection state for chunk queues, pending requests, and pool acquisition/release. It creates a shared protocol instance and holds per-connection socket state, buffered chunks, and inbound backpressure fields. 

#### **6.3 Useful histograms**

| Metric                             | Measure                                               |
| ---------------------------------- | ----------------------------------------------------- |
| `rawmongo_encode_bytes`            | encoded frame length                                  |
| `rawmongo_decode_bytes`            | incoming frame length                                 |
| `rawmongo_command_duration_ms`     | time from write to reply resolution                   |
| `rawmongo_cursor_next_duration_ms` | time spent obtaining and parsing next cursor document |
| `rawmongo_batch_size`              | `firstBatch.length` or `nextBatch.length`             |

---

### **7. Local Development Instrumentation Pattern**

#### **7.1 Patch at the connection boundary, not inside BSON**

For local diagnostics, prefer wrapping the call site that already has request metadata:

```js picker
async function commandWithDiagnostics(conn, doc, options = {}) {
  const started = Date.now();
  const summary = summarizeCommand(doc);

  try {
    const result = await conn.command(doc, options);

    console.debug({
      event: 'rawmongo.command.success',
      command: summary,
      elapsedMs: Date.now() - started,
      responseTo: result?.responseTo,
      ok: result?.ok,
      cursor: result?.cursor
        ? {
            firstBatchLength: result.cursor.firstBatch?.length,
            nextBatchLength: result.cursor.nextBatch?.length,
          }
        : undefined,
    });

    return result;
  } catch (err) {
    console.debug({
      event: 'rawmongo.command.error',
      command: summary,
      elapsedMs: Date.now() - started,
      error: err.message,
      hasCause: !!err.cause,
    });

    throw err;
  }
}
```

##### **Why this is the right layer**

`Connection.command()` sees:

* final command document
* final protocol options
* lazy/eager request metadata
* the promise lifecycle

`WireProtocol.encode()` alone cannot see the full lifecycle. `decodeFromReader()` alone cannot see the original command.

#### **7.2 Patch cursor consumption separately**

Cursor diagnostics belong near `cursor.next()` because that is where lazy BSON parsing happens. The cursor code resets consumed batches and deserializes `Buffer` or iovec-backed entries as documents are returned. 

```js picker
async function nextWithDiagnostics(cursor, log = console.debug) {
  const started = Date.now();

  const before = {
    batchLength: cursor.batch?.length,
    batchIndex: cursor._batchIndex,
    isClosed: cursor.isClosed,
  };

  const doc = await cursor.next();

  log({
    event: 'rawmongo.cursor.next',
    elapsedMs: Date.now() - started,
    before,
    after: {
      batchLength: cursor.batch?.length,
      batchIndex: cursor._batchIndex,
      isClosed: cursor.isClosed,
      returned: doc !== null,
    },
  });

  return doc;
}
```

> **Note**
> This wrapper deliberately logs cursor shape and timing, not document contents.

---

### **8. Production Alerting Rules**

#### **8.1 Alert conditions**

| Condition                                   | Likely meaning                                                                 | First place to inspect             |
| ------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------- |
| Rising `Protocol:` errors                   | frame corruption, decode bug, unsupported section/opcode, known snapshot issue | `protocol.js` + `_drainIncoming()` |
| Pending requests increasing without replies | server stall, socket stall, decode loop issue, pool saturation                 | `pool.js`                          |
| Buffered bytes staying above high watermark | consumer cannot keep up or parser is blocked                                   | `pool.js` chunk queue              |
| Cursor `next()` latency spikes              | slow `getMore`, large batch parse, iovec coalescing pressure                   | `cursor.js`                        |
| Many connection destroys                    | transport instability or decode/materialization failures                       | `pool.js`                          |
| Many auth command failures                  | SCRAM flow/server auth configuration issue                                     | `auth.js`                          |

#### **8.2 Protocol-specific severity**

| Error class                            | Severity                          | Reason                                                     |
| -------------------------------------- | --------------------------------- | ---------------------------------------------------------- |
| `Protocol: Unsupported OpCode ...`     | High                              | This module only supports `OP_MSG`                         |
| `Protocol: invalid message length ...` | High                              | The stream may be corrupt or desynchronized                |
| `Protocol: Unknown Section Kind ...`   | High                              | The parser cannot safely skip unknown section content      |
| BSON deserialize errors                | High                              | The body or sequence payload may be truncated or malformed |
| Server reply `ok === 0`                | Usually medium                    | Protocol worked; command failed at MongoDB/server layer    |
| `Connection pool wait queue timeout`   | Medium/high depending on workload | Pool saturation or leaked/slow operations                  |

---

### **9. Known Snapshot Issues to Surface in Telemetry**

#### **9.1 Active Section Kind `1` decode issue**

The file defines `ID_FIRST_BATCH_BYTES` and `ID_NEXT_BATCH_BYTES`, while the active bottom decode path references `ID_CURSOR_FIRST_BATCH` and `ID_CURSOR_NEXT_BATCH`, which are only commented out near the top of the file. 

##### **Telemetry recommendation**

When a decode error is a `ReferenceError` involving `ID_CURSOR_*`, classify it separately:

```js picker
function classifyProtocolError(err) {
  if (err instanceof ReferenceError && /ID_CURSOR_/.test(err.message)) {
    return 'protocol.kind1.identifier_constant_mismatch';
  }

  if (typeof err.message === 'string' && err.message.startsWith('Protocol:')) {
    return 'protocol.frame_or_section_error';
  }

  return 'protocol.unknown_decode_error';
}
```

#### **9.2 Split BSON body risk**

`pool.js` can return split iovec-style reads when data crosses chunk boundaries, while the active protocol decode path has known snapshot caveats around direct deserialization of `reader.readBytes(...)`. The cursor path is more resilient because it explicitly handles both `Buffer` and `__iovec === 1` documents during lazy parsing.  

##### **Telemetry recommendation**

Log whether batch entries are `buffer`, `iovec`, or `object`, but do not log document contents:

```js picker
log({
  event: 'rawmongo.cursor.batch.shape',
  firstBatchShape: describeBatch(msg?.cursor?.firstBatch),
  nextBatchShape: describeBatch(msg?.cursor?.nextBatch),
});
```

---

### **10. Operational Runbook**

#### **10.1 When a protocol error appears**

| Step | Action                                                         | Why                                               |
| ---- | -------------------------------------------------------------- | ------------------------------------------------- |
| 1    | Record exact error message                                     | Protocol errors are specific and useful           |
| 2    | Record `expectedLength` / frame length, if available           | Confirms framing mismatch or corruption           |
| 3    | Record request correlation IDs only                            | Avoid payload logging                             |
| 4    | Check whether the command was lazy or eager                    | Materialization errors happen after decode        |
| 5    | Check connection destroyed count                               | Decode failures may tear down connections         |
| 6    | Reproduce with a captured contiguous frame in `decode(buffer)` | Separates frame validity from reader/chunk issues |

#### **10.2 When pending requests accumulate**

| Step | Action                                                                                              |
| ---- | --------------------------------------------------------------------------------------------------- |
| 1    | Inspect `pendingRequests.size`                                                                      |
| 2    | Inspect `_bufferedBytes` and `_isDraining`                                                          |
| 3    | Check whether socket is paused by inbound backpressure                                              |
| 4    | Check server-side slow command behavior separately                                                  |
| 5    | Verify that connection release happens through the `finally` path in `MongoClient.executeCommand()` |

`MongoClient.executeCommand()` acquires a connection, runs `conn.command(finalCommand, options)`, and releases the connection in a `finally` block. It also injects `$db` and session/transaction fields before calling the connection layer. 

#### **10.3 When cursor memory grows**

| Step | Action                                                   |
| ---- | -------------------------------------------------------- |
| 1    | Prefer `for await...of` over `toArray()` for large scans |
| 2    | Inspect batch size                                       |
| 3    | Log batch shape, not contents                            |
| 4    | Confirm lazy path is being used                          |
| 5    | Check whether consumed batches are being cleared         |

The cursor implementation clears the batch after consumption and lazily deserializes raw buffer or iovec documents in `next()`. 

---

### **11. No Built-In Observer Hook**

The codebase includes a global `observer` singleton in `utils/observer.js`, exported as an `EventEmitter`, but the retrieved `protocol.js` source does not import or emit through it.  

#### **11.1 Practical consequence**

Do not document any of the following as current behavior:

```js picker
observer.emit('protocol:encode', ...)
observer.emit('protocol:decode', ...)
observer.emit('commandStarted', ...)
observer.emit('commandSucceeded', ...)
observer.emit('commandFailed', ...)
```

They are not present in the provided source snapshot.

#### **11.2 If observer support is added later**

A future observer integration should keep payloads redacted by default:

```js picker
observer.emit('rawmongo:protocol:encode', {
  requestId,
  command: summarizeCommand(command),
  messageLength,
  flags,
});
```

> **Warning**
> This is a proposed future pattern, not current RawMongo behavior.

---

### **12. Safe Diagnostic Payload Schema**

Use structured objects with bounded fields.

```js picker
{
  event: 'rawmongo.protocol.decode',
  requestId: 123,
  responseTo: 122,
  flags: 0,
  expectedLength: 184,
  ok: 1,
  hasCursor: true,
  firstBatchLength: 100,
  firstBatchShape: 'buffer',
  lazyDocuments: true,
  elapsedMs: 2
}
```

#### **12.1 Recommended fields**

| Field                                       | Safe?   | Notes                                               |
| ------------------------------------------- | ------- | --------------------------------------------------- |
| `event`                                     | Yes     | Static string                                       |
| `requestId` / `responseTo`                  | Yes     | Correlation IDs                                     |
| `flags`                                     | Yes     | Integer bitmask                                     |
| `expectedLength`                            | Yes     | Frame size                                          |
| `messageLength`                             | Yes     | Frame size                                          |
| `commandName`                               | Yes     | Extracted first command key                         |
| `db`                                        | Usually | Database name may be sensitive in some environments |
| `elapsedMs`                                 | Yes     | Timing                                              |
| `batchLength`                               | Yes     | Count only                                          |
| `batchShape`                                | Yes     | `buffer`, `iovec`, `object`, `empty`                |
| `payload`, `filter`, `updates`, `documents` | No      | Redact or omit                                      |

---

### **13. Chapter Summary**

`protocol.js` has no built-in operational telemetry. The safe observability strategy is to instrument **around** it:

* summarize commands before encoding
* inspect header fields, not raw frames
* summarize decoded replies without dumping body documents
* classify protocol errors separately from server `ok === 0` failures
* log cursor batch shape and length, not cursor contents
* keep authentication `payload`, session IDs, transaction metadata, filters, updates, and documents redacted

The source boundaries are clear: `WireProtocol` owns bytes and BSON conversion, `pool.js` owns request correlation and connection lifecycle, `MongoClient.executeCommand()` owns final command shaping, and `cursor.js` owns lazy per-document parsing.    


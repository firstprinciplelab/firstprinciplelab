# **RawMongo — `src/rawmongo/core/protocol.js` Documentation**

## **CHAPTER 6 — Troubleshooting and Debugging Matrix**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter documents how failures around `WireProtocol` actually surface in the current RawMongo snapshot, how to distinguish protocol faults from normal MongoDB command failures, and how to inspect the surrounding connection state safely.

> **Warning**
> A decode failure in the live socket path is treated as a **connection-level fault**, not a single-request fault. In `pool.js`, `_drainIncoming()` catches protocol errors, calls `destroy(error)`, and rejects **all** pending requests with that error.

> **Warning**
> The effective runtime behavior still comes from the **last** class definitions in `protocol.js`. That matters for debugging because the file also contains earlier, more capable helper-based implementations that are no longer the active path.

---

# **1. How Failures Surface**

## **1.1 Three distinct failure classes**

| Failure class                 | Where it originates                         | Typical symptom                                                                 |   |                                           |
| ----------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------- | - | ----------------------------------------- |
| Protocol / framing failure    | `protocol.js` or the connection reader path | `Protocol: ...` error, then connection teardown                                 |   |                                           |
| MongoDB command failure       | Server reply with `ok === 0`                | `Error(msg.errmsg                                                               |   | 'Unknown MongoDB Error', { cause: msg })` |
| Transport / lifecycle failure | Socket, timeout, close, or pool lifecycle   | `Socket timeout`, `Connection closed`, `Connection destroyed`, `Pool is closed` |   |                                           |

## **1.2 Why this distinction matters**

A server command error means the protocol framing worked. A protocol error means the socket stream is no longer trusted, so RawMongo destroys the connection and rejects everything still in flight.

### **Quick decision rule**

* If the error text starts with **`Protocol:`**, investigate framing, chunk boundaries, decode state, or the specific source snapshot caveat.
* If the error is based on **`errmsg`** from the reply, investigate the MongoDB command itself.
* If the error is **`Connection closed`**, **`Connection destroyed`**, or **`Socket timeout`**, investigate transport state or a prior protocol failure that already triggered teardown.

---

# **2. Fastest First Diagnostic**

Before digging into the live socket path, isolate whether the problem is in the **protocol codec** or the **streaming reader integration**.

## **2.1 Inspect a captured frame header**

```js
export function inspectOpMsgHeader(buffer) {
  if (!Buffer.isBuffer(buffer)) throw new TypeError('buffer must be a Buffer');
  if (buffer.length < 21) throw new Error('Need at least 21 bytes for header + flags + first kind byte');

  return {
    messageLength: buffer.readInt32LE(0),
    requestId: buffer.readInt32LE(4),
    responseTo: buffer.readInt32LE(8),
    opCode: buffer.readInt32LE(12),
    flags: buffer.readUInt32LE(16),
    firstSectionKind: buffer[20]
  };
}
```

Use this first for any raw frame you capture. It lets you confirm:

* the header length stored in bytes `0..3`
* the request/response correlation IDs
* whether the message is actually `OP_MSG` (`2013`)
* whether the checksum bit is set
* whether the first section kind is `0`

## **2.2 Reproduce with contiguous-buffer decode**

```js
import { WireProtocol } from './src/rawmongo/core/protocol.js';

const protocol = new WireProtocol();

try {
  const msg = protocol.decode(capturedFrame);
  console.dir(msg, { depth: 6 });
} catch (err) {
  console.error(err.message);
}
```

### **How to interpret the result**

| Result                                               | What it suggests                                                                         |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `decode(buffer)` fails                               | The frame itself is malformed, unsupported, or hitting an active protocol bug            |
| `decode(buffer)` succeeds but live socket path fails | The problem is likely in the reader/chunk-boundary path, not the contiguous frame itself |
| Command fails with `ok === 0`                        | Protocol succeeded; inspect the server reply in `err.cause`                              |

> **Tip**
> `decode(buffer)` is the cleanest isolation step because it uses the internal `BufferReader`, which always returns contiguous `Buffer` slices.

---

# **3. Troubleshooting Matrix**

## **3.1 Protocol and framing failures**

| Symptom                                                            | Likely cause                                                                                          | How to confirm                                                                          | Fix                                                                            |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `Protocol: buffer must be a Buffer`                                | `decode()` was called with a non-`Buffer` value                                                       | Check `Buffer.isBuffer(input)` before decode                                            | Pass a real `Buffer`, or use `decodeFromReader()` with a reader object         |
| `Protocol: Message too short`                                      | `decode()` received fewer than 16 bytes                                                               | Check `buffer.length`                                                                   | Wait for a full frame before calling `decode()`                                |
| `Protocol: message length mismatch (header=..., framed=...)`       | `expectedLength` does not match the header length, or the captured frame is truncated/corrupt         | Compare `buffer.readInt32LE(0)` with the framed length passed into `decodeFromReader()` | Pass the actual framed length, or fix the framing boundary logic               |
| `Protocol: invalid message length X`                               | Corrupt/desynchronized stream, negative remaining space, or a header length outside connection limits | Inspect the first 4 bytes and compare to `conn._maxMessageSizeBytes`                    | Treat the stream as bad; reconnect and inspect the source of corrupted framing |
| `Protocol: Unsupported OpCode X. Only OP_MSG (2013) is supported.` | The frame is not `OP_MSG`                                                                             | Read `opCode` at offset `12`                                                            | Do not route non-`OP_MSG` traffic through this module                          |
| `Protocol: truncated Kind 0 section`                               | Section Kind `0` starts but there are not enough bytes left to hold its BSON size                     | Inspect the kind byte and remaining length                                              | Fix the frame generator or the frame boundary detection                        |
| `Protocol: invalid BSON size X`                                    | Body BSON claims an impossible size                                                                   | Inspect the first BSON size word inside the Kind `0` body                               | Verify the frame is complete and that the BSON bytes are contiguous/valid      |
| `Protocol: truncated Kind 1 section`                               | Section Kind `1` starts but the 4-byte section size is not fully present                              | Inspect the sequence section start and remaining bytes                                  | Fix the frame or the section size field                                        |
| `Protocol: invalid section size X`                                 | Sequence section size is impossible or larger than the remaining bytes                                | Read the section size directly from the raw frame                                       | Correct the emitted sequence section                                           |
| `Protocol: unterminated CString`                                   | Active bottom Kind `1` reader never found a NUL terminator before the section ended                   | Inspect the identifier bytes and confirm the terminating `0x00`                         | Fix the sequence identifier encoding                                           |
| `Protocol: unterminated CString in Kind 1 section`                 | Earlier helper path would fail here when the CString scan exceeds bounds                              | You will only see this if the earlier helper path is reactivated                        | Same fix: ensure the sequence identifier is NUL-terminated and in bounds       |
| `Protocol: truncated BSON in document sequence`                    | A sequence document claims to exist but fewer than 4 bytes remain for its size                        | Inspect `sectionRemaining` versus the next BSON header                                  | Fix the emitted sequence payload                                               |
| `Protocol: invalid document size X`                                | A sequence document has an impossible BSON size                                                       | Read the offending size word from the frame                                             | Correct the document sequence bytes                                            |
| `Protocol: Unknown Section Kind X`                                 | The message contains a section kind other than `0` or `1`                                             | Inspect the raw kind byte                                                               | Only emit/accept supported OP_MSG section kinds                                |
| `Protocol: expected BSON buffer view`                              | The earlier helper path received a non-`Buffer` / non-iovec BSON view                                 | This appears only if `_ensureBsonBuffer()` is on the active path                        | Return a contiguous `Buffer` or a supported iovec shape                        |

## **3.2 Snapshot-specific runtime issue**

| Symptom                                                                                         | Likely cause                                                                                                                              | How to confirm                                                                                                | Fix                                                                                                                           |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `ReferenceError: ID_CURSOR_FIRST_BATCH is not defined` or `ID_CURSOR_NEXT_BATCH is not defined` | The active bottom `decodeFromReader()` entered its Kind `1` identifier-matching path, but those constants are commented out in file scope | Inspect the bottom `decodeFromReader()` and compare it to the live constants defined near the top of the file | Restore the earlier helper-based path, or rename the active bottom code to use `ID_FIRST_BATCH_BYTES` / `ID_NEXT_BATCH_BYTES` |

> **Warning**
> This is a real source-snapshot caveat, not a hypothetical edge case. Treat any active Kind `1` decode debugging through the bottom method carefully until that mismatch is corrected.

## **3.3 Integration and lifecycle failures**

| Symptom                                              | Likely cause                                                           | How to confirm                                                          | Fix                                                           |
| ---------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| `Handshake failed`                                   | The initial `hello` reply returned a falsy/zero `ok`                   | Capture and inspect the handshake reply object                          | Fix connectivity, server readiness, or auth prerequisites     |
| `Connection destroyed`                               | `command()` was called after the connection had already been torn down | Check `conn.isDestroyed` before sending                                 | Acquire a live connection instead of reusing a dead one       |
| `Connection closed`                                  | `destroy()` ran without a more specific error object                   | Inspect earlier connection errors and close timing                      | Reconnect and capture the prior failure                       |
| `Socket timeout`                                     | Socket timeout event fired                                             | Confirm timeout event on the underlying socket                          | Investigate server responsiveness or network conditions       |
| `Unknown MongoDB Error`                              | Server replied with `ok === 0` but without `errmsg`                    | Inspect `err.cause`                                                     | Use the full reply object to diagnose the server-side failure |
| `Client must be connected before running operations` | `MongoClient.executeCommand()` was used before `connect()`             | Check `client.s.pool`                                                   | Call `await client.connect()` first                           |
| `Pool is closed`                                     | `ConnectionPool.acquire()` ran after pool shutdown                     | Inspect `pool.closed`                                                   | Recreate or reconnect the client                              |
| `Connection pool wait queue timeout`                 | Pool exhausted and no connection returned within 5 seconds             | Inspect `pool.inUse.size`, `pool.available.length`, and slow operations | Release connections promptly or raise pool size               |

---

# **4. Debugging Workflow**

## **4.1 Step 1 — Separate protocol failure from command failure**

Use this wrapper at the call site:

```js
try {
  const result = await client.db('app').command({ ping: 1 });
  console.dir(result, { depth: 5 });
} catch (err) {
  console.error('message:', err.message);

  if (err.cause) {
    console.error('server reply cause:');
    console.dir(err.cause, { depth: 6 });
  }
}
```

### **Interpretation**

* `err.cause` present: protocol likely succeeded, and the server returned a command failure reply.
* `err.cause` absent and message starts with `Protocol:`: investigate framing/reader behavior.
* `Connection closed` or `Connection destroyed`: investigate earlier socket/protocol failure.

## **4.2 Step 2 — Compare request IDs**

At the transport layer, every reply should match a pending request by `responseTo`.

```js
function inspectCorrelation(msg, conn) {
  return {
    responseTo: msg.responseTo,
    pending: conn.pendingRequests.has(msg.responseTo),
    pendingCount: conn.pendingRequests.size
  };
}
```

### **What to look for**

* `pending === false` means the reply did not match a tracked request.
* Repeated correlation misses usually point to stream desync or invalid request ID handling.
* For outgoing client frames, `responseTo` is always encoded as `0`; only replies should use non-zero `responseTo`.

## **4.3 Step 3 — Isolate live-reader problems**

If the live socket path fails but `decode(buffer)` works on the same captured frame, focus on the reader contract.

### **Checklist**

* `peekInt32LE()` must not consume bytes.
* `readBytes(n)` must return exactly `n` bytes.
* `skip(n)` must advance exactly `n` bytes.
* The first 4 bytes seen by the reader must match the full frame length.

> **Warning**
> In this source snapshot, the active bottom `decodeFromReader()` passes the Kind `0` body directly to `BSON.deserialize(...)` without going through `_ensureBsonBuffer()`. If your custom reader returns an iovec-like object for a body BSON payload, that path is unsafe.

## **4.4 Step 4 — Check whether batches are raw or materialized**

```js
function inspectBatchShape(msg) {
  const batch = msg?.cursor?.firstBatch || msg?.cursor?.nextBatch || [];
  const first = batch[0];

  return {
    length: batch.length,
    firstIsBuffer: Buffer.isBuffer(first),
    firstIsIovec: !!(first && first.__iovec === 1),
    firstType: typeof first
  };
}
```

### **Interpretation**

* `firstIsBuffer: true` means the batch is still raw.
* `firstIsIovec: true` means the batch spans chunks and will need coalescing before BSON deserialize.
* `firstType: 'object'` with plain document objects means eager materialization already happened.

---

# **5. Safe Internal State Inspection**

> **Warning**
> Everything in this section is **internal**, not stable API. Use it for debugging, not application logic.

## **5.1 Inspecting `WireProtocol`**

| Field                        | Meaning                          | Safe diagnostic use                               |
| ---------------------------- | -------------------------------- | ------------------------------------------------- |
| `protocol.requestCounter`    | Last issued request ID           | Confirm monotonic ID generation                   |
| `protocol._idScratch.length` | Current CString scratch capacity | Confirm growth under long identifiers             |
| `protocol._slab`             | Scratch slab for coalescing      | Confirm whether helper-based coalescing is in use |
| `protocol._slabOffset`       | Current slab write offset        | Confirm repeated coalescing activity              |

## **5.2 Inspecting `Connection` state**

| Field                                   | Meaning                                 | Safe diagnostic use                  |
| --------------------------------------- | --------------------------------------- | ------------------------------------ |
| `conn.pendingRequests.size`             | In-flight requests waiting for replies  | Spot hung or leaked requests         |
| `conn._bufferedBytes`                   | Bytes currently queued from the socket  | Spot inbound backlog                 |
| `conn._chunks.length`                   | Number of retained inbound chunk slots  | Spot fragmentation pressure          |
| `conn._chunkHead` / `conn._chunkOffset` | Current read cursor                     | Confirm progress through the queue   |
| `conn._isPaused`                        | Whether inbound socket reads are paused | Confirm backpressure activation      |
| `conn._isDraining`                      | Whether `_drainIncoming()` is active    | Confirm parser activity              |
| `conn._maxMessageSizeBytes`             | Current hard message limit              | Confirm post-handshake limit updates |
| `conn.isDestroyed` / `conn.isReady`     | Lifecycle state                         | Confirm connection usability         |

## **5.3 Inspecting cursor state**

| Field                                  | Meaning                               | Safe diagnostic use                       |
| -------------------------------------- | ------------------------------------- | ----------------------------------------- |
| `cursor.id`                            | Server cursor ID                      | Confirm whether more results are possible |
| `cursor.batch.length`                  | Current batch size                    | Confirm result flow                       |
| `cursor._batchIndex`                   | Consumption position inside the batch | Confirm iteration progress                |
| `cursor.isClosed`                      | Cursor lifecycle state                | Distinguish exhaustion from failure       |
| `cursor._bsonSlab` / `_bsonSlabOffset` | Lazy-deserialize coalescing scratch   | Confirm iovec-heavy lazy parsing          |

---

# **6. Events, Logging Hooks, and Observer Hooks**

## **6.1 `WireProtocol` itself**

`WireProtocol` does **not** extend `EventEmitter` and emits **no events**.

That means there is no built-in hook for:

* outgoing frame logs
* incoming frame logs
* per-message decode errors
* materialization traces

For protocol-level tracing, you must instrument the calling layer or a locally constructed `WireProtocol` instance in tests.

## **6.2 Connection-level events**

The internal `Connection` class does emit:

| Event   | When it fires         | Notes                                                                   |
| ------- | --------------------- | ----------------------------------------------------------------------- |
| `error` | Socket error path     | Emitted in `_onError(err)`                                              |
| `close` | `destroy()` completes | Emitted after pending requests are rejected and socket state is cleared |

These events are useful, but `Connection` is not the main exported surface.

## **6.3 Pool and client forwarding caveat**

`ConnectionPool` extends `EventEmitter`, and `MongoClient.connect()` attaches:

```js
this.s.pool.on("error", (err) => this.emit("error", err));
this.s.pool.on("close", () => this.emit("close"));
```

However, in this snapshot, `ConnectionPool` itself does **not** re-emit connection-level `error` or `close` events.

### **Practical consequence**

Do **not** assume `MongoClient` event listeners will reliably observe connection-level protocol failures through this forwarding path as the code currently stands.

## **6.4 Global `observer` hook**

There is a global `observer` singleton:

```js
export const observer = new EventEmitter();
```

But in the provided snapshot, `protocol.js` and `pool.js` do **not** emit anything through it.

### **Practical consequence**

There is currently **no wired observer-based protocol telemetry** in this module.

> **Tip**
> If you need temporary protocol tracing while working on RawMongo internals, the least invasive approach is usually a local development patch around `encode()`, `decodeFromReader()`, or `_drainIncoming()`.

---

# **7. Common Mistakes**

## **7.1 Treating a protocol error like a command error**

A protocol error invalidates the connection state. Do not retry on the same `Connection` instance after a decode failure.

## **7.2 Assuming the class is stateless**

It is not. `requestCounter`, `_idScratch`, `_slab`, and `_slabOffset` are mutable instance state.

## **7.3 Assuming `requestId: 0` is preserved**

It is not. `encode()` and `Connection.command()` both use truthy checks, so `0` falls back to auto-generation.

## **7.4 Expecting `encode()` to inject command fields**

`WireProtocol` does not add `$db`, session fields, transaction fields, or `_id` values.

## **7.5 Expecting checksum verification**

Decode only skips the checksum trailer when the checksum-present bit is set. It does not validate it.

## **7.6 Assuming all raw batches will materialize eagerly**

The active bottom `_materializeBatch()` only fast-paths arrays whose first element is a `Buffer`. It is not a full generic raw-view materializer.

## **7.7 Assuming package-root import support**

`WireProtocol` is not re-exported from RawMongo’s package root in this snapshot.

## **7.8 Assuming `MongoClient` protocol events are fully wired**

They are not, because `ConnectionPool` does not currently re-emit the underlying connection events.

---

# **8. Practical Debug Recipes**

## **8.1 Confirm a frame is really OP_MSG**

```js
const header = inspectOpMsgHeader(buffer);

if (header.opCode !== 2013) {
  throw new Error(`Expected OP_MSG, got ${header.opCode}`);
}
```

## **8.2 Confirm a protocol failure is not a server reply error**

```js
try {
  await client.db('app').command({ find: 'users', filter: {} });
} catch (err) {
  if (err.cause) {
    console.log('Server replied with ok:0');
    console.dir(err.cause, { depth: 6 });
  } else {
    console.log('Transport/protocol failure');
    console.error(err.message);
  }
}
```

## **8.3 Confirm lazy-vs-eager batch behavior**

```js
const res = await client.db('app').command({ listCollections: 1 });

const first = res?.cursor?.firstBatch?.[0];
console.log({
  firstIsBuffer: Buffer.isBuffer(first),
  firstIsIovec: !!(first && first.__iovec === 1),
  firstType: typeof first
});
```

## **8.4 Confirm connection backlog**

```js
console.log({
  pending: conn.pendingRequests.size,
  bufferedBytes: conn._bufferedBytes,
  paused: conn._isPaused,
  draining: conn._isDraining,
  chunks: conn._chunks.length
});
```

---

# **9. Chapter Summary**

The safest way to debug `protocol.js` is to work in layers:

1. **Inspect the raw header first**
2. **Reproduce with `decode(buffer)` on a contiguous frame**
3. **Only then investigate the streaming reader path**
4. **Separate protocol faults from `ok === 0` command failures**
5. **Treat protocol decode failures as connection-level failures**

The most important current-source debugging facts are:

* `WireProtocol` itself emits **no events**
* protocol failures in the live socket path destroy the connection and reject all pending work
* the active bottom `decodeFromReader()` has a real Section Kind `1` identifier-name issue
* pool/client event forwarding is incomplete in this snapshot
* the global `observer` exists but is not wired into this module

Reply: “Begin Chapter 7” to continue.

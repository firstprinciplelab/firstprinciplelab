---
title: Connection Runtime
description: CHAPTER 3 — Internal Connection Runtime, Handshake, and I/O Pipeline
section: rawmongo-pool
docPath: rawmongo/pool/connection-runtime
category: Connection Runtime
sourceFile: src/rawmongo/core/pool.js
tags: [rawmongo, pool, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`ConnectionPool` is the file’s export, but the object that actually talks to MongoDB is the internal `Connection` class. Every successful `acquire()` returns one of these handles. This chapter documents that internal runtime in detail: socket creation, `hello`, SCRAM-SHA-256 authentication, OP_MSG encoding/decoding, inbound buffering, request/response correlation, and teardown behavior. `Connection` is **important internal machinery**, not a stable package-root API.

---

### **1. Public API vs Internal Machinery**

#### **What is exported vs what is actually used**

| Surface          | Kind                     | Role                                                             | Stable?                        |
| ---------------- | ------------------------ | ---------------------------------------------------------------- | ------------------------------ |
| `ConnectionPool` | exported class           | Owns connection creation, borrow/release, close                  | ⚠️ Internal-facing file export |
| `Connection`     | internal class           | Represents one live MongoDB socket and command channel           | No                             |
| `protocol`       | module-private singleton | Shared `WireProtocol` instance for encode/decode and request ids | No                             |

#### **Why this matters**

`Connection` is not exported, but it is still observable because `ConnectionPool.acquire()` returns it directly. In practice, direct pool users interact with:

* `conn.id`
* `conn.isReady`
* `conn.isDestroyed`
* `conn.command(...)`
* `conn.destroy(...)`
* `conn.on('error', ...)`
* `conn.on('close', ...)`

That makes `Connection` a **real runtime handle**, even though it is not a documented package-level class.

> **Warning**
> Because `Connection` is returned directly, direct pool users are exposed to internal lifecycle rules and edge cases that `MongoClient` normally hides.

---

### **2. The Internal `Connection` Handle**

#### **Member reference**

| Member                       | Kind          | Purpose                                                            | Returns               | Notes                                    |
| ---------------------------- | ------------- | ------------------------------------------------------------------ | --------------------- | ---------------------------------------- |
| `constructor(options)`       | constructor   | Initializes endpoint, socket state, inbound queue, and request map | `Connection`          | No network I/O                           |
| `connect()`                  | async method  | Opens TCP/TLS socket, installs listeners, runs handshake           | `Promise<Connection>` | Resolves with `this`, not the raw socket |
| `handshake()`                | async method  | Sends `hello`, updates limits, optionally authenticates            | `Promise<object>`     | Returns the `hello` reply object         |
| `command(doc, options = {})` | method        | Sends one OP_MSG command and waits for the reply                   | `Promise<object>`     | Core request/response API                |
| `destroy(error?)`            | method        | Rejects in-flight requests and tears down the socket               | `void`                | Idempotent                               |
| `peekInt32LE()`              | reader helper | Peeks message/doc size without consuming bytes                     | `number`              | Internal protocol reader API             |
| `readInt32LE()`              | reader helper | Reads signed 32-bit little-endian integer                          | `number`              | Internal                                 |
| `readUInt32LE()`             | reader helper | Reads unsigned 32-bit little-endian integer                        | `number`              | Internal                                 |
| `readUInt8()`                | reader helper | Reads one byte                                                     | `number`              | Internal                                 |
| `readBytes(length)`          | reader helper | Reads bytes as a `Buffer` or iovec object                          | `Buffer \| iovec`     | Internal                                 |
| `skip(length)`               | reader helper | Advances the inbound cursor                                        | `void`                | Internal                                 |
| `skipCString(maxBytes)`      | reader helper | Skips a bounded C string                                           | `number`              | Internal                                 |
| `on('error')`                | event         | Connection-level error                                             | —                     | Internal-facing but observable           |
| `on('close')`                | event         | Connection teardown finished                                       | —                     | Used by the pool for cleanup             |

#### **Core observable state**

| Property          | Type                                              | Meaning                                         |
| ----------------- | ------------------------------------------------- | ----------------------------------------------- |
| `id`              | `number`                                          | Monotonic id assigned by the pool               |
| `host`            | `string`                                          | Target host                                     |
| `port`            | `number`                                          | Target port                                     |
| `tls`             | `boolean`                                         | Whether this connection uses `tls.connect()`    |
| `socket`          | `net.Socket \| tls.TLSSocket \| null`             | Underlying transport                            |
| `pendingRequests` | `Map<number, { resolve, reject, lazyDocuments }>` | In-flight request table                         |
| `isReady`         | `boolean`                                         | Set to `true` only after `handshake()` resolves |
| `isDestroyed`     | `boolean`                                         | Set to `true` once teardown starts              |

#### **Effective defaults for normal pool-created connections**

The `Connection` constructor supports several low-level knobs, but `ConnectionPool._createConnection()` does **not** pass them through. In normal pool use, the effective values are:

| Internal field          |    Effective value | Meaning                                                         |
| ----------------------- | -----------------: | --------------------------------------------------------------- |
| `_maxMessageSizeBytes`  | `64 * 1024 * 1024` | Initial hard ceiling for framed inbound message length          |
| `_maxMessagesPerTick`   |              `256` | Fairness limit before yielding with `setImmediate()`            |
| `_inboundHighWaterMark` | `16 * 1024 * 1024` | Pause socket reads when buffered inbound bytes reach this level |
| `_inboundLowWaterMark`  |  `8 * 1024 * 1024` | Resume socket reads when buffered bytes drain back down         |

> **Note**
> `hello.maxMessageSizeBytes` can replace the initial `64 MB` message-length ceiling after handshake completes.

---

### **3. Socket Setup and Readiness**

#### **`connect()` behavior**

##### **Signature**

```js picker
await conn.connect()
```

##### **Return value**

`connect()` resolves with the same `Connection` instance after:

1. the underlying TCP or TLS socket connects,
2. `handshake()` completes successfully,
3. `isReady` is set to `true`.

It does **not** return the raw socket.

#### **Transport selection**

The method chooses transport purely from `this.tls`:

* `tls.connect({ host, port }, onConnect)` when truthy
* `net.connect({ host, port }, onConnect)` otherwise

There is no richer TLS configuration surface here such as CA bundles, certificates, or custom SNI handling.

#### **Socket listeners installed by `connect()`**

| Socket event | Internal handler | Effect                                           |
| ------------ | ---------------- | ------------------------------------------------ |
| `'data'`     | `_onData(chunk)` | Queues inbound bytes and starts drain            |
| `'error'`    | `_onError(err)`  | Emits connection `'error'`, then destroys        |
| `'close'`    | `_onClose()`     | Destroys the connection if not already destroyed |
| `'timeout'`  | `_onTimeout()`   | Destroys with `Error('Socket timeout')`          |

The method also configures:

```js picker
this.socket.setKeepAlive(true, 30000);
this.socket.setNoDelay(true);
```

That means:

* TCP keepalive is enabled with a `30000` ms initial delay,
* Nagle’s algorithm is disabled for lower per-command latency.

#### **Readiness transition**

The connect-time success path is:

```text picker
socket connected
  -> handshake()
  -> isReady = true
  -> resolve(this)
```

If `handshake()` rejects, `connect()` destroys the connection and rejects.

#### **Important caveats**

> **Warning**
> `connect()` only wires its local `reject(...)` callback to the handshake path. The socket `'error'` path calls `_onError(err)`, but does not directly reject the promise created inside `connect()`. An early DNS, TCP, or TLS failure therefore does not have a clean promise-rejection path in this method.

> **Warning**
> `connect()` listens for socket `'timeout'`, but the file never calls `socket.setTimeout(...)`. In this module alone, the timeout path is effectively inert unless some external code configures the socket timeout later.

> **Note**
> `isReady` becomes `true` only after `hello` and optional auth succeed. It is not reset to `false` on later destruction, so the reliable liveness check is `!conn.isDestroyed`, not `conn.isReady` alone.

---

### **4. Handshake and Authentication**

#### **`handshake()` behavior**

##### **Signature**

```js picker
const helloReply = await conn.handshake()
```

##### **What it does**

`handshake()` has two phases:

1. send `hello`,
2. authenticate with SCRAM-SHA-256 if `this.options.auth` is present.

It returns the `hello` response object, not the authentication response.

---

#### **4.1 `hello` command**

The literal handshake command is:

```js picker
{
  hello: 1,
  $db: 'admin',
  client: {
    driver: { name: 'rawnode-rawmongo', version: '1.0.0' },
    os: { type: process.platform, architecture: process.arch }
  }
}
```

##### **Effects of the `hello` response**

If `hello` succeeds:

* `response.ok` is expected to be truthy,
* `response.maxMessageSizeBytes`, when numeric, replaces the internal `_maxMessageSizeBytes` framing ceiling.

##### **Error behavior**

* If `command(helloCmd)` rejects, that rejection propagates.
* If `command(helloCmd)` resolves but `response.ok` is falsy, `handshake()` throws:

```js picker
new Error('Handshake failed')
```

In practice, server command failures normally reject earlier in `command()`, so the generic `"Handshake failed"` branch is mainly a fallback.

---

#### **4.2 Optional SCRAM-SHA-256 authentication**

Authentication runs only when `this.options.auth` is truthy.

##### **Auth database selection**

```js picker
const db = this.options.authSource || 'admin';
```

That default is computed inside `handshake()`, not in the pool constructor.

##### **Auth call shape**

`handshake()` creates a fresh SCRAM helper and executes:

```js picker
await auth.execute(this, {
  username: this.options.auth.username,
  password: this.options.auth.password,
  db
});
```

##### **What the SCRAM helper actually does**

The visible `ScramSHA256.execute(...)` implementation:

1. generates a random nonce in the constructor,
2. sends `saslStart`,
3. parses the server challenge,
4. computes the SCRAM proof with PBKDF2/HMAC/SHA-256,
5. sends `saslContinue`,
6. optionally sends one final empty `saslContinue` if the server did not finish on step 2,
7. verifies the server signature only when a `v=` value is present in the final payload.

##### **Visible auth errors from the helper**

| Failure point                            | Error text                                                |
| ---------------------------------------- | --------------------------------------------------------- |
| server rejects first SASL step           | `Auth Step 1 Failed: ${res1.errmsg}`                      |
| nonce mismatch                           | `Server nonce does not match client nonce (MITM attack?)` |
| server rejects second SASL step          | `Auth Step 2 Failed: ${res2.errmsg}`                      |
| final ack rejects                        | `Auth Finalize Failed: ${res3.errmsg}`                    |
| handshake still not done after final ack | `Auth Handshake failed to complete.`                      |
| server signature mismatch                | `Server signature verification failed`                    |

> **Warning**
> `handshake()` checks only whether `this.options.auth` is truthy. It does not validate that `username` and `password` are actually present before calling `auth.execute(...)`.

> **Note**
> The `hello` command always targets `$db: 'admin'`. `authSource` affects the SCRAM database, not the earlier `hello` command.

---

### **5. Sending Commands**

#### **`command(doc, options = {})`**

##### **Signature**

```js picker
const reply = await conn.command(doc, options)
```

##### **Purpose**

`command()` encodes one OP_MSG command, writes it to the socket, stores a pending resolver keyed by request id, and returns a promise that resolves or rejects when `_drainIncoming()` receives the matching reply.

##### **Direct-use requirements**

This method is below `MongoClient.executeCommand()`. It does **not** inject:

* `$db`
* `lsid`
* transaction fields such as `txnNumber`, `autocommit`, or `startTransaction`

If you call it directly, your command document must already be complete.

---

#### **5.1 Command options**

`command()` forwards `options` into `WireProtocol.encode(...)` and also consumes `options.lazyDocuments` locally.

| Option           | Type       |            Default | Meaning                                          | Notes                                           |
| ---------------- | ---------- | -----------------: | ------------------------------------------------ | ----------------------------------------------- |
| `requestId`      | `number`   |          generated | Explicit request id override                     | Advanced/internal use only                      |
| `lazyDocuments`  | `boolean`  | `false` by absence | Skip eager cursor-batch materialization on reply | Used by `Connection`, not `WireProtocol.encode` |
| `documents`      | `object[]` |               none | OP_MSG Kind 1 document sequence payload          | Forwarded to `WireProtocol.encode(...)`         |
| `identifier`     | `string`   |               none | Section 1 identifier for `documents`             | Required when using document sequences          |
| `moreToCome`     | `boolean`  |            `false` | Set OP_MSG MORE_TO_COME flag                     | Forwarded                                       |
| `exhaustAllowed` | `boolean`  |            `false` | Set OP_MSG EXHAUST_ALLOWED flag                  | Forwarded                                       |

Unknown option keys are forwarded to the encoder but are ignored there unless explicitly supported.

---

#### **5.2 Return shape**

On success, `command()` resolves with the decoded server reply object. The effective shape is:

```js picker
{
  requestId,
  responseTo,
  flags,
  ...replyBody
}
```

Examples:

* a ping reply may look like `{ requestId, responseTo, flags, ok: 1 }`
* a cursor reply may additionally include `cursor`

##### **Cursor batch materialization rule**

When the matching pending request was created with `lazyDocuments !== true`, the connection eagerly calls:

```js picker
protocol.materializeCursorBatches(msg)
```

before resolving.

That keeps non-cursor APIs returning plain JS objects where possible.

When `lazyDocuments === true`, the reply is resolved without that eager materialization step.

---

#### **5.3 Rejection behavior**

`command()` rejects in three major cases.

##### **Local pre-send failure**

If `this.isDestroyed` is already true:

```js picker
Promise.reject(new Error('Connection destroyed'))
```

##### **Encode or synchronous write failure**

Any synchronous exception inside the send path rejects the returned promise.

##### **Server-side command failure**

When a decoded reply has `msg.ok === 0`, the matching request is rejected with:

```js picker
new Error(msg.errmsg || 'Unknown MongoDB Error', { cause: msg })
```

That means the raw decoded MongoDB reply is preserved in `err.cause`.

> **Tip**
> For direct low-level diagnostics, inspect `err.cause` when a command rejects.

---

#### **5.4 Pending request tracking**

For each command, the connection stores:

```js picker
this.pendingRequests.set(requestId, {
  resolve,
  reject,
  lazyDocuments
});
```

The request is removed only after decode and optional eager materialization succeed.

That detail matters: if materialization throws, the request remains tracked long enough for `destroy(error)` to reject it during teardown.

---

#### **5.5 Outbound backpressure behavior**

The send path does this:

```js picker
const flushed = this.socket.write(buffer);
if (!flushed) {
  // Optional: Implement complex drain logic here...
}
```

So the current implementation:

* observes the boolean return from `socket.write(...)`,
* does **not** wait for `'drain'`,
* does **not** apply an outbound queue policy in this file.

There is inbound backpressure handling, but no symmetrical outbound flow-control layer here.

---

#### **5.6 Example — direct ping**

```js picker
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017
});

const conn = await pool.acquire();

try {
  const reply = await conn.command({
    ping: 1,
    $db: 'admin'
  });

  console.log(reply.ok); // 1
} finally {
  if (!conn.isDestroyed) pool.release(conn);
  await pool.close();
}
```

#### **5.7 Example — send an OP_MSG document sequence**

```js picker
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017
});

const conn = await pool.acquire();

try {
  const reply = await conn.command(
    {
      insert: 'users',
      ordered: true,
      $db: 'app'
    },
    {
      identifier: 'documents',
      documents: [
        { name: 'Ada', role: 'admin' },
        { name: 'Lin', role: 'staff' }
      ]
    }
  );

  console.log(reply.ok); // 1 on success
} finally {
  if (!conn.isDestroyed) pool.release(conn);
  await pool.close();
}
```

> **Warning**
> If you provide your own `requestId`, you are responsible for uniqueness. `pendingRequests.set(requestId, ...)` does not guard against overwriting an existing in-flight entry.

---

### **6. Inbound Buffering, Framing, and Response Correlation**

#### **6.1 Queue model**

Inbound bytes are stored as a chunk queue:

| Field            | Purpose                                           |
| ---------------- | ------------------------------------------------- |
| `_chunks`        | Array of received Buffer chunks                   |
| `_chunkHead`     | Current chunk index                               |
| `_chunkOffset`   | Byte offset inside the head chunk                 |
| `_bufferedBytes` | Total unread bytes from the current cursor onward |

This design avoids repeated `Buffer.concat(...)` for every packet.

#### **6.2 Data arrival path**

`_onData(chunk)` does four things:

1. ignores destroyed or empty input,
2. appends the chunk,
3. updates `_bufferedBytes`,
4. pauses the socket if the inbound high watermark is reached,
5. starts `_drainIncoming()` if a drain loop is not already running.

##### **Inbound backpressure rule**

When buffered inbound bytes reach `_inboundHighWaterMark`:

```js picker
this.socket.pause();
this._isPaused = true;
```

When draining later reduces buffered bytes to `_inboundLowWaterMark` or below:

```js picker
this.socket.resume();
this._isPaused = false;
```

This is a real safety measure against unbounded in-process buffering.

---

#### **6.3 Drain loop**

`_drainIncoming()` repeatedly tries to decode complete messages until one of these conditions stops it:

* fewer than 4 bytes are available,
* a full framed message is not yet buffered,
* the fairness limit (`_maxMessagesPerTick`) is reached,
* decode or framing validation throws,
* the connection is destroyed.

##### **Framing checks**

Before decoding a message, the connection peeks the first int32 length and enforces:

* minimum length `>= 16`
* maximum length `<= _maxMessageSizeBytes`

If the length is invalid, the connection is destroyed with:

```js picker
new Error(`Protocol: invalid message length ${msgLength}`)
```

##### **Fairness rule**

By default, a single drain loop processes at most `256` messages per tick. If more work remains, it continues on the next turn of the event loop with `setImmediate(...)`.

That reduces event-loop starvation during large reply bursts.

---

#### **6.4 Decode and reply matching**

For each complete message, `_drainIncoming()` calls:

```js picker
const msg = protocol.decodeFromReader(this, msgLength);
```

The `Connection` instance itself acts as the streaming reader because it implements methods like `readInt32LE()`, `readUInt8()`, `readBytes()`, and `skip()`.

After decode, the connection looks up:

```js picker
const request = this.pendingRequests.get(msg.responseTo);
```

##### **If a matching request exists**

1. optionally materialize cursor batches when `!request.lazyDocuments`,
2. remove the request from `pendingRequests`,
3. resolve or reject based on `msg.ok`.

##### **If no matching request exists**

Nothing happens.

The decoded message is already consumed from the input stream, but this file does not emit a warning, error, or fallback event for unmatched replies.

> **Note**
> This module correlates replies entirely through `responseTo` and the per-connection `pendingRequests` map.

---

#### **6.5 Why lazy materialization exists**

Cursor-heavy code paths such as `cursor.js` opt into `lazyDocuments: true` so the pool layer does not eagerly transform every raw cursor document into a JS object before iteration.

That is the intended split:

* ordinary command APIs: eager when possible
* cursor iteration paths: lazy when requested

---

### **7. Reader Interface and Zero-Copy Behavior**

`Connection` contains a small reader API so `WireProtocol.decodeFromReader(...)` can parse directly from the chunk queue.

#### **Reader helpers**

| Helper                  | Purpose                             | Behavior                                                               |
| ----------------------- | ----------------------------------- | ---------------------------------------------------------------------- |
| `peekInt32LE()`         | Look ahead at the next int32        | Does not consume bytes                                                 |
| `readInt32LE()`         | Read signed int32                   | Consumes 4 bytes                                                       |
| `readUInt32LE()`        | Read unsigned int32                 | Uses `readInt32LE() >>> 0`                                             |
| `readUInt8()`           | Read one byte                       | Consumes 1 byte                                                        |
| `readBytes(length)`     | Read a byte range                   | Returns a contiguous `Buffer` when possible, otherwise an iovec object |
| `skip(length)`          | Advance without returning bytes     | Consumes length bytes                                                  |
| `skipCString(maxBytes)` | Bounded null-terminated string skip | Throws if no terminator is found within bounds                         |

#### **Zero-copy behavior**

##### **Fast path**

If the requested byte range is contiguous in the current head chunk, `_readBytes(length)` returns:

```js picker
Buffer.subarray(...)
```

That is a zero-copy view.

##### **Boundary-spanning path**

If the requested byte range crosses chunk boundaries, `_readBytes(length)` returns an iovec-like object:

```js picker
{
  __iovec: 1,
  parts: [Buffer, Buffer, ...],
  length
}
```

The read cursor is still advanced immediately.

This lets downstream code coalesce only when it truly needs a contiguous buffer.

#### **Queue normalization and compaction**

`_normalizeReadState()` keeps the queue healthy by:

* skipping fully consumed chunks,
* nulling consumed chunk references,
* compacting the array when the consumed prefix gets large,
* resetting the whole queue once fully drained.

That reduces long-lived references to old inbound buffers.

#### **Bounded CString skipping**

`skipCString(maxBytes)` is a defensive helper used by protocol decoding. It refuses to scan forever and throws:

```js picker
new Error('Protocol: unterminated CString')
```

if no null terminator is found within the bounded region.

---

### **8. Events, Errors, and Teardown**

#### **Internal event surface**

| Event     | Payload | When it fires                             | Notes                                                              |
| --------- | ------- | ----------------------------------------- | ------------------------------------------------------------------ |
| `'error'` | `Error` | When the underlying socket emits an error | Emitted before teardown                                            |
| `'close'` | none    | At the end of `destroy()`                 | Used by the pool to remove the connection from `available`/`inUse` |

#### **Socket event handling**

##### **`_onError(err)`**

```js picker
this.emit('error', err);
this.destroy(err);
```

##### **`_onClose()`**

```js picker
this.destroy();
```

##### **`_onTimeout()`**

```js picker
this.destroy(new Error('Socket timeout'));
```

---

#### **8.1 `destroy(error)` semantics**

##### **Signature**

```js picker
conn.destroy(error)
```

##### **Behavior**

`destroy()` is idempotent. On the first call it:

1. sets `isDestroyed = true`,
2. rejects every pending request with the supplied error, or with `Error('Connection closed')` when no error was provided,
3. clears `pendingRequests`,
4. releases all retained inbound chunks and resets read state,
5. destroys the underlying socket and nulls `this.socket`,
6. emits `'close'`.

##### **What it does not do**

* it does not attempt graceful command cancellation,
* it does not wait for server acknowledgement,
* it does not reset `isReady`,
* it does not retry.

#### **8.2 Teardown side effects**

| Side effect             | Result                             |
| ----------------------- | ---------------------------------- |
| pending commands        | all rejected immediately           |
| inbound queued bytes    | dropped immediately                |
| socket handle           | destroyed and nulled               |
| later `command()` calls | reject with `Connection destroyed` |

> **Note**
> `_onClose()` calls `destroy()` with no explicit error. In that path, in-flight requests are rejected with `Error('Connection closed')`.

---

### **9. Confirmed Implementation Caveats**

These are not theoretical design notes. They are behaviors visible in the current source.

#### **9.1 Connection-level `'error'` is not consumed in this file**

`ConnectionPool._createConnection()` subscribes to `'close'` only. It does **not** attach a connection-level `'error'` listener.

That matters because `_onError(err)` emits `'error'` before it destroys the connection.

> **Warning**
> In Node, emitting `'error'` on an `EventEmitter` without a listener uses Node’s special error-event semantics. This file does not provide a pool-level forwarder for connection errors.

#### **9.2 Early connection failures do not have a clean promise rejection path**

As implemented, `connect()` rejects on handshake failure, but socket `'error'` events are not wired to the promise’s local `reject(...)` callback.

Operationally, that means early network failures are not modeled as a straightforward `await conn.connect()` rejection in this file.

#### **9.3 There is no per-request timeout**

`pendingRequests` stores only:

```js picker
{ resolve, reject, lazyDocuments }
```

There is no request timer, no operation deadline, and no automatic cleanup other than normal reply handling or full connection teardown.

#### **9.4 Outbound write backpressure is acknowledged but not handled**

The code checks the boolean return value from `socket.write(...)`, but does nothing with it.

Under heavy outbound throughput, this layer relies on Node’s socket buffering rather than an explicit driver-level drain strategy.

#### **9.5 Unmatched replies are silently discarded**

If a reply’s `responseTo` does not match an entry in `pendingRequests`, the decoded message is simply ignored.

There is no warning, metric, or event for this condition in `pool.js`.

#### **9.6 The protocol integration path has implementation risk**

The currently effective `WireProtocol` source includes duplicate method definitions, and the final `decodeFromReader(...)` body is the one that matters at runtime.

Two practical consequences follow:

1. `Connection.readBytes(...)` can return an iovec object for cross-chunk reads.
2. The final protocol decoder still contains paths that assume direct BSON buffers and also references undeclared identifier constants on its explicit Kind 1 fast path.

> **Warning**
> The pool’s reader interface is designed for zero-copy decoding, but the active protocol implementation is not uniformly defensive about split-buffer cases. Treat cross-chunk body decoding and explicit document-sequence reply handling as implementation-sensitive in the current source snapshot.

#### **9.7 `isReady` is not a liveness flag**

Once set to `true`, `isReady` stays true even after later destruction.

For live-state checks, use:

```js picker
!conn.isDestroyed
```

not `conn.isReady` alone.

---

### **10. Practical Low-Level Examples**

#### **10.1 Observe the borrowed connection handle**

```js picker
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017
});

const conn = await pool.acquire();

try {
  console.log({
    id: conn.id,
    isReady: conn.isReady,
    isDestroyed: conn.isDestroyed
  });

  conn.on('close', () => {
    console.log('connection closed');
  });

  const reply = await conn.command({
    ping: 1,
    $db: 'admin'
  });

  console.log(reply);
} finally {
  if (!conn.isDestroyed) pool.release(conn);
  await pool.close();
}
```

#### **10.2 Inspect a low-level command failure and its raw cause**

```js picker
import { ConnectionPool } from '#rawmongo';

const pool = new ConnectionPool({
  host: 'localhost',
  port: 27017
});

const conn = await pool.acquire();

try {
  await conn.command({
    definitelyNotARealCommand: 1,
    $db: 'admin'
  });
} catch (err) {
  console.error('message:', err.message);

  // Raw decoded MongoDB reply, when present
  console.error('cause:', err.cause);
} finally {
  if (!conn.isDestroyed) pool.release(conn);
  await pool.close();
}
```

---

### **11. What This Chapter Establishes**

This module is not just “a pool.” It is also a streaming connection runtime with concrete behavior:

* one borrowed handle equals one socket-backed `Connection`,
* readiness means socket connected + `hello` + optional SCRAM auth,
* commands are matched by request id through `pendingRequests`,
* inbound data is buffered with pause/resume backpressure and zero-copy reads,
* teardown is immediate and rejects all in-flight work,
* several edge cases are visible directly in the current source and should be treated as real operational constraints.

The next chapter will build on this by covering pool usage patterns, advanced recipes, performance characteristics, and debugging guidance specific to this module.



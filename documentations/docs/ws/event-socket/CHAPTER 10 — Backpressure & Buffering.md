# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 10 — Backpressure & Buffering**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js` and the core `WebSocketConnection` behavior it depends on.  

# **1. Chapter Summary**

`EventSocket` implements a small outbound buffering layer on top of the lower-level `conn.send(...)` API. When the core connection reports pressure by returning `false`, `EventSocket` stores outbound messages in an internal FIFO buffer and retries them when the core connection emits `drain`.

This buffering applies to:

```js
socket.emit(event, data)
socket.systemEmit(event, data)
socket.rawSend(message)
respond(reply)
```

It also applies indirectly to room broadcasts because the default `RoomManager` delivers messages through each recipient socket’s `rawSend(...)`.

---

# **2. Backpressure Boundary**

`EventSocket` does not write directly to a TCP socket.

It delegates outbound data to:

```js
this.conn.send(message)
```

The lower-level `WebSocketConnection.send(...)` returns a boolean following Node socket write semantics: `true` means the message was accepted without immediate higher-level buffering; `false` means pressure exists or queueing is active. 

`EventSocket` reacts to that boolean.

```txt
EventSocket.emit()
        │
        ▼
EventSocket.rawSend()
        │
        ▼
conn.send(message)
        │
        ├── true  → done
        └── false → EventSocket._enqueue(message)
```

---

# **3. Internal Buffer State**

The constructor initializes outbound buffer state:

```js
this._buffer = [];
this._bufferBytes = 0;
this._maxBufferBytes = Number.isFinite(options.maxBufferBytes)
  ? options.maxBufferBytes
  : (2 * 1024 * 1024);
```

| State             | Type     |           Default | Purpose                                             |
| ----------------- | -------- | ----------------: | --------------------------------------------------- |
| `_buffer`         | `Array`  |              `[]` | FIFO queue of outbound messages waiting for drain.  |
| `_bufferBytes`    | `number` |               `0` | Approximate byte count of queued outbound messages. |
| `_maxBufferBytes` | `number` | `2 * 1024 * 1024` | Hard cap before disconnecting the socket.           |

The default cap is **2 MiB** per `EventSocket`.

---

# **4. `maxBufferBytes` Option**

## **Signature**

```js
new EventSocket(conn, rooms, {
  maxBufferBytes: 2 * 1024 * 1024
});
```

## **Default**

```js
2 * 1024 * 1024
```

## **Behavior**

The value is accepted only when finite:

```js
Number.isFinite(options.maxBufferBytes)
```

| Passed Value |   Effective Value |
| -----------: | ----------------: |
|       `1024` |            `1024` |
|          `0` |               `0` |
|         `-1` |              `-1` |
|   `Infinity` | `2 * 1024 * 1024` |
|        `NaN` | `2 * 1024 * 1024` |
|  `undefined` | `2 * 1024 * 1024` |

> Warning
> No minimum is enforced. A value of `0` or negative number can cause the first queued message to trigger a backpressure disconnect.

---

# **5. `rawSend(message)` Backpressure Flow**

`rawSend(message)` is the central outbound send path.

```js
rawSend(message) {
  if (typeof message !== 'string' && !Buffer.isBuffer(message)) {
    message = JSON.stringify(message);
  }

  if (this._buffer.length > 0) {
    return this._enqueue(message);
  }

  const ok = this.conn.send(message);

  if (!ok) {
    return this._enqueue(message);
  }

  return true;
}
```

## **5.1 Message Normalization**

Before send/buffer logic:

| Input         | Normalization                             |
| ------------- | ----------------------------------------- |
| `string`      | Sent as-is.                               |
| `Buffer`      | Sent as-is.                               |
| Anything else | Converted with `JSON.stringify(message)`. |

Example:

```js
socket.rawSend(['notice', { ok: true }]);
```

becomes:

```json
["notice",{"ok":true}]
```

## **5.2 Buffer-Already-Active Rule**

If `_buffer.length > 0`, `rawSend()` does **not** attempt a direct send.

```js
if (this._buffer.length > 0) {
  return this._enqueue(message);
}
```

This preserves message ordering behind already-buffered messages.

```txt
_buffer contains: [A, B]

rawSend(C)
  └── enqueue C

Final order:
  [A, B, C]
```

---

# **6. `_enqueue(message)`**

## **Signature**

```js
_enqueue(message)
```

## **Stable API?**

❌ Internal only.

## **Implementation**

```js
_enqueue(message) {
  const bytes = Buffer.byteLength(message);
  this._bufferBytes += bytes;

  if (this._bufferBytes > this._maxBufferBytes) {
    this.disconnect(1013, 'Backpressure overflow');
    return false;
  }

  this._buffer.push(message);
  return false;
}
```

## **Behavior**

`_enqueue()`:

1. computes message byte length
2. adds it to `_bufferBytes`
3. checks the hard cap
4. disconnects on overflow
5. otherwise pushes the message into `_buffer`
6. returns `false`

## **Return Value**

Always returns:

```js
false
```

Whether the message was queued or the buffer overflowed.

---

# **7. Backpressure Overflow Close**

When `_bufferBytes` exceeds `_maxBufferBytes`, `EventSocket` calls:

```js
this.disconnect(1013, 'Backpressure overflow');
```

| Close Code | Reason                  |
| ---------: | ----------------------- |
|     `1013` | `Backpressure overflow` |

`disconnect(...)` delegates to:

```js
this.conn.close(code, reason);
```

inside a `try/catch`.

> Note
> The core `WebSocketConnection` has its own queue cap and uses close reason `Backpressure: outgoing buffer overflow` for its internal queue. `EventSocket` has a separate higher-level cap and uses `Backpressure overflow`. 

---

# **8. Overflow Accounting Detail**

`_enqueue()` increments `_bufferBytes` before checking overflow:

```js
this._bufferBytes += bytes;

if (this._bufferBytes > this._maxBufferBytes) {
  this.disconnect(1013, 'Backpressure overflow');
  return false;
}
```

If overflow occurs:

* `_bufferBytes` remains increased
* the overflowing message is **not** pushed into `_buffer`
* `disconnect(1013, 'Backpressure overflow')` is called
* `_enqueue()` returns `false`

This matters only if code keeps referencing the same `EventSocket` after overflow. Normal operational flow should treat the socket as closing/closed and release references after `disconnect`.

---

# **9. `flushBuffer()`**

## **Signature**

```js
flushBuffer()
```

## **Returns**

```js
boolean
```

## **Implementation**

```js
flushBuffer() {
  while (this._buffer.length > 0) {
    const msg = this._buffer[0];
    const ok = this.conn.send(msg);
    if (!ok) return false;

    this._buffer.shift();
    this._bufferBytes -= Buffer.byteLength(msg);
  }
  return true;
}
```

## **Behavior**

`flushBuffer()` drains queued messages in FIFO order.

| Condition                        | Result                                         |
| -------------------------------- | ---------------------------------------------- |
| `_buffer` is empty               | Returns `true`.                                |
| `conn.send(msg)` returns `true`  | Removes message and subtracts its byte length. |
| `conn.send(msg)` returns `false` | Leaves message at front and returns `false`.   |
| All messages flush               | Returns `true`.                                |

## **Ordering**

Because the method always sends `_buffer[0]` and shifts only after successful send, delivery order is preserved.

```txt
_buffer = [A, B, C]

flushBuffer()
  send A OK → remove A
  send B OK → remove B
  send C false → keep C

_buffer = [C]
```

---

# **10. Drain Listener**

The constructor attaches a core connection drain listener:

```js
this.conn.on('drain', () => this.flushBuffer());
```

When the lower layer emits `drain`, `EventSocket` attempts to flush its own buffer.

```txt
core connection backpressure clears
        │
        ▼
conn emits "drain"
        │
        ▼
EventSocket.flushBuffer()
        │
        ├── all sent → true
        └── still pressured → false
```

---

# **11. Direct Event Sends and Backpressure**

`socket.emit(event, data, callback)` eventually calls:

```js
return this.rawSend(JSON.stringify(packet));
```

So normal server-to-client events participate in backpressure handling.

## **Example**

```js
const ok = socket.emit('metrics:update', {
  cpu: 0.72,
  memory: 0.61
});

if (ok === false) {
  // EventSocket buffered the packet or triggered overflow protection.
}
```

## **Packet Shape**

Without callback:

```json
["metrics:update",{"cpu":0.72,"memory":0.61},null]
```

With callback:

```json
["metrics:update",{"cpu":0.72,"memory":0.61},1]
```

Both go through `rawSend()`.

---

# **12. System Emits and Backpressure**

`systemEmit()` uses the same `_wireEmit()` path:

```js
systemEmit(event, data, callback) {
  return this._wireEmit(event, data, callback, { allowReserved: true });
}
```

Therefore reserved/system events can also buffer.

Example:

```js
const ok = socket.systemEmit('rtc:peers', {
  room: 'call-1',
  peers: []
});

if (ok === false) {
  // System packet was queued or overflow protection was reached.
}
```

---

# **13. Ack Replies and Backpressure**

Ack replies are sent by `_sendAck(...)`:

```js
_sendAck(ackId, payload) {
  const packet = [ACK_EVENT, payload, ackId];
  return this.rawSend(JSON.stringify(packet));
}
```

This means `respond(reply)` may return `false`.

```js
socket.on('message:create', (data, respond) => {
  const ok = respond({
    ok: true,
    id: 'msg-1'
  });

  if (ok === false) {
    // Ack reply is queued or overflow protection was reached.
  }
});
```

Ack packet:

```json
["__ack__",{"ok":true,"id":"msg-1"},42]
```

---

# **14. Room Broadcast and Backpressure**

Room broadcasts use recipient sockets’ `rawSend(...)`.

The default `RoomManager.broadcast(...)` does:

```js
for (const socket of set) {
  if (senderSocket && socket === senderSocket) continue;
  socket.rawSend(message);
}
```

So backpressure is handled per recipient.

```txt
socket A broadcasts to room
        │
        ▼
RoomManager iterates recipients
        │
        ├── socket B rawSend() → sent
        ├── socket C rawSend() → buffered
        └── socket D rawSend() → disconnects if over cap
```

The broadcaster does not receive a delivery report from `RoomManager.broadcast(...)`.

---

# **15. Backpressure Return Semantics by API**

| API                           | Backpressure Return                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| `rawSend(message)`            | `true` if sent immediately; `false` if buffered or overflowed.                       |
| `emit(event, data)`           | Boolean from `rawSend(...)`.                                                         |
| `emit(event, data, callback)` | Boolean from `rawSend(...)`; callback storage can still happen even if send buffers. |
| `systemEmit(event, data)`     | Boolean from `rawSend(...)`.                                                         |
| `respond(reply)`              | Boolean from `_sendAck(...)`, then `rawSend(...)`.                                   |
| `flushBuffer()`               | `true` if fully drained; `false` if still pressured.                                 |
| `to(room).emit(event, data)`  | `undefined`; no aggregate pressure status.                                           |

---

# **16. Backpressure Does Not Prevent Ack Callback Registration**

For server-sent events with callbacks:

```js
socket.emit('client:confirm', data, callback);
```

`_wireEmit()` stores the callback before calling `rawSend(...)`.

```js
if (typeof callback === 'function') {
  ackId = this._ackCounter++;
  this._ackCallbacks.set(ackId, callback);
}

const packet = [event, data, ackId];
return this.rawSend(JSON.stringify(packet));
```

Therefore:

* callback may be stored even when `rawSend()` returns `false`
* callback may remain pending if the message never reaches the client
* there is no timeout cleanup in this module

---

# **17. Buffering and Message Ordering**

`EventSocket` preserves ordering at its own layer.

## **17.1 Direct Send While Buffer Empty**

If no buffer exists, `rawSend()` tries direct send.

```txt
_buffer = []

rawSend(A)
  └── conn.send(A)
```

## **17.2 Send Fails**

If `conn.send(A)` returns `false`, A is queued.

```txt
_buffer = [A]
```

## **17.3 Further Sends**

Future messages are queued without direct-send attempts while `_buffer.length > 0`.

```txt
rawSend(B) → _buffer = [A, B]
rawSend(C) → _buffer = [A, B, C]
```

## **17.4 Drain**

`flushBuffer()` sends in order:

```txt
A → B → C
```

---

# **18. Buffer Byte Accounting**

Byte accounting uses:

```js
Buffer.byteLength(message)
```

on enqueue and flush.

| Moment           | Accounting                                   |
| ---------------- | -------------------------------------------- |
| Enqueue          | `_bufferBytes += Buffer.byteLength(message)` |
| Successful flush | `_bufferBytes -= Buffer.byteLength(msg)`     |
| Failed flush     | No subtraction                               |
| Overflow         | Adds bytes, then disconnects, no subtraction |

## **Important Type Note**

`Buffer.byteLength(...)` supports strings and Buffer-like input. In this module, queued messages come from `rawSend(...)`, which leaves strings and Buffers as-is and JSON-stringifies other values first.

---

# **19. Backpressure Interaction With Core `WebSocketConnection`**

There are two buffering layers when `EventSocket` wraps `WebSocketConnection`:

```txt
EventSocket buffer
  - _buffer
  - _bufferBytes
  - _maxBufferBytes default 2 MiB

WebSocketConnection outgoing queue
  - _outQueue
  - _outQueueBytes
  - _outQueueMaxBytes default 4 MiB
```

Core `WebSocketConnection` uses its own outgoing queue to preserve ordering across async compression and lower-level drain events. It has its own cap and closes with:

```txt
1013 Backpressure: outgoing buffer overflow
```

`EventSocket` has its own cap and closes with:

```txt
1013 Backpressure overflow
```

These are different close reasons from different layers. 

---

# **20. Backpressure With Compression**

`EventSocket` does not know whether compression is enabled.

It sends strings/Buffers to:

```js
conn.send(message)
```

The core `WebSocketConnection` decides whether to compress based on its own configuration and send options. `EventSocket.rawSend()` does not pass compression options.

So at this layer:

| Compression Concern              | EventSocket Behavior |
| -------------------------------- | -------------------- |
| Negotiates `permessage-deflate`  | ❌                    |
| Chooses compression threshold    | ❌                    |
| Compresses payload               | ❌                    |
| Sends through core connection    | ✅                    |
| Receives boolean pressure result | ✅                    |

---

# **21. Backpressure With `Buffer` Messages**

`rawSend()` allows `Buffer` messages:

```js
if (typeof message !== 'string' && !Buffer.isBuffer(message)) {
  message = JSON.stringify(message);
}
```

If `message` is a `Buffer`, it is sent or queued directly.

```js
const payload = Buffer.from(JSON.stringify(['binaryish', { ok: true }]));

const ok = socket.rawSend(payload);
```

> Note
> `EventSocket` is an event-protocol module. Even though `rawSend()` accepts Buffers, event packets themselves are JSON strings when produced by `emit()`, `systemEmit()`, `_sendAck()`, and `to(room).emit()`.

---

# **22. Buffering Failure Modes**

| Failure Mode                 | Cause                                                                                          | Result                                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| JSON serialization throws    | Circular payload passed to `emit()`, `systemEmit()`, `to(room).emit()`, or object `rawSend()`. | Error propagates.                                            |
| `conn.send()` throws         | Core connection implementation throws.                                                         | Error propagates from `rawSend()` or `flushBuffer()`.        |
| Buffer cap exceeded          | `_bufferBytes > _maxBufferBytes`.                                                              | `disconnect(1013, 'Backpressure overflow')`, return `false`. |
| Drain never arrives          | Core connection never emits `drain`.                                                           | `_buffer` remains queued.                                    |
| Socket closes while buffered | Close handler does not clear `_buffer`.                                                        | Buffer remains on object until socket object is released.    |
| Room recipient slow          | Recipient `rawSend()` buffers.                                                                 | Other recipients continue unless an error throws.            |

---

# **23. Safe Backpressure Pattern**

For direct sends, check the return value:

```js
function sendUpdate(socket, payload) {
  const ok = socket.emit('update', payload);

  if (ok === false) {
    // Record a metric, reduce send frequency, or stop sending optional updates.
    return false;
  }

  return true;
}
```

For high-frequency events:

```js
function sendPresence(socket, state) {
  if (socket.paused) return false;

  return socket.emit('presence:update', {
    online: state.online,
    at: Date.now()
  });
}
```

---

# **24. Backpressure-Aware Broadcast Pattern**

Because `socket.to(room).emit(...)` does not return aggregate send status, use a custom room manager or direct member iteration when you need pressure observability.

With the provided `RoomManager`, you can inspect members externally:

```js
function broadcastWithPressureReport(rooms, room, event, data, sender = null) {
  const msg = JSON.stringify([event, data]);
  const members = rooms.members(room);

  let pressured = 0;

  for (const member of members) {
    if (sender && member === sender) continue;

    const ok = member.rawSend(msg);
    if (ok === false) pressured++;
  }

  return {
    sentOrQueued: members.length - (sender ? 1 : 0),
    pressured
  };
}
```

This uses `RoomManager.members(room)`, which is available on the provided local room manager, not on `EventSocket` itself. 

---

# **25. Backpressure-Aware Optional Event Dropping**

For non-critical events such as typing indicators or high-frequency metrics, avoid growing buffers indefinitely.

```js
function emitOptional(socket, event, data) {
  if (socket._buffer && socket._buffer.length > 0) {
    // Internal inspection; useful only in controlled engine code.
    return false;
  }

  return socket.emit(event, data);
}
```

> Warning
> `_buffer` is internal. For public application code, prefer using the return value from `emit()` and reducing send frequency after `false`.

---

# **26. Recommended Configuration**

## **26.1 Normal Application**

```js
new EventSocket(conn, rooms);
```

Uses:

```js
maxBufferBytes: 2 * 1024 * 1024
```

## **26.2 Strict Memory Profile**

```js
new EventSocket(conn, rooms, {
  maxBufferBytes: 256 * 1024
});
```

Use when slow clients should be disconnected quickly.

## **26.3 High-Latency Clients**

```js
new EventSocket(conn, rooms, {
  maxBufferBytes: 4 * 1024 * 1024
});
```

Use only when the deployment has enough memory and slow-client tolerance is intentional.

---

# **27. Observability Hooks**

`EventSocket` does not emit a dedicated event when buffering starts.

Confirmed missing events:

| Event               |             Implemented? |
| ------------------- | -----------------------: |
| `backpressure`      |                        ❌ |
| `buffer`            |                        ❌ |
| `buffer:overflow`   |                        ❌ |
| `flush`             |                        ❌ |
| `drain` re-emission | ❌ at `EventSocket` level |

You can observe pressure through return values:

```js
const ok = socket.emit('event', data);

if (ok === false) {
  // pressure observed
}
```

The core connection emits `drain`; `EventSocket` consumes it internally to call `flushBuffer()`.

---

# **28. Performance Characteristics**

| Operation                   |                                Complexity | Notes                                                           |
| --------------------------- | ----------------------------------------: | --------------------------------------------------------------- |
| `rawSend()` direct path     |                     O(1) + core send cost | Fast path when no buffer exists and `conn.send()` returns true. |
| `_enqueue()`                |                                      O(1) | Pushes message into array after byte accounting.                |
| `flushBuffer()` per message |               O(n) due to `Array.shift()` | Each successful flush shifts the array.                         |
| `flushBuffer()` total       | O(n²) worst-case for many queued messages | Because repeated `Array.shift()` can move elements.             |
| Byte accounting             |                         O(message length) | `Buffer.byteLength(message)` scans string length in bytes.      |
| Room broadcast              |                              O(room size) | Each recipient receives `rawSend(message)`.                     |

> Performance note
> For very large outbound queues, replacing `_buffer` with a pointer-based queue would avoid repeated `Array.shift()` movement. The current module uses a simple array.

---

# **29. Security & Safety Notes**

| Concern                           | EventSocket Behavior                      | Safety Guidance                                       |
| --------------------------------- | ----------------------------------------- | ----------------------------------------------------- |
| Slow clients                      | Buffered up to `_maxBufferBytes`.         | Keep cap finite.                                      |
| Buffer overflow                   | Closes with `1013 Backpressure overflow`. | Treat as slow-client protection.                      |
| Unbounded room broadcast pressure | Each recipient buffers independently.     | Monitor send return values in custom broadcast paths. |
| Large JSON payloads               | Serialized before send.                   | Validate payload size at application layer.           |
| Circular JSON                     | Throws during serialization.              | Avoid circular event data.                            |
| Ack callback buildup              | Callback stored before send.              | Avoid unlimited ack requests under pressure.          |
| Queue cleanup on close            | Not implemented in this module.           | Release socket references on `disconnect`.            |

---

# **30. Troubleshooting Matrix**

| Symptom                                                          | Likely Cause                                                               | How to Confirm                                          | Fix                                                                 |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------- |
| `socket.emit(...)` returns `false`                               | Core connection reported pressure or socket already has buffered messages. | Log return value and inspect send frequency.            | Reduce event rate or increase `maxBufferBytes` carefully.           |
| Socket closes with `1013 Backpressure overflow`                  | EventSocket outbound buffer exceeded `_maxBufferBytes`.                    | Check close reason.                                     | Reduce outbound volume or tune buffer cap.                          |
| Socket closes with `1013 Backpressure: outgoing buffer overflow` | Core `WebSocketConnection` queue exceeded its cap.                         | Check exact close reason.                               | Tune core `outgoingHighWaterMark` or reduce send volume.            |
| Room broadcast does not report pressure                          | `to(room).emit()` returns `undefined`.                                     | Check method return.                                    | Use custom room-manager instrumentation or direct member iteration. |
| Ack response is delayed                                          | Ack packet buffered behind previous messages.                              | Check whether prior `emit()` calls returned `false`.    | Avoid sending ack-sensitive traffic behind large optional traffic.  |
| Memory grows with slow clients                                   | Buffers and pending ack callbacks are retained.                            | Track disconnected socket references and pending sends. | Release sockets on `disconnect`; reduce buffer caps.                |
| `flushBuffer()` returns `false` repeatedly                       | Core `conn.send()` still reports pressure.                                 | Log flush result after drain.                           | Wait for future drain or disconnect slow clients.                   |
| Error thrown during broadcast                                    | `JSON.stringify()` or recipient `rawSend()` threw.                         | Wrap broadcast call in try/catch.                       | Validate payloads and guard custom room managers.                   |

---

# **31. Chapter 10 Key Takeaways**

* `EventSocket` handles outbound pressure through an internal FIFO buffer.
* The buffer is used when `conn.send(message)` returns `false`.
* Once buffering starts, future messages are queued to preserve order.
* `flushBuffer()` retries queued messages when the core connection emits `drain`.
* The default `maxBufferBytes` is `2 MiB`.
* Buffer overflow closes with `1013 Backpressure overflow`.
* Core `WebSocketConnection` also has its own outgoing queue and a different overflow reason.
* Direct `emit()`, `systemEmit()`, `rawSend()`, and ack replies all participate in backpressure handling.
* `to(room).emit()` does not return pressure status; each recipient handles pressure through its own `rawSend()`.
* The module does not emit dedicated backpressure events or clear buffers on disconnect.
* For production systems, treat `false` send returns as a signal to slow down, drop optional events, or disconnect slow consumers.

---

Reply: “Begin Chapter 11” to continue.

# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 18 — Code/Comment Mismatches, Compatibility Warnings & Final Verification Notes**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/skins/events/protocol.js`, `src/ws/client/RawSocketClient.js`, `src/ws/engine/RealtimeIO.js`, and `src/ws/skins/events/room-manager.js`.     

# **1. Chapter Summary**

This chapter records source-level verification notes for `src/ws/skins/events/socket.js`.

It focuses on areas where maintainers should pay close attention before publishing or extending the module:

* packet shape differences
* acknowledgement slot compatibility
* reserved-event boundary gaps
* lifecycle cleanup limits
* room broadcast assumptions
* comments that are accurate but incomplete
* adjacent-module integration assumptions

This chapter does not introduce new APIs. It documents what the code proves.

---

# **2. Verification Status**

| Area                       |            Status | Notes                                                          |
| -------------------------- | ----------------: | -------------------------------------------------------------- |
| Public export              |       ✅ Confirmed | `EventSocket` is exported as a class.                          |
| Constructor signature      |       ✅ Confirmed | `constructor(conn, rooms, options = {})`.                      |
| Core connection dependency |       ✅ Confirmed | Requires `.on()`, `.send()`, `.close()`.                       |
| Room dependency            |       ✅ Confirmed | Requires `.join()`, `.leave()`, `.leaveAll()`, `.broadcast()`. |
| Ack system                 |       ✅ Confirmed | Uses `__ack__`, `_ackCounter`, `_ackCallbacks`.                |
| Pause buffering            |       ✅ Confirmed | Uses `_pausedQueue` and `maxPausedBuffer`.                     |
| Backpressure buffering     |       ✅ Confirmed | Uses `_buffer`, `_bufferBytes`, `maxBufferBytes`.              |
| Reserved event plumbing    |       ✅ Confirmed | Uses inbound/outbound sets plus `onReserved`.                  |
| Cleanup on close           |       ✅ Confirmed | Calls `leaveAll()` then emits local `disconnect`.              |
| Ack timeout                | ❌ Not implemented | No timer or cancellation path.                                 |
| Explicit dispose API       | ❌ Not implemented | No listener removal API.                                       |
| Schema validation          | ❌ Not implemented | Payloads pass through as-is.                                   |
| Browser runtime            |   ❌ Not supported | Uses Node built-ins.                                           |

---

# **3. Code/Comment Mismatch — Protocol Helper vs EventSocket Packet Shape**

`src/ws/skins/events/protocol.js` documents and implements this helper behavior:

```js
pack(event, data, ackId)
```

When `ackId` is `undefined` or `null`, it returns:

```json
["event",data]
```

When `ackId` is present, it returns:

```json
["event",data,ackId]
```

`EventSocket._wireEmit()` does not use `pack()`. It always builds:

```js
const packet = [event, data, ackId];
return this.rawSend(JSON.stringify(packet));
```

Therefore:

```js
socket.emit('notice', { ok: true });
```

sends:

```json
["notice",{"ok":true},null]
```

not:

```json
["notice",{"ok":true}]
```

## **Impact**

Client parsers must tolerate both:

```json
["event",data]
```

and:

```json
["event",data,null]
```

because both shapes are present in the RawNode WebSocket event stack:

| Producer                                 | No-Ack Shape          |
| ---------------------------------------- | --------------------- |
| `protocol.pack(event, data, null)`       | `[event, data]`       |
| `EventSocket.emit(event, data)`          | `[event, data, null]` |
| `EventSocket.systemEmit(event, data)`    | `[event, data, null]` |
| `EventSocket.to(room).emit(event, data)` | `[event, data]`       |

## **Recommended Maintainer Decision**

Choose one of these and document it consistently:

1. Keep `EventSocket` as-is and require clients to support the third `null` slot.
2. Change `_wireEmit()` to use `pack()` so no-ack packets become `[event, data]`.
3. Keep both but document the distinction as intentional.

---

# **4. Compatibility Warning — `EventSocket` vs `RawSocketClient` Ack Shape**

`EventSocket._sendAck()` sends:

```js
const packet = [ACK_EVENT, payload, ackId];
```

That means:

```json
["__ack__",payload,ackId]
```

The uploaded browser `RawSocketClient` handles `__ack__` like this:

```js
if (event === '__ack__') {
  const cb = this.ackCallbacks.get(data);
  if (cb) {
    this.ackCallbacks.delete(data);
    cb(ackId);
  }
  return;
}
```

That browser-side logic treats slot `1` as the ack ID and slot `2` as the payload.

So the browser client expects:

```json
["__ack__",ackId,payload]
```

while `EventSocket` sends:

```json
["__ack__",payload,ackId]
```

## **Impact**

Server-to-client acknowledgement callbacks may not work correctly when `EventSocket` and the uploaded `RawSocketClient` are used together without adjustment.

## **Confirmed Direction Used by EventSocket**

For this module, the confirmed shape is:

```json
["__ack__",payload,ackId]
```

because both `_sendAck()` and inbound `__ack__` resolution use slot `2` as `ackId`.

## **Recommended Fix Direction**

To align the browser client with `EventSocket`, its `__ack__` handler should treat slot `1` as payload and slot `2` as ack ID.

Conceptually:

```js
if (event === '__ack__') {
  const cb = this.ackCallbacks.get(ackId);
  if (cb) {
    this.ackCallbacks.delete(ackId);
    cb(data);
  }
  return;
}
```

> Warning
> This is a compatibility note, not a change applied by this documentation. The source file still behaves exactly as documented above.

---

# **5. Compatibility Warning — Reserved Outbound Blocking Is Not Universal**

Reserved outbound blocking exists only in `EventSocket.emit()`:

```js
if (this._reservedOutbound.has(event) && !this._allowReservedOutbound) {
  throw new Error(`Event "${event}" is reserved and cannot be emitted directly.`);
}
```

The following APIs bypass that check:

```js
socket.systemEmit(event, data)
socket.to(room).emit(event, data)
socket.rawSend(message)
```

## **Impact**

Application code can still send reserved-looking packets if it has access to `to(room).emit(...)` or `rawSend(...)`.

Example:

```js
socket.to('lobby').emit('rtc:joined', payload);
```

This does not throw.

## **Recommended Hardening Option**

If reserved outbound protection must be universal, wrap room broadcasts and raw sends at the engine/plugin layer, or add checks to the relevant methods in source.

Current source-proven behavior: only direct `socket.emit(...)` enforces reserved outbound blocking.

---

# **6. Compatibility Warning — Reserved Inbound Requires `onReserved`**

Reserved inbound routing runs only when both conditions are true:

```js
this._reservedInbound.has(event)
this._onReserved
```

If `reservedInbound` is configured but `onReserved` is missing, the event falls through to normal local dispatch.

## **Impact**

This configuration is incomplete:

```js
new EventSocket(conn, rooms, {
  reservedInbound: new Set(['system:join'])
});
```

`system:join` may still reach:

```js
socket.on('system:join', handler);
```

## **Safe Pattern**

```js
new EventSocket(conn, rooms, {
  reservedInbound: new Set(['system:join']),
  onReserved(event, data, ack) {
    // dispatch system event here
  }
});
```

---

# **7. Cleanup Limitation — Ack Callbacks Are Not Cleared on Disconnect**

The close listener does this:

```js
try { this.leaveAll(); } catch (_) {}
super.emit('disconnect', code, reason);
```

It does not clear:

```js
this._ackCallbacks
```

## **Impact**

If application code retains a disconnected socket object, pending ack callbacks remain reachable.

## **Safe Application Pattern**

```js
const activeSockets = new Map();

function track(socket) {
  activeSockets.set(socket.id, socket);

  socket.on('disconnect', () => {
    activeSockets.delete(socket.id);
  });
}
```

## **Possible Future Hardening**

A future source-level cleanup could clear:

```js
this._ackCallbacks.clear();
this._buffer.length = 0;
this._pausedQueue.length = 0;
this._bufferBytes = 0;
```

Current source does not perform this cleanup.

---

# **8. Cleanup Limitation — Constructor-Registered Listeners Are Not Removed**

The constructor registers listeners on `conn`:

```js
this.conn.on('message', ...)
this.conn.on('close', ...)
this.conn.on('error', ...)
this.conn.on('drain', ...)
```

There is no public method such as:

```js
dispose()
destroy()
detach()
```

to remove those listeners.

## **Impact**

The owning layer must ensure the core connection lifecycle ends correctly and that disconnected sockets are no longer retained.

## **Safe Operational Pattern**

Use the core connection close lifecycle as the cleanup boundary and release the `EventSocket` reference on `disconnect`.

---

# **9. Cleanup Limitation — Outbound Buffer Is Not Cleared on Close**

`_buffer` and `_bufferBytes` are not reset when `conn` emits `close`.

## **Impact**

If the socket object is retained after disconnect, queued messages can remain in memory.

## **Safe Pattern**

Release references:

```js
socket.on('disconnect', () => {
  registry.delete(socket.id);
});
```

Current source-proven cleanup removes room membership, not all internal memory structures.

---

# **10. Cleanup Limitation — Paused Queue Is Not Cleared on Close**

`_pausedQueue` is not reset during close handling.

This matters when:

* socket starts with `paused: true`
* client sends packets during authorization
* connection closes before `resume()`
* application keeps a reference to the socket

## **Safe Pattern**

Do not retain unauthorized or disconnected sockets.

`RealtimeIO` handles namespace socket-map insertion only after middleware passes, which reduces exposure for unauthorized sockets. 

---

# **11. Behavior Note — `resume()` Replays Synchronously**

`resume()` replays queued packets in a synchronous loop:

```js
for (const raw of queue) this._handlePacket(raw);
```

## **Impact**

If many packets are queued, `resume()` can cause a burst of parsing and event dispatch.

## **Mitigation**

Keep `maxPausedBuffer` modest and keep middleware fast.

```js
new EventSocket(conn, rooms, {
  paused: true,
  maxPausedBuffer: 64
});
```

---

# **12. Behavior Note — `flushBuffer()` Uses `Array.shift()`**

Outbound buffering uses:

```js
this._buffer.push(message);
```

and flushing uses:

```js
this._buffer.shift();
```

## **Impact**

For very large queues, repeated `Array.shift()` can become expensive.

## **Current Suitability**

The simple array is acceptable for small/medium buffers and keeps the module compact.

## **Possible Future Optimization**

A linked-list queue or head-index queue would avoid repeated array element movement.

Current source uses a plain array.

---

# **13. Behavior Note — `rawSend()` Can Send Non-Protocol Data**

`rawSend()` accepts strings and Buffers unchanged.

```js
socket.rawSend(message);
```

If a string is not a valid JSON event packet, the remote event client may ignore it or fail to parse it depending on its implementation.

## **Impact**

`rawSend()` is powerful but unsafe as a public application abstraction.

## **Recommended Boundary**

Use:

```js
socket.emit(event, data)
socket.systemEmit(event, data)
socket.to(room).emit(event, data)
```

for normal event traffic.

Reserve `rawSend()` for trusted internals, room managers, adapters, and pre-encoded packets.

---

# **14. Behavior Note — Room Broadcast Excludes Sender**

`socket.to(room).emit(...)` passes the current socket as `senderSocket`:

```js
this.rooms.broadcast(room, msg, this);
```

The provided `RoomManager` skips the sender:

```js
if (senderSocket && socket === senderSocket) continue;
```

## **Impact**

This is intentional, but easy to misread.

```js
socket.to('lobby').emit('chat', data);
```

means:

```txt
send to others in lobby, not this socket
```

## **Include Sender Pattern**

```js
socket.emit('chat', data);
socket.to('lobby').emit('chat', data);
```

---

# **15. Behavior Note — `RoomManager` Is Local-Only**

`EventSocket` delegates rooms to `rooms`.

The provided `RoomManager` is local in-memory:

```js
this.rooms = new Map();
```

It does not provide:

* distributed presence
* Redis Pub/Sub relay
* cross-node direct routing
* persistence

## **Impact**

Room behavior depends entirely on the injected room manager or adapter.

`EventSocket` remains compatible with custom room managers that implement the required method shape.

---

# **16. Behavior Note — `EventSocket` Does Not Validate Room Names**

`join(room)`, `leave(room)`, and `to(room)` pass `room` directly to the room manager.

## **Impact**

With JavaScript `Map`, room keys can be non-string values.

## **Recommended Production Pattern**

Normalize room names before use:

```js
function normalizeRoom(value) {
  if (typeof value !== 'string') return null;

  const room = value.trim();

  if (room.length === 0 || room.length > 128) return null;

  return room;
}
```

---

# **17. Behavior Note — `EventSocket` Does Not Validate Ack ID Type**

Any non-nullish third packet slot is treated as an ack ID:

```js
const ackId = packet.length >= 3 ? packet[2] : null;
```

Then:

```js
ackId != null
```

is used.

## **Impact**

These values count as ack IDs:

```js
0
false
"1"
{}
[]
```

But `Map` key identity matters.

```txt
1 !== "1"
```

## **Recommended Pattern**

Use numeric ack IDs consistently.

Server-generated ack IDs are numeric because `_ackCounter` starts at `1` and increments.

---

# **18. Behavior Note — Malformed Packets Are Dropped Silently**

`_handlePacket()` catches parse errors and returns.

```js
try {
  packet = JSON.parse(...);
} catch (_) {
  return;
}
```

It also returns for non-arrays and arrays shorter than two items.

## **Impact**

Malformed client packets do not emit an error.

## **Recommended Production Pattern**

Add optional diagnostics at the engine boundary when needed. Avoid logging every packet in high-throughput production systems.

---

# **19. Behavior Note — `error` Is Forwarded, Not Interpreted**

The constructor forwards core errors:

```js
this.conn.on('error', (err) => super.emit('error', err));
```

It does not:

* disconnect
* clear buffers
* transform the error
* send ack errors

## **Recommended Pattern**

```js
socket.on('error', (err) => {
  console.error('[ws:event:error]', {
    socketId: socket.id,
    message: err?.message
  });
});
```

---

# **20. Integration Verification — RealtimeIO**

`RealtimeIO` creates `EventSocket` with:

```js
paused: true,
reservedInbound: this._reservedInbound,
reservedOutbound: this._reservedOutbound,
onReserved: ...
```

Then it attaches metadata:

```js
socket.server = this;
socket.nsp = nsp;
socket.request = req || null;
socket.handshake = this._makeHandshake(req);
socket.data = {};
```

These fields are not native to `EventSocket`. They are integration-added fields from `RealtimeIO`. 

## **Impact**

Direct `EventSocket` usage should not assume these exist:

```js
socket.server
socket.nsp
socket.request
socket.handshake
socket.data
```

unless the socket was created through `RealtimeIO`.

---

# **21. Integration Verification — WebRTC Reserved Events**

`EventSocket` does not know WebRTC semantics.

It only supports the mechanism that allows `WebRTCSignalingHub` to reserve and handle events.

WebRTC-specific behavior such as:

* peer ID assignment
* session maps
* `rtc:join`
* `rtc:offer`
* `rtc:answer`
* `rtc:ice`
* `rtc:error`

belongs to the WebRTC signaling module, not this module.

---

# **22. Integration Verification — Protocol Helpers**

`protocol.js` is adjacent but not imported by `EventSocket`.

Therefore:

* `EventSocket` does not call `pack()`
* `EventSocket` does not call `unpack()`
* `EventSocket` does not inherit `unpack()` string event validation
* packet-shape differences are source-proven and must be documented

---

# **23. Maintainer Hardening Checklist**

| Area                     | Current Behavior                 | Hardening Option                                            |
| ------------------------ | -------------------------------- | ----------------------------------------------------------- |
| Ack timeout              | Not implemented                  | Add timeout/cancel path for `_ackCallbacks`.                |
| Ack cleanup              | Not cleared on close             | Clear ack map in close handler.                             |
| Outbound buffer cleanup  | Not cleared on close             | Clear `_buffer` and reset `_bufferBytes`.                   |
| Paused queue cleanup     | Not cleared on close             | Clear `_pausedQueue`.                                       |
| Listener cleanup         | No `dispose()`                   | Store listener refs and expose detach method.               |
| Packet event type        | Not checked in `_handlePacket()` | Require `typeof event === 'string'`.                        |
| Ack ID type              | Not checked                      | Require number/string policy.                               |
| Reserved broadcast       | Not checked in `to(room).emit()` | Add reserved outbound policy check or engine wrapper.       |
| Raw send safety          | Bypasses protocol checks         | Restrict to trusted internals.                              |
| Buffer queue performance | Uses `Array.shift()`             | Use head index or linked queue.                             |
| Ack compatibility        | Client/server mismatch shown     | Align `RawSocketClient` and `EventSocket` ack packet order. |

---

# **24. Documentation Integrity Notes**

This documentation intentionally does **not** claim that `EventSocket` provides:

* full Socket.IO compatibility
* authentication
* authorization
* reconnect
* binary event protocol
* schema validation
* distributed presence
* Redis Pub/Sub relay
* WebRTC signaling semantics
* STUN/TURN behavior
* HTTP Upgrade validation
* frame masking validation
* compression negotiation
* heartbeat timers

Those capabilities belong to adjacent modules when implemented there.

---

# **25. Final Source-Proven Behavior Snapshot**

```txt
EventSocket
  ├── wraps existing conn
  ├── delegates rooms
  ├── parses JSON event arrays
  ├── emits inbound events locally through super.emit()
  ├── overrides emit() for server-to-client sends
  ├── supports ack callbacks
  ├── supports reserved inbound dispatch
  ├── blocks direct reserved outbound emit()
  ├── allows systemEmit() for trusted reserved sends
  ├── buffers inbound while paused
  ├── buffers outbound under pressure
  ├── closes on middleware overflow with 1008
  ├── closes on backpressure overflow with 1013
  └── leaves rooms on core close
```

---

# **26. Chapter 18 Key Takeaways**

* `EventSocket` and `protocol.js` use different no-ack packet shapes.
* `EventSocket` and the uploaded `RawSocketClient` have an ack slot-order mismatch.
* Reserved outbound protection applies only to direct `socket.emit(...)`.
* Reserved inbound interception requires both `reservedInbound` and `onReserved`.
* Ack callbacks, outbound buffers, and paused queues are not cleared on disconnect.
* The constructor registers connection listeners but exposes no `dispose()` method.
* `resume()` replays queued inbound packets synchronously.
* `flushBuffer()` uses `Array.shift()`, which is simple but not optimal for very large queues.
* `rawSend()` bypasses protocol and reserved-event safeguards.
* Direct `EventSocket` usage should not assume `RealtimeIO` metadata fields exist.
* The documented behavior stays strictly within the target module’s source-proven boundaries.

---

Reply: “Begin Chapter 19” to continue.

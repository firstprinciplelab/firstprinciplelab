# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 12 — Performance Characteristics & Optimization Guidance**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/skins/events/room-manager.js`, and the core `WebSocketConnection` send/backpressure behavior.   

# **1. Chapter Summary**

`EventSocket` is intentionally small and synchronous at the event-protocol layer. Its hot paths are JSON parsing, JSON serialization, local `EventEmitter` dispatch, room broadcast iteration, acknowledgement callback map lookups, and outbound buffering.

The module does not perform frame parsing, compression, TCP writes, heartbeat scheduling, or WebSocket masking. Those are handled by the core `WebSocketConnection` and receiver layers. `EventSocket` focuses on:

```js
JSON packet → event dispatch
event emit  → JSON packet
room emit   → raw broadcast
ack packet  → callback lookup
backpressure → local FIFO buffer
```

---

# **2. Hot Path Overview**

The main runtime paths are:

| Path                  | Trigger                  | Main Work                                                                |
| --------------------- | ------------------------ | ------------------------------------------------------------------------ |
| Inbound message       | `conn.on('message')`     | optional pause queue, `JSON.parse`, array validation, event dispatch     |
| Outbound direct event | `socket.emit()`          | reserved check, optional ack registration, `JSON.stringify`, `rawSend()` |
| Outbound system event | `socket.systemEmit()`    | optional ack registration, `JSON.stringify`, `rawSend()`                 |
| Room broadcast        | `socket.to(room).emit()` | `JSON.stringify([event, data])`, room iteration, recipient `rawSend()`   |
| Ack resolution        | inbound `__ack__`        | `Map.get`, `Map.delete`, callback invocation                             |
| Backpressure flush    | `conn.on('drain')`       | repeated `conn.send()` and `Array.shift()`                               |

---

# **3. Inbound Packet Performance**

Inbound messages enter through:

```js
this.conn.on('message', (payload) => this._handlePacket(payload));
```

Inside `_handlePacket(payload)`, the module parses JSON:

```js
packet = typeof payload === 'string'
  ? JSON.parse(payload)
  : JSON.parse(payload.toString());
```

## **3.1 Complexity**

| Step                  |     Complexity | Notes                                               |
| --------------------- | -------------: | --------------------------------------------------- |
| Pause check           |           O(1) | Checks `_paused`.                                   |
| Paused queue push     | O(1) amortized | Pushes raw payload into `_pausedQueue`.             |
| `JSON.parse(payload)` |           O(n) | `n` is payload string length.                       |
| `payload.toString()`  |           O(n) | Applies only to non-string payloads.                |
| Array validation      |           O(1) | Checks `Array.isArray(packet)` and `packet.length`. |
| Reserved set lookup   |   O(1) average | `Set.has(event)`.                                   |
| Ack callback lookup   |   O(1) average | `Map.get(ackId)`.                                   |
| Local event dispatch  |           O(k) | `k` is number of listeners for the event.           |

## **3.2 Optimization Guidance**

Prefer compact event payloads:

```json
["presence:update",{"online":true}]
```

over deeply nested payloads when high throughput matters.

Avoid sending large JSON strings through the event socket unless the application actually needs event-level fanout. Large payloads increase:

* parse time
* string allocation
* garbage collection pressure
* backpressure risk

---

# **4. Outbound Serialization Performance**

Direct outbound events use `_wireEmit()`:

```js
const packet = [event, data, ackId];
return this.rawSend(JSON.stringify(packet));
```

Room broadcasts use:

```js
const msg = JSON.stringify([event, data]);
this.rooms.broadcast(room, msg, this);
```

## **4.1 Complexity**

| Operation                |                Complexity | Notes                                              |
| ------------------------ | ------------------------: | -------------------------------------------------- |
| Packet array allocation  |                      O(1) | Creates `[event, data, ackId]` or `[event, data]`. |
| `JSON.stringify(packet)` |                      O(n) | `n` is serialized payload size.                    |
| `rawSend(string)`        | O(1) before `conn.send()` | May enqueue under pressure.                        |
| Byte length on enqueue   |                      O(n) | `Buffer.byteLength(message)`.                      |

## **4.2 Optimization Guidance**

For high-frequency events, keep payloads shallow and predictable:

```js
socket.emit('cursor:move', {
  x,
  y
});
```

Avoid circular objects. `JSON.stringify(...)` will throw and the module does not catch serialization errors in `emit()`, `systemEmit()`, `to(room).emit()`, or object-based `rawSend()`.

---

# **5. Ack System Performance**

Ack callbacks are stored in a `Map`:

```js
this._ackCallbacks = new Map();
```

When a callback-backed event is emitted:

```js
ackId = this._ackCounter++;
this._ackCallbacks.set(ackId, callback);
```

When a matching ack arrives:

```js
const cb = this._ackCallbacks.get(ackId);
if (cb) {
  this._ackCallbacks.delete(ackId);
  try { cb(data); } catch (_) {}
}
```

## **5.1 Complexity**

| Operation             |   Complexity | Notes                     |
| --------------------- | -----------: | ------------------------- |
| Ack ID increment      |         O(1) | Numeric counter.          |
| Callback registration | O(1) average | `Map.set`.                |
| Callback lookup       | O(1) average | `Map.get`.                |
| Callback deletion     | O(1) average | `Map.delete`.             |
| Callback invocation   | User-defined | Depends on callback body. |

## **5.2 Optimization Guidance**

Use acknowledgements for request/response semantics, not every event.

Good candidates:

```js
socket.emit('client:confirm', data, callback);
```

Poor candidates:

```js
socket.emit('cursor:move', data, callback);
socket.emit('typing:update', data, callback);
socket.emit('metric:tick', data, callback);
```

Because this module has no ack timeout or disconnect cleanup, excessive server-initiated ack callbacks can accumulate if clients do not reply.

---

# **6. Pause Buffer Performance**

While paused, inbound payloads are not parsed. They are pushed into `_pausedQueue`:

```js
this._pausedQueue.push(payload);
```

If the queue exceeds `_maxPausedBuffer`, the socket disconnects:

```js
this.disconnect(1008, 'Middleware overflow');
```

## **6.1 Complexity**

| Operation               |     Complexity | Notes                                    |
| ----------------------- | -------------: | ---------------------------------------- |
| Queue push              | O(1) amortized | Raw payload is stored.                   |
| Queue length check      |           O(1) | Compares to `_maxPausedBuffer`.          |
| `resume()` queue replay |   O(n) packets | Each packet re-enters `_handlePacket()`. |

## **6.2 Resume Cost**

`resume()` replays all queued payloads synchronously:

```js
for (const raw of queue) this._handlePacket(raw);
```

If many packets accumulated, `resume()` may perform a burst of JSON parsing and event dispatch.

## **6.3 Optimization Guidance**

Keep middleware/authorization fast.

Recommended:

```js
new EventSocket(conn, rooms, {
  paused: true,
  maxPausedBuffer: 128
});
```

For strict deployments:

```js
new EventSocket(conn, rooms, {
  paused: true,
  maxPausedBuffer: 32
});
```

Avoid very large pause buffers unless the middleware layer is intentionally designed to absorb bursts.

---

# **7. Outbound Buffer Performance**

Outbound buffering uses an array:

```js
this._buffer = [];
```

Messages are appended with:

```js
this._buffer.push(message);
```

and flushed with:

```js
this._buffer.shift();
```

## **7.1 Complexity**

| Operation           |        Complexity | Notes                                               |
| ------------------- | ----------------: | --------------------------------------------------- |
| Enqueue             |    O(1) amortized | Uses `Array.push`.                                  |
| Flush front message |              O(n) | Uses `Array.shift`, which may move remaining items. |
| Flush `m` messages  |  O(m²) worst case | Repeated `shift()` over large queues.               |
| Byte accounting     | O(message length) | Uses `Buffer.byteLength`.                           |

## **7.2 Practical Impact**

For small buffers, the array approach is simple and sufficient.

For very large queues, repeated `Array.shift()` can become expensive.

> Performance note
> If this module evolves toward very high fanout or prolonged slow-client buffering, replacing `_buffer` with a pointer-based queue would reduce flush cost.

---

# **8. Room Broadcast Performance**

The default `RoomManager.broadcast(...)` iterates all sockets in a room:

```js
for (const socket of set) {
  if (senderSocket && socket === senderSocket) continue;
  socket.rawSend(message);
}
```

## **8.1 Complexity**

| Operation         |      Complexity | Notes                             |
| ----------------- | --------------: | --------------------------------- |
| Join room         |    O(1) average | `Map` + `Set.add`.                |
| Leave room        |    O(1) average | `Set.delete`.                     |
| Leave all rooms   |            O(r) | `r` is number of rooms.           |
| Broadcast to room |            O(m) | `m` is number of sockets in room. |
| Sender exclusion  | O(1) per member | Identity check.                   |

## **8.2 Broadcast Serialization**

`socket.to(room).emit(event, data)` serializes the packet once:

```js
const msg = JSON.stringify([event, data]);
```

Then the same string is passed to all recipients through `rawSend(...)`.

This is efficient for local fanout because serialization is not repeated per recipient.

## **8.3 Optimization Guidance**

For high fanout:

```js
socket.to('lobby').emit('chat:message', payload);
```

is better than manually doing:

```js
for (const member of rooms.members('lobby')) {
  member.emit('chat:message', payload);
}
```

because manual per-member `emit()` serializes `[event, data, null]` repeatedly.

---

# **9. Direct Send vs Room Broadcast**

| Pattern                             |   Serialization Count |      Sender Included? |           Ack Support? |
| ----------------------------------- | --------------------: | --------------------: | ---------------------: |
| `socket.emit(event, data)`          |                     1 |    Direct socket only |               Optional |
| `socket.to(room).emit(event, data)` |      1 total for room |                    No |                     No |
| manual `for member.emit(...)`       |          1 per member |       Depends on loop | Optional but expensive |
| namespace broadcast in `RealtimeIO` | 1 total for namespace | All namespace sockets |                     No |

Use room broadcast for one-to-many fire-and-forget events.

Use direct `emit(..., callback)` only when per-socket acknowledgement is required.

---

# **10. Reserved Event Lookup Cost**

Reserved event checks use `Set.has(event)`.

Direct `emit()` checks outbound reservation:

```js
this._reservedOutbound.has(event)
```

Inbound `_handlePacket()` checks inbound reservation:

```js
this._reservedInbound.has(event)
```

Average complexity is O(1).

Optimization guidance:

* Use `Set`, not arrays.
* Keep event names as strings.
* Avoid creating a new `Set` per event.
* Prefer shared reserved sets owned by the engine.

`RealtimeIO` follows this shared-set model by passing its `_reservedInbound` and `_reservedOutbound` sets into each `EventSocket`. 

---

# **11. Core Connection Interaction**

`EventSocket` sits above `WebSocketConnection`.

The core connection manages:

* frame writing
* compression decisions
* async send queueing
* drain handling
* heartbeat
* close behavior

`EventSocket` adds its own higher-level buffering on top.

```txt
EventSocket buffer
  _buffer
  _bufferBytes
  _maxBufferBytes default 2 MiB

Core WebSocketConnection queue
  _outQueue
  _outQueueBytes
  _outQueueMaxBytes default 4 MiB
```

The core connection’s default outgoing queue cap is `4 * 1024 * 1024`, while `EventSocket` defaults to `2 * 1024 * 1024`. 

## **11.1 Optimization Guidance**

Tune both layers deliberately:

```js
// EventSocket-level cap
new EventSocket(conn, rooms, {
  maxBufferBytes: 512 * 1024
});
```

Core connection caps are configured when creating `WebSocketConnection`, not through `EventSocket`.

---

# **12. Serialization Strategy for Broadcasts**

For engine-level broadcast paths, pre-encode once.

Good:

```js
const msg = JSON.stringify(['presence:update', payload]);

for (const member of rooms.members('lobby')) {
  if (member !== socket) {
    member.rawSend(msg);
  }
}
```

Less efficient:

```js
for (const member of rooms.members('lobby')) {
  if (member !== socket) {
    member.emit('presence:update', payload);
  }
}
```

The first pattern serializes once and reuses the same string. The second serializes once per member and includes an ack slot of `null`.

---

# **13. Avoiding Optional Event Backlogs**

For high-frequency non-critical events, do not keep sending when backpressure appears.

```js
function emitOptional(socket, event, data) {
  const ok = socket.emit(event, data);

  if (ok === false) {
    return false;
  }

  return true;
}
```

Recommended optional/drop-friendly events:

| Event Type             | Suggested Behavior        |
| ---------------------- | ------------------------- |
| Typing indicators      | Drop when pressured.      |
| Cursor movement        | Drop or coalesce.         |
| High-frequency metrics | Downsample.               |
| Presence heartbeats    | Coalesce to latest state. |
| UI telemetry           | Drop under pressure.      |

Events that should usually not be dropped:

| Event Type          | Suggested Behavior                                          |
| ------------------- | ----------------------------------------------------------- |
| Auth result         | Direct send or close.                                       |
| Chat message        | Queue carefully or persist elsewhere.                       |
| Payment/order event | Use application-level durability outside this module.       |
| RTC signaling       | Prefer timely send; close or report error if undeliverable. |

---

# **14. Coalescing Pattern for High-Frequency Events**

`EventSocket` does not implement coalescing internally. Application code can coalesce optional events.

```js
const latestPresence = new Map();

function queuePresence(socket, state) {
  latestPresence.set(socket.id, {
    socket,
    state
  });
}

function flushPresence() {
  for (const [id, item] of latestPresence) {
    const ok = item.socket.emit('presence:update', item.state);

    if (ok === true) {
      latestPresence.delete(id);
    }
  }
}
```

This avoids creating an unbounded number of queued presence packets.

---

# **15. Payload Shape Optimization**

Prefer stable, shallow payloads:

```js
socket.emit('room:user-count', {
  room,
  count
});
```

Avoid sending full state trees repeatedly:

```js
socket.emit('room:state', {
  room,
  users,
  messages,
  settings,
  history
});
```

When state is large, send deltas:

```js
socket.emit('room:delta', {
  room,
  added: [message],
  removed: []
});
```

`EventSocket` does not diff, compress, or validate payloads.

---

# **16. Avoiding JSON Parse Bursts After Middleware**

If sockets start paused, `resume()` can replay many messages synchronously.

For middleware-protected namespaces, keep authorization short:

```js
io.use(async (socket) => {
  // Fast checks only.
});
```

Avoid long-running external operations before `resume()` unless `maxPausedBuffer` is tuned and inbound flooding is acceptable.

`RealtimeIO` uses async middleware and calls `socket.resume()` after middleware passes. 

---

# **17. Listener Count Considerations**

Inbound event dispatch uses `EventEmitter`.

If many listeners are attached to the same event, dispatch cost grows with listener count.

```js
socket.on('chat:message', handlerA);
socket.on('chat:message', handlerB);
socket.on('chat:message', handlerC);
```

For hot events, prefer one handler that routes internally:

```js
socket.on('chat:message', (data, respond) => {
  handleValidation(data, respond);
  handlePersistence(data, respond);
  handleBroadcast(data, respond);
});
```

This keeps dispatch predictable and avoids accidental listener growth.

---

# **18. Memory Retention Risks**

`EventSocket` does not clear several internal structures on close:

| Structure       | Cleared on close? | Risk                                                             |
| --------------- | ----------------: | ---------------------------------------------------------------- |
| `_ackCallbacks` |                 ❌ | Pending callbacks retained if socket object is retained.         |
| `_buffer`       |                 ❌ | Queued messages retained if socket object is retained.           |
| `_pausedQueue`  |                 ❌ | Buffered inbound payloads retained if socket object is retained. |
| reserved sets   |                 ❌ | Shared policy references retained.                               |

## **Optimization Guidance**

Release application references on disconnect:

```js
const sockets = new Map();

function track(socket) {
  sockets.set(socket.id, socket);

  socket.on('disconnect', () => {
    sockets.delete(socket.id);
  });
}
```

This allows garbage collection of the socket and its internal buffers.

---

# **19. Measuring Pressure**

`EventSocket` does not emit dedicated pressure metrics.

Use return values:

```js
const ok = socket.emit('event', payload);

if (ok === false) {
  // buffered or overflow protection path
}
```

For room broadcasts, `to(room).emit(...)` returns `undefined`, so pressure observability requires custom iteration or a custom room manager.

```js
function broadcastMeasured(rooms, room, event, data, sender = null) {
  const msg = JSON.stringify([event, data]);
  let pressured = 0;

  for (const member of rooms.members(room)) {
    if (sender && member === sender) continue;
    if (member.rawSend(msg) === false) pressured++;
  }

  return pressured;
}
```

---

# **20. Performance Checklist**

| Goal                            | Recommendation                                                     |
| ------------------------------- | ------------------------------------------------------------------ |
| Minimize serialization work     | Pre-encode room broadcast packets once.                            |
| Reduce parse cost               | Keep inbound event payloads compact.                               |
| Avoid ack buildup               | Use ack callbacks only for required request/response flows.        |
| Protect memory                  | Keep `maxBufferBytes` finite.                                      |
| Protect auth pause              | Keep `maxPausedBuffer` finite.                                     |
| Avoid optional backlog          | Drop/coalesce non-critical high-frequency events.                  |
| Avoid listener growth           | Use one hot-event handler with internal routing.                   |
| Release memory on close         | Delete socket references on `disconnect`.                          |
| Preserve room fanout efficiency | Use `socket.to(room).emit(...)` for fire-and-forget room messages. |
| Observe broadcast pressure      | Use custom measured broadcast when needed.                         |

---

# **21. Anti-Patterns**

| Anti-Pattern                                               | Why It Hurts                                          |
| ---------------------------------------------------------- | ----------------------------------------------------- |
| Sending ack callbacks for every typing/cursor event        | Grows `_ackCallbacks` and increases protocol chatter. |
| Broadcasting by calling `member.emit(...)` in a large room | Repeated JSON serialization per member.               |
| Setting `maxBufferBytes` extremely high                    | Slow clients can retain excessive memory.             |
| Ignoring `emit()` return value in hot paths                | Pressure goes unnoticed.                              |
| Holding disconnected sockets in maps                       | Retains buffers and ack callbacks.                    |
| Doing long middleware while socket is paused               | Accumulates `_pausedQueue`.                           |
| Sending circular objects                                   | `JSON.stringify` throws.                              |
| Using arrays for reserved sets                             | `.has()` is required.                                 |

---

# **22. Practical High-Throughput Room Broadcast**

```js
function broadcastRoom(socket, room, event, data) {
  // One serialization for the whole room.
  socket.to(room).emit(event, data);
}
```

For sender-included broadcast:

```js
function broadcastRoomIncludingSender(socket, room, event, data) {
  const selfOk = socket.emit(event, data);
  socket.to(room).emit(event, data);

  return selfOk;
}
```

For measured broadcast:

```js
function broadcastRoomMeasured(rooms, room, event, data, sender = null) {
  const msg = JSON.stringify([event, data]);
  const members = rooms.members(room);

  let attempted = 0;
  let pressured = 0;

  for (const member of members) {
    if (sender && member === sender) continue;

    attempted++;

    if (member.rawSend(msg) === false) {
      pressured++;
    }
  }

  return { attempted, pressured };
}
```

---

# **23. Practical Backpressure Guard**

```js
function emitOrDropOptional(socket, event, data) {
  const ok = socket.emit(event, data);

  if (ok === false) {
    return {
      ok: false,
      droppedFutureOptionalEvents: true
    };
  }

  return {
    ok: true
  };
}
```

Use for optional events where freshness matters more than guaranteed delivery.

---

# **24. Chapter 12 Key Takeaways**

* `EventSocket` hot paths are JSON parse/stringify, event dispatch, room iteration, ack map lookup, and outbound buffering.
* Inbound packet handling is O(n) in payload size because of `JSON.parse`.
* Outbound event sends are O(n) in payload size because of `JSON.stringify`.
* Ack callback registration and resolution are O(1) average through `Map`.
* Room broadcast is O(room size), but packet serialization occurs once in `socket.to(room).emit(...)`.
* Outbound buffering uses `Array.push()` and `Array.shift()`; large queues can become expensive during flush.
* `maxPausedBuffer` and `maxBufferBytes` are critical production safety caps.
* Direct send return values are the primary way to observe pressure.
* `to(room).emit(...)` does not return pressure status.
* Release socket references on `disconnect` to avoid retaining ack callbacks and buffers.
* For high-frequency optional events, drop, coalesce, or downsample under pressure.

---

Reply: “Begin Chapter 13” to continue.

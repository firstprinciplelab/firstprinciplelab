# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 6 — Lifecycle, State & Cleanup**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/engine/RealtimeIO.js`, and `src/ws/skins/events/room-manager.js`.   

# **1. Chapter Summary**

`EventSocket` has a compact lifecycle built around an existing lower-level WebSocket connection. It does not own the TCP socket directly. Instead, it registers listeners on `conn`, processes decoded message payloads, buffers inbound packets while paused, buffers outbound packets under backpressure, delegates room membership to `rooms`, and performs room cleanup when the core connection closes.

The lifecycle is deterministic, but intentionally minimal: there is no explicit `destroy()`, `dispose()`, timer cleanup, listener removal API, or ack-map cleanup method inside this module.

---

# **2. Lifecycle Phases**

```txt id="ncs0if"
┌──────────────────────┐
│ 1. Construct          │
│ new EventSocket(...)  │
└──────────┬───────────┘
           │
           ▼
┌──────────────────────┐
│ 2. Attach listeners   │
│ message/close/error/  │
│ drain on conn         │
└──────────┬───────────┘
           │
           ▼
┌──────────────────────┐
│ 3. Runtime active     │
│ parse inbound packets │
│ send outbound packets │
│ join/leave rooms      │
└──────────┬───────────┘
           │
           ├──────────────┐
           ▼              ▼
┌──────────────────┐   ┌─────────────────────┐
│ Paused runtime    │   │ Backpressured send   │
│ buffer inbound    │   │ buffer outbound      │
└──────────┬───────┘   └──────────┬──────────┘
           │                      │
           ▼                      ▼
┌──────────────────┐   ┌─────────────────────┐
│ resume()          │   │ conn "drain"         │
│ replay inbound    │   │ flushBuffer()        │
└──────────┬───────┘   └──────────┬──────────┘
           │                      │
           └──────────┬───────────┘
                      ▼
             ┌────────────────┐
             │ conn "close"    │
             │ leaveAll()      │
             │ disconnect evt  │
             └────────────────┘
```

---

# **3. Construction State**

During construction, the instance stores dependencies and initializes protocol state:

```js id="fz95iy"
this.conn = conn;
this.rooms = rooms;

this.id = options.id || randomUUID();

this._reservedInbound = options.reservedInbound || new Set();
this._reservedOutbound = options.reservedOutbound || new Set();
this._onReserved = typeof options.onReserved === 'function' ? options.onReserved : null;
this._allowReservedOutbound = options.allowReservedOutbound === true;

this._paused = options.paused === true;
this._pausedQueue = [];
this._maxPausedBuffer = Number.isFinite(options.maxPausedBuffer) ? options.maxPausedBuffer : 128;

this._buffer = [];
this._bufferBytes = 0;
this._maxBufferBytes = Number.isFinite(options.maxBufferBytes)
  ? options.maxBufferBytes
  : (2 * 1024 * 1024);

this._ackCounter = 1;
this._ackCallbacks = new Map();
```

---

# **4. State Inventory**

| State                    | Type            |                            Initial Value | Purpose                                   |              Stable API? |                                 |   |
| ------------------------ | --------------- | ---------------------------------------: | ----------------------------------------- | -----------------------: | ------------------------------- | - |
| `conn`                   | object          |                     constructor argument | Core connection dependency.               |     Public by assignment |                                 |   |
| `rooms`                  | object          |                     constructor argument | Room manager dependency.                  |     Public by assignment |                                 |   |
| `id`                     | any             |                              `options.id |                                           |            randomUUID()` | Socket identity.                | ✅ |
| `_reservedInbound`       | Set-like        |                 `options.reservedInbound |                                           |               new Set()` | Reserved inbound dispatch list. | ❌ |
| `_reservedOutbound`      | Set-like        |                `options.reservedOutbound |                                           |               new Set()` | Reserved outbound block list.   | ❌ |
| `_onReserved`            | function | null |                       function or `null` | Reserved inbound dispatcher.              |                        ❌ |                                 |   |
| `_allowReservedOutbound` | boolean         | `options.allowReservedOutbound === true` | Allows app-level reserved emits.          |                        ❌ |                                 |   |
| `_paused`                | boolean         |                `options.paused === true` | Inbound buffering state.                  | Exposed through `paused` |                                 |   |
| `_pausedQueue`           | array           |                                     `[]` | Buffered inbound payloads while paused.   |                        ❌ |                                 |   |
| `_maxPausedBuffer`       | number          |                   finite option or `128` | Inbound pause-buffer cap.                 |                        ❌ |                                 |   |
| `_buffer`                | array           |                                     `[]` | Outbound packets waiting for drain.       |                        ❌ |                                 |   |
| `_bufferBytes`           | number          |                                      `0` | Approximate outbound buffered byte count. |                        ❌ |                                 |   |
| `_maxBufferBytes`        | number          |                 finite option or `2 MiB` | Outbound buffer cap.                      |                        ❌ |                                 |   |
| `_ackCounter`            | number          |                                      `1` | Next outbound ack ID.                     |                        ❌ |                                 |   |
| `_ackCallbacks`          | `Map`           |                              `new Map()` | Pending outbound ack callbacks.           |                        ❌ |                                 |   |

---

# **5. Listener Attachment Lifecycle**

The constructor immediately attaches four listeners to the underlying `conn`.

```js id="fn54w2"
this.conn.on('message', (payload) => this._handlePacket(payload));

this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});

this.conn.on('error', (err) => super.emit('error', err));

this.conn.on('drain', () => this.flushBuffer());
```

| Core `conn` Event | EventSocket Action                    | Cleanup / Side Effect                                     |
| ----------------- | ------------------------------------- | --------------------------------------------------------- |
| `message`         | Calls `_handlePacket(payload)`        | Parses or buffers inbound packet.                         |
| `close`           | Calls `leaveAll()` inside `try/catch` | Removes socket from rooms, then emits local `disconnect`. |
| `error`           | Calls `super.emit('error', err)`      | Re-emits error locally.                                   |
| `drain`           | Calls `flushBuffer()`                 | Attempts to drain outbound buffer.                        |

> Warning
> The module does not provide a method to remove these listeners from `conn`. If a custom connection object outlives the socket, cleanup must be handled by the connection lifecycle or by the owning layer.

---

# **6. Active Runtime Lifecycle**

Once constructed, `EventSocket` enters active runtime.

In active runtime:

* inbound payloads are parsed immediately unless paused
* outbound `emit()` and `systemEmit()` send through `_wireEmit()`
* `rawSend()` sends directly or buffers under pressure
* room methods delegate to `rooms`
* ack callbacks are stored until matching `__ack__` packets arrive

```txt id="s66uzi"
conn "message"
    │
    ▼
_handlePacket(payload)
    │
    ├── paused? queue
    ├── invalid? ignore
    ├── "__ack__"? resolve callback
    ├── reserved? call onReserved
    └── normal? super.emit(event, ...)
```

---

# **7. Inbound Pause Lifecycle**

`EventSocket` can start paused:

```js id="04wf16"
new EventSocket(conn, rooms, {
  paused: true
});
```

or pause later:

```js id="y3n8tw"
socket.pause();
```

## **7.1 Pause State Transition**

```txt id="szu37k"
_unpaused
   │ pause()
   ▼
_paused = true
   │ inbound payloads
   ▼
_pausedQueue.push(payload)
   │ resume()
   ▼
_paused = false
_pausedQueue = []
replay queued payloads
```

## **7.2 Pause Behavior**

While paused, `_handlePacket()` does not parse JSON. It stores raw payloads:

```js id="3ivfb6"
if (this._paused) {
  this._pausedQueue.push(payload);

  if (this._pausedQueue.length > this._maxPausedBuffer) {
    this.disconnect(1008, 'Middleware overflow');
  }

  return;
}
```

## **7.3 Pause Overflow**

If the queue exceeds `_maxPausedBuffer`, the socket calls:

```js id="0u83ou"
this.disconnect(1008, 'Middleware overflow');
```

| Close Code | Reason                |
| ---------: | --------------------- |
|     `1008` | `Middleware overflow` |

> Note
> The packet that causes overflow is already pushed into `_pausedQueue` before the disconnect call.

---

# **8. Resume Lifecycle**

`resume()` only replays queued packets if the socket is currently paused.

```js id="5b4qcc"
resume() {
  if (!this._paused) return this;

  this._paused = false;

  const queue = this._pausedQueue;
  this._pausedQueue = [];

  for (const raw of queue) this._handlePacket(raw);

  return this;
}
```

## **8.1 Resume Order**

Buffered payloads are replayed in array order:

```txt id="4iigf6"
_pausedQueue[0]
_pausedQueue[1]
_pausedQueue[2]
...
```

This preserves arrival order as stored by `_handlePacket()`.

## **8.2 Resume Side Effects**

During replay, each packet can:

* be ignored if invalid
* resolve an ack callback
* call `onReserved`
* emit a normal local event
* cause userland handlers to send more messages
* cause userland handlers to disconnect the socket

## **8.3 Resume Reentrancy Note**

`resume()` sets `_paused` to `false` before replaying queued packets.

That means if a replayed handler receives or triggers additional inbound message handling, new packets are processed normally unless application code calls `pause()` again.

---

# **9. Outbound Send Lifecycle**

All outbound event sends ultimately go through `rawSend()`.

```txt id="kzl6dy"
emit() / systemEmit()
        │
        ▼
_wireEmit(event, data, callback)
        │
        ▼
rawSend(JSON.stringify(packet))
        │
        ├── direct conn.send(message) → true
        │
        └── conn.send(message) false → _enqueue(message)
```

## **9.1 Direct Send**

When no outbound buffer exists and `conn.send(message)` returns `true`:

```js id="w6nx59"
const ok = this.conn.send(message);

if (!ok) {
  return this._enqueue(message);
}

return true;
```

The method returns `true`.

## **9.2 Buffered Send**

When `_buffer.length > 0`, new messages do not attempt a direct send. They enqueue immediately:

```js id="frbd3t"
if (this._buffer.length > 0) {
  return this._enqueue(message);
}
```

This preserves order behind already-buffered messages.

---

# **10. Outbound Buffer Lifecycle**

## **10.1 Enqueue**

```js id="rjk0a7"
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

## **10.2 Buffer State Changes**

| Step           | `_buffer`      |  `_bufferBytes` |
| -------------- | -------------- | --------------: |
| Before enqueue | unchanged      |   current total |
| Add byte count | unchanged      |       increased |
| Overflow       | unchanged      | still increased |
| No overflow    | message pushed |       increased |

> Warning
> On overflow, `_bufferBytes` is increased before the overflow check. The overflowing message is not pushed into `_buffer`, but `_bufferBytes` is not reduced in this method.

## **10.3 Overflow Close**

If `_bufferBytes > _maxBufferBytes`, the socket calls:

```js id="hwwkyp"
this.disconnect(1013, 'Backpressure overflow');
```

| Close Code | Reason                  |
| ---------: | ----------------------- |
|     `1013` | `Backpressure overflow` |

---

# **11. Drain Lifecycle**

`EventSocket` listens for core connection `drain`:

```js id="qpggje"
this.conn.on('drain', () => this.flushBuffer());
```

When `drain` fires, `flushBuffer()` attempts FIFO flushing.

```js id="mcrmmw"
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

## **11.1 Flush Behavior**

| Condition                        | Result                                       |
| -------------------------------- | -------------------------------------------- |
| Buffer empty                     | Returns `true`.                              |
| `conn.send(msg)` returns `true`  | Removes message and subtracts bytes.         |
| `conn.send(msg)` returns `false` | Leaves message at front and returns `false`. |
| All messages flush               | Returns `true`.                              |

## **11.2 Ordering**

The buffer is FIFO because `flushBuffer()` always reads:

```js id="jls10t"
const msg = this._buffer[0];
```

and removes only after successful send:

```js id="cnw4yd"
this._buffer.shift();
```

---

# **12. Ack Lifecycle**

`EventSocket` supports callback-based acknowledgements.

## **12.1 Outbound Ack Registration**

When `emit()` or `systemEmit()` receives a function callback:

```js id="pwep6k"
if (typeof callback === 'function') {
  ackId = this._ackCounter++;
  this._ackCallbacks.set(ackId, callback);
}
```

State transition:

```txt id="y8q2ta"
_ackCounter = 1
emit(event, data, callback)
_ackCallbacks.set(1, callback)
_ackCounter = 2
```

## **12.2 Ack Resolution**

When a packet with event `__ack__` arrives:

```js id="ditywr"
if (event === ACK_EVENT) {
  if (ackId == null) return;

  const cb = this._ackCallbacks.get(ackId);

  if (cb) {
    this._ackCallbacks.delete(ackId);
    try { cb(data); } catch (_) {}
  }

  return;
}
```

State transition:

```txt id="en3538"
_ackCallbacks has ackId
        │
        ▼
receive ["__ack__", data, ackId]
        │
        ▼
callback deleted
        │
        ▼
callback called with data
```

## **12.3 Ack Callback Error Handling**

Callback errors are swallowed:

```js id="12sk24"
try { cb(data); } catch (_) {}
```

No local `error` event is emitted when an ack callback throws.

## **12.4 Ack Cleanup Limitation**

This module does not clear `_ackCallbacks` on disconnect.

Confirmed behavior:

* callbacks are deleted only when a matching `__ack__` packet arrives
* no timeout exists
* no disconnect cleanup clears pending ack callbacks
* no public method exists to inspect or clear pending acks

> Warning
> If a client disconnects before replying to server-sent ack events, pending callbacks remain in `_ackCallbacks` for the lifetime of the `EventSocket` object unless external code releases the socket object.

---

# **13. Reserved Event Lifecycle**

Reserved inbound and outbound events protect internal protocols.

## **13.1 Reserved Inbound Flow**

```txt id="hruf3d"
receive [event, data, ackId]
        │
        ▼
_reservedInbound.has(event)?
        │
        ▼
_onReserved(event, data, ack)
```

Implementation:

```js id="rk2zk5"
if (this._reservedInbound.has(event) && this._onReserved) {
  const ack = (ackId != null)
    ? (reply) => this._sendAck(ackId, reply)
    : null;

  try {
    this._onReserved(event, data, ack);
  } catch (_) {}

  return;
}
```

## **13.2 Reserved Outbound Flow**

```txt id="wo49yi"
socket.emit(event, data)
        │
        ▼
_reservedOutbound.has(event)?
        │
        ├── yes + !allow → throw
        └── no / allowed → _wireEmit()
```

Error:

```txt id="cmu77x"
Event "<event>" is reserved and cannot be emitted directly.
```

## **13.3 System Emit Flow**

```txt id="2e5r6w"
socket.systemEmit(event, data)
        │
        ▼
_wireEmit()
        │
        ▼
rawSend()
```

`systemEmit()` bypasses app-level reserved outbound blocking.

---

# **14. Room Membership Lifecycle**

Room membership is externalized to the `rooms` dependency.

## **14.1 Join**

```js id="551b3w"
join(room) {
  this.rooms.join(room, this);
  return this;
}
```

With the provided `RoomManager`, this creates a room set if missing and adds the socket. 

## **14.2 Leave**

```js id="86022e"
leave(room) {
  this.rooms.leave(room, this);
  return this;
}
```

With the provided `RoomManager`, leaving deletes the room when the set becomes empty. 

## **14.3 Leave All**

```js id="7a6wbc"
leaveAll() {
  this.rooms.leaveAll(this);
  return this;
}
```

With the provided `RoomManager`, this removes the socket from every room and deletes empty rooms. 

---

# **15. Disconnect Cleanup Lifecycle**

The close listener performs cleanup:

```js id="4e21xk"
this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});
```

## **15.1 Cleanup Order**

```txt id="e527l0"
conn emits "close"
        │
        ▼
try leaveAll()
        │
        ▼
super.emit("disconnect", code, reason)
```

## **15.2 What Is Cleaned Up**

| Resource                        | Cleaned by EventSocket? | How                                              |
| ------------------------------- | ----------------------: | ------------------------------------------------ |
| Room membership                 |                       ✅ | `leaveAll()` on core close.                      |
| Local `disconnect` notification |                       ✅ | `super.emit('disconnect', code, reason)`.        |
| Outbound buffer                 |                       ❌ | `_buffer` is not cleared in close handler.       |
| Paused inbound queue            |                       ❌ | `_pausedQueue` is not cleared in close handler.  |
| Ack callbacks                   |                       ❌ | `_ackCallbacks` is not cleared in close handler. |
| Connection listeners            |                       ❌ | No removal in this module.                       |
| Core TCP/socket resources       |                       ❌ | Owned by `conn`.                                 |
| Timers                          |          Not applicable | This module creates no timers.                   |

> Note
> Core connection cleanup is handled by `WebSocketConnection`, not by `EventSocket`.

---

# **16. Disconnect Event**

When the underlying connection emits `close`, `EventSocket` emits a local event:

```js id="l6u50c"
super.emit('disconnect', code, reason);
```

Application usage:

```js id="74v3qm"
socket.on('disconnect', (code, reason) => {
  console.log('socket closed:', code, reason);
});
```

Because this uses `super.emit()`, it is a local `EventEmitter` event, not a wire send.

---

# **17. Error Lifecycle**

The constructor forwards core errors:

```js id="aipf58"
this.conn.on('error', (err) => super.emit('error', err));
```

## **17.1 What It Does**

* receives `err` from `conn`
* emits local `error` on `EventSocket`

## **17.2 What It Does Not Do**

* does not call `disconnect()`
* does not call `leaveAll()`
* does not clear buffers
* does not clear ack callbacks
* does not transform or normalize the error

Application handler:

```js id="qhm6ea"
socket.on('error', (err) => {
  console.error('event socket error:', err);
});
```

> Warning
> As with Node `EventEmitter`, emitting `error` without an attached error listener may be significant in userland. Attach an `error` listener when using direct `EventSocket` instances.

---

# **18. Integration Lifecycle With `RealtimeIO`**

`RealtimeIO` constructs `EventSocket` in paused mode:

```js id="j5d2mb"
const socket = new EventSocket(coreConn, nsp.rooms, {
  paused: true,
  reservedInbound: this._reservedInbound,
  reservedOutbound: this._reservedOutbound,
  onReserved: (event, data, ack) =>
    this._dispatchReserved(nsp, socket, event, data, ack)
});
```

Then `RealtimeIO`:

1. attaches metadata
2. joins the socket’s direct room
3. registers a disconnect cleanup handler
4. runs middleware
5. adds the socket to `nsp.sockets`
6. resumes the socket
7. emits connection events

The shown engine code performs these steps outside `EventSocket`. 

## **18.1 RealtimeIO Cleanup Addition**

`RealtimeIO` adds its own disconnect handler:

```js id="8d4l8r"
socket.on('disconnect', () => {
  nsp.sockets.delete(socket.id);

  for (const p of this._plugins) {
    if (typeof p.onDisconnect === 'function') {
      try { p.onDisconnect({ nsp, socket }); } catch (_) {}
    }
  }
});
```

So namespace socket-map cleanup is handled by `RealtimeIO`, not by `EventSocket`. 

---

# **19. Lifecycle Timing Diagram**

```txt id="ml8nar"
HTTP upgrade accepted elsewhere
        │
        ▼
core WebSocketConnection created elsewhere
        │
        ▼
new EventSocket(coreConn, rooms, { paused: true })
        │
        ├── registers conn listeners
        ├── starts paused
        └── ready to buffer inbound packets
        │
        ▼
middleware / authorization runs elsewhere
        │
        ├── fail → socket.disconnect(1008, 'Unauthorized')
        │
        └── pass → socket.resume()
                    │
                    ▼
            buffered packets replay
                    │
                    ▼
            application connection handler runs
                    │
                    ▼
            runtime events / room broadcasts / acks
                    │
                    ▼
            conn close
                    │
                    ▼
            leaveAll()
                    │
                    ▼
            local disconnect event
```

---

# **20. Cleanup Responsibilities by Layer**

| Responsibility                            | EventSocket | Core Connection |  RealtimeIO |       RoomManager |
| ----------------------------------------- | ----------: | --------------: | ----------: | ----------------: |
| Parse WebSocket frames                    |           ❌ |               ✅ |           ❌ |                 ❌ |
| Emit decoded `message` payloads           |           ❌ |               ✅ |           ❌ |                 ❌ |
| Parse JSON event packets                  |           ✅ |               ❌ |           ❌ |                 ❌ |
| Buffer inbound during middleware          |           ✅ |               ❌ | Coordinates |                 ❌ |
| Run middleware                            |           ❌ |               ❌ |           ✅ |                 ❌ |
| Store namespace socket maps               |           ❌ |               ❌ |           ✅ |                 ❌ |
| Join/leave room storage                   |   Delegates |               ❌ | Coordinates |                 ✅ |
| Remove socket from rooms on close         |           ✅ |               ❌ |           ❌ | Performs mutation |
| Clear connection timers/listeners         |           ❌ |               ✅ |           ❌ |                 ❌ |
| Clear ack callbacks on disconnect         |           ❌ |               ❌ |           ❌ |                 ❌ |
| Clear outbound event buffer on disconnect |           ❌ |               ❌ |           ❌ |                 ❌ |

---

# **21. Operational Cleanup Guidance**

## **21.1 Always Listen for `disconnect`**

```js id="41uwbc"
socket.on('disconnect', (code, reason) => {
  console.log('disconnected:', code, reason);
});
```

Use this to clean application-level references to the socket.

## **21.2 Avoid Holding Dead Socket References**

Because `_ackCallbacks`, `_buffer`, and `_pausedQueue` are not explicitly cleared on disconnect, the safest operational pattern is to release references to disconnected sockets.

```js id="e5ry9o"
const active = new Map();

io.on('connection', (socket) => {
  active.set(socket.id, socket);

  socket.on('disconnect', () => {
    active.delete(socket.id);
  });
});
```

## **21.3 Keep Middleware Fast**

Long authorization windows increase `_pausedQueue` pressure.

```js id="5qf6d6"
const socket = new EventSocket(conn, rooms, {
  paused: true,
  maxPausedBuffer: 64
});
```

## **21.4 Treat Backpressure as a Signal**

If `emit()` or `rawSend()` returns `false`, the message was buffered or overflow protection was triggered.

```js id="6jh9x7"
const ok = socket.emit('update', payload);

if (ok === false) {
  // slow client or queue pressure
}
```

---

# **22. Lifecycle Anti-Patterns**

| Anti-Pattern                                          | Risk                                     | Safer Pattern                                                |
| ----------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------ |
| Holding disconnected sockets forever                  | Retains buffers and ack callbacks.       | Remove references on `disconnect`.                           |
| Using large `maxPausedBuffer` to hide slow middleware | Memory growth under inbound floods.      | Keep auth fast; use modest buffer caps.                      |
| Setting `maxBufferBytes` too high                     | Slow clients can retain too much memory. | Keep finite caps and monitor `false` sends.                  |
| Calling underscored methods directly                  | Couples app to internals.                | Use public methods.                                          |
| Using `socket.emit()` for local events                | Sends wire packets unexpectedly.         | Use `socket.on()` for inbound; let class use `super.emit()`. |
| Ignoring `error` events                               | Core errors may go unhandled.            | Register `socket.on('error', fn)`.                           |

---

# **23. Confirmed Cleanup Limitations**

The current module does **not** implement:

| Missing Cleanup Feature        | Impact                                                                  |
| ------------------------------ | ----------------------------------------------------------------------- |
| `dispose()` method             | No explicit way to remove constructor-registered listeners from `conn`. |
| Ack timeout                    | Ack callbacks may remain if client never replies.                       |
| Ack map clear on close         | `_ackCallbacks` is not cleared by `conn.close` listener.                |
| Outbound buffer clear on close | `_buffer` and `_bufferBytes` remain on object.                          |
| Paused queue clear on close    | `_pausedQueue` remains on object.                                       |
| Reserved set reset             | Reserved sets remain referenced.                                        |
| Error-to-disconnect policy     | Core `error` is re-emitted only.                                        |

These are not necessarily bugs; they define the current lifecycle boundary. The owning engine should release socket references when the connection ends.

---

# **24. Chapter 6 Key Takeaways**

* `EventSocket` lifecycle begins after a core WebSocket connection already exists.
* The constructor immediately registers `message`, `close`, `error`, and `drain` listeners.
* `pause()` buffers inbound packets; `resume()` replays them in stored order.
* Pause overflow closes with `1008 Middleware overflow`.
* Outbound backpressure uses `_buffer` and `_bufferBytes`.
* Backpressure overflow closes with `1013 Backpressure overflow`.
* Ack callbacks are removed only when matching `__ack__` packets arrive.
* `conn.close` cleanup removes the socket from rooms and emits local `disconnect`.
* The module does not expose `dispose()` and does not clear ack maps, paused queues, or outbound buffers on close.
* Higher layers such as `RealtimeIO` are responsible for namespace maps, middleware, plugin disconnect hooks, and releasing socket references.

---

Reply: “Begin Chapter 7” to continue.

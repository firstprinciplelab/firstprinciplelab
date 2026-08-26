# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 14 — Security & Safety Notes**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/skins/events/room-manager.js`, `src/ws/engine/RealtimeIO.js`, and the RawNode WebSocket documentation contract.    

# **1. Chapter Summary**

`EventSocket` is a server-side event-envelope wrapper. Its security model is intentionally narrow:

* it parses JSON event packets
* it blocks direct application emission of reserved outbound events
* it supports middleware pause buffering
* it enforces bounded inbound pause queues
* it enforces bounded outbound backpressure queues
* it cleans room membership on connection close

It does **not** authenticate clients, authorize events, validate payload schemas, sanitize data, verify origins, enforce WebSocket masking, negotiate compression, or protect against all forms of protocol misuse. Those responsibilities belong to adjacent RawNode WebSocket layers and application code.

---

# **2. Security Responsibility Boundary**

| Concern                                         | Implemented in `EventSocket`? | Correct Layer                 |
| ----------------------------------------------- | ----------------------------: | ----------------------------- |
| JSON packet parsing                             |                             ✅ | `EventSocket`                 |
| Basic packet shape check                        |                             ✅ | `EventSocket`                 |
| Reserved outbound blocking                      |                             ✅ | `EventSocket.emit()`          |
| Reserved inbound routing                        |             ✅ when configured | `EventSocket` + engine/plugin |
| Middleware pause buffering                      |                             ✅ | `EventSocket`                 |
| Pause-buffer overflow close                     |                             ✅ | `EventSocket`                 |
| Outbound buffer overflow close                  |                             ✅ | `EventSocket`                 |
| Room cleanup on close                           |                             ✅ | `EventSocket` + room manager  |
| HTTP Upgrade validation                         |                             ❌ | handshake/router/engine       |
| Origin allowlist / CSWSH mitigation             |                             ❌ | handshake/router/engine       |
| Authentication                                  |                             ❌ | middleware/application        |
| Authorization                                   |                             ❌ | middleware/application/plugin |
| Event payload schema validation                 |                             ❌ | application/plugin            |
| WebSocket frame masking enforcement             |                             ❌ | receiver/core                 |
| Payload-size enforcement at frame/message layer |                             ❌ | receiver/core                 |
| Compression safety policy                       |                             ❌ | handshake/core                |
| Distributed room trust                          |                             ❌ | adapter/application           |
| Browser reconnect safety                        |                             ❌ | browser client                |

---

# **3. JSON Packet Validation Limits**

`EventSocket._handlePacket(payload)` parses inbound payloads as JSON:

```js id="fxf9do"
packet = typeof payload === 'string'
  ? JSON.parse(payload)
  : JSON.parse(payload.toString());
```

Then it checks only:

```js id="ncuahf"
if (!Array.isArray(packet) || packet.length < 2) return;
```

## **3.1 What Is Validated**

| Check                        | Implemented? |
| ---------------------------- | -----------: |
| Payload is parseable JSON    |            ✅ |
| Parsed value is an array     |            ✅ |
| Array has at least two items |            ✅ |

## **3.2 What Is Not Validated**

| Check                          |                     Implemented? |
| ------------------------------ | -------------------------------: |
| `event` is a string            |                                ❌ |
| `data` matches expected schema |                                ❌ |
| `ackId` is a number            |                                ❌ |
| event name is allowed          | ❌ except reserved outbound check |
| payload size at this layer     |                                ❌ |
| payload contains safe values   |                                ❌ |
| payload is trusted             |                                ❌ |

> Warning
> `EventSocket` accepts structurally valid event packets and passes `data` to handlers as-is. Validate all client-provided payloads in application handlers, middleware, or reserved protocol handlers.

---

# **4. Recommended Payload Validation Pattern**

Because `EventSocket` does not validate event payload schemas, handlers should validate explicitly.

```js id="6ur0ic"
socket.on('profile:update', (data, respond) => {
  if (!data || typeof data !== 'object') {
    if (typeof respond === 'function') {
      respond({
        ok: false,
        code: 'BAD_PAYLOAD'
      });
    }
    return;
  }

  if (typeof data.name !== 'string' || data.name.length > 80) {
    if (typeof respond === 'function') {
      respond({
        ok: false,
        code: 'INVALID_NAME'
      });
    }
    return;
  }

  // Safe application logic after validation.
});
```

## **Why This Matters**

Without validation, client-controlled payloads can cause:

* unexpected handler behavior
* oversized application objects
* invalid room names
* malformed reserved protocol messages
* application-level authorization bypasses
* serialization failures in later broadcasts

---

# **5. Reserved Event Safety**

`EventSocket` supports reserved events through:

```js id="htbjj9"
reservedInbound
reservedOutbound
onReserved
allowReservedOutbound
systemEmit()
```

Reserved outbound events are blocked in application-level `emit()`:

```js id="p0b71k"
if (this._reservedOutbound.has(event) && !this._allowReservedOutbound) {
  throw new Error(`Event "${event}" is reserved and cannot be emitted directly.`);
}
```

## **5.1 What Reserved Events Protect**

Reserved events protect protocol channels from accidental direct application sends.

Example:

```js id="odcly3"
const socket = new EventSocket(conn, rooms, {
  reservedOutbound: new Set(['rtc:joined'])
});

socket.emit('rtc:joined', {});
```

Throws:

```txt id="ym4x57"
Event "rtc:joined" is reserved and cannot be emitted directly.
```

## **5.2 What Reserved Events Do Not Protect**

Reserved outbound checks do **not** apply to:

```js id="x4jezu"
socket.systemEmit(event, data)
socket.to(room).emit(event, data)
socket.rawSend(message)
```

> Warning
> Reserved outbound blocking protects direct `socket.emit(...)` only. Treat `systemEmit()`, `to(room).emit()`, and `rawSend()` as trusted-code paths.

---

# **6. Reserved Inbound Safety**

Reserved inbound handling runs only when both are true:

```js id="k6ybl4"
this._reservedInbound.has(event)
this._onReserved
```

If `_onReserved` is missing, the event can fall through to normal application handlers.

## **Safe Configuration**

```js id="4sfy9h"
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set(['system:join']),
  onReserved(event, data, ack) {
    // Validate and dispatch system event here.
  }
});
```

## **Unsafe / Incomplete Configuration**

```js id="j7i9aq"
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set(['system:join'])
  // Missing onReserved
});
```

In the incomplete configuration, `system:join` is not actually intercepted by the reserved branch.

---

# **7. Reserved Handler Error Safety**

Errors thrown by `onReserved` are swallowed:

```js id="ovml37"
try {
  this._onReserved(event, data, ack);
} catch (_) {}
```

This prevents handler exceptions from crashing the event socket, but it also hides failures.

## **Recommended Pattern**

```js id="vl1cii"
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set(['system:join']),

  onReserved(event, data, ack) {
    try {
      if (event !== 'system:join') return;

      if (!data || typeof data.room !== 'string') {
        if (ack) {
          ack({
            ok: false,
            code: 'BAD_PAYLOAD'
          });
        }
        return;
      }

      socket.join(data.room);

      if (ack) {
        ack({
          ok: true,
          room: data.room
        });
      }
    } catch {
      if (ack) {
        ack({
          ok: false,
          code: 'RESERVED_HANDLER_ERROR'
        });
      }
    }
  }
});
```

> Tip
> Reserved handlers should report their own operational failures because `EventSocket` does not emit an `error` event for swallowed `onReserved` exceptions.

---

# **8. Middleware Pause-Buffer Safety**

`EventSocket` can start paused:

```js id="s3qt0x"
new EventSocket(conn, rooms, {
  paused: true,
  maxPausedBuffer: 128
});
```

While paused, inbound packets are buffered:

```js id="109wo8"
this._pausedQueue.push(payload);
```

If the queue exceeds the cap:

```js id="ytg5m3"
this.disconnect(1008, 'Middleware overflow');
```

## **Security Purpose**

This protects the server from unbounded inbound buffering while asynchronous middleware or authorization runs.

## **Risk**

If middleware is slow, malicious clients can send many packets before authorization completes.

## **Recommended Pattern**

```js id="rw85q5"
const socket = new EventSocket(conn, rooms, {
  paused: true,
  maxPausedBuffer: 64
});

authorize(socket)
  .then(() => socket.resume())
  .catch(() => socket.disconnect(1008, 'Unauthorized'));
```

## **Safety Guidance**

| Setting            | Recommendation                             |
| ------------------ | ------------------------------------------ |
| `paused`           | Use for middleware/authorization gates.    |
| `maxPausedBuffer`  | Keep finite and modest.                    |
| authorization work | Keep fast; avoid long blocking operations. |
| failure behavior   | Close with a policy code such as `1008`.   |

---

# **9. Outbound Backpressure Safety**

`EventSocket` protects memory through `_maxBufferBytes`.

Default:

```js id="xo4f8p"
2 * 1024 * 1024
```

When outbound buffering exceeds the cap:

```js id="dbup6e"
this.disconnect(1013, 'Backpressure overflow');
```

## **Security Purpose**

This prevents slow clients from causing unbounded memory growth.

## **Risk**

High-volume sends to slow clients can accumulate queued messages.

## **Recommended Pattern**

```js id="x7drau"
const ok = socket.emit('event', payload);

if (ok === false) {
  // Stop optional sends, downsample, or mark this socket as pressured.
}
```

## **Safety Guidance**

| Traffic Type              | Recommended Behavior Under Pressure           |
| ------------------------- | --------------------------------------------- |
| typing indicators         | Drop                                          |
| cursor updates            | Drop or coalesce                              |
| metrics                   | Downsample                                    |
| chat messages             | Queue carefully or use application durability |
| protocol control messages | Consider closing or returning an error        |

---

# **10. Room Broadcast Safety**

`socket.to(room).emit(event, data)` serializes:

```js id="qlpwwm"
[event, data]
```

and delegates:

```js id="g3lbgi"
this.rooms.broadcast(room, msg, this);
```

With the provided `RoomManager`, each recipient receives:

```js id="w81jct"
socket.rawSend(message);
```

## **Security Considerations**

| Concern                    | Behavior                                                  |
| -------------------------- | --------------------------------------------------------- |
| Sender exclusion           | Sender is skipped when using `socket.to(room).emit(...)`. |
| Payload validation         | Not performed.                                            |
| Room name validation       | Not performed.                                            |
| Reserved outbound blocking | Not performed on room broadcast.                          |
| Per-recipient backpressure | Each recipient handles its own `rawSend()` buffer.        |
| Distributed trust          | Not applicable to local `RoomManager`.                    |

## **Recommended Room Name Pattern**

Normalize room names before joining or broadcasting:

```js id="x7h20l"
function normalizeRoomName(value) {
  if (typeof value !== 'string') return null;

  const room = value.trim();

  if (room.length === 0 || room.length > 128) return null;

  return room;
}

socket.on('room:join', (data, respond) => {
  const room = normalizeRoomName(data?.room);

  if (!room) {
    if (respond) {
      respond({
        ok: false,
        code: 'BAD_ROOM'
      });
    }
    return;
  }

  socket.join(room);

  if (respond) {
    respond({
      ok: true,
      room
    });
  }
});
```

---

# **11. Raw Send Safety**

`rawSend(message)` bypasses the event API.

```js id="tg1u7r"
socket.rawSend(message);
```

It sends:

* strings unchanged
* Buffers unchanged
* non-string/non-Buffer values through `JSON.stringify(...)`

## **Risks**

`rawSend()` bypasses:

* reserved outbound checks
* event packet shape consistency
* ack registration
* application-level event naming conventions

## **Recommended Usage**

Use `rawSend()` only from trusted lower-level code:

```js id="lp07s4"
const packet = JSON.stringify(['notice', { ok: true }]);

socket.rawSend(packet);
```

Avoid exposing `rawSend()` to untrusted plugin code unless the plugin is allowed to write arbitrary event payloads.

---

# **12. Ack System Safety**

`EventSocket` stores callbacks for server-initiated acknowledgements:

```js id="gm7xp6"
this._ackCallbacks.set(ackId, callback);
```

A callback is removed only when a matching `__ack__` packet arrives:

```js id="l1jy4a"
this._ackCallbacks.delete(ackId);
```

## **Risks**

| Risk                             | Reason                                                          |
| -------------------------------- | --------------------------------------------------------------- |
| Callback accumulation            | No ack timeout.                                                 |
| Retained socket memory           | Ack callbacks are not cleared on disconnect.                    |
| Silent callback errors           | Callback errors are swallowed.                                  |
| Ack ID mismatch                  | Ack ID type is not validated.                                   |
| Client/server ack shape mismatch | Uploaded browser client uses different ack slot interpretation. |

## **Recommended Pattern**

Use server-initiated ack callbacks sparingly:

```js id="niag7z"
socket.emit('client:confirm', {
  action: 'sync'
}, (reply) => {
  try {
    if (!reply || reply.ok !== true) return;

    // Confirmed.
  } catch {
    // Log locally.
  }
});
```

Release socket references on disconnect:

```js id="njdn2z"
socket.on('disconnect', () => {
  activeSockets.delete(socket.id);
});
```

---

# **13. Error Event Safety**

The constructor forwards core errors:

```js id="ex378b"
this.conn.on('error', (err) => super.emit('error', err));
```

## **Important Behavior**

`EventSocket` does not:

* close the socket on `error`
* clear buffers on `error`
* normalize the error
* convert the error to an ack reply

## **Recommended Pattern**

```js id="n74cgy"
socket.on('error', (err) => {
  console.error('[event-socket:error]', {
    socketId: socket.id,
    message: err?.message
  });
});
```

> Warning
> Attach an `error` listener when working directly with `EventSocket` instances.

---

# **14. Disconnect Cleanup Safety**

On core close:

```js id="ofh4t7"
this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});
```

## **What Is Cleaned**

| Resource                         |                  Cleaned? |
| -------------------------------- | ------------------------: |
| Room membership                  |        ✅ via `leaveAll()` |
| Local disconnect notification    |                         ✅ |
| Namespace socket map             | ❌ handled by `RealtimeIO` |
| Ack callback map                 |                         ❌ |
| Outbound buffer                  |                         ❌ |
| Paused inbound queue             |                         ❌ |
| Constructor-registered listeners |                         ❌ |

## **Recommended Pattern**

```js id="c4c7od"
const sockets = new Map();

function track(socket) {
  sockets.set(socket.id, socket);

  socket.on('disconnect', () => {
    sockets.delete(socket.id);
  });
}
```

The safest cleanup strategy is to release references to disconnected sockets so they can be garbage-collected.

---

# **15. Authentication and Authorization**

`EventSocket` does not authenticate or authorize clients.

Authentication should be performed before or during the higher-level connection flow.

With `RealtimeIO`, middleware is run before the socket is resumed and exposed as connected:

```js id="rywrbf"
for (const fn of chain) {
  await this._runMiddleware(fn, socket);
}

nsp.sockets.set(socket.id, socket);
socket.resume();
nsp._emitConnection(socket);
```

If middleware fails, `RealtimeIO` closes with:

```txt id="ntff6q"
1008 Unauthorized
```

## **Recommended Pattern**

```js id="32h7gd"
io.use(async (socket) => {
  const token = socket.handshake?.query?.token;

  if (!token || !isValidToken(token)) {
    throw new Error('Unauthorized');
  }

  socket.data.userId = getUserId(token);
});
```

> Note
> `socket.handshake` and `socket.data` are attached by `RealtimeIO`, not by `EventSocket` itself. 

---

# **16. Origin and CSWSH Protection**

`EventSocket` does not inspect HTTP headers or origins.

Cross-Site WebSocket Hijacking mitigation belongs to the handshake/router/engine layer through `allowedOrigins`, not to this module.

`EventSocket` receives an already-created core connection.

## **Security Boundary**

```txt id="kqg4g3"
HTTP request / Origin headers
        │
        ▼
Handshake / Router / RealtimeIO
        │
        ▼
WebSocketConnection
        │
        ▼
EventSocket
```

Do not rely on `EventSocket` to reject cross-origin WebSocket connections.

---

# **17. Compression Safety**

`EventSocket` does not negotiate or apply compression.

It sends data through:

```js id="ht9mch"
conn.send(message)
```

Compression behavior belongs to `WebSocketConnection` and handshake negotiation.

## **Implications**

| Compression Concern                     | EventSocket Behavior                              |
| --------------------------------------- | ------------------------------------------------- |
| Negotiates `permessage-deflate`         | ❌                                                 |
| Controls compression threshold          | ❌                                                 |
| Detects compression errors              | ❌                                                 |
| Handles inflated payload size           | ❌                                                 |
| Emits event packets after decompression | ✅ indirectly, because core emits decoded messages |

If compression risk matters, configure and audit the core connection/handshake layer.

---

# **18. Payload Size Safety**

`EventSocket` does not enforce payload size.

Lower layers may enforce frame/message limits, but at the event layer:

```js id="f8pxjt"
JSON.parse(payload)
```

will attempt to parse whatever decoded payload the core connection emits.

## **Recommended Pattern**

Validate payload size at application level when needed:

```js id="f1rymy"
socket.on('message:create', (data, respond) => {
  const text = String(data?.text || '');

  if (text.length > 2000) {
    if (respond) {
      respond({
        ok: false,
        code: 'MESSAGE_TOO_LONG'
      });
    }
    return;
  }

  // Continue.
});
```

---

# **19. Serialization Safety**

Outbound event APIs use `JSON.stringify(...)`.

```js id="lw8ct3"
JSON.stringify(packet)
```

This can throw for circular structures.

## **Unsafe Example**

```js id="ebondd"
const data = {};
data.self = data;

socket.emit('bad', data);
```

This throws before sending.

## **Safe Pattern**

```js id="fabidl"
function safeEmit(socket, event, data) {
  try {
    return socket.emit(event, data);
  } catch {
    return false;
  }
}
```

Better: ensure event payloads are plain JSON-serializable objects.

---

# **20. Event Name Safety**

`EventSocket._handlePacket()` does not verify that inbound `event` is a string.

The separate protocol helper `unpack(raw)` does validate `typeof parsed[0] === 'string'`, but `EventSocket` does not use it. 

## **Recommended Pattern**

Validate event names at application/engine boundaries when strictness is required.

```js id="arsoxd"
function isSafeEventName(event) {
  return typeof event === 'string'
    && event.length > 0
    && event.length <= 128;
}
```

For direct handlers, use known event names only:

```js id="vd2ugb"
socket.on('chat:message', handler);
```

---

# **21. Room Membership Safety**

Room membership is delegated to `rooms`.

With the provided `RoomManager`, membership is local-memory only:

```js id="y7ux8g"
this.rooms = new Map(); // room -> Set<EventSocket>
```

## **Risks**

| Risk                            | Cause                                      |
| ------------------------------- | ------------------------------------------ |
| Joining arbitrary rooms         | No validation in `EventSocket.join(room)`. |
| Broadcasting to arbitrary rooms | No validation in `to(room)`.               |
| Room-name collisions            | Application-controlled naming.             |
| Object room keys                | JavaScript `Map` allows non-string keys.   |
| Local-only assumptions          | Default `RoomManager` is not distributed.  |

## **Recommended Pattern**

Use namespaced string room names:

```js id="uoxhya"
socket.join(`user:${userId}`);
socket.join(`org:${orgId}`);
socket.join(`room:${roomId}`);
```

Avoid passing raw client-provided room names without validation.

---

# **22. Security Checklist**

| Area              | Checklist                                                                    |
| ----------------- | ---------------------------------------------------------------------------- |
| Inbound packets   | Validate event payloads in handlers.                                         |
| Event names       | Use known event names; validate dynamic event names if any.                  |
| Acks              | Use sparingly; avoid unlimited outstanding callbacks.                        |
| Reserved events   | Use `reservedInbound`, `reservedOutbound`, and `systemEmit()` intentionally. |
| Reserved handlers | Catch/report handler errors internally.                                      |
| Middleware        | Keep authorization fast; use `paused: true` with finite `maxPausedBuffer`.   |
| Backpressure      | Treat `false` send returns as pressure.                                      |
| Buffers           | Keep `maxBufferBytes` finite.                                                |
| Rooms             | Normalize and authorize room joins.                                          |
| Disconnect        | Remove socket references on `disconnect`.                                    |
| Raw sends         | Restrict `rawSend()` to trusted low-level code.                              |
| Serialization     | Use JSON-serializable payloads only.                                         |
| Origin checks     | Configure in handshake/router/engine layer, not here.                        |

---

# **23. Safe Event Handler Template**

```js id="v3jzxp"
socket.on('room:message', (data, respond) => {
  if (!data || typeof data !== 'object') {
    if (respond) {
      respond({
        ok: false,
        code: 'BAD_PAYLOAD'
      });
    }
    return;
  }

  const room = typeof data.room === 'string' ? data.room.trim() : '';
  const text = typeof data.text === 'string' ? data.text : '';

  if (room.length === 0 || room.length > 128) {
    if (respond) {
      respond({
        ok: false,
        code: 'BAD_ROOM'
      });
    }
    return;
  }

  if (text.length === 0 || text.length > 2000) {
    if (respond) {
      respond({
        ok: false,
        code: 'BAD_TEXT'
      });
    }
    return;
  }

  socket.to(room).emit('room:message', {
    room,
    from: socket.id,
    text
  });

  if (respond) {
    respond({
      ok: true
    });
  }
});
```

---

# **24. Chapter 14 Key Takeaways**

* `EventSocket` is not an authentication or authorization layer.
* It performs only minimal packet validation: JSON parse, array check, and length check.
* Payload schema validation belongs to application or plugin handlers.
* Reserved outbound checks protect direct `socket.emit(...)`, not `rawSend()` or `to(room).emit(...)`.
* Reserved inbound routing requires both `reservedInbound` and `onReserved`.
* `onReserved` errors and ack callback errors are swallowed.
* Pause buffering protects middleware gates with `1008 Middleware overflow`.
* Outbound buffering protects memory with `1013 Backpressure overflow`.
* Room names and room authorization must be controlled by application or engine code.
* `rawSend()` should be treated as a trusted low-level API.
* Release socket references on `disconnect` because ack maps and buffers are not explicitly cleared by this module.
* Origin checks, frame validation, payload-size limits, compression safety, and heartbeat behavior belong to adjacent WebSocket layers.

---

Reply: “Begin Chapter 15” to continue.

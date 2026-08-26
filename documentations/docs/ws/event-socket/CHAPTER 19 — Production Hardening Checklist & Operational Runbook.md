# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 19 — Production Hardening Checklist & Operational Runbook**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/skins/events/room-manager.js`, `src/ws/engine/RealtimeIO.js`, and `src/ws/client/RawSocketClient.js`.    

# **1. Chapter Summary**

This chapter converts the documented `EventSocket` behavior into a production operations checklist.

It focuses on:

* safe construction
* middleware gating
* payload validation
* room authorization
* reserved-event protection
* acknowledgement discipline
* backpressure response
* disconnect cleanup
* observability hooks
* compatibility checks before deployment

No new API is introduced. Every recommendation maps to source-proven behavior.

---

# **2. Production Readiness Checklist**

| Area                      | Required Action                                                                           | Why                                                        |
| ------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Connection dependency     | Ensure `conn.on`, `conn.send`, and `conn.close` exist.                                    | Constructor calls them directly.                           |
| Room dependency           | Ensure `rooms.join`, `rooms.leave`, `rooms.leaveAll`, and `rooms.broadcast` exist.        | Room APIs delegate directly.                               |
| Payload validation        | Validate `data` inside every handler.                                                     | `EventSocket` does not schema-validate payloads.           |
| Event names               | Use known event names or validate dynamic names.                                          | `_handlePacket()` does not require `event` to be a string. |
| Ack usage                 | Use callbacks only for required request/response flows.                                   | No ack timeout or disconnect cleanup exists.               |
| Reserved events           | Use `reservedInbound`, `reservedOutbound`, `onReserved`, and `systemEmit()` deliberately. | Reserved protection is opt-in and path-specific.           |
| Pause buffer              | Keep `maxPausedBuffer` finite.                                                            | Overflow closes with `1008 Middleware overflow`.           |
| Backpressure buffer       | Keep `maxBufferBytes` finite.                                                             | Overflow closes with `1013 Backpressure overflow`.         |
| Room names                | Normalize and authorize room names.                                                       | `join(room)` and `to(room)` pass room values directly.     |
| Disconnect cleanup        | Delete app-level socket references on `disconnect`.                                       | Ack maps and buffers are not cleared internally.           |
| Browser ack compatibility | Align `RawSocketClient` and `EventSocket` ack packet shape.                               | Uploaded client/server ack slot order differs.             |
| Raw sends                 | Restrict `rawSend()` to trusted internals.                                                | It bypasses event and reserved-event checks.               |

---

# **3. Safe Construction Runbook**

## **3.1 Direct Construction**

```js
import { EventSocket } from './src/ws/skins/events/socket.js';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

const socket = new EventSocket(conn, rooms, {
  id: 'socket:42',
  paused: true,
  maxPausedBuffer: 128,
  maxBufferBytes: 2 * 1024 * 1024
});
```

## **3.2 Required Dependency Shape**

Before constructing manually, verify the connection and room manager shape:

```js
function assertEventSocketDeps(conn, rooms) {
  if (!conn || typeof conn.on !== 'function') {
    throw new TypeError('EventSocket requires conn.on(event, listener)');
  }

  if (typeof conn.send !== 'function') {
    throw new TypeError('EventSocket requires conn.send(message)');
  }

  if (typeof conn.close !== 'function') {
    throw new TypeError('EventSocket requires conn.close(code, reason)');
  }

  for (const method of ['join', 'leave', 'leaveAll', 'broadcast']) {
    if (!rooms || typeof rooms[method] !== 'function') {
      throw new TypeError(`EventSocket requires rooms.${method}(...)`);
    }
  }
}
```

## **3.3 Why This Matters**

`EventSocket` does not validate dependency shape before using it. The constructor immediately registers listeners on `conn` and stores `rooms` for direct delegation. 

---

# **4. Middleware Authorization Runbook**

`EventSocket` supports middleware-style buffering through:

```js
paused: true
```

While paused, inbound packets are stored in `_pausedQueue`. If the queue exceeds `maxPausedBuffer`, the socket disconnects with:

```txt
1008 Middleware overflow
```

## **4.1 Safe Pattern**

```js
const socket = new EventSocket(conn, rooms, {
  paused: true,
  maxPausedBuffer: 64
});

try {
  await authorizeSocket(socket);
  socket.resume();
} catch {
  socket.disconnect(1008, 'Unauthorized');
}
```

## **4.2 Operational Rules**

| Rule                                                  | Reason                                           |
| ----------------------------------------------------- | ------------------------------------------------ |
| Keep authorization fast.                              | `resume()` replays queued packets synchronously. |
| Use a finite `maxPausedBuffer`.                       | Prevents unbounded inbound memory growth.        |
| Call `resume()` exactly after authorization succeeds. | Otherwise inbound events remain buffered.        |
| Disconnect failed authorization explicitly.           | `EventSocket` does not authenticate by itself.   |

`RealtimeIO` follows this pattern by creating sockets paused, running middleware, then calling `socket.resume()` after authorization passes. 

---

# **5. Handler Validation Runbook**

`EventSocket` validates only the outer JSON array shape.

A production handler should validate:

* payload type
* required fields
* string lengths
* room authorization
* event-specific permissions
* reply path

## **5.1 Template**

```js
socket.on('room:message', (data, respond) => {
  if (!data || typeof data !== 'object') {
    if (respond) respond({ ok: false, code: 'BAD_PAYLOAD' });
    return;
  }

  const room = typeof data.room === 'string' ? data.room.trim() : '';
  const text = typeof data.text === 'string' ? data.text : '';

  if (room.length === 0 || room.length > 128) {
    if (respond) respond({ ok: false, code: 'BAD_ROOM' });
    return;
  }

  if (text.length === 0 || text.length > 2000) {
    if (respond) respond({ ok: false, code: 'BAD_TEXT' });
    return;
  }

  socket.to(room).emit('room:message', {
    room,
    from: socket.id,
    text
  });

  if (respond) {
    respond({ ok: true });
  }
});
```

## **5.2 Why This Matters**

`EventSocket` passes `data` directly to handlers. It does not validate schema, authorization, room names, or payload size at the event layer. 

---

# **6. Room Authorization Runbook**

Room APIs are direct delegations:

```js
socket.join(room);
socket.leave(room);
socket.to(room).emit(event, data);
```

With the provided `RoomManager`, rooms are stored as:

```js
Map<room, Set<EventSocket>>
```

and broadcast uses each member socket’s `rawSend(message)`. 

## **6.1 Safe Join Pattern**

```js
function normalizeRoom(value) {
  if (typeof value !== 'string') return null;

  const room = value.trim();

  if (room.length === 0 || room.length > 128) return null;

  return room;
}

socket.on('room:join', (data, respond) => {
  const room = normalizeRoom(data?.room);

  if (!room) {
    if (respond) respond({ ok: false, code: 'BAD_ROOM' });
    return;
  }

  if (!canJoinRoom(socket, room)) {
    if (respond) respond({ ok: false, code: 'FORBIDDEN_ROOM' });
    return;
  }

  socket.join(room);

  if (respond) {
    respond({ ok: true, room });
  }
});
```

## **6.2 Broadcast Rules**

| Need                            | Pattern                                                     |
| ------------------------------- | ----------------------------------------------------------- |
| Send to others in room          | `socket.to(room).emit(event, data)`                         |
| Send to sender only             | `socket.emit(event, data)`                                  |
| Send to sender and others       | `socket.emit(...)` plus `socket.to(room).emit(...)`         |
| Need ack from one socket        | Direct `socket.emit(event, data, callback)`                 |
| Need ack from every room member | Not implemented by room broadcast; build higher-level logic |

---

# **7. Reserved Event Runbook**

Reserved events are useful for system/plugin protocols.

## **7.1 Safe Reserved Configuration**

```js
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set([
    'system:join'
  ]),

  reservedOutbound: new Set([
    'system:joined',
    'system:error'
  ]),

  onReserved(event, data, ack) {
    try {
      if (event !== 'system:join') {
        if (ack) {
          ack({
            ok: false,
            code: 'UNHANDLED_RESERVED_EVENT',
            event
          });
        }
        return;
      }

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

      socket.systemEmit('system:joined', {
        room: data.room
      });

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

## **7.2 Reserved Event Rules**

| Rule                                                      | Reason                                                     |
| --------------------------------------------------------- | ---------------------------------------------------------- |
| Always pair `reservedInbound` with `onReserved`.          | Inbound reserved events fall through without `onReserved`. |
| Use `systemEmit()` for reserved outbound events.          | App-level `emit()` throws for reserved outbound events.    |
| Do not expose `rawSend()` to untrusted code.              | It bypasses reserved checks.                               |
| Do not rely on `to(room).emit()` for reserved protection. | Room broadcast does not check `_reservedOutbound`.         |
| Catch/report inside `onReserved`.                         | Errors are swallowed by `EventSocket`.                     |

---

# **8. Acknowledgement Runbook**

## **8.1 Safe Server Reply to Client Ack Request**

```js
socket.on('profile:update', (data, respond) => {
  if (typeof respond !== 'function') {
    return;
  }

  if (!data || typeof data.name !== 'string') {
    respond({
      ok: false,
      code: 'BAD_PAYLOAD'
    });
    return;
  }

  respond({
    ok: true
  });
});
```

## **8.2 Safe Server-Initiated Ack**

```js
const ok = socket.emit('client:confirm', {
  action: 'reload'
}, (reply) => {
  try {
    if (!reply || reply.ok !== true) {
      return;
    }

    console.log('client confirmed reload');
  } catch {
    // Callback errors are swallowed by EventSocket if they escape.
    // Keep local handling explicit.
  }
});

if (ok === false) {
  // The packet was buffered or pressure was detected.
}
```

## **8.3 Ack Discipline**

| Rule                                       | Reason                                                 |
| ------------------------------------------ | ------------------------------------------------------ |
| Use acks only when a response is required. | No timeout or retry exists.                            |
| Avoid acks on high-frequency events.       | `_ackCallbacks` can grow.                              |
| Keep callback logic safe.                  | Callback errors are swallowed.                         |
| Align browser/server ack shape.            | Uploaded `RawSocketClient` differs from `EventSocket`. |
| Release sockets on disconnect.             | Pending callbacks are not cleared internally.          |

---

# **9. Backpressure Runbook**

Direct sends return boolean pressure status:

```js
const ok = socket.emit('event', payload);
```

| Return  | Meaning                                            |
| ------- | -------------------------------------------------- |
| `true`  | Sent without `EventSocket` buffering.              |
| `false` | Buffered, or overflow protection path was reached. |

## **9.1 Optional Event Pattern**

```js
function emitOptional(socket, event, data) {
  const ok = socket.emit(event, data);

  if (ok === false) {
    return {
      ok: false,
      reason: 'BACKPRESSURE'
    };
  }

  return {
    ok: true
  };
}
```

## **9.2 Critical Event Pattern**

```js
function emitCritical(socket, event, data) {
  const ok = socket.emit(event, data);

  if (ok === false) {
    // The module queued the message if it did not overflow.
    // Application can record this as a slow-client signal.
    return {
      ok: true,
      queued: true
    };
  }

  return {
    ok: true,
    queued: false
  };
}
```

## **9.3 Close Reason Interpretation**

| Close Reason                             | Layer           | Meaning                                                |
| ---------------------------------------- | --------------- | ------------------------------------------------------ |
| `Backpressure overflow`                  | `EventSocket`   | Event-level outbound buffer exceeded `maxBufferBytes`. |
| `Backpressure: outgoing buffer overflow` | Core connection | Core send queue exceeded its own cap.                  |

---

# **10. Disconnect Cleanup Runbook**

On core connection close, `EventSocket` attempts:

```js
this.leaveAll();
```

then emits:

```js
disconnect
```

It does not clear ack callbacks, outbound buffer, paused queue, or remove constructor-registered listeners.

## **10.1 Required Application Cleanup**

```js
const sockets = new Map();

function trackSocket(socket) {
  sockets.set(socket.id, socket);

  socket.on('disconnect', (code, reason) => {
    sockets.delete(socket.id);

    console.log('socket disconnected', {
      id: socket.id,
      code,
      reason
    });
  });
}
```

## **10.2 Cleanup Checklist**

| Cleanup                     | Where                                                                          |
| --------------------------- | ------------------------------------------------------------------------------ |
| Room membership             | Automatic via `leaveAll()` on close.                                           |
| Namespace socket map        | `RealtimeIO` handles this.                                                     |
| Application socket registry | Application must remove reference.                                             |
| Ack callbacks               | Released only when socket object is garbage-collected or matching ack arrives. |
| Outbound buffer             | Released when socket object is garbage-collected.                              |
| Paused queue                | Released when socket object is garbage-collected.                              |

---

# **11. Observability Runbook**

`EventSocket` does not emit dedicated observability events for malformed packets, buffering, flushes, or ack timeouts.

Use lightweight wrappers.

## **11.1 Send Measurement**

```js
function emitMeasured(socket, event, data) {
  const ok = socket.emit(event, data);

  if (ok === false) {
    console.log('[ws:event:pressure]', {
      socketId: socket.id,
      event
    });
  }

  return ok;
}
```

## **11.2 Disconnect Logging**

```js
socket.on('disconnect', (code, reason) => {
  console.log('[ws:event:disconnect]', {
    socketId: socket.id,
    code,
    reason
  });
});
```

## **11.3 Error Logging**

```js
socket.on('error', (err) => {
  console.log('[ws:event:error]', {
    socketId: socket.id,
    message: err?.message
  });
});
```

## **11.4 Room Measurement With Default RoomManager**

```js
function roomSnapshot(rooms, room) {
  return {
    room,
    size: rooms.size(room),
    members: rooms.members(room).map((socket) => socket.id)
  };
}
```

The `size()` and `members()` methods are provided by `RoomManager`, not by `EventSocket`. 

---

# **12. Browser Compatibility Runbook**

Before using the uploaded browser client with `EventSocket`, align acknowledgement shape.

`EventSocket` uses:

```json
["__ack__",payload,ackId]
```

The uploaded `RawSocketClient` handler expects the callback key in the second slot and callback payload in the third slot. 

## **12.1 Compatibility Test**

Test this server flow:

```js
socket.emit('client:confirm', {
  action: 'ping'
}, (reply) => {
  console.log('reply:', reply);
});
```

The browser should reply with:

```json
["__ack__",{"ok":true},1]
```

If the browser replies with:

```json
["__ack__",1,{"ok":true}]
```

then it follows the uploaded `RawSocketClient` shape, not the `EventSocket` shape.

---

# **13. Deployment Checklist**

Before deploying `EventSocket` directly or through higher layers, verify:

```txt
[ ] Core connection emits decoded "message" payloads.
[ ] Core connection exposes send(message) returning boolean.
[ ] Core connection exposes close(code, reason).
[ ] Room manager implements join/leave/leaveAll/broadcast.
[ ] Application validates event payloads.
[ ] Application normalizes room names.
[ ] Application authorizes room joins.
[ ] Reserved inbound events have onReserved.
[ ] Reserved outbound events use systemEmit() from trusted code.
[ ] maxPausedBuffer is finite.
[ ] maxBufferBytes is finite.
[ ] High-frequency optional events handle false send returns.
[ ] Disconnect handlers remove application socket references.
[ ] Browser/client ack shape matches EventSocket ack shape.
[ ] rawSend() is not exposed to untrusted userland.
```

---

# **14. Failure Response Runbook**

| Failure                        | Recommended Response                                                   |
| ------------------------------ | ---------------------------------------------------------------------- |
| Bad payload                    | Reply with `{ ok: false, code: 'BAD_PAYLOAD' }` when `respond` exists. |
| Unauthorized room              | Reply with `{ ok: false, code: 'FORBIDDEN_ROOM' }`.                    |
| Unknown reserved event         | Reply with `{ ok: false, code: 'UNHANDLED_RESERVED_EVENT' }`.          |
| Backpressure on optional event | Drop or coalesce future optional events.                               |
| Backpressure on critical event | Record slow-client signal; rely on buffer or close when overflowed.    |
| Middleware authorization fails | `socket.disconnect(1008, 'Unauthorized')`.                             |
| Middleware overflow            | Let module close with `1008 Middleware overflow`.                      |
| Buffer overflow                | Let module close with `1013 Backpressure overflow`.                    |
| Core error                     | Log through `socket.on('error', fn)`.                                  |
| Disconnect                     | Remove app-level references.                                           |

---

# **15. Source-Proven Non-Responsibilities**

Do not operationally depend on `EventSocket` for:

| Responsibility            | Correct Owner                     |
| ------------------------- | --------------------------------- |
| HTTP Upgrade validation   | handshake/router/engine           |
| Origin allowlist          | handshake/router/engine           |
| TLS termination           | external server/proxy             |
| Authentication            | middleware/application            |
| Authorization             | middleware/application            |
| Frame parsing             | core receiver/connection          |
| Compression               | handshake/core connection         |
| Heartbeats                | core connection                   |
| Browser reconnect         | browser client/application        |
| Distributed room presence | Redis/custom adapter              |
| WebRTC peer/session logic | WebRTC signaling hub              |
| STUN/TURN                 | STUN/TURN-specific modules        |
| Payload schema validation | application/plugin                |
| Ack timeouts              | higher-level protocol/application |

---

# **16. Recommended Production Defaults**

For direct usage:

```js
const socket = new EventSocket(conn, rooms, {
  paused: true,
  maxPausedBuffer: 128,
  maxBufferBytes: 2 * 1024 * 1024,
  reservedInbound: new Set(),
  reservedOutbound: new Set()
});
```

For application handlers:

```js
socket.on('error', handleSocketError);
socket.on('disconnect', cleanupSocketReference);
```

For system/plugin protocols:

```js
const socket = new EventSocket(conn, rooms, {
  paused: true,
  reservedInbound: systemInboundEvents,
  reservedOutbound: systemOutboundEvents,
  onReserved: dispatchReservedEvent
});
```

---

# **17. Chapter 19 Key Takeaways**

* Production `EventSocket` usage requires explicit validation around payloads, rooms, reserved events, and acknowledgements.
* Use `paused: true` with a finite `maxPausedBuffer` when middleware authorization is required.
* Use finite `maxBufferBytes` to protect memory from slow clients.
* Treat `false` send returns as a real pressure signal.
* Use `systemEmit()` for trusted reserved protocol events.
* Do not expose `rawSend()` to untrusted application paths.
* Room broadcast excludes the sender and does not support acknowledgements.
* Release socket references on `disconnect` because internal ack maps and buffers are not explicitly cleared.
* Align browser/client acknowledgement packet shape before relying on cross-side callbacks.
* `EventSocket` is a precise event-envelope layer; authentication, authorization, transport safety, and distributed behavior belong to adjacent layers.

---

Reply: “Begin Chapter 20” to continue.

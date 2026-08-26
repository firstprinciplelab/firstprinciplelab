# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 11 — Recipes**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/skins/events/room-manager.js`, `src/ws/engine/RealtimeIO.js`, and `src/ws/signaling/webrtc.js`.   

# **1. Chapter Summary**

This chapter provides practical `EventSocket` recipes using only APIs confirmed by the source code:

```js
socket.on(event, listener)
socket.emit(event, data, callback)
socket.systemEmit(event, data, callback)
socket.join(room)
socket.leave(room)
socket.leaveAll()
socket.to(room).emit(event, data)
socket.rawSend(message)
socket.pause()
socket.resume()
socket.disconnect(code, reason)
```

These recipes focus on the event-socket layer only. They assume the lower-level WebSocket upgrade and `WebSocketConnection` already exist.

---

# **2. Recipe 1 — Minimal Event Handler**

## **Scenario**

Handle a client-sent event packet:

```json
["chat:send",{"text":"hello"}]
```

and send a direct response to the same socket.

## **Code**

```js
socket.on('chat:send', (data) => {
  socket.emit('chat:received', {
    ok: true,
    text: data.text
  });
});
```

## **Explanation**

Inbound normal events are dispatched with:

```js
super.emit(event, data);
```

Direct outbound events use:

```js
socket.emit(event, data);
```

which sends a wire packet to the connected client.

## **Gotchas**

`socket.emit(...)` does **not** emit a local server-side event. `EventSocket` overrides `EventEmitter.emit()` for wire output.

## **Best Practice**

Use `socket.on(...)` for inbound events and `socket.emit(...)` for server-to-client responses.

---

# **3. Recipe 2 — Event With Acknowledgement**

## **Scenario**

The client sends an event with an ack ID:

```json
["message:create",{"text":"hello"},17]
```

The server handler should reply through the acknowledgement channel.

## **Code**

```js
socket.on('message:create', (data, respond) => {
  if (typeof respond !== 'function') {
    return;
  }

  if (!data || typeof data.text !== 'string') {
    respond({
      ok: false,
      code: 'BAD_PAYLOAD'
    });
    return;
  }

  respond({
    ok: true,
    message: {
      id: 'msg-1',
      text: data.text
    }
  });
});
```

## **Explanation**

When inbound packets include an ack ID, `EventSocket` passes a responder function to the local handler:

```js
super.emit(event, data, respond);
```

Calling `respond(reply)` sends:

```json
["__ack__",reply,17]
```

## **Gotchas**

The responder exists only when the inbound packet includes a third slot.

## **Best Practice**

Always guard:

```js
if (typeof respond === 'function')
```

before calling it.

---

# **4. Recipe 3 — Server Sends Event and Waits for Client Ack**

## **Scenario**

The server sends an event to the client and stores a callback until the client replies.

## **Code**

```js
const ok = socket.emit('client:confirm', {
  action: 'refresh'
}, (reply) => {
  if (!reply || reply.ok !== true) {
    return;
  }

  console.log('client confirmed refresh');
});

if (ok === false) {
  console.log('client is under backpressure or message was queued');
}
```

## **Explanation**

When the third argument is a function, `_wireEmit()` assigns an ack ID and stores the callback:

```js
this._ackCallbacks.set(ackId, callback);
```

The client must reply in the shape expected by `EventSocket`:

```json
["__ack__",{"ok":true},1]
```

## **Gotchas**

There is no timeout, retry, or disconnect cleanup for pending ack callbacks.

## **Best Practice**

Use server-initiated acknowledgements only when the reply matters. Avoid creating unlimited outstanding callbacks.

---

# **5. Recipe 4 — Join a Room and Broadcast to Other Members**

## **Scenario**

A socket joins a room, then sends messages to everyone else in that room.

## **Code**

```js
socket.on('room:join', (data, respond) => {
  const room = String(data?.room || 'lobby');

  socket.join(room);

  socket.to(room).emit('room:user-joined', {
    room,
    id: socket.id
  });

  if (typeof respond === 'function') {
    respond({
      ok: true,
      room
    });
  }
});

socket.on('chat:send', (data, respond) => {
  const room = String(data?.room || 'lobby');
  const text = String(data?.text || '');

  socket.to(room).emit('chat:message', {
    room,
    from: socket.id,
    text
  });

  if (typeof respond === 'function') {
    respond({
      ok: true
    });
  }
});
```

## **Explanation**

`socket.join(room)` delegates to:

```js
rooms.join(room, socket)
```

`socket.to(room).emit(event, data)` sends:

```json
[event,data]
```

to room members except the sender. The provided `RoomManager` skips the sender when `senderSocket` is passed. 

## **Gotchas**

Room broadcasts do not support acknowledgement callbacks.

## **Best Practice**

Use room broadcasts for fanout notifications and direct `socket.emit(..., callback)` for ack-sensitive flows.

---

# **6. Recipe 5 — Broadcast Including Sender**

## **Scenario**

`socket.to(room).emit(...)` excludes the sender, but a chat application may need the sender to receive the same event as everyone else.

## **Code**

```js
function emitToRoomIncludingSender(socket, room, event, data) {
  const selfOk = socket.emit(event, data);

  socket.to(room).emit(event, data);

  return selfOk;
}

socket.on('chat:send', (data, respond) => {
  const room = String(data?.room || 'lobby');

  const ok = emitToRoomIncludingSender(socket, room, 'chat:message', {
    room,
    from: socket.id,
    text: String(data?.text || '')
  });

  if (typeof respond === 'function') {
    respond({
      ok: true,
      senderQueued: ok === false
    });
  }
});
```

## **Explanation**

This sends once directly to the sender and once to everyone else in the room.

Sender packet shape:

```json
["chat:message",data,null]
```

Room packet shape:

```json
["chat:message",data]
```

## **Gotchas**

The sender receives a three-slot packet because direct `socket.emit()` always includes the ack slot, using `null` when no callback exists.

## **Best Practice**

Use a helper when sender-included broadcasts are common, so the behavior remains consistent.

---

# **7. Recipe 6 — Middleware-Style Pause and Resume**

## **Scenario**

A higher-level layer wants to create the socket immediately but buffer inbound packets until authorization completes.

## **Code**

```js
const socket = new EventSocket(conn, rooms, {
  paused: true,
  maxPausedBuffer: 64
});

async function authorizeAndStart(socket) {
  try {
    await authorizeSocket(socket);

    socket.resume();
  } catch {
    socket.disconnect(1008, 'Unauthorized');
  }
}

authorizeAndStart(socket);
```

## **Explanation**

While paused, `_handlePacket(payload)` pushes inbound payloads into `_pausedQueue`.

When `resume()` is called:

```js
const queue = this._pausedQueue;
this._pausedQueue = [];

for (const raw of queue) this._handlePacket(raw);
```

`RealtimeIO` uses this same pattern for middleware authorization: it creates `EventSocket` with `paused: true`, runs middleware, then calls `socket.resume()` after authorization passes. 

## **Gotchas**

If the queue grows beyond `maxPausedBuffer`, the socket disconnects with:

```txt
1008 Middleware overflow
```

## **Best Practice**

Keep middleware fast and use a finite `maxPausedBuffer`.

---

# **8. Recipe 7 — Reserved Inbound System Event**

## **Scenario**

A plugin or engine layer needs to intercept protocol events before normal app handlers receive them.

## **Code**

```js
const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set(['system:ping']),
  reservedOutbound: new Set(['system:pong']),

  onReserved(event, data, ack) {
    if (event !== 'system:ping') {
      if (ack) {
        ack({
          ok: false,
          code: 'UNHANDLED_RESERVED_EVENT',
          event
        });
      }
      return;
    }

    socket.systemEmit('system:pong', {
      now: Date.now()
    });

    if (ack) {
      ack({
        ok: true
      });
    }
  }
});
```

## **Explanation**

Inbound `system:ping` packets are routed to `onReserved(event, data, ack)` and do not reach normal `socket.on('system:ping', ...)` handlers when `onReserved` exists.

`systemEmit()` is used for the reserved outbound event.

## **Gotchas**

Errors thrown inside `onReserved` are swallowed by `EventSocket`.

## **Best Practice**

Handle and report plugin errors inside `onReserved`.

---

# **9. Recipe 8 — Block Application Emission of Reserved Events**

## **Scenario**

Application code should not be able to directly emit protocol-controlled events.

## **Code**

```js
const socket = new EventSocket(conn, rooms, {
  reservedOutbound: new Set([
    'rtc:joined',
    'rtc:peers',
    'rtc:error'
  ])
});

function appHandler() {
  socket.emit('rtc:joined', {
    ok: true
  });
}
```

This throws:

```txt
Event "rtc:joined" is reserved and cannot be emitted directly.
```

Trusted system/plugin code should use:

```js
socket.systemEmit('rtc:joined', {
  ok: true
});
```

## **Explanation**

`emit()` checks `_reservedOutbound`.

`systemEmit()` bypasses that app-level reserved check by calling `_wireEmit()` directly.

## **Gotchas**

Reserved blocking is not enforced for `rawSend()` or `socket.to(room).emit(...)`.

## **Best Practice**

Keep reserved protocol sends inside trusted engine/plugin code.

---

# **10. Recipe 9 — Backpressure-Aware Direct Send**

## **Scenario**

A high-frequency event should detect when the client is under pressure.

## **Code**

```js
function sendMetric(socket, metric) {
  const ok = socket.emit('metric:update', {
    name: metric.name,
    value: metric.value,
    at: Date.now()
  });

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

## **Explanation**

`emit()` returns the boolean from `rawSend()`.

If the lower-level connection returns `false`, `EventSocket` enqueues the message and returns `false`.

If the internal outbound buffer exceeds `maxBufferBytes`, it disconnects with:

```txt
1013 Backpressure overflow
```

## **Gotchas**

A `false` return does not necessarily mean the packet was dropped. It may have been queued.

## **Best Practice**

For optional high-frequency traffic, slow down or skip future optional sends after `false`.

---

# **11. Recipe 10 — Backpressure-Aware Room Broadcast**

## **Scenario**

The default `socket.to(room).emit(...)` does not report aggregate send pressure. A custom broadcast helper can inspect members when using the default `RoomManager`.

## **Code**

```js
function broadcastWithPressureReport(rooms, room, event, data, sender = null) {
  const msg = JSON.stringify([event, data]);
  const members = rooms.members(room);

  let attempted = 0;
  let pressured = 0;

  for (const member of members) {
    if (sender && member === sender) continue;

    attempted++;

    const ok = member.rawSend(msg);

    if (ok === false) {
      pressured++;
    }
  }

  return {
    attempted,
    pressured
  };
}

const result = broadcastWithPressureReport(
  rooms,
  'lobby',
  'chat:message',
  {
    from: socket.id,
    text: 'hello'
  },
  socket
);

console.log(result);
```

## **Explanation**

The provided `RoomManager` exposes:

```js
members(room)
```

which returns an array of sockets in the room. 

Each recipient’s `rawSend()` returns a boolean.

## **Gotchas**

This helper depends on the default `RoomManager` API. A custom room adapter may not expose `members(room)`.

## **Best Practice**

Use this pattern in engine-level code when observability matters. Use `socket.to(room).emit(...)` for simple broadcasts.

---

# **12. Recipe 11 — Disconnect Cleanup for Application Socket Registry**

## **Scenario**

Application code stores sockets in a map and must release them on disconnect.

## **Code**

```js
const activeSockets = new Map();

function registerSocket(socket) {
  activeSockets.set(socket.id, socket);

  socket.on('disconnect', (code, reason) => {
    activeSockets.delete(socket.id);

    console.log('socket disconnected', {
      id: socket.id,
      code,
      reason
    });
  });
}
```

## **Explanation**

When the core connection emits `close`, `EventSocket` attempts `leaveAll()` and then emits local `disconnect`.

```js
super.emit('disconnect', code, reason);
```

## **Gotchas**

`EventSocket` does not clear `_ackCallbacks`, `_buffer`, or `_pausedQueue` during disconnect cleanup.

## **Best Practice**

Release socket references on `disconnect` so the entire object can be garbage-collected.

---

# **13. Recipe 12 — Unit Test With a Fake Connection**

## **Scenario**

Test `EventSocket` without opening a real WebSocket connection.

## **Code**

```js
import { EventEmitter } from 'node:events';
import { EventSocket } from './src/ws/skins/events/socket.js';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

class FakeConnection extends EventEmitter {
  constructor() {
    super();
    this.sent = [];
    this.closed = null;
  }

  send(message) {
    this.sent.push(message);
    return true;
  }

  close(code = 1000, reason = '') {
    this.closed = { code, reason };
    this.emit('close', code, reason);
  }
}

const conn = new FakeConnection();
const rooms = new RoomManager();

const socket = new EventSocket(conn, rooms, {
  id: 'test-socket'
});

socket.on('hello', (data, respond) => {
  if (respond) {
    respond({
      ok: true,
      echo: data
    });
  }
});

conn.emit('message', JSON.stringify(['hello', { value: 1 }, 7]));

console.log(conn.sent);
// ['["__ack__",{"ok":true,"echo":{"value":1}},7]']
```

## **Explanation**

`EventSocket` only needs a connection-like object with:

```js
conn.on(...)
conn.send(...)
conn.close(...)
```

## **Gotchas**

A fake connection does not test frame parsing, masking, compression, heartbeat, or TCP behavior.

## **Best Practice**

Use fake connections for event-protocol tests, and test `WebSocketConnection` separately for frame-level behavior.

---

# **14. Recipe 13 — WebRTC-Style Reserved Event Boundary**

## **Scenario**

A plugin reserves `rtc:*` events and handles them through reserved dispatch rather than normal application handlers.

## **Code**

```js
const RTC_EVENTS = {
  JOIN: 'rtc:join',
  JOINED: 'rtc:joined',
  PEERS: 'rtc:peers',
  ERROR: 'rtc:error'
};

const socket = new EventSocket(conn, rooms, {
  reservedInbound: new Set([
    RTC_EVENTS.JOIN
  ]),

  reservedOutbound: new Set([
    RTC_EVENTS.JOINED,
    RTC_EVENTS.PEERS,
    RTC_EVENTS.ERROR
  ]),

  onReserved(event, data, ack) {
    if (event !== RTC_EVENTS.JOIN) {
      if (ack) {
        ack({
          ok: false,
          code: 'UNHANDLED_RESERVED_EVENT',
          event
        });
      }
      return;
    }

    const room = data?.room;

    if (!room || typeof room !== 'string') {
      if (ack) {
        ack({
          ok: false,
          code: 'BAD_JOIN',
          message: 'room is required'
        });
      }
      return;
    }

    socket.join(`__rtc__:${room}`);

    const joinedPayload = {
      ok: true,
      room,
      peerId: socket.id,
      peers: []
    };

    if (ack) ack(joinedPayload);

    socket.systemEmit(RTC_EVENTS.JOINED, joinedPayload);
    socket.systemEmit(RTC_EVENTS.PEERS, {
      room,
      peers: []
    });
  }
});
```

## **Explanation**

This mirrors the reserved-event style used by the WebRTC signaling plugin, where `RTC_EVENTS` are reserved through `RealtimeIO` and plugin logic handles `rtc:join`, `rtc:leave`, and signaling events.

## **Gotchas**

This recipe is not a full WebRTC signaling hub. It only demonstrates the `EventSocket` reserved-event boundary.

## **Best Practice**

Use `WebRTCSignalingHub` for the actual RTC protocol layer. Use manual reserved-event plumbing only for custom protocol extensions.

---

# **15. Recipe 14 — Safe Raw Send for Pre-Encoded Packets**

## **Scenario**

Engine-level code already has a valid packet string and wants to send it without `emit()` packet construction.

## **Code**

```js
function sendPreEncoded(socket, event, data) {
  const packet = JSON.stringify([event, data]);

  return socket.rawSend(packet);
}

const ok = sendPreEncoded(socket, 'notice', {
  ok: true
});
```

## **Explanation**

`rawSend(message)` sends strings and Buffers unchanged. It only JSON-stringifies non-string, non-Buffer values.

## **Gotchas**

`rawSend()` bypasses reserved-event checks.

## **Best Practice**

Use `rawSend()` from trusted engine/adapter code. Use `emit()` or `systemEmit()` for normal event sends.

---

# **16. Recipe 15 — Leave All Rooms Explicitly Before Disconnect**

## **Scenario**

Application logic wants to remove a socket from all rooms before initiating a close.

## **Code**

```js
function disconnectCleanly(socket, code = 1000, reason = '') {
  try {
    socket.leaveAll();
  } finally {
    socket.disconnect(code, reason);
  }
}

disconnectCleanly(socket, 1000, 'Normal closure');
```

## **Explanation**

`EventSocket` already attempts `leaveAll()` when the core connection emits `close`.

This recipe performs the removal before calling `disconnect()`.

## **Gotchas**

If the underlying connection does not emit `close` after `disconnect()`, local `disconnect` listeners depend on the core connection behavior.

## **Best Practice**

Let the owning engine manage socket lifecycle, but explicit `leaveAll()` is safe when performing controlled shutdown logic.

---

# **17. Recipe Selection Matrix**

| Need                           | Use                                              |
| ------------------------------ | ------------------------------------------------ |
| Handle client event            | `socket.on(event, fn)`                           |
| Send direct event              | `socket.emit(event, data)`                       |
| Send direct event with ack     | `socket.emit(event, data, callback)`             |
| Reply to client ack request    | `respond(reply)`                                 |
| Join a room                    | `socket.join(room)`                              |
| Broadcast to others in room    | `socket.to(room).emit(event, data)`              |
| Broadcast including sender     | `socket.emit(...)` + `socket.to(...).emit(...)`  |
| Protect system inbound event   | `reservedInbound` + `onReserved`                 |
| Protect system outbound event  | `reservedOutbound` + `systemEmit()`              |
| Buffer during authorization    | `paused: true` + `resume()`                      |
| Detect backpressure            | Check boolean return from `emit()` / `rawSend()` |
| Release application references | Listen for `disconnect`                          |

---

# **18. Recipe Safety Checklist**

Before using these patterns in production:

| Check                                  | Reason                                                  |
| -------------------------------------- | ------------------------------------------------------- |
| Validate inbound `data` manually       | `EventSocket` does not schema-validate payloads.        |
| Guard `respond` before calling         | It exists only when the inbound packet includes ack ID. |
| Use string room names                  | `EventSocket` does not normalize room names.            |
| Avoid circular payloads                | `JSON.stringify(...)` will throw.                       |
| Watch `false` return values            | They indicate buffering or pressure.                    |
| Keep `maxPausedBuffer` finite          | Prevents inbound flood during middleware pause.         |
| Keep `maxBufferBytes` finite           | Prevents unbounded slow-client memory growth.           |
| Use `systemEmit()` for reserved events | Avoids reserved outbound errors.                        |
| Release sockets on `disconnect`        | Ack maps and buffers are not explicitly cleared.        |

---

# **19. Chapter 11 Key Takeaways**

* `EventSocket` recipes should stay at the event-protocol layer.
* Use `socket.on(...)` for inbound packets and `socket.emit(...)` for direct outbound packets.
* Use `respond(reply)` for client-sent events with ack IDs.
* Use `join()`, `leave()`, `leaveAll()`, and `to(room).emit(...)` for local room workflows.
* Use `paused: true` and `resume()` for middleware-style authorization buffering.
* Use `reservedInbound`, `reservedOutbound`, `onReserved`, and `systemEmit()` for system/plugin protocols.
* Use return values from `emit()` and `rawSend()` to detect pressure.
* Use `disconnect` listeners to remove application references to sockets.
* `rawSend()` is powerful but bypasses reserved-event checks; reserve it for trusted low-level code.

---

Reply: “Begin Chapter 12” to continue.

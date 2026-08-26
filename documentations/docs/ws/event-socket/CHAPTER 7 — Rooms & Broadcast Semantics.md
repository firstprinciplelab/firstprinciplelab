# **RawNode WebSocket — src/ws/skins/events/socket.js Documentation**

## **CHAPTER 7 — Rooms & Broadcast Semantics**

## *(Production-Grade, Enterprise-Level Documentation)*

> Source basis: `src/ws/skins/events/socket.js`, `src/ws/skins/events/room-manager.js`, and `src/ws/engine/RealtimeIO.js`.   

# **1. Chapter Summary**

`EventSocket` does not store room membership internally. It delegates room operations to the supplied `rooms` dependency. With the provided `RoomManager`, rooms are local in-memory sets of sockets, and broadcasting sends a raw JSON event packet to each socket in the target room.

The `EventSocket` room API consists of:

```js
socket.join(room)
socket.leave(room)
socket.leaveAll()
socket.to(room).emit(event, data)
```

Room broadcasting is intentionally simple:

* packets are JSON arrays
* sender is excluded by `socket.to(room).emit(...)`
* acknowledgement callbacks are not supported on room broadcasts
* delivery uses each recipient socket’s `rawSend(...)`
* backpressure handling happens per recipient socket
* distributed room presence is not implemented by `EventSocket` or `RoomManager`

---

# **2. Room Responsibility Boundary**

`EventSocket` is a room **participant**, not the room store.

```txt
EventSocket
  │
  ├── join(room)       ─────► rooms.join(room, socket)
  ├── leave(room)      ─────► rooms.leave(room, socket)
  ├── leaveAll()       ─────► rooms.leaveAll(socket)
  └── to(room).emit()  ─────► rooms.broadcast(room, msg, senderSocket)
```

The room manager owns:

* room maps
* room membership sets
* sender exclusion
* broadcast iteration
* deleting empty rooms

`EventSocket` owns:

* socket identity
* raw sending
* event-packet encoding for `to(room).emit(...)`
* cleanup trigger on connection close

---

# **3. Required Room Manager Shape**

`EventSocket` requires a `rooms` object with these methods:

| Method                                         | Called By                             | Required Behavior                                              |
| ---------------------------------------------- | ------------------------------------- | -------------------------------------------------------------- |
| `rooms.join(room, socket)`                     | `socket.join(room)`                   | Add socket to room.                                            |
| `rooms.leave(room, socket)`                    | `socket.leave(room)`                  | Remove socket from room.                                       |
| `rooms.leaveAll(socket)`                       | `socket.leaveAll()` and close cleanup | Remove socket from every room.                                 |
| `rooms.broadcast(room, message, senderSocket)` | `socket.to(room).emit(...)`           | Send raw message to room members, optionally excluding sender. |

The default local `RoomManager` implements this shape with:

```js
this.rooms = new Map(); // room -> Set<EventSocket>
```

---

# **4. Room Storage Model**

With the provided `RoomManager`, room state is stored as:

```txt
Map {
  "lobby" => Set { socketA, socketB, socketC },
  "admin" => Set { socketA },
  "user:42" => Set { socketA }
}
```

Each room maps to a `Set` of sockets.

This has several practical consequences:

| Behavior                        | Result                                                |
| ------------------------------- | ----------------------------------------------------- |
| Joining same room twice         | No duplicate membership because `Set` deduplicates.   |
| Leaving non-existent room       | No effect.                                            |
| Leaving a room with last member | Room key is deleted.                                  |
| Broadcasting to missing room    | No effect.                                            |
| Room names                      | Passed through as-is. No validation in `EventSocket`. |

---

# **5. `join(room)` Semantics**

## **Signature**

```js
socket.join(room)
```

## **Implementation**

```js
join(room) {
  this.rooms.join(room, this);
  return this;
}
```

## **Behavior**

`join(room)` delegates directly to the room manager.

With the provided `RoomManager`:

```js
join(room, socket) {
  if (!this.rooms.has(room)) this.rooms.set(room, new Set());
  this.rooms.get(room).add(socket);
}
```

## **Returns**

```js
this
```

## **Side Effects**

* Mutates room manager state.
* Creates room if missing.
* Adds current socket to the room set.

## **Example**

```js
socket.join('lobby');
```

## **Chainable Example**

```js
socket
  .join('lobby')
  .join(`user:${socket.id}`);
```

> Note
> `EventSocket.join(room)` does not validate `room`. For predictable behavior, use stable string room names.

---

# **6. `leave(room)` Semantics**

## **Signature**

```js
socket.leave(room)
```

## **Implementation**

```js
leave(room) {
  this.rooms.leave(room, this);
  return this;
}
```

## **Behavior**

`leave(room)` delegates directly to the room manager.

With the provided `RoomManager`:

```js
leave(room, socket) {
  if (!this.rooms.has(room)) return;

  const set = this.rooms.get(room);
  set.delete(socket);

  if (set.size === 0) this.rooms.delete(room);
}
```

## **Returns**

```js
this
```

## **Side Effects**

* Mutates room manager state.
* Removes current socket from the room.
* Deletes the room when empty.

## **Example**

```js
socket.leave('lobby');
```

---

# **7. `leaveAll()` Semantics**

## **Signature**

```js
socket.leaveAll()
```

## **Implementation**

```js
leaveAll() {
  this.rooms.leaveAll(this);
  return this;
}
```

## **Behavior**

`leaveAll()` delegates directly to the room manager.

With the provided `RoomManager`, it iterates every room and removes the socket wherever present:

```js
leaveAll(socket) {
  for (const [room, set] of this.rooms) {
    if (set.has(socket)) {
      set.delete(socket);
      if (set.size === 0) this.rooms.delete(room);
    }
  }
}
```

## **Returns**

```js
this
```

## **Side Effects**

* Removes current socket from every room.
* Deletes rooms that become empty.

## **Automatic Close Cleanup**

`EventSocket` calls `leaveAll()` when the core connection emits `close`:

```js
this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});
```

This means room membership cleanup happens before the local `disconnect` event is emitted.

---

# **8. `to(room)` Semantics**

## **Signature**

```js
socket.to(room)
```

## **Returns**

```js
{
  emit(event, data) { ... }
}
```

## **Implementation**

```js
to(room) {
  return {
    emit: (event, data) => {
      const msg = JSON.stringify([event, data]);
      this.rooms.broadcast(room, msg, this);
    }
  };
}
```

`to(room)` itself does not broadcast. It returns a small room-target object. Calling `.emit(event, data)` on that object performs the broadcast.

---

# **9. Room Broadcast Packet Shape**

`socket.to(room).emit(event, data)` serializes:

```js
[event, data]
```

Example:

```js
socket.to('lobby').emit('chat', {
  from: socket.id,
  text: 'hello'
});
```

Wire payload:

```json
["chat",{"from":"socket-id","text":"hello"}]
```

This differs from direct `socket.emit(...)`, which uses:

```js
[event, data, ackId]
```

with `ackId` set to `null` when no callback exists.

---

# **10. Sender Exclusion**

`EventSocket.to(room).emit(...)` passes the current socket as the sender:

```js
this.rooms.broadcast(room, msg, this);
```

The provided `RoomManager.broadcast(...)` skips the sender:

```js
for (const socket of set) {
  if (senderSocket && socket === senderSocket) continue;
  socket.rawSend(message);
}
```

So this:

```js
socket.to('lobby').emit('chat', data);
```

means:

```txt
Send to everyone in "lobby" except socket.
```

It does **not** mean:

```txt
Send to socket itself.
```

> Note
> This matches the common “broadcast to others in the room” behavior.

---

# **11. Broadcast Delivery Path**

Full delivery path:

```txt
socket.to("lobby").emit("chat", data)
        │
        ▼
JSON.stringify(["chat", data])
        │
        ▼
rooms.broadcast("lobby", msg, senderSocket = socket)
        │
        ▼
for each room member except sender
        │
        ▼
recipient.rawSend(msg)
        │
        ▼
recipient.conn.send(msg)
        │
        ├── true  → sent
        └── false → recipient buffers message
```

The sending socket does not directly write to recipient connections. It delegates the broadcast to the room manager, and each recipient socket sends via its own `rawSend()` method.

---

# **12. Broadcast Return Value**

`to(room).emit(event, data)` does not explicitly return anything.

```js
socket.to('lobby').emit('chat', {});
```

Return value:

```js
undefined
```

It does not return:

* delivery count
* boolean send status
* list of failed sockets
* acknowledgement result
* promise

---

# **13. Broadcast Acknowledgements**

Room broadcasts do not support acknowledgement callbacks.

This is supported:

```js
socket.emit('profile:get', data, callback);
```

This is not supported by the current `to(room)` return object:

```js
socket.to('lobby').emit('profile:get', data, callback);
```

The returned `emit` function accepts only:

```js
(event, data)
```

and serializes only:

```js
[event, data]
```

> Warning
> If a third callback argument is passed to `socket.to(room).emit(...)`, it is ignored by the function signature and never becomes an ack callback.

---

# **14. Broadcast Reserved Events**

`socket.to(room).emit(...)` does **not** check `_reservedOutbound`.

Direct application emit checks reserved outbound events:

```js
socket.emit(event, data);
```

Room broadcast does not:

```js
socket.to(room).emit(event, data);
```

The broadcast path goes directly to:

```js
JSON.stringify([event, data])
rooms.broadcast(room, msg, this)
```

## **Implication**

Reserved outbound protection is enforced for:

```js
socket.emit(...)
```

but not for:

```js
socket.to(room).emit(...)
socket.rawSend(...)
```

> Warning
> Treat room broadcast of reserved protocol events as a trusted internal operation. Application code should avoid broadcasting system-reserved events unless the surrounding engine/plugin layer intentionally allows that protocol.

---

# **15. Local-Only Room Semantics**

The provided `RoomManager` is local-memory only.

It stores:

```js
this.rooms = new Map();
```

and broadcasts by iterating local socket objects:

```js
for (const socket of set) {
  socket.rawSend(message);
}
```

This means:

| Capability                       | Provided by `RoomManager` |
| -------------------------------- | ------------------------: |
| Local room join                  |                         ✅ |
| Local room leave                 |                         ✅ |
| Local room broadcast             |                         ✅ |
| Sender exclusion                 |                         ✅ |
| Distributed room presence        |                         ❌ |
| Cross-process broadcast          |                         ❌ |
| Cross-node direct socket routing |                         ❌ |
| Persistent room membership       |                         ❌ |

For distributed room broadcast, a different adapter is required. `EventSocket` only depends on the room manager shape.

---

# **16. Namespace-Scoped Rooms in `RealtimeIO`**

`RealtimeIO` creates a separate `RoomManager` per namespace:

```js
class Namespace {
  constructor(io, name) {
    this.io = io;
    this.name = normalizeNamespace(name);

    this.rooms = new RoomManager();
    this.sockets = new Map();
  }
}
```

Then it constructs `EventSocket` with the namespace’s room manager:

```js
const socket = new EventSocket(coreConn, nsp.rooms, {
  paused: true,
  reservedInbound: this._reservedInbound,
  reservedOutbound: this._reservedOutbound,
  onReserved: (event, data, ack) =>
    this._dispatchReserved(nsp, socket, event, data, ack)
});
```

## **Practical Meaning**

The same room name in two namespaces refers to two different room sets:

```txt
/chat room "lobby"  !==  /admin room "lobby"
```

That isolation is provided by `RealtimeIO` namespace construction, not by `EventSocket` itself.

---

# **17. Direct Socket Room Pattern**

`RealtimeIO` joins each socket to a room named by its socket ID:

```js
try { socket.join(socket.id); } catch (_) {}
```

This is performed by the engine, not by `EventSocket`.

## **Purpose**

A per-socket room can support direct routing patterns such as:

```js
namespace.to(socketId).emit(event, data)
```

when the namespace uses room broadcasting for direct delivery.

> Note
> `EventSocket` itself does not automatically join `socket.id`. Direct-room behavior is an integration pattern implemented by `RealtimeIO`.

---

# **18. Room Broadcast vs Namespace Broadcast**

There are two related broadcast paths in the wider event stack.

## **18.1 EventSocket Room Broadcast**

```js
socket.to(room).emit(event, data);
```

Behavior:

* uses this socket’s `rooms` dependency
* excludes sender
* sends `[event, data]`

## **18.2 Namespace Broadcast in `RealtimeIO`**

The namespace facade broadcasts to all sockets in the namespace:

```js
emit(event, data) {
  const msg = JSON.stringify([event, data]);
  for (const socket of this.sockets.values()) {
    socket.rawSend(msg);
  }
  return true;
}
```

Behavior:

* sends to every socket in the namespace
* does not exclude a sender because no sender is provided
* sends `[event, data]`
* returns `true`

## **18.3 Namespace Room Broadcast**

The namespace facade also supports:

```js
to(room) {
  return {
    emit: (event, data) => {
      const msg = JSON.stringify([event, data]);
      this.rooms.broadcast(room, msg, null);
    }
  };
}
```

Because `senderSocket` is `null`, this version includes all sockets in the room.

---

# **19. Broadcast Backpressure Behavior**

Room broadcast uses recipient `rawSend(message)`.

```js
socket.rawSend(message);
```

Each recipient independently handles backpressure:

| Recipient State                                 | Behavior                                                 |
| ----------------------------------------------- | -------------------------------------------------------- |
| Not buffering and `conn.send()` returns `true`  | Message sent immediately.                                |
| Not buffering and `conn.send()` returns `false` | Message enqueued in recipient `_buffer`.                 |
| Already buffering                               | Message enqueued immediately.                            |
| Buffer exceeds `_maxBufferBytes`                | Recipient disconnects with `1013 Backpressure overflow`. |

Broadcast does not stop when one recipient is slow unless `rawSend()` throws. The default `RoomManager` does not catch per-recipient errors.

---

# **20. Broadcast Error Behavior**

`EventSocket.to(room).emit(...)` does not catch errors.

Possible errors include:

| Source                                    | Example                     |
| ----------------------------------------- | --------------------------- |
| `JSON.stringify([event, data])`           | Circular `data` object.     |
| `rooms.broadcast(...)`                    | Custom room manager throws. |
| `socket.rawSend(...)` inside room manager | Recipient send path throws. |

With the provided `RoomManager`, `broadcast()` does not wrap recipient `rawSend()` calls in `try/catch`.

> Warning
> If using a custom room manager or allowing complex payloads, handle serialization and delivery failures at the application or adapter layer.

---

# **21. Room Name Semantics**

`EventSocket` does not normalize room names.

```js
socket.join(room)
```

passes `room` directly to:

```js
rooms.join(room, this)
```

With JavaScript `Map`, room keys can technically be any value:

```js
socket.join('lobby');
socket.join(123);
socket.join({ name: 'object-room' });
```

However, predictable production usage should use strings.

Recommended patterns:

```js
socket.join('lobby');
socket.join(`user:${socket.id}`);
socket.join(`org:${orgId}`);
socket.join(`rtc:${roomId}`);
```

Avoid object keys unless the custom room manager intentionally supports them.

---

# **22. Cleanup on Connection Close**

When the core connection closes:

```js
this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});
```

Cleanup order:

```txt
conn close
  │
  ▼
EventSocket.leaveAll()
  │
  ▼
rooms.leaveAll(socket)
  │
  ▼
local "disconnect" event
```

This ensures that by the time application `disconnect` listeners run, the socket has already attempted to leave every room.

> Note
> If `leaveAll()` throws inside the close listener, the error is swallowed and `disconnect` still emits.

---

# **23. Room Membership Introspection**

`EventSocket` does not expose room membership introspection methods.

The provided `RoomManager` exposes these methods:

```js
rooms.has(room, socket)
rooms.size(room)
rooms.members(room)
rooms.allRooms()
```

These are part of `RoomManager`, not `EventSocket`.

Example:

```js
if (rooms.has('lobby', socket)) {
  console.log('socket is in lobby');
}

console.log(rooms.size('lobby'));
console.log(rooms.members('lobby'));
console.log(rooms.allRooms());
```

> Warning
> Accessing `socket.rooms` directly couples application code to the injected room manager implementation. It works because `EventSocket` stores `rooms` publicly, but the stable room behavior should be defined by the chosen room manager/adapter.

---

# **24. Practical Example — Local Chat Room**

```js
socket.on('room:join', (data, respond) => {
  const room = String(data.room || 'lobby');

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
  const room = String(data.room || 'lobby');

  socket.to(room).emit('chat:message', {
    room,
    from: socket.id,
    text: String(data.text || '')
  });

  if (typeof respond === 'function') {
    respond({
      ok: true
    });
  }
});
```

## **What This Does**

* `room:join` adds the socket to a room.
* `room:user-joined` is broadcast to others in the room.
* `chat:send` broadcasts a chat message to others in the room.
* The sender receives ack replies through the inbound ack responder.
* Room broadcast recipients do not send ack responses.

---

# **25. Practical Example — Include Sender**

`socket.to(room).emit(...)` excludes the sender.

To include the sender using direct APIs, send once to the sender and once to the room:

```js
function emitToRoomIncludingSender(socket, room, event, data) {
  socket.emit(event, data);
  socket.to(room).emit(event, data);
}
```

Usage:

```js
emitToRoomIncludingSender(socket, 'lobby', 'chat:message', {
  room: 'lobby',
  from: socket.id,
  text: 'hello'
});
```

> Note
> This sends `[event, data, null]` to the sender through `socket.emit(...)` and `[event, data]` to other room members through `socket.to(room).emit(...)`.

---

# **26. Practical Example — Leave Cleanup**

```js
socket.on('room:leave', (data, respond) => {
  const room = String(data.room || '');

  socket.leave(room);

  socket.to(room).emit('room:user-left', {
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
```

---

# **27. Practical Example — Direct User Room**

If the engine or application joins each socket to a direct room:

```js
socket.join(`socket:${socket.id}`);
```

another socket can target that room through a namespace or shared room manager path.

At the `EventSocket` level:

```js
socket.to(`socket:${targetSocketId}`).emit('direct:message', {
  from: socket.id,
  text: 'hello'
});
```

Because `socket.to(...)` excludes the sender, this works naturally when the sender is not also in the target direct room.

---

# **28. Room Broadcast Safety Notes**

| Concern              | Behavior                                           | Recommendation                                           |
| -------------------- | -------------------------------------------------- | -------------------------------------------------------- |
| Sender exclusion     | `socket.to(room).emit(...)` excludes sender.       | Send directly to sender if needed.                       |
| Acks                 | Room broadcast has no ack callback support.        | Use direct `socket.emit(..., callback)` for ack flows.   |
| Reserved events      | Room broadcast does not check `_reservedOutbound`. | Restrict reserved room emits to trusted system code.     |
| Backpressure         | Each recipient buffers independently.              | Monitor `false` returns if using custom broadcast paths. |
| Serialization        | `JSON.stringify([event, data])` can throw.         | Avoid circular payloads.                                 |
| Room name validation | Not implemented.                                   | Normalize room names in application/engine code.         |
| Distribution         | Local only with `RoomManager`.                     | Use a distributed adapter when needed.                   |

---

# **29. Room Semantics Summary**

| Operation                           | Packet Shape           | Sender Included? | Ack Support? | Return      |
| ----------------------------------- | ---------------------- | ---------------: | -----------: | ----------- |
| `socket.join(room)`                 | None                   |              N/A |          N/A | `this`      |
| `socket.leave(room)`                | None                   |              N/A |          N/A | `this`      |
| `socket.leaveAll()`                 | None                   |              N/A |          N/A | `this`      |
| `socket.to(room).emit(event, data)` | `[event, data]`        |               No |           No | `undefined` |
| `socket.emit(event, data)`          | `[event, data, null]`  | Direct to socket |           No | `boolean`   |
| `socket.emit(event, data, cb)`      | `[event, data, ackId]` | Direct to socket |          Yes | `boolean`   |

---

# **30. Chapter 7 Key Takeaways**

* `EventSocket` delegates room storage and broadcast behavior to `rooms`.
* The provided `RoomManager` stores local room membership as `Map<room, Set<EventSocket>>`.
* `join()`, `leave()`, and `leaveAll()` are chainable.
* `socket.to(room).emit(event, data)` broadcasts `[event, data]`.
* The sender is excluded from `socket.to(room).emit(...)`.
* Room broadcasts do not support acknowledgement callbacks.
* Room broadcasts do not enforce reserved outbound checks.
* Broadcast delivery uses recipient `rawSend()`, so each recipient handles its own backpressure.
* On core connection close, `EventSocket` attempts `leaveAll()` before emitting local `disconnect`.
* Distributed presence and cross-node routing are outside this module.

---

Reply: “Begin Chapter 8” to continue.

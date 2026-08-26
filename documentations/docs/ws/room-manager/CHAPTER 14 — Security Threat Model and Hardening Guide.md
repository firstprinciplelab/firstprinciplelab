# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 14 — Security Threat Model and Hardening Guide**

## *(Production-Grade, Enterprise-Level Documentation)*

> Note
> Some previously uploaded source files have expired from the file index. This chapter continues from the established `RoomManager` source behavior documented in Chapters 1–13. Re-upload the source bundle to reload unavailable files for fresh verification.

# **1. Chapter Summary**

`RoomManager` is not a security boundary. It does not authenticate sockets, authorize room joins, validate room names, validate message payloads, enforce reserved events, check namespace ownership, inspect tenant boundaries, detect stale sockets, or protect against distributed presence assumptions.

Its source-backed responsibility is narrow:

```txt
room key
  -> Set of socket object references
      -> socket.rawSend(message)
```

Security must be enforced before calling:

```js
rooms.join(room, socket);
rooms.broadcast(room, message, senderSocket);
```

This chapter documents the threat model for direct and integrated use of `RoomManager`, then provides source-compatible hardening patterns that do not alter the module’s runtime contract.

---

# **2. Security Boundary Statement**

`RoomManager` performs local membership and raw broadcast only.

| Security Function        | Implemented by `RoomManager`? | Required Owner                       |
| ------------------------ | ----------------------------: | ------------------------------------ |
| Socket authentication    |                          ❌ No | Handshake, middleware, application   |
| Room authorization       |                          ❌ No | Application / namespace middleware   |
| Tenant isolation         |                          ❌ No | Room naming policy and authorization |
| Room name validation     |                          ❌ No | Application wrapper                  |
| Payload validation       |                          ❌ No | Event protocol / application         |
| Reserved event blocking  |                          ❌ No | Event socket / plugin layer          |
| Sender permission checks |                          ❌ No | Application                          |
| Socket liveness checks   |                          ❌ No | Connection / socket layer            |
| Backpressure protection  |                    ❌ Not here | `EventSocket.rawSend()` / connection |
| Cross-node trust         |                    ❌ Not here | Redis adapter / deployment layer     |
| Distributed presence     |                          ❌ No | Separate presence system             |

> Warning
> A socket being present in a room proves only that something called `join(room, socket)`. It does not prove the socket was allowed to join.

---

# **3. Source-Backed Risk Model**

The implementation accepts caller input directly:

```js
join(room, socket) {
  if (!this.rooms.has(room)) this.rooms.set(room, new Set());
  this.rooms.get(room).add(socket);
}
```

and broadcasts directly:

```js
for (const socket of set) {
  if (senderSocket && socket === senderSocket) continue;
  socket.rawSend(message);
}
```

This creates four main risk categories:

| Risk Category            | Why It Exists                                            |
| ------------------------ | -------------------------------------------------------- |
| Unauthorized membership  | `join()` does not check permissions                      |
| Room namespace collision | `room` is used directly as a `Map` key                   |
| Unsafe raw broadcast     | `message` is forwarded unchanged                         |
| Stale or invalid members | Stored objects are not validated or automatically pruned |

---

# **4. Threat Model: Unauthorized Room Join**

## **Threat**

A client-controlled room name is passed directly into `join()`:

```js
rooms.join(clientRoom, socket);
```

A malicious or confused client could attempt to join rooms such as:

```txt
admin
tenant:other-company:lobby
user:someone-else
system:broadcast
```

`RoomManager` will store the socket in that room because it has no authorization logic.

## **Impact**

| Impact                  | Explanation                                                 |
| ----------------------- | ----------------------------------------------------------- |
| Private message leakage | Socket may receive broadcasts intended for another audience |
| Cross-tenant exposure   | Shared room names can mix tenants                           |
| Direct-room abuse       | A client may join another socket’s direct room if exposed   |
| Operational confusion   | Metrics may show unexpected room membership                 |

## **Hardening Pattern**

Authorize before joining:

```js
function assertCanJoinTenantRoom(socket, tenantId, roomName) {
  if (!socket || socket.tenantId !== tenantId) {
    throw new Error('socket is not authorized for this tenant');
  }

  if (!roomName.startsWith(`tenant:${tenantId}:`)) {
    throw new Error('room is outside socket tenant scope');
  }
}

function joinTenantRoom(rooms, socket, tenantId, roomName) {
  assertCanJoinTenantRoom(socket, tenantId, roomName);
  rooms.join(roomName, socket);
}
```

## **Security Rule**

```txt
Do not call RoomManager.join() with untrusted room names until authorization has already succeeded.
```

---

# **5. Threat Model: Room Name Collision**

## **Threat**

Two unrelated audiences use the same room key:

```js
rooms.join('lobby', tenantASocket);
rooms.join('lobby', tenantBSocket);
```

Because `RoomManager` has no tenant or namespace field, both sockets are in the same local room.

## **Impact**

| Collision Type        | Example                                  |
| --------------------- | ---------------------------------------- |
| Tenant collision      | Tenant A and Tenant B both use `"lobby"` |
| Feature collision     | Chat and support both use `"room:123"`   |
| Direct-room collision | User-supplied room equals a socket ID    |
| System-room collision | Client joins `"system:alerts"`           |

## **Hardening Pattern**

Use structured room names:

```js
function tenantRoom(tenantId, name) {
  return `tenant:${tenantId}:${name}`;
}

function userRoom(userId) {
  return `user:${userId}`;
}

function projectRoom(tenantId, projectId) {
  return `tenant:${tenantId}:project:${projectId}`;
}

rooms.join(tenantRoom(socket.tenantId, 'lobby'), socket);
```

## **Recommended Naming Rules**

| Rule                    | Example                                      |
| ----------------------- | -------------------------------------------- |
| Prefix by tenant        | `tenant:acme:lobby`                          |
| Prefix by entity type   | `project:p123`                               |
| Prefix direct rooms     | `user:u456`                                  |
| Reserve system prefixes | `system:*`                                   |
| Avoid generic names     | Avoid bare `"lobby"` in multi-tenant systems |

---

# **6. Threat Model: Object Room Keys**

## **Threat**

`RoomManager` accepts any JavaScript `Map` key. Object keys are reference-based:

```js
const roomA = { name: 'lobby' };
const roomB = { name: 'lobby' };

rooms.join(roomA, socket);

rooms.has(roomA, socket); // true
rooms.has(roomB, socket); // false
```

This can cause accidental authorization bypasses or cleanup failures when different object instances represent the same logical room.

## **Impact**

| Problem                 | Result                                                         |
| ----------------------- | -------------------------------------------------------------- |
| Duplicate logical rooms | Multiple object keys for the same room name                    |
| Failed cleanup          | `leave(roomB, socket)` does not remove membership from `roomA` |
| Confusing metrics       | Room keys stringify poorly                                     |
| Weak auditability       | Logs cannot clearly identify rooms                             |

## **Hardening Pattern**

Normalize room keys to strings before using `RoomManager`:

```js
function normalizeRoomKey(room) {
  if (typeof room !== 'string') {
    throw new TypeError('room must be a string');
  }

  return room;
}

rooms.join(normalizeRoomKey(roomFromApp), socket);
```

## **Security Rule**

```txt
Use string room names for application-facing rooms.
Use object or symbol keys only for controlled internal cases.
```

---

# **7. Threat Model: Unbounded Room Creation**

## **Threat**

Client-controlled dynamic room names can create many room keys:

```js
rooms.join(`room:${clientSuppliedRandomValue}`, socket);
```

`RoomManager` creates a new `Set` for every missing room.

## **Impact**

| Impact                  | Explanation                                         |
| ----------------------- | --------------------------------------------------- |
| Memory growth           | Room keys and sets are retained until sockets leave |
| Slow disconnect cleanup | `leaveAll(socket)` scans every room                 |
| Noisy metrics           | Dashboards become dominated by one-off rooms        |
| Operational instability | Large room maps increase inspection cost            |

## **Hardening Pattern**

Validate room length, characters, and allowed prefixes:

```js
function assertValidRoomName(room) {
  if (typeof room !== 'string') {
    throw new TypeError('room must be a string');
  }

  if (room.length < 1 || room.length > 128) {
    throw new RangeError('room length must be between 1 and 128 characters');
  }

  if (!/^[a-zA-Z0-9:_-]+$/.test(room)) {
    throw new Error('room contains unsupported characters');
  }

  return room;
}
```

Use it before joining:

```js
const room = assertValidRoomName(clientRoom);
rooms.join(room, socket);
```

## **Operational Rule**

```txt
Limit room-name length and allowed prefixes before room creation.
```

---

# **8. Threat Model: Direct Room Exposure**

## **Threat**

Higher-level code may use socket IDs as direct rooms:

```js
rooms.join(socket.id, socket);
```

`RoomManager` treats that as a normal room. Any caller with access to the manager can join or broadcast to the same key.

## **Impact**

| Risk                         | Explanation                            |
| ---------------------------- | -------------------------------------- |
| Private message interception | Another socket joins a direct room     |
| Unexpected fan-out           | Direct room becomes multi-member       |
| Confused delivery semantics  | “Direct” no longer means one recipient |

## **Hardening Pattern**

Reserve a direct-room prefix and block client joins to it:

```js
function directRoom(socketId) {
  return `socket:${socketId}`;
}

function assertClientRoomAllowed(room) {
  if (room.startsWith('socket:')) {
    throw new Error('clients may not join direct socket rooms');
  }

  if (room.startsWith('system:')) {
    throw new Error('clients may not join system rooms');
  }
}
```

Server-controlled direct join:

```js
rooms.join(directRoom(socket.id), socket);
```

Client-controlled join:

```js
assertClientRoomAllowed(clientRoom);
rooms.join(clientRoom, socket);
```

---

# **9. Threat Model: Unauthorized Broadcast**

## **Threat**

Application code may allow a socket to broadcast to a room without verifying permission:

```js
rooms.broadcast(room, message, socket);
```

`RoomManager` does not check whether:

```txt
socket is in the room
socket may publish to the room
room belongs to socket's tenant
event is allowed for this room
payload is safe
```

## **Impact**

| Impact                 | Explanation                                               |
| ---------------------- | --------------------------------------------------------- |
| Unauthorized fan-out   | Sender can publish to rooms it should not control         |
| Cross-tenant messaging | Sender can target another tenant’s room                   |
| System event spoofing  | Sender can broadcast event names used by internal systems |
| Audit ambiguity        | `RoomManager` does not record who initiated broadcast     |

## **Hardening Pattern**

Authorize before broadcasting:

```js
function assertCanBroadcast(socket, room, eventName) {
  if (!rooms.has(room, socket)) {
    throw new Error('sender is not a member of the room');
  }

  if (!room.startsWith(`tenant:${socket.tenantId}:`)) {
    throw new Error('sender cannot broadcast outside tenant scope');
  }

  if (eventName.startsWith('system:')) {
    throw new Error('client cannot broadcast system events');
  }
}

function broadcastFromSocket(rooms, socket, room, eventName, data) {
  assertCanBroadcast(socket, room, eventName);

  const message = JSON.stringify([eventName, data]);
  rooms.broadcast(room, message, socket);
}
```

> Note
> Requiring room membership before broadcast is an application policy. `RoomManager` itself does not require the sender to be a member.

---

# **10. Threat Model: Reserved Event Injection**

## **Threat**

`RoomManager` does not inspect event names. It forwards the message unchanged:

```js
rooms.broadcast(room, JSON.stringify(['system:event', data]));
```

If client-controlled event names are encoded directly, a client may attempt to spoof internal or reserved protocol events.

## **Impact**

| Impact                     | Explanation                                            |
| -------------------------- | ------------------------------------------------------ |
| Plugin confusion           | Reserved event names may trigger higher-level handlers |
| Protocol spoofing          | Clients may imitate system messages                    |
| Unexpected client behavior | Client-side code may treat event as trusted            |

## **Hardening Pattern**

Filter event names before creating the packet:

```js
const RESERVED_PREFIXES = [
  'system:',
  'rtc:',
  '__'
];

function assertPublicEventName(eventName) {
  if (typeof eventName !== 'string' || eventName.length === 0) {
    throw new TypeError('event name must be a non-empty string');
  }

  for (const prefix of RESERVED_PREFIXES) {
    if (eventName.startsWith(prefix)) {
      throw new Error('reserved event name');
    }
  }

  return eventName;
}

function publicBroadcast(rooms, room, eventName, data, senderSocket = null) {
  const safeEvent = assertPublicEventName(eventName);
  const message = JSON.stringify([safeEvent, data]);

  rooms.broadcast(room, message, senderSocket);
}
```

## **Security Rule**

```txt
Reserved event policy must be enforced before calling RoomManager.broadcast().
```

---

# **11. Threat Model: Payload Trust**

## **Threat**

`RoomManager` does not validate payload shape, size, or sensitivity.

```js
rooms.broadcast(room, message);
```

The message can contain:

```txt
private user data
tokens
oversized payloads
unexpected event names
invalid JSON
binary data
objects not expected by rawSend()
```

## **Impact**

| Risk                    | Explanation                                       |
| ----------------------- | ------------------------------------------------- |
| Sensitive data exposure | Broadcast sends to every local member in room     |
| Large payload pressure  | `rawSend()` or downstream buffers handle the cost |
| Client parse failure    | Invalid event packets may break client handlers   |
| Backpressure overflow   | Managed outside `RoomManager`, not here           |

## **Hardening Pattern**

Validate and serialize before broadcast:

```js
function createSafeEventPacket(eventName, data) {
  assertPublicEventName(eventName);

  const json = JSON.stringify([eventName, data]);

  if (Buffer.byteLength(json) > 64 * 1024) {
    throw new Error('event packet too large');
  }

  return json;
}

const packet = createSafeEventPacket('chat:message', {
  text: 'hello'
});

rooms.broadcast(room, packet, senderSocket);
```

> Note
> The size limit above is an application policy example. `RoomManager` has no built-in packet-size limit.

---

# **12. Threat Model: Invalid Socket Members**

## **Threat**

`join()` does not validate that `socket.rawSend` exists:

```js
rooms.join('lobby', { id: 'not-a-socket' });
```

Broadcast can fail later:

```js
rooms.broadcast('lobby', 'hello');
```

## **Impact**

| Risk                      | Explanation                                   |
| ------------------------- | --------------------------------------------- |
| Runtime broadcast failure | Missing `rawSend()` causes an exception       |
| Partial delivery          | Earlier recipients may receive before failure |
| Operational instability   | One invalid member can break a broadcast call |

## **Hardening Pattern**

Guard socket shape before joining:

```js
function assertRoomSocket(socket) {
  if (
    !socket ||
    typeof socket !== 'object' ||
    typeof socket.rawSend !== 'function'
  ) {
    throw new TypeError('socket must provide rawSend(message)');
  }

  return socket;
}

function joinChecked(rooms, room, socket) {
  assertRoomSocket(socket);
  rooms.join(room, socket);
}
```

---

# **13. Threat Model: Stale Socket References**

## **Threat**

Room sets hold strong references to sockets. `RoomManager` does not automatically know when sockets close.

Direct users must call:

```js
rooms.leaveAll(socket);
```

during disconnect cleanup.

## **Impact**

| Risk                  | Explanation                                      |
| --------------------- | ------------------------------------------------ |
| Memory retention      | Closed sockets remain referenced                 |
| Broadcast failures    | Stale sockets may reject or throw in `rawSend()` |
| Incorrect room counts | Metrics include disconnected sockets             |
| Slow cleanup later    | Many stale memberships increase inspection cost  |

## **Hardening Pattern**

Always attach cleanup in the owner layer:

```js
function attachRoomCleanup(connection, rooms, socket) {
  connection.on('close', () => {
    rooms.leaveAll(socket);
  });

  connection.on('error', () => {
    rooms.leaveAll(socket);
  });
}
```

For direct socket-like objects:

```js
function onDisconnect(socket) {
  rooms.leaveAll(socket);
}
```

## **Security Rule**

```txt
Room membership must not outlive the socket’s authenticated connection lifecycle.
```

---

# **14. Threat Model: Broadcast Error Propagation**

## **Threat**

`broadcast()` does not catch `rawSend()` errors:

```js
socket.rawSend(message);
```

One throwing socket may prevent later sockets from receiving the message.

## **Impact**

| Risk                                 | Explanation                                |
| ------------------------------------ | ------------------------------------------ |
| Partial broadcast                    | Some sockets receive, others do not        |
| Unhandled exception                  | Caller may crash or abort request handling |
| Denial of service through bad member | Invalid socket can disrupt room delivery   |

## **Hardening Pattern**

Use an explicit best-effort wrapper when the application wants isolation:

```js
function broadcastBestEffort(rooms, room, message, senderSocket = null) {
  const failures = [];

  for (const socket of rooms.members(room)) {
    if (senderSocket && socket === senderSocket) continue;

    try {
      socket.rawSend(message);
    } catch (err) {
      failures.push({
        socketId: socket?.id,
        error: err
      });

      rooms.leave(room, socket);
    }
  }

  return failures;
}
```

## **Important Boundary**

| Built-In `broadcast()` | Best-Effort Wrapper      |
| ---------------------- | ------------------------ |
| Live `Set` iteration   | Snapshot via `members()` |
| No `try/catch`         | Catches each send        |
| Error propagates       | Error captured           |
| No cleanup             | Optional cleanup         |
| Returns `undefined`    | Returns failure list     |

This wrapper is a deliberate behavior change.

---

# **15. Threat Model: Misleading Presence Counts**

## **Threat**

Using `rooms.size(room)` as a global presence count in a multi-process deployment.

Base `RoomManager` is local-only:

```txt
Process A: "lobby" -> 10 sockets
Process B: "lobby" -> 15 sockets
```

`rooms.size('lobby')` in Process A returns only `10`.

## **Impact**

| Risk                        | Explanation                                  |
| --------------------------- | -------------------------------------------- |
| Incorrect online counts     | Local count is mistaken for cluster count    |
| Bad authorization decisions | Global assumptions are made from local state |
| Incomplete admin views      | Other process members are invisible          |
| Misleading metrics          | Dashboards undercount distributed rooms      |

## **Hardening Pattern**

Label metrics as local:

```js
metric('room_members_local', rooms.size(room), {
  room: String(room)
});
```

For cluster-wide presence, maintain a separate presence system. Do not infer distributed presence from base `RoomManager`.

---

# **16. Threat Model: Direct Backing Map Mutation**

## **Threat**

`rooms.rooms` is publicly reachable:

```js
rooms.rooms.set('lobby', []);
```

The methods assume room values are `Set` instances. Direct mutation can break those assumptions.

## **Impact**

| Mutation                       | Possible Failure                              |
| ------------------------------ | --------------------------------------------- |
| Replace `rooms` with `{}`      | Methods fail because `.has()` is missing      |
| Set room value to `[]`         | `leaveAll()` expects `.has()` and `.delete()` |
| Add object without `rawSend()` | `broadcast()` fails                           |
| Keep empty sets manually       | Metrics show empty rooms                      |

## **Hardening Pattern**

Treat `rooms.rooms` as read-only outside tests and adapters.

Use methods:

```js
rooms.join(room, socket);
rooms.leave(room, socket);
rooms.leaveAll(socket);
rooms.members(room);
rooms.allRooms();
```

Optional defensive wrapper:

```js
class SafeRoomFacade {
  constructor(inner) {
    this.inner = inner;
  }

  join(room, socket) {
    return this.inner.join(room, socket);
  }

  leave(room, socket) {
    return this.inner.leave(room, socket);
  }

  leaveAll(socket) {
    return this.inner.leaveAll(socket);
  }

  broadcast(room, message, senderSocket = null) {
    return this.inner.broadcast(room, message, senderSocket);
  }

  size(room) {
    return this.inner.size(room);
  }

  members(room) {
    return this.inner.members(room);
  }

  allRooms() {
    return this.inner.allRooms();
  }
}
```

This facade avoids exposing `inner.rooms` to most application code.

---

# **17. Secure Room Lifecycle Pattern**

A secure lifecycle wraps every `RoomManager` operation with policy.

```txt
connect
  -> authenticate socket
  -> attach tenant/user metadata
  -> join server-controlled direct room

client requests room join
  -> validate room name
  -> authorize membership
  -> rooms.join(room, socket)

client sends room message
  -> validate event name
  -> authorize broadcast
  -> validate payload
  -> serialize packet
  -> rooms.broadcast(room, packet, socket)

disconnect
  -> rooms.leaveAll(socket)
```

## **Example**

```js
function handleJoinRequest(rooms, socket, requestedRoom) {
  const room = assertValidRoomName(requestedRoom);

  if (!room.startsWith(`tenant:${socket.tenantId}:`)) {
    throw new Error('room is outside tenant scope');
  }

  rooms.join(room, socket);
}

function handleRoomMessage(rooms, socket, room, eventName, data) {
  const safeRoom = assertValidRoomName(room);
  const safeEvent = assertPublicEventName(eventName);

  if (!rooms.has(safeRoom, socket)) {
    throw new Error('socket is not a member of the room');
  }

  if (!safeRoom.startsWith(`tenant:${socket.tenantId}:`)) {
    throw new Error('socket cannot publish outside tenant scope');
  }

  const packet = JSON.stringify([safeEvent, data]);

  rooms.broadcast(safeRoom, packet, socket);
}

function handleDisconnect(rooms, socket) {
  rooms.leaveAll(socket);
}
```

---

# **18. Security Review Checklist**

Use this checklist for code that calls `RoomManager`.

| Review Question                                             | Required Answer    |
| ----------------------------------------------------------- | ------------------ |
| Are room names validated before `join()`?                   | Yes                |
| Are room joins authorized?                                  | Yes                |
| Are room names tenant/user/project scoped?                  | Yes                |
| Are direct/system room prefixes protected?                  | Yes                |
| Are event names validated before broadcast?                 | Yes                |
| Are reserved events blocked for client-originated messages? | Yes                |
| Are payloads serialized before event-client broadcast?      | Yes                |
| Are oversized payloads handled before broadcast?            | Application policy |
| Does disconnect cleanup call `leaveAll()`?                  | Yes                |
| Are `rawSend()` failures handled according to policy?       | Yes                |
| Are metrics labeled local, not global?                      | Yes                |
| Is `rooms.rooms` direct mutation avoided?                   | Yes                |

---

# **19. Security Anti-Patterns**

## **19.1 Client-Controlled Join Without Authorization**

Avoid:

```js
rooms.join(clientRoom, socket);
```

Use:

```js
const room = assertValidRoomName(clientRoom);
assertCanJoin(socket, room);
rooms.join(room, socket);
```

---

## **19.2 Broadcasting Client Event Names Directly**

Avoid:

```js
rooms.broadcast(room, JSON.stringify([clientEvent, data]), socket);
```

Use:

```js
const event = assertPublicEventName(clientEvent);
rooms.broadcast(room, JSON.stringify([event, data]), socket);
```

---

## **19.3 Treating Sender Exclusion as Permission**

Avoid:

```js
rooms.broadcast(room, message, socket);
// assuming this proves socket was allowed to broadcast
```

Use:

```js
assertCanBroadcast(socket, room, eventName);
rooms.broadcast(room, message, socket);
```

---

## **19.4 Using Local Room Size as Global Presence**

Avoid:

```js
const online = rooms.size('lobby'); // not cluster-wide
```

Use:

```js
const localOnline = rooms.size('lobby');
```

Label it as local or build a separate distributed presence layer.

---

## **19.5 Logging Full Socket Objects**

Avoid:

```js
console.log(rooms.members(room));
```

Use:

```js
console.log(
  rooms.members(room).map((socket) => ({
    id: socket.id,
    hasRawSend: typeof socket.rawSend === 'function'
  }))
);
```

---

# **20. Hardening Wrapper Example**

This wrapper enforces string room names, room length, protected prefixes, socket shape, and public event names before using the underlying manager.

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

export class HardenedRoomManager {
  constructor(inner = new RoomManager()) {
    this.inner = inner;
  }

  join(room, socket) {
    const safeRoom = this.#assertRoomName(room);
    this.#assertSocket(socket);
    this.#assertJoinAllowed(safeRoom);

    return this.inner.join(safeRoom, socket);
  }

  leave(room, socket) {
    const safeRoom = this.#assertRoomName(room);
    return this.inner.leave(safeRoom, socket);
  }

  leaveAll(socket) {
    return this.inner.leaveAll(socket);
  }

  has(room, socket) {
    const safeRoom = this.#assertRoomName(room);
    return this.inner.has(safeRoom, socket);
  }

  size(room) {
    const safeRoom = this.#assertRoomName(room);
    return this.inner.size(safeRoom);
  }

  members(room) {
    const safeRoom = this.#assertRoomName(room);
    return this.inner.members(safeRoom);
  }

  allRooms() {
    return this.inner.allRooms();
  }

  emitToRoom(room, eventName, data, senderSocket = null) {
    const safeRoom = this.#assertRoomName(room);
    const safeEvent = this.#assertEventName(eventName);
    const packet = JSON.stringify([safeEvent, data]);

    return this.inner.broadcast(safeRoom, packet, senderSocket);
  }

  broadcastRaw(room, message, senderSocket = null) {
    const safeRoom = this.#assertRoomName(room);
    return this.inner.broadcast(safeRoom, message, senderSocket);
  }

  #assertRoomName(room) {
    if (typeof room !== 'string') {
      throw new TypeError('room must be a string');
    }

    if (room.length < 1 || room.length > 128) {
      throw new RangeError('room length must be between 1 and 128 characters');
    }

    if (!/^[a-zA-Z0-9:_-]+$/.test(room)) {
      throw new Error('room contains unsupported characters');
    }

    return room;
  }

  #assertSocket(socket) {
    if (
      !socket ||
      typeof socket !== 'object' ||
      typeof socket.rawSend !== 'function'
    ) {
      throw new TypeError('socket must provide rawSend(message)');
    }
  }

  #assertJoinAllowed(room) {
    if (room.startsWith('system:')) {
      throw new Error('cannot join system room directly');
    }
  }

  #assertEventName(eventName) {
    if (typeof eventName !== 'string' || eventName.length === 0) {
      throw new TypeError('event name must be a non-empty string');
    }

    if (
      eventName.startsWith('system:') ||
      eventName.startsWith('rtc:') ||
      eventName.startsWith('__')
    ) {
      throw new Error('reserved event name');
    }

    return eventName;
  }
}
```

## **Wrapper Boundary**

| Behavior                       | Base `RoomManager` |   Wrapper |
| ------------------------------ | -----------------: | --------: |
| String room enforcement        |                  ❌ |         ✅ |
| Socket shape check before join |                  ❌ |         ✅ |
| Protected room prefixes        |                  ❌ |         ✅ |
| Event name filtering           |                  ❌ |         ✅ |
| Packet serialization helper    |                  ❌ |         ✅ |
| Local room storage             |                  ✅ | Delegated |
| Raw broadcast support          |                  ✅ | Delegated |
| Distributed presence           |                  ❌ |         ❌ |

> Note
> This wrapper is an application-level hardening layer. It is not part of the original `RoomManager` source.

---

# **21. Final Security Summary**

`RoomManager` is safe to use in production when treated as a local primitive behind explicit security checks. The secure pattern is:

```txt
validate room
authorize socket
validate event
validate payload
serialize message
broadcast
cleanup on disconnect
```

The unsafe pattern is:

```txt
client input
  -> rooms.join()
  -> rooms.broadcast()
```

The module’s simplicity is deliberate. It keeps room membership and raw local broadcast separate from authentication, authorization, packet validation, reserved-event policy, presence, distributed relay, and socket lifecycle management. Production systems should preserve that separation and add security controls at the application, namespace, event-socket, adapter, or middleware layer.

Reply: “Begin Chapter 15” to continue.

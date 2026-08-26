# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 18 — Consumer Integration Patterns and Deployment Templates**

## *(Production-Grade, Enterprise-Level Documentation)*

> Note
> Some previously uploaded source files have expired from the file index. This chapter continues from the established `RoomManager` source behavior documented in Chapters 1–17. Re-upload the source bundle if fresh file-index verification is needed.

# **1. Chapter Summary**

This chapter provides integration templates for consumers who want to use `RoomManager` safely in applications, tests, adapters, namespace facades, and event-style APIs. The templates preserve the source-backed behavior:

```txt
RoomManager
  rooms: Map<room, Set<socket>>
  broadcast(room, message, senderSocket)
    -> socket.rawSend(message)
```

The templates do not add behavior to the base module. When validation, authorization, metrics, best-effort delivery, or packet helpers are shown, they are explicitly wrapper-level or application-level patterns.

---

# **2. Integration Pattern Index**

| Pattern                            | Use When                                                         |
| ---------------------------------- | ---------------------------------------------------------------- |
| Minimal local room registry        | You need direct local fan-out inside one process                 |
| Event packet room broadcaster      | You want `[event, data]` JSON packets                            |
| Sender-excluded socket broadcaster | You want `socket.to(room).emit(...)`-style behavior              |
| Server-originated broadcaster      | You want to include all members, including the initiating socket |
| Validated room facade              | Room names come from application or client input                 |
| Authorized room service            | Room joins and broadcasts require permission checks              |
| Observable room service            | You need local metrics around room operations                    |
| Best-effort broadcaster            | One failing socket should not stop delivery to others            |
| Namespace-scoped rooms             | Same room names should be isolated per namespace                 |
| Adapter-compatible subclass        | You need to extend local broadcast with relay behavior           |

---

# **3. Minimal Local Room Registry**

## **Purpose**

Use `RoomManager` directly when all room state and broadcasts are local to one process.

## **Template**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

function createSocket(id) {
  return {
    id,
    sent: [],

    rawSend(message) {
      this.sent.push(message);
      return true;
    }
  };
}

const alice = createSocket('alice');
const bob = createSocket('bob');

rooms.join('lobby', alice);
rooms.join('lobby', bob);

rooms.broadcast('lobby', 'hello');

console.log(alice.sent); // ["hello"]
console.log(bob.sent);   // ["hello"]
```

## **What This Uses**

| API                        | Role                                          |
| -------------------------- | --------------------------------------------- |
| `new RoomManager()`        | Creates local room registry                   |
| `join(room, socket)`       | Adds socket object reference                  |
| `broadcast(room, message)` | Calls `rawSend(message)` on each local member |

## **Boundary**

This pattern does not provide authentication, authorization, JSON packet creation, distributed relay, or delivery acknowledgement.

---

# **4. Event Packet Room Broadcaster**

## **Purpose**

Wrap raw room broadcasting with event packet creation.

## **Template**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

export class EventRoomBroadcaster {
  constructor(rooms = new RoomManager()) {
    this.rooms = rooms;
  }

  join(room, socket) {
    this.rooms.join(room, socket);
  }

  leave(room, socket) {
    this.rooms.leave(room, socket);
  }

  leaveAll(socket) {
    this.rooms.leaveAll(socket);
  }

  emit(room, event, data, senderSocket = null) {
    const message = JSON.stringify([event, data]);
    this.rooms.broadcast(room, message, senderSocket);
  }
}
```

## **Usage**

```js
const broadcaster = new EventRoomBroadcaster();

broadcaster.join('lobby', alice);
broadcaster.join('lobby', bob);

broadcaster.emit('lobby', 'chat:message', {
  text: 'hello'
});
```

## **Important Boundary**

`RoomManager` itself does not call `JSON.stringify()`. The wrapper creates the event packet before calling:

```js
rooms.broadcast(room, message, senderSocket);
```

---

# **5. Sender-Excluded Socket Broadcaster**

## **Purpose**

Provide a `to(room).emit(event, data)` style facade where the sender does not receive the message.

## **Template**

```js
export function createSocketRoomFacade(rooms, socket) {
  return {
    join(room) {
      rooms.join(room, socket);
      return this;
    },

    leave(room) {
      rooms.leave(room, socket);
      return this;
    },

    leaveAll() {
      rooms.leaveAll(socket);
      return this;
    },

    to(room) {
      return {
        emit(event, data) {
          const message = JSON.stringify([event, data]);
          rooms.broadcast(room, message, socket);
        }
      };
    }
  };
}
```

## **Usage**

```js
const socketFacade = createSocketRoomFacade(rooms, alice);

socketFacade.join('lobby');

socketFacade.to('lobby').emit('chat:message', {
  text: 'hello everyone else'
});
```

## **Delivery Rule**

Because the wrapper passes the same socket object as the third argument:

```js
rooms.broadcast(room, message, socket);
```

the exact sender object is skipped.

---

# **6. Server-Originated Broadcaster**

## **Purpose**

Broadcast a server-originated event to every local room member, excluding nobody.

## **Template**

```js
export class ServerRoomEmitter {
  constructor(rooms) {
    this.rooms = rooms;
  }

  to(room) {
    return {
      emit: (event, data) => {
        const message = JSON.stringify([event, data]);
        this.rooms.broadcast(room, message, null);
      }
    };
  }
}
```

## **Usage**

```js
const serverEmitter = new ServerRoomEmitter(rooms);

serverEmitter.to('lobby').emit('server:notice', {
  text: 'maintenance starts soon'
});
```

## **Delivery Rule**

Passing `null` as `senderSocket` excludes nobody:

```js
rooms.broadcast(room, message, null);
```

---

# **7. Validated Room Facade**

## **Purpose**

Restrict room keys to predictable strings before they reach `RoomManager`.

## **Template**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

export class ValidatedRoomFacade {
  constructor(inner = new RoomManager()) {
    this.inner = inner;
  }

  join(room, socket) {
    return this.inner.join(this.#room(room), socket);
  }

  leave(room, socket) {
    return this.inner.leave(this.#room(room), socket);
  }

  leaveAll(socket) {
    return this.inner.leaveAll(socket);
  }

  has(room, socket) {
    return this.inner.has(this.#room(room), socket);
  }

  size(room) {
    return this.inner.size(this.#room(room));
  }

  members(room) {
    return this.inner.members(this.#room(room));
  }

  allRooms() {
    return this.inner.allRooms();
  }

  broadcast(room, message, senderSocket = null) {
    return this.inner.broadcast(this.#room(room), message, senderSocket);
  }

  #room(room) {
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
}
```

## **What This Changes**

| Behavior                   | Base `RoomManager` | Validated Facade |
| -------------------------- | -----------------: | ---------------: |
| Any `Map` key accepted     |                  ✅ |                ❌ |
| String room names required |                  ❌ |                ✅ |
| Local membership behavior  |                  ✅ |      ✅ Delegated |
| Raw broadcast              |                  ✅ |      ✅ Delegated |
| Sender exclusion           |                  ✅ |      ✅ Delegated |

> Warning
> This facade intentionally narrows accepted inputs. It is an application-level safety layer, not base `RoomManager` behavior.

---

# **8. Authorized Room Service**

## **Purpose**

Apply application authorization before room joins and broadcasts.

## **Template**

```js
export class AuthorizedRoomService {
  constructor(rooms, policy) {
    this.rooms = rooms;
    this.policy = policy;
  }

  join(room, socket) {
    if (!this.policy.canJoin(socket, room)) {
      throw new Error('socket is not allowed to join room');
    }

    this.rooms.join(room, socket);
  }

  leave(room, socket) {
    this.rooms.leave(room, socket);
  }

  leaveAll(socket) {
    this.rooms.leaveAll(socket);
  }

  emitFrom(socket, room, event, data) {
    if (!this.policy.canBroadcast(socket, room, event, data)) {
      throw new Error('socket is not allowed to broadcast to room');
    }

    const message = JSON.stringify([event, data]);

    this.rooms.broadcast(room, message, socket);
  }

  emitServer(room, event, data) {
    const message = JSON.stringify([event, data]);

    this.rooms.broadcast(room, message, null);
  }
}
```

## **Example Policy**

```js
const policy = {
  canJoin(socket, room) {
    return (
      typeof room === 'string' &&
      room.startsWith(`tenant:${socket.tenantId}:`)
    );
  },

  canBroadcast(socket, room, event) {
    return (
      typeof event === 'string' &&
      !event.startsWith('system:') &&
      room.startsWith(`tenant:${socket.tenantId}:`)
    );
  }
};
```

## **Usage**

```js
const service = new AuthorizedRoomService(rooms, policy);

service.join('tenant:acme:lobby', socket);

service.emitFrom(socket, 'tenant:acme:lobby', 'chat:message', {
  text: 'hello'
});
```

## **Boundary**

Authorization is not implemented by `RoomManager`. This service performs authorization before delegating to the manager.

---

# **9. Observable Room Service**

## **Purpose**

Collect local operation counters while preserving base behavior.

## **Template**

```js
export class ObservableRoomService {
  constructor(rooms, metrics) {
    this.rooms = rooms;
    this.metrics = metrics;
  }

  join(room, socket) {
    this.metrics.increment('room.join.calls');
    return this.rooms.join(room, socket);
  }

  leave(room, socket) {
    this.metrics.increment('room.leave.calls');
    return this.rooms.leave(room, socket);
  }

  leaveAll(socket) {
    this.metrics.increment('room.leaveAll.calls');
    return this.rooms.leaveAll(socket);
  }

  broadcast(room, message, senderSocket = null) {
    this.metrics.increment('room.broadcast.calls');

    const localMembersBefore = this.rooms.size(room);
    this.metrics.gauge('room.members.local', localMembersBefore, {
      room: String(room)
    });

    return this.rooms.broadcast(room, message, senderSocket);
  }

  collectSnapshot() {
    const rooms = this.rooms.allRooms();

    return {
      roomCount: rooms.length,
      rooms: rooms.map((room) => ({
        room: String(room),
        size: this.rooms.size(room)
      }))
    };
  }
}
```

## **Example Metrics Sink**

```js
const metrics = {
  increment(name, labels = {}) {
    console.log('counter', name, labels);
  },

  gauge(name, value, labels = {}) {
    console.log('gauge', name, value, labels);
  }
};
```

## **Boundary**

Metrics collected through base `RoomManager` are local, not cluster-wide.

---

# **10. Best-Effort Broadcast Service**

## **Purpose**

Continue broadcasting to other members even if one socket throws.

## **Template**

```js
export class BestEffortRoomBroadcaster {
  constructor(rooms) {
    this.rooms = rooms;
  }

  broadcast(room, message, senderSocket = null) {
    const failures = [];

    for (const socket of this.rooms.members(room)) {
      if (senderSocket && socket === senderSocket) continue;

      try {
        socket.rawSend(message);
      } catch (err) {
        failures.push({
          socket,
          err
        });
      }
    }

    return failures;
  }

  emit(room, event, data, senderSocket = null) {
    const message = JSON.stringify([event, data]);

    return this.broadcast(room, message, senderSocket);
  }
}
```

## **Usage**

```js
const bestEffort = new BestEffortRoomBroadcaster(rooms);

const failures = bestEffort.emit('lobby', 'notice', {
  text: 'hello'
});

if (failures.length > 0) {
  console.log('broadcast failures:', failures.length);
}
```

## **Behavior Difference**

| Behavior                   | Base `RoomManager.broadcast()` |         Best-Effort Service |
| -------------------------- | -----------------------------: | --------------------------: |
| Iterates live room set     |                              ✅ | ❌ Uses `members()` snapshot |
| Catches `rawSend()` errors |                              ❌ |                           ✅ |
| Continues after failure    |          ❌ If error propagates |                           ✅ |
| Returns failures           |                              ❌ |                           ✅ |
| Removes failed sockets     |                              ❌ |            ❌ Not by default |

This is a deliberate behavior change and should be used only when best-effort semantics are desired.

---

# **11. Namespace-Scoped Room Registry**

## **Purpose**

Keep rooms isolated by namespace.

## **Template**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

export class NamespaceRooms {
  constructor(name) {
    this.name = name;
    this.rooms = new RoomManager();
    this.sockets = new Map();
  }

  addSocket(socket) {
    this.sockets.set(socket.id, socket);
    this.rooms.join(socket.id, socket);
  }

  removeSocket(socket) {
    this.rooms.leaveAll(socket);
    this.sockets.delete(socket.id);
  }

  join(room, socket) {
    this.rooms.join(room, socket);
  }

  leave(room, socket) {
    this.rooms.leave(room, socket);
  }

  to(room) {
    return {
      emit: (event, data) => {
        const message = JSON.stringify([event, data]);
        this.rooms.broadcast(room, message, null);
      }
    };
  }
}
```

## **Usage**

```js
const chat = new NamespaceRooms('/chat');
const admin = new NamespaceRooms('/admin');

chat.addSocket(chatSocket);
admin.addSocket(adminSocket);

chat.join('lobby', chatSocket);
admin.join('lobby', adminSocket);

chat.to('lobby').emit('notice', {
  text: 'chat only'
});
```

## **Result**

```txt
/chat lobby and /admin lobby are separate
because they use separate RoomManager instances.
```

---

# **12. Adapter-Compatible Subclass**

## **Purpose**

Extend `RoomManager` while preserving local delivery behavior.

## **Template**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

export class RelayRoomAdapter extends RoomManager {
  constructor(relay, options = {}) {
    super();

    this.relay = relay;
    this.nodeId = options.nodeId ?? 'local';
  }

  broadcast(room, message, senderSocket = null) {
    // Preserve local delivery first.
    super.broadcast(room, message, senderSocket);

    // External relay is adapter-defined.
    this.relay.publish({
      type: 'room:broadcast',
      nodeId: this.nodeId,
      room,
      message
    });
  }

  receiveRemote(packet) {
    if (!packet || packet.type !== 'room:broadcast') return;
    if (packet.nodeId === this.nodeId) return;

    // Remote delivery excludes nobody locally.
    super.broadcast(packet.room, packet.message, null);
  }
}
```

## **Adapter Compatibility Rules**

| Rule                                                 | Reason                                           |
| ---------------------------------------------------- | ------------------------------------------------ |
| Keep `broadcast(room, message, senderSocket = null)` | Existing callers depend on argument order        |
| Call `super.broadcast()` for local delivery          | Preserves base behavior                          |
| Preserve sender exclusion locally                    | Sender-excluded socket broadcasts rely on it     |
| Avoid claiming distributed presence                  | Relay does not create a cluster membership table |
| Validate remote packets in adapter code              | Base manager does not validate packet shape      |

---

# **13. Direct Room Template**

## **Purpose**

Use a reserved room name for one socket.

## **Template**

```js
function directRoom(socketId) {
  return `socket:${socketId}`;
}

function attachDirectRoom(rooms, socket) {
  rooms.join(directRoom(socket.id), socket);
}

function emitToSocketId(rooms, socketId, event, data) {
  const message = JSON.stringify([event, data]);

  rooms.broadcast(directRoom(socketId), message, null);
}
```

## **Usage**

```js
attachDirectRoom(rooms, socket);

emitToSocketId(rooms, socket.id, 'private:notice', {
  text: 'hello'
});
```

## **Hardening Rule**

Block clients from joining direct-room prefixes:

```js
function assertClientRoomAllowed(room) {
  if (room.startsWith('socket:')) {
    throw new Error('clients cannot join direct socket rooms');
  }
}
```

---

# **14. Disconnect Cleanup Template**

## **Purpose**

Ensure room membership does not outlive the socket.

## **Template**

```js
export function attachRoomCleanup(connection, rooms, socket) {
  let cleaned = false;

  function cleanup() {
    if (cleaned) return;
    cleaned = true;

    rooms.leaveAll(socket);
  }

  connection.on('close', cleanup);
  connection.on('error', cleanup);

  return cleanup;
}
```

## **Usage**

```js
const cleanup = attachRoomCleanup(conn, rooms, socket);

// Optional manual cleanup:
cleanup();
```

## **Behavior**

| Event                  | Result                                |
| ---------------------- | ------------------------------------- |
| `close`                | Removes socket from all rooms once    |
| `error`                | Removes socket from all rooms once    |
| Manual cleanup         | Removes socket from all rooms once    |
| Repeated cleanup calls | No additional effect after first call |

> Note
> `RoomManager` itself does not listen to connection events. Cleanup must be attached by the owner layer.

---

# **15. Safe Join + Broadcast Template**

## **Purpose**

Combine validation, authorization, packet creation, sender exclusion, and cleanup.

## **Template**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

function assertRoom(room) {
  if (typeof room !== 'string') {
    throw new TypeError('room must be a string');
  }

  if (!/^[a-zA-Z0-9:_-]{1,128}$/.test(room)) {
    throw new Error('invalid room name');
  }

  return room;
}

function assertEvent(event) {
  if (typeof event !== 'string' || event.length === 0) {
    throw new TypeError('event must be a non-empty string');
  }

  if (event.startsWith('system:') || event.startsWith('__')) {
    throw new Error('reserved event name');
  }

  return event;
}

function canJoin(socket, room) {
  return room.startsWith(`tenant:${socket.tenantId}:`);
}

function canBroadcast(socket, room) {
  return rooms.has(room, socket) &&
    room.startsWith(`tenant:${socket.tenantId}:`);
}

export function joinRoom(socket, roomInput) {
  const room = assertRoom(roomInput);

  if (!canJoin(socket, room)) {
    throw new Error('not allowed to join room');
  }

  rooms.join(room, socket);
}

export function emitToRoom(socket, roomInput, eventInput, data) {
  const room = assertRoom(roomInput);
  const event = assertEvent(eventInput);

  if (!canBroadcast(socket, room)) {
    throw new Error('not allowed to broadcast to room');
  }

  const message = JSON.stringify([event, data]);

  rooms.broadcast(room, message, socket);
}

export function disconnect(socket) {
  rooms.leaveAll(socket);
}
```

## **What This Preserves**

| Base Behavior                         | Preserved? |
| ------------------------------------- | ---------: |
| Local room storage                    |          ✅ |
| Exact socket membership               |          ✅ |
| Sender exclusion by object reference  |          ✅ |
| Raw broadcast into manager            |          ✅ |
| Explicit cleanup through `leaveAll()` |          ✅ |

## **What This Adds Outside the Manager**

| Added Policy          | Owner               |
| --------------------- | ------------------- |
| Room name validation  | Application wrapper |
| Event name validation | Application wrapper |
| Tenant authorization  | Application wrapper |
| Packet serialization  | Application wrapper |
| Disconnect cleanup    | Application wrapper |

---

# **16. Integration Testing Template**

## **Purpose**

Verify that a wrapper still behaves like `RoomManager` for core room operations.

## **Template**

```js
import assert from 'node:assert/strict';

function fakeSocket(id) {
  return {
    id,
    sent: [],
    rawSend(message) {
      this.sent.push(message);
    }
  };
}

export function testRoomLike(createRooms) {
  const rooms = createRooms();

  const alice = fakeSocket('alice');
  const bob = fakeSocket('bob');

  rooms.join('lobby', alice);
  rooms.join('lobby', alice);
  rooms.join('lobby', bob);

  assert.equal(rooms.size('lobby'), 2);
  assert.equal(rooms.has('lobby', alice), true);

  const packet = JSON.stringify(['notice', { ok: true }]);

  rooms.broadcast('lobby', packet, alice);

  assert.deepEqual(alice.sent, []);
  assert.deepEqual(bob.sent, [packet]);

  const members = rooms.members('lobby');
  members.length = 0;

  assert.equal(rooms.size('lobby'), 2);

  rooms.leave('lobby', bob);
  assert.equal(rooms.size('lobby'), 1);

  rooms.leaveAll(alice);
  assert.equal(rooms.size('lobby'), 0);
}
```

## **Usage**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

testRoomLike(() => new RoomManager());
```

For a facade:

```js
testRoomLike(() => new ValidatedRoomFacade());
```

> Note
> A stricter facade may reject room keys that the base manager accepts. That can be intentional, but it should be documented as narrower-than-base behavior.

---

# **17. Deployment Template: Single Process**

## **Use When**

All sockets live in one Node.js process.

## **Architecture**

```txt
Node.js process
  ├── RoomManager
  ├── sockets
  └── local broadcasts only
```

## **Template**

```js
const rooms = new RoomManager();

function onConnect(socket) {
  rooms.join(`socket:${socket.id}`, socket);
}

function onJoin(socket, room) {
  rooms.join(room, socket);
}

function onMessage(socket, room, event, data) {
  const message = JSON.stringify([event, data]);
  rooms.broadcast(room, message, socket);
}

function onDisconnect(socket) {
  rooms.leaveAll(socket);
}
```

## **Operational Notes**

| Concern       | Guidance           |
| ------------- | ------------------ |
| Presence      | Local only         |
| Broadcast     | Local only         |
| Cleanup       | `leaveAll(socket)` |
| Metrics       | Label as local     |
| Authorization | Application-owned  |

---

# **18. Deployment Template: Multi-Namespace Single Process**

## **Use When**

One process hosts multiple logical namespaces.

## **Architecture**

```txt
Node.js process
  ├── namespace "/"
  │     └── RoomManager
  ├── namespace "/chat"
  │     └── RoomManager
  └── namespace "/admin"
        └── RoomManager
```

## **Template**

```js
const namespaces = new Map();

function getNamespace(name) {
  if (!namespaces.has(name)) {
    namespaces.set(name, {
      name,
      rooms: new RoomManager(),
      sockets: new Map()
    });
  }

  return namespaces.get(name);
}

function addSocket(namespaceName, socket) {
  const namespace = getNamespace(namespaceName);

  namespace.sockets.set(socket.id, socket);
  namespace.rooms.join(`socket:${socket.id}`, socket);
}

function emitToNamespaceRoom(namespaceName, room, event, data) {
  const namespace = getNamespace(namespaceName);
  const message = JSON.stringify([event, data]);

  namespace.rooms.broadcast(room, message, null);
}
```

## **Operational Notes**

Same room names in different namespaces are isolated because each namespace owns a separate manager.

---

# **19. Deployment Template: Multi-Process with Relay Adapter**

## **Use When**

Broadcasts must reach sockets connected to other Node.js processes.

## **Architecture**

```txt
Node process A
  └── RelayRoomAdapter
        ├── local RoomManager behavior
        └── relay publish

Node process B
  └── RelayRoomAdapter
        ├── local RoomManager behavior
        └── relay receive -> local broadcast
```

## **Template**

```js
class RelayAdapter extends RoomManager {
  constructor(relay, nodeId) {
    super();

    this.relay = relay;
    this.nodeId = nodeId;

    this.relay.subscribe((packet) => {
      this.#onRelay(packet);
    });
  }

  broadcast(room, message, senderSocket = null) {
    super.broadcast(room, message, senderSocket);

    this.relay.publish({
      type: 'room:broadcast',
      nodeId: this.nodeId,
      room,
      message
    });
  }

  #onRelay(packet) {
    if (!packet || packet.type !== 'room:broadcast') return;
    if (packet.nodeId === this.nodeId) return;

    super.broadcast(packet.room, packet.message, null);
  }
}
```

## **Operational Notes**

| Concern                 | Guidance                                             |
| ----------------------- | ---------------------------------------------------- |
| Local delivery          | Preserve `super.broadcast()`                         |
| Loop protection         | Include and check `nodeId`                           |
| Distributed presence    | Build separately                                     |
| Remote sender exclusion | Usually `null` unless sender can be resolved locally |
| Relay readiness         | Adapter-specific concern                             |

---

# **20. Common Integration Mistakes**

| Mistake                                            | Why It Fails                               | Safer Pattern                         |
| -------------------------------------------------- | ------------------------------------------ | ------------------------------------- |
| Passing untrusted room names directly to `join()`  | No authorization or validation exists      | Validate and authorize first          |
| Expecting `broadcast()` to serialize               | It forwards raw messages                   | Serialize before broadcast            |
| Passing socket ID as sender                        | Sender exclusion requires object reference | Pass the socket object                |
| Expecting `join()` to be chainable                 | It returns `undefined`                     | Call methods separately               |
| Treating `size(room)` as global                    | Manager is local-only                      | Label as local or use presence layer  |
| Mutating `rooms.rooms` directly                    | Can corrupt `Map<room, Set<socket>>` shape | Use public methods                    |
| Assuming broadcast catches errors                  | `rawSend()` errors propagate               | Use best-effort wrapper if needed     |
| Sharing one manager across tenants unintentionally | Room names collide                         | Prefix rooms or use separate managers |

---

# **21. Integration Checklist**

Before deploying a consumer integration, verify:

| Check                                           | Required Decision            |
| ----------------------------------------------- | ---------------------------- |
| Are room names normalized?                      | Yes, for app-facing rooms    |
| Are joins authorized?                           | Yes                          |
| Are broadcasts authorized?                      | Yes                          |
| Is sender included or excluded intentionally?   | Yes                          |
| Are messages serialized before room broadcast?  | Yes, for event clients       |
| Is disconnect cleanup wired?                    | Yes, call `leaveAll(socket)` |
| Are failed sends handled according to policy?   | Yes                          |
| Are metrics labeled local?                      | Yes                          |
| Are namespaces isolated with separate managers? | Yes, if needed               |
| Is cross-node relay handled by an adapter?      | Yes, if needed               |
| Is distributed presence separate?               | Yes, if needed               |

---

# **22. Chapter Summary**

`RoomManager` is easiest to integrate safely when treated as a narrow local primitive. Use it directly for local room fan-out, or wrap it to add application-specific validation, authorization, event packet creation, metrics, best-effort delivery, namespace scoping, or relay behavior. Every integration should preserve the base rules: members are socket object references, sender exclusion uses object identity, messages are forwarded unchanged, broadcasts are local unless an adapter adds relay, and cleanup requires `leaveAll(socket)` when a socket disconnects.

Reply: “Begin Chapter 19” to continue.

# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 1 — Overview, Scope, and Mental Model**

## *(Production-Grade, Enterprise-Level Documentation)*

# **1. Module Summary**

`src/ws/skins/events/room-manager.js` defines `RoomManager`, the local in-memory room membership and broadcast adapter used by RawNode WebSocket’s event layer. It stores a `Map` of room names to `Set<EventSocket>` members, supports joining and leaving rooms, exposes membership inspection helpers, and broadcasts raw messages to room members by calling each socket’s `rawSend(message)` method. This module is local-only: it does not implement Redis relay, distributed room presence, namespace scoping, acknowledgements, JSON packet creation, authorization, or WebSocket frame handling. Source basis: `RoomManager` implementation. 

---

# **2. Table of Contents**

| Chapter | Title                                            | Coverage                                                                          |
| ------: | ------------------------------------------------ | --------------------------------------------------------------------------------- |
|       1 | Overview, Scope, and Mental Model                | Purpose, scope, lifecycle, integration points, quick start                        |
|       2 | Public API Reference                             | `RoomManager`, constructor, methods, return values, state changes                 |
|       3 | Room State, Broadcast Semantics, and Integration | Internal `Map`, `Set<EventSocket>`, `rawSend()`, sender exclusion                 |
|       4 | Recipes                                          | Local rooms, broadcasts, sender exclusion, cleanup, test doubles, namespace usage |
|       5 | Performance, Safety, and Compatibility           | Complexity, memory behavior, local-only limits, runtime assumptions               |
|       6 | Troubleshooting and FAQ                          | Debug matrix, common mistakes, direct questions                                   |
|       7 | Reference Appendix                               | API summary, behavior checklist, non-implemented features                         |

---

# **3. What This Module Does**

`RoomManager` provides a small local room registry:

```js
export class RoomManager {
  constructor() {
    this.rooms = new Map(); // room -> Set<EventSocket>
  }
}
```

It manages:

| Capability                    |                     Implemented? | Behavior                                                                     |
| ----------------------------- | -------------------------------: | ---------------------------------------------------------------------------- |
| Join a socket to a room       |                      ✅ Confirmed | Creates a `Set` for the room if missing, then adds the socket                |
| Leave a socket from one room  |                      ✅ Confirmed | Removes socket and deletes empty room                                        |
| Leave a socket from all rooms |                      ✅ Confirmed | Iterates all rooms and removes the socket                                    |
| Check membership              |                      ✅ Confirmed | Returns `true` only if the room exists and contains the socket               |
| Count room members            |                      ✅ Confirmed | Returns room `Set.size`, or `0` if the room does not exist                   |
| List room members             |                      ✅ Confirmed | Returns `Array.from(set)`, or `[]` if missing                                |
| List all room names           |                      ✅ Confirmed | Returns `Array.from(this.rooms.keys())`                                      |
| Broadcast raw message         |                      ✅ Confirmed | Calls `socket.rawSend(message)` for each room member                         |
| Exclude sender from broadcast |                      ✅ Confirmed | Skips `senderSocket` when provided                                           |
| Redis / distributed relay     | ❌ Not implemented in this module | Implemented separately by `RedisClusterAdapter`, which extends `RoomManager` |
| JSON event packet encoding    | ❌ Not implemented in this module | Caller must provide the raw message                                          |
| Ack handling                  | ❌ Not implemented in this module | Ack behavior belongs to `EventSocket`                                        |
| WebSocket frame handling      | ❌ Not implemented in this module | Core frames belong to `WebSocketConnection`                                  |

---

# **4. Where It Sits in the RawNode WebSocket Stack**

`RoomManager` is part of the **event skin** layer, not the core WebSocket protocol layer.

It does not parse frames, negotiate handshakes, compress messages, or inspect JSON envelopes. It only manages local room membership and forwards already-prepared messages through `rawSend()`.

```txt
HTTP Upgrade / RFC 6455 Handshake
        │
        ▼
WebSocketConnection
        │
        ▼
EventSocket
        │
        ├── socket.join(room)
        │       └── rooms.join(room, socket)
        │
        ├── socket.leave(room)
        │       └── rooms.leave(room, socket)
        │
        ├── socket.leaveAll()
        │       └── rooms.leaveAll(socket)
        │
        └── socket.to(room).emit(event, data)
                └── rooms.broadcast(room, rawJsonPacket, senderSocket)

RoomManager
  └── Map<room, Set<EventSocket>>
```

> Note
> `RoomManager.broadcast()` sends the `message` exactly as received. It does not serialize `[event, data]`, does not validate JSON, and does not normalize payloads.

---

# **5. Public Export**

| Export        | Type    | Purpose                                                | Stable?         |
| ------------- | ------- | ------------------------------------------------------ | --------------- |
| `RoomManager` | `class` | Local in-memory room registry and raw broadcast helper | ✅ Public export |

The module exports only `RoomManager`.

```js
import { RoomManager } from './skins/events/room-manager.js';
```

No default export is defined.

---

# **6. When to Use It**

Use `RoomManager` when you need local, in-process room membership for `EventSocket` instances.

Good fits:

| Scenario                                                           | Use `RoomManager`? | Why                                                                         |
| ------------------------------------------------------------------ | -----------------: | --------------------------------------------------------------------------- |
| Local chat room broadcast inside one Node.js process               |              ✅ Yes | It tracks sockets in memory and forwards raw messages                       |
| Per-namespace room management inside `RealtimeIO`                  |              ✅ Yes | `Namespace` creates a `RoomManager` for room-local broadcasts               |
| Unit testing room membership behavior                              |              ✅ Yes | The API is small and easy to test with fake sockets                         |
| Sender-excluded broadcast, such as “send to everyone else in room” |              ✅ Yes | `broadcast(room, message, senderSocket)` skips the sender                   |
| Distributed broadcasts across multiple Node.js processes           |               ❌ No | Use the Redis room adapter instead                                          |
| Cluster-wide presence tracking                                     |               ❌ No | This module has no distributed presence model                               |
| Direct socket routing by ID across nodes                           |               ❌ No | This module only broadcasts to sockets currently present in its local `Map` |
| Event packet encoding / decoding                                   |               ❌ No | Use event protocol or `EventSocket` paths for packet behavior               |

---

# **7. When Not to Use It**

Do not use this module as a complete realtime server. It is a room registry only.

It does not provide:

| Feature                                | Status                                                             |
| -------------------------------------- | ------------------------------------------------------------------ |
| WebSocket handshake handling           | ❌ Not implemented                                                  |
| Frame parsing                          | ❌ Not implemented                                                  |
| JSON event validation                  | ❌ Not implemented                                                  |
| Middleware authorization               | ❌ Not implemented                                                  |
| Namespace resolution                   | ❌ Not implemented                                                  |
| Ack callback tracking                  | ❌ Not implemented                                                  |
| Backpressure buffering                 | ❌ Not implemented directly                                         |
| Redis Pub/Sub relay                    | ❌ Not implemented in this module                                   |
| Distributed room membership            | ❌ Not implemented                                                  |
| Automatic disconnect cleanup by itself | ❌ Caller must call `leaveAll(socket)` or use `EventSocket` cleanup |

> Warning
> `RoomManager` assumes each room member has a callable `rawSend(message)` method. If a stored socket does not implement `rawSend`, `broadcast()` can throw at runtime.

---

# **8. Mental Model**

A room is just a key in a `Map`.

A room’s members are stored in a JavaScript `Set`.

```txt
RoomManager.rooms
│
├── "lobby"      -> Set(socketA, socketB, socketC)
├── "support"    -> Set(socketB)
└── "game:42"    -> Set(socketA, socketD)
```

Joining is idempotent because `Set.add(socket)` stores the same object reference only once.

Leaving removes the object reference from the room’s set.

When a room becomes empty, the module deletes the room key entirely.

Broadcasting loops over the current set and calls:

```js
socket.rawSend(message);
```

If `senderSocket` is provided, that exact object reference is skipped:

```js
if (senderSocket && socket === senderSocket) continue;
```

---

# **9. Lifecycle**

## **9.1 Create**

```js
const rooms = new RoomManager();
```

Initial state:

```txt
rooms.rooms = Map(0)
```

## **9.2 Join**

```js
rooms.join('lobby', socket);
```

State:

```txt
"lobby" -> Set(socket)
```

## **9.3 Broadcast**

```js
rooms.broadcast('lobby', JSON.stringify(['chat', { text: 'hello' }]));
```

Effect:

```txt
socket.rawSend(message)
```

## **9.4 Leave One Room**

```js
rooms.leave('lobby', socket);
```

If the room becomes empty, it is removed from `rooms.rooms`.

## **9.5 Leave All Rooms**

```js
rooms.leaveAll(socket);
```

The socket is removed from every room set that contains it.

---

# **10. Quick Start**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

const alice = {
  id: 'alice',
  rawSend(message) {
    console.log('alice received:', message);
  }
};

const bob = {
  id: 'bob',
  rawSend(message) {
    console.log('bob received:', message);
  }
};

rooms.join('lobby', alice);
rooms.join('lobby', bob);

const packet = JSON.stringify(['chat:message', { text: 'hello lobby' }]);

rooms.broadcast('lobby', packet);
```

Output:

```txt
alice received: ["chat:message",{"text":"hello lobby"}]
bob received: ["chat:message",{"text":"hello lobby"}]
```

Sender-excluded broadcast:

```js
rooms.broadcast(
  'lobby',
  JSON.stringify(['chat:message', { text: 'sent by alice' }]),
  alice
);
```

Only `bob.rawSend(...)` is called.

---

# **11. Minimal Integration with `EventSocket`**

`EventSocket` uses room manager methods through its own API:

```js
socket.join(room);
socket.leave(room);
socket.leaveAll();
socket.to(room).emit(event, data);
```

The relevant flow is:

```txt
EventSocket.join(room)
  -> RoomManager.join(room, socket)

EventSocket.leave(room)
  -> RoomManager.leave(room, socket)

EventSocket.to(room).emit(event, data)
  -> JSON.stringify([event, data])
  -> RoomManager.broadcast(room, msg, senderSocket)
```

`RoomManager` does not know about `EventSocket.emit()`, reserved events, acknowledgements, or middleware. It only receives a socket object and later calls `rawSend()`.

---

# **12. API Surface Preview**

Full method-level documentation appears in Chapter 2.

| Member                                          | Kind                  | Purpose                       | Returns                | Notes                           |
| ----------------------------------------------- | --------------------- | ----------------------------- | ---------------------- | ------------------------------- |
| `constructor()`                                 | Constructor           | Initializes `this.rooms`      | `RoomManager` instance | Creates `Map`                   |
| `rooms`                                         | Public instance field | Room registry                 | `Map`                  | `room -> Set<EventSocket>`      |
| `join(room, socket)`                            | Method                | Add socket to room            | `undefined`            | Creates room if missing         |
| `leave(room, socket)`                           | Method                | Remove socket from room       | `undefined`            | Deletes empty room              |
| `leaveAll(socket)`                              | Method                | Remove socket from every room | `undefined`            | Iterates all rooms              |
| `has(room, socket)`                             | Method                | Test membership               | `boolean`              | Object-reference based          |
| `size(room)`                                    | Method                | Count members                 | `number`               | Missing room returns `0`        |
| `members(room)`                                 | Method                | List members                  | `Array`                | Missing room returns `[]`       |
| `allRooms()`                                    | Method                | List room names               | `Array`                | Uses map keys                   |
| `broadcast(room, message, senderSocket = null)` | Method                | Send raw message to members   | `undefined`            | Calls `socket.rawSend(message)` |

---

# **13. Runtime Assumptions**

`RoomManager` itself uses only standard JavaScript built-ins:

| Runtime Feature       | Used? | Notes                                    |
| --------------------- | ----: | ---------------------------------------- |
| `Map`                 | ✅ Yes | Stores room membership                   |
| `Set`                 | ✅ Yes | Stores sockets per room                  |
| `Array.from()`        | ✅ Yes | Used for `members()` and `allRooms()`    |
| `EventEmitter`        |  ❌ No | This module does not extend or import it |
| `Buffer`              |  ❌ No | Messages are passed through unchanged    |
| Node HTTP server      |  ❌ No | Not used here                            |
| Browser WebSocket API |  ❌ No | Not used here                            |

> Note
> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

---

# **14. Security and Safety Snapshot**

`RoomManager` is intentionally small, but it has operational safety implications:

| Topic                  | Behavior                                                              |
| ---------------------- | --------------------------------------------------------------------- |
| Authentication         | ❌ Not implemented                                                     |
| Authorization          | ❌ Not implemented                                                     |
| Room name validation   | ❌ Not implemented                                                     |
| Message validation     | ❌ Not implemented                                                     |
| Sender exclusion       | ✅ Implemented by object identity                                      |
| Cleanup of empty rooms | ✅ Implemented                                                         |
| Cleanup on disconnect  | ⚠️ Caller responsibility, usually handled by `EventSocket.leaveAll()` |
| Backpressure           | ❌ Not managed directly; delegated to `socket.rawSend()`               |
| Serialization          | ❌ Not performed; caller supplies raw message                          |

> Warning
> Because room names are accepted as-is, callers should normalize or validate room identifiers before calling `join()`, `leave()`, or `broadcast()` when room names come from clients.

---

# **15. Implementation Boundaries**

`RoomManager` is deliberately not a protocol layer.

## **Confirmed Behavior**

```js
broadcast(room, message, senderSocket = null) {
  const set = this.rooms.get(room);
  if (!set) return;

  for (const socket of set) {
    if (senderSocket && socket === senderSocket) continue;
    socket.rawSend(message);
  }
}
```

This proves:

| Behavior                                   | Confirmed |
| ------------------------------------------ | --------: |
| Missing room is a no-op                    |         ✅ |
| Broadcast iterates local room members only |         ✅ |
| Sender socket is skipped when provided     |         ✅ |
| Message is passed directly to `rawSend()`  |         ✅ |
| No return value is produced                |         ✅ |
| No try/catch protects `rawSend()` failures |         ✅ |

---

# **16. Chapter Summary**

`RoomManager` is the local in-memory room adapter for RawNode WebSocket’s event layer. It stores room membership as `Map<room, Set<socket>>`, supports join/leave/inspection helpers, deletes empty rooms, and broadcasts raw messages through `socket.rawSend(message)`. It is intentionally local-only and does not implement Redis relay, distributed presence, JSON packet encoding, ack handling, authorization, or WebSocket protocol behavior.

Reply: “Begin Chapter 2” to continue.

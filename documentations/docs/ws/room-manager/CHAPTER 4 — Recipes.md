# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 4 — Recipes**

## *(Production-Grade, Enterprise-Level Documentation)*

# **1. Chapter Summary**

This chapter provides practical, copy/paste-ready recipes for using `RoomManager` safely and predictably. Every recipe stays within what the module actually implements: a local `Map` of rooms, `Set`-based socket membership, membership inspection, room cleanup, and raw broadcast delivery through `socket.rawSend(message)`. `RoomManager` does not encode event packets, perform authorization, catch send errors, track acknowledgements, manage distributed presence, or relay across Redis by itself. 

---

# **2. Recipe Index**

|  # | Recipe                                         | Primary API                              |
| -: | ---------------------------------------------- | ---------------------------------------- |
|  1 | Create a local room manager with test sockets  | `new RoomManager()`                      |
|  2 | Join sockets and inspect room state            | `join()`, `has()`, `size()`, `members()` |
|  3 | Use idempotent joins safely                    | `join()`, `size()`                       |
|  4 | Broadcast a raw event packet to a room         | `broadcast()`                            |
|  5 | Broadcast to everyone except the sender        | `broadcast(room, message, senderSocket)` |
|  6 | Leave one room and rely on empty-room cleanup  | `leave()`                                |
|  7 | Clean up a socket from all rooms on disconnect | `leaveAll()`                             |
|  8 | Use a per-socket direct room                   | `join(socket.id, socket)`                |
|  9 | Keep namespace room registries separate        | one `RoomManager` per namespace          |
| 10 | Wrap broadcast for safer error handling        | `members()`, `leave()`                   |
| 11 | Snapshot members before broadcasting           | `members()`                              |
| 12 | Unit-test room behavior with fake sockets      | all core methods                         |

---

# **3. Recipe 1 — Create a Local Room Manager with Test Sockets**

## **Scenario**

You want to use `RoomManager` directly in tests, examples, or a small local event layer.

## **Code**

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

## **Explanation**

`RoomManager` stores room membership in `this.rooms`, initialized as `new Map()`. A room is created when `join(room, socket)` is called for a room that does not already exist. Broadcast delivery calls `socket.rawSend(message)` on every socket in the room. 

## **Gotchas**

| Gotcha                                  | Why it matters                                         |
| --------------------------------------- | ------------------------------------------------------ |
| Socket objects must provide `rawSend()` | `broadcast()` calls `socket.rawSend(message)` directly |
| The message is forwarded unchanged      | `RoomManager` does not serialize or validate it        |
| This is local-only                      | The base manager does not relay to other processes     |

## **Best Practice**

Use fake sockets with a `sent` array for deterministic tests.

---

# **4. Recipe 2 — Join Sockets and Inspect Room State**

## **Scenario**

You need to confirm whether a socket is in a room, count members, and list current members.

## **Code**

```js
const rooms = new RoomManager();

const alice = { id: 'alice', rawSend() {} };
const bob = { id: 'bob', rawSend() {} };

rooms.join('lobby', alice);
rooms.join('lobby', bob);

console.log(rooms.has('lobby', alice)); // true
console.log(rooms.has('lobby', bob));   // true
console.log(rooms.has('lobby', {}));    // false

console.log(rooms.size('lobby'));       // 2
console.log(rooms.members('lobby'));    // [alice, bob]
console.log(rooms.allRooms());          // ["lobby"]
```

## **Explanation**

`has(room, socket)` returns `true` only when the room exists and the exact socket reference exists in the room set. `size(room)` returns the set size or `0` for a missing room. `members(room)` returns `Array.from(set)` or `[]`. `allRooms()` returns `Array.from(this.rooms.keys())`. 

## **Gotchas**

| Gotcha                                    | Example                                                               |
| ----------------------------------------- | --------------------------------------------------------------------- |
| Socket identity is reference-based        | `{ id: 'alice' }` is not the same object as another `{ id: 'alice' }` |
| `members()` returns an array snapshot     | Mutating the array does not remove sockets from the room              |
| Room key identity follows `Map` semantics | Object room keys are reference-based                                  |

## **Best Practice**

Use stable string room names and keep the original socket object reference available for cleanup.

---

# **5. Recipe 3 — Use Idempotent Joins Safely**

## **Scenario**

A higher-level flow may call `join()` more than once for the same socket and room. You want to avoid duplicate deliveries.

## **Code**

```js
const rooms = new RoomManager();

const socket = {
  id: 'user-1',
  sent: [],
  rawSend(message) {
    this.sent.push(message);
  }
};

rooms.join('lobby', socket);
rooms.join('lobby', socket);
rooms.join('lobby', socket);

console.log(rooms.size('lobby')); // 1

rooms.broadcast('lobby', 'only once');

console.log(socket.sent); // ["only once"]
```

## **Explanation**

Room membership uses a JavaScript `Set`. Adding the same object reference multiple times does not create duplicates. The implementation calls `this.rooms.get(room).add(socket)`, so idempotence comes from `Set.add()`. 

## **Gotchas**

| Gotcha                                                | Why                                                           |
| ----------------------------------------------------- | ------------------------------------------------------------- |
| Idempotence only applies to the same object reference | Two separate objects with the same `id` are different members |
| `RoomManager` does not deduplicate by `socket.id`     | The code does not inspect `id`                                |

## **Best Practice**

Store and reuse the same socket object for the lifetime of the connection.

---

# **6. Recipe 4 — Broadcast a Raw Event Packet to a Room**

## **Scenario**

You want to send a JSON event envelope to every socket in a room.

## **Code**

```js
const rooms = new RoomManager();

const alice = {
  rawSend(message) {
    console.log('alice received:', message);
  }
};

const bob = {
  rawSend(message) {
    console.log('bob received:', message);
  }
};

rooms.join('lobby', alice);
rooms.join('lobby', bob);

const packet = JSON.stringify([
  'chat:message',
  { text: 'hello lobby' }
]);

rooms.broadcast('lobby', packet);
```

## **Output**

```txt
alice received: ["chat:message",{"text":"hello lobby"}]
bob received: ["chat:message",{"text":"hello lobby"}]
```

## **Explanation**

`RoomManager.broadcast(room, message)` looks up the room set and calls `socket.rawSend(message)` for each member. It does not create the packet. The JSON envelope shown above is prepared by application code. 

At the higher event layer, `EventSocket.to(room).emit(event, data)` creates the same `[event, data]` shape with `JSON.stringify([event, data])` and then calls `this.rooms.broadcast(room, msg, this)`. 

## **Gotchas**

| Gotcha                                         | Why                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------- |
| `broadcast()` does not call `JSON.stringify()` | Caller must prepare the message                                                 |
| No ack ID is added                             | Room broadcast path shown in `EventSocket.to(room).emit()` uses `[event, data]` |
| No event validation occurs                     | Reserved event checks are outside `RoomManager`                                 |

## **Best Practice**

Create packet strings at the event-socket or namespace layer, then pass only finalized messages into `RoomManager.broadcast()`.

---

# **7. Recipe 5 — Broadcast to Everyone Except the Sender**

## **Scenario**

A socket sends a message to a room and should not receive its own broadcast.

## **Code**

```js
const rooms = new RoomManager();

const alice = {
  id: 'alice',
  sent: [],
  rawSend(message) {
    this.sent.push(message);
  }
};

const bob = {
  id: 'bob',
  sent: [],
  rawSend(message) {
    this.sent.push(message);
  }
};

rooms.join('lobby', alice);
rooms.join('lobby', bob);

const msg = JSON.stringify(['chat:message', { from: 'alice', text: 'hi' }]);

rooms.broadcast('lobby', msg, alice);

console.log(alice.sent); // []
console.log(bob.sent);   // ['["chat:message",{"from":"alice","text":"hi"}]']
```

## **Explanation**

The third argument, `senderSocket`, is optional. When provided, `broadcast()` skips the exact socket object reference:

```js
if (senderSocket && socket === senderSocket) continue;
```

This behavior is used by `EventSocket.to(room).emit(event, data)`, which passes `this` as the sender.  

## **Gotchas**

| Gotcha                                 | Why                                                 |
| -------------------------------------- | --------------------------------------------------- |
| Sender exclusion is by object identity | Matching `socket.id` is not enough                  |
| Falsy sender values exclude nobody     | `null`, `undefined`, or `false` do not skip members |
| Missing room is a no-op                | No message is sent and no room is created           |

## **Best Practice**

Pass the same socket instance that was originally joined to the room.

---

# **8. Recipe 6 — Leave One Room and Rely on Empty-Room Cleanup**

## **Scenario**

A socket leaves a room, and the room should disappear automatically when it has no members.

## **Code**

```js
const rooms = new RoomManager();

const alice = { id: 'alice', rawSend() {} };
const bob = { id: 'bob', rawSend() {} };

rooms.join('lobby', alice);
rooms.join('lobby', bob);

rooms.leave('lobby', alice);

console.log(rooms.size('lobby'));     // 1
console.log(rooms.has('lobby', bob)); // true

rooms.leave('lobby', bob);

console.log(rooms.size('lobby'));     // 0
console.log(rooms.allRooms());        // []
```

## **Explanation**

`leave(room, socket)` returns immediately when the room does not exist. Otherwise, it removes the socket from the set and deletes the room key when `set.size === 0`. 

## **Gotchas**

| Gotcha                                                          | Why                                               |
| --------------------------------------------------------------- | ------------------------------------------------- |
| Leaving does not disconnect the socket                          | It only mutates room membership                   |
| Empty room cleanup only runs through `leave()` and `leaveAll()` | Direct `rooms.rooms` mutation can bypass cleanup  |
| Missing room is safe                                            | `leave()` no-ops when the room key does not exist |

## **Best Practice**

Use `leave()` for intentional one-room removal, not for full disconnect cleanup.

---

# **9. Recipe 7 — Clean Up a Socket from All Rooms on Disconnect**

## **Scenario**

A socket disconnects and must be removed from every room it joined.

## **Code**

```js
const rooms = new RoomManager();

const socket = { id: 'socket-1', rawSend() {} };

rooms.join('lobby', socket);
rooms.join('support', socket);
rooms.join('user:socket-1', socket);

function onDisconnect(socket) {
  rooms.leaveAll(socket);
}

onDisconnect(socket);

console.log(rooms.has('lobby', socket));         // false
console.log(rooms.has('support', socket));       // false
console.log(rooms.has('user:socket-1', socket)); // false
```

## **Explanation**

`leaveAll(socket)` iterates all `[room, set]` entries, removes the socket from every set that contains it, and deletes each room that becomes empty. 

`EventSocket` wires this cleanup into its core connection close listener: on `conn.close`, it calls `this.leaveAll()` and emits `disconnect`. 

## **Gotchas**

| Gotcha                                                | Why                                            |
| ----------------------------------------------------- | ---------------------------------------------- |
| `RoomManager` does not listen for socket close events | Direct users must call `leaveAll()` themselves |
| Closed sockets are not pruned during `broadcast()`    | Cleanup must be explicit                       |
| `leaveAll()` does not close the socket                | It only removes membership references          |

## **Best Practice**

Treat `leaveAll(socket)` as required cleanup when using `RoomManager` outside `EventSocket`.

---

# **10. Recipe 8 — Use a Per-Socket Direct Room**

## **Scenario**

You want a room that targets exactly one socket, usually by socket ID.

## **Code**

```js
const rooms = new RoomManager();

const socket = {
  id: 'abc123',
  sent: [],
  rawSend(message) {
    this.sent.push(message);
  }
};

// Direct room
rooms.join(socket.id, socket);

rooms.broadcast(
  socket.id,
  JSON.stringify(['direct:notice', { text: 'private message' }])
);

console.log(socket.sent);
// ['["direct:notice",{"text":"private message"}]']
```

## **Explanation**

`RoomManager` does not have a special direct-message API. A direct room is just a room whose key happens to be the socket ID.

`RealtimeIO` uses this idea when creating sockets: it attempts to call `socket.join(socket.id)` to ensure a per-socket direct room for routing. 

## **Gotchas**

| Gotcha                                | Why                                                          |
| ------------------------------------- | ------------------------------------------------------------ |
| Direct room names are not protected   | Any caller with access to the manager can join the same room |
| This is not cross-node direct routing | Base `RoomManager` is local-only                             |
| No authorization exists here          | Validate direct-room access outside this module              |

## **Best Practice**

Use direct rooms as an implementation detail of a higher-level socket or namespace layer.

---

# **11. Recipe 9 — Keep Namespace Room Registries Separate**

## **Scenario**

You are building namespace-like behavior and need room names to be isolated per namespace.

## **Code**

```js
const rootRooms = new RoomManager();
const chatRooms = new RoomManager();

const rootSocket = { id: 'root-1', sent: [], rawSend(msg) { this.sent.push(msg); } };
const chatSocket = { id: 'chat-1', sent: [], rawSend(msg) { this.sent.push(msg); } };

rootRooms.join('lobby', rootSocket);
chatRooms.join('lobby', chatSocket);

rootRooms.broadcast('lobby', JSON.stringify(['notice', { nsp: '/' }]));

console.log(rootSocket.sent.length); // 1
console.log(chatSocket.sent.length); // 0
```

## **Explanation**

`RoomManager` has no namespace field. Namespace isolation is achieved by using a separate `RoomManager` instance per namespace.

`RealtimeIO` follows this pattern in its internal namespace facade: each `Namespace` creates `this.rooms = new RoomManager()` and `this.sockets = new Map()`. 

## **Gotchas**

| Gotcha                                                  | Why                                                 |
| ------------------------------------------------------- | --------------------------------------------------- |
| Same room name in different managers is unrelated       | Each manager has its own `Map`                      |
| `RoomManager` does not inspect `socket.nsp`             | Namespace policy is external                        |
| Sharing one manager across namespaces merges room state | Use separate managers unless merging is intentional |

## **Best Practice**

Create one room manager per namespace or tenant boundary when room names should not overlap.

---

# **12. Recipe 10 — Wrap Broadcast for Safer Error Handling**

## **Scenario**

You want one broken socket to not stop delivery to other sockets.

## **Code**

```js
function safeBroadcast(rooms, room, message, senderSocket = null) {
  for (const socket of rooms.members(room)) {
    if (senderSocket && socket === senderSocket) continue;

    try {
      socket.rawSend(message);
    } catch (err) {
      // Application-specific policy:
      // remove the broken socket from this room.
      rooms.leave(room, socket);
    }
  }
}

const rooms = new RoomManager();

const broken = {
  id: 'broken',
  rawSend() {
    throw new Error('send failed');
  }
};

const healthy = {
  id: 'healthy',
  sent: [],
  rawSend(message) {
    this.sent.push(message);
  }
};

rooms.join('lobby', broken);
rooms.join('lobby', healthy);

safeBroadcast(rooms, 'lobby', 'hello');

console.log(healthy.sent); // ["hello"]
console.log(rooms.has('lobby', broken)); // false
```

## **Explanation**

Built-in `broadcast()` does not catch errors. It calls `socket.rawSend(message)` directly inside a loop. If `rawSend()` throws, the exception propagates to the caller and may stop later sends. This recipe intentionally wraps broadcast behavior with application-specific error handling. 

## **Gotchas**

| Gotcha                               | Why                                                                     |
| ------------------------------------ | ----------------------------------------------------------------------- |
| This wrapper changes module behavior | Built-in `broadcast()` does not remove failed sockets                   |
| Error policy is application-specific | Removing, logging, retrying, or disconnecting are outside `RoomManager` |
| `members()` snapshots the room first | The wrapper does not iterate the live set directly                      |

## **Best Practice**

Use the built-in `broadcast()` when raw failures should propagate. Use a wrapper only when your application has a clear failure policy.

---

# **13. Recipe 11 — Snapshot Members Before Broadcasting**

## **Scenario**

You need stable iteration even if `rawSend()` or external code mutates room membership during delivery.

## **Code**

```js
function snapshotBroadcast(rooms, room, message, senderSocket = null) {
  const members = rooms.members(room);

  for (const socket of members) {
    if (senderSocket && socket === senderSocket) continue;
    socket.rawSend(message);
  }
}

const rooms = new RoomManager();

const alice = {
  id: 'alice',
  sent: [],
  rawSend(message) {
    this.sent.push(message);
  }
};

const bob = {
  id: 'bob',
  sent: [],
  rawSend(message) {
    this.sent.push(message);
    rooms.leave('lobby', bob);
  }
};

rooms.join('lobby', alice);
rooms.join('lobby', bob);

snapshotBroadcast(rooms, 'lobby', 'hello');

console.log(alice.sent); // ["hello"]
console.log(bob.sent);   // ["hello"]
```

## **Explanation**

Built-in `broadcast()` iterates the live room `Set` directly. `members(room)` returns `Array.from(set)`, which creates a snapshot array. Using `members()` before delivery avoids relying on live `Set` iteration while the room is being mutated. 

## **Gotchas**

| Gotcha                                                              | Why                                      |
| ------------------------------------------------------------------- | ---------------------------------------- |
| Snapshot delivery can send to sockets that leave after the snapshot | The array already contains the reference |
| Snapshotting adds allocation                                        | `Array.from(set)` creates a new array    |
| Built-in `broadcast()` does not snapshot                            | This is a wrapper pattern                |

## **Best Practice**

Use snapshot broadcasting only when reentrant room mutation is expected and stable iteration matters.

---

# **14. Recipe 12 — Unit-Test Room Behavior with Fake Sockets**

## **Scenario**

You want deterministic tests for joins, leaves, sender exclusion, and cleanup.

## **Code**

```js
import assert from 'node:assert/strict';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

function fakeSocket(id) {
  return {
    id,
    sent: [],
    rawSend(message) {
      this.sent.push(message);
      return true;
    }
  };
}

const rooms = new RoomManager();

const alice = fakeSocket('alice');
const bob = fakeSocket('bob');

// Join
rooms.join('lobby', alice);
rooms.join('lobby', bob);

assert.equal(rooms.size('lobby'), 2);
assert.equal(rooms.has('lobby', alice), true);

// Sender exclusion
rooms.broadcast('lobby', 'msg-1', alice);

assert.deepEqual(alice.sent, []);
assert.deepEqual(bob.sent, ['msg-1']);

// Leave
rooms.leave('lobby', bob);

assert.equal(rooms.size('lobby'), 1);

// Leave all
rooms.leaveAll(alice);

assert.equal(rooms.size('lobby'), 0);
assert.deepEqual(rooms.allRooms(), []);
```

## **Explanation**

`RoomManager` has no async methods, no timers, no imported dependencies, and no event emitter behavior. That makes it straightforward to test with plain objects that implement `rawSend(message)`. 

## **Gotchas**

| Gotcha                                       | Why                             |
| -------------------------------------------- | ------------------------------- |
| Fake sockets must implement `rawSend()`      | `broadcast()` requires it       |
| Tests should assert object identity behavior | `has()` uses `Set.has(socket)`  |
| Test cleanup should call `leaveAll()`        | This mirrors disconnect cleanup |

## **Best Practice**

Keep room-manager tests separate from `EventSocket` packet parsing, ack handling, and backpressure tests. Those behaviors belong to other modules.

---

# **15. Recipe 13 — Use `EventSocket.to(room).emit()` Instead of Manual Packets**

## **Scenario**

You are already using `EventSocket` and want room broadcasts without manually building JSON packets.

## **Code**

```js
// Inside an EventSocket handler or equivalent context:
socket.join('lobby');

socket.to('lobby').emit('chat:message', {
  text: 'hello everyone else'
});
```

## **Explanation**

`EventSocket.join(room)` delegates to `this.rooms.join(room, this)` and returns the socket. `EventSocket.to(room).emit(event, data)` creates `JSON.stringify([event, data])` and calls `this.rooms.broadcast(room, msg, this)`, which excludes the sender. 

## **Gotchas**

| Gotcha                                                    | Why                                                                                                                      |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| This emits to everyone else, not the sender               | `EventSocket` passes itself as `senderSocket`                                                                            |
| No acknowledgement callback is included in this room path | The packet is `[event, data]`                                                                                            |
| Reserved-event checks are not performed by `RoomManager`  | `EventSocket.emit()` handles reserved outbound events for direct emits, but `to(room).emit()` builds the packet directly |

## **Best Practice**

Use `EventSocket.to(room).emit()` for normal application room broadcasts when you are already in the event-socket layer.

---

# **16. Recipe 14 — Use Namespace-Level `to(room).emit()` for Server-Originated Broadcasts**

## **Scenario**

A namespace wants to broadcast a message to a room without excluding any sender.

## **Code**

```js
// Namespace-style usage:
io.of('/chat').to('lobby').emit('server:notice', {
  text: 'maintenance starts soon'
});
```

## **Explanation**

In `RealtimeIO`, each namespace owns a `RoomManager`. Namespace-level `to(room).emit(event, data)` creates `JSON.stringify([event, data])` and calls `this.rooms.broadcast(room, msg, null)`. Because `senderSocket` is `null`, no socket is excluded. 

## **Gotchas**

| Gotcha                                                  | Why                                             |
| ------------------------------------------------------- | ----------------------------------------------- |
| Namespace broadcast excludes nobody                     | Sender argument is `null`                       |
| Namespace room state is local to that namespace manager | Each namespace creates its own `RoomManager`    |
| Base `RoomManager` remains local-only                   | Cross-node relay requires another adapter layer |

## **Best Practice**

Use namespace-level broadcast for server-originated notifications where every local room member should receive the message.

---

# **17. Recipe 15 — Prevent Room Name Collisions with Application Prefixes**

## **Scenario**

You have multiple room categories and want predictable names.

## **Code**

```js
function userRoom(userId) {
  return `user:${userId}`;
}

function projectRoom(projectId) {
  return `project:${projectId}`;
}

function tenantLobby(tenantId) {
  return `tenant:${tenantId}:lobby`;
}

const rooms = new RoomManager();

rooms.join(userRoom('u1'), socket);
rooms.join(projectRoom('p9'), socket);
rooms.join(tenantLobby('acme'), socket);
```

## **Explanation**

`RoomManager` accepts the `room` argument directly as a `Map` key. It does not normalize, validate, prefix, or scope room names. 

## **Gotchas**

| Gotcha                               | Why                                                        |
| ------------------------------------ | ---------------------------------------------------------- |
| Raw room names can collide           | `"lobby"` may mean different things in different app areas |
| Object room keys are reference-based | Prefer strings for predictable lookup                      |
| No authorization happens here        | Room access policy belongs outside the module              |

## **Best Practice**

Use explicit string prefixes for tenant, user, project, game, support, and system rooms.

---

# **18. Recipe 16 — Avoid Direct `rooms.rooms` Mutation in Application Code**

## **Scenario**

You are tempted to manipulate the internal `Map` directly.

## **Code**

```js
const rooms = new RoomManager();

const socket = { id: 's1', rawSend() {} };

// Preferred:
rooms.join('lobby', socket);

// Avoid in application code:
rooms.rooms.set('broken', []);
```

## **Explanation**

`rooms.rooms` is publicly reachable because it is a normal instance field. However, all documented behaviors assume room values are `Set` instances. The methods create sets, add sockets, delete sockets, and delete empty rooms. Directly assigning incompatible values can break methods that expect `set.has()`, `set.delete()`, `set.size`, or iteration. 

## **Gotchas**

| Direct Mutation                        | Possible Breakage                                     |
| -------------------------------------- | ----------------------------------------------------- |
| `rooms.rooms.set('x', [])`             | `leaveAll()` expects `set.has()` and `set.delete()`   |
| `rooms.rooms.get('x').add({})`         | `broadcast()` may fail because `rawSend()` is missing |
| Manual deletion without cleanup policy | Higher-level state can drift                          |

## **Best Practice**

Use `join()`, `leave()`, `leaveAll()`, `members()`, and `broadcast()` unless you are writing controlled tests or an adapter.

---

# **19. Recipe Design Boundaries**

The following are intentionally not included as `RoomManager` recipes because this module does not implement them:

| Desired Behavior               | Correct Layer                                |
| ------------------------------ | -------------------------------------------- |
| Ack-based room broadcast       | Not implemented by `RoomManager`             |
| Packet validation              | Event protocol / `EventSocket`               |
| Reserved event enforcement     | `EventSocket` / `RealtimeIO` plugin plumbing |
| Cross-node room relay          | Redis adapter, not base `RoomManager`        |
| Distributed room presence      | Not implemented by base `RoomManager`        |
| WebSocket frame writing        | `WebSocketConnection`                        |
| Backpressure queueing          | `EventSocket.rawSend()` and core connection  |
| Authentication / authorization | Middleware or application layer              |

`RedisClusterAdapter` extends `RoomManager` and overrides `broadcast()` to broadcast locally first and then publish to Redis when ready, but that distributed relay behavior is not part of the base module documented in this chapter. 

---

# **20. Chapter Summary**

`RoomManager` recipes should stay focused on local room membership and raw message forwarding. The safe operating pattern is: create a manager, join socket objects that implement `rawSend()`, inspect membership through helper methods, broadcast finalized messages, exclude senders by object identity when needed, and call `leaveAll()` during disconnect cleanup. Higher-level behaviors such as JSON packet creation, namespace scoping, reserved event handling, acknowledgements, backpressure buffering, Redis relay, and WebSocket frame handling belong to adjacent RawNode WebSocket modules, not to `RoomManager`. 

Reply: “Begin Chapter 5” to continue.

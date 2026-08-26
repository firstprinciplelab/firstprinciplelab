# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 15 — Migration, Versioning, and Compatibility Guide**

## *(Production-Grade, Enterprise-Level Documentation)*

> Note
> Some previously uploaded source files have expired from the file index. This chapter continues from the established `RoomManager` source behavior documented in Chapters 1–14. Re-upload the source bundle if fresh file-index verification is needed for later chapters.

# **1. Chapter Summary**

This chapter explains how to migrate code to, from, or around `RoomManager` without breaking its source-backed contract. The module is intentionally small and local-only:

```txt
RoomManager
  └── rooms: Map<room, Set<socket>>
        ├── join()
        ├── leave()
        ├── leaveAll()
        ├── has()
        ├── size()
        ├── members()
        ├── allRooms()
        └── broadcast()
              └── socket.rawSend(message)
```

Migration work should preserve the important invariants: room membership is object-reference based, room state is local, broadcasts forward raw messages unchanged, sender exclusion uses the exact socket object, and empty rooms are deleted after `leave()` or `leaveAll()`.

---

# **2. Compatibility Contract**

Any migration or replacement must preserve this public shape unless the change is intentionally breaking:

```js
const rooms = new RoomManager();

rooms.join(room, socket);
rooms.leave(room, socket);
rooms.leaveAll(socket);

rooms.has(room, socket);
rooms.size(room);
rooms.members(room);
rooms.allRooms();

rooms.broadcast(room, message, senderSocket);
```

| Contract Area       | Required Behavior                                          |
| ------------------- | ---------------------------------------------------------- |
| Import style        | Named export: `RoomManager`                                |
| Constructor         | No required parameters                                     |
| Room storage        | Local in-memory registry                                   |
| Membership identity | Exact object references                                    |
| Room creation       | `join()` creates missing room                              |
| Empty cleanup       | `leave()` and `leaveAll()` delete empty rooms              |
| Snapshot helpers    | `members()` and `allRooms()` return arrays                 |
| Broadcast delivery  | Calls `socket.rawSend(message)`                            |
| Sender exclusion    | Skips only `socket === senderSocket` when sender is truthy |
| Message handling    | Forwards `message` unchanged                               |
| Error handling      | Does not catch `rawSend()` errors                          |
| Distribution        | Not implemented by base `RoomManager`                      |

---

# **3. Migration Decision Matrix**

| Current Situation                            | Target                     | Recommended Path                                         |
| -------------------------------------------- | -------------------------- | -------------------------------------------------------- |
| Direct local room registry                   | Keep local-only behavior   | Continue using `RoomManager`                             |
| Direct manager with untrusted room names     | Safer local room manager   | Add validation wrapper                                   |
| Direct manager with many namespaces          | Namespace isolation        | Use one `RoomManager` per namespace                      |
| Direct manager with multi-process deployment | Cross-node broadcast relay | Use an adapter that preserves `RoomManager` API          |
| Need delivery failure metrics                | Observable broadcast       | Wrap `broadcast()` or socket `rawSend()`                 |
| Need best-effort broadcast                   | Error-isolating delivery   | Use custom wrapper; do not silently change base behavior |
| Need distributed presence                    | Cluster presence system    | Build separate presence layer                            |
| Need room authorization                      | Application policy         | Authorize before `join()` and `broadcast()`              |

---

# **4. Migrating from Ad-Hoc Room Maps to `RoomManager`**

## **Before**

Application code may store arrays manually:

```js
const rooms = new Map();

function join(room, socket) {
  if (!rooms.has(room)) rooms.set(room, []);
  rooms.get(room).push(socket);
}

function broadcast(room, message) {
  const list = rooms.get(room) || [];

  for (const socket of list) {
    socket.rawSend(message);
  }
}
```

## **After**

Use `RoomManager`:

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

function join(room, socket) {
  rooms.join(room, socket);
}

function broadcast(room, message) {
  rooms.broadcast(room, message);
}
```

## **Behavior Changes to Notice**

| Area               | Ad-Hoc Array Map     | `RoomManager`                         |
| ------------------ | -------------------- | ------------------------------------- |
| Duplicate joins    | May duplicate socket | Same object stored once because `Set` |
| Empty room cleanup | Must be manual       | Built into `leave()` and `leaveAll()` |
| Membership check   | Usually manual       | `has(room, socket)`                   |
| Member count       | Array length         | `size(room)`                          |
| Sender exclusion   | Must be manual       | Third argument to `broadcast()`       |
| Snapshot members   | Manual copy          | `members(room)`                       |

---

# **5. Migrating from ID-Based Membership to Object-Reference Membership**

## **Before**

Some applications store socket IDs:

```js
const roomMembers = new Map(); // room -> Set<socket.id>
```

## **After**

`RoomManager` stores socket objects:

```js
rooms.join('lobby', socket);
```

## **Important Difference**

This does not remove the socket:

```js
rooms.leave('lobby', { id: socket.id, rawSend() {} });
```

The manager requires the exact object reference:

```js
rooms.leave('lobby', socket);
```

## **Migration Pattern**

Keep a socket registry if ID lookups are still needed:

```js
const socketsById = new Map();
const rooms = new RoomManager();

function addSocket(socket) {
  socketsById.set(socket.id, socket);
}

function removeSocket(socket) {
  rooms.leaveAll(socket);
  socketsById.delete(socket.id);
}

function leaveBySocketId(room, socketId) {
  const socket = socketsById.get(socketId);
  if (socket) rooms.leave(room, socket);
}
```

---

# **6. Migrating to Validated Room Names**

`RoomManager` accepts any JavaScript `Map` key. Applications often need stricter room names.

## **Wrapper**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

export class ValidatedRoomManager {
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

## **Compatibility Notes**

| Behavior                   | Base `RoomManager` | Validated Wrapper |
| -------------------------- | -----------------: | ----------------: |
| Any `Map` key allowed      |                  ✅ |                 ❌ |
| String room names required |                  ❌ |                 ✅ |
| Local room behavior        |                  ✅ |       ✅ Delegated |
| Raw broadcast              |                  ✅ |       ✅ Delegated |
| Sender exclusion           |                  ✅ |       ✅ Delegated |

> Warning
> This wrapper intentionally narrows accepted room keys. That is safer for most applications but is not identical to the base API.

---

# **7. Migrating from Manual JSON Broadcasting to Event-Layer Broadcasting**

## **Manual RoomManager Broadcast**

```js
const packet = JSON.stringify(['chat:message', {
  text: 'hello'
}]);

rooms.broadcast('lobby', packet, senderSocket);
```

## **EventSocket-Style Broadcast**

At the event layer, prefer the socket facade when available:

```js
socket.to('lobby').emit('chat:message', {
  text: 'hello'
});
```

## **Behavior Difference**

| Path                                    | Packet Creation             | Sender Exclusion                |
| --------------------------------------- | --------------------------- | ------------------------------- |
| `rooms.broadcast(room, packet)`         | Caller creates packet       | Sender included unless provided |
| `rooms.broadcast(room, packet, socket)` | Caller creates packet       | Sender excluded                 |
| `socket.to(room).emit(event, data)`     | Event socket creates packet | Sender excluded                 |

## **Migration Rule**

Use `RoomManager.broadcast()` when working at the room-adapter layer.

Use `socket.to(room).emit()` when working at the event-socket layer.

---

# **8. Migrating from Local-Only to Adapter-Based Broadcast**

Base `RoomManager` reaches only local room members.

```txt
Process A RoomManager
  "lobby" -> socketA, socketB

Process B RoomManager
  "lobby" -> socketC
```

A broadcast in Process A reaches only `socketA` and `socketB`.

## **Adapter Pattern**

A compatible adapter should preserve local behavior first:

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

export class ClusterRoomAdapter extends RoomManager {
  constructor(relay) {
    super();
    this.relay = relay;
  }

  broadcast(room, message, senderSocket = null) {
    // Preserve local behavior.
    super.broadcast(room, message, senderSocket);

    // Add external relay.
    this.relay.publish({
      room,
      message
    });
  }

  receiveRemoteBroadcast(room, message) {
    // Remote delivery should not exclude a local sender unless known.
    super.broadcast(room, message, null);
  }
}
```

## **Compatibility Requirements**

| Requirement                                          | Reason                                      |
| ---------------------------------------------------- | ------------------------------------------- |
| Keep `broadcast(room, message, senderSocket = null)` | Existing callers depend on the signature    |
| Call `super.broadcast()` for local delivery          | Preserves base semantics                    |
| Do not claim distributed presence automatically      | Broadcast relay is not the same as presence |
| Preserve `join()` / `leave()` / `leaveAll()`         | `EventSocket` delegates to these methods    |
| Keep sender exclusion for local broadcast            | `socket.to(room).emit()` relies on it       |

---

# **9. Migrating to Best-Effort Broadcast**

## **Base Behavior**

Base `broadcast()` does not catch errors:

```js
socket.rawSend(message);
```

A throwing `rawSend()` propagates to the caller.

## **Best-Effort Wrapper**

```js
function broadcastBestEffort(rooms, room, message, senderSocket = null) {
  const failures = [];

  for (const socket of rooms.members(room)) {
    if (senderSocket && socket === senderSocket) continue;

    try {
      socket.rawSend(message);
    } catch (err) {
      failures.push({ socket, err });
    }
  }

  return failures;
}
```

## **Migration Warning**

This is not equivalent to base `broadcast()`.

| Behavior               | Base `broadcast()`            | Best-Effort Wrapper     |
| ---------------------- | ----------------------------- | ----------------------- |
| Iteration              | Live `Set`                    | Snapshot array          |
| Error behavior         | Throws                        | Captures                |
| Delivery after failure | Stops if exception propagates | Continues               |
| Return value           | `undefined`                   | Failure list            |
| Cleanup                | None                          | Optional wrapper policy |

Use this wrapper only when best-effort semantics are explicitly desired.

---

# **10. Migrating to Snapshot Broadcast**

Base `broadcast()` iterates the live room set.

```js
for (const socket of set) {
  socket.rawSend(message);
}
```

If stable recipient lists matter, use `members()`:

```js
function broadcastSnapshot(rooms, room, message, senderSocket = null) {
  const recipients = rooms.members(room);

  for (const socket of recipients) {
    if (senderSocket && socket === senderSocket) continue;
    socket.rawSend(message);
  }
}
```

## **Behavior Tradeoff**

| Topic                                     | Live Set Broadcast                       | Snapshot Broadcast     |
| ----------------------------------------- | ---------------------------------------- | ---------------------- |
| Allocation                                | Lower                                    | Allocates array        |
| Mutation during broadcast                 | Uses JavaScript `Set` iteration behavior | Stable recipient array |
| Sends to members who leave after snapshot | Not guaranteed                           | Possible               |
| Matches base source exactly               | ✅                                        | ❌ Wrapper behavior     |

---

# **11. Migrating to Namespace-Scoped Managers**

If one manager is shared across unrelated namespaces, room names can collide.

## **Before**

```js
const rooms = new RoomManager();

rooms.join('lobby', chatSocket);
rooms.join('lobby', adminSocket);
```

## **After**

```js
const chatRooms = new RoomManager();
const adminRooms = new RoomManager();

chatRooms.join('lobby', chatSocket);
adminRooms.join('lobby', adminSocket);
```

## **Operational Effect**

```txt
chatRooms
  "lobby" -> chatSocket

adminRooms
  "lobby" -> adminSocket
```

The same room string is isolated because each manager owns a separate `Map`.

---

# **12. Migrating Direct Room Conventions**

A direct room is just a normal room key.

## **Before**

```js
rooms.join(socket.id, socket);
```

## **Safer Convention**

```js
function directRoom(socketId) {
  return `socket:${socketId}`;
}

rooms.join(directRoom(socket.id), socket);
```

## **Why Prefix Direct Rooms**

| Reason                                       | Benefit                                    |
| -------------------------------------------- | ------------------------------------------ |
| Avoid collision with user-created room names | `socket:abc` is clearly reserved           |
| Easier authorization                         | Block client joins to `socket:*`           |
| Easier observability                         | Direct rooms can be classified             |
| Easier cleanup audits                        | Direct rooms follow a recognizable pattern |

## **Client Join Guard**

```js
function assertClientJoinRoom(room) {
  if (room.startsWith('socket:')) {
    throw new Error('clients cannot join direct socket rooms');
  }

  return room;
}
```

---

# **13. Migrating Cleanup Paths**

## **Before**

A disconnect handler may only close the connection:

```js
function onClose(socket) {
  socket.closed = true;
}
```

This leaves room references behind.

## **After**

```js
function onClose(socket) {
  rooms.leaveAll(socket);
  socket.closed = true;
}
```

## **If You Track Sockets by ID**

```js
function onClose(socket) {
  rooms.leaveAll(socket);
  socketsById.delete(socket.id);
}
```

## **Migration Test**

```js
rooms.join('lobby', socket);
rooms.join('support', socket);

onClose(socket);

console.log(rooms.has('lobby', socket));   // false
console.log(rooms.has('support', socket)); // false
```

---

# **14. Versioning Guidance**

Because `RoomManager` is a small dependency used by adjacent event-layer code, version changes should be classified carefully.

## **Patch-Level Changes**

Generally safe when behavior remains equivalent:

| Change                                      | Patch-Safe? |
| ------------------------------------------- | ----------: |
| Comment updates                             |           ✅ |
| Documentation updates                       |           ✅ |
| Internal formatting                         |           ✅ |
| Tests for existing behavior                 |           ✅ |
| Non-observable refactor preserving behavior |           ✅ |

## **Minor-Level Changes**

Usually additive:

| Change                                          | Minor Candidate? |
| ----------------------------------------------- | ---------------: |
| Add `clear()` without changing existing methods |                ✅ |
| Add optional metrics helper                     |                ✅ |
| Add TypeScript declarations                     |                ✅ |
| Add new wrapper class                           |                ✅ |
| Add new adapter without changing base manager   |                ✅ |

## **Major-Level Changes**

Breaking or behavior-changing:

| Change                                   |  Major Candidate? |
| ---------------------------------------- | ----------------: |
| Make `broadcast()` async                 |                 ✅ |
| Change sender exclusion to use socket ID |                 ✅ |
| Validate room names in base `join()`     |                 ✅ |
| Make `rooms` private                     |                 ✅ |
| Return live `Set` from `members()`       |                 ✅ |
| Catch errors inside base `broadcast()`   | ✅ Behavior change |
| Add serialization inside `broadcast()`   |                 ✅ |
| Stop deleting empty rooms                |                 ✅ |
| Change import/export shape               |                 ✅ |

---

# **15. Backward-Compatible Extension Checklist**

Before extending `RoomManager`, verify:

| Check                                          | Expected Result              |
| ---------------------------------------------- | ---------------------------- |
| `new RoomManager()` still works                | No required constructor args |
| Named import still works                       | `import { RoomManager } ...` |
| `join()` still accepts current room keys       | No unexpected validation     |
| `leave()` still removes exact socket reference | Object identity preserved    |
| `leaveAll()` still removes from all rooms      | Cleanup preserved            |
| `members()` still returns an array             | Snapshot behavior preserved  |
| `allRooms()` still returns an array            | Snapshot behavior preserved  |
| `broadcast()` still forwards raw message       | No hidden serialization      |
| `broadcast()` still supports sender exclusion  | Third argument preserved     |
| Missing-room operations still no-op            | Existing callers remain safe |

---

# **16. Compatibility Test Harness for Migrations**

Use this test to confirm a replacement or wrapper behaves like `RoomManager` for core operations.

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

export function assertRoomManagerCompatible(createRooms) {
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

Usage:

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';
import { assertRoomManagerCompatible } from './room-manager-compat.js';

assertRoomManagerCompatible(() => new RoomManager());
```

For a wrapper:

```js
assertRoomManagerCompatible(() => new ValidatedRoomManager());
```

> Note
> A stricter wrapper may reject non-string rooms or protected prefixes. That can still be valid application behavior, but it is narrower than base `RoomManager`.

---

# **17. Migration Anti-Patterns**

## **17.1 Changing `broadcast()` to Serialize Automatically**

Avoid:

```js
broadcast(room, event, data) {
  const message = JSON.stringify([event, data]);
  // ...
}
```

This breaks callers that already pass finalized messages.

Prefer a new helper:

```js
function emitToRoom(rooms, room, event, data, senderSocket = null) {
  rooms.broadcast(room, JSON.stringify([event, data]), senderSocket);
}
```

---

## **17.2 Changing Sender Exclusion to Use IDs**

Avoid:

```js
if (senderSocket && socket.id === senderSocket.id) continue;
```

Base behavior uses object identity. ID-based exclusion can skip multiple sockets with the same ID or skip the wrong object.

---

## **17.3 Adding Authorization Inside Base `join()`**

Avoid silently changing:

```js
rooms.join(room, socket);
```

to depend on application-specific policy. Use wrappers or middleware.

---

## **17.4 Treating Redis Relay as Presence**

Avoid:

```js
// Broadcast reached other nodes, so this must be global presence.
```

Broadcast relay does not prove cluster-wide membership lists. Presence must be implemented separately.

---

# **18. Migration Rollout Plan**

## **Step 1 — Inventory Current Usage**

Search for:

```txt
.join(
.leave(
.leaveAll(
.broadcast(
.members(
.allRooms(
.rooms
```

Classify each use:

| Use Type                    | Migration Concern                         |
| --------------------------- | ----------------------------------------- |
| Direct room mutation        | Replace with public methods               |
| Direct `rooms.rooms` access | Restrict to diagnostics/tests             |
| Manual JSON packets         | Ensure packets are serialized once        |
| Client room names           | Add validation and authorization          |
| Broadcast assumptions       | Confirm sender included/excluded behavior |
| Cleanup paths               | Ensure `leaveAll()` on disconnect         |

---

## **Step 2 — Add Compatibility Tests**

Add tests for:

```txt
duplicate join
object-reference leave
sender exclusion
missing-room no-op
empty-room cleanup
raw message forwarding
error propagation
```

---

## **Step 3 — Introduce Wrapper or Adapter**

Do not change all call sites at once.

```js
const baseRooms = new RoomManager();
const rooms = new ValidatedRoomManager(baseRooms);
```

---

## **Step 4 — Migrate Call Sites**

Start with join paths:

```js
rooms.join(validatedRoom, socket);
```

Then broadcast paths:

```js
rooms.broadcast(room, packet, senderSocket);
```

Then cleanup paths:

```js
rooms.leaveAll(socket);
```

---

## **Step 5 — Monitor Local Metrics**

Track:

```txt
local room count
local total memberships
largest local room
broadcast failures
stale socket references
```

All base `RoomManager` metrics should be labeled local.

---

# **19. Final Migration Summary**

A safe migration preserves the base semantics:

```txt
same public method names
same object-reference membership
same sender exclusion rule
same raw message forwarding
same local-only boundary
same empty-room cleanup
same snapshot helper behavior
```

Add stricter behavior through wrappers or adapters:

```txt
room validation
authorization
metrics
best-effort delivery
cross-node relay
presence
packet helpers
```

Do not silently alter the base module’s contract unless the project is prepared for a breaking change.

Reply: “Begin Chapter 16” to continue.

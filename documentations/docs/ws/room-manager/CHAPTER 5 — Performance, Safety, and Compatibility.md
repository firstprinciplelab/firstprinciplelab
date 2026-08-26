# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 5 — Performance, Safety, and Compatibility**

## *(Production-Grade, Enterprise-Level Documentation)*

# **1. Chapter Summary**

`RoomManager` is intentionally lightweight. Its performance profile is dominated by JavaScript `Map` lookups, `Set` operations, and synchronous iteration during broadcasts. It does not allocate protocol objects during `broadcast()`, does not serialize packets, does not manage backpressure directly, does not create timers or listeners, and does not communicate with Redis or other nodes. The main production risks are stale socket references, unvalidated room names, unhandled `rawSend()` failures, and incorrect assumptions about distributed presence. 

---

# **2. Dependency Profile**

`RoomManager` has no imports.

```js
'use strict';

// src/ws/skins/events/room-manager.js

export class RoomManager {
  constructor() {
    this.rooms = new Map(); // room -> Set<EventSocket>
  }
}
```

| Dependency             |                  Used? | Notes                                                                |
| ---------------------- | ---------------------: | -------------------------------------------------------------------- |
| `node:events`          |                   ❌ No | The class does not extend `EventEmitter`                             |
| `node:crypto`          |                   ❌ No | Socket IDs are handled elsewhere                                     |
| `Buffer`               | ❌ No direct dependency | Messages may be Buffers, but this module does not inspect them       |
| Timers                 |                   ❌ No | No intervals, timeouts, or scheduler hooks                           |
| HTTP server            |                   ❌ No | Upgrade handling is outside this module                              |
| WebSocket frame writer |                   ❌ No | Delegated to socket objects through `rawSend()`                      |
| Redis client           |                   ❌ No | Redis relay is implemented by `RedisClusterAdapter`, not this module |
| Browser globals        |                   ❌ No | No `window`, `document`, or browser `WebSocket` dependency           |

> Note
> The module uses only standard JavaScript `Map`, `Set`, and `Array.from()`.

---

# **3. Runtime Environment**

`RoomManager` is runtime-neutral JavaScript, but the objects stored inside it are intended to be server-side RawNode WebSocket `EventSocket` instances.

| Runtime                       | Supported by this module itself? | Practical Notes                                                                  |
| ----------------------------- | -------------------------------: | -------------------------------------------------------------------------------- |
| Node.js server                |                            ✅ Yes | Primary runtime in RawNode WebSocket event layer                                 |
| Browser                       |          ⚠️ Technically possible | Only if provided socket-like objects with `rawSend()`                            |
| Worker thread                 |          ⚠️ Technically possible | No shared socket behavior is implemented                                         |
| Deno / Bun                    |            ⚠️ Needs verification | The module itself is plain JS, but surrounding RawNode modules are Node-oriented |
| Redis cluster                 |                   ❌ Not directly | Use `RedisClusterAdapter` for broadcast relay                                    |
| Multi-process Node deployment |                   ❌ Not directly | Base `RoomManager` is local-only                                                 |

> Note
> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

---

# **4. Performance Characteristics**

## **4.1 Operation Complexity**

| Operation                                | Main Data Structure | Expected Cost |             Allocates? | Notes                               |
| ---------------------------------------- | ------------------- | ------------: | ---------------------: | ----------------------------------- |
| `new RoomManager()`                      | `Map`               |          O(1) |            ✅ One `Map` | Initializes empty registry          |
| `join(room, socket)`                     | `Map` + `Set`       |  O(1) average |              Sometimes | Allocates `Set` only for a new room |
| `leave(room, socket)`                    | `Map` + `Set`       |  O(1) average |                     No | Deletes empty room                  |
| `leaveAll(socket)`                       | All rooms           |          O(R) |                     No | Scans every room                    |
| `has(room, socket)`                      | `Map` + `Set`       |  O(1) average |                     No | Reference-based lookup              |
| `size(room)`                             | `Map`               |  O(1) average |                     No | Reads `set.size`                    |
| `members(room)`                          | `Set`               |          O(N) |                ✅ Array | Snapshot array of room members      |
| `allRooms()`                             | `Map` keys          |          O(R) |                ✅ Array | Snapshot array of room keys         |
| `broadcast(room, message, senderSocket)` | `Set` iteration     |          O(N) | No internal allocation | Calls `rawSend()` per recipient     |

Where:

| Symbol | Meaning                              |
| ------ | ------------------------------------ |
| `R`    | Number of rooms in the manager       |
| `N`    | Number of members in the target room |

The source confirms `rooms` is a `Map`, each room is a `Set`, `members()` and `allRooms()` use `Array.from()`, and `broadcast()` directly iterates the room set. 

---

# **5. Join/Leave Performance**

## **5.1 `join(room, socket)`**

```js
join(room, socket) {
  if (!this.rooms.has(room)) this.rooms.set(room, new Set());
  this.rooms.get(room).add(socket);
}
```

Performance behavior:

| Case                                   | Behavior                                    |
| -------------------------------------- | ------------------------------------------- |
| First socket joins room                | Creates one `Set`                           |
| Additional socket joins existing room  | Reuses existing `Set`                       |
| Same socket joins same room repeatedly | `Set.add()` keeps one reference             |
| Many small rooms                       | One `Set` per room                          |
| One large room                         | One `Set` containing many socket references |

## **5.2 `leave(room, socket)`**

```js
leave(room, socket) {
  if (!this.rooms.has(room)) return;
  const set = this.rooms.get(room);
  set.delete(socket);
  if (set.size === 0) this.rooms.delete(room);
}
```

Performance behavior:

| Case                         | Behavior                           |
| ---------------------------- | ---------------------------------- |
| Missing room                 | Fast no-op                         |
| Room contains socket         | Deletes reference                  |
| Room becomes empty           | Deletes room key                   |
| Room does not contain socket | Still checks and may preserve room |

> Tip
> `leave(room, socket)` is efficient for targeted removal when the caller knows the room.

---

# **6. `leaveAll(socket)` Performance**

`leaveAll(socket)` scans every room:

```js
for (const [room, set] of this.rooms) {
  if (set.has(socket)) {
    set.delete(socket);
    if (set.size === 0) this.rooms.delete(room);
  }
}
```

This is O(R), not O(number of rooms the socket joined).

## **Production Implication**

If an application creates many rooms, disconnect cleanup cost grows with the total number of rooms in that `RoomManager`, not just the rooms for the disconnecting socket.

| Deployment Shape                     | Impact                             |
| ------------------------------------ | ---------------------------------- |
| Few rooms, many sockets              | `leaveAll()` is usually cheap      |
| Many rooms, sparse membership        | `leaveAll()` scans many room sets  |
| Frequent disconnects with many rooms | Cleanup scan can become noticeable |
| Per-namespace managers               | Limits scan scope to one namespace |

`RealtimeIO` creates a separate `RoomManager` per namespace, which naturally scopes room cleanup to that namespace’s manager rather than a single global room map. 

## **Optimization Pattern**

For very large room counts, keep room cardinality controlled and namespace room managers separated:

```js
const namespaceRooms = new RoomManager();
const adminRooms = new RoomManager();
const gameRooms = new RoomManager();
```

This reduces the number of rooms each `leaveAll()` scan must inspect.

---

# **7. Broadcast Performance**

## **7.1 Built-In Broadcast Is a Direct Loop**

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

Performance behavior:

| Behavior                          | Effect                                                |
| --------------------------------- | ----------------------------------------------------- |
| Missing room returns immediately  | No allocation, no send calls                          |
| Existing room iterates live `Set` | O(N) recipient scan                                   |
| Sender exclusion is inline        | One identity check per recipient                      |
| Message is not copied             | Same `message` reference/value passed to every socket |
| No serialization                  | Caller pays serialization cost before broadcast       |
| No try/catch                      | Fast path remains simple, but send failures propagate |

## **7.2 Broadcast Cost Model**

Broadcast cost is approximately:

```txt
room lookup
+ N sender-exclusion checks
+ up to N rawSend(message) calls
```

The expensive part is usually not the `RoomManager` loop itself. It is whatever each `socket.rawSend(message)` does.

For `EventSocket`, `rawSend()` may call the underlying core connection’s `send()`, enqueue data during backpressure, and enforce a buffer byte cap. That behavior is implemented in `EventSocket`, not `RoomManager`. 

---

# **8. Serialization Guidance**

`RoomManager` does not serialize packets.

Avoid serializing once per recipient:

```js
// Avoid this pattern outside the manager:
for (const socket of rooms.members('lobby')) {
  socket.rawSend(JSON.stringify(['chat', data]));
}
```

Prefer serializing once:

```js
const packet = JSON.stringify(['chat', data]);
rooms.broadcast('lobby', packet);
```

This matches the pattern used by `EventSocket.to(room).emit(event, data)` and namespace-level `to(room).emit(event, data)`, where a JSON packet is created once and passed into `RoomManager.broadcast()`.  

---

# **9. Snapshot vs Live Iteration**

## **9.1 Built-In Broadcast Uses Live Set Iteration**

`broadcast()` iterates the actual room `Set`.

```js
for (const socket of set) {
  socket.rawSend(message);
}
```

It does not snapshot with `Array.from(set)`.

| Approach             | Used by Built-In `broadcast()`? | Behavior                                        |
| -------------------- | ------------------------------: | ----------------------------------------------- |
| Live `Set` iteration |                           ✅ Yes | No array allocation                             |
| Snapshot array       |                            ❌ No | Requires allocation, more stable under mutation |

## **9.2 When Live Iteration Is Good**

Live iteration is efficient when:

| Condition                                   | Why                                |
| ------------------------------------------- | ---------------------------------- |
| Room membership is stable during broadcast  | No need to allocate snapshot array |
| `rawSend()` does not mutate room membership | Iteration remains straightforward  |
| Broadcast rooms are large                   | Avoids allocating large arrays     |
| Maximum throughput is preferred             | Less memory pressure               |

## **9.3 When Snapshotting May Be Safer**

Snapshotting may be safer when `rawSend()` or application hooks can mutate room membership during delivery:

```js
function snapshotBroadcast(rooms, room, message, senderSocket = null) {
  for (const socket of rooms.members(room)) {
    if (senderSocket && socket === senderSocket) continue;
    socket.rawSend(message);
  }
}
```

> Warning
> This wrapper changes behavior. The built-in method does not snapshot and does not catch errors.

---

# **10. Memory Behavior**

## **10.1 What Is Stored**

`RoomManager` stores object references:

```txt
Map room key -> Set socket references
```

It does not clone sockets or messages.

| Stored Item       | Strong Reference? | Removed By                          |
| ----------------- | ----------------: | ----------------------------------- |
| Room key          |             ✅ Yes | `leave()` / `leaveAll()` when empty |
| Room set          |             ✅ Yes | Deleted when empty                  |
| Socket reference  |             ✅ Yes | `leave()` / `leaveAll()`            |
| Broadcast message |      ❌ Not stored | Passed directly into `rawSend()`    |

## **10.2 Empty Room Cleanup**

Empty rooms are deleted automatically after `leave()` or `leaveAll()`:

```js
if (set.size === 0) this.rooms.delete(room);
```

This prevents empty `Set` objects from accumulating when users leave rooms through the public API. 

## **10.3 Stale Socket Risk**

Because room sets store strong references, stale sockets remain reachable until removed.

Direct `RoomManager` users should call:

```js
rooms.leaveAll(socket);
```

during disconnect cleanup.

`EventSocket` wires this cleanup to the core connection’s `close` event by calling `this.leaveAll()` before emitting `disconnect`. 

---

# **11. Backpressure and Queueing Boundaries**

`RoomManager` does not manage backpressure directly.

| Concern                      | Handled by `RoomManager`? | Actual Owner                                           |
| ---------------------------- | ------------------------: | ------------------------------------------------------ |
| Detecting slow socket writes |                      ❌ No | `EventSocket.rawSend()` / `WebSocketConnection.send()` |
| Buffering unsent messages    |                      ❌ No | `EventSocket` outbound buffer                          |
| Enforcing max buffer bytes   |                      ❌ No | `EventSocket` and core connection                      |
| Emitting `drain`             |                      ❌ No | `WebSocketConnection`                                  |
| Closing on overflow          |      ❌ No direct behavior | `EventSocket` / `WebSocketConnection`                  |
| Retrying failed sends        |                      ❌ No | Not implemented by `RoomManager`                       |

`EventSocket.rawSend()` buffers when the underlying connection returns backpressure and disconnects with close code `1013` and reason `"Backpressure overflow"` if its buffer exceeds its byte cap. 

> Note
> If the stored sockets are not `EventSocket` instances, their `rawSend()` behavior is entirely application-defined.

---

# **12. High-Volume Broadcast Guidance**

## **12.1 Serialize Once**

```js
const msg = JSON.stringify(['price:update', data]);
rooms.broadcast('prices', msg);
```

## **12.2 Keep Room Names Stable**

```js
const room = `ticker:${symbol}`;
rooms.join(room, socket);
```

Avoid object room keys unless reference identity is intentional.

## **12.3 Prefer Namespace-Scoped Managers**

Use separate `RoomManager` instances for unrelated namespaces or tenants:

```js
const tenantRooms = new Map();

function roomsForTenant(tenantId) {
  if (!tenantRooms.has(tenantId)) {
    tenantRooms.set(tenantId, new RoomManager());
  }
  return tenantRooms.get(tenantId);
}
```

## **12.4 Avoid Repeated `members()` on Hot Paths**

`members(room)` allocates an array.

```js
const list = rooms.members('lobby'); // allocation
```

Use it for inspection, debugging, or snapshot semantics. For raw high-throughput delivery, built-in `broadcast()` avoids this allocation.

## **12.5 Apply Failure Policy Outside the Manager**

For applications that need “best effort to all recipients,” wrap sending:

```js
function safeBroadcast(rooms, room, message, senderSocket = null) {
  for (const socket of rooms.members(room)) {
    if (senderSocket && socket === senderSocket) continue;

    try {
      socket.rawSend(message);
    } catch {
      rooms.leave(room, socket);
    }
  }
}
```

Built-in `broadcast()` intentionally does not catch errors. 

---

# **13. Local-Only Scaling Boundary**

Base `RoomManager` scales only within one process.

```txt
Process A
  RoomManager
    "lobby" -> socketA, socketB

Process B
  RoomManager
    "lobby" -> socketC
```

A base broadcast in Process A reaches only Process A’s local sockets.

```js
rooms.broadcast('lobby', msg);
```

It does not reach Process B.

For cross-node room broadcast, `RedisClusterAdapter` extends `RoomManager` and overrides `broadcast()` to call `super.broadcast()` locally, then publish a relay packet to Redis when ready. It is explicitly broadcast-only and does not implement distributed room presence. 

---

# **14. Security and Safety Notes**

## **14.1 Room Names Are Trusted by This Module**

`RoomManager` does not validate room names.

```js
rooms.join(roomFromClient, socket);
```

If room names come from clients, validate them before joining.

Recommended checks outside this module:

| Check                     | Why                                  |
| ------------------------- | ------------------------------------ |
| Type is string            | Avoid surprising `Map` keys          |
| Length cap                | Avoid unbounded memory pressure      |
| Allowed prefix            | Prevent joining system rooms         |
| Tenant/user authorization | Prevent cross-tenant broadcasts      |
| Character allowlist       | Keep logs and monitoring predictable |

Example:

```js
function assertRoomName(room) {
  if (typeof room !== 'string') throw new TypeError('room must be a string');
  if (room.length < 1 || room.length > 128) throw new RangeError('invalid room length');
  if (!/^[a-zA-Z0-9:_-]+$/.test(room)) throw new Error('invalid room name');
  return room;
}

rooms.join(assertRoomName(clientRoom), socket);
```

> Warning
> The validation above is an application pattern, not built into `RoomManager`.

---

## **14.2 No Authorization Is Enforced**

This module does not decide whether a socket is allowed to join or receive from a room.

| Authorization Question                | Answer in `RoomManager` |
| ------------------------------------- | ----------------------- |
| Can this user join this room?         | ❌ Not checked           |
| Can this user broadcast to this room? | ❌ Not checked           |
| Is this room private?                 | ❌ Not tracked           |
| Is this a system room?                | ❌ Not tracked           |
| Does this room belong to a namespace? | ❌ Not tracked           |

Authorization belongs to middleware, namespace logic, or application code.

`RealtimeIO` supports middleware authorization around sockets, but room-level authorization rules are still application-defined. 

---

## **14.3 Sender Exclusion Is Not Authorization**

This code:

```js
if (senderSocket && socket === senderSocket) continue;
```

only skips one exact socket object during broadcast.

It does not prove:

| Assumption                      | Status        |
| ------------------------------- | ------------- |
| Sender is allowed to broadcast  | ❌ Not proven  |
| Sender belongs to the room      | ❌ Not checked |
| Sender owns the room            | ❌ Not checked |
| Other recipients are authorized | ❌ Not checked |

Use sender exclusion only as a delivery rule, not a security control.

---

## **14.4 Broadcast Trusts `rawSend()`**

`broadcast()` calls:

```js
socket.rawSend(message);
```

It does not check:

| Check                       | Implemented? |
| --------------------------- | -----------: |
| `socket` is non-null        |            ❌ |
| `socket.rawSend` exists     |            ❌ |
| Socket is open              |            ❌ |
| Socket is authenticated     |            ❌ |
| Socket belongs to namespace |            ❌ |
| Send succeeded              |            ❌ |
| Payload is valid JSON       |            ❌ |

When using the RawNode event layer, the expected socket object is `EventSocket`, which implements `rawSend()`. Direct users must enforce this shape themselves. 

---

# **15. Payload Safety**

`RoomManager` forwards the message unchanged.

```js
socket.rawSend(message);
```

It does not inspect event names, payload objects, JSON strings, Buffers, or ack IDs.

| Payload Concern         | Handled Here? |
| ----------------------- | ------------: |
| JSON validity           |          ❌ No |
| Event name is string    |          ❌ No |
| Reserved event blocking |          ❌ No |
| Ack ID handling         |          ❌ No |
| Payload size            |          ❌ No |
| Binary/text distinction |          ❌ No |
| Compression             |          ❌ No |
| WebSocket frame opcode  |          ❌ No |

Payload policy belongs to `EventSocket`, protocol helpers, or the core WebSocket connection.

---

# **16. Reserved Event Safety Boundary**

`RoomManager` does not block reserved event names.

If the caller passes:

```js
JSON.stringify(['rtc:join', data])
```

the manager forwards it.

Reserved inbound/outbound event handling is part of the `EventSocket` / `RealtimeIO` plugin path, not this local broadcast registry. `EventSocket.emit()` blocks reserved outbound events unless system emission is allowed, but `RoomManager.broadcast()` itself does not inspect the packet. 

> Warning
> Do not use `RoomManager.broadcast()` as a security boundary for reserved system protocols.

---

# **17. Compatibility With `EventSocket`**

`RoomManager` integrates directly with `EventSocket` through delegation:

```js
join(room) {
  this.rooms.join(room, this);
  return this;
}

leave(room) {
  this.rooms.leave(room, this);
  return this;
}

leaveAll() {
  this.rooms.leaveAll(this);
  return this;
}
```

`EventSocket.to(room).emit(event, data)` creates:

```js
const msg = JSON.stringify([event, data]);
this.rooms.broadcast(room, msg, this);
```

This means:

| Integration Point          | Behavior                                 |
| -------------------------- | ---------------------------------------- |
| Stored member              | The `EventSocket` instance               |
| Broadcast method called    | `RoomManager.broadcast()`                |
| Sender exclusion           | The sending `EventSocket` instance       |
| Wire packet shape          | `[event, data]` JSON string              |
| Ack in room broadcast path | ❌ Not included in this path              |
| Backpressure behavior      | Handled later by `EventSocket.rawSend()` |



---

# **18. Compatibility With `RealtimeIO` Namespaces**

`RealtimeIO` creates a `RoomManager` per namespace facade:

```js
this.rooms = new RoomManager();
this.sockets = new Map();
```

Namespace-level room broadcast uses:

```js
const msg = JSON.stringify([event, data]);
this.rooms.broadcast(room, msg, null);
```

Because `senderSocket` is `null`, namespace-originated broadcasts exclude nobody. 

| Compatibility Point              | Result                                                       |
| -------------------------------- | ------------------------------------------------------------ |
| One room manager per namespace   | ✅ Namespace-local room maps                                  |
| Same room name across namespaces | Separate if managers are separate                            |
| Default namespace broadcast      | `RealtimeIO.to(room)` delegates to `of('/').to(room)`        |
| Per-socket direct room           | `socket.join(socket.id)` is attempted during socket creation |

---

# **19. Compatibility With Redis Adapter**

`RedisClusterAdapter` extends `RoomManager`, so it inherits local membership behavior and overrides `broadcast()`.

```js
export class RedisClusterAdapter extends RoomManager {
  broadcast(room, data, senderSocket = null) {
    super.broadcast(room, data, senderSocket);
    // then publish cluster relay when ready
  }
}
```

Compatibility behavior:

| Behavior             | Base `RoomManager` |                   Redis Adapter |
| -------------------- | -----------------: | ------------------------------: |
| Local room map       |                  ✅ |                     ✅ Inherited |
| Local broadcast      |                  ✅ |     ✅ Calls `super.broadcast()` |
| Sender exclusion     |                  ✅ |          ✅ For local first pass |
| Redis publish        |                  ❌ |                 ✅ When `_ready` |
| Namespace scoping    |                  ❌ | ✅ Adapter packet includes `nsp` |
| Loop protection      |                  ❌ | ✅ Adapter checks `senderServer` |
| Distributed presence |                  ❌ |    ❌ Explicitly not implemented |



---

# **20. Operational Safety Checklist**

| Checklist Item                                            | Why                                                   |
| --------------------------------------------------------- | ----------------------------------------------------- |
| Use stable string room names                              | Avoid unexpected `Map` reference behavior             |
| Validate client-provided room names                       | Prevent unauthorized or unbounded room creation       |
| Call `leaveAll(socket)` on disconnect when using directly | Prevent stale socket references                       |
| Store only socket-like objects with `rawSend()`           | Prevent broadcast runtime errors                      |
| Serialize packets once before broadcast                   | Avoid per-recipient serialization overhead            |
| Use separate managers for namespaces/tenants              | Reduce cleanup scan scope and prevent room collisions |
| Do not assume Redis/distributed behavior                  | Base manager is local-only                            |
| Do not assume sender receives `socket.to(room).emit()`    | Sender is excluded when passed                        |
| Wrap broadcast if one send failure must not stop others   | Built-in `broadcast()` does not catch                 |
| Monitor room counts in long-running processes             | Many rooms increase `leaveAll()` scan cost            |

---

# **21. Anti-Patterns**

## **21.1 Using `RoomManager` as an Authorization Layer**

Avoid:

```js
rooms.join(clientProvidedRoom, socket);
```

without checking whether the socket is allowed to join.

Use:

```js
if (canJoin(socket, clientProvidedRoom)) {
  rooms.join(clientProvidedRoom, socket);
}
```

## **21.2 Storing Non-Socket Objects**

Avoid:

```js
rooms.join('lobby', { id: 'not-a-socket' });
rooms.broadcast('lobby', 'hello'); // may throw
```

Use socket-like objects:

```js
rooms.join('lobby', {
  id: 'socket-1',
  rawSend(message) {
    // send message
  }
});
```

## **21.3 Assuming Broadcast Catches Errors**

Avoid:

```js
rooms.broadcast('lobby', msg);
// assuming all other sockets received it even if one rawSend threw
```

Use a safe wrapper when required:

```js
safeBroadcast(rooms, 'lobby', msg);
```

## **21.4 Directly Replacing `rooms.rooms`**

Avoid:

```js
rooms.rooms = {};
```

The methods expect `this.rooms` to be a `Map`.

---

# **22. Monitoring Recommendations**

`RoomManager` has no built-in metrics, but its inspection methods make basic monitoring simple.

```js
function collectRoomStats(rooms) {
  return rooms.allRooms().map((room) => ({
    room,
    members: rooms.size(room)
  }));
}
```

Example output:

```js
[
  { room: 'lobby', members: 42 },
  { room: 'support', members: 7 }
]
```

For large production systems, useful metrics include:

| Metric             | How to Collect                                           |
| ------------------ | -------------------------------------------------------- |
| Total room count   | `rooms.allRooms().length`                                |
| Members per room   | `rooms.size(room)`                                       |
| Largest room size  | Iterate `allRooms()` and call `size()`                   |
| Empty room count   | Should usually be `0` if using public APIs               |
| Stale socket count | Application-specific health check                        |
| Broadcast failures | Wrap `rawSend()` or use higher-level socket error events |

> Note
> Calling `allRooms()` allocates an array. Use metrics polling thoughtfully in very hot systems.

---

# **23. Performance Tuning Summary**

| Goal                         | Recommendation                                          |
| ---------------------------- | ------------------------------------------------------- |
| Reduce broadcast CPU         | Avoid unnecessary per-recipient work inside `rawSend()` |
| Reduce serialization cost    | Build one packet string and reuse it                    |
| Reduce cleanup cost          | Keep managers scoped by namespace or tenant             |
| Reduce memory retention      | Always call `leaveAll()` on disconnect                  |
| Avoid room collisions        | Prefix room names by purpose                            |
| Avoid broadcast interruption | Use a safe wrapper around `members()`                   |
| Avoid snapshot allocation    | Use built-in `broadcast()`                              |
| Get stable broadcast list    | Use `members()` snapshot wrapper                        |
| Scale across processes       | Use an adapter such as `RedisClusterAdapter`            |

---

# **24. Confirmed Non-Goals**

`RoomManager` does not implement the following, and production code should not depend on them:

| Feature                          | Status                 |
| -------------------------------- | ---------------------- |
| Distributed room presence        | ❌ Not implemented      |
| Cross-node direct routing        | ❌ Not implemented      |
| Redis Pub/Sub relay              | ❌ Not in base module   |
| Authorization                    | ❌ Not implemented      |
| Authentication                   | ❌ Not implemented      |
| Room name validation             | ❌ Not implemented      |
| Socket liveness checks           | ❌ Not implemented      |
| Automatic stale socket pruning   | ❌ Not implemented      |
| Ack tracking                     | ❌ Not implemented      |
| JSON event packing               | ❌ Not implemented      |
| Backpressure buffering           | ❌ Not implemented here |
| Error isolation during broadcast | ❌ Not implemented      |
| Event emission for joins/leaves  | ❌ Not implemented      |
| Timers or cleanup hooks          | ❌ Not implemented      |

---

# **25. Chapter Summary**

`RoomManager` is fast because it is small: `Map` for rooms, `Set` for members, direct membership mutation, and direct `rawSend()` calls during broadcast. The performance tradeoff is that it intentionally avoids policy: it does not validate room names, authorize joins, catch send errors, snapshot broadcast recipients, track acknowledgements, manage backpressure, or coordinate across nodes. Production applications should validate room names before joining, call `leaveAll()` during disconnect cleanup when using the manager directly, serialize broadcast messages once, scope managers by namespace or tenant, and use an adapter when cross-node relay is required. 

Reply: “Begin Chapter 6” to continue.

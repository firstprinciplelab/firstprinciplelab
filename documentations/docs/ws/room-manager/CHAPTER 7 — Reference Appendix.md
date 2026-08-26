# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 7 — Reference Appendix**

## *(Production-Grade, Enterprise-Level Documentation)*

# **1. Appendix Summary**

This appendix consolidates the complete `RoomManager` reference: export surface, source-backed behavior checklist, method signatures, integration boundaries, local-only room semantics, safety constraints, and final quality-gate coverage for the documentation set. The module exports only `RoomManager`; it stores room membership in `this.rooms = new Map()`, uses `Set` values for room members, and broadcasts by calling `socket.rawSend(message)` on local room members. 

---

# **2. Source Module**

```txt
src/ws/skins/events/room-manager.js
```

Source excerpt:

```js
'use strict';

// src/ws/skins/events/room-manager.js

export class RoomManager {
  constructor() {
    this.rooms = new Map(); // room -> Set<EventSocket>
  }

  join(room, socket) {
    if (!this.rooms.has(room)) this.rooms.set(room, new Set());
    this.rooms.get(room).add(socket);
  }

  leave(room, socket) {
    if (!this.rooms.has(room)) return;
    const set = this.rooms.get(room);
    set.delete(socket);
    if (set.size === 0) this.rooms.delete(room);
  }

  leaveAll(socket) {
    for (const [room, set] of this.rooms) {
      if (set.has(socket)) {
        set.delete(socket);
        if (set.size === 0) this.rooms.delete(room);
      }
    }
  }

  has(room, socket) {
    const set = this.rooms.get(room);
    return !!set && set.has(socket);
  }

  size(room) {
    const set = this.rooms.get(room);
    return set ? set.size : 0;
  }

  members(room) {
    const set = this.rooms.get(room);
    return set ? Array.from(set) : [];
  }

  allRooms() {
    return Array.from(this.rooms.keys());
  }

  broadcast(room, message, senderSocket = null) {
    const set = this.rooms.get(room);
    if (!set) return;

    for (const socket of set) {
      if (senderSocket && socket === senderSocket) continue;
      socket.rawSend(message);
    }
  }
}
```

---

# **3. Export Appendix**

| Export        | Type    | Purpose                                                | Stable?         |
| ------------- | ------- | ------------------------------------------------------ | --------------- |
| `RoomManager` | `class` | Local in-memory room registry and raw broadcast helper | ✅ Public export |

Import form:

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';
```

No default export is defined in this module. 

---

# **4. API Summary Table**

| API              | Signature                                       | Return        | State Mutation                  | Notes                           |
| ---------------- | ----------------------------------------------- | ------------- | ------------------------------- | ------------------------------- |
| Constructor      | `new RoomManager()`                             | `RoomManager` | Creates `this.rooms`            | `Map` backing store             |
| Backing field    | `rooms.rooms`                                   | `Map`         | Publicly reachable              | Room key → `Set`                |
| Join             | `join(room, socket)`                            | `undefined`   | ✅ Adds socket                   | Creates room set if missing     |
| Leave            | `leave(room, socket)`                           | `undefined`   | ✅ Removes socket                | Deletes room if empty           |
| Leave all        | `leaveAll(socket)`                              | `undefined`   | ✅ Removes socket from all rooms | Scans all room sets             |
| Membership check | `has(room, socket)`                             | `boolean`     | ❌ None                          | Exact object reference          |
| Member count     | `size(room)`                                    | `number`      | ❌ None                          | Missing room returns `0`        |
| Member list      | `members(room)`                                 | `Array`       | ❌ None                          | Snapshot array                  |
| Room list        | `allRooms()`                                    | `Array`       | ❌ None                          | Snapshot array of keys          |
| Broadcast        | `broadcast(room, message, senderSocket = null)` | `undefined`   | ❌ None                          | Calls `socket.rawSend(message)` |

---

# **5. Type Sketch**

The module is JavaScript, not TypeScript. This type sketch reflects the actual implementation behavior:

```ts
type RoomKey = any;

type RoomSocket = {
  rawSend(message: any): any;
};

export class RoomManager {
  rooms: Map<RoomKey, Set<RoomSocket>>;

  constructor();

  join(room: RoomKey, socket: RoomSocket): void;
  leave(room: RoomKey, socket: RoomSocket): void;
  leaveAll(socket: RoomSocket): void;

  has(room: RoomKey, socket: RoomSocket): boolean;
  size(room: RoomKey): number;
  members(room: RoomKey): RoomSocket[];
  allRooms(): RoomKey[];

  broadcast(
    room: RoomKey,
    message: any,
    senderSocket?: RoomSocket | null
  ): void;
}
```

> Note
> The implementation does not enforce the `RoomSocket` shape at join time. The `rawSend()` requirement is only exercised when `broadcast()` calls each room member.

---

# **6. Data Structure Appendix**

`RoomManager` state is a single `Map`:

```txt
RoomManager
└── rooms: Map
    ├── roomA -> Set(socket1, socket2)
    ├── roomB -> Set(socket2)
    └── roomC -> Set(socket3)
```

| Structure        | Created By           | Removed By                          | Behavior                 |
| ---------------- | -------------------- | ----------------------------------- | ------------------------ |
| `Map`            | Constructor          | Never replaced by module code       | Stores all rooms         |
| Room key         | `join(room, socket)` | `leave()` / `leaveAll()` when empty | Any JavaScript `Map` key |
| Room set         | `join()`             | Deleted when empty                  | Stores socket references |
| Socket reference | `join()`             | `leave()` / `leaveAll()`            | Exact object identity    |

---

# **7. Method Behavior Reference**

## **7.1 `constructor()`**

```js
const rooms = new RoomManager();
```

Creates:

```js
this.rooms = new Map();
```

Confirmed behavior:

| Behavior             | Status |
| -------------------- | -----: |
| Accepts options      |   ❌ No |
| Creates timers       |   ❌ No |
| Registers listeners  |   ❌ No |
| Imports dependencies |   ❌ No |
| Initializes room map |  ✅ Yes |

---

## **7.2 `join(room, socket)`**

```js
rooms.join(room, socket);
```

Confirmed behavior:

| Case                                  | Result                           |
| ------------------------------------- | -------------------------------- |
| Room does not exist                   | Creates `new Set()`              |
| Room exists                           | Reuses existing set              |
| Same socket joins again               | No duplicate because `Set.add()` |
| Different object with same `id` joins | Stored as separate member        |
| Invalid socket shape                  | Accepted until broadcast time    |

Implementation:

```js
if (!this.rooms.has(room)) this.rooms.set(room, new Set());
this.rooms.get(room).add(socket);
```

---

## **7.3 `leave(room, socket)`**

```js
rooms.leave(room, socket);
```

Confirmed behavior:

| Case               | Result               |
| ------------------ | -------------------- |
| Room missing       | No-op                |
| Socket present     | Removed              |
| Socket absent      | No membership change |
| Room becomes empty | Room key deleted     |
| Socket closed      | Not checked          |

Implementation:

```js
if (!this.rooms.has(room)) return;
const set = this.rooms.get(room);
set.delete(socket);
if (set.size === 0) this.rooms.delete(room);
```

---

## **7.4 `leaveAll(socket)`**

```js
rooms.leaveAll(socket);
```

Confirmed behavior:

| Case                 | Result                          |
| -------------------- | ------------------------------- |
| Socket in no rooms   | No-op                           |
| Socket in one room   | Removed from that room          |
| Socket in many rooms | Removed from all matching rooms |
| A room becomes empty | Deleted                         |
| Many rooms exist     | Scans every room                |

Implementation:

```js
for (const [room, set] of this.rooms) {
  if (set.has(socket)) {
    set.delete(socket);
    if (set.size === 0) this.rooms.delete(room);
  }
}
```

---

## **7.5 `has(room, socket)`**

```js
const joined = rooms.has(room, socket);
```

Return table:

| Case                                              |  Return |
| ------------------------------------------------- | ------: |
| Room exists and contains socket reference         |  `true` |
| Room exists but does not contain socket reference | `false` |
| Room does not exist                               | `false` |

Implementation:

```js
const set = this.rooms.get(room);
return !!set && set.has(socket);
```

---

## **7.6 `size(room)`**

```js
const count = rooms.size(room);
```

Return table:

| Case                |     Return |
| ------------------- | ---------: |
| Room exists         | `set.size` |
| Room does not exist |        `0` |

Implementation:

```js
const set = this.rooms.get(room);
return set ? set.size : 0;
```

---

## **7.7 `members(room)`**

```js
const list = rooms.members(room);
```

Return table:

| Case                | Return            |
| ------------------- | ----------------- |
| Room exists         | `Array.from(set)` |
| Room does not exist | `[]`              |

Implementation:

```js
const set = this.rooms.get(room);
return set ? Array.from(set) : [];
```

> Note
> The returned array is a snapshot. Mutating it does not mutate the room set.

---

## **7.8 `allRooms()`**

```js
const roomNames = rooms.allRooms();
```

Return table:

| Case                 | Return                          |
| -------------------- | ------------------------------- |
| Manager has rooms    | `Array.from(this.rooms.keys())` |
| Manager has no rooms | `[]`                            |

Implementation:

```js
return Array.from(this.rooms.keys());
```

> Note
> Room order follows JavaScript `Map` key iteration order.

---

## **7.9 `broadcast(room, message, senderSocket = null)`**

```js
rooms.broadcast(room, message);
rooms.broadcast(room, message, senderSocket);
```

Confirmed behavior:

| Case                                  | Result                               |
| ------------------------------------- | ------------------------------------ |
| Room missing                          | No-op                                |
| Room exists                           | Iterates room set                    |
| `senderSocket` omitted                | Sends to all members                 |
| `senderSocket` provided               | Skips exact object reference         |
| Stored member has `rawSend()`         | Calls `rawSend(message)`             |
| Stored member lacks `rawSend()`       | Runtime error possible               |
| `rawSend()` throws                    | Error propagates                     |
| Message is object/array/string/buffer | Forwarded unchanged by `RoomManager` |

Implementation:

```js
const set = this.rooms.get(room);
if (!set) return;

for (const socket of set) {
  if (senderSocket && socket === senderSocket) continue;
  socket.rawSend(message);
}
```

---

# **8. Wire Packet Appendix**

`RoomManager` does not define a wire protocol. It forwards whatever `message` it receives.

| Packet Shape                       | Created By            | Handled By `RoomManager`? |
| ---------------------------------- | --------------------- | ------------------------: |
| Raw string                         | Caller                |               ✅ Forwarded |
| `Buffer`                           | Caller                |               ✅ Forwarded |
| JSON string `[event, data]`        | Event layer / caller  |               ✅ Forwarded |
| JSON string `[event, data, ackId]` | Event layer / caller  |               ✅ Forwarded |
| Ack packet                         | `EventSocket`         |        ❌ Not created here |
| WebSocket frame                    | `WebSocketConnection` |        ❌ Not created here |

The event protocol helper module defines JSON event envelopes through `pack(event, data, ackId)`, returning either `[event, data]` or `[event, data, ackId]` as a JSON string; `RoomManager` itself does not call that helper. 

---

# **9. Integration Appendix**

## **9.1 Integration with `EventSocket`**

`EventSocket` delegates room operations to the room manager:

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

Room broadcast through `EventSocket.to(room).emit(event, data)` creates a JSON packet and excludes the sender:

```js
const msg = JSON.stringify([event, data]);
this.rooms.broadcast(room, msg, this);
```

`EventSocket.rawSend(message)` is the method that makes `RoomManager.broadcast()` useful for real sockets. It normalizes non-string and non-`Buffer` values to JSON, sends through the underlying connection, and can buffer on backpressure. 

---

## **9.2 Integration with `RealtimeIO` Namespaces**

`RealtimeIO` creates a namespace facade where each namespace owns its own room manager:

```js
this.rooms = new RoomManager();
this.sockets = new Map();
```

Namespace-level `to(room).emit(event, data)` creates a JSON packet and calls:

```js
this.rooms.broadcast(room, msg, null);
```

Because the sender argument is `null`, namespace-level broadcasts exclude nobody. 

---

## **9.3 Integration with `RedisClusterAdapter`**

`RedisClusterAdapter` extends `RoomManager`:

```js
export class RedisClusterAdapter extends RoomManager
```

Its `broadcast(room, data, senderSocket = null)` first calls `super.broadcast(room, data, senderSocket)` for local delivery, then publishes a relay packet when the adapter is ready. It is explicitly broadcast-only and does not implement distributed room presence. 

---

# **10. Local-Only Semantics Appendix**

Base `RoomManager` is local-only.

```txt
Node process A
└── RoomManager
    └── "lobby" -> Set(socketA, socketB)

Node process B
└── RoomManager
    └── "lobby" -> Set(socketC)
```

A base broadcast in process A:

```js
rooms.broadcast('lobby', msg);
```

reaches only `socketA` and `socketB`.

It does not reach `socketC`.

| Capability                       | Base `RoomManager` |
| -------------------------------- | -----------------: |
| Local room membership            |                  ✅ |
| Local broadcast                  |                  ✅ |
| Sender exclusion                 |                  ✅ |
| Cross-node broadcast relay       |                  ❌ |
| Distributed room presence        |                  ❌ |
| Direct cross-node socket routing |                  ❌ |
| Redis Pub/Sub                    |                  ❌ |

---

# **11. Error and Failure Appendix**

`RoomManager` has no explicit `throw` statements. Runtime errors may still occur because JavaScript object shape is not enforced.

| Failure                            | Cause                                  | Built-In Handling      |
| ---------------------------------- | -------------------------------------- | ---------------------- |
| `socket.rawSend is not a function` | Room member lacks `rawSend()`          | ❌ None                 |
| `rawSend()` throws                 | Socket implementation throws           | ❌ Error propagates     |
| `this.rooms.has is not a function` | Backing field was replaced             | ❌ Error propagates     |
| `set.has is not a function`        | Room value was replaced with non-`Set` | ❌ Error propagates     |
| Broadcast stops early              | A prior `rawSend()` threw              | ❌ No retry or catch    |
| Stale socket remains               | `leaveAll()` not called                | ❌ No automatic pruning |

---

# **12. Cleanup Appendix**

## **12.1 Cleanup Performed by `RoomManager`**

| Cleanup Action                       | Implemented? | Trigger                     |
| ------------------------------------ | -----------: | --------------------------- |
| Delete empty room after `leave()`    |            ✅ | Last member removed         |
| Delete empty room after `leaveAll()` |            ✅ | Last member removed         |
| Remove socket from every room        |            ✅ | `leaveAll(socket)`          |
| Remove closed socket automatically   |            ❌ | Not observed by this module |
| Clear all rooms at once              |            ❌ | No method provided          |
| Close sockets                        |            ❌ | Not part of this module     |

## **12.2 Cleanup Performed by Adjacent Layers**

`EventSocket` listens for the underlying connection’s `close` event and calls `this.leaveAll()` before emitting `disconnect`. That is adjacent-layer cleanup, not a timer or listener inside `RoomManager`. 

---

# **13. Security Appendix**

| Concern                    | `RoomManager` Behavior | Required External Policy                    |
| -------------------------- | ---------------------- | ------------------------------------------- |
| Room authorization         | ❌ Not implemented      | Middleware/application checks               |
| Room name validation       | ❌ Not implemented      | Validate type, length, prefix, tenant       |
| Broadcast authorization    | ❌ Not implemented      | Check sender permissions                    |
| Reserved event blocking    | ❌ Not implemented      | Event layer / plugin policy                 |
| JSON schema validation     | ❌ Not implemented      | Application or protocol validation          |
| Backpressure protection    | ❌ Not in this module   | `EventSocket.rawSend()` / connection        |
| Distributed trust boundary | ❌ Not applicable       | Redis adapter / deployment policy           |
| Stale socket cleanup       | ❌ Not automatic        | Call `leaveAll()` or use `EventSocket` path |

Safe room-name wrapper example:

```js
function normalizeRoomName(room) {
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

> Warning
> The validation wrapper above is an application pattern. It is not part of `RoomManager`.

---

# **14. Performance Appendix**

| Operation                                | Expected Complexity | Allocation Behavior               | Notes                        |
| ---------------------------------------- | ------------------: | --------------------------------- | ---------------------------- |
| `constructor()`                          |                O(1) | One `Map`                         | Initializes backing state    |
| `join(room, socket)`                     |        O(1) average | Allocates `Set` only for new room | Uses `Map` + `Set.add()`     |
| `leave(room, socket)`                    |        O(1) average | No normal allocation              | Deletes room if empty        |
| `leaveAll(socket)`                       |                O(R) | No normal allocation              | Scans all rooms              |
| `has(room, socket)`                      |        O(1) average | None                              | Object identity              |
| `size(room)`                             |        O(1) average | None                              | Reads `set.size`             |
| `members(room)`                          |                O(N) | Allocates array                   | Snapshot members             |
| `allRooms()`                             |                O(R) | Allocates array                   | Snapshot room keys           |
| `broadcast(room, message, senderSocket)` |                O(N) | No snapshot allocation            | Calls `rawSend()` per target |

Where:

```txt
R = number of rooms
N = number of members in the target room
```

Optimization reminders:

| Goal                              | Pattern                                    |
| --------------------------------- | ------------------------------------------ |
| Avoid per-recipient serialization | Serialize once before `broadcast()`        |
| Avoid large `leaveAll()` scans    | Scope managers by namespace or tenant      |
| Avoid stale sockets               | Cleanup with `leaveAll()`                  |
| Avoid snapshot allocation         | Use built-in `broadcast()`                 |
| Need stable recipient list        | Use `members()` and custom wrapper         |
| Need error isolation              | Wrap per-socket `rawSend()` in `try/catch` |

---

# **15. Compatibility Appendix**

`RoomManager` itself uses only standard JavaScript built-ins.

| Runtime Feature     | Used Directly? | Notes                             |
| ------------------- | -------------: | --------------------------------- |
| `Map`               |              ✅ | Room registry                     |
| `Set`               |              ✅ | Room membership                   |
| `Array.from()`      |              ✅ | Snapshot arrays                   |
| `Buffer`            |              ❌ | Not directly referenced           |
| `EventEmitter`      |              ❌ | No event API                      |
| Node HTTP server    |              ❌ | Handled elsewhere                 |
| Node socket         |              ❌ | Only socket-like object is stored |
| Browser `WebSocket` |              ❌ | Not referenced                    |
| Redis client        |              ❌ | Redis adapter only                |
| WebRTC APIs         |              ❌ | Not referenced                    |
| Timers              |              ❌ | No timers                         |
| Imports             |              ❌ | No imports                        |

> Note
> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

---

# **16. Public vs Internal Appendix**

## **16.1 Public Export**

```js
RoomManager
```

## **16.2 Public Methods**

```js
join(room, socket)
leave(room, socket)
leaveAll(socket)
has(room, socket)
size(room)
members(room)
allRooms()
broadcast(room, message, senderSocket = null)
```

## **16.3 Publicly Reachable Backing State**

```js
roomManager.rooms
```

This field is reachable but should be treated as backing state.

> Warning
> Direct mutation can break method assumptions. Room values must be `Set` instances for `leaveAll()`, `members()`, and `broadcast()` to work correctly.

## **16.4 Not Part of This Module**

| Feature                    | Status                    |
| -------------------------- | ------------------------- |
| `EventSocket` ack tracking | External dependency       |
| `RealtimeIO` middleware    | External dependency       |
| Redis relay                | External adapter          |
| WebSocket frames           | Core connection module    |
| Packet packing/unpacking   | Event protocol module     |
| Reserved event dispatch    | Event socket / engine     |
| Backpressure buffering     | Event socket / connection |
| Authentication             | Application / middleware  |

---

# **17. Code / Comment Mismatch Appendix**

No functional code/comment mismatch is required for `RoomManager`.

| Comment / Claim                                                | Code Behavior                                                                 | Assessment                                           |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------- |
| `room -> Set<EventSocket>`                                     | Constructor creates `new Map()`, `join()` creates `new Set()` values          | ✅ Matches intended state shape                       |
| “Broadcast a raw message to a room”                            | `broadcast()` forwards `message` unchanged to `socket.rawSend(message)`       | ✅ Matches                                            |
| “If senderSocket is provided, it will NOT receive the message” | Sender is skipped when `senderSocket` is truthy and `socket === senderSocket` | ✅ Mostly matches; exclusion is object-identity based |

> Note
> The sender comment is accurate for normal socket-object usage. More precisely, exclusion occurs only for the exact same object reference, and only when `senderSocket` is truthy.

---

# **18. Behavior Checklist**

| Behavior                                                     | Confirmed |
| ------------------------------------------------------------ | --------: |
| Module uses strict mode                                      |         ✅ |
| Module exports `RoomManager`                                 |         ✅ |
| Constructor creates `this.rooms`                             |         ✅ |
| Room map values are `Set` instances when created by `join()` |         ✅ |
| `join()` creates missing room                                |         ✅ |
| `join()` is idempotent for the same socket reference         |         ✅ |
| `leave()` no-ops on missing room                             |         ✅ |
| `leave()` deletes empty rooms                                |         ✅ |
| `leaveAll()` scans all rooms                                 |         ✅ |
| `leaveAll()` deletes rooms that become empty                 |         ✅ |
| `has()` returns `false` for missing rooms                    |         ✅ |
| `size()` returns `0` for missing rooms                       |         ✅ |
| `members()` returns `[]` for missing rooms                   |         ✅ |
| `members()` returns a snapshot array                         |         ✅ |
| `allRooms()` returns a snapshot array                        |         ✅ |
| `broadcast()` no-ops for missing rooms                       |         ✅ |
| `broadcast()` skips sender by object identity                |         ✅ |
| `broadcast()` calls `rawSend()`                              |         ✅ |
| `broadcast()` serializes JSON                                |         ❌ |
| `broadcast()` catches send errors                            |         ❌ |
| `RoomManager` emits events                                   |         ❌ |
| `RoomManager` manages distributed presence                   |         ❌ |

---

# **19. Minimal Test Appendix**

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

rooms.join('lobby', alice);
rooms.join('lobby', bob);

assert.equal(rooms.size('lobby'), 2);
assert.equal(rooms.has('lobby', alice), true);
assert.equal(rooms.has('lobby', bob), true);

rooms.broadcast('lobby', 'hello', alice);

assert.deepEqual(alice.sent, []);
assert.deepEqual(bob.sent, ['hello']);

rooms.leave('lobby', bob);

assert.equal(rooms.size('lobby'), 1);

rooms.leaveAll(alice);

assert.equal(rooms.size('lobby'), 0);
assert.deepEqual(rooms.allRooms(), []);
```

---

# **20. Production Usage Checklist**

Use this checklist before relying on `RoomManager` in application code:

| Check                                      | Recommended Action                         |
| ------------------------------------------ | ------------------------------------------ |
| Room names come from clients               | Validate and authorize before `join()`     |
| Sockets may disconnect                     | Call `leaveAll(socket)` during cleanup     |
| Broadcast payload is event JSON            | Serialize before `broadcast()`             |
| Broadcast should exclude sender            | Pass exact socket object as third argument |
| Broadcast should include sender            | Omit third argument or pass `null`         |
| One broken socket should not stop delivery | Use a safe wrapper around `members()`      |
| Multiple namespaces exist                  | Use one manager per namespace              |
| Multi-process deployment exists            | Use adapter layer for relay                |
| Presence must be distributed               | Build separate presence system             |
| Direct room mutation is tempting           | Prefer public methods                      |

---

# **21. Documentation Set Quality Gate**

This documentation set for `src/ws/skins/events/room-manager.js` includes:

| Required Coverage                         | Location         |
| ----------------------------------------- | ---------------- |
| Title and one-paragraph summary           | Chapter 1        |
| When to use it vs not use it              | Chapter 1        |
| Mental model, lifecycle, integration flow | Chapters 1 and 3 |
| Quick start                               | Chapter 1        |
| Exhaustive API reference                  | Chapter 2        |
| Configuration/options deep dive           | Chapter 2        |
| Event table / no-event clarification      | Chapter 2        |
| Room state and broadcast semantics        | Chapter 3        |
| At least 8 relevant recipes               | Chapter 4        |
| Performance and optimization guidance     | Chapter 5        |
| Security and safety notes                 | Chapters 5 and 7 |
| Compatibility/runtime assumptions         | Chapters 5 and 7 |
| Troubleshooting matrix                    | Chapter 6        |
| FAQ with 8+ direct questions              | Chapter 6        |
| Reference appendix                        | Chapter 7        |

Categories that do not apply were documented as not implemented rather than invented: constructor options, emitted events, WebSocket frame handling, acknowledgements, Redis relay in the base module, distributed presence, authentication, authorization, and automatic socket-close observation.

---

# **22. Final Reference Summary**

`RoomManager` is a small local room adapter. It does exactly these things:

```txt
create Map
join socket into Set
leave socket from Set
leave socket from every Set
check membership
count members
list members
list rooms
broadcast raw message with optional sender exclusion
```

It does not do these things:

```txt
authenticate
authorize
validate room names
pack event JSON
unpack event JSON
track acks
emit join/leave events
handle WebSocket frames
manage backpressure
catch send errors
prune closed sockets automatically
relay across Redis
track distributed presence
```

The stable operational rule is:

```js
rooms.broadcast(room, message, senderSocket);
```

looks up the local room set, skips `senderSocket` only when the stored socket is the exact same object reference, and calls:

```js
socket.rawSend(message);
```

for every remaining local room member. 

Reply: “Begin Chapter 8” to continue.

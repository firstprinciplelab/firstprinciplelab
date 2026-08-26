# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 11 — Annotated Source Walkthrough and Code-Level Invariants**

## *(Production-Grade, Enterprise-Level Documentation)*

# **1. Chapter Summary**

This chapter walks through `src/ws/skins/events/room-manager.js` from top to bottom and explains the exact behavior proven by the implementation. The module is intentionally small: it exports one class, `RoomManager`, creates one in-memory `Map`, stores room members in `Set` instances, and broadcasts raw messages by calling `socket.rawSend(message)` on local room members.

This chapter does not add new APIs. It is an annotated reading guide for the source.

---

# **2. Full Source Under Review**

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

  /**
   * Broadcast a raw message to a room.
   * If senderSocket is provided, it will NOT receive the message.
   */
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

# **3. Top-Level Module Structure**

```js
'use strict';

// src/ws/skins/events/room-manager.js

export class RoomManager {
  // ...
}
```

## **Confirmed Behavior**

| Source Element                                     | Meaning                                 |
| -------------------------------------------------- | --------------------------------------- |
| `'use strict';`                                    | Runs the module body in strict mode     |
| `export class RoomManager`                         | Defines a named ESM export              |
| No imports                                         | The module has no external dependencies |
| No default export                                  | Consumers must import the named export  |
| No top-level state other than the class definition | Each instance owns its own room map     |

## **Import Form**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';
```

## **Not Present**

| Feature                    | Status        |
| -------------------------- | ------------- |
| `export default`           | ❌ Not present |
| Constructor factory        | ❌ Not present |
| Singleton manager          | ❌ Not present |
| Shared global room map     | ❌ Not present |
| `EventEmitter` inheritance | ❌ Not present |
| Redis client import        | ❌ Not present |

---

# **4. Constructor Walkthrough**

```js
constructor() {
  this.rooms = new Map(); // room -> Set<EventSocket>
}
```

## **What It Does**

The constructor creates a new `Map` and assigns it to the public instance field `rooms`.

```txt
RoomManager instance
└── rooms: Map
```

## **Confirmed Invariants**

| Invariant                                          | Proven By                                  |
| -------------------------------------------------- | ------------------------------------------ |
| Every new instance starts empty                    | `new Map()`                                |
| Room state is instance-local                       | `this.rooms`, not module-level state       |
| Room keys are JavaScript `Map` keys                | Backing storage is `Map`                   |
| Room members are intended to be `Set<EventSocket>` | Source comment and `join()` implementation |
| No options are accepted                            | Constructor has no parameters              |
| No async setup happens                             | Constructor contains only `new Map()`      |

## **Operational Meaning**

Two instances do not share rooms:

```js
const a = new RoomManager();
const b = new RoomManager();

a.join('lobby', socket);

console.log(a.size('lobby')); // 1
console.log(b.size('lobby')); // 0
```

## **No Constructor Options**

The following is accepted by JavaScript but ignored by the class because the constructor has no parameters:

```js
const rooms = new RoomManager({ anything: true });
```

The object is not read or stored.

---

# **5. `join(room, socket)` Walkthrough**

```js
join(room, socket) {
  if (!this.rooms.has(room)) this.rooms.set(room, new Set());
  this.rooms.get(room).add(socket);
}
```

## **Step-by-Step Behavior**

```txt
join(room, socket)
│
├─ Check whether this.rooms already has room
│
├─ If not:
│    └─ Create new Set and store it under room
│
└─ Add socket to the room Set
```

## **State Transition**

Before:

```txt
rooms = Map {}
```

Call:

```js
rooms.join('lobby', socketA);
```

After:

```txt
rooms = Map {
  "lobby" => Set(socketA)
}
```

Call:

```js
rooms.join('lobby', socketB);
```

After:

```txt
rooms = Map {
  "lobby" => Set(socketA, socketB)
}
```

## **Confirmed Invariants**

| Invariant                                    | Source Proof                                       |
| -------------------------------------------- | -------------------------------------------------- |
| Missing room is created                      | `this.rooms.set(room, new Set())`                  |
| Existing room is reused                      | Creation only happens when `!this.rooms.has(room)` |
| Membership uses `Set`                        | `new Set()` and `.add(socket)`                     |
| Duplicate same-object joins do not duplicate | JavaScript `Set.add()` behavior                    |
| Socket shape is not validated                | No check for `socket.rawSend`                      |
| Room key is not validated                    | No type check for `room`                           |
| Method returns `undefined`                   | No `return` statement                              |

## **Important Consequence**

`join()` accepts any socket-like or non-socket object at join time:

```js
rooms.join('lobby', { id: 'not-a-real-socket' });
```

This does not fail during `join()`. It can fail later during `broadcast()` if the object does not provide `rawSend(message)`.

---

# **6. `leave(room, socket)` Walkthrough**

```js
leave(room, socket) {
  if (!this.rooms.has(room)) return;
  const set = this.rooms.get(room);
  set.delete(socket);
  if (set.size === 0) this.rooms.delete(room);
}
```

## **Step-by-Step Behavior**

```txt
leave(room, socket)
│
├─ If room does not exist:
│    └─ Return immediately
│
├─ Get the room Set
│
├─ Delete socket from Set
│
└─ If Set is empty:
     └─ Delete the room key
```

## **Confirmed Invariants**

| Invariant                         | Source Proof                                  |
| --------------------------------- | --------------------------------------------- |
| Missing room is safe              | `if (!this.rooms.has(room)) return`           |
| Removal is object-reference based | `set.delete(socket)`                          |
| Empty room cleanup is automatic   | `if (set.size === 0) this.rooms.delete(room)` |
| Other rooms are not touched       | Only one `room` key is read                   |
| Method does not close sockets     | No socket method is called                    |
| Method returns `undefined`        | No value is returned                          |

## **State Transition**

Initial:

```txt
"lobby" -> Set(socketA, socketB)
```

Call:

```js
rooms.leave('lobby', socketA);
```

After:

```txt
"lobby" -> Set(socketB)
```

Call:

```js
rooms.leave('lobby', socketB);
```

After:

```txt
rooms = Map {}
```

The room key is removed when the final member leaves.

---

# **7. `leaveAll(socket)` Walkthrough**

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

## **Step-by-Step Behavior**

```txt
leaveAll(socket)
│
├─ Iterate every [room, set] in this.rooms
│
├─ If set contains socket:
│    ├─ Delete socket from set
│    └─ Delete room if set becomes empty
│
└─ Finish after scanning all rooms
```

## **Confirmed Invariants**

| Invariant                         | Source Proof                                  |
| --------------------------------- | --------------------------------------------- |
| Scans every room                  | `for (const [room, set] of this.rooms)`       |
| Checks membership before deleting | `if (set.has(socket))`                        |
| Removes by object reference       | `set.delete(socket)`                          |
| Deletes rooms that become empty   | `if (set.size === 0) this.rooms.delete(room)` |
| Does not disconnect socket        | No socket method is called                    |
| Does not return removed rooms     | No array or count is returned                 |

## **Performance Implication**

`leaveAll(socket)` is proportional to the number of rooms in the manager.

```txt
Cost ≈ one scan over all room entries
```

This is important for disconnect cleanup in applications with many rooms.

## **Example**

```js
rooms.join('lobby', socket);
rooms.join('support', socket);
rooms.join('support', otherSocket);

rooms.leaveAll(socket);

console.log(rooms.has('lobby', socket));   // false
console.log(rooms.has('support', socket)); // false
console.log(rooms.has('support', otherSocket)); // true
```

---

# **8. `has(room, socket)` Walkthrough**

```js
has(room, socket) {
  const set = this.rooms.get(room);
  return !!set && set.has(socket);
}
```

## **Step-by-Step Behavior**

```txt
has(room, socket)
│
├─ Read room Set with this.rooms.get(room)
│
├─ If no set exists:
│    └─ Return false
│
└─ Return set.has(socket)
```

## **Confirmed Invariants**

| Case                                         |  Return |
| -------------------------------------------- | ------: |
| Room exists and contains exact socket object |  `true` |
| Room exists but contains a different object  | `false` |
| Room does not exist                          | `false` |

## **Object Identity Example**

```js
const socketA = { id: 'same', rawSend() {} };
const socketB = { id: 'same', rawSend() {} };

rooms.join('lobby', socketA);

console.log(rooms.has('lobby', socketA)); // true
console.log(rooms.has('lobby', socketB)); // false
```

`has()` does not compare `socket.id`.

---

# **9. `size(room)` Walkthrough**

```js
size(room) {
  const set = this.rooms.get(room);
  return set ? set.size : 0;
}
```

## **Step-by-Step Behavior**

```txt
size(room)
│
├─ Read room Set
│
├─ If set exists:
│    └─ Return set.size
│
└─ Otherwise:
     └─ Return 0
```

## **Confirmed Invariants**

| Case                            |                                                                         Return |
| ------------------------------- | -----------------------------------------------------------------------------: |
| Existing room with members      |                                                              Number of members |
| Existing room with zero members | Normally not reachable through public methods, because empty rooms are deleted |
| Missing room                    |                                                                            `0` |

## **Operational Meaning**

`size(room)` cannot distinguish between:

```txt
room does not exist
```

and:

```txt
room exists but has zero members
```

Through public methods, empty rooms are deleted, so `0` normally means the room is absent.

---

# **10. `members(room)` Walkthrough**

```js
members(room) {
  const set = this.rooms.get(room);
  return set ? Array.from(set) : [];
}
```

## **Step-by-Step Behavior**

```txt
members(room)
│
├─ Read room Set
│
├─ If set exists:
│    └─ Return Array.from(set)
│
└─ Otherwise:
     └─ Return []
```

## **Confirmed Invariants**

| Invariant                        | Source Proof                          |
| -------------------------------- | ------------------------------------- |
| Missing room returns empty array | `: []`                                |
| Existing room returns an array   | `Array.from(set)`                     |
| Returned array is a snapshot     | `Array.from(...)` creates a new array |
| The live `Set` is not returned   | Method returns array, not `set`       |
| Socket objects are not cloned    | `Array.from(set)` copies references   |

## **Snapshot Example**

```js
rooms.join('lobby', socket);

const list = rooms.members('lobby');
list.length = 0;

console.log(rooms.size('lobby')); // 1
```

Mutating the returned array does not remove the socket from the room.

---

# **11. `allRooms()` Walkthrough**

```js
allRooms() {
  return Array.from(this.rooms.keys());
}
```

## **Step-by-Step Behavior**

```txt
allRooms()
│
└─ Return Array.from(this.rooms.keys())
```

## **Confirmed Invariants**

| Invariant                         | Source Proof                          |
| --------------------------------- | ------------------------------------- |
| Returns an array                  | `Array.from(...)`                     |
| Returns room keys only            | `this.rooms.keys()`                   |
| Does not return room members      | Only keys are collected               |
| Snapshot array                    | `Array.from(...)` creates a new array |
| Order follows `Map` key iteration | Uses `Map.prototype.keys()`           |

## **Example**

```js
rooms.join('lobby', socketA);
rooms.join('support', socketB);

console.log(rooms.allRooms()); // ["lobby", "support"]
```

---

# **12. `broadcast(room, message, senderSocket = null)` Walkthrough**

```js
/**
 * Broadcast a raw message to a room.
 * If senderSocket is provided, it will NOT receive the message.
 */
broadcast(room, message, senderSocket = null) {
  const set = this.rooms.get(room);
  if (!set) return;

  for (const socket of set) {
    if (senderSocket && socket === senderSocket) continue;
    socket.rawSend(message);
  }
}
```

## **Step-by-Step Behavior**

```txt
broadcast(room, message, senderSocket = null)
│
├─ Read room Set
│
├─ If room does not exist:
│    └─ Return immediately
│
└─ For each socket in the room Set:
     │
     ├─ If senderSocket is truthy AND socket === senderSocket:
     │    └─ Skip this socket
     │
     └─ Otherwise:
          └─ socket.rawSend(message)
```

## **Confirmed Invariants**

| Invariant                           | Source Proof                   |
| ----------------------------------- | ------------------------------ |
| Missing room is no-op               | `if (!set) return`             |
| Iterates live `Set`                 | `for (const socket of set)`    |
| Does not call `members()`           | Iterates `set` directly        |
| Sender exclusion is object identity | `socket === senderSocket`      |
| Falsy sender excludes nobody        | `if (senderSocket && ...)`     |
| Message is forwarded unchanged      | `socket.rawSend(message)`      |
| Socket must provide `rawSend()`     | Method calls it directly       |
| No error handling                   | No `try/catch`                 |
| No serialization                    | No `JSON.stringify()`          |
| No acknowledgement behavior         | No ack ID or callback handling |
| No return value                     | No `return` value after sends  |

## **Sender Exclusion Matrix**

| `senderSocket` Value            | Exclusion Behavior     |
| ------------------------------- | ---------------------- |
| Exact socket object in room     | That socket is skipped |
| Different object with same `id` | Not skipped            |
| `null`                          | No socket skipped      |
| `undefined`                     | No socket skipped      |
| `false`                         | No socket skipped      |
| `0`                             | No socket skipped      |
| Empty string                    | No socket skipped      |

## **Raw Forwarding Example**

```js
const payload = { event: 'custom', data: { ok: true } };

rooms.join('lobby', socket);
rooms.broadcast('lobby', payload);

console.log(socket.sent[0] === payload); // true, for a fake socket that stores references
```

`RoomManager` does not clone or encode `payload`.

---

# **13. Code Comment Audit**

The only method-level comment is:

```js
/**
 * Broadcast a raw message to a room.
 * If senderSocket is provided, it will NOT receive the message.
 */
```

## **Comment vs Implementation**

| Comment Claim                         | Implementation                                          | Assessment                                    |
| ------------------------------------- | ------------------------------------------------------- | --------------------------------------------- |
| Broadcasts a raw message              | `socket.rawSend(message)`                               | ✅ Confirmed                                   |
| Sends to a room                       | `const set = this.rooms.get(room)`                      | ✅ Confirmed                                   |
| Sender does not receive when provided | `if (senderSocket && socket === senderSocket) continue` | ✅ Confirmed for truthy exact object reference |

## **More Precise Wording**

A more exact description would be:

```txt
Broadcast a raw message to all local members of a room.
If senderSocket is truthy, the exact same socket object reference is skipped.
```

This is more precise because the code does not compare socket IDs and does not exclude anything when `senderSocket` is falsy.

---

# **14. Method Return Value Audit**

None of the mutating methods return `this`.

| Method                                   |        Explicit Return? | Effective Return |
| ---------------------------------------- | ----------------------: | ---------------- |
| `constructor()`                          |   Constructor semantics | New instance     |
| `join(room, socket)`                     |                    ❌ No | `undefined`      |
| `leave(room, socket)`                    | Sometimes bare `return` | `undefined`      |
| `leaveAll(socket)`                       |                    ❌ No | `undefined`      |
| `has(room, socket)`                      |                   ✅ Yes | `boolean`        |
| `size(room)`                             |                   ✅ Yes | `number`         |
| `members(room)`                          |                   ✅ Yes | `Array`          |
| `allRooms()`                             |                   ✅ Yes | `Array`          |
| `broadcast(room, message, senderSocket)` | Sometimes bare `return` | `undefined`      |

## **Chainability Boundary**

This is not chainable at the `RoomManager` level:

```js
rooms.join('lobby', socket).broadcast('lobby', 'hello');
// TypeError, because join() returns undefined
```

Higher-level wrappers may provide chainability, but `RoomManager` itself does not.

---

# **15. Mutation Audit**

## **Methods That Mutate `this.rooms`**

| Method          | Mutation                                        |
| --------------- | ----------------------------------------------- |
| `constructor()` | Creates the `Map`                               |
| `join()`        | May create room set; adds socket                |
| `leave()`       | Deletes socket; may delete room                 |
| `leaveAll()`    | Deletes socket from many sets; may delete rooms |

## **Methods That Do Not Mutate Room Membership**

| Method        | Behavior                            |
| ------------- | ----------------------------------- |
| `has()`       | Reads only                          |
| `size()`      | Reads only                          |
| `members()`   | Reads and allocates snapshot        |
| `allRooms()`  | Reads and allocates snapshot        |
| `broadcast()` | Does not directly mutate room state |

> Note
> `broadcast()` does not mutate `this.rooms` directly, but a socket’s `rawSend()` implementation could have side effects outside this module. The manager does not prevent that.

---

# **16. Error Behavior Audit**

The module has no explicit `throw` statements.

Runtime errors can still occur when expected shapes are not preserved.

| Error Source             | Example                                  | Built-In Handling |
| ------------------------ | ---------------------------------------- | ----------------- |
| Replaced `this.rooms`    | `rooms.rooms = {}`                       | ❌ None            |
| Non-`Set` room value     | `rooms.rooms.set('x', [])`               | ❌ None            |
| Member lacks `rawSend()` | `rooms.join('x', {})` then `broadcast()` | ❌ None            |
| `rawSend()` throws       | Socket implementation error              | ❌ None            |
| Invalid direct mutation  | External code corrupts backing map       | ❌ None            |

## **Failure Example**

```js
rooms.join('lobby', { id: 'bad-member' });

rooms.broadcast('lobby', 'hello');
// Runtime failure because bad-member.rawSend is missing
```

## **Confirmed Non-Behavior**

`RoomManager` does not:

```txt
catch
retry
log
remove failed socket
close failed socket
emit error event
```

---

# **17. Allocation Audit**

| Operation                        | Allocation                            |
| -------------------------------- | ------------------------------------- |
| `new RoomManager()`              | Allocates one `Map`                   |
| First `join()` for a room        | Allocates one `Set`                   |
| Additional `join()` to same room | No new room set                       |
| `leave()`                        | No normal allocation                  |
| `leaveAll()`                     | No normal allocation                  |
| `has()`                          | No normal allocation                  |
| `size()`                         | No normal allocation                  |
| `members()`                      | Allocates one array                   |
| `allRooms()`                     | Allocates one array                   |
| `broadcast()`                    | No snapshot allocation by this method |

## **Hot Path Implication**

For high-frequency broadcasts, built-in `broadcast()` avoids array allocation because it iterates the live set directly.

```js
for (const socket of set) {
  socket.rawSend(message);
}
```

For stable snapshot delivery, use `members()`, but that intentionally allocates an array.

---

# **18. Locality Audit**

The implementation contains only local in-memory state.

| Distributed Feature     | Present? |
| ----------------------- | -------: |
| Redis publish           |        ❌ |
| Redis subscribe         |        ❌ |
| Cluster server ID       |        ❌ |
| Namespace ID            |        ❌ |
| Cross-node presence     |        ❌ |
| Remote socket lookup    |        ❌ |
| Inter-process broadcast |        ❌ |

`RoomManager` should therefore be documented and operated as local-only.

```txt
One RoomManager instance
=
One local room registry
```

---

# **19. Security Audit**

The source performs no security checks.

| Security Concern        | Code Behavior |
| ----------------------- | ------------- |
| Room name validation    | ❌ Not checked |
| User authorization      | ❌ Not checked |
| Tenant isolation        | ❌ Not checked |
| Reserved event blocking | ❌ Not checked |
| Payload validation      | ❌ Not checked |
| Message size limits     | ❌ Not checked |
| Socket authentication   | ❌ Not checked |
| Sender permission       | ❌ Not checked |

## **Required External Controls**

Applications should enforce these before using the manager:

```js
assertAuthenticated(socket);
assertCanJoin(socket, room);
assertCanBroadcast(socket, room, event);
assertValidRoomName(room);
```

`RoomManager` will not enforce them.

---

# **20. Invariant Checklist for Maintainers**

Future maintainers should preserve these invariants unless making a deliberate breaking change.

| Invariant                            | Why It Matters                                                |
| ------------------------------------ | ------------------------------------------------------------- |
| `RoomManager` remains a named export | Existing imports depend on it                                 |
| Constructor creates an empty `Map`   | All methods assume map semantics                              |
| Room values are `Set` instances      | Join idempotence and membership checks depend on this         |
| Members are exact object references  | `EventSocket` joins itself and sender exclusion uses identity |
| Empty rooms are deleted              | Prevents room map accumulation                                |
| `members()` returns array snapshot   | Callers can inspect without mutating live set                 |
| `allRooms()` returns array snapshot  | Callers can inspect room names safely                         |
| `broadcast()` forwards raw `message` | Packet encoding stays outside this module                     |
| `broadcast()` calls `rawSend()`      | EventSocket integration depends on this                       |
| `broadcast()` remains local-only     | Redis behavior belongs to adapter modules                     |

---

# **21. Annotated Minimal Reimplementation**

The following is not a replacement file. It is a teaching version of the same behavior with expanded comments.

```js
export class RoomManager {
  constructor() {
    // Local registry:
    // room key -> Set of socket object references
    this.rooms = new Map();
  }

  join(room, socket) {
    // Create the room lazily on first join.
    if (!this.rooms.has(room)) {
      this.rooms.set(room, new Set());
    }

    // Set membership is object-reference based.
    this.rooms.get(room).add(socket);
  }

  leave(room, socket) {
    // Missing rooms are safe no-ops.
    if (!this.rooms.has(room)) return;

    const set = this.rooms.get(room);

    // Delete the exact socket object reference.
    set.delete(socket);

    // Remove empty room sets from the registry.
    if (set.size === 0) {
      this.rooms.delete(room);
    }
  }

  leaveAll(socket) {
    // Scan all rooms because the manager does not maintain
    // a reverse socket -> rooms index.
    for (const [room, set] of this.rooms) {
      if (set.has(socket)) {
        set.delete(socket);

        if (set.size === 0) {
          this.rooms.delete(room);
        }
      }
    }
  }

  has(room, socket) {
    const set = this.rooms.get(room);

    // Missing room returns false.
    return !!set && set.has(socket);
  }

  size(room) {
    const set = this.rooms.get(room);

    // Missing room returns zero.
    return set ? set.size : 0;
  }

  members(room) {
    const set = this.rooms.get(room);

    // Return a snapshot array, not the live Set.
    return set ? Array.from(set) : [];
  }

  allRooms() {
    // Return a snapshot array of room keys.
    return Array.from(this.rooms.keys());
  }

  broadcast(room, message, senderSocket = null) {
    const set = this.rooms.get(room);

    // Missing room is a no-op.
    if (!set) return;

    // Iterate the live Set directly.
    for (const socket of set) {
      // Sender exclusion is exact object identity.
      if (senderSocket && socket === senderSocket) continue;

      // Forward the message unchanged.
      socket.rawSend(message);
    }
  }
}
```

---

# **22. Chapter Summary**

The source for `RoomManager` proves a compact and deterministic contract: one instance-local `Map`, lazily created `Set` room memberships, object-reference joins and leaves, empty-room cleanup, snapshot inspection helpers, and raw local broadcast through `socket.rawSend(message)`. The implementation does not validate room names, authorize membership, serialize packets, catch send errors, track acknowledgements, manage backpressure, emit events, or relay across processes. Those behaviors belong outside this module.

Reply: “Begin Chapter 12” to continue.

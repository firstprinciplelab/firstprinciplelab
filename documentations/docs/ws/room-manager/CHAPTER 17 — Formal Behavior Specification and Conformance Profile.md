# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 17 — Formal Behavior Specification and Conformance Profile**

## *(Production-Grade, Enterprise-Level Documentation)*

> Note
> Some previously uploaded source files have expired from the file index. This chapter continues from the established `RoomManager` source behavior documented in Chapters 1–16. Re-upload the source bundle if fresh file-index verification is needed for later chapters.

# **1. Chapter Summary**

This chapter defines a formal behavior specification for `RoomManager`. It describes the module in terms of state, operations, preconditions, postconditions, invariants, and conformance rules. The purpose is to give maintainers and adapter authors a precise checklist for determining whether an implementation, wrapper, subclass, or replacement remains compatible with the source-backed `RoomManager` contract.

The implementation being specified is:

```txt
RoomManager
  rooms: Map<room, Set<socket>>

  join(room, socket)
  leave(room, socket)
  leaveAll(socket)
  has(room, socket)
  size(room)
  members(room)
  allRooms()
  broadcast(room, message, senderSocket = null)
```

The core delivery rule is:

```js
socket.rawSend(message);
```

---

# **2. Formal State Definition**

A `RoomManager` instance owns one mutable state field:

```js
this.rooms = new Map();
```

Formal model:

```txt
State S = {
  rooms: Map<RoomKey, Set<SocketRef>>
}
```

Where:

| Symbol         | Meaning                                               |
| -------------- | ----------------------------------------------------- |
| `RoomKey`      | Any JavaScript value accepted as a `Map` key          |
| `SocketRef`    | Any JavaScript value stored in a room set             |
| `Message`      | Any JavaScript value passed to `broadcast()`          |
| `senderSocket` | Optional socket reference to exclude during broadcast |

The intended runtime shape is:

```txt
Map<any, Set<any>>
```

The intended socket member shape for successful broadcast is:

```txt
{ rawSend(message): any }
```

However, `join()` does not enforce that shape.

---

# **3. Global Invariants**

These invariants hold when the manager is used only through its public methods and external code does not corrupt `rooms.rooms`.

| Invariant                                             | Formal Statement                                                       |
| ----------------------------------------------------- | ---------------------------------------------------------------------- |
| `rooms` is a `Map`                                    | `manager.rooms instanceof Map === true` after construction             |
| Room values are `Set` instances                       | Every room created by `join()` maps to `new Set()`                     |
| Duplicate same-reference joins are idempotent         | A set contains at most one entry for the same socket object reference  |
| Empty rooms are removed after public leave operations | `leave()` and `leaveAll()` delete a room when its set reaches size `0` |
| Membership is object-reference based                  | `has(room, socket)` depends on `Set.has(socket)`                       |
| Room keys follow `Map` identity                       | No key normalization or string conversion occurs                       |
| Snapshot helpers allocate arrays                      | `members()` and `allRooms()` return arrays, not live collections       |
| Broadcast is local                                    | Only sockets in the local room set are considered                      |
| Broadcast is raw                                      | `message` is forwarded unchanged to `rawSend()`                        |
| Broadcast errors propagate                            | No internal `try/catch` exists                                         |

---

# **4. Constructor Specification**

## **Signature**

```js
new RoomManager()
```

## **Preconditions**

None.

## **Postconditions**

After construction:

```js
manager.rooms instanceof Map === true
manager.rooms.size === 0
manager.allRooms().length === 0
```

## **Side Effects**

Only creates a new `Map`.

## **Conformance Rule**

A compatible constructor must create an independent empty room registry per instance.

Compatible:

```js
const a = new RoomManager();
const b = new RoomManager();

a.join('room', socket);

b.size('room'); // 0
```

Not compatible:

```txt
All instances share one global room map by default.
```

---

# **5. `join(room, socket)` Specification**

## **Signature**

```js
join(room, socket)
```

## **Preconditions**

No source-enforced preconditions.

The method does not validate:

```txt
room type
socket type
socket.rawSend
authorization
namespace
connection state
```

## **State Transition**

Given state:

```txt
S.rooms = Map
```

Operation:

```js
join(room, socket)
```

Transition:

```txt
If S.rooms does not contain room:
  S.rooms[room] = new Set()

Then:
  S.rooms[room].add(socket)
```

## **Postconditions**

| Condition                  | Required Result                             |
| -------------------------- | ------------------------------------------- |
| Room did not exist         | Room exists after call                      |
| Socket was not in room     | Socket is in room after call                |
| Socket was already in room | Room still contains one reference to socket |
| Room had other members     | Other members remain                        |
| Method completes normally  | Return value is `undefined`                 |

## **Non-Effects**

`join()` does not:

```txt
send messages
emit events
return this
validate socket shape
authorize room access
register disconnect cleanup
```

## **Conformance Test**

```js
const rooms = new RoomManager();
const socket = { rawSend() {} };

rooms.join('lobby', socket);
rooms.join('lobby', socket);

console.assert(rooms.has('lobby', socket) === true);
console.assert(rooms.size('lobby') === 1);
```

---

# **6. `leave(room, socket)` Specification**

## **Signature**

```js
leave(room, socket)
```

## **Preconditions**

No source-enforced preconditions.

## **State Transition**

Operation:

```js
leave(room, socket)
```

Transition:

```txt
If S.rooms does not contain room:
  no state change

Else:
  let set = S.rooms[room]
  set.delete(socket)

  If set.size === 0:
    S.rooms.delete(room)
```

## **Postconditions**

| Condition                    | Required Result                           |
| ---------------------------- | ----------------------------------------- |
| Room missing                 | No state change                           |
| Room contains socket         | Socket removed                            |
| Room does not contain socket | Room remains unchanged except empty check |
| Room becomes empty           | Room key deleted                          |
| Room still has members       | Room key remains                          |
| Method completes normally    | Return value is `undefined`               |

## **Non-Effects**

`leave()` does not:

```txt
disconnect socket
call socket.close()
call socket.rawSend()
emit leave event
return removed status
remove socket from other rooms
```

## **Conformance Test**

```js
const rooms = new RoomManager();

const a = { rawSend() {} };
const b = { rawSend() {} };

rooms.join('lobby', a);
rooms.join('lobby', b);

rooms.leave('lobby', a);

console.assert(rooms.has('lobby', a) === false);
console.assert(rooms.has('lobby', b) === true);

rooms.leave('lobby', b);

console.assert(rooms.size('lobby') === 0);
console.assert(rooms.allRooms().includes('lobby') === false);
```

---

# **7. `leaveAll(socket)` Specification**

## **Signature**

```js
leaveAll(socket)
```

## **Preconditions**

No source-enforced preconditions.

## **State Transition**

Operation:

```js
leaveAll(socket)
```

Transition:

```txt
For every [room, set] in S.rooms:
  If set.has(socket):
    set.delete(socket)

    If set.size === 0:
      S.rooms.delete(room)
```

## **Postconditions**

| Condition                           | Required Result                 |
| ----------------------------------- | ------------------------------- |
| Socket appears in no rooms          | No state change                 |
| Socket appears in one room          | Removed from that room          |
| Socket appears in multiple rooms    | Removed from all matching rooms |
| A room becomes empty                | Room key deleted                |
| A room still contains other sockets | Room key remains                |
| Method completes normally           | Return value is `undefined`     |

## **Complexity Requirement**

The source implementation scans all rooms.

```txt
Cost = O(number of local rooms)
```

A compatible optimized implementation may use a reverse index only if externally observable behavior remains equivalent.

## **Non-Effects**

`leaveAll()` does not:

```txt
disconnect socket
return removed rooms
emit events
send messages
clear unrelated sockets
```

## **Conformance Test**

```js
const rooms = new RoomManager();

const socket = { rawSend() {} };
const other = { rawSend() {} };

rooms.join('a', socket);
rooms.join('b', socket);
rooms.join('b', other);

rooms.leaveAll(socket);

console.assert(rooms.has('a', socket) === false);
console.assert(rooms.has('b', socket) === false);
console.assert(rooms.has('b', other) === true);
console.assert(rooms.allRooms().includes('a') === false);
console.assert(rooms.allRooms().includes('b') === true);
```

---

# **8. `has(room, socket)` Specification**

## **Signature**

```js
has(room, socket)
```

## **Preconditions**

No source-enforced preconditions.

## **Return Rule**

```txt
Return true iff:
  S.rooms contains room
  AND S.rooms[room].has(socket) is true

Otherwise:
  return false
```

## **Postconditions**

No state change.

## **Object Identity Rule**

The socket match is reference-based:

```js
const a = { id: 'same', rawSend() {} };
const b = { id: 'same', rawSend() {} };

rooms.join('lobby', a);

rooms.has('lobby', a); // true
rooms.has('lobby', b); // false
```

## **Conformance Test**

```js
const rooms = new RoomManager();

const original = { id: 'x', rawSend() {} };
const clone = { id: 'x', rawSend() {} };

rooms.join('lobby', original);

console.assert(rooms.has('lobby', original) === true);
console.assert(rooms.has('lobby', clone) === false);
console.assert(rooms.has('missing', original) === false);
```

---

# **9. `size(room)` Specification**

## **Signature**

```js
size(room)
```

## **Return Rule**

```txt
If S.rooms contains room:
  return S.rooms[room].size

Else:
  return 0
```

## **Postconditions**

No state change.

## **Interpretation**

Through public methods, a size of `0` normally means the room is absent, because empty rooms are deleted after `leave()` and `leaveAll()`.

Direct backing-map mutation can create an empty room set:

```js
rooms.rooms.set('empty', new Set());

rooms.size('empty'); // 0
rooms.allRooms();    // ["empty"]
```

That state is possible only through direct mutation or non-standard adapter behavior.

## **Conformance Test**

```js
const rooms = new RoomManager();
const socket = { rawSend() {} };

console.assert(rooms.size('missing') === 0);

rooms.join('lobby', socket);

console.assert(rooms.size('lobby') === 1);
```

---

# **10. `members(room)` Specification**

## **Signature**

```js
members(room)
```

## **Return Rule**

```txt
If S.rooms contains room:
  return Array.from(S.rooms[room])

Else:
  return []
```

## **Snapshot Rule**

The returned array is not the live room set.

```js
const list = rooms.members('lobby');

list.length = 0;

rooms.size('lobby'); // unchanged
```

## **Reference Rule**

The array contains the same socket object references stored in the set. Socket objects are not cloned.

## **Postconditions**

No state change.

## **Conformance Test**

```js
const rooms = new RoomManager();
const socket = { rawSend() {} };

rooms.join('lobby', socket);

const snapshot = rooms.members('lobby');

console.assert(Array.isArray(snapshot) === true);
console.assert(snapshot[0] === socket);

snapshot.length = 0;

console.assert(rooms.size('lobby') === 1);
console.assert(rooms.has('lobby', socket) === true);
```

---

# **11. `allRooms()` Specification**

## **Signature**

```js
allRooms()
```

## **Return Rule**

```txt
return Array.from(S.rooms.keys())
```

## **Snapshot Rule**

The returned array is not the live `Map` key collection.

```js
const names = rooms.allRooms();

names.length = 0;

rooms.allRooms(); // unchanged
```

## **Ordering Rule**

The source uses JavaScript `Map` key iteration order. Consumers should not rely on room order for authorization, routing, or delivery priority.

## **Postconditions**

No state change.

## **Conformance Test**

```js
const rooms = new RoomManager();
const socket = { rawSend() {} };

rooms.join('a', socket);
rooms.join('b', socket);

const names = rooms.allRooms();

console.assert(Array.isArray(names) === true);

names.length = 0;

console.assert(rooms.allRooms().length === 2);
```

---

# **12. `broadcast(room, message, senderSocket = null)` Specification**

## **Signature**

```js
broadcast(room, message, senderSocket = null)
```

## **Preconditions**

No source-enforced preconditions.

For successful delivery, each recipient must provide:

```js
socket.rawSend(message)
```

## **State Transition**

No direct room-membership state change.

## **Delivery Rule**

```txt
Let set = S.rooms.get(room)

If set does not exist:
  return undefined

For each socket in set:
  If senderSocket is truthy AND socket === senderSocket:
    skip socket
  Else:
    call socket.rawSend(message)
```

## **Postconditions**

| Condition                             | Required Result                            |
| ------------------------------------- | ------------------------------------------ |
| Room missing                          | No-op                                      |
| Room exists                           | Iterates local room set                    |
| `senderSocket` omitted                | All room members are eligible              |
| `senderSocket` is `null`              | All room members are eligible              |
| `senderSocket` is exact member object | That object is skipped                     |
| `senderSocket` is clone with same ID  | No member is skipped because of that clone |
| Recipient lacks `rawSend()`           | Runtime error possible                     |
| Recipient `rawSend()` throws          | Error propagates                           |
| Method completes normally             | Return value is `undefined`                |

## **Non-Effects**

`broadcast()` does not:

```txt
serialize message
clone message
validate event name
validate payload
track ack ID
return delivery count
catch errors
retry sends
remove failed sockets
create missing room
publish to Redis
check authorization
check sender membership
```

## **Conformance Test**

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

const message = { raw: true };

rooms.broadcast('lobby', message, alice);

console.assert(alice.sent.length === 0);
console.assert(bob.sent[0] === message);
```

---

# **13. Message Identity Specification**

`RoomManager` forwards the exact `message` value it receives.

```js
socket.rawSend(message);
```

## **Rules**

| Message Type | Manager Behavior                |
| ------------ | ------------------------------- |
| String       | Forwarded unchanged             |
| `Buffer`     | Forwarded unchanged             |
| Object       | Same object reference forwarded |
| Array        | Same array reference forwarded  |
| Number       | Forwarded unchanged             |
| `null`       | Forwarded unchanged             |
| `undefined`  | Forwarded unchanged             |

The recipient socket’s `rawSend()` implementation determines what values are actually acceptable.

## **Conformance Test**

```js
const rooms = new RoomManager();

const socket = {
  sent: [],
  rawSend(message) {
    this.sent.push(message);
  }
};

const payload = { event: 'custom' };

rooms.join('lobby', socket);
rooms.broadcast('lobby', payload);

console.assert(socket.sent[0] === payload);
```

---

# **14. Sender Exclusion Specification**

Sender exclusion is controlled by:

```js
if (senderSocket && socket === senderSocket) continue;
```

## **Formal Rule**

```txt
A recipient socket R is skipped iff:
  Boolean(senderSocket) === true
  AND R === senderSocket
```

## **Truth Table**

| Recipient | `senderSocket`   | Skipped? |
| --------- | ---------------- | -------: |
| `alice`   | `alice`          |    ✅ Yes |
| `alice`   | clone of `alice` |     ❌ No |
| `alice`   | `null`           |     ❌ No |
| `alice`   | `undefined`      |     ❌ No |
| `alice`   | `false`          |     ❌ No |
| `alice`   | `0`              |     ❌ No |
| `alice`   | `''`             |     ❌ No |

## **Conformance Test**

```js
const rooms = new RoomManager();

const original = {
  id: 'same',
  sent: [],
  rawSend(message) {
    this.sent.push(message);
  }
};

const clone = {
  id: 'same',
  rawSend() {}
};

rooms.join('lobby', original);

rooms.broadcast('lobby', 'hello', clone);

console.assert(original.sent.length === 1);
```

---

# **15. Missing Room Specification**

Missing room behavior is intentionally silent.

| Method                     | Missing Room Result |
| -------------------------- | ------------------- |
| `leave(room, socket)`      | No-op               |
| `has(room, socket)`        | `false`             |
| `size(room)`               | `0`                 |
| `members(room)`            | `[]`                |
| `broadcast(room, message)` | No-op               |

## **Conformance Test**

```js
const rooms = new RoomManager();
const socket = { rawSend() {} };

rooms.leave('missing', socket);
rooms.broadcast('missing', 'hello');

console.assert(rooms.has('missing', socket) === false);
console.assert(rooms.size('missing') === 0);
console.assert(Array.isArray(rooms.members('missing')) === true);
console.assert(rooms.members('missing').length === 0);
```

---

# **16. Error Propagation Specification**

The source contains no `try/catch`.

## **Rule**

Any runtime error thrown during an operation propagates to the caller.

Examples:

| Error Source                               | Propagation                             |
| ------------------------------------------ | --------------------------------------- |
| `socket.rawSend()` throws                  | Propagates from `broadcast()`           |
| Socket lacks `rawSend()`                   | TypeError propagates from `broadcast()` |
| `rooms.rooms` replaced with invalid object | Method error propagates                 |
| Room value replaced with non-`Set`         | Method error propagates                 |

## **Conformance Test**

```js
const rooms = new RoomManager();

rooms.join('lobby', {
  rawSend() {
    throw new Error('send failed');
  }
});

let threw = false;

try {
  rooms.broadcast('lobby', 'hello');
} catch (err) {
  threw = /send failed/.test(err.message);
}

console.assert(threw === true);
```

---

# **17. Locality Specification**

`RoomManager` has no shared process, Redis, cluster, or namespace state.

## **Rule**

A broadcast can only reach sockets present in the same `RoomManager` instance.

```js
const a = new RoomManager();
const b = new RoomManager();

a.join('lobby', socketA);
b.join('lobby', socketB);

a.broadcast('lobby', 'hello');
```

Result:

```txt
socketA receives message
socketB does not receive message
```

## **Conformance Test**

```js
const a = new RoomManager();
const b = new RoomManager();

const socketA = { sent: [], rawSend(m) { this.sent.push(m); } };
const socketB = { sent: [], rawSend(m) { this.sent.push(m); } };

a.join('lobby', socketA);
b.join('lobby', socketB);

a.broadcast('lobby', 'hello');

console.assert(socketA.sent.length === 1);
console.assert(socketB.sent.length === 0);
```

---

# **18. Conformance Levels**

Different implementations may preserve different levels of compatibility.

## **Level 1 — API-Compatible**

An implementation exposes the same method names:

```txt
join
leave
leaveAll
has
size
members
allRooms
broadcast
```

But behavior may differ.

## **Level 2 — Behavior-Compatible**

An implementation preserves observable behavior:

```txt
object-reference membership
raw broadcast
sender exclusion by identity
snapshot arrays
missing room no-ops
error propagation
empty-room cleanup
```

## **Level 3 — Source-Compatible**

An implementation preserves the same broad internal model:

```txt
rooms: Map<room, Set<socket>>
broadcast iterates local set
members/allRooms use array snapshots
```

## **Recommended Target**

Adapters and wrappers should target at least **Level 2 — Behavior-Compatible** unless deliberately narrowing behavior for application safety.

---

# **19. Wrapper Compatibility Rules**

A wrapper may add validation or metrics while preserving core behavior.

## **Compatible Wrapper Behavior**

| Addition              | Compatible If                                        |
| --------------------- | ---------------------------------------------------- |
| Room validation       | Caller expects narrower accepted room keys           |
| Socket validation     | Prevents invalid members before join                 |
| Metrics               | Does not alter return values or delivery behavior    |
| Logging               | Does not expose sensitive data or mutate state       |
| Best-effort broadcast | Exposed as a separate method, not silent replacement |
| Packet helper         | Separate method such as `emitToRoom()`               |

## **Risky Wrapper Behavior**

| Change                                        | Why Risky                       |
| --------------------------------------------- | ------------------------------- |
| Making `join()` chainable and depending on it | Base method returns `undefined` |
| Catching broadcast errors silently            | Base behavior propagates errors |
| Serializing messages inside `broadcast()`     | Base forwards raw values        |
| Comparing sender by ID                        | Base compares object reference  |
| Returning live `Set` from `members()`         | Base returns array              |
| Treating `size()` as global                   | Base is local-only              |

---

# **20. Adapter Compatibility Rules**

A subclass or adapter should preserve the base contract.

## **Recommended Adapter Skeleton**

```js
class CompatibleAdapter extends RoomManager {
  broadcast(room, message, senderSocket = null) {
    super.broadcast(room, message, senderSocket);

    // Optional adapter-specific relay here.
  }
}
```

## **Adapter Requirements**

| Requirement                              | Reason                                       |
| ---------------------------------------- | -------------------------------------------- |
| Preserve `join()` semantics              | Higher layers delegate joins                 |
| Preserve `leave()` semantics             | Cleanup depends on exact object removal      |
| Preserve `leaveAll()` semantics          | Disconnect cleanup depends on full removal   |
| Preserve local broadcast                 | Existing local recipients must still receive |
| Preserve sender exclusion                | `socket.to(room).emit()` depends on it       |
| Preserve raw message forwarding          | Packet creation belongs outside manager      |
| Do not claim presence unless implemented | Broadcast relay is not presence              |

---

# **21. Non-Conforming Behavior Examples**

## **21.1 ID-Based Membership**

```js
// Non-conforming replacement behavior:
set.add(socket.id);
```

Why non-conforming:

```txt
RoomManager stores socket object references, not IDs.
```

## **21.2 Broadcast Serialization**

```js
// Non-conforming replacement behavior:
socket.rawSend(JSON.stringify(message));
```

Why non-conforming:

```txt
RoomManager forwards message unchanged.
```

## **21.3 Silent Error Catching**

```js
// Behavior-changing replacement:
try {
  socket.rawSend(message);
} catch {}
```

Why behavior-changing:

```txt
Base broadcast propagates rawSend errors.
```

## **21.4 Live `members()` Return**

```js
// Non-conforming:
return set;
```

Why non-conforming:

```txt
Base members() returns Array.from(set).
```

---

# **22. Minimal Conformance Test Suite**

```js
import assert from 'node:assert/strict';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

function fakeSocket(id) {
  return {
    id,
    sent: [],
    rawSend(message) {
      this.sent.push(message);
    }
  };
}

export function assertRoomManagerConformance(createRooms) {
  const rooms = createRooms();

  const alice = fakeSocket('same');
  const clone = fakeSocket('same');
  const bob = fakeSocket('bob');

  // Constructor / initial state
  assert.deepEqual(rooms.allRooms(), []);
  assert.equal(rooms.size('missing'), 0);

  // Join and duplicate reference behavior
  rooms.join('lobby', alice);
  rooms.join('lobby', alice);
  rooms.join('lobby', clone);
  rooms.join('lobby', bob);

  assert.equal(rooms.size('lobby'), 3);
  assert.equal(rooms.has('lobby', alice), true);
  assert.equal(rooms.has('lobby', fakeSocket('same')), false);

  // Snapshot behavior
  const members = rooms.members('lobby');
  members.length = 0;
  assert.equal(rooms.size('lobby'), 3);

  const roomNames = rooms.allRooms();
  roomNames.length = 0;
  assert.equal(rooms.allRooms().includes('lobby'), true);

  // Raw broadcast and sender exclusion
  const payload = { raw: true };
  rooms.broadcast('lobby', payload, alice);

  assert.deepEqual(alice.sent, []);
  assert.equal(clone.sent[0], payload);
  assert.equal(bob.sent[0], payload);

  // Leave behavior
  rooms.leave('lobby', bob);
  assert.equal(rooms.has('lobby', bob), false);

  // Leave all behavior
  rooms.join('support', alice);
  rooms.leaveAll(alice);

  assert.equal(rooms.has('lobby', alice), false);
  assert.equal(rooms.has('support', alice), false);

  // Missing room behavior
  rooms.leave('missing', alice);
  rooms.broadcast('missing', 'hello');

  // Error propagation
  const failing = {
    rawSend() {
      throw new Error('send failed');
    }
  };

  rooms.join('errors', failing);

  assert.throws(() => {
    rooms.broadcast('errors', 'hello');
  }, /send failed/);
}
```

Usage:

```js
assertRoomManagerConformance(() => new RoomManager());
```

---

# **23. Formal Specification Summary**

A conforming `RoomManager` implementation must satisfy these core rules:

```txt
1. Construct an empty local room registry.
2. Store room members as exact socket object references.
3. Create missing rooms on join.
4. Use set semantics for duplicate same-reference joins.
5. Remove socket references by object identity.
6. Delete empty rooms after leave and leaveAll.
7. Return false/0/[] for missing room read helpers.
8. Return snapshot arrays from members and allRooms.
9. Broadcast only to local room members.
10. Exclude only the exact senderSocket object when senderSocket is truthy.
11. Forward message unchanged to socket.rawSend(message).
12. Propagate rawSend errors.
13. Avoid implicit serialization, authorization, validation, acks, Redis relay, or distributed presence.
```

---

# **24. Chapter Summary**

`RoomManager` can be specified as a local state machine over one `Map`. Its behavior is deterministic when callers preserve the expected internal shape: rooms map to sets, sets contain socket object references, and broadcast recipients expose `rawSend(message)`. Compatible implementations must preserve object identity, raw message forwarding, sender exclusion by reference, empty-room cleanup, local-only delivery, snapshot helpers, and error propagation. Wrappers and adapters may add validation, metrics, safety, or relay behavior, but those additions should be documented as external policy rather than base `RoomManager` behavior.

Reply: “Begin Chapter 18” to continue.

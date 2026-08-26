# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 16 — Edge Cases, Reentrancy, and JavaScript Collection Semantics**

## *(Production-Grade, Enterprise-Level Documentation)*

> Note
> Some previously uploaded source files have expired from the file index. This chapter continues from the established `RoomManager` source behavior documented in Chapters 1–15. Re-upload the source bundle if fresh file-index verification is needed for later chapters.

# **1. Chapter Summary**

This chapter documents edge cases that matter when `RoomManager` is used in production or extended by adapters. The implementation is simple, but its behavior depends on JavaScript `Map`, `Set`, object identity, live iteration, and direct calls to `socket.rawSend(message)`.

The module’s core behavior remains:

```txt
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

No new public APIs are introduced in this chapter.

---

# **2. Edge Case Index**

| Edge Case                          | Why It Matters                                    |
| ---------------------------------- | ------------------------------------------------- |
| Duplicate joins                    | Same object reference is stored once              |
| Same socket ID, different object   | Treated as different members                      |
| Object room keys                   | Reference identity can surprise callers           |
| Falsy sender socket                | Excludes nobody                                   |
| Sender object not in room          | Excludes nobody                                   |
| Missing room                       | `leave()` and `broadcast()` are no-ops            |
| Empty room cleanup                 | Only happens through `leave()` and `leaveAll()`   |
| Mutating returned arrays           | Does not mutate manager state                     |
| Mutating backing `rooms` map       | Can corrupt assumptions                           |
| `rawSend()` throws                 | Error propagates                                  |
| Broadcast while membership changes | Built-in broadcast iterates live `Set`            |
| `leaveAll()` while iterating rooms | Deletes empty rooms during map iteration          |
| Non-string messages                | Forwarded unchanged                               |
| Non-socket members                 | Accepted at join time, may fail at broadcast time |

---

# **3. Duplicate Join Edge Case**

## **Behavior**

Calling `join(room, socket)` repeatedly with the same socket object does not create duplicate members.

```js
rooms.join('lobby', socket);
rooms.join('lobby', socket);
rooms.join('lobby', socket);

console.log(rooms.size('lobby')); // 1
```

## **Why**

The room value is a `Set`, and `Set.add(socket)` stores the same object reference only once.

## **Confirmed Contract**

| Question                                             | Answer |
| ---------------------------------------------------- | ------ |
| Does `join()` check for duplicates manually?         | ❌ No   |
| Does `Set` prevent duplicate same-reference entries? | ✅ Yes  |
| Does `RoomManager` deduplicate by `socket.id`?       | ❌ No   |

---

# **4. Same Socket ID, Different Object Edge Case**

## **Behavior**

Two different objects with the same `id` are different room members.

```js
const a = { id: 'same', rawSend() {} };
const b = { id: 'same', rawSend() {} };

rooms.join('lobby', a);
rooms.join('lobby', b);

console.log(rooms.size('lobby')); // 2
```

## **Why**

Membership is object-reference based.

`RoomManager` does not inspect:

```txt
socket.id
socket.userId
socket.sessionId
socket.nsp
socket.auth
```

## **Operational Risk**

If application code creates wrapper objects or clones socket-like objects, cleanup may fail:

```js
rooms.join('lobby', originalSocket);

rooms.leave('lobby', {
  id: originalSocket.id,
  rawSend() {}
});

console.log(rooms.has('lobby', originalSocket)); // true
```

## **Safe Pattern**

Keep the original socket reference:

```js
const socketsById = new Map();

socketsById.set(socket.id, socket);

const original = socketsById.get(socket.id);
rooms.leave('lobby', original);
```

---

# **5. Object Room Key Edge Case**

## **Behavior**

Room keys follow JavaScript `Map` identity rules.

```js
const roomA = { name: 'lobby' };
const roomB = { name: 'lobby' };

rooms.join(roomA, socket);

console.log(rooms.has(roomA, socket)); // true
console.log(rooms.has(roomB, socket)); // false
```

## **Why**

`RoomManager` stores the `room` argument directly:

```js
this.rooms.set(room, new Set());
```

It does not convert room keys to strings.

## **Risk**

| Risk                    | Example                                              |
| ----------------------- | ---------------------------------------------------- |
| Duplicate logical rooms | Two `{ name: 'lobby' }` objects become two room keys |
| Failed cleanup          | `leave(roomB, socket)` does not remove from `roomA`  |
| Confusing logs          | Object keys stringify as `"[object Object]"`         |
| Hard metrics            | Object keys are difficult to aggregate               |

## **Recommended Pattern**

Use stable strings:

```js
rooms.join('lobby', socket);
rooms.join(`tenant:${tenantId}:lobby`, socket);
rooms.join(`project:${projectId}`, socket);
```

---

# **6. Falsy Sender Socket Edge Case**

## **Source Behavior**

Sender exclusion uses this condition:

```js
if (senderSocket && socket === senderSocket) continue;
```

## **Result**

Falsy sender values exclude nobody.

| `senderSocket`                  | Excludes a socket? |
| ------------------------------- | -----------------: |
| `null`                          |               ❌ No |
| `undefined`                     |               ❌ No |
| `false`                         |               ❌ No |
| `0`                             |               ❌ No |
| `''`                            |               ❌ No |
| Exact socket object             |              ✅ Yes |
| Different object with same `id` |               ❌ No |

## **Example**

```js
rooms.join('lobby', alice);

rooms.broadcast('lobby', 'hello', null);

console.log(alice.sent); // ["hello"]
```

## **Operational Meaning**

Use `null` or omit the third argument when the sender should receive the broadcast.

```js
rooms.broadcast('lobby', message);
rooms.broadcast('lobby', message, null);
```

Use the exact socket object when the sender should be excluded:

```js
rooms.broadcast('lobby', message, senderSocket);
```

---

# **7. Sender Not in Room Edge Case**

## **Behavior**

If `senderSocket` is provided but is not a member of the room, no socket is excluded unless another member is the exact same object reference.

```js
const sender = { id: 'sender', rawSend() {} };
const bob = fakeSocket('bob');

rooms.join('lobby', bob);

rooms.broadcast('lobby', 'hello', sender);

console.log(bob.sent); // ["hello"]
```

## **Why**

`broadcast()` does not check whether the sender is a member of the room. It only checks each recipient:

```js
socket === senderSocket
```

## **Security Note**

Sender exclusion is not authorization.

Application code must separately check:

```js
rooms.has(room, senderSocket)
```

if room membership is required before publishing.

---

# **8. Missing Room Edge Cases**

## **`leave()` on Missing Room**

```js
rooms.leave('missing', socket);
```

Result:

```txt
No-op
```

## **`broadcast()` on Missing Room**

```js
rooms.broadcast('missing', message);
```

Result:

```txt
No-op
```

## **`has()` on Missing Room**

```js
rooms.has('missing', socket); // false
```

## **`size()` on Missing Room**

```js
rooms.size('missing'); // 0
```

## **`members()` on Missing Room**

```js
rooms.members('missing'); // []
```

## **Operational Meaning**

Missing-room operations are safe and silent. They do not throw, create rooms, log, emit events, or return diagnostics.

---

# **9. Empty Room Cleanup Edge Case**

## **Behavior**

Empty rooms are deleted after:

```js
leave(room, socket)
leaveAll(socket)
```

when the affected room set reaches size `0`.

```js
rooms.join('lobby', socket);
rooms.leave('lobby', socket);

console.log(rooms.allRooms()); // []
```

## **Important Boundary**

Empty room cleanup only happens through `leave()` and `leaveAll()`.

Direct map mutation can bypass cleanup:

```js
rooms.rooms.set('empty', new Set());

console.log(rooms.size('empty')); // 0
console.log(rooms.allRooms());    // ["empty"]
```

## **Safe Pattern**

Avoid direct mutation:

```js
rooms.join(room, socket);
rooms.leave(room, socket);
rooms.leaveAll(socket);
```

---

# **10. Snapshot Array Edge Cases**

## **`members(room)` Returns a Snapshot Array**

```js
const list = rooms.members('lobby');

list.length = 0;

console.log(rooms.size('lobby')); // unchanged
```

## **`allRooms()` Returns a Snapshot Array**

```js
const names = rooms.allRooms();

names.length = 0;

console.log(rooms.allRooms()); // unchanged
```

## **What Is Still Shared**

The array is new, but socket objects inside it are the same object references.

```js
const [socketFromList] = rooms.members('lobby');

socketFromList.customFlag = true;
```

That mutates the socket object, not the room set.

## **Operational Meaning**

| Action                       | Mutates RoomManager State? |
| ---------------------------- | -------------------------: |
| `members(room).push(socket)` |                       ❌ No |
| `members(room).length = 0`   |                       ❌ No |
| `allRooms().pop()`           |                       ❌ No |
| `rooms.join(room, socket)`   |                      ✅ Yes |
| `rooms.leave(room, socket)`  |                      ✅ Yes |
| `rooms.leaveAll(socket)`     |                      ✅ Yes |

---

# **11. Direct Backing Map Mutation Edge Cases**

## **Publicly Reachable Field**

`rooms.rooms` is a normal instance field:

```js
const manager = new RoomManager();

console.log(manager.rooms instanceof Map); // true
```

## **Risky Mutations**

```js
manager.rooms = {};
```

Breaks methods expecting `Map`.

```js
manager.rooms.set('lobby', []);
```

Breaks methods expecting `Set`.

```js
manager.rooms.get('lobby').add({});
```

Can break `broadcast()` because the member may not have `rawSend()`.

## **Expected Internal Shape**

```txt
Map<room, Set<socket>>
```

## **Adapter Guidance**

Adapters may inspect or extend behavior, but should preserve the shape:

```js
manager.rooms instanceof Map
manager.rooms.get(room) instanceof Set
```

---

# **12. `rawSend()` Error Edge Case**

## **Behavior**

`broadcast()` does not catch errors.

```js
socket.rawSend(message);
```

If a member throws, the error propagates.

## **Example**

```js
const broken = {
  rawSend() {
    throw new Error('send failed');
  }
};

const healthy = {
  sent: [],
  rawSend(message) {
    this.sent.push(message);
  }
};

rooms.join('lobby', broken);
rooms.join('lobby', healthy);

rooms.broadcast('lobby', 'hello'); // throws
```

Depending on iteration order, later sockets may not receive the message after a thrown error.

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

## **Boundary**

The wrapper changes behavior. Built-in `broadcast()` is fail-fast by propagation.

---

# **13. Non-Socket Member Edge Case**

## **Behavior**

`join()` does not validate socket shape.

```js
rooms.join('lobby', { id: 'not-a-socket' });
```

This succeeds.

`broadcast()` may fail later:

```js
rooms.broadcast('lobby', 'hello');
```

because it calls:

```js
socket.rawSend(message);
```

## **Safe Guard**

```js
function assertRoomSocket(socket) {
  if (
    !socket ||
    typeof socket !== 'object' ||
    typeof socket.rawSend !== 'function'
  ) {
    throw new TypeError('socket must provide rawSend(message)');
  }
}

function joinChecked(rooms, room, socket) {
  assertRoomSocket(socket);
  rooms.join(room, socket);
}
```

## **Operational Rule**

Only store `EventSocket` instances or socket-like objects that provide `rawSend(message)`.

---

# **14. Non-String Message Edge Case**

## **Behavior**

`RoomManager` forwards `message` unchanged.

```js
rooms.broadcast('lobby', { type: 'object' });
rooms.broadcast('lobby', ['event', data]);
rooms.broadcast('lobby', Buffer.from('data'));
```

The module does not serialize or validate the message.

## **Result Depends on `rawSend()`**

If the stored socket is an event-layer socket, its `rawSend()` implementation may normalize non-string values. If the stored socket is a custom object, behavior is whatever that object implements.

## **Safe Event-Layer Pattern**

Serialize before broadcast:

```js
const packet = JSON.stringify(['chat:message', { text: 'hello' }]);

rooms.broadcast('lobby', packet);
```

---

# **15. Broadcast While Room Membership Changes**

## **Source Behavior**

`broadcast()` iterates the live room `Set`:

```js
for (const socket of set) {
  socket.rawSend(message);
}
```

It does not snapshot recipients first.

## **Possible Reentrant Mutation**

A socket’s `rawSend()` could trigger code that mutates room membership:

```js
const socket = {
  rawSend(message) {
    rooms.leave('lobby', this);
  }
};
```

`RoomManager` does not guard against this.

## **Operational Guidance**

When membership may change during delivery, use an explicit snapshot wrapper:

```js
function broadcastSnapshot(rooms, room, message, senderSocket = null) {
  const recipients = rooms.members(room);

  for (const socket of recipients) {
    if (senderSocket && socket === senderSocket) continue;
    socket.rawSend(message);
  }
}
```

## **Tradeoff**

| Built-In `broadcast()`        | Snapshot Wrapper                       |
| ----------------------------- | -------------------------------------- |
| No recipient array allocation | Allocates array                        |
| Iterates live `Set`           | Iterates snapshot                      |
| Source behavior               | Application-defined behavior           |
| Failures propagate            | Failures still propagate unless caught |

---

# **16. `leaveAll()` While Iterating Rooms**

## **Source Behavior**

`leaveAll(socket)` iterates the live `Map`:

```js
for (const [room, set] of this.rooms) {
  if (set.has(socket)) {
    set.delete(socket);
    if (set.size === 0) this.rooms.delete(room);
  }
}
```

It may delete room keys while iterating.

## **Confirmed Effect**

For normal public-method-created state, this removes the socket from all matching rooms and deletes rooms that become empty.

```js
rooms.join('a', socket);
rooms.join('b', socket);

rooms.leaveAll(socket);

console.log(rooms.allRooms()); // []
```

## **Risk Boundary**

This method assumes every room value is a `Set`.

Direct mutation can break it:

```js
rooms.rooms.set('bad', []);

rooms.leaveAll(socket);
// array has .includes(), not .has()
```

## **Safe Pattern**

Do not replace room values with non-`Set` values.

---

# **17. Room Key Ordering Edge Case**

## **Behavior**

`allRooms()` returns:

```js
Array.from(this.rooms.keys());
```

The order follows JavaScript `Map` key iteration order.

## **Example**

```js
rooms.join('a', socket);
rooms.join('b', socket);
rooms.join('c', socket);

console.log(rooms.allRooms()); // commonly ["a", "b", "c"]
```

## **Operational Guidance**

Do not use `allRooms()` order as a security or routing rule.

For deterministic output in tests or diagnostics, sort explicitly:

```js
const roomNames = rooms.allRooms().map(String).sort();
```

---

# **18. Member Ordering Edge Case**

## **Behavior**

`members(room)` returns:

```js
Array.from(set)
```

Member order follows `Set` iteration order.

## **Operational Guidance**

Do not rely on member order for delivery priority, fairness, authorization, or application semantics.

If an application needs priority delivery, implement it outside `RoomManager`.

---

# **19. `join()` Return Value Edge Case**

## **Behavior**

`join()` does not return `this`.

```js
const result = rooms.join('lobby', socket);

console.log(result); // undefined
```

## **Incorrect**

```js
rooms.join('lobby', socket).broadcast('lobby', 'hello');
```

## **Correct**

```js
rooms.join('lobby', socket);
rooms.broadcast('lobby', 'hello');
```

## **Integration Note**

Higher-level socket facades may return `this` from their own `join()` methods, but that chainability is not part of `RoomManager`.

---

# **20. `leave()` Return Value Edge Case**

## **Behavior**

`leave()` returns `undefined` whether it removes a socket or not.

```js
const result = rooms.leave('lobby', socket);

console.log(result); // undefined
```

## **Implication**

Do not use the return value to determine whether a socket was removed.

## **Confirm Removal**

```js
rooms.leave('lobby', socket);

console.log(rooms.has('lobby', socket)); // false
```

---

# **21. `broadcast()` Return Value Edge Case**

## **Behavior**

`broadcast()` returns `undefined`.

It does not return:

```txt
number of recipients
success count
failure count
delivery promises
acknowledgement IDs
```

## **Incorrect**

```js
const delivered = rooms.broadcast('lobby', message);

if (delivered > 0) {
  // not valid
}
```

## **Correct**

Use inspection before broadcast if needed:

```js
const localRecipientCount = rooms.size('lobby');

rooms.broadcast('lobby', message);
```

Or use a wrapper:

```js
const result = broadcastWithAttemptMetrics(rooms, 'lobby', message);
```

---

# **22. Edge-Case Test Matrix**

| Edge Case                 | Test Assertion                                          |
| ------------------------- | ------------------------------------------------------- |
| Duplicate join            | `size(room) === 1` after joining same object repeatedly |
| Same ID, different object | `size(room) === 2`                                      |
| Object room key           | New object with same fields does not match              |
| Missing room broadcast    | Does not throw and does not create room                 |
| Missing room leave        | Does not throw                                          |
| Sender is `null`          | Sender receives message                                 |
| Sender clone              | Original socket is not excluded                         |
| Non-socket member         | Fails during broadcast                                  |
| Throwing `rawSend()`      | Error propagates                                        |
| `members()` snapshot      | Mutating returned array does not change room            |
| `allRooms()` snapshot     | Mutating returned array does not change manager         |
| Empty cleanup             | Final `leave()` removes room key                        |
| `leaveAll()` cleanup      | Removes socket from all rooms                           |
| Raw object message        | Same object reference reaches fake socket               |
| Join return               | `undefined`                                             |
| Broadcast return          | `undefined`                                             |

---

# **23. Recommended Edge-Case Regression Tests**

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

const rooms = new RoomManager();

const alice = fakeSocket('same');
const clone = fakeSocket('same');

rooms.join('lobby', alice);
rooms.join('lobby', alice);
rooms.join('lobby', clone);

assert.equal(rooms.size('lobby'), 2);

rooms.broadcast('lobby', 'hello', clone);

assert.deepEqual(alice.sent, ['hello']);
assert.deepEqual(clone.sent, []);

const members = rooms.members('lobby');
members.length = 0;

assert.equal(rooms.size('lobby'), 2);

rooms.leaveAll(alice);

assert.equal(rooms.has('lobby', alice), false);
assert.equal(rooms.has('lobby', clone), true);
```

---

# **24. Operational Edge-Case Checklist**

Before relying on room behavior in production, confirm:

| Check                                                 | Expected Answer    |
| ----------------------------------------------------- | ------------------ |
| Are room keys strings?                                | Usually yes        |
| Are socket objects stable references?                 | Yes                |
| Is sender exclusion using the original socket object? | Yes                |
| Is sender inclusion/exclusion intentional?            | Yes                |
| Are room names validated?                             | Application policy |
| Are direct rooms protected?                           | Application policy |
| Is disconnect cleanup wired?                          | `leaveAll(socket)` |
| Can `rawSend()` throw?                                | Have a policy      |
| Is broadcast return value ignored?                    | Yes                |
| Are local metrics labeled local?                      | Yes                |
| Is direct `rooms.rooms` mutation avoided?             | Yes                |

---

# **25. Chapter Summary**

`RoomManager` edge cases are mostly identity and collection semantics. Room keys are direct `Map` keys, members are exact `Set` references, sender exclusion compares object identity, `members()` and `allRooms()` return snapshot arrays, and `broadcast()` iterates the live room set while forwarding the raw message unchanged. The module intentionally does not validate, authorize, serialize, catch errors, snapshot broadcasts, or coordinate across nodes. Production code should wrap or guard these boundaries explicitly when stricter behavior is required.

Reply: “Begin Chapter 17” to continue.

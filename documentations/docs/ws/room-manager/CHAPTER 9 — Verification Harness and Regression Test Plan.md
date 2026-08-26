# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 9 — Verification Harness and Regression Test Plan**

## *(Production-Grade, Enterprise-Level Documentation)*

> Note
> Some earlier uploaded files are no longer available through the file-search index. This chapter uses only the established `RoomManager` source behavior already documented in the prior chapters. Re-upload the source files if you want unavailable attachments reloaded for future chapters.

# **1. Chapter Summary**

This chapter provides a source-truth test plan for `src/ws/skins/events/room-manager.js`. The tests verify the actual behavior of `RoomManager`: local `Map` storage, `Set`-based membership, object-reference identity, empty-room cleanup, snapshot helpers, raw broadcast forwarding, sender exclusion, missing-room no-ops, and error propagation from `socket.rawSend(message)`.

The goal is not to test adjacent modules. These tests do not validate WebSocket frames, JSON event protocol parsing, acknowledgements, Redis relay, middleware, namespaces, authentication, authorization, or backpressure. Those behaviors belong to other RawNode WebSocket modules.

---

# **2. Source-Truth Contract Under Test**

The regression suite should preserve this contract:

```js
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

# **3. Test Strategy**

`RoomManager` can be tested without real network sockets. A test socket only needs a `rawSend(message)` method because `broadcast()` calls only that method.

| Test Target               | Required Fake                                  |
| ------------------------- | ---------------------------------------------- |
| Join / leave / membership | Any object reference                           |
| Broadcast delivery        | Object with `rawSend(message)`                 |
| Sender exclusion          | Same object reference passed as `senderSocket` |
| Error propagation         | Fake `rawSend()` that throws                   |
| Invalid member behavior   | Object without `rawSend()`                     |

Recommended fake socket:

```js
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
```

---

# **4. Minimal Copy/Paste Test File**

Save as:

```txt
room-manager.contract.test.mjs
```

Adjust the import path to match your repository layout.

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

function test(name, fn) {
  try {
    fn();
    console.log(`✓ ${name}`);
  } catch (err) {
    console.error(`✗ ${name}`);
    throw err;
  }
}

test('constructor creates an empty Map-backed registry', () => {
  const rooms = new RoomManager();

  assert.equal(rooms.rooms instanceof Map, true);
  assert.deepEqual(rooms.allRooms(), []);
});

test('join creates a room and adds the socket', () => {
  const rooms = new RoomManager();
  const socket = fakeSocket('a');

  rooms.join('lobby', socket);

  assert.equal(rooms.has('lobby', socket), true);
  assert.equal(rooms.size('lobby'), 1);
  assert.deepEqual(rooms.members('lobby'), [socket]);
});

test('join is idempotent for the same socket object reference', () => {
  const rooms = new RoomManager();
  const socket = fakeSocket('a');

  rooms.join('lobby', socket);
  rooms.join('lobby', socket);
  rooms.join('lobby', socket);

  assert.equal(rooms.size('lobby'), 1);
});

test('join does not deduplicate different objects with the same id', () => {
  const rooms = new RoomManager();

  const first = fakeSocket('same-id');
  const second = fakeSocket('same-id');

  rooms.join('lobby', first);
  rooms.join('lobby', second);

  assert.equal(rooms.size('lobby'), 2);
  assert.equal(rooms.has('lobby', first), true);
  assert.equal(rooms.has('lobby', second), true);
});

test('leave removes one socket from one room', () => {
  const rooms = new RoomManager();

  const alice = fakeSocket('alice');
  const bob = fakeSocket('bob');

  rooms.join('lobby', alice);
  rooms.join('lobby', bob);

  rooms.leave('lobby', alice);

  assert.equal(rooms.has('lobby', alice), false);
  assert.equal(rooms.has('lobby', bob), true);
  assert.equal(rooms.size('lobby'), 1);
});

test('leave deletes the room when the final member is removed', () => {
  const rooms = new RoomManager();
  const socket = fakeSocket('a');

  rooms.join('lobby', socket);
  rooms.leave('lobby', socket);

  assert.equal(rooms.size('lobby'), 0);
  assert.deepEqual(rooms.allRooms(), []);
});

test('leave on a missing room is a no-op', () => {
  const rooms = new RoomManager();
  const socket = fakeSocket('a');

  rooms.leave('missing', socket);

  assert.deepEqual(rooms.allRooms(), []);
});

test('leaveAll removes the socket from every room and deletes empty rooms', () => {
  const rooms = new RoomManager();

  const alice = fakeSocket('alice');
  const bob = fakeSocket('bob');

  rooms.join('lobby', alice);
  rooms.join('support', alice);
  rooms.join('support', bob);

  rooms.leaveAll(alice);

  assert.equal(rooms.has('lobby', alice), false);
  assert.equal(rooms.has('support', alice), false);
  assert.equal(rooms.has('support', bob), true);

  assert.deepEqual(rooms.allRooms(), ['support']);
});

test('has returns false for missing rooms', () => {
  const rooms = new RoomManager();
  const socket = fakeSocket('a');

  assert.equal(rooms.has('missing', socket), false);
});

test('size returns zero for missing rooms', () => {
  const rooms = new RoomManager();

  assert.equal(rooms.size('missing'), 0);
});

test('members returns an empty array for missing rooms', () => {
  const rooms = new RoomManager();

  assert.deepEqual(rooms.members('missing'), []);
});

test('members returns a snapshot array, not the live Set', () => {
  const rooms = new RoomManager();
  const socket = fakeSocket('a');

  rooms.join('lobby', socket);

  const members = rooms.members('lobby');
  members.length = 0;

  assert.equal(rooms.size('lobby'), 1);
  assert.equal(rooms.has('lobby', socket), true);
});

test('allRooms returns a snapshot array, not a live registry', () => {
  const rooms = new RoomManager();
  const socket = fakeSocket('a');

  rooms.join('lobby', socket);

  const names = rooms.allRooms();
  names.length = 0;

  assert.deepEqual(rooms.allRooms(), ['lobby']);
});

test('broadcast sends the raw message to every room member', () => {
  const rooms = new RoomManager();

  const alice = fakeSocket('alice');
  const bob = fakeSocket('bob');

  rooms.join('lobby', alice);
  rooms.join('lobby', bob);

  const packet = JSON.stringify(['chat', { text: 'hello' }]);

  rooms.broadcast('lobby', packet);

  assert.deepEqual(alice.sent, [packet]);
  assert.deepEqual(bob.sent, [packet]);
});

test('broadcast does not send to members of other rooms', () => {
  const rooms = new RoomManager();

  const alice = fakeSocket('alice');
  const bob = fakeSocket('bob');

  rooms.join('lobby', alice);
  rooms.join('support', bob);

  rooms.broadcast('lobby', 'hello');

  assert.deepEqual(alice.sent, ['hello']);
  assert.deepEqual(bob.sent, []);
});

test('broadcast on a missing room is a no-op', () => {
  const rooms = new RoomManager();

  rooms.broadcast('missing', 'hello');

  assert.deepEqual(rooms.allRooms(), []);
});

test('broadcast excludes the exact sender object reference', () => {
  const rooms = new RoomManager();

  const alice = fakeSocket('alice');
  const bob = fakeSocket('bob');

  rooms.join('lobby', alice);
  rooms.join('lobby', bob);

  rooms.broadcast('lobby', 'hello', alice);

  assert.deepEqual(alice.sent, []);
  assert.deepEqual(bob.sent, ['hello']);
});

test('broadcast does not exclude a different object with the same id', () => {
  const rooms = new RoomManager();

  const alice = fakeSocket('alice');
  const clone = fakeSocket('alice');

  rooms.join('lobby', alice);

  rooms.broadcast('lobby', 'hello', clone);

  assert.deepEqual(alice.sent, ['hello']);
});

test('broadcast with null sender excludes nobody', () => {
  const rooms = new RoomManager();

  const alice = fakeSocket('alice');
  const bob = fakeSocket('bob');

  rooms.join('lobby', alice);
  rooms.join('lobby', bob);

  rooms.broadcast('lobby', 'hello', null);

  assert.deepEqual(alice.sent, ['hello']);
  assert.deepEqual(bob.sent, ['hello']);
});

test('broadcast forwards object payloads unchanged to rawSend', () => {
  const rooms = new RoomManager();
  const socket = fakeSocket('a');

  const payload = { event: 'custom', data: { ok: true } };

  rooms.join('lobby', socket);
  rooms.broadcast('lobby', payload);

  assert.equal(socket.sent[0], payload);
});

test('broadcast propagates rawSend errors', () => {
  const rooms = new RoomManager();

  const broken = {
    id: 'broken',
    rawSend() {
      throw new Error('send failed');
    }
  };

  rooms.join('lobby', broken);

  assert.throws(
    () => rooms.broadcast('lobby', 'hello'),
    /send failed/
  );
});

test('broadcast fails at delivery time for members without rawSend', () => {
  const rooms = new RoomManager();

  rooms.join('lobby', { id: 'not-a-socket' });

  assert.throws(
    () => rooms.broadcast('lobby', 'hello'),
    /rawSend/
  );
});

test('broadcast does not call members() internally', () => {
  const rooms = new RoomManager();
  const socket = fakeSocket('a');

  rooms.join('lobby', socket);

  rooms.members = () => {
    throw new Error('members should not be called by broadcast');
  };

  rooms.broadcast('lobby', 'hello');

  assert.deepEqual(socket.sent, ['hello']);
});
```

Run:

```bash
node room-manager.contract.test.mjs
```

Expected output:

```txt
✓ constructor creates an empty Map-backed registry
✓ join creates a room and adds the socket
✓ join is idempotent for the same socket object reference
✓ join does not deduplicate different objects with the same id
✓ leave removes one socket from one room
✓ leave deletes the room when the final member is removed
✓ leave on a missing room is a no-op
✓ leaveAll removes the socket from every room and deletes empty rooms
✓ has returns false for missing rooms
✓ size returns zero for missing rooms
✓ members returns an empty array for missing rooms
✓ members returns a snapshot array, not the live Set
✓ allRooms returns a snapshot array, not a live registry
✓ broadcast sends the raw message to every room member
✓ broadcast does not send to members of other rooms
✓ broadcast on a missing room is a no-op
✓ broadcast excludes the exact sender object reference
✓ broadcast does not exclude a different object with the same id
✓ broadcast with null sender excludes nobody
✓ broadcast forwards object payloads unchanged to rawSend
✓ broadcast propagates rawSend errors
✓ broadcast fails at delivery time for members without rawSend
✓ broadcast does not call members() internally
```

---

# **5. Regression Coverage Matrix**

| Behavior                                      | Test Name                                                             |
| --------------------------------------------- | --------------------------------------------------------------------- |
| Constructor initializes `Map`                 | `constructor creates an empty Map-backed registry`                    |
| New room creation                             | `join creates a room and adds the socket`                             |
| `Set` idempotence                             | `join is idempotent for the same socket object reference`             |
| Object-reference membership                   | `join does not deduplicate different objects with the same id`        |
| Single-room leave                             | `leave removes one socket from one room`                              |
| Empty-room cleanup                            | `leave deletes the room when the final member is removed`             |
| Missing-room leave no-op                      | `leave on a missing room is a no-op`                                  |
| Multi-room cleanup                            | `leaveAll removes the socket from every room and deletes empty rooms` |
| Missing-room `has()`                          | `has returns false for missing rooms`                                 |
| Missing-room `size()`                         | `size returns zero for missing rooms`                                 |
| Missing-room `members()`                      | `members returns an empty array for missing rooms`                    |
| `members()` snapshot                          | `members returns a snapshot array, not the live Set`                  |
| `allRooms()` snapshot                         | `allRooms returns a snapshot array, not a live registry`              |
| Broadcast fan-out                             | `broadcast sends the raw message to every room member`                |
| Room isolation                                | `broadcast does not send to members of other rooms`                   |
| Missing-room broadcast no-op                  | `broadcast on a missing room is a no-op`                              |
| Sender exclusion                              | `broadcast excludes the exact sender object reference`                |
| Sender exclusion is not ID-based              | `broadcast does not exclude a different object with the same id`      |
| `null` sender excludes nobody                 | `broadcast with null sender excludes nobody`                          |
| Raw payload forwarding                        | `broadcast forwards object payloads unchanged to rawSend`             |
| `rawSend()` errors propagate                  | `broadcast propagates rawSend errors`                                 |
| Invalid member fails during broadcast         | `broadcast fails at delivery time for members without rawSend`        |
| Broadcast uses live set path, not `members()` | `broadcast does not call members() internally`                        |

---

# **6. Focused Unit Tests by API**

## **6.1 Constructor**

Required assertions:

```js
const rooms = new RoomManager();

assert.equal(rooms.rooms instanceof Map, true);
assert.deepEqual(rooms.allRooms(), []);
assert.equal(rooms.size('missing'), 0);
```

Do not assert any constructor options. The constructor accepts none.

---

## **6.2 `join(room, socket)`**

Required assertions:

```js
rooms.join('lobby', socket);

assert.equal(rooms.has('lobby', socket), true);
assert.equal(rooms.size('lobby'), 1);
```

Duplicate join assertion:

```js
rooms.join('lobby', socket);
rooms.join('lobby', socket);

assert.equal(rooms.size('lobby'), 1);
```

Reference identity assertion:

```js
const first = fakeSocket('same');
const second = fakeSocket('same');

rooms.join('lobby', first);
rooms.join('lobby', second);

assert.equal(rooms.size('lobby'), 2);
```

---

## **6.3 `leave(room, socket)`**

Required assertions:

```js
rooms.join('lobby', socket);

rooms.leave('lobby', socket);

assert.equal(rooms.has('lobby', socket), false);
assert.equal(rooms.size('lobby'), 0);
assert.deepEqual(rooms.allRooms(), []);
```

Missing-room assertion:

```js
rooms.leave('missing', socket);

assert.deepEqual(rooms.allRooms(), []);
```

---

## **6.4 `leaveAll(socket)`**

Required assertions:

```js
rooms.join('a', socket);
rooms.join('b', socket);
rooms.join('b', other);

rooms.leaveAll(socket);

assert.equal(rooms.has('a', socket), false);
assert.equal(rooms.has('b', socket), false);
assert.equal(rooms.has('b', other), true);
assert.deepEqual(rooms.allRooms(), ['b']);
```

This confirms that `leaveAll()` removes the target socket from every room and deletes only rooms that become empty.

---

## **6.5 `has(room, socket)`**

Required assertions:

```js
assert.equal(rooms.has('missing', socket), false);

rooms.join('lobby', socket);

assert.equal(rooms.has('lobby', socket), true);
assert.equal(rooms.has('lobby', fakeSocket('same-id')), false);
```

---

## **6.6 `size(room)`**

Required assertions:

```js
assert.equal(rooms.size('missing'), 0);

rooms.join('lobby', alice);
rooms.join('lobby', bob);

assert.equal(rooms.size('lobby'), 2);
```

---

## **6.7 `members(room)`**

Required assertions:

```js
assert.deepEqual(rooms.members('missing'), []);

rooms.join('lobby', socket);

const snapshot = rooms.members('lobby');
snapshot.length = 0;

assert.equal(rooms.size('lobby'), 1);
```

This confirms that `members()` returns a new array and not the live room set.

---

## **6.8 `allRooms()`**

Required assertions:

```js
rooms.join('lobby', socket);

const snapshot = rooms.allRooms();
snapshot.length = 0;

assert.deepEqual(rooms.allRooms(), ['lobby']);
```

This confirms that `allRooms()` returns a new array and not a live mutable view.

---

## **6.9 `broadcast(room, message, senderSocket = null)`**

Required assertions:

```js
rooms.join('lobby', alice);
rooms.join('lobby', bob);

rooms.broadcast('lobby', 'hello');

assert.deepEqual(alice.sent, ['hello']);
assert.deepEqual(bob.sent, ['hello']);
```

Sender exclusion assertion:

```js
rooms.broadcast('lobby', 'from alice', alice);

assert.deepEqual(alice.sent, ['hello']);
assert.deepEqual(bob.sent, ['hello', 'from alice']);
```

Missing-room assertion:

```js
rooms.broadcast('missing', 'nothing happens');

assert.equal(rooms.size('missing'), 0);
```

Error propagation assertion:

```js
rooms.join('lobby', {
  rawSend() {
    throw new Error('send failed');
  }
});

assert.throws(() => rooms.broadcast('lobby', 'hello'), /send failed/);
```

---

# **7. CI-Friendly Test Command**

For a repository using native ESM, a minimal CI command can be:

```bash
node room-manager.contract.test.mjs
```

Example package script:

```json
{
  "scripts": {
    "test:room-manager": "node room-manager.contract.test.mjs"
  }
}
```

Then run:

```bash
npm run test:room-manager
```

> Note
> The test file uses `import`, so either use `.mjs` or ensure the project’s package metadata enables ESM.

---

# **8. What These Tests Intentionally Do Not Cover**

These tests must not imply unsupported `RoomManager` features.

| Not Covered                 | Why                                                           |
| --------------------------- | ------------------------------------------------------------- |
| HTTP upgrade behavior       | Handshake module owns upgrade validation                      |
| WebSocket frame parsing     | Receiver / connection modules own frames                      |
| JSON packet packing         | Event protocol / event socket layers own packet shape         |
| Ack callback lifecycle      | `EventSocket` owns ack tracking                               |
| Reserved event blocking     | `EventSocket` / `RealtimeIO` plugin paths own reserved events |
| Backpressure queue overflow | `EventSocket` / connection owns buffering behavior            |
| Redis Pub/Sub relay         | Redis adapter owns cross-node broadcast                       |
| Distributed presence        | Not implemented by base `RoomManager`                         |
| Authentication              | Middleware or application code owns auth                      |
| Authorization               | Middleware or application code owns room access               |
| Browser client behavior     | Browser client modules own browser APIs                       |
| WebRTC signaling            | WebRTC signaling plugin owns RTC events                       |

---

# **9. Adapter Compatibility Tests**

Because `RedisClusterAdapter` and custom adapters may extend `RoomManager`, adapter authors should preserve the base API shape.

A minimal subclass compatibility test:

```js
import assert from 'node:assert/strict';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

class TestAdapter extends RoomManager {
  constructor() {
    super();
    this.relayed = [];
  }

  broadcast(room, message, senderSocket = null) {
    super.broadcast(room, message, senderSocket);
    this.relayed.push({ room, message, senderSocket });
  }
}

function fakeSocket(id) {
  return {
    id,
    sent: [],
    rawSend(message) {
      this.sent.push(message);
    }
  };
}

const adapter = new TestAdapter();

const alice = fakeSocket('alice');
const bob = fakeSocket('bob');

adapter.join('lobby', alice);
adapter.join('lobby', bob);

adapter.broadcast('lobby', 'hello', alice);

assert.deepEqual(alice.sent, []);
assert.deepEqual(bob.sent, ['hello']);
assert.deepEqual(adapter.relayed, [
  { room: 'lobby', message: 'hello', senderSocket: alice }
]);
```

This confirms that an adapter can add behavior while preserving local `super.broadcast()` semantics.

---

# **10. Negative Test Cases**

Negative tests are useful because many `RoomManager` boundaries are intentional.

## **10.1 It Does Not Validate Room Names**

```js
const rooms = new RoomManager();
const socket = fakeSocket('a');

const objectRoom = { name: 'lobby' };

rooms.join(objectRoom, socket);

assert.equal(rooms.has(objectRoom, socket), true);
assert.equal(rooms.has({ name: 'lobby' }, socket), false);
```

This confirms that room keys follow JavaScript `Map` identity semantics.

---

## **10.2 It Does Not Validate Socket Shape at Join Time**

```js
const rooms = new RoomManager();

const invalid = { id: 'invalid' };

rooms.join('lobby', invalid);

assert.equal(rooms.has('lobby', invalid), true);
assert.throws(() => rooms.broadcast('lobby', 'hello'), /rawSend/);
```

This confirms that socket shape is only required during broadcast delivery.

---

## **10.3 It Does Not Serialize Messages**

```js
const rooms = new RoomManager();
const socket = fakeSocket('a');

const payload = ['event', { ok: true }];

rooms.join('lobby', socket);
rooms.broadcast('lobby', payload);

assert.equal(socket.sent[0], payload);
assert.equal(typeof socket.sent[0], 'object');
```

This confirms that `RoomManager` forwards the message unchanged.

---

## **10.4 It Does Not Catch Send Errors**

```js
const rooms = new RoomManager();

rooms.join('lobby', {
  rawSend() {
    throw new Error('boom');
  }
});

assert.throws(() => rooms.broadcast('lobby', 'hello'), /boom/);
```

This confirms that `rawSend()` failures propagate to the caller.

---

# **11. Mutation and Snapshot Tests**

These tests verify the difference between snapshot helpers and live internal state.

## **11.1 `members()` Snapshot**

```js
const rooms = new RoomManager();
const socket = fakeSocket('a');

rooms.join('lobby', socket);

const members = rooms.members('lobby');

members.pop();

assert.equal(rooms.size('lobby'), 1);
```

## **11.2 `allRooms()` Snapshot**

```js
const rooms = new RoomManager();
const socket = fakeSocket('a');

rooms.join('lobby', socket);

const names = rooms.allRooms();

names.pop();

assert.deepEqual(rooms.allRooms(), ['lobby']);
```

## **11.3 Backing Map Is Still Publicly Reachable**

```js
const rooms = new RoomManager();

assert.equal(rooms.rooms instanceof Map, true);
```

Do not mutate `rooms.rooms` in production code. The public methods assume room values are `Set` instances.

---

# **12. Regression Risks to Guard Against**

| Future Change                                    | Test That Should Fail            |
| ------------------------------------------------ | -------------------------------- |
| `join()` stops using `Set`                       | Duplicate join test              |
| `leave()` stops deleting empty rooms             | Empty-room cleanup test          |
| `leaveAll()` removes only one room               | Multi-room cleanup test          |
| `has()` compares by socket ID                    | Object-reference membership test |
| `members()` returns the live `Set`               | Snapshot mutation test           |
| `allRooms()` returns a live iterator or map view | Snapshot mutation test           |
| `broadcast()` serializes messages                | Raw payload identity test        |
| `broadcast()` catches errors                     | Error propagation test           |
| `broadcast()` excludes sender by ID              | Same-ID sender exclusion test    |
| `broadcast()` calls `members()` internally       | Monkey-patched `members()` test  |
| Missing-room broadcast starts throwing           | Missing-room no-op test          |

---

# **13. Recommended Test Naming Convention**

Use names that describe observable behavior, not implementation guesses.

Good:

```txt
join is idempotent for the same socket object reference
broadcast forwards object payloads unchanged to rawSend
leave deletes the room when the final member is removed
```

Avoid:

```txt
join works
broadcast works
leave works
```

The clearer names make breaking changes easier to understand during review.

---

# **14. Safe Test Doubles**

## **14.1 Basic Fake Socket**

```js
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
```

## **14.2 Throwing Socket**

```js
function throwingSocket(error = new Error('send failed')) {
  return {
    rawSend() {
      throw error;
    }
  };
}
```

## **14.3 Counting Socket**

```js
function countingSocket(id) {
  return {
    id,
    count: 0,
    last: undefined,
    rawSend(message) {
      this.count += 1;
      this.last = message;
    }
  };
}
```

## **14.4 Mutating Socket**

Use this only for carefully scoped tests around live iteration behavior.

```js
function mutatingSocket(id, onSend) {
  return {
    id,
    sent: [],
    rawSend(message) {
      this.sent.push(message);
      onSend?.(this, message);
    }
  };
}
```

> Warning
> Avoid over-specifying JavaScript `Set` mutation behavior during iteration unless the project intentionally depends on it. The important source-backed fact is that built-in `broadcast()` iterates the room set directly and does not create a snapshot.

---

# **15. Review Checklist for Pull Requests**

Before accepting a change to `room-manager.js`, verify:

| Check                                          | Expected Result                                |
| ---------------------------------------------- | ---------------------------------------------- |
| Existing import still works                    | `import { RoomManager } from ...`              |
| Constructor still creates an empty registry    | `rooms.rooms instanceof Map`                   |
| Room values created by `join()` are sets       | `rooms.rooms.get(room) instanceof Set`         |
| Same object can join only once per room        | `size(room)` remains `1` after duplicate joins |
| Different objects with same ID remain distinct | `size(room)` can be `2`                        |
| `leave()` deletes empty rooms                  | `allRooms()` excludes emptied room             |
| `leaveAll()` scans all room sets               | Socket removed from every room                 |
| `members()` returns an array                   | `Array.isArray(rooms.members(room))`           |
| `allRooms()` returns an array                  | `Array.isArray(rooms.allRooms())`              |
| `broadcast()` uses `rawSend()`                 | Fake socket receives message                   |
| `broadcast()` preserves raw message identity   | Object payload is same reference               |
| Sender exclusion uses object identity          | Same-ID clone is not excluded                  |
| Missing rooms are no-ops                       | No throw                                       |
| Send errors propagate                          | `assert.throws()` passes                       |

---

# **16. Chapter Summary**

A reliable `RoomManager` regression suite should test exactly what the source implements: a local `Map` of rooms, `Set` membership, object-reference identity, empty-room cleanup, snapshot helpers, and raw synchronous broadcast through `socket.rawSend(message)`. The suite should also protect intentional non-features: no serialization, no room-name validation, no authorization, no ack tracking, no Redis relay, no distributed presence, and no internal error isolation during broadcast.

Reply: “Begin Chapter 10” to continue.

# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 20 — Failure Injection, Recovery Patterns, and Resilience Testing**

## *(Production-Grade, Enterprise-Level Documentation)*

> Note
> Some previously uploaded source files have expired from the file index. This chapter continues from the established `RoomManager` behavior documented in Chapters 1–19. Re-upload the source bundle if you want future chapters freshly validated against the files again.

# **1. Chapter Summary**

This chapter provides resilience-focused testing and recovery patterns for `RoomManager`. The module itself does not include recovery machinery: it does not retry sends, catch `rawSend()` errors, remove failed sockets automatically, detect stale connections, or rebuild corrupted room state.

Its confirmed behavior remains:

```txt
rooms: Map<room, Set<socket>>

broadcast(room, message, senderSocket = null)
  -> for each local member:
       if senderSocket is truthy and socket === senderSocket, skip
       otherwise call socket.rawSend(message)
```

Resilience therefore belongs to wrapper code, tests, application policy, and adjacent socket lifecycle layers.

---

# **2. Failure Surface Overview**

`RoomManager` is small, but production failures can still occur around it.

| Failure Surface               |        Built-In Handling? | What Happens                                      |
| ----------------------------- | ------------------------: | ------------------------------------------------- |
| Missing room                  |              ✅ Safe no-op | `broadcast()` and `leave()` return silently       |
| Duplicate join                |           ✅ Safe by `Set` | Same object reference appears once                |
| Non-socket member             |           ❌ No validation | `broadcast()` may throw when `rawSend` is missing |
| Throwing `rawSend()`          |                ❌ No catch | Error propagates to caller                        |
| Stale socket reference        |            ❌ No detection | Socket remains until `leave()` / `leaveAll()`     |
| Corrupted `rooms.rooms` field |           ❌ No protection | Methods may throw runtime errors                  |
| Corrupted room value          |           ❌ No protection | Methods expecting `Set` may fail                  |
| Oversized room                |                  ❌ No cap | Broadcast loops over all local members            |
| Unbounded room creation       |                  ❌ No cap | `join()` creates rooms as requested               |
| Cross-node delivery gap       | ❌ Base manager local-only | Only local room members receive                   |

---

# **3. Resilience Principle**

The correct production principle is:

```txt
RoomManager should stay simple.
Application wrappers should absorb policy.
```

Do not hide new behavior inside the base class unless the project intentionally changes the contract.

| Desired Resilience Feature     | Recommended Owner             |
| ------------------------------ | ----------------------------- |
| Validate room names            | Application wrapper           |
| Check socket shape before join | Application wrapper           |
| Catch per-socket send failures | Best-effort broadcast wrapper |
| Remove failed sockets          | Application policy            |
| Track broadcast metrics        | Observability wrapper         |
| Rate-limit broadcasts          | Application service           |
| Detect stale sockets           | Connection/socket layer       |
| Relay across nodes             | Adapter                       |
| Track distributed presence     | Separate presence system      |

---

# **4. Failure Injection Test: Missing Room**

## **Purpose**

Verify that missing rooms remain silent no-ops.

## **Test**

```js
import assert from 'node:assert/strict';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

const socket = {
  rawSend() {
    throw new Error('should not be called');
  }
};

rooms.leave('missing', socket);
rooms.broadcast('missing', 'hello');

assert.equal(rooms.size('missing'), 0);
assert.deepEqual(rooms.members('missing'), []);
assert.deepEqual(rooms.allRooms(), []);
```

## **Expected Result**

| Operation                       | Expected Behavior |
| ------------------------------- | ----------------- |
| `leave('missing', socket)`      | No throw          |
| `broadcast('missing', message)` | No throw          |
| `size('missing')`               | `0`               |
| `members('missing')`            | `[]`              |

---

# **5. Failure Injection Test: Invalid Socket Member**

## **Purpose**

Verify that `join()` accepts an invalid member, and failure occurs during `broadcast()`.

## **Test**

```js
import assert from 'node:assert/strict';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

const invalidMember = {
  id: 'not-a-socket'
};

rooms.join('lobby', invalidMember);

assert.equal(rooms.has('lobby', invalidMember), true);

assert.throws(() => {
  rooms.broadcast('lobby', 'hello');
}, /rawSend/);
```

## **Operational Meaning**

`RoomManager` does not validate socket shape at join time. Direct consumers should guard socket objects before joining them.

## **Guard Pattern**

```js
function assertRoomSocket(socket) {
  if (
    !socket ||
    typeof socket !== 'object' ||
    typeof socket.rawSend !== 'function'
  ) {
    throw new TypeError('socket must provide rawSend(message)');
  }

  return socket;
}

function joinChecked(rooms, room, socket) {
  rooms.join(room, assertRoomSocket(socket));
}
```

---

# **6. Failure Injection Test: Throwing `rawSend()`**

## **Purpose**

Verify that `broadcast()` propagates socket send errors.

## **Test**

```js
import assert from 'node:assert/strict';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

const broken = {
  id: 'broken',
  rawSend() {
    throw new Error('send failed');
  }
};

rooms.join('lobby', broken);

assert.throws(() => {
  rooms.broadcast('lobby', 'hello');
}, /send failed/);
```

## **Expected Result**

The error is thrown to the caller. `RoomManager` does not catch it.

## **Recovery Pattern**

Use a best-effort wrapper when one failed socket should not stop delivery to others:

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

> Warning
> This wrapper changes behavior. It snapshots members with `members()` and catches per-socket failures. The base `broadcast()` does neither.

---

# **7. Failure Injection Test: Partial Delivery**

## **Purpose**

Demonstrate that one throwing recipient can interrupt built-in broadcast delivery.

## **Test**

```js
import assert from 'node:assert/strict';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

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

assert.throws(() => {
  rooms.broadcast('lobby', 'hello');
}, /send failed/);

assert.deepEqual(healthy.sent, []);
```

## **Why This Happens**

`broadcast()` iterates the room set and calls `rawSend()` directly. If one call throws, normal JavaScript control flow exits unless the caller catches it.

## **Best-Effort Recovery**

```js
const failures = broadcastBestEffort(rooms, 'lobby', 'hello');

console.log(failures.length);
```

---

# **8. Recovery Pattern: Remove Failed Socket After Send Error**

## **Use When**

A socket that throws during send should no longer remain in the room.

## **Pattern**

```js
function broadcastAndPruneFailures(rooms, room, message, senderSocket = null) {
  const failures = [];

  for (const socket of rooms.members(room)) {
    if (senderSocket && socket === senderSocket) continue;

    try {
      socket.rawSend(message);
    } catch (err) {
      failures.push({
        socket,
        err
      });

      rooms.leave(room, socket);
    }
  }

  return failures;
}
```

## **Behavior**

| Step               | Result                           |
| ------------------ | -------------------------------- |
| Snapshot members   | Uses `members(room)`             |
| Send succeeds      | Socket remains                   |
| Send throws        | Socket is removed from that room |
| Room becomes empty | `leave()` deletes the room       |
| Failure list       | Returned to caller               |

## **Important Boundary**

This removes the socket from one room only. If a failed socket should be removed from every room, use `leaveAll(socket)` instead.

```js
rooms.leaveAll(socket);
```

---

# **9. Recovery Pattern: Remove Failed Socket from All Rooms**

## **Use When**

A send failure means the socket should be treated as unusable globally.

## **Pattern**

```js
function broadcastAndDisconnectFailures(rooms, room, message, senderSocket = null) {
  const failures = [];

  for (const socket of rooms.members(room)) {
    if (senderSocket && socket === senderSocket) continue;

    try {
      socket.rawSend(message);
    } catch (err) {
      failures.push({
        socket,
        err
      });

      rooms.leaveAll(socket);
    }
  }

  return failures;
}
```

## **Tradeoff**

| Choice                | Effect                                          |
| --------------------- | ----------------------------------------------- |
| `leave(room, socket)` | Removes failed socket from only the target room |
| `leaveAll(socket)`    | Removes failed socket from every local room     |
| Neither               | Keeps failed socket in room state               |

---

# **10. Failure Injection Test: Stale Socket Cleanup**

## **Purpose**

Verify that stale socket references are removed only when cleanup is called.

## **Test**

```js
import assert from 'node:assert/strict';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

const socket = {
  id: 's1',
  closed: false,
  rawSend() {}
};

rooms.join('lobby', socket);
rooms.join('support', socket);

socket.closed = true;

assert.equal(rooms.has('lobby', socket), true);
assert.equal(rooms.has('support', socket), true);

rooms.leaveAll(socket);

assert.equal(rooms.has('lobby', socket), false);
assert.equal(rooms.has('support', socket), false);
```

## **Operational Meaning**

`RoomManager` does not inspect `socket.closed`. The owner layer must call `leaveAll(socket)` during disconnect cleanup.

---

# **11. Recovery Pattern: Stale Socket Pruner**

## **Use When**

The application can identify stale sockets using metadata such as `closed`, `connected`, or an external registry.

## **Pattern**

```js
function pruneStaleSockets(rooms, isStale) {
  let removed = 0;

  for (const room of rooms.allRooms()) {
    for (const socket of rooms.members(room)) {
      if (isStale(socket)) {
        rooms.leave(room, socket);
        removed += 1;
      }
    }
  }

  return removed;
}
```

## **Usage**

```js
const removed = pruneStaleSockets(rooms, (socket) => {
  return socket.closed === true || socket.connected === false;
});

console.log({ removed });
```

## **Boundary**

`RoomManager` does not define socket liveness. The `isStale` predicate is application-owned.

---

# **12. Failure Injection Test: Corrupted Backing Map**

## **Purpose**

Show that direct mutation of `rooms.rooms` can break method assumptions.

## **Test**

```js
import assert from 'node:assert/strict';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

rooms.rooms = {};

assert.throws(() => {
  rooms.join('lobby', { rawSend() {} });
});
```

## **Operational Meaning**

`rooms.rooms` is publicly reachable, but the module expects it to be a `Map`.

## **Hardening Pattern**

Avoid exposing raw manager instances to untrusted application code. Use a facade:

```js
class RoomFacade {
  constructor(rooms) {
    this._rooms = rooms;
  }

  join(room, socket) {
    return this._rooms.join(room, socket);
  }

  leave(room, socket) {
    return this._rooms.leave(room, socket);
  }

  leaveAll(socket) {
    return this._rooms.leaveAll(socket);
  }

  broadcast(room, message, senderSocket = null) {
    return this._rooms.broadcast(room, message, senderSocket);
  }

  size(room) {
    return this._rooms.size(room);
  }

  members(room) {
    return this._rooms.members(room);
  }

  allRooms() {
    return this._rooms.allRooms();
  }
}
```

---

# **13. Failure Injection Test: Corrupted Room Value**

## **Purpose**

Verify that room values must remain `Set` instances.

## **Test**

```js
import assert from 'node:assert/strict';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

rooms.rooms.set('bad-room', []);

assert.throws(() => {
  rooms.leaveAll({ rawSend() {} });
});
```

## **Why**

`leaveAll()` expects each room value to support:

```js
set.has(socket)
set.delete(socket)
set.size
```

An array does not match that expected shape.

## **Recovery Pattern**

If a diagnostic detects invalid room values, rebuild from known-good state instead of trying to guess.

```js
function assertRoomMapShape(rooms) {
  if (!(rooms.rooms instanceof Map)) {
    throw new Error('room registry is not a Map');
  }

  for (const [room, set] of rooms.rooms) {
    if (!(set instanceof Set)) {
      throw new Error(`room ${String(room)} does not contain a Set`);
    }
  }
}
```

---

# **14. Recovery Pattern: Rebuild from Authoritative Socket Registry**

## **Use When**

The backing room map is suspected to be corrupted, and the application has an external authoritative registry of desired memberships.

## **Pattern**

```js
function rebuildRoomsFromRegistry(RoomManagerClass, registry) {
  const rooms = new RoomManagerClass();

  for (const entry of registry) {
    const { room, socket } = entry;

    if (!socket || typeof socket.rawSend !== 'function') {
      continue;
    }

    rooms.join(room, socket);
  }

  return rooms;
}
```

## **Example Registry Shape**

```js
const registry = [
  { room: 'lobby', socket: alice },
  { room: 'lobby', socket: bob },
  { room: 'support', socket: alice }
];

const rebuilt = rebuildRoomsFromRegistry(RoomManager, registry);
```

## **Boundary**

`RoomManager` does not maintain this registry. The application must provide it if rebuilds are required.

---

# **15. Failure Injection Test: Unbounded Room Creation**

## **Purpose**

Show how dynamic room keys increase local room count.

## **Test**

```js
import assert from 'node:assert/strict';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

const socket = {
  rawSend() {}
};

for (let i = 0; i < 1000; i += 1) {
  rooms.join(`room:${i}`, socket);
}

assert.equal(rooms.allRooms().length, 1000);
```

## **Operational Meaning**

`RoomManager` has no built-in maximum room count.

## **Recovery / Prevention Pattern**

Validate and cap room creation before `join()`:

```js
function joinWithRoomCap(rooms, room, socket, maxRooms = 10_000) {
  const roomExists = rooms.rooms instanceof Map && rooms.rooms.has(room);

  if (!roomExists && rooms.allRooms().length >= maxRooms) {
    throw new Error('room limit exceeded');
  }

  rooms.join(room, socket);
}
```

> Note
> This wrapper inspects `rooms.rooms.has(room)` for exact room existence. The base public `size(room)` cannot perfectly distinguish a missing room from an empty room if direct backing-map mutation has occurred.

---

# **16. Failure Injection Test: Large Broadcast Fan-Out**

## **Purpose**

Verify that broadcast work grows with room size.

## **Test**

```js
import assert from 'node:assert/strict';
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

let sends = 0;

for (let i = 0; i < 1000; i += 1) {
  rooms.join('large', {
    rawSend() {
      sends += 1;
    }
  });
}

rooms.broadcast('large', 'hello');

assert.equal(sends, 1000);
```

## **Operational Meaning**

`broadcast()` calls `rawSend(message)` once for each eligible local member.

## **Mitigation Pattern**

Check room size before high-cost broadcasts:

```js
function broadcastWithFanoutLimit(rooms, room, message, senderSocket = null, maxFanout = 5000) {
  const fanout = rooms.size(room);

  if (fanout > maxFanout) {
    throw new Error('room fan-out exceeds limit');
  }

  rooms.broadcast(room, message, senderSocket);
}
```

---

# **17. Resilience Wrapper: Policy-Driven Room Service**

## **Purpose**

Centralize validation, authorization, fan-out limits, and failure policy.

## **Template**

```js
export class ResilientRoomService {
  constructor(rooms, options = {}) {
    this.rooms = rooms;

    this.maxRooms = options.maxRooms ?? 10_000;
    this.maxFanout = options.maxFanout ?? 25_000;
    this.removeFailedSockets = options.removeFailedSockets ?? false;
  }

  join(room, socket) {
    this.#assertRoom(room);
    this.#assertSocket(socket);
    this.#assertRoomCapacity(room);

    this.rooms.join(room, socket);
  }

  leave(room, socket) {
    this.#assertRoom(room);
    this.rooms.leave(room, socket);
  }

  leaveAll(socket) {
    this.rooms.leaveAll(socket);
  }

  broadcast(room, message, senderSocket = null) {
    this.#assertRoom(room);

    const fanout = this.rooms.size(room);

    if (fanout > this.maxFanout) {
      throw new Error('room fan-out exceeds limit');
    }

    const failures = [];

    for (const socket of this.rooms.members(room)) {
      if (senderSocket && socket === senderSocket) continue;

      try {
        socket.rawSend(message);
      } catch (err) {
        failures.push({ socket, err });

        if (this.removeFailedSockets) {
          this.rooms.leave(room, socket);
        }
      }
    }

    return failures;
  }

  #assertRoom(room) {
    if (typeof room !== 'string') {
      throw new TypeError('room must be a string');
    }

    if (!/^[a-zA-Z0-9:_-]{1,128}$/.test(room)) {
      throw new Error('invalid room name');
    }
  }

  #assertSocket(socket) {
    if (
      !socket ||
      typeof socket !== 'object' ||
      typeof socket.rawSend !== 'function'
    ) {
      throw new TypeError('socket must provide rawSend(message)');
    }
  }

  #assertRoomCapacity(room) {
    const exists = this.rooms.rooms instanceof Map && this.rooms.rooms.has(room);

    if (!exists && this.rooms.allRooms().length >= this.maxRooms) {
      throw new Error('room limit exceeded');
    }
  }
}
```

## **Behavior Difference from Base Manager**

| Behavior                         | Base `RoomManager` | `ResilientRoomService` |
| -------------------------------- | -----------------: | ---------------------: |
| Room validation                  |                  ❌ |                      ✅ |
| Socket shape validation          |                  ❌ |                      ✅ |
| Room count cap                   |                  ❌ |                      ✅ |
| Fan-out cap                      |                  ❌ |                      ✅ |
| Built-in `broadcast()` semantics |          Fail-fast |            Best-effort |
| Broadcast return                 |        `undefined` |           Failure list |
| Snapshot broadcast               |                  ❌ |                      ✅ |

This service is not a drop-in semantic replacement for every use case. It is a policy wrapper.

---

# **18. Recovery Matrix**

| Incident                                     | Likely Cause                           | Immediate Response                                  | Longer-Term Fix                        |
| -------------------------------------------- | -------------------------------------- | --------------------------------------------------- | -------------------------------------- |
| Broadcast throws `rawSend is not a function` | Invalid member joined                  | Remove invalid member with `leave()` / `leaveAll()` | Validate socket shape before `join()`  |
| Broadcast throws application send error      | Recipient `rawSend()` failed           | Catch at caller or use best-effort wrapper          | Define send failure policy             |
| Some recipients do not receive               | Built-in broadcast stopped after error | Inspect failing member order and errors             | Use best-effort wrapper if appropriate |
| Memory grows over time                       | Missing `leaveAll()` cleanup           | Prune known stale sockets                           | Attach cleanup on connection close     |
| Room count grows unexpectedly                | Dynamic room names                     | Block new joins temporarily                         | Validate/cap room names                |
| Huge broadcast causes latency spike          | Large local fan-out                    | Reduce broadcast frequency                          | Partition rooms or cap fan-out         |
| Cross-node recipients missing                | Plain manager is local-only            | Use adapter for relay                               | Add distributed broadcast architecture |
| Presence count is wrong                      | Local count treated as global          | Relabel metric as local                             | Build separate distributed presence    |
| Methods start throwing unexpectedly          | Backing map corrupted                  | Rebuild from registry if available                  | Avoid direct `rooms.rooms` mutation    |

---

# **19. Resilience Testing Checklist**

Use these tests before deploying wrapper or adapter changes:

| Test                     | Expected Result                                      |
| ------------------------ | ---------------------------------------------------- |
| Missing room broadcast   | No throw                                             |
| Invalid member broadcast | Throws or wrapper rejects before join                |
| Throwing `rawSend()`     | Base propagates; wrapper handles according to policy |
| Duplicate join           | Same object appears once                             |
| Same ID clone            | Treated as different member                          |
| Sender exclusion         | Exact object skipped only                            |
| `null` sender            | Excludes nobody                                      |
| Stale cleanup            | `leaveAll()` removes from every room                 |
| Room cap wrapper         | Rejects new room after cap                           |
| Fan-out cap wrapper      | Rejects oversized room broadcast                     |
| Snapshot helper mutation | Does not mutate manager state                        |
| Backing map shape check  | Detects non-`Map` / non-`Set` corruption             |

---

# **20. Final Resilience Guidance**

`RoomManager` is deterministic but not defensive. That is a useful property: failures are visible rather than hidden. The base class should be expected to:

```txt
store exact socket references
delete empty rooms
forward raw messages
skip exact sender references
propagate send errors
remain local-only
```

Production resilience should be added through explicit, documented layers:

```txt
input validation
room authorization
socket shape checks
disconnect cleanup
best-effort broadcast wrappers
fan-out limits
room-count limits
observability
adapter-based relay
separate distributed presence
```

Do not assume `RoomManager` will recover from invalid sockets, stale members, corrupted backing state, oversized rooms, or cross-node delivery gaps. Design recovery at the layer that owns the policy.

Reply: “Begin Chapter 21” to continue.

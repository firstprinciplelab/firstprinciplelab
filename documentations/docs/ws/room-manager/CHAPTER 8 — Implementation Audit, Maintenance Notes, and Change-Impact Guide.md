# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 8 — Implementation Audit, Maintenance Notes, and Change-Impact Guide**

## *(Production-Grade, Enterprise-Level Documentation)*

# **1. Chapter Summary**

This chapter is a maintenance-focused addendum for `RoomManager`. It explains how to audit future changes to the module, what behavior must remain stable for adjacent RawNode WebSocket layers, which changes would be breaking, and how to safely extend or replace the manager without inventing unsupported behavior. The current implementation is a synchronous local room registry backed by `Map<room, Set<socket>>`; it joins, leaves, inspects, and broadcasts by calling `socket.rawSend(message)` on local members. 

---

# **2. Current Implementation Contract**

The stable source-backed contract is:

```js
export class RoomManager {
  constructor() {
    this.rooms = new Map();
  }

  join(room, socket) { /* add socket to room Set */ }
  leave(room, socket) { /* remove socket from one room */ }
  leaveAll(socket) { /* remove socket from every room */ }

  has(room, socket) { /* boolean membership check */ }
  size(room) { /* member count */ }
  members(room) { /* array snapshot */ }
  allRooms() { /* array snapshot */ }

  broadcast(room, message, senderSocket = null) {
    /* socket.rawSend(message) */
  }
}
```

| Contract Area    | Current Behavior                                | Stability Impact                                |
| ---------------- | ----------------------------------------------- | ----------------------------------------------- |
| Backing store    | `this.rooms = new Map()`                        | Adjacent modules rely on room-manager semantics |
| Room members     | `Set` of socket references                      | Identity-based join/leave/exclusion             |
| Broadcast method | Direct synchronous loop                         | Delivery behavior is immediate and local        |
| Sender exclusion | `socket === senderSocket` when sender is truthy | Object identity, not socket ID                  |
| Message handling | Forwarded unchanged                             | Packet creation belongs outside this module     |
| Cleanup          | Empty rooms deleted on `leave()` / `leaveAll()` | Prevents empty room accumulation                |
| Distribution     | Not implemented                                 | Redis adapter extends this module for relay     |

---

# **3. Integration Dependency Audit**

`RoomManager` is small, but multiple surrounding modules depend on its behavior.

## **3.1 `EventSocket` Dependency**

`EventSocket` delegates room operations directly:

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

It also uses `RoomManager.broadcast()` for `socket.to(room).emit(event, data)`, passing the current socket as the sender to exclude it. 

| `EventSocket` Assumption                              | Required `RoomManager` Behavior                                  |
| ----------------------------------------------------- | ---------------------------------------------------------------- |
| `join()` accepts arbitrary room key and socket object | Must store the exact socket instance                             |
| `leave()` removes by object reference                 | Must not remove by `socket.id` unless compatibility is preserved |
| `leaveAll()` removes from every joined room           | Must scan all room sets or maintain equivalent index             |
| `broadcast(room, msg, this)` excludes sender          | Must preserve object-identity sender exclusion                   |
| Broadcast members implement `rawSend()`               | Must keep calling `rawSend(message)` or provide compatible path  |

---

## **3.2 `RealtimeIO` Namespace Dependency**

Each `RealtimeIO` namespace creates its own room manager:

```js
this.rooms = new RoomManager();
this.sockets = new Map();
```

Namespace-level room broadcasts call:

```js
this.rooms.broadcast(room, msg, null);
```

Because `senderSocket` is `null`, namespace broadcasts exclude nobody. 

| `RealtimeIO` Assumption                                 | Required `RoomManager` Behavior                 |
| ------------------------------------------------------- | ----------------------------------------------- |
| Separate namespace instances isolate room maps          | Do not introduce global shared state by default |
| `broadcast(room, msg, null)` sends to all local members | Preserve null sender behavior                   |
| `members()` / `size()` return local namespace state     | Do not imply cluster-wide state                 |
| Direct per-socket room uses `socket.join(socket.id)`    | Room keys must support socket ID strings        |

---

## **3.3 Redis Adapter Dependency**

`RedisClusterAdapter` extends `RoomManager`:

```js
export class RedisClusterAdapter extends RoomManager
```

Its override calls `super.broadcast(room, data, senderSocket)` for local delivery before publishing a relay packet. Remote cluster payloads eventually call `super.broadcast(room, data, null)` for local delivery on the receiving node. 

| Redis Adapter Assumption                           | Required `RoomManager` Behavior                   |
| -------------------------------------------------- | ------------------------------------------------- |
| `super.broadcast()` performs local-only delivery   | Do not add Redis relay to base manager            |
| Sender exclusion applies to local first pass       | Preserve third-argument behavior                  |
| Remote delivery excludes nobody                    | Preserve `null` sender behavior                   |
| Adapter inherits `join()`, `leave()`, `leaveAll()` | Method names and semantics must remain compatible |
| Distributed presence is not implemented            | Do not document or imply presence in base manager |

---

# **4. Breaking Change Checklist**

The following changes would be breaking or high-risk.

| Proposed Change                                 |                             Breaking? | Why                                                                           |
| ----------------------------------------------- | ------------------------------------: | ----------------------------------------------------------------------------- |
| Rename `RoomManager`                            |                                 ✅ Yes | Public export changes                                                         |
| Add default export instead of named export      |                                 ✅ Yes | Existing imports break                                                        |
| Change `rooms` from `Map` to private-only state |                          ⚠️ High-risk | Direct tests/extensions may inspect `rooms.rooms`                             |
| Make `join()` return `this`                     | ⚠️ Usually safe, but behavior changes | Current return is `undefined`; adding chainability is additive but observable |
| Make `join()` validate room strings only        |                                 ✅ Yes | Current code accepts any `Map` key                                            |
| Deduplicate members by `socket.id`              |                                 ✅ Yes | Current semantics are object-reference based                                  |
| Change sender exclusion to compare `socket.id`  |                                 ✅ Yes | Current exclusion uses `socket === senderSocket`                              |
| Make `broadcast()` async                        |                                 ✅ Yes | Current broadcast is synchronous and returns `undefined`                      |
| Catch `rawSend()` errors internally             |                  ⚠️ Behavior-changing | Current errors propagate                                                      |
| Serialize messages inside `broadcast()`         |                                 ✅ Yes | Current message is forwarded unchanged                                        |
| Add Redis publish behavior to base class        |                                 ✅ Yes | Base manager is local-only                                                    |
| Stop deleting empty rooms                       |           ⚠️ Memory/inspection change | Current `leave()` and `leaveAll()` delete empty rooms                         |
| Return live `Set` from `members()`              |                                 ✅ Yes | Current method returns an array snapshot                                      |

---

# **5. Safe Additive Changes**

The following changes are more compatible, but still require documentation updates.

| Additive Change                                | Compatibility Notes                                    |
| ---------------------------------------------- | ------------------------------------------------------ |
| Add `clear()` to remove all rooms              | Safe if existing methods remain unchanged              |
| Add `roomsFor(socket)` helper                  | Safe if it does not change `leaveAll()` behavior       |
| Add optional instrumentation callbacks         | Safe if default remains silent                         |
| Add `broadcastSafe()` as a new method          | Safe if existing `broadcast()` still propagates errors |
| Add TypeScript declarations                    | Safe if declarations reflect actual JS behavior        |
| Add room-name validation wrapper outside class | Safe as application/helper code                        |
| Add metrics helper outside class               | Safe if it only reads `allRooms()` and `size()`        |

> Warning
> Do not retrofit validation, serialization, distribution, or authorization into existing methods unless the change is intentionally breaking and documented as such.

---

# **6. Extension Patterns That Preserve Compatibility**

## **6.1 Wrapper: Validated Room Names**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

function validateRoom(room) {
  if (typeof room !== 'string') {
    throw new TypeError('room must be a string');
  }

  if (room.length < 1 || room.length > 128) {
    throw new RangeError('room length must be between 1 and 128 characters');
  }

  return room;
}

export class ValidatedRoomManager {
  constructor(inner = new RoomManager()) {
    this.inner = inner;
  }

  join(room, socket) {
    return this.inner.join(validateRoom(room), socket);
  }

  leave(room, socket) {
    return this.inner.leave(validateRoom(room), socket);
  }

  leaveAll(socket) {
    return this.inner.leaveAll(socket);
  }

  has(room, socket) {
    return this.inner.has(validateRoom(room), socket);
  }

  size(room) {
    return this.inner.size(validateRoom(room));
  }

  members(room) {
    return this.inner.members(validateRoom(room));
  }

  allRooms() {
    return this.inner.allRooms();
  }

  broadcast(room, message, senderSocket = null) {
    return this.inner.broadcast(validateRoom(room), message, senderSocket);
  }
}
```

## **Why This Is Safer Than Modifying `RoomManager`**

| Reason                                       | Explanation                                       |
| -------------------------------------------- | ------------------------------------------------- |
| Preserves base behavior                      | Existing event-layer code remains unchanged       |
| Keeps validation policy external             | Different apps can choose different room policies |
| Avoids breaking object room keys in base API | Current implementation accepts any `Map` key      |
| Keeps broadcast raw                          | No packet behavior changes                        |

---

## **6.2 Wrapper: Best-Effort Broadcast**

```js
export function bestEffortBroadcast(rooms, room, message, senderSocket = null) {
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

This intentionally differs from built-in `broadcast()`, which does not catch `rawSend()` errors. 

> Note
> Keep this as a separate helper if applications need failure isolation. Do not silently replace `broadcast()` semantics unless all callers expect best-effort delivery.

---

## **6.3 Wrapper: Metrics Snapshot**

```js
export function getRoomMetrics(rooms) {
  const out = [];

  for (const room of rooms.allRooms()) {
    out.push({
      room,
      members: rooms.size(room)
    });
  }

  return out;
}
```

This reads state using public methods and does not mutate the backing `Map`.

---

# **7. Testing Checklist for Future Changes**

Any change to `RoomManager` should preserve the following tests unless intentionally breaking.

## **7.1 Constructor Test**

```js
const rooms = new RoomManager();

assert.equal(rooms.rooms instanceof Map, true);
assert.deepEqual(rooms.allRooms(), []);
```

## **7.2 Join Idempotence Test**

```js
rooms.join('lobby', socket);
rooms.join('lobby', socket);

assert.equal(rooms.size('lobby'), 1);
```

## **7.3 Leave Cleanup Test**

```js
rooms.join('lobby', socket);
rooms.leave('lobby', socket);

assert.equal(rooms.size('lobby'), 0);
assert.deepEqual(rooms.allRooms(), []);
```

## **7.4 Leave-All Test**

```js
rooms.join('a', socket);
rooms.join('b', socket);
rooms.leaveAll(socket);

assert.equal(rooms.has('a', socket), false);
assert.equal(rooms.has('b', socket), false);
```

## **7.5 Sender Exclusion Test**

```js
rooms.join('lobby', alice);
rooms.join('lobby', bob);

rooms.broadcast('lobby', 'msg', alice);

assert.deepEqual(alice.sent, []);
assert.deepEqual(bob.sent, ['msg']);
```

## **7.6 Missing Room No-Op Test**

```js
rooms.broadcast('missing', 'msg');
rooms.leave('missing', socket);

assert.deepEqual(rooms.allRooms(), []);
```

## **7.7 Snapshot Test**

```js
const list = rooms.members('lobby');
list.length = 0;

assert.equal(rooms.size('lobby'), 1);
```

## **7.8 Raw Forwarding Test**

```js
const packet = JSON.stringify(['event', { ok: true }]);

rooms.broadcast('lobby', packet);

assert.equal(socket.sent[0], packet);
```

---

# **8. Documentation Update Triggers**

Update this documentation if any of the following source changes occur.

| Source Change                      | Documentation Sections to Update              |
| ---------------------------------- | --------------------------------------------- |
| New export added                   | Export table, API reference, appendix         |
| Constructor options added          | Options table, quick start, compatibility     |
| `join()` return value changes      | API reference, recipes, FAQ                   |
| Room key validation added          | Security, API params, troubleshooting         |
| Broadcast becomes async            | API return value, performance, recipes        |
| `broadcast()` catches errors       | Troubleshooting, safety, failure behavior     |
| Packet serialization added         | Wire packet sections, integration boundaries  |
| Backpressure added to manager      | Performance, safety, close behavior           |
| Events emitted on join/leave       | Event table, lifecycle, recipes               |
| Distributed presence added         | Local-only sections, Redis adapter boundaries |
| `rooms` backing field made private | Public/internal sections, testing examples    |

---

# **9. Source-Truth Invariants**

These invariants should remain visible in documentation and tests.

| Invariant                | Source-Backed Reason                                       |
| ------------------------ | ---------------------------------------------------------- |
| Room membership is local | `RoomManager` has only an in-memory `Map`                  |
| Broadcast is raw         | `message` is passed directly to `rawSend()`                |
| No event emission        | The class does not extend `EventEmitter`                   |
| No constructor options   | `constructor()` accepts no parameters                      |
| No auth or validation    | Methods do not inspect user, tenant, or room policy        |
| No ack tracking          | There is no ack map or ack counter                         |
| No packet packing        | No call to `pack()` or `JSON.stringify()` in `RoomManager` |
| Empty rooms are cleaned  | `leave()` and `leaveAll()` delete empty sets               |
| Members are references   | `Set` stores the exact socket object                       |

---

# **10. Code Review Guide**

When reviewing changes to `room-manager.js`, ask these questions:

| Question                                                           | Why It Matters                                              |
| ------------------------------------------------------------------ | ----------------------------------------------------------- |
| Does the change preserve object-reference membership?              | `EventSocket` joins itself as the stored member             |
| Does sender exclusion still use the exact stored socket reference? | `socket.to(room).emit()` depends on it                      |
| Does `broadcast()` still avoid packet construction?                | Packet creation belongs to `EventSocket` / namespace layers |
| Are empty rooms still deleted?                                     | Prevents empty room accumulation                            |
| Are missing rooms still safe no-ops?                               | Current callers may rely on this                            |
| Are errors still propagated or intentionally handled?              | Current behavior has no `try/catch`                         |
| Does the change introduce async behavior?                          | Existing callers do not await room methods                  |
| Does the change add cross-node assumptions?                        | Base module is local-only                                   |
| Does the change affect Redis adapter inheritance?                  | Redis adapter extends this class                            |
| Does the change affect namespace isolation?                        | `RealtimeIO` creates one manager per namespace              |

---

# **11. Migration Notes for Adapter Authors**

Custom adapters can extend `RoomManager`, but should preserve the base API shape.

## **11.1 Minimal Custom Adapter Skeleton**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

export class CustomRoomAdapter extends RoomManager {
  broadcast(room, message, senderSocket = null) {
    // 1. Preserve local delivery semantics.
    super.broadcast(room, message, senderSocket);

    // 2. Add external relay if needed.
    // Do not mutate base local room state unless intentional.
  }

  close() {
    // Optional adapter cleanup.
  }
}
```

## **11.2 Adapter Rules**

| Rule                                                    | Reason                                          |
| ------------------------------------------------------- | ----------------------------------------------- |
| Call `super.broadcast()` for local delivery             | Preserves base semantics                        |
| Keep `join()` / `leave()` compatible                    | `EventSocket` delegates directly                |
| Keep `broadcast(room, message, senderSocket)` signature | `EventSocket` and namespace code depend on it   |
| Do not claim distributed presence unless implemented    | Redis adapter is broadcast-only                 |
| Validate external payloads before `super.broadcast()`   | Remote payloads should not blindly mutate state |
| Provide `close()` only when resources exist             | Base `RoomManager` has no resources to close    |

---

# **12. Runtime Audit**

`RoomManager` uses only standard JavaScript built-ins.

| Runtime Feature | Used | Notes                              |
| --------------- | ---: | ---------------------------------- |
| `Map`           |    ✅ | Backing room registry              |
| `Set`           |    ✅ | Membership store                   |
| `Array.from()`  |    ✅ | Snapshot methods                   |
| `EventEmitter`  |    ❌ | No event API                       |
| Node `Buffer`   |    ❌ | Not referenced directly            |
| Timers          |    ❌ | No timer lifecycle                 |
| Network sockets |    ❌ | Stored socket objects are external |
| Redis client    |    ❌ | Only adapter layer uses Redis      |
| Browser APIs    |    ❌ | No browser dependency              |

The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

---

# **13. Final Maintenance Summary**

`RoomManager` is intentionally narrow. Its value comes from predictable local behavior:

```txt
room key
  -> Set of socket object references
      -> rawSend(message)
```

Future changes should preserve the separation between layers:

| Layer                 | Owns                                                                            |
| --------------------- | ------------------------------------------------------------------------------- |
| `RoomManager`         | Local membership and raw broadcast                                              |
| `EventSocket`         | JSON event packets, ack callbacks, reserved-event checks, disconnect cleanup    |
| `RealtimeIO`          | Namespace scoping, middleware, plugin dispatch, per-socket direct room creation |
| `RedisClusterAdapter` | Cross-node broadcast relay                                                      |
| `WebSocketConnection` | WebSocket frames, heartbeat, compression, backpressure, close lifecycle         |

The safest long-term direction is to keep `RoomManager` small, synchronous, local, and policy-free. Add validation, metrics, safe broadcast behavior, and distributed relay through wrappers or adapters unless the base API is intentionally being revised. 

Reply: “Begin Chapter 9” to continue.

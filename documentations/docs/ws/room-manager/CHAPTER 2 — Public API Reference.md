# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 2 — Public API Reference**

## *(Production-Grade, Enterprise-Level Documentation)*

# **1. Chapter Summary**

This chapter documents the complete public API of `src/ws/skins/events/room-manager.js`. The module exports one class, `RoomManager`, which stores local room membership in a `Map` and broadcasts raw messages by calling `socket.rawSend(message)` on room members. It has no constructor options, no emitted events, no async methods, and no built-in serialization, validation, authorization, Redis relay, or distributed presence. Source basis: `RoomManager` implementation. 

---

# **2. Module Export Table**

```js
export class RoomManager {
  // ...
}
```

| Export        | Type    | Purpose                                                | Stable?         |
| ------------- | ------- | ------------------------------------------------------ | --------------- |
| `RoomManager` | `class` | Local in-memory room registry and raw broadcast helper | ✅ Public export |

No default export is defined.

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';
```

---

# **3. Configuration / Options Table**

`RoomManager` does not accept constructor options.

| Option | Type | Default | Meaning                          | Notes                               |
| ------ | ---- | ------: | -------------------------------- | ----------------------------------- |
| —      | —    |       — | ❌ Not implemented in this module | The constructor takes no parameters |

---

# **4. Event Table**

`RoomManager` does not extend `EventEmitter` and does not emit events.

| Event | Payload | When it fires                    | Notes               |
| ----- | ------- | -------------------------------- | ------------------- |
| —     | —       | ❌ Not implemented in this module | No event API exists |

> Note
> Room membership changes are silent. Callers that need observability must wrap `join()`, `leave()`, or `broadcast()` themselves, or observe higher-level `EventSocket` / `RealtimeIO` events outside this module.

---

# **5. Class Reference: `RoomManager`**

## **5.1 Signature**

```js
new RoomManager()
```

## **5.2 Constructor Behavior**

The constructor initializes a single public instance field:

```js
this.rooms = new Map(); // room -> Set<EventSocket>
```

| Member                                          | Kind           | Purpose                              | Returns                | Notes                                                                   |
| ----------------------------------------------- | -------------- | ------------------------------------ | ---------------------- | ----------------------------------------------------------------------- |
| `constructor()`                                 | Constructor    | Creates an empty local room registry | `RoomManager` instance | Initializes `this.rooms`                                                |
| `rooms`                                         | Instance field | Stores room membership               | `Map`                  | Keys are room names/values passed by caller; values are `Set` instances |
| `join(room, socket)`                            | Method         | Adds a socket to a room              | `undefined`            | Creates room set if missing                                             |
| `leave(room, socket)`                           | Method         | Removes a socket from one room       | `undefined`            | Deletes the room when empty                                             |
| `leaveAll(socket)`                              | Method         | Removes a socket from every room     | `undefined`            | Iterates all rooms                                                      |
| `has(room, socket)`                             | Method         | Checks room membership               | `boolean`              | Uses object identity for socket comparison                              |
| `size(room)`                                    | Method         | Counts room members                  | `number`               | Missing room returns `0`                                                |
| `members(room)`                                 | Method         | Lists room members                   | `Array`                | Missing room returns `[]`                                               |
| `allRooms()`                                    | Method         | Lists room keys                      | `Array`                | Uses `Array.from(this.rooms.keys())`                                    |
| `broadcast(room, message, senderSocket = null)` | Method         | Sends raw message to room members    | `undefined`            | Calls `socket.rawSend(message)`                                         |

---

# **6. Public API: `constructor()`**

## **Signature**

```js
const rooms = new RoomManager();
```

## **Parameters**

None.

## **Return Value**

Returns a new `RoomManager` instance.

## **State Changes**

Creates:

```js
rooms.rooms instanceof Map; // true
```

Initial state:

```txt
Map(0)
```

## **Side Effects**

Only local object initialization. No sockets are opened, no listeners are registered, and no timers are created.

## **Errors**

The constructor contains no explicit throw path.

## **Runtime Assumptions**

Uses standard JavaScript `Map`.

## **Example**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

console.log(rooms.allRooms()); // []
```

---

# **7. Public Instance Field: `rooms`**

## **Shape**

```js
rooms.rooms: Map<any, Set<any>>
```

The code comment describes the intended shape as:

```js
room -> Set<EventSocket>
```

## **Meaning**

`rooms` is the backing registry for all membership operations.

Example internal state:

```txt
Map {
  "lobby" => Set(socketA, socketB),
  "support" => Set(socketC)
}
```

## **Stability**

| Field         | Publicly reachable? |                               Should application code mutate it directly? |
| ------------- | ------------------: | ------------------------------------------------------------------------: |
| `rooms.rooms` |               ✅ Yes | ⚠️ Avoid direct mutation unless intentionally extending/testing internals |

Because JavaScript does not mark the field private, callers can access it. However, the stable public behavior is expressed through the methods documented below.

> Warning
> Directly mutating `rooms.rooms` can bypass empty-room cleanup and can store objects that do not implement `rawSend()`. Prefer `join()`, `leave()`, `leaveAll()`, and `broadcast()`.

---

# **8. Method: `join(room, socket)`**

## **Signature**

```js
join(room, socket)
```

## **Purpose**

Adds `socket` to the membership set for `room`.

## **Implementation Behavior**

```js
if (!this.rooms.has(room)) this.rooms.set(room, new Set());
this.rooms.get(room).add(socket);
```

## **Parameters**

| Parameter | Type                              | Required? | Meaning                         |
| --------- | --------------------------------- | --------: | ------------------------------- |
| `room`    | Any `Map` key value               |     ✅ Yes | Room identifier                 |
| `socket`  | Any value, intended `EventSocket` |     ✅ Yes | Object to store in the room set |

## **Return Value**

```js
undefined
```

The method does not return `this`.

## **State Changes**

| Condition                  | State Change                                         |
| -------------------------- | ---------------------------------------------------- |
| Room does not exist        | Creates `new Set()` and stores it under `room`       |
| Room exists                | Reuses existing set                                  |
| Socket not already present | Adds socket                                          |
| Socket already present     | No duplicate entry because `Set.add()` is idempotent |

## **Side Effects**

Only mutates `this.rooms`.

## **Events Emitted**

None.

## **Errors**

No explicit errors are thrown by the method. Standard JavaScript runtime errors are still possible if `this.rooms` has been replaced with a non-`Map` value by external mutation.

## **Close Behavior**

None. This method does not close sockets.

## **Cleanup Behavior**

None. Joining does not register cleanup hooks.

## **Example**

```js
const rooms = new RoomManager();

const socket = {
  rawSend(message) {
    console.log(message);
  }
};

rooms.join('lobby', socket);

console.log(rooms.has('lobby', socket)); // true
console.log(rooms.size('lobby'));        // 1
```

## **Gotcha: Object Identity**

Membership is based on the exact object reference:

```js
const socketA = { rawSend() {} };
const socketB = { rawSend() {} };

rooms.join('lobby', socketA);

console.log(rooms.has('lobby', socketA)); // true
console.log(rooms.has('lobby', socketB)); // false
```

---

# **9. Method: `leave(room, socket)`**

## **Signature**

```js
leave(room, socket)
```

## **Purpose**

Removes `socket` from one room and deletes the room if it becomes empty.

## **Implementation Behavior**

```js
if (!this.rooms.has(room)) return;
const set = this.rooms.get(room);
set.delete(socket);
if (set.size === 0) this.rooms.delete(room);
```

## **Parameters**

| Parameter | Type                | Required? | Meaning                    |
| --------- | ------------------- | --------: | -------------------------- |
| `room`    | Any `Map` key value |     ✅ Yes | Room identifier            |
| `socket`  | Any value           |     ✅ Yes | Socket reference to remove |

## **Return Value**

```js
undefined
```

## **State Changes**

| Condition                               | State Change                            |
| --------------------------------------- | --------------------------------------- |
| Room does not exist                     | No-op                                   |
| Room exists and contains socket         | Removes socket                          |
| Room exists and does not contain socket | `Set.delete()` has no membership effect |
| Room set becomes empty                  | Deletes the room key from `this.rooms`  |

## **Side Effects**

Only mutates `this.rooms`.

## **Events Emitted**

None.

## **Errors**

No explicit errors are thrown by the method.

## **Close Behavior**

None. Leaving a room does not disconnect the socket.

## **Cleanup Behavior**

Deletes empty room sets automatically.

## **Example**

```js
rooms.join('lobby', socket);

rooms.leave('lobby', socket);

console.log(rooms.has('lobby', socket)); // false
console.log(rooms.size('lobby'));        // 0
console.log(rooms.allRooms());           // []
```

## **Missing Room Is Safe**

```js
rooms.leave('missing-room', socket); // no-op
```

---

# **10. Method: `leaveAll(socket)`**

## **Signature**

```js
leaveAll(socket)
```

## **Purpose**

Removes `socket` from every room currently tracked by the manager.

## **Implementation Behavior**

```js
for (const [room, set] of this.rooms) {
  if (set.has(socket)) {
    set.delete(socket);
    if (set.size === 0) this.rooms.delete(room);
  }
}
```

## **Parameters**

| Parameter | Type      | Required? | Meaning                                       |
| --------- | --------- | --------: | --------------------------------------------- |
| `socket`  | Any value |     ✅ Yes | Socket reference to remove from all room sets |

## **Return Value**

```js
undefined
```

## **State Changes**

| Condition                   | State Change                    |
| --------------------------- | ------------------------------- |
| Socket exists in one room   | Removed from that room          |
| Socket exists in many rooms | Removed from each matching room |
| A room becomes empty        | Room key is deleted             |
| Socket exists in no rooms   | No-op                           |

## **Side Effects**

Mutates all matching room sets in `this.rooms`.

## **Events Emitted**

None.

## **Errors**

No explicit errors are thrown by the method.

## **Close Behavior**

None. Removing a socket from rooms does not close the socket.

## **Cleanup Behavior**

Deletes every room that becomes empty during removal.

## **Example**

```js
rooms.join('lobby', socket);
rooms.join('support', socket);
rooms.join('support', otherSocket);

rooms.leaveAll(socket);

console.log(rooms.has('lobby', socket));   // false
console.log(rooms.has('support', socket)); // false
console.log(rooms.has('support', otherSocket)); // true
console.log(rooms.allRooms()); // ["support"]
```

## **Operational Use**

Call `leaveAll(socket)` during disconnect cleanup when using `RoomManager` directly.

```js
function onDisconnect(socket) {
  rooms.leaveAll(socket);
}
```

> Note
> Higher-level RawNode WebSocket layers may call room cleanup for their own socket abstractions, but this module itself does not automatically observe disconnects.

---

# **11. Method: `has(room, socket)`**

## **Signature**

```js
has(room, socket)
```

## **Purpose**

Checks whether a room exists and contains the exact socket reference.

## **Implementation Behavior**

```js
const set = this.rooms.get(room);
return !!set && set.has(socket);
```

## **Parameters**

| Parameter | Type                | Required? | Meaning                   |
| --------- | ------------------- | --------: | ------------------------- |
| `room`    | Any `Map` key value |     ✅ Yes | Room identifier           |
| `socket`  | Any value           |     ✅ Yes | Socket reference to check |

## **Return Value**

```js
boolean
```

| Case                                    |  Return |
| --------------------------------------- | ------: |
| Room exists and contains socket         |  `true` |
| Room exists but does not contain socket | `false` |
| Room does not exist                     | `false` |

## **State Changes**

None.

## **Side Effects**

None.

## **Events Emitted**

None.

## **Errors**

No explicit errors are thrown by the method.

## **Example**

```js
rooms.join('lobby', socket);

if (rooms.has('lobby', socket)) {
  console.log('socket is in lobby');
}
```

---

# **12. Method: `size(room)`**

## **Signature**

```js
size(room)
```

## **Purpose**

Returns the number of members currently stored for a room.

## **Implementation Behavior**

```js
const set = this.rooms.get(room);
return set ? set.size : 0;
```

## **Parameters**

| Parameter | Type                | Required? | Meaning         |
| --------- | ------------------- | --------: | --------------- |
| `room`    | Any `Map` key value |     ✅ Yes | Room identifier |

## **Return Value**

```js
number
```

| Case                |     Return |
| ------------------- | ---------: |
| Room exists         | `set.size` |
| Room does not exist |        `0` |

## **State Changes**

None.

## **Side Effects**

None.

## **Events Emitted**

None.

## **Errors**

No explicit errors are thrown by the method.

## **Example**

```js
rooms.join('lobby', alice);
rooms.join('lobby', bob);

console.log(rooms.size('lobby'));   // 2
console.log(rooms.size('missing')); // 0
```

---

# **13. Method: `members(room)`**

## **Signature**

```js
members(room)
```

## **Purpose**

Returns a snapshot array of the current members in a room.

## **Implementation Behavior**

```js
const set = this.rooms.get(room);
return set ? Array.from(set) : [];
```

## **Parameters**

| Parameter | Type                | Required? | Meaning         |
| --------- | ------------------- | --------: | --------------- |
| `room`    | Any `Map` key value |     ✅ Yes | Room identifier |

## **Return Value**

```js
Array
```

| Case                | Return            |
| ------------------- | ----------------- |
| Room exists         | `Array.from(set)` |
| Room does not exist | `[]`              |

## **State Changes**

None.

## **Side Effects**

None.

## **Events Emitted**

None.

## **Errors**

No explicit errors are thrown by the method.

## **Snapshot Semantics**

`members(room)` returns a new array. Mutating the returned array does not mutate the underlying room set.

```js
const list = rooms.members('lobby');

list.length = 0;

console.log(rooms.size('lobby')); // unchanged
```

However, the objects inside the returned array are the same socket object references.

## **Example**

```js
for (const socket of rooms.members('lobby')) {
  console.log(socket.id);
}
```

---

# **14. Method: `allRooms()`**

## **Signature**

```js
allRooms()
```

## **Purpose**

Returns a snapshot array of all currently tracked room keys.

## **Implementation Behavior**

```js
return Array.from(this.rooms.keys());
```

## **Parameters**

None.

## **Return Value**

```js
Array
```

The array contains the current keys in `this.rooms`.

## **State Changes**

None.

## **Side Effects**

None.

## **Events Emitted**

None.

## **Errors**

No explicit errors are thrown by the method.

## **Snapshot Semantics**

The returned array is a new array. Mutating it does not mutate the room registry.

```js
const names = rooms.allRooms();
names.length = 0;

console.log(rooms.allRooms()); // original room list still exists
```

## **Example**

```js
rooms.join('lobby', alice);
rooms.join('support', bob);

console.log(rooms.allRooms()); // ["lobby", "support"]
```

> Note
> Room key order follows JavaScript `Map` key iteration order.

---

# **15. Method: `broadcast(room, message, senderSocket = null)`**

## **Signature**

```js
broadcast(room, message, senderSocket = null)
```

## **Purpose**

Broadcasts a raw message to every socket currently in a room, optionally excluding the sender.

## **Implementation Behavior**

```js
const set = this.rooms.get(room);
if (!set) return;

for (const socket of set) {
  if (senderSocket && socket === senderSocket) continue;
  socket.rawSend(message);
}
```

## **Parameters**

| Parameter      | Type                                     | Required? | Default | Meaning                                          |
| -------------- | ---------------------------------------- | --------: | ------: | ------------------------------------------------ |
| `room`         | Any `Map` key value                      |     ✅ Yes |       — | Room identifier                                  |
| `message`      | Any value accepted by member `rawSend()` |     ✅ Yes |       — | Raw message forwarded unchanged by `RoomManager` |
| `senderSocket` | Any value                                |        No |  `null` | Exact socket reference to exclude                |

## **Return Value**

```js
undefined
```

## **Wire Packet Shape**

`RoomManager` does not create or validate wire packets.

The caller supplies the final message:

```js
const msg = JSON.stringify(['chat:message', { text: 'hello' }]);
rooms.broadcast('lobby', msg);
```

The module forwards that exact `message` value to:

```js
socket.rawSend(message);
```

## **State Changes**

None. Broadcasting does not add, remove, or modify memberships.

## **Side Effects**

Calls `rawSend(message)` on zero or more sockets.

## **Events Emitted**

None by `RoomManager`.

> Note
> Any events, buffering, acknowledgements, frame writes, or backpressure behavior caused by `rawSend()` belong to the socket object being called, not to `RoomManager`.

## **Errors**

`broadcast()` has no internal `try/catch`.

Possible runtime failures include:

| Failure                                       | Why it can happen                                                |
| --------------------------------------------- | ---------------------------------------------------------------- |
| `TypeError: socket.rawSend is not a function` | A room member does not provide `rawSend()`                       |
| Error thrown by `socket.rawSend(message)`     | The socket implementation throws                                 |
| Runtime errors from external mutation         | `this.rooms` or room sets were replaced with incompatible values |

## **Close Behavior**

None directly. `RoomManager` does not close sockets.

If a socket’s own `rawSend()` implementation closes under backpressure or error conditions, that behavior is outside this module.

## **Cleanup Behavior**

None. Broadcast does not remove closed sockets automatically.

## **Missing Room Behavior**

Missing room is a no-op.

```js
rooms.broadcast('missing', 'hello'); // no-op
```

## **Example: Broadcast to Everyone in a Room**

```js
const rooms = new RoomManager();

const alice = {
  rawSend(message) {
    console.log('alice:', message);
  }
};

const bob = {
  rawSend(message) {
    console.log('bob:', message);
  }
};

rooms.join('lobby', alice);
rooms.join('lobby', bob);

rooms.broadcast('lobby', JSON.stringify(['chat', { text: 'hello' }]));
```

Output:

```txt
alice: ["chat",{"text":"hello"}]
bob: ["chat",{"text":"hello"}]
```

## **Example: Broadcast to Everyone Except Sender**

```js
rooms.broadcast(
  'lobby',
  JSON.stringify(['chat', { text: 'sent by alice' }]),
  alice
);
```

Only sockets other than `alice` receive the message.

## **Sender Exclusion Rule**

Sender exclusion uses object identity:

```js
if (senderSocket && socket === senderSocket) continue;
```

This means:

```js
rooms.broadcast('lobby', msg, alice);
```

skips only the exact `alice` object reference stored in the set.

---

# **16. API Behavior Matrix**

| API                                      | Creates room? | Deletes empty room? | Reads state? | Writes state? | Calls socket? |
| ---------------------------------------- | ------------: | ------------------: | -----------: | ------------: | ------------: |
| `constructor()`                          |             — |                   — |           No |         ✅ Yes |            No |
| `join(room, socket)`                     |         ✅ Yes |                  No |        ✅ Yes |         ✅ Yes |            No |
| `leave(room, socket)`                    |            No |               ✅ Yes |        ✅ Yes |         ✅ Yes |            No |
| `leaveAll(socket)`                       |            No |               ✅ Yes |        ✅ Yes |         ✅ Yes |            No |
| `has(room, socket)`                      |            No |                  No |        ✅ Yes |            No |            No |
| `size(room)`                             |            No |                  No |        ✅ Yes |            No |            No |
| `members(room)`                          |            No |                  No |        ✅ Yes |            No |            No |
| `allRooms()`                             |            No |                  No |        ✅ Yes |            No |            No |
| `broadcast(room, message, senderSocket)` |            No |                  No |        ✅ Yes |            No |         ✅ Yes |

---

# **17. Public API vs Internal / Non-Stable Machinery**

## **Public API**

These are the intended module-level public APIs:

```js
RoomManager
RoomManager.prototype.join
RoomManager.prototype.leave
RoomManager.prototype.leaveAll
RoomManager.prototype.has
RoomManager.prototype.size
RoomManager.prototype.members
RoomManager.prototype.allRooms
RoomManager.prototype.broadcast
```

## **Publicly Reachable Internal State**

```js
roomManager.rooms
```

This field is public in JavaScript, but it is the backing store. Treat direct mutation as an advanced testing or extension technique, not the normal application API.

## **Not Implemented in This Module**

| Feature                          | Status                             |
| -------------------------------- | ---------------------------------- |
| Ack callback tracking            | ❌ Not implemented                  |
| JSON packet packing              | ❌ Not implemented                  |
| JSON packet unpacking            | ❌ Not implemented                  |
| WebSocket frame creation         | ❌ Not implemented                  |
| Backpressure buffer              | ❌ Not implemented in `RoomManager` |
| Middleware                       | ❌ Not implemented                  |
| Authorization                    | ❌ Not implemented                  |
| Namespace lookup                 | ❌ Not implemented                  |
| Redis Pub/Sub relay              | ❌ Not implemented in this module   |
| Distributed presence             | ❌ Not implemented                  |
| Direct cross-node socket routing | ❌ Not implemented                  |
| Automatic stale socket pruning   | ❌ Not implemented                  |
| Timers/listeners                 | ❌ Not implemented                  |

---

# **18. Type-Oriented Reference**

The source is JavaScript, not TypeScript. The following type sketch reflects the actual behavior:

```ts
type RoomKey = any;

type RoomSocket = {
  rawSend(message: any): any;
};

class RoomManager {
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
> The implementation does not enforce `RoomSocket` shape at join time. The `rawSend()` requirement appears only when `broadcast()` calls each stored socket.

---

# **19. Complete Copy/Paste Example**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

function createSocket(id) {
  return {
    id,
    sent: [],
    rawSend(message) {
      this.sent.push(message);
    }
  };
}

const alice = createSocket('alice');
const bob = createSocket('bob');
const carol = createSocket('carol');

rooms.join('lobby', alice);
rooms.join('lobby', bob);
rooms.join('support', carol);

rooms.broadcast('lobby', JSON.stringify(['notice', { text: 'hello lobby' }]));

console.log(alice.sent.length); // 1
console.log(bob.sent.length);   // 1
console.log(carol.sent.length); // 0

rooms.broadcast(
  'lobby',
  JSON.stringify(['notice', { text: 'alice sent this' }]),
  alice
);

console.log(alice.sent.length); // 1
console.log(bob.sent.length);   // 2

rooms.leave('lobby', bob);
console.log(rooms.size('lobby')); // 1

rooms.leaveAll(alice);
console.log(rooms.allRooms()); // ["support"]
```

---

# **20. Chapter Summary**

`RoomManager` exposes a compact synchronous API for local room membership: `join()`, `leave()`, `leaveAll()`, `has()`, `size()`, `members()`, `allRooms()`, and `broadcast()`. Its only durable state is `this.rooms`, a `Map` from room identifiers to `Set` instances. Broadcasting is raw and direct: the manager looks up the room, skips `senderSocket` by object identity when provided, and calls `socket.rawSend(message)` for each remaining member. It does not serialize packets, emit events, manage backpressure, authorize joins, clean up closed sockets automatically, or coordinate across processes. 

Reply: “Begin Chapter 3” to continue.

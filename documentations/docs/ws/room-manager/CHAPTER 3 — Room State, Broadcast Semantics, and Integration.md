# **RawNode WebSocket — src/ws/skins/events/room-manager.js Documentation**

## **CHAPTER 3 — Room State, Broadcast Semantics, and Integration**

## *(Production-Grade, Enterprise-Level Documentation)*

# **1. Chapter Summary**

This chapter explains how `RoomManager` stores room state, how broadcasts are delivered, how sender exclusion works, and how the module integrates with `EventSocket`, `RealtimeIO` namespaces, and the Redis-backed adapter. The key rule is simple: `RoomManager` is a local `Map<room, Set<socket>>` registry, and broadcast delivery is a synchronous loop over local room members that calls `socket.rawSend(message)` without serialization, validation, retry, acknowledgement tracking, or distributed presence. 

---

# **2. State Model**

`RoomManager` owns one state field:

```js
this.rooms = new Map(); // room -> Set<EventSocket>
```

The intended shape is:

```txt
Map<room, Set<EventSocket>>
```

Example runtime state:

```txt
RoomManager.rooms
│
├── "lobby"
│     ├── socketA
│     └── socketB
│
├── "support"
│     └── socketC
│
└── "game:42"
      ├── socketA
      └── socketD
```

| State Element | Actual Type                       | Meaning                         | Created By           | Removed By                          |
| ------------- | --------------------------------- | ------------------------------- | -------------------- | ----------------------------------- |
| `rooms`       | `Map`                             | Registry of all local rooms     | `constructor()`      | Not replaced by module code         |
| Room key      | Any `Map` key                     | Caller-provided room identifier | `join(room, socket)` | `leave()` / `leaveAll()` when empty |
| Room value    | `Set`                             | Set of socket object references | `join()`             | Deleted when `set.size === 0`       |
| Socket member | Any value, intended `EventSocket` | Member stored in a room         | `join()`             | `leave()` / `leaveAll()`            |

> Note
> The implementation does not enforce that `room` is a string. It uses the value directly as a `Map` key. Higher-level code commonly passes string room names, but this module does not validate or normalize them.

---

# **3. Room Key Semantics**

Because `RoomManager` uses JavaScript `Map`, room identity follows `Map` key semantics.

```js
rooms.join('lobby', socket);
rooms.join('lobby', socket);
```

Both calls target the same string key.

But object keys are reference-based:

```js
const roomA = { name: 'lobby' };
const roomB = { name: 'lobby' };

rooms.join(roomA, socket);

console.log(rooms.has(roomA, socket)); // true
console.log(rooms.has(roomB, socket)); // false
```

## **Recommended Room Key Practice**

Use stable string room names:

```js
rooms.join('tenant:acme:lobby', socket);
rooms.join(`user:${socket.id}`, socket);
rooms.join(`game:${gameId}`, socket);
```

Avoid object room keys in application code unless you intentionally want reference-based identity.

---

# **4. Socket Membership Semantics**

Sockets are stored in a `Set`, so membership is also reference-based.

```js
const socketA = { rawSend() {} };
const socketB = { rawSend() {} };

rooms.join('lobby', socketA);

console.log(rooms.has('lobby', socketA)); // true
console.log(rooms.has('lobby', socketB)); // false
```

Joining the same socket twice does not duplicate it:

```js
rooms.join('lobby', socketA);
rooms.join('lobby', socketA);

console.log(rooms.size('lobby')); // 1
```

This behavior comes from `Set.add(socket)`, not from extra duplicate-checking logic inside `RoomManager`.

---

# **5. Join Flow**

## **Implementation**

```js
join(room, socket) {
  if (!this.rooms.has(room)) this.rooms.set(room, new Set());
  this.rooms.get(room).add(socket);
}
```

## **Flow**

```txt
join(room, socket)
│
├─ Does room exist?
│    │
│    ├─ No
│    │   └─ Create new Set and store it under room
│    │
│    └─ Yes
│        └─ Reuse existing Set
│
└─ Add socket to Set
```

## **State Transition**

Before:

```txt
rooms = Map {}
```

Call:

```js
rooms.join('lobby', alice);
```

After:

```txt
rooms = Map {
  "lobby" => Set(alice)
}
```

Call again:

```js
rooms.join('lobby', bob);
```

After:

```txt
rooms = Map {
  "lobby" => Set(alice, bob)
}
```

---

# **6. Leave Flow**

## **Implementation**

```js
leave(room, socket) {
  if (!this.rooms.has(room)) return;
  const set = this.rooms.get(room);
  set.delete(socket);
  if (set.size === 0) this.rooms.delete(room);
}
```

## **Flow**

```txt
leave(room, socket)
│
├─ Does room exist?
│    │
│    ├─ No
│    │   └─ Return immediately
│    │
│    └─ Yes
│        └─ Delete socket from room Set
│
└─ If Set is empty, delete room key
```

## **Empty Room Cleanup**

`RoomManager` deletes empty rooms immediately after `leave()` removes the last member.

```js
rooms.join('lobby', alice);

rooms.leave('lobby', alice);

console.log(rooms.size('lobby')); // 0
console.log(rooms.allRooms());    // []
```

> Note
> This cleanup only happens when `leave()` or `leaveAll()` is called. If application code directly mutates `roomManager.rooms`, it can bypass the module’s cleanup behavior.

---

# **7. Leave-All Flow**

## **Implementation**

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

## **Flow**

```txt
leaveAll(socket)
│
├─ Iterate every [room, set]
│
├─ If set contains socket
│    ├─ Delete socket from set
│    └─ If set is empty, delete room
│
└─ Return undefined
```

## **Typical Disconnect Cleanup**

When using `RoomManager` directly, call `leaveAll(socket)` during socket disconnect cleanup:

```js
function cleanupSocket(socket) {
  rooms.leaveAll(socket);
}
```

`EventSocket` does this through its connection close listener:

```js
this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});
```

That means higher-level event sockets are removed from rooms when their core connection closes, assuming the `EventSocket` wiring is used. 

---

# **8. Membership Inspection**

`RoomManager` provides three inspection methods and one room-listing method.

| Method              | Missing Room Behavior | Return Shape | Snapshot?              |
| ------------------- | --------------------- | ------------ | ---------------------- |
| `has(room, socket)` | `false`               | `boolean`    | No array created       |
| `size(room)`        | `0`                   | `number`     | Reads current set size |
| `members(room)`     | `[]`                  | `Array`      | ✅ Returns new array    |
| `allRooms()`        | `[]` when no rooms    | `Array`      | ✅ Returns new array    |

## **Membership Check**

```js
if (rooms.has('lobby', socket)) {
  // socket is currently in lobby
}
```

## **Member Count**

```js
const count = rooms.size('lobby');
```

## **Member Snapshot**

```js
const members = rooms.members('lobby');
```

The returned array is a snapshot of the set at the time of the call:

```js
const list = rooms.members('lobby');

list.length = 0;

console.log(rooms.size('lobby')); // unchanged
```

The socket objects inside the array are still the same object references.

## **Room Name Snapshot**

```js
const names = rooms.allRooms();
```

Mutating `names` does not mutate the underlying `Map`.

---

# **9. Broadcast Semantics**

## **Implementation**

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

## **Broadcast Flow**

```txt
broadcast(room, message, senderSocket = null)
│
├─ Look up room Set
│
├─ If room does not exist
│    └─ Return undefined
│
└─ For each socket in Set
     │
     ├─ If senderSocket is truthy and socket === senderSocket
     │    └─ Skip sender
     │
     └─ Otherwise
          └─ socket.rawSend(message)
```

## **Delivery Contract**

| Behavior                                      |            Confirmed |
| --------------------------------------------- | -------------------: |
| Looks up local room only                      |                    ✅ |
| Missing room is a no-op                       |                    ✅ |
| Iterates current room `Set`                   |                    ✅ |
| Optionally excludes sender by object identity |                    ✅ |
| Calls `rawSend(message)`                      |                    ✅ |
| Passes `message` unchanged                    |                    ✅ |
| Returns `undefined`                           |                    ✅ |
| Catches `rawSend()` errors                    |                    ❌ |
| Serializes JSON packets                       |                    ❌ |
| Tracks acknowledgements                       |                    ❌ |
| Retries failed sends                          |                    ❌ |
| Removes failed sockets                        |                    ❌ |
| Publishes to Redis                            | ❌ Not in this module |

---

# **10. Raw Message Forwarding**

`RoomManager.broadcast()` does not know what the message represents.

It can be:

```js
'hello'
```

```js
JSON.stringify(['chat', { text: 'hello' }])
```

```js
Buffer.from('binary payload')
```

or any value accepted by the stored socket’s `rawSend()` method.

The event layer normally sends JSON event envelopes shaped like:

```js
[event, data]
```

For example, `EventSocket.to(room).emit(event, data)` creates this packet:

```js
const msg = JSON.stringify([event, data]);
this.rooms.broadcast(room, msg, this);
```

That packet creation happens in `EventSocket`, not in `RoomManager`. 

---

# **11. Sender Exclusion Semantics**

The optional third argument controls sender exclusion:

```js
rooms.broadcast(room, message, senderSocket);
```

The sender is skipped only when both are true:

```js
senderSocket
socket === senderSocket
```

## **Sender Exclusion Example**

```js
const rooms = new RoomManager();

const alice = {
  id: 'alice',
  rawSend(msg) {
    console.log('alice received:', msg);
  }
};

const bob = {
  id: 'bob',
  rawSend(msg) {
    console.log('bob received:', msg);
  }
};

rooms.join('lobby', alice);
rooms.join('lobby', bob);

rooms.broadcast('lobby', 'hello from alice', alice);
```

Output:

```txt
bob received: hello from alice
```

`alice` is skipped because the stored room member is the exact same object reference as `senderSocket`.

## **Important Edge Case**

Because the check is `if (senderSocket && socket === senderSocket)`, a falsy sender value does not exclude anything.

```js
rooms.broadcast('lobby', message, null);      // excludes nobody
rooms.broadcast('lobby', message, undefined); // excludes nobody
rooms.broadcast('lobby', message, false);     // excludes nobody
```

In normal usage, `senderSocket` is an object and therefore truthy.

---

# **12. Broadcast Does Not Snapshot Members**

`broadcast()` iterates the room’s `Set` directly:

```js
for (const socket of set) {
  // ...
}
```

It does not call:

```js
Array.from(set)
```

before broadcasting.

This means `RoomManager` does not provide snapshot isolation during broadcast. If application code or `rawSend()` side effects mutate the same room while broadcasting, JavaScript `Set` iteration behavior applies. The module does not normalize, lock, clone, or retry the broadcast list.

> Tip
> If an application needs stable snapshot delivery, create the snapshot outside the module or subclass/wrap `broadcast()` intentionally.

Example wrapper:

```js
function broadcastSnapshot(rooms, room, message, senderSocket = null) {
  for (const socket of rooms.members(room)) {
    if (senderSocket && socket === senderSocket) continue;
    socket.rawSend(message);
  }
}
```

---

# **13. Broadcast Error Behavior**

`RoomManager.broadcast()` does not wrap `socket.rawSend(message)` in `try/catch`.

```js
socket.rawSend(message);
```

Therefore, if a socket throws, the exception propagates to the caller and later sockets in the room may not receive the message.

## **Example**

```js
const broken = {
  rawSend() {
    throw new Error('send failed');
  }
};

const healthy = {
  rawSend(message) {
    console.log('received:', message);
  }
};

rooms.join('lobby', broken);
rooms.join('lobby', healthy);

rooms.broadcast('lobby', 'hello'); // throws before healthy receives, depending on iteration order
```

## **Safe Wrapper Pattern**

```js
function safeBroadcast(rooms, room, message, senderSocket = null) {
  for (const socket of rooms.members(room)) {
    if (senderSocket && socket === senderSocket) continue;

    try {
      socket.rawSend(message);
    } catch (err) {
      // application-specific logging or cleanup
      rooms.leave(room, socket);
    }
  }
}
```

> Warning
> This wrapper changes behavior. The built-in `broadcast()` does not catch, log, remove, or retry failed sends.

---

# **14. Integration with `EventSocket`**

`RoomManager` is designed to be used behind `EventSocket` room APIs.

## **Join / Leave Delegation**

`EventSocket` delegates directly:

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

The `EventSocket` instance itself is the stored room member. 

## **Room Broadcast Delegation**

`EventSocket.to(room).emit(event, data)` constructs a JSON packet and broadcasts it while excluding the sender:

```js
to(room) {
  return {
    emit: (event, data) => {
      const msg = JSON.stringify([event, data]);
      this.rooms.broadcast(room, msg, this);
    }
  };
}
```

This produces the wire packet:

```js
[event, data]
```

It does not include an acknowledgement ID in the room-broadcast path shown above. 

## **Raw Send Dependency**

`RoomManager.broadcast()` requires each member to support:

```js
socket.rawSend(message)
```

`EventSocket.rawSend(message)` normalizes non-string and non-`Buffer` messages to JSON, calls the underlying core connection’s `send()`, and buffers when the core connection reports backpressure. That buffering behavior belongs to `EventSocket`, not `RoomManager`. 

---

# **15. Integration with `RealtimeIO` Namespaces**

`RealtimeIO` uses `RoomManager` inside namespace facades.

The namespace constructor creates:

```js
this.rooms = new RoomManager();
this.sockets = new Map(); // socket.id -> EventSocket
```

This means each namespace gets its own independent room registry. A room named `"lobby"` in namespace `"/"` is not the same local room as `"lobby"` in namespace `"/chat"` unless the surrounding application intentionally shares adapters. 

## **Namespace Room Broadcast**

The namespace `to(room)` helper creates a JSON event packet and broadcasts to the namespace’s room manager:

```js
to(room) {
  return {
    emit: (event, data) => {
      const msg = JSON.stringify([event, data]);
      this.rooms.broadcast(room, msg, null);
    }
  };
}
```

Because `senderSocket` is `null`, namespace-level broadcasts exclude nobody. 

## **Default Namespace Shortcut**

`RealtimeIO.to(room)` delegates to the default namespace:

```js
to(room) {
  return this.of('/').to(room);
}
```

So this:

```js
io.to('lobby').emit('notice', { text: 'hello' });
```

routes through the default namespace room manager. 

---

# **16. Integration with Per-Socket Direct Rooms**

During socket creation, `RealtimeIO` attempts to join each socket to a room named after its own socket ID:

```js
try { socket.join(socket.id); } catch (_) {}
```

This is described in the source comment as a per-socket direct room for direct routing. The actual room membership is still managed by `RoomManager.join(socket.id, socket)`. 

```txt
Namespace rooms
│
├── "<socket.id>" -> Set(socket)
├── "lobby"       -> Set(socketA, socketB)
└── "support"     -> Set(socketC)
```

> Note
> `RoomManager` itself does not treat direct rooms specially. A direct room is just another room key.

---

# **17. Integration with Redis Adapter**

`RedisClusterAdapter` extends `RoomManager`:

```js
export class RedisClusterAdapter extends RoomManager {
  // ...
}
```

It overrides `broadcast(room, data, senderSocket = null)` to:

1. Broadcast locally by calling `super.broadcast(room, data, senderSocket)`.
2. Publish a cluster relay packet to Redis when its subscriber connection is ready.

The base `RoomManager` remains local-only; Redis relay is implemented only in the adapter. 

## **Base Local Broadcast**

```js
super.broadcast(room, data, senderSocket);
```

This means the same local delivery semantics apply first:

| Behavior                      | Inherited from `RoomManager` |
| ----------------------------- | ---------------------------: |
| Local room lookup             |                            ✅ |
| Sender exclusion              |                            ✅ |
| `socket.rawSend(data)`        |                            ✅ |
| No local distributed presence |                            ✅ |

## **Remote Relay Broadcast**

When Redis payloads arrive on another node, the adapter validates namespace and sender fields, then calls:

```js
super.broadcast(room, data, null);
```

Remote broadcasts do not exclude a local sender because the sender is on another node or unknown to the local room set. 

> Warning
> Distributed room presence is not implemented by `RoomManager`, and the Redis adapter source explicitly describes itself as broadcast-only.

---

# **18. Local-Only Behavior**

`RoomManager` does not know about processes, workers, namespaces, Redis channels, or network topology.

Local-only means:

```txt
Process A RoomManager
  "lobby" -> Set(socketA, socketB)

Process B RoomManager
  "lobby" -> Set(socketC)
```

A base `RoomManager.broadcast('lobby', msg)` in Process A reaches only `socketA` and `socketB`.

It does not reach `socketC`.

To relay across nodes, use a higher-level adapter that extends or wraps `RoomManager`, such as the Redis-backed adapter.

---

# **19. What `RoomManager` Does Not Inspect**

`RoomManager` does not inspect:

| Item                     | Inspected? | Consequence                            |
| ------------------------ | ---------: | -------------------------------------- |
| Event name               |          ❌ | Reserved events are not blocked here   |
| Payload shape            |          ❌ | Invalid event data is still forwarded  |
| JSON validity            |          ❌ | Non-JSON strings can be forwarded      |
| Ack ID                   |          ❌ | Acks are not tracked or generated here |
| Socket open/closed state |          ❌ | Delegated to `rawSend()`               |
| Backpressure state       |          ❌ | Delegated to `rawSend()`               |
| Namespace                |          ❌ | Namespace scoping is external          |
| Origin/auth metadata     |          ❌ | Authorization is external              |
| Redis server ID          |          ❌ | Loop protection is external            |
| Peer/session metadata    |          ❌ | WebRTC signaling is external           |

This is intentional for a small local adapter: the caller prepares the message and owns protocol policy.

---

# **20. End-to-End Room Broadcast Flow**

A typical event-layer room broadcast through `EventSocket` looks like this:

```txt
Application handler
│
│  socket.to("lobby").emit("chat", { text: "hello" })
▼
EventSocket.to(room).emit(event, data)
│
│  JSON.stringify([event, data])
▼
RoomManager.broadcast(room, msg, senderSocket)
│
│  for each socket in room Set:
│    - skip senderSocket
│    - call socket.rawSend(msg)
▼
EventSocket.rawSend(message)
│
│  conn.send(message)
│  or enqueue on backpressure
▼
WebSocketConnection.send(...)
│
│  writes WebSocket frame
▼
Client receives event packet
```

`RoomManager` owns only the middle section:

```txt
RoomManager.broadcast(room, msg, senderSocket)
```

It does not own the packet format before it or WebSocket frame writing after it.

---

# **21. Copy/Paste Integration Example**

```js
import { RoomManager } from './src/ws/skins/events/room-manager.js';

const rooms = new RoomManager();

function createEventSocketLike(id) {
  return {
    id,
    sent: [],

    rawSend(message) {
      this.sent.push(message);
      return true;
    }
  };
}

const alice = createEventSocketLike('alice');
const bob = createEventSocketLike('bob');
const carol = createEventSocketLike('carol');

rooms.join('lobby', alice);
rooms.join('lobby', bob);
rooms.join('support', carol);

const msg = JSON.stringify(['chat', { text: 'hello lobby' }]);

rooms.broadcast('lobby', msg, alice);

console.log(alice.sent); // []
console.log(bob.sent);   // ['["chat",{"text":"hello lobby"}]']
console.log(carol.sent); // []
```

This demonstrates:

| Behavior                                    | Result |
| ------------------------------------------- | ------ |
| `alice` joined `lobby`                      | ✅      |
| `bob` joined `lobby`                        | ✅      |
| `carol` joined `support`                    | ✅      |
| Broadcast targets `lobby` only              | ✅      |
| Sender exclusion skips `alice`              | ✅      |
| `bob.rawSend(msg)` receives raw JSON string | ✅      |
| `support` room is unaffected                | ✅      |

---

# **22. State Integrity Guidelines**

## **Do Use the Public Methods**

```js
rooms.join(room, socket);
rooms.leave(room, socket);
rooms.leaveAll(socket);
rooms.broadcast(room, message, senderSocket);
```

## **Avoid Direct Backing-Map Mutation**

Avoid:

```js
rooms.rooms.set('lobby', []);
```

This breaks the expectation that each value is a `Set`.

Avoid:

```js
rooms.rooms.get('lobby').add({ id: 'not-a-socket' });
```

This can break broadcasts when `rawSend()` is missing.

## **Prefer Cleanup on Disconnect**

```js
socket.on('disconnect', () => {
  rooms.leaveAll(socket);
});
```

Higher-level `EventSocket` already wires room cleanup on core connection close, but direct users of `RoomManager` must handle their own cleanup.

---

# **23. Behavior Checklist**

| Question                                               | Answer                    |
| ------------------------------------------------------ | ------------------------- |
| Does `join()` create rooms?                            | ✅ Yes                     |
| Does `join()` return `this`?                           | ❌ No                      |
| Does `leave()` delete empty rooms?                     | ✅ Yes                     |
| Does `leaveAll()` delete empty rooms?                  | ✅ Yes                     |
| Does `members()` expose the live `Set`?                | ❌ No, it returns an array |
| Does `allRooms()` expose the live `Map` keys iterator? | ❌ No, it returns an array |
| Does `broadcast()` create rooms?                       | ❌ No                      |
| Does `broadcast()` serialize packets?                  | ❌ No                      |
| Does `broadcast()` catch send failures?                | ❌ No                      |
| Does `broadcast()` exclude the sender by ID string?    | ❌ No, by object identity  |
| Does this module implement Redis relay?                | ❌ No                      |
| Does this module implement distributed presence?       | ❌ No                      |

---

# **24. Chapter Summary**

`RoomManager` stores rooms as a local `Map` from room keys to `Set` instances. Joining creates a set when needed and adds the socket by object reference. Leaving removes that reference and deletes empty rooms. Broadcast delivery is synchronous and raw: the module looks up the room, optionally skips the exact `senderSocket`, and calls `socket.rawSend(message)` for each remaining member. All higher-level behavior—JSON event envelopes, acknowledgements, reserved events, namespace scoping, backpressure buffering, Redis relay, and disconnect cleanup—is implemented outside this module by `EventSocket`, `RealtimeIO`, or adapter layers. 

Reply: “Begin Chapter 4” to continue.

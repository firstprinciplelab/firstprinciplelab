# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 5 — Room Semantics and Local Presence**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Summary**

`RedisClusterAdapter` inherits all room membership behavior from `RoomManager`. That means room membership is stored in a local in-memory `Map`, not in Redis. Redis is used only for Pub/Sub relay of room broadcasts after local delivery. The source comment explicitly states that this adapter is **broadcast-only** and does **not** implement distributed room presence. 

---

## **2. Core Room Model**

The inherited `RoomManager` constructor initializes:

```js
this.rooms = new Map(); // room -> Set<EventSocket>
```

That map is the only room membership store used by `RedisClusterAdapter`.

```txt
RedisClusterAdapter
 └─ extends RoomManager
    └─ rooms: Map<room, Set<socket>>
```

### **Local Room Shape**

| Layer              | Structure                                  |
| ------------------ | ------------------------------------------ |
| adapter instance   | `this.rooms`                               |
| room registry      | `Map`                                      |
| room key           | usually a string                           |
| room members       | `Set`                                      |
| room member object | socket-like object with `rawSend(message)` |

`RedisClusterAdapter` does not override `join()`, `leave()`, `leaveAll()`, `has()`, `size()`, `members()`, or `allRooms()`. Those methods remain exactly the inherited local `RoomManager` behavior. 

---

## **3. Local Presence vs Distributed Presence**

### **Confirmed Behavior**

| Question                                              | Answer                       |
| ----------------------------------------------------- | ---------------------------- |
| Does `join(room, socket)` write to Redis?             | No                           |
| Does `leave(room, socket)` publish a leave event?     | No                           |
| Does `members(room)` query remote nodes?              | No                           |
| Does `size(room)` include sockets on other processes? | No                           |
| Does `allRooms()` include rooms from other servers?   | No                           |
| Does Redis store room membership?                     | No                           |
| Does Redis relay room messages?                       | Yes, after `_ready === true` |

> Warning
> In a cluster, `size(room)` means **local socket count on this adapter instance**, not total room size across every server process.

---

## **4. Local Presence Diagram**

```txt
Process A
┌─────────────────────────────────────┐
│ RedisClusterAdapter                 │
│ rooms Map                           │
│                                     │
│ "lobby" ── Set(socketA, socketB)    │
│ "chat"  ── Set(socketC)             │
└─────────────────────────────────────┘

Process B
┌─────────────────────────────────────┐
│ RedisClusterAdapter                 │
│ rooms Map                           │
│                                     │
│ "lobby" ── Set(socketD)             │
│ "admin" ── Set(socketE, socketF)    │
└─────────────────────────────────────┘

Redis Pub/Sub
┌─────────────────────────────────────┐
│ channel: rawnode:ws:rooms           │
│ carries broadcasts only             │
│ does not store room membership      │
└─────────────────────────────────────┘
```

In this example:

```js
adapterA.size('lobby'); // 2
adapterB.size('lobby'); // 1
```

There is no method in this module that returns `3`.

---

## **5. Inherited Membership API**

Because `RedisClusterAdapter` extends `RoomManager`, it inherits the following local room API.

| Method                                   | Scope                                                  |       Mutates `rooms`? |                           Redis Used? | Return      |
| ---------------------------------------- | ------------------------------------------------------ | ---------------------: | ------------------------------------: | ----------- |
| `join(room, socket)`                     | Local                                                  |                    Yes |                                    No | `undefined` |
| `leave(room, socket)`                    | Local                                                  |                    Yes |                                    No | `undefined` |
| `leaveAll(socket)`                       | Local                                                  |                    Yes |                                    No | `undefined` |
| `has(room, socket)`                      | Local                                                  |                     No |                                    No | `boolean`   |
| `size(room)`                             | Local                                                  |                     No |                                    No | `number`    |
| `members(room)`                          | Local                                                  |                     No |                                    No | `Array`     |
| `allRooms()`                             | Local                                                  |                     No |                                    No | `Array`     |
| `broadcast(room, message, senderSocket)` | Local in base class; local + Redis in adapter override | No membership mutation | Adapter override publishes when ready | `undefined` |

---

## **6. `join(room, socket)`**

### **Signature**

```js
join(room, socket)
```

### **Source Behavior**

```js
if (!this.rooms.has(room)) this.rooms.set(room, new Set());
this.rooms.get(room).add(socket);
```

### **Meaning**

Adds `socket` to the local room set. If the room does not exist locally, it is created.

### **State Change**

| Before                 | After                               |
| ---------------------- | ----------------------------------- |
| room missing           | room exists with `socket` as member |
| room exists            | `socket` is added to its `Set`      |
| socket already present | `Set` naturally keeps one copy      |

### **Redis Behavior**

None.

`join()` does not publish, subscribe, write Redis keys, or notify other nodes.

### **Example**

```js
const rooms = new RedisClusterAdapter();

const socket = {
  rawSend(message) {
    console.log('received:', message);
  }
};

rooms.join('lobby', socket);
```

---

## **7. `leave(room, socket)`**

### **Signature**

```js
leave(room, socket)
```

### **Source Behavior**

```js
if (!this.rooms.has(room)) return;

const set = this.rooms.get(room);
set.delete(socket);

if (set.size === 0) this.rooms.delete(room);
```

### **Meaning**

Removes `socket` from one local room. If that removal leaves the room empty, the room key is deleted from the local `Map`.

### **State Change**

| Case                                    | Result               |
| --------------------------------------- | -------------------- |
| room does not exist locally             | no-op                |
| room exists and contains socket         | socket removed       |
| room exists and becomes empty           | room key deleted     |
| room exists but does not contain socket | no membership change |

### **Redis Behavior**

None.

There is no Redis leave notification and no remote cleanup.

### **Example**

```js
rooms.leave('lobby', socket);
```

---

## **8. `leaveAll(socket)`**

### **Signature**

```js
leaveAll(socket)
```

### **Source Behavior**

`leaveAll()` iterates over all local rooms, removes the socket from any set containing it, and deletes empty rooms. 

### **Meaning**

Removes a socket from every local room known to this adapter instance.

### **State Change**

| Before                          | After                        |
| ------------------------------- | ---------------------------- |
| socket in one room              | removed from that room       |
| socket in many rooms            | removed from all local rooms |
| any affected room becomes empty | room key deleted             |
| socket in no rooms              | no-op                        |

### **Redis Behavior**

None.

### **Integration with `EventSocket`**

`EventSocket` calls `leaveAll()` when its underlying connection closes:

```js
this.conn.on('close', (code, reason) => {
  try { this.leaveAll(); } catch (_) {}
  super.emit('disconnect', code, reason);
});
```

That cleanup is local to the room manager assigned to the socket. 

### **Example**

```js
rooms.leaveAll(socket);
```

---

## **9. `has(room, socket)`**

### **Signature**

```js
has(room, socket)
```

### **Source Behavior**

```js
const set = this.rooms.get(room);
return !!set && set.has(socket);
```

### **Meaning**

Checks whether the given socket is a member of the room on this adapter instance.

### **Return Value**

```js
boolean
```

### **Redis Behavior**

None.

### **Example**

```js
if (rooms.has('lobby', socket)) {
  console.log('socket is locally in lobby');
}
```

---

## **10. `size(room)`**

### **Signature**

```js
size(room)
```

### **Source Behavior**

```js
const set = this.rooms.get(room);
return set ? set.size : 0;
```

### **Meaning**

Returns the number of local sockets in a room.

### **Return Value**

```js
number
```

### **Cluster Limitation**

`size(room)` is not cluster-wide.

```txt
Node A: rooms.size("lobby") -> 10
Node B: rooms.size("lobby") -> 15
Node C: rooms.size("lobby") -> 20
```

No method in `redis-adapter.js` combines those into `45`.

### **Example**

```js
const localCount = rooms.size('lobby');
```

> Warning
> Do not use `size(room)` for global presence, billing counts, moderation counts, peer limits, or cluster-wide capacity decisions.

---

## **11. `members(room)`**

### **Signature**

```js
members(room)
```

### **Source Behavior**

```js
const set = this.rooms.get(room);
return set ? Array.from(set) : [];
```

### **Meaning**

Returns an array of local socket objects in the room.

### **Return Value**

```js
Array
```

### **Cluster Limitation**

The returned array contains only sockets in the current process.

### **Example**

```js
for (const socket of rooms.members('lobby')) {
  console.log(socket.id);
}
```

> Warning
> `members(room)` returns live socket objects from the local process. It does not return serializable presence records and does not include remote sockets.

---

## **12. `allRooms()`**

### **Signature**

```js
allRooms()
```

### **Source Behavior**

```js
return Array.from(this.rooms.keys());
```

### **Meaning**

Returns every local room key currently present in the adapter’s local `Map`.

### **Return Value**

```js
Array
```

### **Cluster Limitation**

This is not a global room directory.

### **Example**

```js
console.log(rooms.allRooms());
```

---

## **13. Broadcast and Membership Are Separate**

`RedisClusterAdapter.broadcast()` does not change room membership.

```js
broadcast(room, data, senderSocket = null) {
  super.broadcast(room, data, senderSocket);

  if (!this._ready) return;

  const packet = JSON.stringify({
    senderServer: this.serverId,
    nsp: this.namespace,
    room,
    data
  });

  try {
    this.pub.publish(this.channel, packet);
  } catch {
    // ignore
  }
}
```

### **Important Separation**

| Operation     | Changes Membership? | Sends Messages? |     Uses Redis? |
| ------------- | ------------------: | --------------: | --------------: |
| `join()`      |                 Yes |              No |              No |
| `leave()`     |                 Yes |              No |              No |
| `leaveAll()`  |                 Yes |              No |              No |
| `broadcast()` |                  No |             Yes | Yes, when ready |

---

## **14. Sender Exclusion Semantics**

The base `RoomManager.broadcast()` skips `senderSocket` when supplied:

```js
if (senderSocket && socket === senderSocket) continue;
socket.rawSend(message);
```

`RedisClusterAdapter.broadcast()` passes the sender through for local delivery:

```js
super.broadcast(room, data, senderSocket);
```

Remote inbound relay uses:

```js
super.broadcast(room, data, null);
```

### **Result**

| Location               | Call                                        | Sender Exclusion                 |
| ---------------------- | ------------------------------------------- | -------------------------------- |
| Publishing node        | `super.broadcast(room, data, senderSocket)` | Yes, if exact object matches     |
| Receiving node         | `super.broadcast(room, data, null)`         | No                               |
| Redis packet           | `{ room, data }`                            | Does not include socket object   |
| Cluster-wide exclusion | Not implemented                             | No sender identity serialization |

### **Example**

```js
socketA.join('lobby');
socketB.join('lobby');

socketA.to('lobby').emit('chat', { text: 'hello' });
```

`EventSocket.to(room).emit(...)` calls:

```js
this.rooms.broadcast(room, msg, this);
```

So on the publishing node, `socketA` is excluded. Remote nodes rebroadcast with `senderSocket = null`, so all local members of `lobby` on those nodes receive the message. 

---

## **15. EventSocket Room Integration**

`EventSocket` uses its injected `rooms` dependency for room operations:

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

Its room broadcast helper builds a JSON event packet and delegates to `rooms.broadcast(...)`:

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

Because `RedisClusterAdapter` inherits the `RoomManager` API and overrides `broadcast()`, it is compatible with this dependency shape.  

---

## **16. Namespace Room Integration**

`RealtimeIO` creates a `Namespace` object with its own local room manager:

```js
this.rooms = new RoomManager();
this.sockets = new Map();
```

Namespace-level room broadcasts call:

```js
this.rooms.broadcast(room, msg, null);
```

Socket creation passes the namespace room manager into `EventSocket`:

```js
const socket = new EventSocket(coreConn, nsp.rooms, { ... });
```

Therefore, replacing a namespace’s `rooms` property with `RedisClusterAdapter` can make that namespace’s room broadcast path cluster-relayed, but the visible source does not provide a formal adapter installer method. 

### **Manual Replacement Pattern**

```js
const chat = io.of('/chat');

chat.rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: chat.name }
);
```

> Warning
> Replace `chat.rooms` before accepting sockets for that namespace. Existing `EventSocket` instances keep the `rooms` dependency they were constructed with.

---

## **17. Direct Socket Rooms Are Local Too**

`RealtimeIO` attempts to join each socket to a per-socket room:

```js
try { socket.join(socket.id); } catch (_) {}
```

This creates a local room named after the socket ID in the namespace room manager. 

With `RedisClusterAdapter`, that per-socket room is still local membership. The Redis adapter does not implement a `direct()` method and does not provide cluster-wide socket lookup.

### **Implication**

| Feature                               | Supported by `RedisClusterAdapter`? |
| ------------------------------------- | ----------------------------------: |
| local room named `socket.id`          |   Yes, inherited from `RoomManager` |
| broadcast to a room named `socket.id` |            Yes, local + Redis relay |
| direct cluster routing by socket ID   |                                  No |
| `adapter.direct(...)`                 |                                  No |

This matters for WebRTC signaling because `WebRTCSignalingHub` has an optional cross-node path only when an adapter exposes `direct()`. `RedisClusterAdapter` does not expose that method.  

---

## **18. Room Names Are Not Normalized Here**

`RoomManager` uses the supplied `room` value directly as a `Map` key:

```js
this.rooms.set(room, new Set());
```

`RedisClusterAdapter` only requires `room` to be a string on the **remote receive path**:

```js
if (typeof room !== 'string') return;
```

### **Consequences**

| Action                      | Local Behavior                              | Remote Behavior                 |
| --------------------------- | ------------------------------------------- | ------------------------------- |
| `join(123, socket)`         | Creates local room with numeric key `123`   | Not relevant                    |
| `broadcast(123, data)`      | Local broadcast can target numeric room key | Redis packet published if ready |
| remote receives `room: 123` | Ignored                                     | `typeof room !== 'string'`      |
| `join('123', socket)`       | Creates local string room `'123'`           | Remote relay can target `'123'` |

> Tip
> Use string room names consistently. Cross-node relay requires `room` to be a string on receiving nodes.

---

## **19. Message Values Are Not Normalized by the Adapter**

The base `RoomManager.broadcast()` forwards the message to:

```js
socket.rawSend(message);
```

`RedisClusterAdapter` publishes the same `data` value in JSON:

```js
{
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
}
```

The remote handler requires:

```js
typeof data === 'string'
```

### **Recommended Room Message Format**

For the events skin, use a serialized JSON event packet:

```js
const msg = JSON.stringify(['chat:message', {
  text: 'hello'
}]);

rooms.broadcast('lobby', msg);
```

### **Local vs Remote Message Type**

| `data` Type |                                           Local Delivery |                                          Redis Publish |                    Remote Delivery |
| ----------- | -------------------------------------------------------: | -----------------------------------------------------: | ---------------------------------: |
| string      |                                                      Yes |                                        Yes, when ready |                                Yes |
| Buffer      |                   Yes, if socket `rawSend()` supports it | JSON serialization may not preserve desired wire shape | No, remote handler requires string |
| object      | Sent locally to `rawSend()` as-is through base broadcast |                        Serialized inside packet object | No, remote handler requires string |
| number      |                                       Sent locally as-is |                                   Serialized in packet | No, remote handler requires string |

> Warning
> For predictable cluster behavior, pass strings to `RedisClusterAdapter.broadcast()`.

---

## **20. Local Room Cleanup Lifecycle**

Room cleanup occurs through explicit calls to:

```js
leave(room, socket)
leaveAll(socket)
```

The Redis adapter’s `close()` method does **not** clear the inherited `rooms` map.

```js
close() {
  try { this.pub.quit?.(); } catch {}
  try { this.sub.quit?.(); } catch {}
}
```

### **Cleanup Responsibilities**

| Lifecycle Event          | Required Cleanup                         |
| ------------------------ | ---------------------------------------- |
| socket leaves a room     | call `leave(room, socket)`               |
| socket disconnects       | call `leaveAll(socket)`                  |
| process shuts down       | call `close()` for Redis clients         |
| adapter object discarded | no automatic local room cleanup is shown |
| Redis disconnects        | local room map remains intact            |

`EventSocket` handles disconnect cleanup by calling `leaveAll()`, but if an application manually stores socket-like objects in the adapter, it must remove them itself. 

---

## **21. Presence Accuracy in Clustered Deployments**

### **What Local Presence Can Accurately Answer**

| Question                                           | Local API           |
| -------------------------------------------------- | ------------------- |
| Is this socket in this local room?                 | `has(room, socket)` |
| How many sockets are in this room on this process? | `size(room)`        |
| Which sockets are in this room on this process?    | `members(room)`     |
| Which rooms exist on this process?                 | `allRooms()`        |

### **What This Module Cannot Answer**

| Question                                         | Status            |
| ------------------------------------------------ | ----------------- |
| How many users are in the room across all nodes? | ❌ Not implemented |
| Which server owns a given socket ID?             | ❌ Not implemented |
| Which users are connected cluster-wide?          | ❌ Not implemented |
| Is a room empty across the cluster?              | ❌ Not implemented |
| How many nodes have members in a room?           | ❌ Not implemented |
| Can I send directly to a remote socket ID?       | ❌ Not implemented |

---

## **22. Common Presence Pitfall**

### **Incorrect Assumption**

```js
if (rooms.size('lobby') === 0) {
  console.log('lobby is empty everywhere');
}
```

This is not correct in a cluster.

`size('lobby')` only checks the current adapter instance.

### **Correct Interpretation**

```js
if (rooms.size('lobby') === 0) {
  console.log('lobby has no local members on this process');
}
```

### **Safe Use Case**

```js
if (rooms.has('lobby', socket)) {
  socket.emit('status', { joined: true });
}
```

That is safe because it asks about a known local socket.

---

## **23. Cluster Broadcast Without Cluster Presence**

The Redis adapter can deliver room messages across processes even though presence remains local.

```txt
Node A
 ├─ knows local members of "lobby"
 ├─ broadcasts locally
 └─ publishes { room: "lobby", data: "..." }

Redis
 └─ relays packet to subscribers

Node B
 ├─ does not know Node A's members
 ├─ receives packet
 └─ broadcasts to its own local "lobby" members
```

This is the central design tradeoff:

| Capability                            | Implemented |
| ------------------------------------- | ----------: |
| Cross-node room message fanout        |         Yes |
| Cross-node room membership inspection |          No |

---

## **24. Minimal Local Presence Example**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter();

const alice = {
  id: 'alice',
  rawSend(message) {
    console.log('alice:', message);
  }
};

const bob = {
  id: 'bob',
  rawSend(message) {
    console.log('bob:', message);
  }
};

rooms.join('lobby', alice);
rooms.join('lobby', bob);

console.log(rooms.has('lobby', alice)); // true
console.log(rooms.size('lobby'));       // 2
console.log(rooms.members('lobby'));    // [alice, bob]
console.log(rooms.allRooms());          // ['lobby']

rooms.leave('lobby', alice);

console.log(rooms.size('lobby'));       // 1

rooms.leaveAll(bob);

console.log(rooms.allRooms());          // []
```

---

## **25. Cluster Room Broadcast Example with Local Presence**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/chat' }
);

const socket = {
  id: 'socket-1',
  rawSend(message) {
    console.log('local receive:', message);
  }
};

rooms.join('lobby', socket);

const msg = JSON.stringify(['chat:message', {
  text: 'hello'
}]);

rooms.broadcast('lobby', msg);

console.log({
  localRooms: rooms.allRooms(),
  localLobbySize: rooms.size('lobby'),
  redisChannel: rooms.channel,
  namespace: rooms.namespace
});
```

This example can report local presence immediately. Cross-node delivery depends on Redis readiness, but the presence methods remain local either way.

---

## **26. Behavior Matrix**

| Operation                                    |                      Local Room Map | Local Sockets |    Redis Pub/Sub |               Remote Room Map |
| -------------------------------------------- | ----------------------------------: | ------------: | ---------------: | ----------------------------: |
| `join(room, socket)`                         |                         Adds socket |       No send |       No publish |                     No change |
| `leave(room, socket)`                        |                      Removes socket |       No send |       No publish |                     No change |
| `leaveAll(socket)`                           | Removes socket from all local rooms |       No send |       No publish |                     No change |
| `has(room, socket)`                          |                           Reads map |       No send |       No publish |                       No read |
| `size(room)`                                 |                           Reads map |       No send |       No publish |                       No read |
| `members(room)`                              |                           Reads map |       No send |       No publish |                       No read |
| `allRooms()`                                 |                           Reads map |       No send |       No publish |                       No read |
| `broadcast(room, data, sender)` before ready |                           Reads map | Sends locally |       No publish |                     No change |
| `broadcast(room, data, sender)` after ready  |                           Reads map | Sends locally | Publishes packet | Remote nodes may send locally |
| inbound Redis packet                         |                   Reads target room | Sends locally |     No republish |        Local only on receiver |

---

## **27. Design Boundaries**

### **What the Adapter Guarantees**

✅ Confirmed:

| Guarantee                                    | Source Basis                                                                |
| -------------------------------------------- | --------------------------------------------------------------------------- |
| local room storage exists                    | inherited `this.rooms = new Map()`                                          |
| local join/leave APIs are available          | inherited from `RoomManager`                                                |
| sender can be excluded locally               | base `broadcast()` checks object identity                                   |
| local broadcast happens before Redis publish | adapter `broadcast()` calls `super.broadcast()` first                       |
| remote relay does not republish              | `_handleClusterPayload()` calls `super.broadcast()`, not `this.broadcast()` |
| malformed Redis payloads are ignored         | `_handleClusterPayload()` catches errors                                    |
| distributed presence is absent               | source comment and lack of Redis membership code                            |

### **What the Adapter Does Not Guarantee**

❌ Not implemented in this module:

| Non-Guarantee                 | Explanation                                         |
| ----------------------------- | --------------------------------------------------- |
| globally accurate `size()`    | no cross-node query                                 |
| globally accurate `members()` | no distributed registry                             |
| room join/leave events        | no event emission in room methods                   |
| Redis-backed room state       | no Redis writes for membership                      |
| direct socket routing         | no `direct()` method                                |
| remote sender exclusion       | no serialized sender socket identity                |
| room-name normalization       | room values are used directly as `Map` keys locally |
| message schema validation     | only remote `room` and `data` string checks exist   |

---

## **28. Operational Guidance**

| Practice                                                        | Reason                                                  |
| --------------------------------------------------------------- | ------------------------------------------------------- |
| Treat `join()`, `leave()`, and `leaveAll()` as local operations | They do not touch Redis                                 |
| Use string room names                                           | Remote relay ignores non-string `room`                  |
| Use string message packets                                      | Remote relay ignores non-string `data`                  |
| Use `size()` only for local diagnostics                         | It is not distributed                                   |
| Use `members()` only for local socket iteration                 | It returns local socket objects                         |
| Replace namespace room managers before connections              | Existing sockets keep their assigned `rooms` dependency |
| Do not use this adapter for global presence                     | The module explicitly does not implement it             |
| Call `leaveAll()` on custom socket cleanup                      | `close()` only handles Redis clients                    |
| Call `close()` during process shutdown                          | Best-effort Redis cleanup                               |

---

## **29. Chapter 5 Key Takeaways**

| Topic                            | Confirmed Behavior                            |
| -------------------------------- | --------------------------------------------- |
| Room storage                     | Local `Map` inherited from `RoomManager`      |
| Membership type                  | `room -> Set<socket>`                         |
| `join()`                         | Local-only                                    |
| `leave()`                        | Local-only                                    |
| `leaveAll()`                     | Local-only                                    |
| `has()`                          | Local-only                                    |
| `size()`                         | Local-only                                    |
| `members()`                      | Local-only                                    |
| `allRooms()`                     | Local-only                                    |
| Broadcast                        | Local first, Redis relay second when ready    |
| Sender exclusion                 | Local object-identity exclusion only          |
| Remote inbound relay             | Broadcasts locally with `senderSocket = null` |
| Distributed presence             | Not implemented                               |
| Direct cross-node socket routing | Not implemented                               |
| Redis role                       | Pub/Sub broadcast relay only                  |
| Cleanup                          | `close()` does not clear local rooms          |

---

Reply: “Begin Chapter 6” to continue.

# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 6 — Operational Recipes**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Summary**

This chapter provides production-oriented recipes for using `RedisClusterAdapter` safely. Every recipe is grounded in the module’s actual behavior: the adapter extends `RoomManager`, stores local room membership in memory, sends local room broadcasts first, relays through Redis only after `_ready === true`, filters inbound cluster messages by `serverId` and namespace, requires inbound `room` and `data` to be strings, and performs best-effort Redis client cleanup through `close()`.  

---

## **2. Recipe Index**

| Recipe | Scenario                                                | Primary APIs                          |
| -----: | ------------------------------------------------------- | ------------------------------------- |
|      1 | Create a default Redis room adapter                     | `new RedisClusterAdapter()`           |
|      2 | Use an environment-specific Redis channel prefix        | constructor `prefix`                  |
|      3 | Scope broadcasts to a namespace                         | constructor `meta.namespace`          |
|      4 | Broadcast serialized event packets across nodes         | `broadcast(room, data, senderSocket)` |
|      5 | Exclude the sender on the publishing node               | `broadcast(..., senderSocket)`        |
|      6 | Manually wire the adapter into a `RealtimeIO` namespace | namespace `.rooms` replacement        |
|      7 | Validate local-only presence assumptions                | `size()`, `members()`, `allRooms()`   |
|      8 | Test inbound Redis relay behavior without Redis         | `_handleClusterPayload(payload)`      |
|      9 | Handle Redis readiness during startup                   | `_ready`, local-first behavior        |
|     10 | Gracefully close adapter Redis clients                  | `close()`                             |

> Warning
> These recipes do not invent a formal `RealtimeIO` adapter installer. The visible `RealtimeIO` source creates each namespace with `new RoomManager()` and does not show a constructor option that automatically installs `RedisClusterAdapter`. Manual namespace replacement is therefore documented as a manual integration pattern, not a built-in installation API. 

---

## **3. Recipe 1 — Create a Default Redis Room Adapter**

### **Scenario**

Use the adapter with default settings for a single logical deployment and the default namespace.

### **Code**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter();

console.log(rooms.prefix);    // "rawnode:"
console.log(rooms.namespace); // "/"
console.log(rooms.channel);   // "rawnode:ws:rooms"
```

### **Explanation**

The constructor defaults are:

```js
options = {}
prefix = 'rawnode:'
meta = {}
```

The namespace is computed with:

```js
this.namespace = meta.namespace || '/';
```

The Redis channel is computed with:

```js
this.channel = `${this.prefix}ws:rooms`;
```

The adapter creates two Redis clients through `createClient(options)`: one publisher and one subscriber. 

### **Gotchas**

| Gotcha                                | Explanation                                                                                                    |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Redis options are pass-through        | The adapter stores `options` and forwards it to `createClient(options)` without interpreting individual fields |
| Redis relay is not active immediately | `_ready` starts as `false` and becomes `true` only after the subscriber emits `ready`                          |
| Presence remains local                | `members()`, `size()`, and `allRooms()` are inherited local `RoomManager` methods                              |

### **Best Practices**

Use the default adapter only when all participating server processes should share the same Redis Pub/Sub channel:

```txt
rawnode:ws:rooms
```

Use explicit prefixes when multiple deployments share Redis.

---

## **4. Recipe 2 — Use an Environment-Specific Channel Prefix**

### **Scenario**

Run development, staging, and production against the same Redis host without cross-delivering room broadcasts.

### **Code**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const prodRooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'prod:',
  { namespace: '/' }
);

const stagingRooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'staging:',
  { namespace: '/' }
);

console.log(prodRooms.channel);    // "prod:ws:rooms"
console.log(stagingRooms.channel); // "staging:ws:rooms"
```

### **Explanation**

The adapter uses one channel per prefix:

```js
this.channel = `${this.prefix}ws:rooms`;
```

Different prefixes create different Redis channels, so adapters with different prefixes do not process each other’s messages through this module’s channel equality check. 

### **Gotchas**

| Gotcha                                         | Explanation                                           |
| ---------------------------------------------- | ----------------------------------------------------- |
| Prefix is not normalized                       | The adapter uses the exact string you pass            |
| Empty prefix is allowed by JavaScript behavior | `''` produces `ws:rooms`                              |
| Prefix isolation is channel isolation only     | It does not implement authentication or authorization |

### **Best Practices**

Use predictable prefixes:

```txt
dev:
staging:
prod:
tenant:a:
tenant:b:
```

Avoid sharing the same prefix between deployments that must not exchange room broadcasts.

---

## **5. Recipe 3 — Scope Broadcasts to a Namespace**

### **Scenario**

Use the same Redis channel for multiple RawNode namespaces while allowing each adapter to ignore packets for other namespaces.

### **Code**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const chatRooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/chat' }
);

const adminRooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/admin' }
);
```

### **Explanation**

Each outbound packet includes:

```js
{
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
}
```

Inbound packets are ignored when `packet.nsp` is truthy and does not equal the local adapter’s `namespace`: 

```js
if (packet.nsp && packet.nsp !== this.namespace) return;
```

### **Gotchas**

| Gotcha                                                   | Explanation                                                          |
| -------------------------------------------------------- | -------------------------------------------------------------------- |
| Namespace filtering depends on `packet.nsp` being truthy | Missing, empty, or falsy `nsp` values are not rejected by that check |
| Namespace does not change Redis channel                  | Both examples still use `rawnode:ws:rooms`                           |
| Namespace does not implement access control              | It is a relay filter, not authentication                             |

### **Best Practices**

Always pass the actual RawNode namespace name into `meta.namespace`:

```js
const rooms = new RedisClusterAdapter(redisOptions, 'rawnode:', {
  namespace: '/chat'
});
```

Use both prefix and namespace when you need deployment isolation and namespace isolation.

---

## **6. Recipe 4 — Broadcast Serialized Event Packets Across Nodes**

### **Scenario**

Send a RawNode events-skin packet to every local room member and relay it to other server processes.

### **Code**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/chat' }
);

const message = JSON.stringify(['chat:message', {
  text: 'hello'
}]);

rooms.broadcast('lobby', message);
```

### **Explanation**

`broadcast()` always performs local delivery first:

```js
super.broadcast(room, data, senderSocket);
```

Then it checks Redis readiness:

```js
if (!this._ready) return;
```

When ready, it publishes a JSON relay packet containing `senderServer`, `nsp`, `room`, and `data`. 

The local broadcast path comes from `RoomManager.broadcast()`, which calls `socket.rawSend(message)` for room members. 

### **Gotchas**

| Gotcha                                                  | Explanation                                                  |
| ------------------------------------------------------- | ------------------------------------------------------------ |
| `data` should be a string                               | Remote receivers ignore packets whose `data` is not a string |
| `room` should be a string                               | Remote receivers ignore packets whose `room` is not a string |
| Local delivery can succeed while Redis relay is skipped | `_ready` can still be `false`                                |
| No ack relay                                            | This adapter relays raw broadcast strings only               |

### **Best Practices**

Use the same JSON event envelope used by RawNode event sockets:

```js
JSON.stringify([event, data])
```

For room broadcasts intended to work across nodes, avoid passing objects directly to `broadcast()`.

---

## **7. Recipe 5 — Exclude the Sender on the Publishing Node**

### **Scenario**

A socket sends a room message and should not receive its own message from the same local process.

### **Code**

```js
const message = JSON.stringify(['chat:message', {
  text: 'hello from socket A'
}]);

rooms.broadcast('lobby', message, socketA);
```

### **Explanation**

The inherited `RoomManager.broadcast()` checks object identity:

```js
if (senderSocket && socket === senderSocket) continue;
```

`RedisClusterAdapter.broadcast()` passes `senderSocket` into that local broadcast call. On remote nodes, `_handleClusterPayload()` calls:

```js
super.broadcast(room, data, null);
```

So remote rebroadcasts do not exclude any socket.  

### **Gotchas**

| Gotcha                                    | Explanation                                                    |
| ----------------------------------------- | -------------------------------------------------------------- |
| Sender exclusion is local only            | The socket object is not serialized into Redis                 |
| Remote nodes use `senderSocket = null`    | All local room members on remote nodes can receive the relay   |
| Same user on another node is not excluded | No user identity or socket ID exclusion exists in this adapter |

### **Best Practices**

Use this pattern for normal `socket.to(room).emit(...)` behavior, but do not treat it as cluster-wide sender suppression.

`EventSocket.to(room).emit(event, data)` follows this pattern by calling `this.rooms.broadcast(room, msg, this)`. 

---

## **8. Recipe 6 — Manually Wire the Adapter into a `RealtimeIO` Namespace**

### **Scenario**

Use Redis-backed broadcast relay for one namespace while preserving RawNode’s existing namespace and socket APIs.

### **Code**

```js
import { RealtimeIO } from './src/ws/engine/RealtimeIO.js';
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const io = new RealtimeIO({
  path: '/ws'
});

const chat = io.of('/chat');

chat.rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: chat.name }
);

chat.on('connection', (socket) => {
  socket.join('lobby');

  socket.on('chat:message', (data) => {
    socket.to('lobby').emit('chat:message', data);
  });
});
```

### **Explanation**

The visible `RealtimeIO` source creates a namespace with:

```js
this.rooms = new RoomManager();
this.sockets = new Map();
```

It passes `nsp.rooms` into each `EventSocket`, and namespace room broadcasts call `this.rooms.broadcast(...)`. Replacing `chat.rooms` before sockets are created makes new sockets use the Redis adapter as their room manager. 

### **Gotchas**

| Gotcha                                                | Explanation                                                                                |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Manual replacement is not a formal adapter installer  | The visible source does not expose `io.adapter(...)` or a Redis adapter constructor option |
| Replace before connections                            | Existing sockets keep the `rooms` object they were constructed with                        |
| Presence remains local                                | The replacement changes broadcast behavior, not membership scope                           |
| WebRTC direct fallback is not enabled by this adapter | `RedisClusterAdapter` has no `direct()` method                                             |

### **Best Practices**

Replace namespace room managers during startup, before the HTTP server begins accepting upgrades for that namespace.

---

## **9. Recipe 7 — Validate Local-Only Presence Assumptions**

### **Scenario**

Display local diagnostics without accidentally treating them as cluster-wide presence.

### **Code**

```js
const localLobbySize = rooms.size('lobby');
const localLobbyMembers = rooms.members('lobby');
const localRooms = rooms.allRooms();

console.log({
  localLobbySize,
  localLobbyMembers: localLobbyMembers.map((socket) => socket.id),
  localRooms
});
```

### **Explanation**

These APIs are inherited from `RoomManager` and operate only on `this.rooms`, a local `Map`. They do not query Redis. 

### **Gotchas**

| Gotcha                                       | Explanation                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------- |
| `size(room)` is local                        | It does not include sockets on other server processes                           |
| `members(room)` returns local socket objects | It does not return serialized presence records                                  |
| `allRooms()` is local                        | It is not a cluster-wide room index                                             |
| Redis Pub/Sub is broadcast-only here         | The source comment explicitly says distributed room presence is not implemented |

### **Best Practices**

Use these methods for local cleanup, diagnostics, and local routing decisions only.

Avoid:

```js
if (rooms.size('lobby') === 0) {
  // Do not assume the room is empty across the cluster.
}
```

Prefer:

```js
if (rooms.size('lobby') === 0) {
  console.log('No local members in lobby on this process.');
}
```

---

## **10. Recipe 8 — Test Inbound Redis Relay Behavior Without Redis**

### **Scenario**

Unit-test namespace filtering, loop protection, and local rebroadcast behavior without requiring a live Redis server.

### **Code**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter(
  {},
  'test:',
  { namespace: '/chat' }
);

const received = [];

const socket = {
  rawSend(message) {
    received.push(message);
  }
};

rooms.join('lobby', socket);

rooms._handleClusterPayload(JSON.stringify({
  senderServer: 'remote-node',
  nsp: '/chat',
  room: 'lobby',
  data: JSON.stringify(['chat:message', { text: 'hello' }])
}));

console.log(received);
// [ '["chat:message",{"text":"hello"}]' ]
```

### **Explanation**

`_handleClusterPayload(payload)` parses a Redis relay payload and, when valid, calls:

```js
super.broadcast(room, data, null);
```

It ignores same-server packets, mismatched namespaces, non-string rooms, non-string data, and malformed JSON. 

### **Gotchas**

| Gotcha                                | Explanation                                                                      |
| ------------------------------------- | -------------------------------------------------------------------------------- |
| `_handleClusterPayload()` is internal | The underscore prefix and constructor-only call path indicate internal machinery |
| No Redis publish occurs in this path  | It calls `super.broadcast()`, not `this.broadcast()`                             |
| Malformed inputs are ignored silently | No error event or return value is provided                                       |

### **Best Practices**

Use this pattern for focused unit tests, but use real Redis Pub/Sub integration tests for full deployment validation.

---

## **11. Recipe 9 — Handle Redis Readiness During Startup**

### **Scenario**

Allow local room broadcasts immediately while recognizing that cross-node relay only starts after the subscriber is ready.

### **Code**

```js
const rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/' }
);

function clusterReady() {
  return rooms._ready === true;
}

function emitServerNotice(room, text) {
  const packet = JSON.stringify(['notice', { text }]);

  rooms.broadcast(room, packet);

  if (!clusterReady()) {
    console.warn('Notice delivered locally only; Redis adapter is not ready yet.');
  }
}
```

### **Explanation**

The adapter starts with:

```js
this._ready = false;
```

It becomes ready only in the subscriber `ready` listener:

```js
this.sub.on('ready', () => {
  this._ready = true;
  this.sub.subscribe(this.channel);
});
```

`broadcast()` still calls `super.broadcast(...)` before checking `_ready`, so local delivery works before Redis relay. 

### **Gotchas**

| Gotcha                               | Explanation                                                       |
| ------------------------------------ | ----------------------------------------------------------------- |
| `_ready` is internal by convention   | It is an ordinary property, but not a formal public readiness API |
| The adapter emits no `ready` event   | Only the Redis subscriber event is used internally                |
| Local success can hide relay failure | Redis errors are swallowed by no-op `error` listeners             |

### **Best Practices**

Treat `_ready` as an operational diagnostic, not a stable API guarantee. For production health checks, instrument the Redis client layer that `createClient(options)` returns.

---

## **12. Recipe 10 — Gracefully Close Adapter Redis Clients**

### **Scenario**

Shut down a server process and release the adapter’s Redis publisher/subscriber clients.

### **Code**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/' }
);

function shutdown() {
  rooms.close();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
```

### **Explanation**

`close()` performs best-effort cleanup:

```js
try { this.pub.quit?.(); } catch {}
try { this.sub.quit?.(); } catch {}
```

It does not await returned promises, clear local rooms, remove listeners, set `_ready = false`, or emit a close event. 

### **Gotchas**

| Gotcha                        | Explanation                                     |
| ----------------------------- | ----------------------------------------------- |
| `close()` is not async        | It does not await Redis client shutdown         |
| Local room map is not cleared | `this.rooms` remains as inherited state         |
| Errors are swallowed          | Synchronous `quit()` errors are ignored         |
| No unsubscribe is explicit    | The method only calls optional `quit()` methods |

### **Best Practices**

Call `rooms.close()` during process shutdown. Continue to rely on socket disconnect handling to call `leaveAll()` for normal socket cleanup.

`EventSocket` calls `leaveAll()` when the underlying connection closes. 

---

## **13. Recipe 11 — Use Multiple Namespaces with One Redis Channel**

### **Scenario**

Run `/chat` and `/presence` namespaces over the same Redis channel but keep their room broadcasts separated by namespace metadata.

### **Code**

```js
import { RealtimeIO } from './src/ws/engine/RealtimeIO.js';
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const io = new RealtimeIO({ path: '/ws' });

for (const name of ['/chat', '/presence']) {
  const ns = io.of(name);

  ns.rooms = new RedisClusterAdapter(
    { host: '127.0.0.1', port: 6379 },
    'rawnode:',
    { namespace: ns.name }
  );
}
```

### **Explanation**

Both namespace adapters publish to:

```txt
rawnode:ws:rooms
```

but each packet includes its namespace as `nsp`, and receivers ignore truthy mismatched namespace values. 

### **Gotchas**

| Gotcha                                                  | Explanation                                                    |
| ------------------------------------------------------- | -------------------------------------------------------------- |
| Missing `nsp` is accepted                               | Namespace check only rejects truthy mismatched `packet.nsp`    |
| Same Redis channel still receives all namespace traffic | Filtering occurs in application code after receipt             |
| Per-namespace adapters create separate Redis clients    | Each `RedisClusterAdapter` constructor creates `pub` and `sub` |

### **Best Practices**

Use one adapter per namespace when you want namespace metadata to match RawNode’s namespace model.

Use separate prefixes if you want Redis channel-level isolation instead of only packet-level filtering.

---

## **14. Recipe 12 — Avoid Assuming WebRTC Cross-Node Direct Routing**

### **Scenario**

Use Redis room relay for room broadcasts while understanding its limits with WebRTC signaling direct fallback.

### **Code**

```js
const adapter = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/rtc' }
);

console.log(typeof adapter.direct); // "undefined"
```

### **Explanation**

`WebRTCSignalingHub` attempts cross-node direct delivery only when an adapter exists and exposes a `direct()` function:

```js
if (adapter && typeof adapter.direct === 'function') {
  adapter.direct(...)
}
```

`RedisClusterAdapter` does not define `direct()`. It only implements `broadcast()` and `close()` beyond the inherited `RoomManager` methods.  

### **Gotchas**

| Gotcha                                         | Explanation                                            |
| ---------------------------------------------- | ------------------------------------------------------ |
| Room broadcast relay is supported              | `broadcast()` relays room messages through Redis       |
| Direct socket routing is not supported         | No `direct()` method exists                            |
| Distributed presence is not supported          | No remote socket lookup exists                         |
| WebRTC cluster fallback can return unavailable | The signaling hub checks for a `direct()` adapter path |

### **Best Practices**

Use this Redis adapter for room fanout. Do not use it as a cluster-wide direct socket router.

---

## **15. Recipe 13 — Defensive Broadcast Wrapper for Cluster-Safe Payloads**

### **Scenario**

Prevent accidental non-string `room` or `data` values from working locally but being ignored remotely.

### **Code**

```js
function broadcastEvent(rooms, room, event, data, senderSocket = null) {
  if (typeof room !== 'string') {
    throw new TypeError('broadcastEvent(): room must be a string for Redis relay');
  }

  if (typeof event !== 'string') {
    throw new TypeError('broadcastEvent(): event must be a string');
  }

  const packet = JSON.stringify([event, data]);
  rooms.broadcast(room, packet, senderSocket);
}

broadcastEvent(rooms, 'lobby', 'chat:message', {
  text: 'hello'
});
```

### **Explanation**

The Redis adapter’s remote handler requires:

```js
typeof room === 'string'
typeof data === 'string'
```

Local `RoomManager.broadcast()` can technically use any `Map` key that matches a local room, but cross-node relay requires string fields on the receiving side.  

### **Gotchas**

| Gotcha                                       | Explanation                                                             |
| -------------------------------------------- | ----------------------------------------------------------------------- |
| Local success can be misleading              | Non-string rooms can work locally but fail remote validation            |
| JSON serialization can throw                 | `JSON.stringify()` can fail on some values, such as circular structures |
| No schema validation is performed by adapter | The adapter validates only `room` and `data` types on inbound relay     |

### **Best Practices**

Standardize on:

```js
room: string
data: JSON.stringify([event, payload])
```

Use wrapper functions at application boundaries when consistency matters.

---

## **16. Recipe 14 — Simulate Loop Protection in a Test**

### **Scenario**

Verify that an adapter ignores its own Redis relay packet.

### **Code**

```js
const rooms = new RedisClusterAdapter({}, 'test:', { namespace: '/' });

const received = [];

const socket = {
  rawSend(message) {
    received.push(message);
  }
};

rooms.join('lobby', socket);

rooms._handleClusterPayload(JSON.stringify({
  senderServer: rooms.serverId,
  nsp: '/',
  room: 'lobby',
  data: JSON.stringify(['notice', { ok: true }])
}));

console.log(received.length); // 0
```

### **Explanation**

Inbound relay handling returns immediately when:

```js
packet.senderServer === this.serverId
```

This prevents a node from rebroadcasting its own Redis publish back to local room members. 

### **Gotchas**

| Gotcha                                    | Explanation                            |
| ----------------------------------------- | -------------------------------------- |
| `serverId` is random per adapter instance | It is not persistent across restarts   |
| Loop protection is packet-field based     | It trusts the `senderServer` field     |
| `_handleClusterPayload()` is internal     | Use this only for tests or diagnostics |

### **Best Practices**

Do not override `serverId` in production unless you fully control the implications for loop protection.

---

## **17. Recipe 15 — Local-Only Room Cleanup for Custom Socket Objects**

### **Scenario**

You manually add socket-like objects to rooms and need to clean them up.

### **Code**

```js
const socket = {
  id: 'manual-socket',
  rawSend(message) {
    console.log('send:', message);
  }
};

rooms.join('lobby', socket);
rooms.join('alerts', socket);

console.log(rooms.allRooms()); // ["lobby", "alerts"]

rooms.leaveAll(socket);

console.log(rooms.has('lobby', socket));  // false
console.log(rooms.has('alerts', socket)); // false
```

### **Explanation**

`leaveAll(socket)` is inherited from `RoomManager`. It iterates local rooms, removes the socket from matching sets, and deletes rooms that become empty. 

### **Gotchas**

| Gotcha                                       | Explanation                                                     |
| -------------------------------------------- | --------------------------------------------------------------- |
| `close()` does not call `leaveAll()`         | Adapter shutdown only attempts Redis client `quit()` calls      |
| Manual socket objects require manual cleanup | `EventSocket` has disconnect cleanup, but custom objects do not |
| Cleanup is local                             | No Redis leave event is published                               |

### **Best Practices**

When not using `EventSocket`, pair every custom socket lifecycle with:

```js
rooms.leaveAll(socket);
```

---

## **18. Recipe 16 — Verify Remote Payload Validation Cases**

### **Scenario**

Test which cluster relay payloads are ignored before they reach local sockets.

### **Code**

```js
const rooms = new RedisClusterAdapter({}, 'test:', { namespace: '/chat' });

const received = [];
rooms.join('lobby', {
  rawSend(message) {
    received.push(message);
  }
});

const cases = [
  'not-json',

  JSON.stringify({
    senderServer: 'node-b',
    nsp: '/admin',
    room: 'lobby',
    data: JSON.stringify(['x', {}])
  }),

  JSON.stringify({
    senderServer: 'node-b',
    nsp: '/chat',
    room: 123,
    data: JSON.stringify(['x', {}])
  }),

  JSON.stringify({
    senderServer: 'node-b',
    nsp: '/chat',
    room: 'lobby',
    data: { event: 'x' }
  }),

  JSON.stringify({
    senderServer: 'node-b',
    nsp: '/chat',
    room: 'lobby',
    data: JSON.stringify(['x', {}])
  })
];

for (const payload of cases) {
  rooms._handleClusterPayload(payload);
}

console.log(received);
// Only the final valid payload is delivered.
```

### **Explanation**

The inbound handler catches malformed JSON and validates these conditions:

```js
packet.senderServer !== this.serverId
packet.nsp is absent/falsy OR packet.nsp === this.namespace
typeof packet.room === 'string'
typeof packet.data === 'string'
```

Valid packets are sent through `super.broadcast(room, data, null)`. 

### **Gotchas**

| Gotcha                      | Explanation                                                 |
| --------------------------- | ----------------------------------------------------------- |
| Invalid payloads are silent | No error event is emitted                                   |
| Missing `nsp` can pass      | Namespace rejection only occurs for truthy mismatched `nsp` |
| Packet schema is minimal    | Payload content inside `data` is not parsed by this adapter |

### **Best Practices**

Validate or sign Redis Pub/Sub payloads outside this adapter if Redis is shared with untrusted producers.

---

## **19. Operational Recipe Matrix**

| Need                                | Recommended Recipe | Avoid                                               |
| ----------------------------------- | ------------------ | --------------------------------------------------- |
| Basic Redis-backed broadcast        | Recipe 1 or 4      | Passing objects directly as `data`                  |
| Separate deployments                | Recipe 2           | Reusing `rawnode:` everywhere                       |
| Separate namespaces                 | Recipe 3 or 11     | Relying on room names alone                         |
| Socket.IO-style `to(room)` behavior | Recipe 5           | Expecting cluster-wide sender exclusion             |
| RealtimeIO integration              | Recipe 6           | Claiming an automatic adapter installer exists      |
| Presence diagnostics                | Recipe 7           | Treating local `size()` as global presence          |
| Unit testing relay handling         | Recipe 8, 14, 16   | Depending only on live Redis tests                  |
| Startup readiness                   | Recipe 9           | Assuming local delivery means Redis relay is active |
| Shutdown                            | Recipe 10          | Expecting `close()` to await or clear rooms         |
| WebRTC direct delivery              | Recipe 12          | Expecting `RedisClusterAdapter.direct()`            |

---

## **20. Chapter 6 Key Takeaways**

| Topic                       | Confirmed Behavior                                               |
| --------------------------- | ---------------------------------------------------------------- |
| Default channel             | `rawnode:ws:rooms`                                               |
| Channel isolation           | Controlled by constructor `prefix`                               |
| Namespace scoping           | Controlled by `meta.namespace` and `packet.nsp`                  |
| Local delivery              | Always first in `broadcast()`                                    |
| Redis publish               | Runs only when `_ready === true`                                 |
| Relay packet                | JSON object with `senderServer`, `nsp`, `room`, `data`           |
| Remote delivery             | `super.broadcast(room, data, null)`                              |
| Remote payload requirements | `room` and `data` must be strings                                |
| Sender exclusion            | Local only                                                       |
| Presence                    | Local-only through inherited `RoomManager`                       |
| RealtimeIO wiring           | Manual namespace room-manager replacement only in visible source |
| Direct routing              | Not implemented                                                  |
| Shutdown                    | Best-effort `pub.quit?.()` and `sub.quit?.()`                    |
| Error visibility            | Redis errors and malformed relay payloads are swallowed          |

---

Reply: “Begin Chapter 7” to continue.

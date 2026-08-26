# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 10 — Compatibility, FAQ, and Reference Appendix**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Summary**

This final chapter consolidates runtime compatibility assumptions, integration boundaries, frequently asked questions, and reference material for `src/ws/skins/events/redis-adapter.js`. The module exports `RedisClusterAdapter`, a `RoomManager` subclass that performs local in-memory room management and adds Redis Pub/Sub relay for room broadcasts. It does not implement distributed room presence, direct socket routing, acknowledgement routing, Redis payload authentication, or adapter-level observability.

---

## **2. Runtime Compatibility**

### **2.1 JavaScript Module Format**

The file uses ECMAScript module syntax:

```js
import { RoomManager } from './room-manager.js';
import { createClient } from '#redis';
import { RedisConnection } from '#redis/core/connection.js';
import { encodeCommand } from '#redis/utils/encoders.js';

export class RedisClusterAdapter extends RoomManager {
  // ...
}
```

### **Confirmed Runtime Assumptions**

| Assumption                            | Evidence in Module                                                    |
| ------------------------------------- | --------------------------------------------------------------------- |
| ESM-capable runtime                   | Uses `import` / `export` syntax                                       |
| Server-side runtime                   | Depends on Redis client infrastructure and room/socket server objects |
| RawNode Redis module alias exists     | Imports `createClient` from `#redis`                                  |
| EventEmitter-style Redis clients      | Uses `.on('ready')`, `.on('message')`, and `.on('error')`             |
| Pub/Sub-capable subscriber            | Calls `this.sub.subscribe(this.channel)`                              |
| Publisher client supports `publish()` | Calls `this.pub.publish(this.channel, packet)`                        |
| Optional Redis shutdown support       | Calls `this.pub.quit?.()` and `this.sub.quit?.()`                     |
| Socket-like room members              | Inherited broadcast path calls `socket.rawSend(message)`              |

### **Not Declared in This Module**

| Runtime Detail                  | Status                              |
| ------------------------------- | ----------------------------------- |
| Minimum Node.js version         | Not declared in `redis-adapter.js`  |
| Redis server version            | Not declared in `redis-adapter.js`  |
| Redis authentication mode       | External to this module             |
| Redis TLS mode                  | External to this module             |
| Redis reconnection behavior     | External to `createClient(options)` |
| Redis cluster/sentinel behavior | External to `createClient(options)` |
| Package entrypoint specifier    | Not declared in this file           |

---

## **3. Redis Client Compatibility**

`RedisClusterAdapter` creates two Redis clients with the same options object:

```js
this.pub = createClient(options);
this.sub = createClient(options);
```

It expects the returned clients to support a small interface.

### **Required Publisher Capabilities**

| Capability                 | Used By       | Required Shape                                   |
| -------------------------- | ------------- | ------------------------------------------------ |
| `publish(channel, packet)` | `broadcast()` | Callable with a string channel and string packet |
| `on('error', fn)`          | constructor   | EventEmitter-style listener                      |
| `quit?.()`                 | `close()`     | Optional method                                  |

### **Required Subscriber Capabilities**

| Capability           | Used By                    | Required Shape                 |
| -------------------- | -------------------------- | ------------------------------ |
| `on('ready', fn)`    | constructor                | Must emit readiness            |
| `subscribe(channel)` | subscriber `ready` handler | Callable with `this.channel`   |
| `on('message', fn)`  | constructor                | Must emit `(channel, payload)` |
| `on('error', fn)`    | constructor                | EventEmitter-style listener    |
| `quit?.()`           | `close()`                  | Optional method                |

> Warning
> The adapter does not support separate publisher and subscriber options. Both clients are created with the same `options` argument.

---

## **4. Browser Compatibility**

`RedisClusterAdapter` is not a browser client module.

### **Why**

| Reason                    | Detail                                                     |
| ------------------------- | ---------------------------------------------------------- |
| Redis dependency          | Imports `createClient` from `#redis`                       |
| Server-side rooms         | Manages server-side room membership                        |
| Socket object expectation | Room members must expose `rawSend(message)`                |
| Pub/Sub relay             | Requires Redis Pub/Sub infrastructure                      |
| No browser globals        | Does not use browser `WebSocket`; this is a server adapter |

Use browser client modules such as `RawSocketClient.js` or `DeterministicRTCClient.js` for client-side WebSocket behavior. Do not bundle `redis-adapter.js` into browser code.

---

## **5. Node/Server Compatibility**

This adapter is designed for server-side RawNode WebSocket deployments where multiple server processes need room broadcast relay through Redis.

### **Compatible Use Cases**

| Use Case                                     |                 Compatible? | Notes                             |
| -------------------------------------------- | --------------------------: | --------------------------------- |
| Single server process with local rooms       |                         Yes | Redis relay is optional overhead  |
| Multiple server processes sharing Redis      |                         Yes | Primary reason for this adapter   |
| Multiple namespaces using same Redis channel |                         Yes | Uses packet-level `nsp` filtering |
| Multiple deployments sharing Redis           | Yes, with separate prefixes | Prefix changes the channel        |
| Local diagnostics for room membership        |                         Yes | Presence APIs are local-only      |
| Direct cross-node socket routing             |                          No | No `direct()` method              |
| Distributed room member listing              |                          No | No Redis presence store           |
| Cluster-wide room size                       |                          No | `size(room)` is local only        |

---

## **6. Compatibility with `RoomManager`**

`RedisClusterAdapter` extends `RoomManager`.

```js
export class RedisClusterAdapter extends RoomManager
```

### **Inherited Room API**

| Method                | Scope         | Redis-Aware? |
| --------------------- | ------------- | -----------: |
| `join(room, socket)`  | Local process |           No |
| `leave(room, socket)` | Local process |           No |
| `leaveAll(socket)`    | Local process |           No |
| `has(room, socket)`   | Local process |           No |
| `size(room)`          | Local process |           No |
| `members(room)`       | Local process |           No |
| `allRooms()`          | Local process |           No |

### **Overridden Method**

| Method                                       | Scope                           | Redis-Aware? |
| -------------------------------------------- | ------------------------------- | -----------: |
| `broadcast(room, data, senderSocket = null)` | Local first, Redis relay second |          Yes |

### **Added Method**

| Method    | Purpose                                         |
| --------- | ----------------------------------------------- |
| `close()` | Best-effort Redis publisher/subscriber shutdown |

---

## **7. Compatibility with `EventSocket`**

`EventSocket` expects a room manager object with:

```js
join(room, socket)
leave(room, socket)
leaveAll(socket)
broadcast(room, message, senderSocket)
```

`RedisClusterAdapter` satisfies this shape because it extends `RoomManager` and overrides `broadcast()`.

### **EventSocket Integration Points**

| EventSocket Method                  | Room Manager Call                       |
| ----------------------------------- | --------------------------------------- |
| `socket.join(room)`                 | `this.rooms.join(room, this)`           |
| `socket.leave(room)`                | `this.rooms.leave(room, this)`          |
| `socket.leaveAll()`                 | `this.rooms.leaveAll(this)`             |
| `socket.to(room).emit(event, data)` | `this.rooms.broadcast(room, msg, this)` |

### **Important Behavior**

`socket.to(room).emit(...)` excludes the sender on the local node because it passes `this` as `senderSocket`.

```js
this.rooms.broadcast(room, msg, this);
```

Remote nodes receive the Redis relay through:

```js
super.broadcast(room, data, null);
```

So sender exclusion is not cluster-wide.

---

## **8. Compatibility with `RealtimeIO`**

The visible `RealtimeIO` source creates namespaces with a local `RoomManager`:

```js
this.rooms = new RoomManager();
```

Socket creation passes the namespace room manager into `EventSocket`:

```js
const socket = new EventSocket(coreConn, nsp.rooms, {
  // ...
});
```

Namespace room broadcasts call:

```js
this.rooms.broadcast(room, msg, null);
```

### **Confirmed**

| Integration Point                                |    Status |
| ------------------------------------------------ | --------: |
| Namespace has mutable `.rooms` property          | Confirmed |
| Namespace default is `RoomManager`               | Confirmed |
| New sockets receive `nsp.rooms`                  | Confirmed |
| `RedisClusterAdapter` is room-manager-compatible | Confirmed |
| Formal `io.adapter(...)` installer               | Not shown |
| Constructor option for Redis adapter             | Not shown |
| Automatic Redis adapter installation             | Not shown |

### **Manual Integration Pattern**

```js
import { RealtimeIO } from './src/ws/engine/RealtimeIO.js';
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const io = new RealtimeIO({ path: '/ws' });

const chat = io.of('/chat');

chat.rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: chat.name }
);
```

> Warning
> Replace `namespace.rooms` before sockets are created. Existing sockets keep the room manager object passed into their constructor.

---

## **9. Compatibility with `SocketIOSkin`**

The visible `SocketIOSkin` module wraps `RealtimeIO` and exposes compatibility methods such as:

```js
attach(httpServer)
plug(coreConn, req)
of(name)
use(fn)
to(room)
attachStun(udpServerOrSocket)
```

It constructs:

```js
this.io = new RealtimeIO(this.options);
```

The visible source does not show automatic Redis adapter wiring.

### **Confirmed**

| Surface                          | Redis Adapter Relationship                    |
| -------------------------------- | --------------------------------------------- |
| `skin.io`                        | Holds the underlying `RealtimeIO` instance    |
| `skin.of(name)`                  | Delegates to `this.io.of(name)`               |
| `skin.to(room)`                  | Delegates to default namespace room broadcast |
| Redis adapter auto-install       | Not shown                                     |
| Redis adapter constructor option | Not shown                                     |

### **Manual Pattern Through Skin**

```js
import { SocketIOSkin } from './src/ws/skins/events/index.js';
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const skin = new SocketIOSkin(httpServer, {
  path: '/ws'
});

const chat = skin.of('/chat');

chat.rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: chat.name }
);
```

---

## **10. Compatibility with WebRTC Signaling**

`WebRTCSignalingHub` has a cross-node path only when an adapter exposes a `direct()` method:

```js
if (adapter && typeof adapter.direct === 'function') {
  adapter.direct(...)
}
```

`RedisClusterAdapter` does not define `direct()`.

### **Result**

| Capability                                   |  Supported by `RedisClusterAdapter`? |
| -------------------------------------------- | -----------------------------------: |
| Room broadcast relay                         |                                  Yes |
| WebRTC room notification relay through rooms | Yes, when using room broadcast paths |
| Direct peer socket routing                   |                                   No |
| `adapter.direct(...)`                        |                                   No |
| Distributed peer/session lookup              |                                   No |
| WebRTC cross-node direct fallback            |                                   No |

If WebRTC signaling needs direct cross-node socket routing, this adapter alone is not sufficient.

---

## **11. Compatibility with Redis Cluster Client Implementations**

This WebSocket adapter calls:

```js
this.sub.subscribe(this.channel);
```

after the subscriber emits `ready`.

The provided Redis source includes a Redis cluster adapter whose `subscribe()` method throws:

```txt
RedisClusterAdapter does not support SUBSCRIBE. Configure a standalone redis.subscriber connection.
```

### **Practical Meaning**

| Redis Client Returned by `createClient(options)`      |  Compatible? | Reason                                                     |
| ----------------------------------------------------- | -----------: | ---------------------------------------------------------- |
| Standalone Pub/Sub-capable client                     |          Yes | Supports `subscribe()`                                     |
| Client emitting `(channel, payload)` `message` events |          Yes | Matches adapter handler                                    |
| Redis cluster client without `SUBSCRIBE` support      |           No | Adapter calls `sub.subscribe(this.channel)`                |
| Client requiring separate Pub/Sub API shape           | Not directly | Adapter expects `.subscribe(channel)` and `.on('message')` |

> Warning
> Because this adapter creates both clients with the same `options`, configurations that return a non-subscribing client for `sub` are incompatible with this module as written.

---

## **12. Stable Public API vs Internal Machinery**

### **Public Export**

| Symbol                | Type         | Stable?     |
| --------------------- | ------------ | ----------- |
| `RedisClusterAdapter` | Class export | ✅ Confirmed |

### **Public / Operational Methods**

| Method                                       | Source                         | Stable?                 |
| -------------------------------------------- | ------------------------------ | ----------------------- |
| `constructor(options, prefix, meta)`         | `RedisClusterAdapter`          | ✅ Confirmed             |
| `broadcast(room, data, senderSocket = null)` | `RedisClusterAdapter` override | ✅ Confirmed             |
| `close()`                                    | `RedisClusterAdapter`          | ✅ Confirmed             |
| `join(room, socket)`                         | inherited `RoomManager`        | ✅ Public by inheritance |
| `leave(room, socket)`                        | inherited `RoomManager`        | ✅ Public by inheritance |
| `leaveAll(socket)`                           | inherited `RoomManager`        | ✅ Public by inheritance |
| `has(room, socket)`                          | inherited `RoomManager`        | ✅ Public by inheritance |
| `size(room)`                                 | inherited `RoomManager`        | ✅ Public by inheritance |
| `members(room)`                              | inherited `RoomManager`        | ✅ Public by inheritance |
| `allRooms()`                                 | inherited `RoomManager`        | ✅ Public by inheritance |

### **Important Internals**

| Member                           | Purpose                              | Stability              |
| -------------------------------- | ------------------------------------ | ---------------------- |
| `_handleClusterPayload(payload)` | Internal Redis relay payload handler | Internal               |
| `_ready`                         | Internal readiness gate              | Internal by convention |
| `serverId`                       | Loop-protection identity             | Internal by convention |
| `pub`                            | Publisher Redis client               | Dependency field       |
| `sub`                            | Subscriber Redis client              | Dependency field       |

---

## **13. Frequently Asked Questions**

### **Q1. What does `RedisClusterAdapter` actually do?**

It keeps local room membership in memory through `RoomManager`, broadcasts locally first, and then publishes a Redis Pub/Sub packet so other server processes can rebroadcast the same raw message to their local room members.

---

### **Q2. Does it store room membership in Redis?**

No. The source comment explicitly describes the adapter as broadcast-only and says it does not implement distributed room presence. Methods like `size(room)`, `members(room)`, and `allRooms()` read only the local `RoomManager` map.

---

### **Q3. Why do local clients receive messages before Redis is ready?**

`broadcast()` starts with:

```js
super.broadcast(room, data, senderSocket);
```

Only after local delivery does it check:

```js
if (!this._ready) return;
```

So `_ready === false` stops Redis relay, not local delivery.

---

### **Q4. What is the default Redis channel?**

The default prefix is:

```js
'rawnode:'
```

The channel formula is:

```js
`${this.prefix}ws:rooms`
```

So the default channel is:

```txt
rawnode:ws:rooms
```

---

### **Q5. How do I isolate staging and production?**

Use different prefixes:

```js
const prodRooms = new RedisClusterAdapter(redisOptions, 'prod:', {
  namespace: '/'
});

const stagingRooms = new RedisClusterAdapter(redisOptions, 'staging:', {
  namespace: '/'
});
```

That produces different channels:

```txt
prod:ws:rooms
staging:ws:rooms
```

---

### **Q6. How does namespace filtering work?**

Outbound packets include:

```js
nsp: this.namespace
```

Inbound packets are ignored when:

```js
packet.nsp && packet.nsp !== this.namespace
```

A truthy mismatched namespace is rejected. A missing or falsy `nsp` is not rejected by this condition.

---

### **Q7. Is namespace filtering a security feature?**

No. It is a routing filter. A trusted publisher should include the correct `nsp`, but the adapter does not authenticate or sign packets. Keep Redis private to trusted server processes and validate room joins at the application layer.

---

### **Q8. Why are remote messages ignored when I broadcast an object?**

The remote handler requires:

```js
typeof room === 'string'
typeof data === 'string'
```

If you call:

```js
rooms.broadcast('lobby', { text: 'hello' });
```

local delivery may happen, but remote adapters reject the relay because `data` is not a string.

Use:

```js
rooms.broadcast('lobby', JSON.stringify(['chat', { text: 'hello' }]));
```

---

### **Q9. Does `senderSocket` exclude the sender across all nodes?**

No. `senderSocket` is a local object reference. It excludes the sender only during the publishing node’s local `super.broadcast(...)` call. Remote nodes rebroadcast with `senderSocket = null`.

---

### **Q10. Why does `size(room)` show only part of the room?**

Because `size(room)` is inherited from `RoomManager` and reads only the local `rooms` map. It does not query Redis or other nodes.

---

### **Q11. Does the adapter support acknowledgement callbacks over Redis?**

No. It relays raw broadcast strings only. It does not maintain ack callback maps, response channels, request IDs, or distributed RPC state.

---

### **Q12. Does `close()` clear rooms?**

No. `close()` only calls optional Redis client quit methods:

```js
this.pub.quit?.();
this.sub.quit?.();
```

It does not clear `this.rooms`, unsubscribe explicitly, remove listeners, set `_ready = false`, or await shutdown.

---

### **Q13. Does the adapter emit `ready`, `error`, or `close` events?**

No. It does not expose adapter-level events. It listens to Redis client events internally and registers no-op Redis `error` handlers.

---

### **Q14. Why are Redis errors not visible?**

The constructor registers:

```js
this.pub.on('error', () => {});
this.sub.on('error', () => {});
```

This prevents unhandled Redis client `error` events from crashing the process, but it also means application code does not receive those errors through this adapter.

---

### **Q15. Can I use this adapter for WebRTC cross-node direct signaling?**

Not by itself. `RedisClusterAdapter` does not implement `direct()`. The WebRTC signaling hub only attempts cross-node direct delivery when an adapter has a `direct()` function.

---

### **Q16. Can I use a Redis cluster client?**

Only if the client returned by `createClient(options)` supports the exact Pub/Sub methods this module calls. The provided Redis source includes a cluster adapter whose `subscribe()` throws an unsupported-subscribe error, so that client shape is not compatible with this WebSocket adapter’s subscriber path.

---

### **Q17. Can I use one adapter for multiple namespaces?**

The adapter itself has one `namespace` property. For RawNode namespace alignment, use one adapter per namespace:

```js
const chat = io.of('/chat');
chat.rooms = new RedisClusterAdapter(redisOptions, 'rawnode:', {
  namespace: chat.name
});
```

---

### **Q18. Does inbound Redis relay republish back to Redis?**

No. `_handleClusterPayload()` calls:

```js
super.broadcast(room, data, null);
```

It does not call:

```js
this.broadcast(room, data, null);
```

This avoids relay recursion.

---

### **Q19. What happens if Redis publishes malformed JSON?**

The inbound handler catches the parse error and ignores the payload silently. It emits no adapter event and logs nothing.

---

### **Q20. What should a normal room broadcast payload look like?**

For the RawNode events skin, use a serialized event packet:

```js
const msg = JSON.stringify(['chat:message', {
  text: 'hello'
}]);

rooms.broadcast('lobby', msg);
```

That keeps `data` as a string for remote relay.

---

## **14. Reference Appendix — Constructor**

### **Signature**

```js
new RedisClusterAdapter(options = {}, prefix = 'rawnode:', meta = {})
```

### **Parameters**

| Parameter        | Type     |      Default | Meaning                                                  |
| ---------------- | -------- | -----------: | -------------------------------------------------------- |
| `options`        | `Object` |         `{}` | Passed to `createClient(options)` for both Redis clients |
| `prefix`         | `string` | `'rawnode:'` | Prefix used to compute Redis channel                     |
| `meta`           | `Object` |         `{}` | Metadata object                                          |
| `meta.namespace` | `string` |        `'/'` | Namespace stored as `this.namespace`                     |

### **Initialized Fields**

| Field       | Value                     |   |      |
| ----------- | ------------------------- | - | ---- |
| `options`   | constructor `options`     |   |      |
| `prefix`    | constructor `prefix`      |   |      |
| `namespace` | `meta.namespace           |   | '/'` |
| `serverId`  | random base-36 substring  |   |      |
| `channel`   | `` `${prefix}ws:rooms` `` |   |      |
| `pub`       | `createClient(options)`   |   |      |
| `sub`       | `createClient(options)`   |   |      |
| `_ready`    | `false`                   |   |      |

---

## **15. Reference Appendix — Methods**

| Method                                       | Defined In            | Purpose                                      | Return      |
| -------------------------------------------- | --------------------- | -------------------------------------------- | ----------- |
| `broadcast(room, data, senderSocket = null)` | `RedisClusterAdapter` | Local broadcast, then Redis relay when ready | `undefined` |
| `close()`                                    | `RedisClusterAdapter` | Best-effort Redis client shutdown            | `undefined` |
| `_handleClusterPayload(payload)`             | `RedisClusterAdapter` | Internal inbound Redis packet handling       | `undefined` |
| `join(room, socket)`                         | `RoomManager`         | Add local room member                        | `undefined` |
| `leave(room, socket)`                        | `RoomManager`         | Remove local room member                     | `undefined` |
| `leaveAll(socket)`                           | `RoomManager`         | Remove socket from all local rooms           | `undefined` |
| `has(room, socket)`                          | `RoomManager`         | Check local room membership                  | `boolean`   |
| `size(room)`                                 | `RoomManager`         | Count local room members                     | `number`    |
| `members(room)`                              | `RoomManager`         | Return local room members                    | `Array`     |
| `allRooms()`                                 | `RoomManager`         | Return local room keys                       | `Array`     |

---

## **16. Reference Appendix — Redis Relay Packet**

### **Outbound Packet**

```js
{
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
}
```

### **Serialized Form**

```js
const packet = JSON.stringify({
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
});
```

### **Published To**

```js
this.pub.publish(this.channel, packet);
```

### **Channel Formula**

```js
this.channel = `${this.prefix}ws:rooms`;
```

### **Inbound Acceptance Rules**

| Rule                                                   | Required? |
| ------------------------------------------------------ | --------: |
| payload parses as JSON                                 |       Yes |
| `packet.senderServer !== this.serverId`                |       Yes |
| `packet.nsp` absent/falsy or equal to `this.namespace` |       Yes |
| `typeof packet.room === 'string'`                      |       Yes |
| `typeof packet.data === 'string'`                      |       Yes |

---

## **17. Reference Appendix — Close Codes Mentioned by Adjacent Layers**

`RedisClusterAdapter` does not close WebSocket connections itself. Adjacent RawNode layers may close connections as a consequence of buffering, middleware, or authorization behavior.

| Close Code | Reason                                     | Source Layer                                      |
| ---------: | ------------------------------------------ | ------------------------------------------------- |
|     `1013` | `'Backpressure overflow'`                  | `EventSocket` outbound buffer guard               |
|     `1013` | `'Backpressure: outgoing buffer overflow'` | Core `WebSocketConnection` outgoing queue guard   |
|     `1008` | `'Middleware overflow'`                    | `EventSocket` paused inbound buffer guard         |
|     `1008` | `'Unauthorized'`                           | `RealtimeIO` middleware authorization failure     |
|     `1008` | `'Unknown namespace'`                      | `RealtimeIO` when dynamic namespaces are disabled |

> Note
> These close behaviors are not implemented by `redis-adapter.js`; they are relevant because room broadcasts eventually call socket send paths.

---

## **18. Reference Appendix — Exact Error / Reason Strings from Related Paths**

| String                                                                                                  | Where It Applies                                 |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `'Backpressure overflow'`                                                                               | `EventSocket` disconnect reason                  |
| `'Backpressure: outgoing buffer overflow'`                                                              | Core connection close reason                     |
| `'Middleware overflow'`                                                                                 | `EventSocket` disconnect reason                  |
| `'Unauthorized'`                                                                                        | `RealtimeIO` authorization failure close reason  |
| `'Unknown namespace'`                                                                                   | `RealtimeIO` namespace denial close reason       |
| `Event "<event>" is reserved and cannot be emitted directly.`                                           | `EventSocket.emit()` reserved outbound guard     |
| `'RedisClusterAdapter does not support SUBSCRIBE. Configure a standalone redis.subscriber connection.'` | External Redis cluster adapter subscribe failure |

---

## **19. Reference Appendix — Feature Support Matrix**

| Feature                          | Supported? | Notes                                  |
| -------------------------------- | ---------: | -------------------------------------- |
| Local room membership            |      ✅ Yes | Inherited from `RoomManager`           |
| Local room broadcast             |      ✅ Yes | Inherited and called first             |
| Redis Pub/Sub broadcast relay    |      ✅ Yes | After `_ready === true`                |
| Single Redis channel per adapter |      ✅ Yes | `${prefix}ws:rooms`                    |
| Namespace field in packet        |      ✅ Yes | `nsp: this.namespace`                  |
| Loop protection                  |      ✅ Yes | Ignores same `senderServer`            |
| Malformed payload ignore         |      ✅ Yes | Caught silently                        |
| Redis error no-op handlers       |      ✅ Yes | Prevents unhandled `error` crash       |
| Distributed presence             |       ❌ No | Explicitly not implemented             |
| Cluster-wide `size()`            |       ❌ No | Local only                             |
| Cluster-wide `members()`         |       ❌ No | Local only                             |
| Direct socket routing            |       ❌ No | No `direct()` method                   |
| Ack relay                        |       ❌ No | No ack routing state                   |
| Binary relay                     |       ❌ No | Inbound `data` must be string          |
| Adapter events                   |       ❌ No | No `ready`, `error`, or `close` events |
| Awaited close                    |       ❌ No | `quit()` results not awaited           |
| Redis payload authentication     |       ❌ No | External responsibility                |
| Event schema validation          |       ❌ No | `data` is opaque string                |

---

## **20. Final Quality Gate**

| Required Category                    | Covered in Document Set |
| ------------------------------------ | ----------------------: |
| Title and module summary             |               ✅ Covered |
| When to use vs not use               |               ✅ Covered |
| Mental model and lifecycle           |               ✅ Covered |
| ASCII flow diagram                   |               ✅ Covered |
| Quick start                          |               ✅ Covered |
| Exhaustive API reference             |               ✅ Covered |
| Export table                         |               ✅ Covered |
| Constructor and option defaults      |               ✅ Covered |
| Public API and inherited API         |               ✅ Covered |
| Redis Pub/Sub relay behavior         |               ✅ Covered |
| Local presence limitations           |               ✅ Covered |
| 8+ recipes                           |               ✅ Covered |
| Performance and optimization         |               ✅ Covered |
| Debugging/troubleshooting matrix     |               ✅ Covered |
| Security/safety notes                |               ✅ Covered |
| Compatibility/runtime assumptions    |               ✅ Covered |
| FAQ with 8+ direct questions         |               ✅ Covered |
| Reference appendix                   |               ✅ Covered |
| Explicit non-features                |               ✅ Covered |
| No invented distributed presence API |             ✅ Confirmed |
| No invented direct routing API       |             ✅ Confirmed |
| No invented adapter installer        |             ✅ Confirmed |

---

## **21. Chapter 10 Key Takeaways**

| Topic                | Confirmed Behavior                                 |
| -------------------- | -------------------------------------------------- |
| Module type          | Server-side ESM module                             |
| Main export          | `RedisClusterAdapter`                              |
| Base class           | `RoomManager`                                      |
| Redis clients        | Two clients from `createClient(options)`           |
| Redis channel        | `${prefix}ws:rooms`                                |
| Default channel      | `rawnode:ws:rooms`                                 |
| Default namespace    | `'/'`                                              |
| Relay readiness      | `_ready` set by subscriber `ready` event           |
| Local delivery       | Always first                                       |
| Remote delivery      | Valid Redis payload rebroadcasts locally only      |
| Payload requirements | String `room`, string `data`                       |
| Namespace filtering  | Conditional on truthy `packet.nsp`                 |
| Loop protection      | `senderServer === serverId` ignored                |
| Presence             | Local-only                                         |
| Direct routing       | Not implemented                                    |
| Ack relay            | Not implemented                                    |
| Error visibility     | Redis errors and malformed payloads are silent     |
| Shutdown             | Best-effort `quit?.()` calls only                  |
| Best use case        | Cross-node room broadcast relay over trusted Redis |

---

Reply: “Begin Chapter 11” to continue.

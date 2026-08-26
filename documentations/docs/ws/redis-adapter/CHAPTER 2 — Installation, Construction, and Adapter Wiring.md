# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 2 — Installation, Construction, and Adapter Wiring**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Summary**

This chapter documents how to import, construct, and wire `RedisClusterAdapter` safely. The adapter is a `RoomManager` subclass that creates two Redis clients through `createClient(options)`, stores a namespace and channel prefix, subscribes to one Redis Pub/Sub channel after the subscriber emits `ready`, and uses inherited local room behavior for immediate room delivery. Cross-node relay happens only after `_ready` becomes `true`. 

---

## **2. Importing the Adapter**

### **2.1 Direct module import**

Use the module directly when documenting or testing this file in isolation:

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';
```

### **2.2 Entrypoint export**

The WebSocket package entrypoint also exports `RedisClusterAdapter`:

```js
export { RedisClusterAdapter } from './skins/events/redis-adapter.js';
```

A local project import through the WebSocket entrypoint may look like this:

```js
import { RedisClusterAdapter } from './src/ws/index.js';
```

> Warning
> Do not assume the external package specifier, such as `'rawnode-websocket'`, unless package metadata confirms that `src/ws/index.js` is the published entrypoint.

---

## **3. Constructor Signature**

```js
new RedisClusterAdapter(options = {}, prefix = 'rawnode:', meta = {})
```

### **Constructor Parameters**

| Parameter        | Type     |      Default | Meaning                                                           | Notes                                                                            |
| ---------------- | -------- | -----------: | ----------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `options`        | `Object` |         `{}` | Passed directly to `createClient(options)` for both Redis clients | The adapter stores it as `this.options` but does not interpret individual fields |
| `prefix`         | `string` | `'rawnode:'` | Prefix used to build the Pub/Sub channel                          | Final channel is `${prefix}ws:rooms`                                             |
| `meta`           | `Object` |         `{}` | Metadata object for adapter scope                                 | Only `meta.namespace` is read                                                    |
| `meta.namespace` | `string` |        `'/'` | Namespace used in published packets and receive-side filtering    | Falsy values fall back to `'/'`                                                  |

The JSDoc comment describes `options` as Redis connection options such as `{ host, port, password, ... }`, but executable code only passes the object through to `createClient(options)` twice. 

---

## **4. Construction Flow**

When constructed, the adapter performs this sequence:

```txt
new RedisClusterAdapter(options, prefix, meta)
 ├─ super()
 │  └─ initializes RoomManager local room map
 ├─ stores options, prefix, namespace
 ├─ generates serverId
 ├─ computes Redis channel
 ├─ creates publisher client with createClient(options)
 ├─ creates subscriber client with createClient(options)
 ├─ initializes _ready = false
 ├─ attaches sub "ready" listener
 ├─ attaches sub "message" listener
 ├─ attaches pub "error" no-op listener
 └─ attaches sub "error" no-op listener
```

The constructor calls `super()`, and the inherited `RoomManager` constructor initializes:

```js
this.rooms = new Map(); // room -> Set<EventSocket>
```

That inherited map remains the source of local room membership. 

---

## **5. Constructed Fields**

| Field       | Initialized As                            |             Publicly Reachable? | Purpose                                               |     |                                   |
| ----------- | ----------------------------------------- | ------------------------------: | ----------------------------------------------------- | --- | --------------------------------- |
| `options`   | Constructor `options`                     |                             Yes | Stores the Redis options object                       |     |                                   |
| `prefix`    | Constructor `prefix`                      |                             Yes | Used to compute the Redis channel                     |     |                                   |
| `namespace` | `meta.namespace                           |                                 | '/'`                                                  | Yes | Namespace scope for relay packets |
| `serverId`  | `Math.random().toString(36).substr(2, 9)` |                             Yes | Loop-protection identity for this adapter instance    |     |                                   |
| `channel`   | `` `${this.prefix}ws:rooms` ``            |                             Yes | Redis Pub/Sub channel                                 |     |                                   |
| `pub`       | `createClient(options)`                   |                             Yes | Redis publishing client                               |     |                                   |
| `sub`       | `createClient(options)`                   |                             Yes | Redis subscribing client                              |     |                                   |
| `_ready`    | `false`                                   | Yes, but internal by convention | Enables Redis publish only after subscriber readiness |     |                                   |

> Warning
> These fields are assigned as normal object properties, but the source does not explicitly mark all of them as stable API. Treat `options`, `prefix`, `namespace`, and `channel` as useful operational fields. Treat `pub`, `sub`, `_ready`, and `serverId` as implementation details unless your application intentionally relies on this module’s internals.

---

## **6. Redis Dependency Wiring**

The module imports Redis functionality like this:

```js
import { createClient } from '#redis';
import { RedisConnection } from '#redis/core/connection.js';
import { encodeCommand } from '#redis/utils/encoders.js';
```

Only `createClient` is used by executable code. `RedisConnection` and `encodeCommand` are imported but never referenced afterward. 

### **Redis Client Capabilities Required by This Adapter**

The adapter assumes the objects returned by `createClient(options)` expose these methods/events:

| Client | Capability Used             | Where Used                 | Required Shape                                 |
| ------ | --------------------------- | -------------------------- | ---------------------------------------------- |
| `pub`  | `.publish(channel, packet)` | `broadcast()`              | Method callable with channel and string packet |
| `pub`  | `.on('error', fn)`          | constructor                | Event emitter style error listener             |
| `pub`  | `.quit?.()`                 | `close()`                  | Optional method                                |
| `sub`  | `.on('ready', fn)`          | constructor                | Event emitter style readiness listener         |
| `sub`  | `.subscribe(channel)`       | subscriber `ready` handler | Method callable with channel                   |
| `sub`  | `.on('message', fn)`        | constructor                | Event emitter style message listener           |
| `sub`  | `.on('error', fn)`          | constructor                | Event emitter style error listener             |
| `sub`  | `.quit?.()`                 | `close()`                  | Optional method                                |

> Note
> The adapter itself does not call `connect()`, `disconnect()`, `authenticate()`, or `select()`. Any connection lifecycle behavior is delegated to the Redis client returned by `createClient(options)`.

---

## **7. Redis Options Are Pass-Through**

`options` is not normalized by this module.

```js
this.options = options;

this.pub = createClient(options);
this.sub = createClient(options);
```

The adapter does not inspect:

| Option          | Interpreted by Redis Adapter? |
| --------------- | ----------------------------: |
| `host`          |                            No |
| `port`          |                            No |
| `password`      |                            No |
| `driver`        |                            No |
| `nodes`         |                            No |
| `sentinels`     |                            No |
| `autoConnect`   |                            No |
| `lazyConnect`   |                            No |
| `retryStrategy` |                            No |
| `pubsub`        |                            No |
| `publisher`     |                            No |

Those fields may be meaningful to `#redis`, but this module only forwards the object.

### **Example: Standalone Redis-Style Options**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter({
  host: '127.0.0.1',
  port: 6379
});
```

### **Example: Explicit Prefix and Namespace**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter(
  {
    host: '127.0.0.1',
    port: 6379
  },
  'prod:',
  {
    namespace: '/chat'
  }
);

console.log(rooms.channel);   // "prod:ws:rooms"
console.log(rooms.namespace); // "/chat"
```

---

## **8. Prefix and Channel Computation**

The channel is computed once during construction:

```js
this.channel = `${this.prefix}ws:rooms`;
```

| `prefix` Argument | Resulting `channel` |
| ----------------- | ------------------- |
| omitted           | `rawnode:ws:rooms`  |
| `'rawnode:'`      | `rawnode:ws:rooms`  |
| `'prod:'`         | `prod:ws:rooms`     |
| `'tenant-a:'`     | `tenant-a:ws:rooms` |
| `''`              | `ws:rooms`          |

> Tip
> Use different prefixes to isolate deployments that share the same Redis server but should not exchange room broadcasts.

---

## **9. Namespace Metadata Wiring**

The namespace is computed as:

```js
this.namespace = meta.namespace || '/';
```

That namespace is included in every published packet:

```js
{
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
}
```

Remote adapter instances use `packet.nsp` to decide whether to ignore a message:

```js
if (packet.nsp && packet.nsp !== this.namespace) return;
```

### **Namespace Behavior**

| Local Namespace | Incoming `packet.nsp` | Result                                          |
| --------------- | --------------------- | ----------------------------------------------- |
| `'/'`           | `'/'`                 | Accepted                                        |
| `'/chat'`       | `'/chat'`             | Accepted                                        |
| `'/chat'`       | `'/admin'`            | Ignored                                         |
| `'/chat'`       | missing / falsy       | Accepted if `room` and `data` are valid strings |

> Warning
> The receive-side namespace check only rejects when `packet.nsp` is truthy and different. A malformed or legacy packet without `nsp` can still pass the namespace check if `room` and `data` are strings.

---

## **10. Readiness Wiring**

The adapter starts with:

```js
this._ready = false;
```

Then it listens for subscriber readiness:

```js
this.sub.on('ready', () => {
  this._ready = true;
  this.sub.subscribe(this.channel);
});
```

### **Readiness Effects**

| State                      | Local Broadcast | Redis Publish |                               Redis Subscribe |
| -------------------------- | --------------: | ------------: | --------------------------------------------: |
| before `sub` emits `ready` |             Yes |            No |                Not yet called by this adapter |
| after `sub` emits `ready`  |             Yes |           Yes | `sub.subscribe(this.channel)` has been called |

> Note
> There is no public `ready` event emitted by `RedisClusterAdapter` itself. The internal `_ready` flag is changed only by the subscriber client’s `ready` event.

---

## **11. Subscriber Message Wiring**

The constructor attaches:

```js
this.sub.on('message', (channel, payload) => {
  if (channel !== this.channel) return;
  this._handleClusterPayload(payload);
});
```

Only messages received on the adapter’s exact `channel` are processed. Other channels are ignored.

### **Message Handler Contract**

| Input                      | Behavior                                                         |
| -------------------------- | ---------------------------------------------------------------- |
| `channel !== this.channel` | Ignored                                                          |
| `channel === this.channel` | Payload passed to `_handleClusterPayload(payload)`               |
| malformed JSON payload     | Ignored inside `_handleClusterPayload()`                         |
| same `senderServer`        | Ignored for loop protection                                      |
| mismatched `nsp`           | Ignored when `packet.nsp` is truthy                              |
| non-string `room`          | Ignored                                                          |
| non-string `data`          | Ignored                                                          |
| valid packet               | Local room broadcast through `super.broadcast(room, data, null)` |

---

## **12. Error Listener Wiring**

The constructor attaches no-op error listeners:

```js
this.pub.on('error', () => {});
this.sub.on('error', () => {});
```

This means Redis client errors do not crash the process through unhandled EventEmitter `error` events, but the adapter also does not surface those errors to application code.

| Error Source                      | Adapter Behavior |
| --------------------------------- | ---------------- |
| publisher client `error`          | swallowed        |
| subscriber client `error`         | swallowed        |
| publish call throws synchronously | swallowed        |
| malformed cluster payload         | swallowed        |
| `quit()` throws in `close()`      | swallowed        |

> Warning
> This adapter is intentionally quiet. For production observability, wrap or instrument the Redis clients returned by `createClient(options)` outside this module if you need logs, metrics, alerts, or health checks.

---

## **13. Local Room Contract**

Because `RedisClusterAdapter` extends `RoomManager`, sockets added to rooms must satisfy the same local broadcast contract as `RoomManager.broadcast()`:

```js
socket.rawSend(message);
```

The inherited broadcast method:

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

So any socket joined into this adapter must expose `rawSend(message)`. 

### **Minimal Socket-Compatible Object**

```js
const socket = {
  rawSend(message) {
    console.log('send to client:', message);
  }
};
```

### **Basic Local Wiring**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/' }
);

const socket = {
  rawSend(message) {
    console.log('client received:', message);
  }
};

rooms.join('lobby', socket);
rooms.broadcast('lobby', JSON.stringify(['chat', { text: 'hello' }]));
```

This works locally even before Redis readiness because `broadcast()` calls `super.broadcast(...)` before checking `_ready`. 

---

## **14. EventSocket-Compatible Wiring**

`EventSocket` receives a `rooms` dependency in its constructor:

```js
new EventSocket(conn, rooms, options = {})
```

Its `join(room)`, `leave(room)`, `leaveAll()`, and `to(room).emit(...)` methods delegate to that `rooms` object:

```js
this.rooms.join(room, this);
this.rooms.leave(room, this);
this.rooms.leaveAll(this);
this.rooms.broadcast(room, msg, this);
```

Because `RedisClusterAdapter` inherits the `RoomManager` API and overrides `broadcast()`, it can serve as the `rooms` dependency for `EventSocket`-style room operations.  

```js
import { EventSocket } from './src/ws/skins/events/socket.js';
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/chat' }
);

// `conn` must be a WebSocketConnection-like object used by EventSocket.
// This example shows dependency shape only.
const eventSocket = new EventSocket(conn, rooms);

eventSocket.join('room:1');
eventSocket.to('room:1').emit('chat:message', { text: 'hello' });
```

> Warning
> This module does not create `EventSocket` instances and does not attach itself automatically to `RealtimeIO`. It only provides a room-manager-compatible adapter.

---

## **15. RealtimeIO Wiring Boundary**

`RealtimeIO` internally constructs a `RoomManager` for each namespace:

```js
this.rooms = new RoomManager();
```

The visible `RealtimeIO` source does not show a constructor option or public method that automatically installs `RedisClusterAdapter` into namespaces. Its namespace broadcast path calls `this.rooms.broadcast(...)`, and socket room operations use the namespace’s room manager. 

### **Confirmed**

| Integration Point                                             | Confirmed by Source |
| ------------------------------------------------------------- | ------------------- |
| Namespaces have a `.rooms` manager                            | Yes                 |
| Namespace room broadcast delegates to `.rooms.broadcast(...)` | Yes                 |
| `EventSocket` receives a `rooms` dependency                   | Yes                 |
| `RedisClusterAdapter` is `RoomManager`-compatible             | Yes                 |
| `RealtimeIO` constructor accepts `adapter` option             | ❌ Not shown         |
| `RealtimeIO` automatically installs `RedisClusterAdapter`     | ❌ Not shown         |
| `SocketIOSkin` automatically installs `RedisClusterAdapter`   | ❌ Not shown         |

> Warning
> Do not document automatic cluster adapter installation for `RealtimeIO` or `SocketIOSkin` unless source code adds that wiring. In the visible source, this adapter is constructible and room-compatible, but not auto-installed by the engine.

---

## **16. Safe Manual Namespace Replacement Pattern**

Because the namespace object exposes a `rooms` property in source, an application may manually replace it after obtaining a namespace. This is a manual integration pattern, not a built-in adapter API.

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

  socket.on('chat', (data) => {
    socket.to('lobby').emit('chat', data);
  });
});
```

### **Gotchas**

| Gotcha                                                            | Explanation                                                                   |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Existing sockets keep the room manager they were constructed with | Replace `rooms` before sockets are created                                    |
| Replacing `rooms` is not a documented `RealtimeIO` method         | The visible source exposes a property, not a formal adapter installer         |
| Distributed presence remains unavailable                          | `members()`, `size()`, and `allRooms()` remain local to that adapter instance |
| Remote relay requires Redis readiness                             | `_ready` must become `true` before publishes occur                            |

---

## **17. Wiring Multiple Namespaces**

Create one adapter per namespace when namespace isolation matters.

```js
import { RealtimeIO } from './src/ws/engine/RealtimeIO.js';
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const io = new RealtimeIO({ path: '/ws' });

const chat = io.of('/chat');
chat.rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/chat' }
);

const admin = io.of('/admin');
admin.rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/admin' }
);
```

Both adapters use the same Redis channel by default:

```txt
rawnode:ws:rooms
```

The namespace field in each packet determines whether the receiving adapter accepts or ignores the broadcast.

---

## **18. Wiring Multiple Deployments**

Use different prefixes when multiple unrelated deployments share Redis.

```js
const productionRooms = new RedisClusterAdapter(
  { host: 'redis.internal', port: 6379 },
  'prod:',
  { namespace: '/' }
);

const stagingRooms = new RedisClusterAdapter(
  { host: 'redis.internal', port: 6379 },
  'staging:',
  { namespace: '/' }
);
```

| Adapter           | Channel            |
| ----------------- | ------------------ |
| `productionRooms` | `prod:ws:rooms`    |
| `stagingRooms`    | `staging:ws:rooms` |

Because the constructor computes the channel from `prefix`, these two adapters do not listen on the same Redis Pub/Sub channel.

---

## **19. Shutdown Wiring**

Call `close()` when the adapter is no longer needed:

```js
rooms.close();
```

The method performs best-effort Redis cleanup:

```js
close() {
  try { this.pub.quit?.(); } catch {}
  try { this.sub.quit?.(); } catch {}
}
```

### **Close Behavior**

| Cleanup Step                  | Implemented? |
| ----------------------------- | -----------: |
| Calls publisher `.quit?.()`   |          Yes |
| Calls subscriber `.quit?.()`  |          Yes |
| Catches synchronous errors    |          Yes |
| Awaits async quit completion  |           No |
| Clears local rooms            |           No |
| Removes Redis event listeners |           No |
| Sets `_ready = false`         |           No |
| Emits an adapter close event  |           No |

> Tip
> If your Redis client’s `quit()` returns a Promise, this adapter does not await it. For strict graceful shutdown, coordinate Redis client shutdown at the application layer or adapt `close()` externally.

---

## **20. Construction Examples**

### **20.1 Default Adapter**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter();
```

Equivalent constructor values:

```js
new RedisClusterAdapter({}, 'rawnode:', {});
```

Resulting defaults:

| Field       | Value                            |
| ----------- | -------------------------------- |
| `options`   | `{}`                             |
| `prefix`    | `'rawnode:'`                     |
| `namespace` | `'/'`                            |
| `channel`   | `'rawnode:ws:rooms'`             |
| `_ready`    | `false` until subscriber `ready` |

---

### **20.2 Redis Host/Port With Default Channel**

```js
const rooms = new RedisClusterAdapter({
  host: '127.0.0.1',
  port: 6379
});
```

The adapter passes the object directly to both Redis clients.

---

### **20.3 Tenant-Isolated Prefix**

```js
const rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'tenant:alpha:',
  { namespace: '/' }
);

console.log(rooms.channel); // "tenant:alpha:ws:rooms"
```

---

### **20.4 Namespace-Scoped Adapter**

```js
const chatRooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/chat' }
);
```

Published packets include:

```js
{
  senderServer: chatRooms.serverId,
  nsp: '/chat',
  room,
  data
}
```

---

### **20.5 Local-Only Behavior Before Redis Ready**

```js
const rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/' }
);

const a = { rawSend: (msg) => console.log('A:', msg) };
const b = { rawSend: (msg) => console.log('B:', msg) };

rooms.join('lobby', a);
rooms.join('lobby', b);

// Local delivery happens immediately.
// Redis relay is skipped until rooms._ready becomes true.
rooms.broadcast('lobby', JSON.stringify(['notice', { ok: true }]));
```

---

## **21. Adapter Wiring Checklist**

| Check                                                |   Required? | Why                                       |
| ---------------------------------------------------- | ----------: | ----------------------------------------- |
| Redis client factory available at `#redis`           |         Yes | Constructor calls `createClient(options)` |
| Publisher supports `.publish(channel, message)`      |         Yes | `broadcast()` uses it after readiness     |
| Subscriber emits `ready`                             |         Yes | `_ready` is set only from this event      |
| Subscriber supports `.subscribe(channel)`            |         Yes | Called inside `ready` handler             |
| Subscriber emits `message` with `(channel, payload)` |         Yes | Relay receive path depends on this shape  |
| Room members expose `rawSend(message)`               |         Yes | Inherited local broadcast requires it     |
| `data` is a string for cross-node relay              |         Yes | Remote handler ignores non-string `data`  |
| `room` is a string                                   |         Yes | Remote handler ignores non-string `room`  |
| Use one namespace value per logical namespace        | Recommended | Prevents cross-namespace delivery         |
| Use one prefix per environment/tenant group          | Recommended | Prevents cross-deployment delivery        |
| Call `close()` during shutdown                       | Recommended | Best-effort Redis client cleanup          |

---

## **22. Chapter 2 Key Takeaways**

| Topic                   | Confirmed Behavior                                                      |   |      |
| ----------------------- | ----------------------------------------------------------------------- | - | ---- |
| Constructor             | `new RedisClusterAdapter(options = {}, prefix = 'rawnode:', meta = {})` |   |      |
| Redis clients           | Creates two clients: `pub` and `sub`                                    |   |      |
| Options                 | Stored and passed through, not interpreted                              |   |      |
| Prefix                  | Computes `${prefix}ws:rooms`                                            |   |      |
| Namespace               | Uses `meta.namespace                                                    |   | '/'` |
| Readiness               | `_ready` becomes `true` on subscriber `ready`                           |   |      |
| Subscription            | `sub.subscribe(this.channel)` runs after subscriber readiness           |   |      |
| Local delivery          | Works before Redis readiness                                            |   |      |
| Redis relay             | Skipped until `_ready === true`                                         |   |      |
| Room dependency         | Members must expose `rawSend(message)`                                  |   |      |
| RealtimeIO auto-install | ❌ Not shown in visible source                                           |   |      |
| Cleanup                 | `close()` calls optional `quit()` methods, best-effort only             |   |      |

---

Reply: “Begin Chapter 3” to continue.

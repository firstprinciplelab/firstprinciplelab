# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 3 — Public API Reference**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Summary**

This chapter is the formal API reference for `src/ws/skins/events/redis-adapter.js`. The module exports one class, `RedisClusterAdapter`, which extends `RoomManager`. Its public behavior is a combination of inherited local room-management methods and an overridden `broadcast()` method that performs local delivery first, then publishes a relay packet to Redis when the subscriber client has reached `_ready === true`. The adapter also exposes `close()` for best-effort Redis client shutdown. 

---

## **2. Export Table**

| Export                | Type                        | Purpose                                               | Stable?                   |
| --------------------- | --------------------------- | ----------------------------------------------------- | ------------------------- |
| `RedisClusterAdapter` | `class extends RoomManager` | Local room manager with Redis Pub/Sub broadcast relay | ✅ Confirmed public export |

The module has no default export.

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';
```

The WebSocket entrypoint also re-exports the adapter:

```js
export { RedisClusterAdapter } from './skins/events/redis-adapter.js';
```

---

## **3. Class: `RedisClusterAdapter`**

### **3.1 Declaration**

```js
export class RedisClusterAdapter extends RoomManager
```

`RedisClusterAdapter` inherits room membership behavior from `RoomManager`, then overrides `broadcast()` to add Redis Pub/Sub relay after local delivery.  

---

## **4. Constructor Reference**

### **Signature**

```js
new RedisClusterAdapter(options = {}, prefix = 'rawnode:', meta = {})
```

### **Parameters**

| Parameter        | Type     |      Default | Meaning                                                    | Notes                                                     |
| ---------------- | -------- | -----------: | ---------------------------------------------------------- | --------------------------------------------------------- |
| `options`        | `Object` |         `{}` | Redis client options passed to `createClient(options)`     | Stored as `this.options`; not interpreted by this adapter |
| `prefix`         | `string` | `'rawnode:'` | Prefix used to compute the Redis Pub/Sub channel           | Final channel is `${prefix}ws:rooms`                      |
| `meta`           | `Object` |         `{}` | Adapter metadata object                                    | Only `meta.namespace` is read                             |
| `meta.namespace` | `string` |        `'/'` | Namespace scope for published and received cluster packets | Falsy values fall back to `'/'`                           |

### **Return Value**

Constructors return a new `RedisClusterAdapter` instance.

### **Construction Side Effects**

| Side Effect                             | Confirmed Behavior                                                   |
| --------------------------------------- | -------------------------------------------------------------------- |
| Initializes local room map              | Calls `super()`, which initializes `this.rooms = new Map()`          |
| Stores constructor inputs               | Sets `this.options`, `this.prefix`, `this.namespace`                 |
| Creates a server identity               | Sets `this.serverId` using `Math.random().toString(36).substr(2, 9)` |
| Computes Redis channel                  | Sets `this.channel = `${this.prefix}ws:rooms``                       |
| Creates Redis clients                   | Calls `createClient(options)` twice: once for `pub`, once for `sub`  |
| Registers subscriber `ready` listener   | Sets `_ready = true` and subscribes to `this.channel`                |
| Registers subscriber `message` listener | Filters by channel and calls `_handleClusterPayload(payload)`        |
| Registers Redis error listeners         | Adds no-op `error` listeners to `pub` and `sub`                      |

### **State Initialized by Constructor**

| Field       | Initial Value                  | Purpose                   | Stable?                   |                 |                   |
| ----------- | ------------------------------ | ------------------------- | ------------------------- | --------------- | ----------------- |
| `rooms`     | `new Map()` from `RoomManager` | Local room membership map | Public by inheritance     |                 |                   |
| `options`   | Constructor `options`          | Stored Redis options      | Operational field         |                 |                   |
| `prefix`    | Constructor `prefix`           | Channel prefix            | Operational field         |                 |                   |
| `namespace` | `meta.namespace                |                           | '/'`                      | Namespace scope | Operational field |
| `serverId`  | Random base-36 substring       | Loop-protection identity  | Internal by convention    |                 |                   |
| `channel`   | `` `${prefix}ws:rooms` ``      | Redis Pub/Sub channel     | Operational field         |                 |                   |
| `pub`       | `createClient(options)`        | Publisher Redis client    | Internal dependency field |                 |                   |
| `sub`       | `createClient(options)`        | Subscriber Redis client   | Internal dependency field |                 |                   |
| `_ready`    | `false`                        | Publish readiness gate    | Internal by convention    |                 |                   |

> Warning
> The fields are ordinary JavaScript properties, but the module does not explicitly mark all of them as stable public API. Application code should prefer the documented methods: inherited room methods, `broadcast()`, and `close()`.

### **Constructor Example**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter(
  {
    host: '127.0.0.1',
    port: 6379
  },
  'rawnode:',
  {
    namespace: '/chat'
  }
);

console.log(rooms.channel);   // "rawnode:ws:rooms"
console.log(rooms.namespace); // "/chat"
```

---

## **5. Public Member Table**

| Member                                       | Kind             | Purpose                                              | Returns                        | Notes                                             |
| -------------------------------------------- | ---------------- | ---------------------------------------------------- | ------------------------------ | ------------------------------------------------- |
| `constructor(options, prefix, meta)`         | Constructor      | Creates local room adapter and Redis Pub/Sub clients | `RedisClusterAdapter` instance | Calls `createClient(options)` twice               |
| `broadcast(room, data, senderSocket = null)` | Method override  | Local broadcast first, Redis relay second            | `undefined`                    | Redis publish is skipped unless `_ready === true` |
| `close()`                                    | Method           | Best-effort Redis client shutdown                    | `undefined`                    | Calls optional `quit()` methods                   |
| `join(room, socket)`                         | Inherited method | Add socket to local room                             | `undefined`                    | From `RoomManager`                                |
| `leave(room, socket)`                        | Inherited method | Remove socket from local room                        | `undefined`                    | Deletes empty room                                |
| `leaveAll(socket)`                           | Inherited method | Remove socket from every local room                  | `undefined`                    | Local-only                                        |
| `has(room, socket)`                          | Inherited method | Check local membership                               | `boolean`                      | Local-only                                        |
| `size(room)`                                 | Inherited method | Count local room members                             | `number`                       | Does not include remote nodes                     |
| `members(room)`                              | Inherited method | Return local room members                            | `Array`                        | Does not include remote nodes                     |
| `allRooms()`                                 | Inherited method | Return local room names                              | `Array<string>`                | Local-only                                        |
| `_handleClusterPayload(payload)`             | Internal method  | Parse and apply inbound Redis relay payload          | `undefined`                    | Not stable public API                             |

---

## **6. Public API: `broadcast(room, data, senderSocket = null)`**

### **Signature**

```js
broadcast(room, data, senderSocket = null)
```

### **Purpose**

Broadcasts a raw message to local sockets in a room, then publishes the same room message to Redis for other nodes if the adapter is ready.

This is the only `RoomManager` method overridden by `RedisClusterAdapter`.

### **Parameters**

| Parameter      | Type                         |  Default | Meaning                                                          | Notes                                               |
| -------------- | ---------------------------- | -------: | ---------------------------------------------------------------- | --------------------------------------------------- |
| `room`         | Any, but should be `string`  | Required | Room name passed to local broadcast and included in relay packet | Remote receivers require `typeof room === 'string'` |
| `data`         | Any, but should be `string`  | Required | Message payload sent locally and published in relay packet       | Remote receivers require `typeof data === 'string'` |
| `senderSocket` | Socket-like object or `null` |   `null` | Local sender to exclude from immediate local broadcast           | Only affects local delivery on the publishing node  |

### **Return Value**

```js
undefined
```

The method does not return the Redis publish result.

### **Execution Order**

```txt
broadcast(room, data, senderSocket)
 ├─ super.broadcast(room, data, senderSocket)
 │  └─ local room members receive data through socket.rawSend(data)
 ├─ if _ready is false:
 │  └─ return without Redis publish
 ├─ JSON.stringify({ senderServer, nsp, room, data })
 └─ pub.publish(channel, packet)
```

### **Local Broadcast Behavior**

The first operation is:

```js
super.broadcast(room, data, senderSocket);
```

Inherited `RoomManager.broadcast()` looks up the local room set and calls:

```js
socket.rawSend(message);
```

for each local member, excluding `senderSocket` when supplied. 

### **Redis Publish Behavior**

Redis publish runs only when:

```js
this._ready === true
```

If ready, the adapter publishes this JSON string:

```js
JSON.stringify({
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
});
```

to:

```js
this.channel
```

where:

```js
this.channel = `${this.prefix}ws:rooms`;
```

### **Wire Packet Shape**

The Redis relay packet is a JSON object string:

```json
{
  "senderServer": "<adapter serverId>",
  "nsp": "<namespace>",
  "room": "<room>",
  "data": "<raw event packet string>"
}
```

### **Side Effects**

| Side Effect               | Behavior                                                                  |
| ------------------------- | ------------------------------------------------------------------------- |
| Local socket writes       | Calls `socket.rawSend(data)` on local room members                        |
| Sender exclusion          | Excludes `senderSocket` only during local delivery on the publishing node |
| Redis publish             | Calls `this.pub.publish(this.channel, packet)` when `_ready === true`     |
| Error handling            | Synchronous publish errors are caught and ignored                         |
| State mutation            | Does not mutate room membership                                           |
| Events emitted by adapter | None                                                                      |

### **Errors**

`broadcast()` does not intentionally throw from its own logic. It catches synchronous errors from `this.pub.publish(...)`.

> Warning
> `super.broadcast(...)` calls each member’s `rawSend(message)` and does not catch errors in `RoomManager`. If a room member’s `rawSend()` throws synchronously, that behavior comes from the socket object and inherited local broadcast path, not Redis relay logic.

### **Example: Broadcast an Event Packet**

```js
const packet = JSON.stringify(['chat:message', {
  text: 'hello'
}]);

rooms.broadcast('lobby', packet);
```

### **Example: Exclude the Sender Locally**

```js
socket.join('lobby');

const packet = JSON.stringify(['chat:message', {
  text: 'hello from this socket'
}]);

rooms.broadcast('lobby', packet, socket);
```

This excludes `socket` from local delivery on the current node. Remote nodes receive the relay with `senderSocket = null`, so any local members on remote nodes are not excluded by object identity.

---

## **7. Public API: `close()`**

### **Signature**

```js
close()
```

### **Purpose**

Performs best-effort shutdown of the adapter’s Redis clients.

### **Return Value**

```js
undefined
```

The method does not return or await Redis client shutdown results.

### **Implementation**

```js
close() {
  try { this.pub.quit?.(); } catch {}
  try { this.sub.quit?.(); } catch {}
}
```

### **Side Effects**

| Side Effect             | Behavior                                  |
| ----------------------- | ----------------------------------------- |
| Publisher shutdown      | Calls `this.pub.quit?.()`                 |
| Subscriber shutdown     | Calls `this.sub.quit?.()`                 |
| Error handling          | Synchronous errors are caught and ignored |
| Local rooms             | Not cleared                               |
| `_ready`                | Not changed                               |
| Event listeners         | Not removed explicitly                    |
| Async Redis quit result | Not awaited                               |

### **Errors**

`close()` catches and ignores synchronous exceptions from `quit()` calls.

### **Cleanup Lifecycle Notes**

| Cleanup Concern               | Confirmed Behavior                      |
| ----------------------------- | --------------------------------------- |
| Redis publisher cleanup       | Best-effort optional `quit()` call      |
| Redis subscriber cleanup      | Best-effort optional `quit()` call      |
| Local membership cleanup      | Not performed by `close()`              |
| Distributed relay unsubscribe | Not explicitly performed in this method |
| Awaited shutdown              | Not implemented                         |
| Adapter close event           | Not emitted                             |

### **Example**

```js
process.on('SIGTERM', () => {
  rooms.close();
});
```

> Tip
> Call `leaveAll(socket)` during socket disconnects and `close()` during process shutdown. `close()` does not remove sockets from local room maps.

---

## **8. Inherited Public API from `RoomManager`**

`RedisClusterAdapter` extends `RoomManager`, so these methods are public by inheritance. They operate only on the adapter instance’s local `rooms` map. 

---

### **8.1 `join(room, socket)`**

#### **Signature**

```js
join(room, socket)
```

#### **Purpose**

Adds `socket` to the local room set for `room`.

#### **Parameters**

| Parameter | Type                           | Meaning                                                    |
| --------- | ------------------------------ | ---------------------------------------------------------- |
| `room`    | Any Map key, normally `string` | Room name/key                                              |
| `socket`  | Socket-like object             | Room member; must expose `rawSend(message)` for broadcasts |

#### **Return Value**

```js
undefined
```

#### **State Changes**

If the room does not exist, it creates:

```js
this.rooms.set(room, new Set());
```

Then adds:

```js
this.rooms.get(room).add(socket);
```

#### **Example**

```js
rooms.join('lobby', socket);
```

---

### **8.2 `leave(room, socket)`**

#### **Signature**

```js
leave(room, socket)
```

#### **Purpose**

Removes `socket` from the local room set.

#### **Return Value**

```js
undefined
```

#### **State Changes**

| Case                | Behavior                           |
| ------------------- | ---------------------------------- |
| Room does not exist | Returns immediately                |
| Room exists         | Deletes socket from the room set   |
| Room becomes empty  | Deletes the room from `this.rooms` |

#### **Example**

```js
rooms.leave('lobby', socket);
```

---

### **8.3 `leaveAll(socket)`**

#### **Signature**

```js
leaveAll(socket)
```

#### **Purpose**

Removes `socket` from every local room in this adapter.

#### **Return Value**

```js
undefined
```

#### **State Changes**

Iterates through `this.rooms`; for each room containing `socket`, deletes that socket and removes the room if the set becomes empty.

#### **Example**

```js
rooms.leaveAll(socket);
```

> Note
> `EventSocket` calls `leaveAll()` on disconnect through its connection close listener. 

---

### **8.4 `has(room, socket)`**

#### **Signature**

```js
has(room, socket)
```

#### **Purpose**

Checks whether `socket` is a member of the local room.

#### **Return Value**

```js
boolean
```

#### **Example**

```js
if (rooms.has('lobby', socket)) {
  console.log('socket is in lobby');
}
```

---

### **8.5 `size(room)`**

#### **Signature**

```js
size(room)
```

#### **Purpose**

Returns the number of local sockets in `room`.

#### **Return Value**

```js
number
```

Returns `0` when the room does not exist.

#### **Example**

```js
const localCount = rooms.size('lobby');
```

> Warning
> With `RedisClusterAdapter`, this is still local-only. It does not count sockets connected to other server processes.

---

### **8.6 `members(room)`**

#### **Signature**

```js
members(room)
```

#### **Purpose**

Returns local room members as an array.

#### **Return Value**

```js
Array
```

Returns `[]` when the room does not exist.

#### **Example**

```js
for (const socket of rooms.members('lobby')) {
  console.log(socket.id);
}
```

> Warning
> This method does not query Redis and does not include remote members.

---

### **8.7 `allRooms()`**

#### **Signature**

```js
allRooms()
```

#### **Purpose**

Returns all local room names/keys currently present in `this.rooms`.

#### **Return Value**

```js
Array
```

#### **Example**

```js
console.log(rooms.allRooms());
```

> Warning
> This is not a cluster-wide room list.

---

## **9. Important Internal Machinery**

### **9.1 `_handleClusterPayload(payload)`**

#### **Signature**

```js
_handleClusterPayload(payload)
```

#### **Stability**

| Status                           | Reason                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------- |
| Internal / not stable public API | Method name starts with `_`; only constructor’s Redis message listener calls it |

#### **Purpose**

Parses a Redis Pub/Sub payload and rebroadcasts the contained `data` to local room members when the packet is valid, not from the same adapter instance, and namespace-compatible.

#### **Input**

| Parameter | Expected Type | Notes                                           |
| --------- | ------------- | ----------------------------------------------- |
| `payload` | JSON string   | Passed from Redis subscriber `message` listener |

#### **Processing Rules**

```txt
_handleClusterPayload(payload)
 ├─ JSON.parse(payload)
 ├─ ignore if packet.senderServer === this.serverId
 ├─ ignore if packet.nsp exists and differs from this.namespace
 ├─ read packet.room
 ├─ read packet.data
 ├─ require room:string
 ├─ require data:string
 └─ super.broadcast(room, data, null)
```

#### **Accepted Packet Shape**

```js
{
  senderServer: 'remote-server-id',
  nsp: '/chat',
  room: 'lobby',
  data: '["chat:message",{"text":"hello"}]'
}
```

#### **Ignored Packet Cases**

| Case                                                    | Behavior |
| ------------------------------------------------------- | -------- |
| Malformed JSON                                          | Ignored  |
| `senderServer` equals local `serverId`                  | Ignored  |
| `packet.nsp` is truthy and not equal to local namespace | Ignored  |
| `packet.room` is not a string                           | Ignored  |
| `packet.data` is not a string                           | Ignored  |

#### **Side Effects**

Valid remote packets call:

```js
super.broadcast(room, data, null);
```

This sends the raw `data` string to all local members in `room`.

---

## **10. Redis Client Event Handling**

`RedisClusterAdapter` does not emit its own events, but it registers listeners on Redis clients.

| Redis Client | Event       | Adapter Handler                                                   | Side Effect                                  |
| ------------ | ----------- | ----------------------------------------------------------------- | -------------------------------------------- |
| `sub`        | `'ready'`   | `() => { this._ready = true; this.sub.subscribe(this.channel); }` | Enables publishing and subscribes to channel |
| `sub`        | `'message'` | `(channel, payload) => { ... }`                                   | Handles payload if channel matches           |
| `pub`        | `'error'`   | `() => {}`                                                        | Swallows error                               |
| `sub`        | `'error'`   | `() => {}`                                                        | Swallows error                               |

### **Adapter Event Table**

| Event    | Payload | When it fires | Notes                                                                                                |
| -------- | ------- | ------------- | ---------------------------------------------------------------------------------------------------- |
| *(none)* | N/A     | N/A           | `RedisClusterAdapter` does not extend `EventEmitter` directly and does not emit adapter-level events |

> Warning
> Redis client errors are intentionally swallowed by no-op listeners. This prevents unhandled `error` events from crashing the process, but it also means this adapter does not provide built-in error observability.

---

## **11. Options Reference**

### **11.1 Adapter Constructor Options**

The adapter’s first argument is passed directly to `createClient(options)`.

| Option           | Type     |      Default | Meaning                       | Notes                                       |
| ---------------- | -------- | -----------: | ----------------------------- | ------------------------------------------- |
| `options`        | `Object` |         `{}` | External Redis client options | This adapter stores and forwards the object |
| `prefix`         | `string` | `'rawnode:'` | Channel prefix                | Final channel is `${prefix}ws:rooms`        |
| `meta.namespace` | `string` |        `'/'` | Namespace scope               | Used in `nsp` packet field                  |

### **11.2 Redis Options Are External**

The JSDoc comment mentions Redis connection options like:

```js
{ host, port, password, ... }
```

Executable code does not inspect those fields. It only passes the whole object to:

```js
createClient(options)
```

twice. 

| Redis Option Example | Used Directly by This Adapter? |
| -------------------- | -----------------------------: |
| `host`               |                             No |
| `port`               |                             No |
| `password`           |                             No |
| `driver`             |                             No |
| `nodes`              |                             No |
| `sentinels`          |                             No |
| `retryStrategy`      |                             No |
| `pubsub`             |                             No |
| `autoConnect`        |                             No |
| `lazyConnect`        |                             No |

> Note
> Those options may be meaningful to the external `#redis` client. They are not interpreted by `src/ws/skins/events/redis-adapter.js`.

---

## **12. Runtime Assumptions**

| Assumption                                      | Confirmed by Source                                   |
| ----------------------------------------------- | ----------------------------------------------------- |
| Server-side JavaScript runtime                  | Uses ESM imports and Redis client dependencies        |
| Redis client factory exists at `#redis`         | Imports `createClient` from `#redis`                  |
| Redis clients support EventEmitter-like `.on()` | Uses `.on('ready')`, `.on('message')`, `.on('error')` |
| Publisher supports `.publish(channel, message)` | Used in `broadcast()`                                 |
| Clients may support `.quit()`                   | Called optionally with `quit?.()`                     |
| Room members support `.rawSend(message)`        | Required by inherited `RoomManager.broadcast()`       |

The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

---

## **13. Public-by-Inheritance vs Redis-Added Behavior**

| Method        | Source Class                   | Redis-Aware? |             Cluster-Wide? |
| ------------- | ------------------------------ | -----------: | ------------------------: |
| `join()`      | `RoomManager`                  |           No |                        No |
| `leave()`     | `RoomManager`                  |           No |                        No |
| `leaveAll()`  | `RoomManager`                  |           No |                        No |
| `has()`       | `RoomManager`                  |           No |                        No |
| `size()`      | `RoomManager`                  |           No |                        No |
| `members()`   | `RoomManager`                  |           No |                        No |
| `allRooms()`  | `RoomManager`                  |           No |                        No |
| `broadcast()` | `RedisClusterAdapter` override |          Yes |      Broadcast relay only |
| `close()`     | `RedisClusterAdapter`          |          Yes | Local client cleanup only |

---

## **14. Compatibility with `EventSocket` Room Operations**

`EventSocket` expects a `rooms` object with methods such as `join()`, `leave()`, `leaveAll()`, and `broadcast()`. It calls these methods for socket room APIs:

```js
this.rooms.join(room, this);
this.rooms.leave(room, this);
this.rooms.leaveAll(this);
this.rooms.broadcast(room, msg, this);
```

Because `RedisClusterAdapter` extends `RoomManager` and overrides `broadcast()`, it is compatible with that dependency shape.  

### **Example**

```js
import { EventSocket } from './src/ws/skins/events/socket.js';
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/chat' }
);

const socket = new EventSocket(conn, rooms);

socket.join('lobby');
socket.to('lobby').emit('chat:message', { text: 'hello' });
```

---

## **15. Not Implemented in This Module**

| API / Feature                     | Status                           | Explanation                                                       |
| --------------------------------- | -------------------------------- | ----------------------------------------------------------------- |
| `direct()`                        | ❌ Not implemented in this module | No direct cross-node socket routing method exists                 |
| Distributed `members()`           | ❌ Not implemented in this module | Inherited method reads local map only                             |
| Distributed `size()`              | ❌ Not implemented in this module | Inherited method reads local map only                             |
| Distributed `allRooms()`          | ❌ Not implemented in this module | Inherited method reads local map only                             |
| Redis presence store              | ❌ Not implemented in this module | Source comment says broadcast-only                                |
| Ack relay over Redis              | ❌ Not implemented in this module | Broadcast payload is a raw string only                            |
| Binary cluster relay              | ❌ Not implemented in this module | Remote handler requires `typeof data === 'string'`                |
| Adapter-level error events        | ❌ Not implemented in this module | Redis `error` events are swallowed                                |
| Awaited shutdown                  | ❌ Not implemented in this module | `close()` does not await `quit()`                                 |
| Automatic RealtimeIO installation | ❌ Not implemented in this module | No installer method or `RealtimeIO` integration code appears here |

---

## **16. Code / Comment Mismatch and Unused Imports**

### **16.1 Comment Matches Broadcast-Only Behavior**

The source comment states that the adapter is broadcast-only and does not implement distributed room presence. The executable code matches that statement: only `broadcast()` is overridden, and inherited membership methods remain local-only.  

### **16.2 Unused Imports**

The module imports:

```js
import { RedisConnection } from '#redis/core/connection.js';
import { encodeCommand } from '#redis/utils/encoders.js';
```

but neither symbol is used by executable code in this file. 

| Import            | Used? | Documentation Treatment                                      |
| ----------------- | ----: | ------------------------------------------------------------ |
| `RedisConnection` |    No | External/internal dependency import; no public behavior here |
| `encodeCommand`   |    No | External/internal dependency import; no public behavior here |

---

## **17. API Examples**

### **17.1 Create an Adapter and Join Local Sockets**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/' }
);

const socket = {
  id: 'socket-1',
  rawSend(message) {
    console.log('send:', message);
  }
};

rooms.join('lobby', socket);
```

---

### **17.2 Broadcast a Raw Event Packet**

```js
const msg = JSON.stringify(['notice', {
  text: 'server restart soon'
}]);

rooms.broadcast('lobby', msg);
```

Local delivery happens immediately. Redis relay happens only after the subscriber client has emitted `ready`.

---

### **17.3 Query Local Membership**

```js
console.log(rooms.has('lobby', socket)); // true
console.log(rooms.size('lobby'));        // local count only
console.log(rooms.members('lobby'));     // local members only
console.log(rooms.allRooms());           // local rooms only
```

---

### **17.4 Leave and Cleanup Rooms**

```js
rooms.leave('lobby', socket);
rooms.leaveAll(socket);
```

---

### **17.5 Close Redis Clients**

```js
rooms.close();
```

---

## **18. API Reference Summary**

| API                                              | Category                | Cluster Behavior                                  |
| ------------------------------------------------ | ----------------------- | ------------------------------------------------- |
| `new RedisClusterAdapter(options, prefix, meta)` | Constructor             | Creates local room map plus Redis pub/sub clients |
| `broadcast(room, data, senderSocket)`            | Public override         | Local first, then Redis publish if ready          |
| `close()`                                        | Public method           | Best-effort Redis client shutdown                 |
| `join(room, socket)`                             | Inherited public method | Local-only membership                             |
| `leave(room, socket)`                            | Inherited public method | Local-only membership                             |
| `leaveAll(socket)`                               | Inherited public method | Local-only membership                             |
| `has(room, socket)`                              | Inherited public method | Local-only membership check                       |
| `size(room)`                                     | Inherited public method | Local-only count                                  |
| `members(room)`                                  | Inherited public method | Local-only member list                            |
| `allRooms()`                                     | Inherited public method | Local-only room list                              |
| `_handleClusterPayload(payload)`                 | Internal method         | Applies inbound Redis relay to local rooms        |

---

## **19. Chapter 3 Key Takeaways**

| Topic                 | Confirmed Behavior                                                      |
| --------------------- | ----------------------------------------------------------------------- |
| Main class            | `RedisClusterAdapter extends RoomManager`                               |
| Public export count   | One                                                                     |
| Constructor           | `new RedisClusterAdapter(options = {}, prefix = 'rawnode:', meta = {})` |
| Main public override  | `broadcast(room, data, senderSocket = null)`                            |
| Redis relay readiness | Requires `_ready === true`                                              |
| Redis packet          | JSON object containing `senderServer`, `nsp`, `room`, `data`            |
| Remote validation     | Requires `room` and `data` to be strings                                |
| Loop protection       | Ignores packets with same `senderServer`                                |
| Namespace filter      | Ignores truthy mismatched `nsp`                                         |
| Cleanup method        | `close()`                                                               |
| Presence              | Local-only, not distributed                                             |
| Direct routing        | Not implemented                                                         |
| Adapter events        | None                                                                    |

---

Reply: “Begin Chapter 4” to continue.

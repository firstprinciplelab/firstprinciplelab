# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 7 — Performance and Optimization Guidance**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Summary**

`RedisClusterAdapter` is performance-simple by design: room membership is local in memory through `RoomManager`, local broadcasts happen immediately, and cross-node relay is a single Redis Pub/Sub publish after `_ready === true`. The adapter does not maintain distributed presence, does not perform cluster-wide lookups, does not await Redis publishing, and does not implement its own backpressure queue. Its main runtime costs are local room fanout, JSON serialization for outbound relay packets, Redis publish invocation, JSON parsing for inbound relay packets, and local rebroadcast on receiving nodes.  

---

## **2. Performance Profile at a Glance**

| Path                                  | Main Cost                                                  | Scope               | Notes                                 |
| ------------------------------------- | ---------------------------------------------------------- | ------------------- | ------------------------------------- |
| `join(room, socket)`                  | `Map` lookup + `Set.add()`                                 | Local process       | Inherited from `RoomManager`          |
| `leave(room, socket)`                 | `Map` lookup + `Set.delete()`                              | Local process       | Deletes empty room                    |
| `leaveAll(socket)`                    | Iterates all local rooms                                   | Local process       | Cost grows with number of local rooms |
| `size(room)`                          | `Map` lookup                                               | Local process       | Local-only count                      |
| `members(room)`                       | `Array.from(set)`                                          | Local process       | Allocates an array of local members   |
| `allRooms()`                          | `Array.from(keys)`                                         | Local process       | Allocates an array of local room keys |
| `broadcast(room, data, senderSocket)` | Local fanout + optional JSON serialization + Redis publish | Local + Redis relay | Local fanout always happens first     |
| `_handleClusterPayload(payload)`      | `JSON.parse()` + validation + local fanout                 | Receiving process   | Does not republish to Redis           |
| `close()`                             | Optional Redis client `quit()` calls                       | Local process       | Best-effort, not awaited              |

---

## **3. Local Broadcast Cost**

`RedisClusterAdapter.broadcast()` starts with:

```js
super.broadcast(room, data, senderSocket);
```

The inherited `RoomManager.broadcast()` performs:

```js
const set = this.rooms.get(room);
if (!set) return;

for (const socket of set) {
  if (senderSocket && socket === senderSocket) continue;
  socket.rawSend(message);
}
```

So local broadcast cost is proportional to the number of local sockets in the target room. Redis does not reduce this cost. Redis relay is additional work after local fanout. 

### **Local Fanout Complexity**

| Local Room State                      | Cost                                                  |
| ------------------------------------- | ----------------------------------------------------- |
| room does not exist                   | one `Map.get()` and return                            |
| room exists with `N` sockets          | iterate `N` sockets                                   |
| sender exclusion supplied             | one identity comparison per socket                    |
| socket `rawSend()` buffers internally | cost shifts into the socket implementation            |
| socket `rawSend()` throws             | inherited `RoomManager.broadcast()` does not catch it |

> Warning
> The Redis adapter does not catch errors from `super.broadcast(...)`. If a room member’s `rawSend()` throws synchronously, that error can escape before Redis relay is attempted.

---

## **4. Redis Relay Cost**

After local broadcast, Redis relay runs only when:

```js
if (!this._ready) return;
```

When ready, the adapter builds one JSON packet and invokes:

```js
this.pub.publish(this.channel, packet);
```

inside a `try/catch`. 

### **Outbound Relay Work**

```txt
broadcast()
 ├─ local RoomManager fanout
 ├─ if _ready === false: stop
 ├─ JSON.stringify({ senderServer, nsp, room, data })
 └─ pub.publish(channel, packet)
```

### **Important Serialization Detail**

The `JSON.stringify(...)` call happens **before** the `try/catch` that wraps `pub.publish(...)`:

```js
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
```

That means synchronous errors from `pub.publish()` are ignored, but serialization errors from `JSON.stringify(...)` are not inside that catch block.

> Tip
> For predictable performance and error behavior, pass `room` as a string and `data` as an already-serialized string, usually `JSON.stringify([event, payload])`.

---

## **5. Inbound Relay Cost**

The inbound handler is:

```js
_handleClusterPayload(payload)
```

It parses one JSON packet, applies loop protection, applies namespace filtering, validates `room` and `data`, and calls `super.broadcast(room, data, null)`.

```txt
inbound payload
 ├─ JSON.parse(payload)
 ├─ reject same senderServer
 ├─ reject truthy mismatched nsp
 ├─ require room:string
 ├─ require data:string
 └─ local RoomManager broadcast
```

Invalid or malformed payloads are ignored silently. 

### **Inbound Cost Components**

| Step                   | Cost                            | Optimization Boundary                        |
| ---------------------- | ------------------------------- | -------------------------------------------- |
| channel equality check | constant                        | Done before parsing                          |
| `JSON.parse(payload)`  | proportional to payload size    | Avoid oversized event packets                |
| loop protection        | constant                        | Uses `senderServer` equality                 |
| namespace filter       | constant                        | Uses `packet.nsp` comparison                 |
| type validation        | constant                        | Requires string `room` and `data`            |
| local rebroadcast      | proportional to local room size | Same cost model as `RoomManager.broadcast()` |

---

## **6. Relay Does Not Recurse**

Inbound relay calls:

```js
super.broadcast(room, data, null);
```

It does **not** call:

```js
this.broadcast(room, data, null);
```

This is a key performance and safety property. Received Redis messages are delivered locally but are not republished back into Redis by this adapter. 

```txt
Redis message received
 └─ _handleClusterPayload()
    └─ super.broadcast()
       └─ local sockets only
```

### **Why This Matters**

| Design Choice                            | Performance Effect                          |
| ---------------------------------------- | ------------------------------------------- |
| inbound handler uses `super.broadcast()` | avoids relay storms                         |
| no recursive Redis publish               | prevents unbounded Pub/Sub loops            |
| loop protection still exists             | prevents same-node duplicate local delivery |
| no distributed presence lookup           | keeps inbound path simple                   |

---

## **7. Memory Characteristics**

The adapter’s local memory footprint comes from:

| Field / Structure          | Source                  | Growth Driver                                      |
| -------------------------- | ----------------------- | -------------------------------------------------- |
| `this.rooms`               | inherited `RoomManager` | number of local rooms and local socket memberships |
| `this.pub`                 | Redis client            | external dependency                                |
| `this.sub`                 | Redis client            | external dependency                                |
| `this.channel`             | string                  | fixed per adapter                                  |
| `this.serverId`            | string                  | fixed per adapter                                  |
| inbound parsed packet      | transient object        | size of one Redis payload                          |
| outbound serialized packet | transient string        | size of `room` + `data` + metadata                 |

`RedisClusterAdapter` itself does not store outbound messages, inbound messages, remote presence, or remote membership maps. 

---

## **8. Backpressure Boundaries**

`RedisClusterAdapter` does not implement a dedicated backpressure queue.

### **What It Does**

| Layer                           | Behavior                                                  |
| ------------------------------- | --------------------------------------------------------- |
| local room fanout               | calls `socket.rawSend(message)`                           |
| Redis publish                   | calls `this.pub.publish(this.channel, packet)` when ready |
| Redis publish result            | not awaited                                               |
| synchronous Redis publish error | swallowed                                                 |
| async Redis publish rejection   | not handled by this method                                |
| local socket backpressure       | delegated to socket implementation                        |

### **EventSocket Integration**

When room members are `EventSocket` instances, `rawSend(message)` delegates to the underlying connection and buffers if `conn.send(message)` returns false. It tracks `_bufferBytes` and disconnects with close code `1013` and reason `'Backpressure overflow'` when the socket-level buffer exceeds `_maxBufferBytes`. 

### **Core Connection Integration**

`WebSocketConnection` has its own ordered outbound queue and default outgoing queue cap of `4 * 1024 * 1024` bytes. If that queue exceeds its configured cap, it closes with code `1013` and reason `'Backpressure: outgoing buffer overflow'`. 

> Warning
> The Redis adapter does not coordinate Redis Pub/Sub throughput with WebSocket socket backpressure. It forwards room messages into local sockets and relies on the socket layer to enforce its own limits.

---

## **9. Redis Readiness and Startup Performance**

The adapter starts with:

```js
this._ready = false;
```

It becomes ready only after:

```js
this.sub.on('ready', () => {
  this._ready = true;
  this.sub.subscribe(this.channel);
});
```

Before `_ready` is true, `broadcast()` still sends locally but skips Redis publish. 

### **Startup Behavior**

| Phase                                                       | Local Broadcast | Redis Relay | Performance Note                        |
| ----------------------------------------------------------- | --------------: | ----------: | --------------------------------------- |
| constructed, subscriber not ready                           |             Yes |          No | Fast local-only path                    |
| subscriber emits `ready`                                    |             Yes |         Yes | Adds serialization + publish invocation |
| subscriber ready but publish fails synchronously            |             Yes |   attempted | publish error swallowed                 |
| subscriber ready but Redis publish returns rejected Promise |             Yes |   attempted | adapter does not await/catch it         |

> Tip
> Treat `_ready` as an operational diagnostic. The adapter does not emit a public readiness event.

---

## **10. Channel Prefix Optimization**

The channel is computed once:

```js
this.channel = `${this.prefix}ws:rooms`;
```

All namespaces using the same prefix publish to the same Redis channel. Namespace filtering happens after messages are received and parsed.

### **Prefix Strategy**

| Strategy                                    | Effect                                        |
| ------------------------------------------- | --------------------------------------------- |
| one prefix for all environments             | every adapter shares one channel              |
| separate prefix per environment             | prevents staging/prod relay mixing            |
| separate prefix per tenant group            | reduces unrelated Pub/Sub traffic per tenant  |
| separate prefix per namespace               | moves namespace isolation to channel level    |
| same prefix with different `meta.namespace` | one channel, packet-level namespace filtering |

> Tip
> If many namespaces produce high broadcast traffic, using separate prefixes can reduce the amount of irrelevant Pub/Sub traffic each adapter receives and parses. If shared-channel simplicity matters more, keep one prefix and rely on `nsp` filtering.

---

## **11. Namespace Filtering Cost**

The inbound namespace filter is:

```js
if (packet.nsp && packet.nsp !== this.namespace) return;
```

This is cheap, but it happens **after** `JSON.parse(payload)`. That means using namespaces alone does not prevent parse cost for unrelated namespace traffic on the same Redis channel. 

### **Namespace vs Prefix**

| Isolation Mechanism                  | Where Filtering Happens  | Avoids JSON Parse for Unrelated Traffic? |
| ------------------------------------ | ------------------------ | ---------------------------------------: |
| different `prefix`                   | Redis channel selection  |                    Yes, for this adapter |
| same `prefix`, different `namespace` | after `JSON.parse()`     |                                       No |
| room naming convention only          | inside application logic |                                       No |

---

## **12. Message Shape Optimization**

Remote delivery requires:

```js
typeof room === 'string'
typeof data === 'string'
```

Local delivery can technically receive non-string values because `RoomManager.broadcast()` forwards `message` directly to `socket.rawSend(message)`, but cross-node relay ignores non-string `room` or `data` on receiving nodes.  

### **Recommended Shape**

```js
const packet = JSON.stringify(['chat:message', {
  text: 'hello'
}]);

rooms.broadcast('lobby', packet);
```

### **Avoid**

```js
rooms.broadcast('lobby', {
  event: 'chat:message',
  data: { text: 'hello' }
});
```

This can work locally through `rawSend()` normalization in some socket implementations, but remote `RedisClusterAdapter` instances reject non-string `data`.

---

## **13. Serialization Guidance**

Every ready Redis relay performs one `JSON.stringify()` around:

```js
{
  senderServer,
  nsp,
  room,
  data
}
```

If `data` is already a compact event packet string, the adapter performs only the outer relay serialization.

### **Efficient Pattern**

```js
const msg = JSON.stringify(['price:update', {
  symbol: 'RNODE',
  price: 42
}]);

rooms.broadcast('quotes', msg);
```

### **Less Predictable Pattern**

```js
rooms.broadcast('quotes', {
  event: 'price:update',
  data: {
    symbol: 'RNODE',
    price: 42
  }
});
```

### **Why**

| Concern                      |                            String Packet |                                      Object Packet |
| ---------------------------- | ---------------------------------------: | -------------------------------------------------: |
| local delivery               |                              predictable |        depends on socket `rawSend()` normalization |
| outbound relay serialization |                              predictable | may serialize but remote rejects non-string `data` |
| inbound remote validation    |                                 accepted |                                           rejected |
| circular data risk           | low after successful event serialization |                                             higher |
| cluster consistency          |                                      yes |                                                 no |

---

## **14. Room Size and Fanout Optimization**

Because local broadcast iterates every socket in a local room, room size is the main scaling factor inside this module.

### **Room Design Guidance**

| Pattern                         | Performance Effect                                                               |
| ------------------------------- | -------------------------------------------------------------------------------- |
| one huge global room            | every broadcast iterates many local sockets                                      |
| many smaller rooms              | each broadcast targets fewer local sockets                                       |
| per-topic rooms                 | limits fanout to interested sockets                                              |
| per-user rooms                  | useful for local direct-style room delivery, but not true cluster direct routing |
| ephemeral rooms without cleanup | grows `this.rooms` until sockets leave                                           |

Use `leave(room, socket)` and `leaveAll(socket)` consistently to keep room maps small. Inherited `leave()` deletes empty rooms, and inherited `leaveAll()` removes a socket from all local rooms. 

---

## **15. Presence API Performance**

Presence APIs are local and cheap relative to Redis-backed designs because they do not query Redis.

| API                 | Performance Note                       | Cluster Scope |
| ------------------- | -------------------------------------- | ------------- |
| `has(room, socket)` | one local `Map` lookup and `Set.has()` | local only    |
| `size(room)`        | one local `Map` lookup                 | local only    |
| `members(room)`     | allocates array from local set         | local only    |
| `allRooms()`        | allocates array from local map keys    | local only    |

> Warning
> Do not call `members(room)` repeatedly in hot paths for very large rooms unless you need the array allocation. For local counts, prefer `size(room)`.

---

## **16. Close Lifecycle Performance**

`close()` performs two best-effort calls:

```js
try { this.pub.quit?.(); } catch {}
try { this.sub.quit?.(); } catch {}
```

It does not await either result. It also does not clear rooms, remove event listeners, unsubscribe explicitly, or set `_ready = false`. 

### **Shutdown Implications**

| Concern                                   | Behavior                        |
| ----------------------------------------- | ------------------------------- |
| fast shutdown path                        | yes, method returns immediately |
| deterministic Redis disconnect completion | no                              |
| local room cleanup                        | no                              |
| async Redis `quit()` result               | not awaited                     |
| shutdown errors                           | synchronous errors swallowed    |

> Tip
> Use `close()` as adapter-level best-effort cleanup. Use socket-level disconnect handling or `leaveAll(socket)` for room membership cleanup.

---

## **17. Redis Client Dependency Performance**

The adapter imports `createClient` from `#redis` and uses the returned clients through a small interface:

```js
this.pub = createClient(options);
this.sub = createClient(options);
```

It assumes publisher support for:

```js
publish(channel, packet)
```

and subscriber support for:

```js
on('ready', fn)
subscribe(channel)
on('message', fn)
```

The exact performance of network writes, reconnect behavior, offline queues, Pub/Sub implementation, and publish batching belongs to the external Redis client, not to `redis-adapter.js`. 

### **Important External Dependency Boundary**

The Redis package’s `createClient(options)` supports different drivers. Its cluster adapter’s `subscribe()` method throws an error that says:

```txt
RedisClusterAdapter does not support SUBSCRIBE. Configure a standalone redis.subscriber connection.
```

That behavior belongs to the Redis dependency, but it matters operationally because this WebSocket adapter calls `this.sub.subscribe(this.channel)` after subscriber readiness. 

> Warning
> For this WebSocket Redis room adapter, use a Redis client configuration whose returned subscriber supports `subscribe(channel)` and emits `message` events in the shape this adapter expects.

---

## **18. Avoiding Duplicate Work**

### **Avoid Multiple Adapters for the Same Namespace Unless Needed**

Each `RedisClusterAdapter` instance creates its own publisher and subscriber clients:

```js
this.pub = createClient(options);
this.sub = createClient(options);
```

Creating many adapters for the same namespace and prefix multiplies Redis client connections and duplicate subscription work.

### **Prefer One Adapter per Namespace**

```js
const chat = io.of('/chat');

chat.rooms = new RedisClusterAdapter(redisOptions, 'rawnode:', {
  namespace: chat.name
});
```

### **Avoid Replacing Rooms After Sockets Exist**

`RealtimeIO` passes `nsp.rooms` into each `EventSocket` when creating the socket. Existing sockets keep the room manager they were constructed with. 

---

## **19. Avoiding Hot-Path Logging Inside the Adapter**

The adapter intentionally uses no-op error listeners:

```js
this.pub.on('error', () => {});
this.sub.on('error', () => {});
```

It also ignores malformed payloads. 

This keeps the adapter quiet under high traffic, but it removes built-in observability.

### **Recommended Observability Boundary**

| Need                        | Better Location                                      |
| --------------------------- | ---------------------------------------------------- |
| Redis connection health     | Redis client wrapper or external monitoring          |
| publish latency             | Redis client instrumentation                         |
| malformed relay counts      | wrapper around Pub/Sub producer/consumer             |
| local room size metrics     | periodic `size(room)` or custom room manager wrapper |
| socket backpressure metrics | `EventSocket` / `WebSocketConnection` layer          |

---

## **20. Optimization Checklist**

| Goal                                | Recommendation                                              |
| ----------------------------------- | ----------------------------------------------------------- |
| reduce local fanout cost            | use smaller topic-specific rooms                            |
| reduce Redis traffic                | avoid broadcasting to broad rooms unnecessarily             |
| reduce irrelevant Pub/Sub parsing   | use separate prefixes for high-volume isolated namespaces   |
| keep cluster behavior predictable   | pass string `room` and string `data`                        |
| avoid serialization surprises       | prebuild event packets with `JSON.stringify([event, data])` |
| avoid duplicate local delivery      | rely on `senderSocket` for same-node sender exclusion       |
| avoid relay storms                  | do not change inbound handling to call `this.broadcast()`   |
| reduce memory retention             | call `leaveAll(socket)` on disconnect                       |
| reduce stale adapters               | call `close()` during shutdown                              |
| avoid unsupported Redis clients     | ensure subscriber supports `subscribe()` and `message`      |
| preserve observability              | instrument Redis clients outside the adapter                |
| prevent remote presence assumptions | treat `size()`, `members()`, and `allRooms()` as local-only |

---

## **21. Common Performance Anti-Patterns**

| Anti-Pattern                                          | Why It Hurts                                                              | Better Pattern                                         |
| ----------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------ |
| Broadcasting every event to one global room           | O(local room size) fanout on every node                                   | Use topic or feature rooms                             |
| Passing objects directly to `broadcast()`             | Remote nodes reject non-string `data`; serialization may be unpredictable | Pass serialized event packet strings                   |
| Using namespace filtering for heavy unrelated traffic | All adapters still parse every shared-channel message                     | Use separate prefixes/channels when isolation matters  |
| Calling `members(room)` in a tight loop               | Allocates a new array each call                                           | Use `size(room)` or maintain app-level counters        |
| Creating many adapters for the same namespace         | Multiplies Redis clients/subscriptions                                    | Share one adapter per namespace                        |
| Expecting Redis readiness from local success          | local broadcast works before Redis relay                                  | inspect `_ready` or instrument Redis                   |
| Expecting `close()` to flush async shutdown           | `quit()` results are not awaited                                          | coordinate shutdown at Redis client layer              |
| Expecting distributed presence                        | not implemented                                                           | build a separate presence layer if needed              |
| Expecting direct cross-node socket routing            | no `direct()` method                                                      | use a different adapter that implements direct routing |

---

## **22. Safe High-Volume Broadcast Wrapper**

Use a small wrapper to enforce cluster-safe payloads before hitting the adapter hot path.

```js
function emitRoom(rooms, room, event, data, senderSocket = null) {
  if (typeof room !== 'string') {
    throw new TypeError('emitRoom(): room must be a string');
  }

  if (typeof event !== 'string') {
    throw new TypeError('emitRoom(): event must be a string');
  }

  const packet = JSON.stringify([event, data]);
  rooms.broadcast(room, packet, senderSocket);
}
```

Usage:

```js
emitRoom(rooms, 'quotes:RNODE', 'price:update', {
  price: 42
});
```

This keeps the adapter’s remote validation path happy because both `room` and `data` are strings.

---

## **23. Safe Namespace Isolation Pattern**

For low to moderate namespace traffic, packet-level namespace filtering is simple:

```js
const chatRooms = new RedisClusterAdapter(redisOptions, 'rawnode:', {
  namespace: '/chat'
});

const adminRooms = new RedisClusterAdapter(redisOptions, 'rawnode:', {
  namespace: '/admin'
});
```

For high-volume namespaces that should avoid parsing each other’s traffic, isolate at the channel prefix:

```js
const chatRooms = new RedisClusterAdapter(redisOptions, 'rawnode:chat:', {
  namespace: '/chat'
});

const adminRooms = new RedisClusterAdapter(redisOptions, 'rawnode:admin:', {
  namespace: '/admin'
});
```

Resulting channels:

| Adapter      | Channel                  |
| ------------ | ------------------------ |
| `chatRooms`  | `rawnode:chat:ws:rooms`  |
| `adminRooms` | `rawnode:admin:ws:rooms` |

---

## **24. Performance Boundaries This Module Does Not Cross**

| Feature                          |         Implemented? | Performance Consequence                   |
| -------------------------------- | -------------------: | ----------------------------------------- |
| distributed presence cache       |                 ❌ No | no Redis membership memory or lookup cost |
| distributed `size(room)`         |                 ❌ No | local count remains cheap                 |
| distributed `members(room)`      |                 ❌ No | no remote member aggregation              |
| direct remote socket routing     |                 ❌ No | no remote socket lookup cost              |
| Redis publish batching           | ❌ Not in this module | delegated to Redis client                 |
| publish acknowledgement handling |                 ❌ No | broadcast does not await Redis            |
| retry queue for failed publishes |                 ❌ No | failed relay may be silent                |
| binary relay validation          |                 ❌ No | remote handler requires string `data`     |
| adapter metrics/events           |                 ❌ No | instrumentation must be external          |
| async close coordination         |                 ❌ No | `close()` returns immediately             |

---

## **25. Chapter 7 Key Takeaways**

| Topic                       | Confirmed Behavior                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------ |
| local broadcast cost        | proportional to local room size                                                      |
| Redis relay cost            | one outer `JSON.stringify()` and one `pub.publish()` call when ready                 |
| inbound relay cost          | one `JSON.parse()` plus local room fanout                                            |
| room membership memory      | local `Map<room, Set<socket>>` only                                                  |
| distributed presence cost   | none, because distributed presence is not implemented                                |
| backpressure                | delegated to socket and Redis client layers                                          |
| relay readiness             | `_ready` must be true for Redis publish                                              |
| channel isolation           | controlled by `prefix`                                                               |
| namespace isolation         | packet-level filter after JSON parse                                                 |
| remote payload requirements | string `room`, string `data`                                                         |
| relay recursion             | avoided by inbound `super.broadcast()`                                               |
| Redis errors                | swallowed by no-op listeners or publish catch                                        |
| serialization errors        | `JSON.stringify()` occurs before publish `try/catch`                                 |
| shutdown                    | `close()` is best-effort and not awaited                                             |
| major optimization          | use targeted rooms, string packets, sensible prefixes, and one adapter per namespace |

---

Reply: “Begin Chapter 8” to continue.

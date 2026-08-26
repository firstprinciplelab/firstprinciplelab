# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 4 — Redis Pub/Sub Relay Behavior**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Summary**

`RedisClusterAdapter` adds Redis Pub/Sub relay on top of local room broadcasting. Its relay path is intentionally simple: `broadcast()` sends to local room members first through `RoomManager`, then, only when `_ready === true`, publishes a JSON packet to one Redis channel. Subscriber clients on other nodes receive that packet, ignore messages from the same `serverId`, filter by namespace when `nsp` is present, validate that `room` and `data` are strings, and finally call `super.broadcast(room, data, null)` for local delivery on the receiving node. 

---

## **2. Relay Design**

The module’s source comment describes the adapter as:

```txt
Cluster-aware room adapter using Redis pub/sub.
Design:
- Local broadcasts are immediate.
- Cross-node propagation happens via a single Redis channel.
Note:
- This adapter is "broadcast-only" and does NOT implement distributed room presence.
```

Executable code matches that comment. There is one Redis channel, one publisher client, one subscriber client, no Redis-backed room membership store, and no distributed presence API. 

---

## **3. Pub/Sub Channel**

### **Channel Formula**

```js
this.channel = `${this.prefix}ws:rooms`;
```

### **Default Channel**

```txt
rawnode:ws:rooms
```

because the constructor default prefix is:

```js
prefix = 'rawnode:'
```

### **Examples**

| Constructor Prefix | Computed Channel    |
| ------------------ | ------------------- |
| omitted            | `rawnode:ws:rooms`  |
| `'rawnode:'`       | `rawnode:ws:rooms`  |
| `'prod:'`          | `prod:ws:rooms`     |
| `'staging:'`       | `staging:ws:rooms`  |
| `'tenant:a:'`      | `tenant:a:ws:rooms` |
| `''`               | `ws:rooms`          |

> Tip
> Use `prefix` as the deployment boundary. If staging and production share Redis but should not exchange room broadcasts, give them different prefixes.

---

## **4. Redis Client Layout**

The constructor creates two Redis clients:

```js
this.pub = createClient(options);
this.sub = createClient(options);
```

| Field | Created By              | Purpose                               |
| ----- | ----------------------- | ------------------------------------- |
| `pub` | `createClient(options)` | Publishes outbound room relay packets |
| `sub` | `createClient(options)` | Subscribes to inbound relay packets   |

The adapter does not call `connect()` directly. Any auto-connect, lazy-connect, reconnection, authentication, cluster, sentinel, or standalone behavior is delegated to the external `#redis` implementation returned by `createClient(options)`. The adapter only uses `.on()`, `.subscribe()`, `.publish()`, and optional `.quit?.()` on those clients. 

---

## **5. Readiness Gate**

The adapter starts in a not-ready state:

```js
this._ready = false;
```

It becomes ready only after the subscriber client emits `ready`:

```js
this.sub.on('ready', () => {
  this._ready = true;
  this.sub.subscribe(this.channel);
});
```

### **Behavior Before and After Readiness**

| State              | Local Broadcast | Redis Publish |                               Redis Subscribe |
| ------------------ | --------------: | ------------: | --------------------------------------------: |
| `_ready === false` |             Yes |            No |            Not yet subscribed by this adapter |
| `_ready === true`  |             Yes |           Yes | `sub.subscribe(this.channel)` has been called |

> Warning
> Local delivery does not prove Redis relay is active. `broadcast()` always calls `super.broadcast(...)` first, even when `_ready` is still `false`.

---

## **6. Broadcast Relay Flow**

### **Method**

```js
broadcast(room, data, senderSocket = null)
```

### **Execution Order**

```txt
broadcast(room, data, senderSocket)
 ├─ 1. Local fanout
 │    └─ super.broadcast(room, data, senderSocket)
 │
 ├─ 2. Readiness check
 │    └─ if (!this._ready) return
 │
 ├─ 3. Build JSON relay packet
 │    └─ { senderServer, nsp, room, data }
 │
 └─ 4. Publish to Redis
      └─ this.pub.publish(this.channel, packet)
```

The inherited local broadcast path looks up `this.rooms.get(room)` and calls `socket.rawSend(message)` for each local member, excluding `senderSocket` when supplied. 

---

## **7. Local-First Delivery**

The first line inside `RedisClusterAdapter.broadcast()` is:

```js
super.broadcast(room, data, senderSocket);
```

This means:

| Condition                            | Local Delivery Result                                       |
| ------------------------------------ | ----------------------------------------------------------- |
| Redis client not connected           | Local broadcast still runs                                  |
| Subscriber not ready                 | Local broadcast still runs                                  |
| `pub.publish()` throws synchronously | Local broadcast already happened                            |
| No local room exists                 | Inherited `RoomManager.broadcast()` returns without sending |
| `senderSocket` is supplied           | Sender is excluded from local delivery on this node         |

> Note
> The Redis relay is additive. It does not replace local room delivery.

---

## **8. Redis Publish Packet Shape**

When `_ready === true`, the adapter publishes:

```js
const packet = JSON.stringify({
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
});

this.pub.publish(this.channel, packet);
```

### **Wire Packet**

```json
{
  "senderServer": "abc123xyz",
  "nsp": "/chat",
  "room": "lobby",
  "data": "[\"chat:message\",{\"text\":\"hello\"}]"
}
```

### **Field Reference**

| Field          | Type Expected by Receiver             | Source                          | Purpose                          |
| -------------- | ------------------------------------- | ------------------------------- | -------------------------------- |
| `senderServer` | Any comparable value                  | `this.serverId`                 | Loop protection                  |
| `nsp`          | String when generated by this adapter | `this.namespace`                | Namespace scoping                |
| `room`         | `string` required on receive          | `broadcast(room, ...)` argument | Target local room                |
| `data`         | `string` required on receive          | `broadcast(..., data)` argument | Raw message sent to room members |

> Warning
> For cross-node delivery, `room` and `data` must be strings. The remote handler ignores packets where either field is not a string.

---

## **9. What `data` Should Contain**

The adapter does not create event envelopes. It relays a raw string.

In the events skin, room broadcasts usually carry JSON event packets such as:

```js
JSON.stringify([event, data])
```

So a typical Redis adapter payload is:

```js
const msg = JSON.stringify(['chat:message', {
  text: 'hello'
}]);

rooms.broadcast('lobby', msg);
```

The published Redis packet then contains that string as `data`:

```json
{
  "senderServer": "node-a-id",
  "nsp": "/",
  "room": "lobby",
  "data": "[\"chat:message\",{\"text\":\"hello\"}]"
}
```

Remote nodes rebroadcast only the `data` string to local room members.

---

## **10. Publish Error Handling**

Redis publish is wrapped in a synchronous `try/catch`:

```js
try {
  this.pub.publish(this.channel, packet);
} catch {
  // ignore
}
```

### **Confirmed Behavior**

| Error Type                                 | Adapter Behavior                     |
| ------------------------------------------ | ------------------------------------ |
| Synchronous exception from `pub.publish()` | Ignored                              |
| Promise rejection from `pub.publish()`     | Not awaited or caught by this method |
| Redis client `error` event                 | Swallowed by no-op listener          |
| Failed local `rawSend()`                   | Not caught by Redis adapter code     |

> Warning
> `broadcast()` does not await `pub.publish()`. If the Redis client returns a Promise that later rejects, this adapter does not handle that rejection in `broadcast()`.

---

## **11. Subscriber Wiring**

The adapter subscribes only after the subscriber emits `ready`:

```js
this.sub.on('ready', () => {
  this._ready = true;
  this.sub.subscribe(this.channel);
});
```

It handles messages like this:

```js
this.sub.on('message', (channel, payload) => {
  if (channel !== this.channel) return;
  this._handleClusterPayload(payload);
});
```

### **Subscriber Message Filter**

| Incoming Channel              | Behavior             |
| ----------------------------- | -------------------- |
| exactly equals `this.channel` | Payload is processed |
| different from `this.channel` | Ignored              |

---

## **12. Inbound Relay Flow**

Inbound Redis payloads are handled by:

```js
_handleClusterPayload(payload)
```

### **Processing Flow**

```txt
_handleClusterPayload(payload)
 ├─ JSON.parse(payload)
 │
 ├─ if packet.senderServer === this.serverId
 │    └─ return
 │
 ├─ if packet.nsp && packet.nsp !== this.namespace
 │    └─ return
 │
 ├─ const room = packet.room
 ├─ const data = packet.data
 │
 ├─ if typeof room !== 'string'
 │    └─ return
 │
 ├─ if typeof data !== 'string'
 │    └─ return
 │
 └─ super.broadcast(room, data, null)
```

Malformed JSON is caught and ignored. Invalid packet shapes are also ignored. 

---

## **13. Loop Protection**

Each adapter instance generates:

```js
this.serverId = Math.random().toString(36).substr(2, 9);
```

Outbound packets include:

```js
senderServer: this.serverId
```

Inbound packets are ignored when:

```js
packet.senderServer === this.serverId
```

### **Why It Exists**

Without this check, a node could receive its own Redis publish and rebroadcast the message to its local room members a second time.

### **Behavior Table**

| Packet `senderServer` | Local `serverId` | Result                                 |
| --------------------- | ---------------- | -------------------------------------- |
| same                  | same             | Ignored                                |
| different             | local value      | Eligible for namespace/type validation |
| missing               | local value      | Not rejected by loop check             |

> Note
> `serverId` is generated in memory. It is not stable across process restarts.

---

## **14. Namespace Scoping**

The constructor sets:

```js
this.namespace = meta.namespace || '/';
```

Outbound packets include:

```js
nsp: this.namespace
```

Inbound packets are filtered with:

```js
if (packet.nsp && packet.nsp !== this.namespace) return;
```

### **Namespace Acceptance Rules**

| Local Namespace | Incoming `packet.nsp` | Result                                    |
| --------------- | --------------------- | ----------------------------------------- |
| `'/'`           | `'/'`                 | Accepted                                  |
| `'/chat'`       | `'/chat'`             | Accepted                                  |
| `'/chat'`       | `'/admin'`            | Ignored                                   |
| `'/chat'`       | `''`                  | Accepted if `room` and `data` are strings |
| `'/chat'`       | missing               | Accepted if `room` and `data` are strings |
| `'/chat'`       | `null`                | Accepted if `room` and `data` are strings |

> Warning
> Namespace filtering is conditional on `packet.nsp` being truthy. A malformed or legacy packet without `nsp` is not rejected by the namespace check.

---

## **15. Remote Delivery Behavior**

A valid inbound relay packet ends with:

```js
super.broadcast(room, data, null);
```

That means the receiving node performs a local room broadcast with no sender exclusion.

| Local Publishing Node                            | Remote Receiving Node               |
| ------------------------------------------------ | ----------------------------------- |
| `super.broadcast(room, data, senderSocket)`      | `super.broadcast(room, data, null)` |
| Can exclude the sender socket by object identity | Does not exclude any socket         |
| Then publishes to Redis if ready                 | Does not republish to Redis         |

> Note
> `_handleClusterPayload()` calls the parent class directly. It does not call `this.broadcast()`, so received Redis messages are not republished back into Redis by this module.

---

## **16. Relay Does Not Recurse**

This line is important:

```js
super.broadcast(room, data, null);
```

The inbound handler does **not** call:

```js
this.broadcast(room, data, null);
```

### **Effect**

```txt
Redis message received
 └─ local RoomManager broadcast only
    └─ no new Redis publish from this handler
```

This prevents a Redis relay storm where each node republishes every received cluster message.

---

## **17. Malformed Payload Handling**

The entire inbound handler is wrapped in:

```js
try {
  ...
} catch {
  // ignore malformed payload
}
```

### **Ignored Payloads**

| Payload / Packet                    | Reason Ignored                                       |
| ----------------------------------- | ---------------------------------------------------- |
| non-JSON string                     | `JSON.parse(payload)` throws                         |
| JSON array                          | `packet.room` / `packet.data` likely fail validation |
| JSON object without string `room`   | `typeof room !== 'string'`                           |
| JSON object without string `data`   | `typeof data !== 'string'`                           |
| packet from same `serverId`         | loop protection                                      |
| packet with truthy mismatched `nsp` | namespace filter                                     |

### **Examples**

Ignored because payload is not JSON:

```txt
not-json
```

Ignored because `room` is not a string:

```json
{
  "senderServer": "node-b",
  "nsp": "/",
  "room": 123,
  "data": "[\"event\",{}]"
}
```

Ignored because `data` is not a string:

```json
{
  "senderServer": "node-b",
  "nsp": "/",
  "room": "lobby",
  "data": { "event": "chat" }
}
```

Accepted by this module if `senderServer` differs and namespace matches:

```json
{
  "senderServer": "node-b",
  "nsp": "/",
  "room": "lobby",
  "data": "[\"chat\",{\"text\":\"hello\"}]"
}
```

---

## **18. End-to-End Relay Example**

### **Node A**

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'rawnode:',
  { namespace: '/chat' }
);

const msg = JSON.stringify(['chat:message', {
  text: 'hello from node A'
}]);

rooms.broadcast('lobby', msg);
```

### **Published Redis Packet**

```json
{
  "senderServer": "node-a-random-id",
  "nsp": "/chat",
  "room": "lobby",
  "data": "[\"chat:message\",{\"text\":\"hello from node A\"}]"
}
```

### **Node B Receive Path**

```txt
sub receives message on rawnode:ws:rooms
 ├─ channel matches
 ├─ JSON parses
 ├─ senderServer differs
 ├─ nsp === "/chat"
 ├─ room is string
 ├─ data is string
 └─ local room members in "lobby" receive data
```

---

## **19. Sender Exclusion Across Nodes**

`senderSocket` only exists as a local object reference. It is not serialized into the Redis packet.

### **Publishing Node**

```js
super.broadcast(room, data, senderSocket);
```

The sender can be excluded locally.

### **Receiving Node**

```js
super.broadcast(room, data, null);
```

No socket is excluded remotely.

| Scenario                                                                 | Sender Receives?                          |
| ------------------------------------------------------------------------ | ----------------------------------------- |
| Sender socket is in room on publishing node and passed as `senderSocket` | No                                        |
| Other sockets in room on publishing node                                 | Yes                                       |
| Sockets in same room on remote nodes                                     | Yes                                       |
| Same user connected separately on remote node                            | Yes, if that remote socket is in the room |

> Note
> The adapter has no cluster-wide socket identity exclusion. It does not serialize sender socket ID, user ID, or connection ID.

---

## **20. Relationship to EventSocket Room Broadcasts**

`EventSocket.to(room).emit(event, data)` constructs a raw JSON array message and calls:

```js
this.rooms.broadcast(room, msg, this);
```

When `this.rooms` is a `RedisClusterAdapter`, the call becomes:

```txt
EventSocket.to(room).emit(...)
 └─ RedisClusterAdapter.broadcast(room, msg, senderSocket)
    ├─ local sender-excluding room delivery
    └─ Redis relay if ready
```

The adapter does not inspect the event name or payload. It only relays the raw string.  

---

## **21. Redis Relay and Acknowledgements**

The Redis adapter does not implement cross-node acknowledgement routing.

### **Confirmed**

| Capability                    | Implemented? | Why                                          |
| ----------------------------- | -----------: | -------------------------------------------- |
| Room broadcast relay          |          Yes | `broadcast()` publishes `{ room, data }`     |
| Event ack callback forwarding |           No | No ack map or callback routing exists here   |
| Cross-node `__ack__` routing  |           No | Adapter only relays raw room broadcasts      |
| Direct socket delivery        |           No | No `direct()` method exists                  |
| Distributed request/reply     |           No | No response channel or correlation ID exists |

> Warning
> Do not use this adapter as a distributed RPC or acknowledgement layer. It is a broadcast relay only.

---

## **22. Redis Relay and Distributed Presence**

The Redis adapter does not store membership in Redis. It inherits local membership methods from `RoomManager`.

| Method                                | Source                         | Scope               |
| ------------------------------------- | ------------------------------ | ------------------- |
| `join(room, socket)`                  | `RoomManager`                  | Local process only  |
| `leave(room, socket)`                 | `RoomManager`                  | Local process only  |
| `leaveAll(socket)`                    | `RoomManager`                  | Local process only  |
| `members(room)`                       | `RoomManager`                  | Local process only  |
| `size(room)`                          | `RoomManager`                  | Local process only  |
| `allRooms()`                          | `RoomManager`                  | Local process only  |
| `broadcast(room, data, senderSocket)` | `RedisClusterAdapter` override | Local + Redis relay |

The source comment explicitly states that distributed room presence is not implemented. 

---

## **23. Relay Failure Modes**

### **23.1 Subscriber never becomes ready**

If the subscriber never emits `ready`, `_ready` remains `false`.

Result:

```txt
local room delivery continues
Redis publish never occurs
```

### **23.2 Publish throws synchronously**

The exception is caught and ignored.

Result:

```txt
local delivery already happened
cross-node relay fails silently
```

### **23.3 Malformed Redis message arrives**

The message is ignored.

Result:

```txt
no local broadcast
no error emitted
```

### **23.4 Namespace mismatch**

The message is ignored.

Result:

```txt
no local broadcast
no error emitted
```

### **23.5 Remote room has no local members**

The inherited `RoomManager.broadcast()` returns without sending.

Result:

```txt
message is accepted but no socket receives it on that node
```

---

## **24. Observability Boundaries**

The adapter registers no-op Redis error handlers:

```js
this.pub.on('error', () => {});
this.sub.on('error', () => {});
```

It also ignores malformed payloads and publish exceptions.

### **What the Adapter Does Not Emit**

| Event / Signal    | Emitted by Adapter? |
| ----------------- | ------------------: |
| `ready`           |                  No |
| `error`           |                  No |
| `message`         |                  No |
| `publish:error`   |                  No |
| `subscribe:error` |                  No |
| `malformed`       |                  No |
| `relay`           |                  No |
| `close`           |                  No |

> Tip
> For production monitoring, instrument the Redis clients or wrap `createClient(options)` externally. This adapter intentionally avoids surfacing Redis errors.

---

## **25. Safe Relay Testing Pattern**

Because `_handleClusterPayload()` is an ordinary method, it can be tested directly, but it is internal by convention.

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const adapter = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'test:',
  { namespace: '/chat' }
);

const received = [];

const socket = {
  rawSend(message) {
    received.push(message);
  }
};

adapter.join('lobby', socket);

adapter._handleClusterPayload(JSON.stringify({
  senderServer: 'remote-node',
  nsp: '/chat',
  room: 'lobby',
  data: JSON.stringify(['chat', { text: 'hello' }])
}));

console.log(received);
// [ '["chat",{"text":"hello"}]' ]
```

> Warning
> `_handleClusterPayload()` is important internal machinery, not a stable public API. Prefer integration tests through Redis Pub/Sub when validating production behavior.

---

## **26. Relay Behavior Matrix**

| Action                                   | Redis Ready? |    Local Members Receive? |        Remote Nodes Receive? | Notes                                |
| ---------------------------------------- | -----------: | ------------------------: | ---------------------------: | ------------------------------------ |
| `broadcast('room', msg)`                 |           No |                       Yes |                           No | `_ready` gate stops publish          |
| `broadcast('room', msg)`                 |          Yes |                       Yes | Yes, if subscribed and valid | Normal relay path                    |
| inbound same `senderServer`              |          N/A |                        No |                          N/A | Loop protection                      |
| inbound mismatched `nsp`                 |          N/A |                        No |                          N/A | Namespace filter                     |
| inbound missing `nsp`                    |          N/A | Yes, if room/data strings |                          N/A | Namespace check is skipped           |
| inbound non-string `room`                |          N/A |                        No |                          N/A | Invalid packet                       |
| inbound non-string `data`                |          N/A |                        No |                          N/A | Invalid packet                       |
| inbound valid room with no local members |          N/A |           No actual sends |                          N/A | `RoomManager.broadcast()` has no set |

---

## **27. Production Guidelines**

| Guideline                                                | Reason                                                 |
| -------------------------------------------------------- | ------------------------------------------------------ |
| Pass serialized event packets as strings                 | Remote handler requires `typeof data === 'string'`     |
| Use one adapter namespace per RawNode namespace          | Prevents cross-namespace room delivery                 |
| Use separate prefixes per environment or tenant group    | Prevents cross-deployment Pub/Sub leakage              |
| Replace namespace room managers before accepting sockets | Existing sockets keep their current `rooms` dependency |
| Monitor Redis outside this adapter                       | Adapter swallows Redis client errors                   |
| Do not rely on `members()` for cluster-wide presence     | Membership is local-only                               |
| Do not expect Redis ack routing                          | Adapter only relays broadcasts                         |
| Call `close()` during shutdown                           | Best-effort Redis client cleanup                       |

---

## **28. Chapter 4 Key Takeaways**

| Topic                | Confirmed Behavior                                        |
| -------------------- | --------------------------------------------------------- |
| Channel              | `${prefix}ws:rooms`                                       |
| Default channel      | `rawnode:ws:rooms`                                        |
| Redis clients        | Separate `pub` and `sub` clients                          |
| Readiness            | `_ready` flips to `true` after subscriber `ready`         |
| Subscription         | `sub.subscribe(this.channel)` runs in the `ready` handler |
| Local delivery       | Always happens before Redis publish                       |
| Publish packet       | JSON object with `senderServer`, `nsp`, `room`, `data`    |
| Remote validation    | Requires string `room` and string `data`                  |
| Loop protection      | Ignores same `senderServer`                               |
| Namespace filtering  | Rejects truthy mismatched `nsp`                           |
| Relay recursion      | Avoided by calling `super.broadcast()` in inbound handler |
| Malformed payloads   | Ignored silently                                          |
| Redis client errors  | Swallowed by no-op handlers                               |
| Distributed presence | Not implemented                                           |
| Direct routing       | Not implemented                                           |
| Ack relay            | Not implemented                                           |

---

Reply: “Begin Chapter 5” to continue.

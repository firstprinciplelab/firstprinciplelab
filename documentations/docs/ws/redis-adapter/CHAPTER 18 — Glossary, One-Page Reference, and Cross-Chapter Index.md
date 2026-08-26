# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 18 — Glossary, One-Page Reference, and Cross-Chapter Index**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Source Availability Note**

Some previously uploaded files have expired in the file-search layer. The local workspace still contains usable copies of the relevant module files used for this chapter:

```txt
/mnt/data/redis-adapter.js
/mnt/data/room-manager.js
```

Upload the source files again to reload or re-verify them through the file-search citation layer.

---

## **2. Chapter Summary**

This chapter condenses the full `RedisClusterAdapter` documentation into a glossary, one-page operator reference, behavior tables, and a cross-chapter index. It is designed for maintainers, reviewers, and operators who need a fast way to answer:

```txt
What does this module do?
What does it not do?
Which API should I call?
What is local-only?
What goes through Redis?
What can fail silently?
What must be true for cross-node room broadcast to work?
```

No new APIs are introduced in this chapter.

---

## **3. One-Paragraph Module Summary**

`RedisClusterAdapter` is a server-side room adapter for RawNode WebSocket’s events skin. It extends `RoomManager`, keeps room membership in a local in-memory `Map`, broadcasts locally first, and then relays room messages through Redis Pub/Sub when its subscriber client has emitted `ready`. It publishes one JSON packet to one channel, `${prefix}ws:rooms`, and remote adapters rebroadcast valid packets to their own local room members. It is broadcast-only and does not implement distributed room presence, direct socket routing, acknowledgement relay, durable delivery, Redis payload authentication, event-envelope validation, or adapter-level metrics.

---

## **4. One-Page API Reference**

| API                                              | Type             |               Scope | Redis-Aware? | Purpose                                      |
| ------------------------------------------------ | ---------------- | ------------------: | -----------: | -------------------------------------------- |
| `RedisClusterAdapter`                            | class export     |              module |          Yes | Local room manager with Redis Pub/Sub relay  |
| `new RedisClusterAdapter(options, prefix, meta)` | constructor      |             adapter |          Yes | Create Redis-backed room adapter             |
| `broadcast(room, data, senderSocket = null)`     | method override  |       local + Redis |          Yes | Send locally, then publish to Redis if ready |
| `close()`                                        | method           |             adapter |          Yes | Best-effort Redis client shutdown            |
| `join(room, socket)`                             | inherited method |          local only |           No | Add socket to local room                     |
| `leave(room, socket)`                            | inherited method |          local only |           No | Remove socket from local room                |
| `leaveAll(socket)`                               | inherited method |          local only |           No | Remove socket from all local rooms           |
| `has(room, socket)`                              | inherited method |          local only |           No | Check local membership                       |
| `size(room)`                                     | inherited method |          local only |           No | Count local members                          |
| `members(room)`                                  | inherited method |          local only |           No | Return local socket objects                  |
| `allRooms()`                                     | inherited method |          local only |           No | Return local room keys                       |
| `_handleClusterPayload(payload)`                 | internal method  | local + Redis input |          Yes | Parse inbound relay and rebroadcast locally  |

---

## **5. Constructor Reference Card**

### **Signature**

```js
new RedisClusterAdapter(options = {}, prefix = 'rawnode:', meta = {})
```

### **Defaults**

| Parameter        | Default             |
| ---------------- | ------------------- |
| `options`        | `{}`                |
| `prefix`         | `'rawnode:'`        |
| `meta`           | `{}`                |
| `meta.namespace` | falls back to `'/'` |

### **Initialized Fields**

| Field       | Value                                     |   |      |
| ----------- | ----------------------------------------- | - | ---- |
| `options`   | constructor `options`                     |   |      |
| `prefix`    | constructor `prefix`                      |   |      |
| `namespace` | `meta.namespace                           |   | '/'` |
| `serverId`  | `Math.random().toString(36).substr(2, 9)` |   |      |
| `channel`   | `` `${this.prefix}ws:rooms` ``            |   |      |
| `pub`       | `createClient(options)`                   |   |      |
| `sub`       | `createClient(options)`                   |   |      |
| `_ready`    | `false`                                   |   |      |

### **Default Channel**

```txt
rawnode:ws:rooms
```

---

## **6. Broadcast Reference Card**

### **Call**

```js
rooms.broadcast(room, data, senderSocket);
```

### **Execution Order**

```txt
1. super.broadcast(room, data, senderSocket)
2. if _ready is false, return
3. JSON.stringify({ senderServer, nsp, room, data })
4. pub.publish(channel, packet)
```

### **Cluster-Safe Input Shape**

```js
rooms.broadcast(
  'lobby',
  JSON.stringify(['chat:message', { text: 'hello' }]),
  senderSocket
);
```

### **Important Rules**

| Rule                           | Meaning                                                      |
| ------------------------------ | ------------------------------------------------------------ |
| local delivery happens first   | Redis failure does not stop already-attempted local delivery |
| `_ready === false` skips Redis | local broadcast still happens                                |
| `room` should be a string      | remote adapters reject non-string `room`                     |
| `data` should be a string      | remote adapters reject non-string `data`                     |
| `senderSocket` is local-only   | not serialized into Redis packet                             |
| publish result is ignored      | no delivery confirmation                                     |

---

## **7. Redis Relay Packet Reference Card**

### **Outbound Packet Object**

```js
{
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
}
```

### **Published As**

```js
JSON.stringify({
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
})
```

### **Published To**

```js
this.pub.publish(this.channel, packet);
```

### **Channel Formula**

```js
`${prefix}ws:rooms`
```

### **Valid Remote Packet Example**

```json
{
  "senderServer": "remote-node",
  "nsp": "/chat",
  "room": "lobby",
  "data": "[\"chat:message\",{\"text\":\"hello\"}]"
}
```

---

## **8. Inbound Relay Reference Card**

Inbound Redis messages are accepted only when the Redis message event uses the adapter’s exact channel:

```js
if (channel !== this.channel) return;
```

Then `_handleClusterPayload(payload)` applies these rules:

| Check                                            | Required for Delivery |
| ------------------------------------------------ | --------------------: |
| payload parses as JSON                           |                   Yes |
| `packet.senderServer !== this.serverId`          |                   Yes |
| `packet.nsp` is falsy or equals `this.namespace` |                   Yes |
| `typeof packet.room === 'string'`                |                   Yes |
| `typeof packet.data === 'string'`                |                   Yes |

Valid inbound packets are delivered with:

```js
super.broadcast(room, data, null);
```

The inbound path does **not** republish to Redis.

---

## **9. Redis Channel Cheat Sheet**

| Deployment Need           | Prefix Example     | Channel                  |
| ------------------------- | ------------------ | ------------------------ |
| default                   | `'rawnode:'`       | `rawnode:ws:rooms`       |
| production                | `'prod:'`          | `prod:ws:rooms`          |
| staging                   | `'staging:'`       | `staging:ws:rooms`       |
| production chat namespace | `'prod:chat:'`     | `prod:chat:ws:rooms`     |
| tenant A                  | `'prod:tenant-a:'` | `prod:tenant-a:ws:rooms` |
| tenant B                  | `'prod:tenant-b:'` | `prod:tenant-b:ws:rooms` |
| no prefix                 | `''`               | `ws:rooms`               |

Use the same prefix for nodes that should exchange broadcasts. Use different prefixes for deployments that must not exchange broadcasts.

---

## **10. Namespace Cheat Sheet**

The adapter stores:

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

### **Acceptance Matrix**

| Local Namespace | Incoming `packet.nsp` | Accepted? |
| --------------- | --------------------- | --------: |
| `'/'`           | `'/'`                 |       Yes |
| `'/'`           | `'/chat'`             |        No |
| `'/chat'`       | `'/chat'`             |       Yes |
| `'/chat'`       | `'/admin'`            |        No |
| `'/chat'`       | missing               |       Yes |
| `'/chat'`       | `''`                  |       Yes |
| `'/chat'`       | `null`                |       Yes |

> Warning
> Namespace filtering is a routing filter, not authentication. Missing or falsy `nsp` values are accepted if the remaining checks pass.

---

## **11. Local-Only vs Cluster-Relay Behavior**

| Operation                                          | Local? |     Redis? |              Cluster-Wide? |
| -------------------------------------------------- | -----: | ---------: | -------------------------: |
| `join(room, socket)`                               |    Yes |         No |                         No |
| `leave(room, socket)`                              |    Yes |         No |                         No |
| `leaveAll(socket)`                                 |    Yes |         No |                         No |
| `has(room, socket)`                                |    Yes |         No |                         No |
| `size(room)`                                       |    Yes |         No |                         No |
| `members(room)`                                    |    Yes |         No |                         No |
| `allRooms()`                                       |    Yes |         No |                         No |
| `broadcast(room, data, senderSocket)` before ready |    Yes |         No |                         No |
| `broadcast(room, data, senderSocket)` after ready  |    Yes |        Yes |       Broadcast relay only |
| inbound Redis relay                                |    Yes | Input only | Local delivery on receiver |

---

## **12. Failure Visibility Cheat Sheet**

| Failure / Condition               | Adapter Behavior            |         Visible by Default? |
| --------------------------------- | --------------------------- | --------------------------: |
| Redis client `error` event        | swallowed by no-op listener |                          No |
| malformed inbound JSON            | caught and ignored          |                          No |
| inbound same `senderServer`       | ignored                     |                          No |
| inbound namespace mismatch        | ignored                     |                          No |
| inbound non-string `room`         | ignored                     |                          No |
| inbound non-string `data`         | ignored                     |                          No |
| `_ready === false`                | publish skipped             | Only by inspecting `_ready` |
| synchronous `pub.publish()` error | caught and ignored          |                          No |
| async publish rejection           | not awaited                 |    No direct adapter signal |
| `JSON.stringify()` error          | can throw                   |                         Yes |
| local `socket.rawSend()` error    | can throw                   |                         Yes |
| `close()` `quit()` sync error     | caught and ignored          |                          No |

---

## **13. Glossary**

| Term                     | Meaning in This Module                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| **adapter**              | `RedisClusterAdapter`, the room manager plus Redis relay class                              |
| **broadcast**            | Sending a raw message to room members, locally first and optionally through Redis           |
| **channel**              | Redis Pub/Sub channel computed as `${prefix}ws:rooms`                                       |
| **cluster relay**        | Best-effort cross-node room broadcast through Redis Pub/Sub                                 |
| **data**                 | Raw string message sent to room members; usually `JSON.stringify([event, payload])`         |
| **distributed presence** | Cluster-wide room membership; not implemented                                               |
| **inbound relay**        | Redis Pub/Sub payload received by the subscriber and processed by `_handleClusterPayload()` |
| **local presence**       | Room membership stored in the current adapter instance’s `rooms` map                        |
| **loop protection**      | Ignoring inbound packets whose `senderServer` matches local `serverId`                      |
| **namespace**            | Routing metadata stored as `this.namespace` and sent as `nsp`                               |
| **prefix**               | String used to compute the Redis channel                                                    |
| **publisher**            | `this.pub`, Redis client used for outbound `publish()`                                      |
| **ready**                | Internal `_ready === true`, set when subscriber emits `ready`                               |
| **room**                 | Room key used by `RoomManager`; must be string for remote relay delivery                    |
| **RoomManager**          | Base class that stores local rooms in `Map<room, Set<socket>>`                              |
| **senderSocket**         | Optional local socket object excluded from local broadcast by object identity               |
| **serverId**             | Random adapter instance identifier used for loop protection                                 |
| **subscriber**           | `this.sub`, Redis client used for Pub/Sub subscription                                      |
| **wire packet**          | JSON object string containing `senderServer`, `nsp`, `room`, and `data`                     |

---

## **14. Common Questions in One Table**

| Question                                        | Answer                                         |
| ----------------------------------------------- | ---------------------------------------------- |
| Does Redis store room members?                  | No. Room membership is local.                  |
| Does `size(room)` count all servers?            | No. It counts local members only.              |
| Does `broadcast()` send locally before Redis?   | Yes. Local broadcast is first.                 |
| Can local broadcast work before Redis is ready? | Yes. `_ready` only gates Redis publish.        |
| What is the default channel?                    | `rawnode:ws:rooms`                             |
| What packet fields are sent to Redis?           | `senderServer`, `nsp`, `room`, `data`          |
| Does the adapter relay objects as `data`?       | Local maybe; remote rejects non-string `data`. |
| Does it support binary relay?                   | No. Inbound `data` must be string.             |
| Does it emit `ready` or `error` events?         | No adapter-level events are emitted.           |
| Does it retry failed publishes?                 | No.                                            |
| Does it provide ack callbacks?                  | No.                                            |
| Does it provide direct socket routing?          | No.                                            |
| Does it implement WebRTC direct fallback?       | No.                                            |
| Does `close()` clear local rooms?               | No.                                            |
| Does `close()` await Redis shutdown?            | No.                                            |

---

## **15. “Use It When / Do Not Use It When”**

### **Use `RedisClusterAdapter` When**

| Scenario                                            |      Fit |
| --------------------------------------------------- | -------: |
| multiple server processes need room broadcast relay | Good fit |
| room membership can remain local                    | Good fit |
| Redis Pub/Sub is trusted infrastructure             | Good fit |
| application sends serialized event packets          | Good fit |
| local-only presence APIs are acceptable             | Good fit |
| best-effort broadcast relay is acceptable           | Good fit |

### **Do Not Use It As-Is When**

| Scenario                                 | Reason                                  |
| ---------------------------------------- | --------------------------------------- |
| global room presence is required         | distributed presence is not implemented |
| direct socket routing is required        | no `direct()` method                    |
| durable delivery is required             | no queue, retry, or persistence         |
| publish confirmation is required         | publish result is ignored               |
| acknowledgement relay is required        | no ack routing                          |
| Redis channel has untrusted publishers   | valid packets can trigger broadcasts    |
| strict namespace enforcement is required | missing/falsy `nsp` is accepted         |
| adapter-level metrics are required       | no metrics or events are built in       |

---

## **16. Minimal Correct Setup**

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

const msg = JSON.stringify(['chat:message', {
  text: 'hello'
}]);

rooms.broadcast('lobby', msg);
```

### **Expected Values**

```js
rooms.prefix;    // "prod:"
rooms.channel;   // "prod:ws:rooms"
rooms.namespace; // "/chat"
rooms._ready;    // false until subscriber emits "ready"
```

---

## **17. Minimal Correct Namespace Wiring**

```js
import { RealtimeIO } from './src/ws/engine/RealtimeIO.js';
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const io = new RealtimeIO({
  path: '/ws'
});

const chat = io.of('/chat');

chat.rooms = new RedisClusterAdapter(
  { host: '127.0.0.1', port: 6379 },
  'prod:',
  { namespace: chat.name }
);

chat.on('connection', (socket) => {
  socket.join('lobby');

  socket.on('chat:message', (payload) => {
    socket.to('lobby').emit('chat:message', payload);
  });
});
```

### **Timing Rule**

Assign the adapter before sockets connect.

---

## **18. Safe Broadcast Wrapper**

```js
function broadcastEvent(rooms, room, event, payload, senderSocket = null) {
  if (typeof room !== 'string') {
    throw new TypeError('broadcastEvent(): room must be a string');
  }

  if (typeof event !== 'string') {
    throw new TypeError('broadcastEvent(): event must be a string');
  }

  const data = JSON.stringify([event, payload]);

  rooms.broadcast(room, data, senderSocket);
}
```

### **Usage**

```js
broadcastEvent(chat.rooms, 'lobby', 'chat:message', {
  text: 'hello'
}, socket);
```

This preserves the adapter’s expected cluster-safe input shape.

---

## **19. Safe Diagnostic Snapshot**

```js
function inspectRedisClusterAdapter(label, rooms) {
  return {
    label,
    adapter: rooms.constructor?.name,
    prefix: rooms.prefix,
    channel: rooms.channel,
    namespace: rooms.namespace,
    ready: rooms._ready,
    localRooms: rooms.allRooms(),
    hasDirectRouting: typeof rooms.direct === 'function'
  };
}
```

### **Expected Example**

```js
{
  label: 'chat',
  adapter: 'RedisClusterAdapter',
  prefix: 'prod:',
  channel: 'prod:ws:rooms',
  namespace: '/chat',
  ready: true,
  localRooms: ['lobby'],
  hasDirectRouting: false
}
```

---

## **20. Fast Troubleshooting Map**

| Symptom                                       | First Check                        | Likely Fix                                   |
| --------------------------------------------- | ---------------------------------- | -------------------------------------------- |
| local clients receive, remote clients do not  | `rooms._ready`                     | ensure subscriber emits `ready`              |
| no cross-node relay                           | `rooms.channel` on each node       | align prefixes                               |
| relay ignored across namespace                | `rooms.namespace` and packet `nsp` | align namespace metadata                     |
| remote node receives nothing                  | `rooms.size(room)` on remote node  | ensure local remote sockets joined room      |
| object payload works locally but not remotely | `typeof data`                      | serialize `data` string                      |
| numeric room works locally but not remotely   | `typeof room`                      | use string room names                        |
| Redis errors are invisible                    | Redis client monitoring            | instrument outside adapter                   |
| duplicate messages                            | application send path              | avoid double direct + room sends             |
| sender receives on remote session             | sender exclusion scope             | implement app-level user filtering           |
| WebRTC direct fallback unavailable            | `typeof rooms.direct`              | this adapter does not support direct routing |

---

## **21. Cross-Chapter Index**

| Topic                                | Best Chapter |
| ------------------------------------ | ------------ |
| overview and mental model            | Chapter 1    |
| construction and adapter wiring      | Chapter 2    |
| public API reference                 | Chapter 3    |
| Redis Pub/Sub relay behavior         | Chapter 4    |
| room semantics and local presence    | Chapter 5    |
| operational recipes                  | Chapter 6    |
| performance and optimization         | Chapter 7    |
| security and safety                  | Chapter 8    |
| troubleshooting matrix               | Chapter 9    |
| compatibility and FAQ                | Chapter 10   |
| contract tests and deployment audit  | Chapter 11   |
| maintenance and extension boundaries | Chapter 12   |
| operator runbook                     | Chapter 13   |
| annotated source walkthrough         | Chapter 14   |
| wire protocol fixtures               | Chapter 15   |
| formal runtime contract              | Chapter 16   |
| copy/paste integration templates     | Chapter 17   |
| glossary and one-page reference      | Chapter 18   |

---

## **22. Documentation Accuracy Checklist**

| Statement                                                        | Status      |
| ---------------------------------------------------------------- | ----------- |
| `RedisClusterAdapter` is the only export from `redis-adapter.js` | ✅ Confirmed |
| It extends `RoomManager`                                         | ✅ Confirmed |
| Local room membership is inherited and local-only                | ✅ Confirmed |
| Redis clients are created with `createClient(options)`           | ✅ Confirmed |
| The adapter creates one publisher and one subscriber             | ✅ Confirmed |
| Default prefix is `'rawnode:'`                                   | ✅ Confirmed |
| Default namespace is `'/'`                                       | ✅ Confirmed |
| Channel is `${prefix}ws:rooms`                                   | ✅ Confirmed |
| `_ready` starts `false`                                          | ✅ Confirmed |
| Subscriber `ready` sets `_ready = true` and subscribes           | ✅ Confirmed |
| Local broadcast happens before Redis publish                     | ✅ Confirmed |
| Redis publish is skipped when `_ready` is false                  | ✅ Confirmed |
| Inbound same-server packets are ignored                          | ✅ Confirmed |
| Inbound truthy namespace mismatches are ignored                  | ✅ Confirmed |
| Inbound missing/falsy namespaces are accepted                    | ✅ Confirmed |
| Inbound `room` and `data` must be strings                        | ✅ Confirmed |
| Inbound relay uses `super.broadcast()`                           | ✅ Confirmed |
| `close()` calls optional `quit()` methods                        | ✅ Confirmed |
| Distributed presence is not implemented                          | ✅ Confirmed |
| Direct routing is not implemented                                | ✅ Confirmed |
| Ack relay is not implemented                                     | ✅ Confirmed |
| Adapter-level metrics/events are not implemented                 | ✅ Confirmed |

---

## **23. Final Non-Feature List**

Do not document or promise these behaviors for the current module:

| Non-Feature                                 |                 Current Status |
| ------------------------------------------- | -----------------------------: |
| distributed room presence                   |                Not implemented |
| Redis-backed `members()`                    |                Not implemented |
| Redis-backed `size()`                       |                Not implemented |
| global `allRooms()`                         |                Not implemented |
| direct socket routing                       |                Not implemented |
| `direct()` method                           |                Not implemented |
| acknowledgement relay                       |                Not implemented |
| Redis publish retry                         |                Not implemented |
| Redis publish confirmation                  |                Not implemented |
| durable queue                               |                Not implemented |
| packet versioning                           |                Not implemented |
| payload signing                             |                Not implemented |
| Redis authentication handling               | Not implemented in this module |
| adapter `ready` event                       |                Not implemented |
| adapter `error` event                       |                Not implemented |
| adapter metrics                             |                Not implemented |
| binary relay protocol                       |                Not implemented |
| strict namespace requirement                |                Not implemented |
| automatic `RealtimeIO` adapter installer    |                      Not shown |
| automatic `SocketIOSkin` Redis installation |                      Not shown |

---

## **24. Production Review Short Form**

Use this short form during code review or deployment review.

```txt
RedisClusterAdapter Review

[ ] Namespace uses RedisClusterAdapter before sockets connect.
[ ] Prefix is explicit for environment/tenant.
[ ] Namespace is explicit and matches logical namespace.
[ ] Redis subscriber supports subscribe(channel).
[ ] Redis subscriber emits ready.
[ ] Broadcast room values are strings.
[ ] Broadcast data values are strings.
[ ] Application uses serialized event packets.
[ ] Room joins are authorized before join().
[ ] Redis is trusted/private.
[ ] Redis monitoring exists outside adapter.
[ ] Local presence is not treated as global.
[ ] WebRTC direct routing is not expected from this adapter.
[ ] close() is called during shutdown.
[ ] Operators understand close() is best-effort and not awaited.
```

---

## **25. Chapter 18 Key Takeaways**

| Topic             | Compact Rule                                                                     |   |      |
| ----------------- | -------------------------------------------------------------------------------- | - | ---- |
| adapter role      | local room manager plus Redis Pub/Sub relay                                      |   |      |
| storage           | local `Map`, not Redis                                                           |   |      |
| channel           | `${prefix}ws:rooms`                                                              |   |      |
| default channel   | `rawnode:ws:rooms`                                                               |   |      |
| namespace         | `meta.namespace                                                                  |   | '/'` |
| readiness         | `_ready` set by subscriber `ready`                                               |   |      |
| outbound order    | local first, Redis second                                                        |   |      |
| packet shape      | `senderServer`, `nsp`, `room`, `data`                                            |   |      |
| inbound filtering | loop protection, namespace filter, string type checks                            |   |      |
| remote delivery   | local `super.broadcast(room, data, null)`                                        |   |      |
| presence          | local-only                                                                       |   |      |
| sender exclusion  | local-only                                                                       |   |      |
| errors            | mostly silent                                                                    |   |      |
| shutdown          | best-effort Redis `quit?.()` calls                                               |   |      |
| safest usage      | explicit prefix, explicit namespace, string room, serialized string event packet |   |      |
| biggest mistake   | treating this broadcast adapter as distributed presence or direct routing        |   |      |

---

Reply: “Begin Chapter 19” to continue.

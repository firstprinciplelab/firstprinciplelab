# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 13 — Operator Runbook, Incident Response, and Final Deployment Playbook**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Source Availability Note**

Some earlier uploaded files have expired in the file-search layer. This chapter continues from the already established `redis-adapter.js` contract and its direct integration context. Re-upload the source files if you want this chapter re-verified line-by-line against fresh attachments.

---

## **2. Chapter Summary**

This chapter gives production operators a deployment and incident-response playbook for `RedisClusterAdapter`. It focuses on what can be safely operated from the module’s proven behavior: local room state, Redis Pub/Sub relay, namespace filtering, channel prefixing, readiness checks, local-only presence, best-effort shutdown, and silent failure boundaries.

This chapter does **not** add new APIs. It does not claim distributed presence, direct routing, acknowledgement relay, Redis authentication, event schema validation, durable delivery, or adapter-level metrics.

---

## **3. Operational Identity of the Module**

`RedisClusterAdapter` should be operated as:

```txt
A local RoomManager-compatible adapter
+
A Redis Pub/Sub broadcast relay
```

It should **not** be operated as:

| Incorrect Operational Assumption                        | Correct Interpretation                                 |
| ------------------------------------------------------- | ------------------------------------------------------ |
| “Redis stores all room members.”                        | Room membership is local in memory.                    |
| “Redis confirms every room delivery.”                   | Publish is best-effort and not awaited.                |
| “`size(room)` is global.”                               | `size(room)` is local to one adapter instance.         |
| “Namespace filtering is authentication.”                | Namespace filtering is only a routing filter.          |
| “`close()` drains and awaits Redis.”                    | `close()` calls optional `quit()` methods best-effort. |
| “This adapter routes to remote socket IDs.”             | No `direct()` method exists.                           |
| “This adapter handles room broadcast acknowledgements.” | Ack relay is not implemented.                          |

---

## **4. Production Deployment Checklist**

Before enabling Redis-backed room broadcasts in production, verify each item.

| Area                 | Check                                                  | Expected                                |
| -------------------- | ------------------------------------------------------ | --------------------------------------- |
| Adapter installation | Namespace `.rooms` is a `RedisClusterAdapter`          | Yes                                     |
| Installation timing  | Adapter is assigned before sockets connect             | Yes                                     |
| Redis client         | Subscriber supports `.subscribe(channel)`              | Yes                                     |
| Redis client         | Subscriber emits `ready`                               | Yes                                     |
| Redis client         | Subscriber emits `message` with `(channel, payload)`   | Yes                                     |
| Channel              | All intended nodes use the same `prefix`               | Yes                                     |
| Channel              | `rooms.channel` matches across intended nodes          | Yes                                     |
| Namespace            | `meta.namespace` matches logical namespace             | Yes                                     |
| Payloads             | Room names are strings                                 | Yes                                     |
| Payloads             | Broadcast data is a string                             | Yes                                     |
| Payloads             | Data uses the expected event envelope                  | Usually `JSON.stringify([event, data])` |
| Presence             | Local-only room APIs are not used for global decisions | Yes                                     |
| Monitoring           | Redis health is monitored outside this adapter         | Yes                                     |
| Shutdown             | `rooms.close()` is called during process shutdown      | Yes                                     |

---

## **5. Recommended Startup Sequence**

Use a deterministic startup order so sockets are created with the intended room adapter.

```txt
1. Create HTTP/WebSocket server.
2. Create RealtimeIO or SocketIOSkin.
3. Create namespace.
4. Assign namespace.rooms = new RedisClusterAdapter(...).
5. Register namespace middleware and connection handlers.
6. Start accepting upgrades.
7. Monitor Redis readiness externally or inspect rooms._ready diagnostically.
```

### **Example**

```js
import { RealtimeIO } from './src/ws/engine/RealtimeIO.js';
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const io = new RealtimeIO({
  path: '/ws'
});

const chat = io.of('/chat');

chat.rooms = new RedisClusterAdapter(
  {
    host: '127.0.0.1',
    port: 6379
  },
  'prod:',
  {
    namespace: chat.name
  }
);

chat.on('connection', (socket) => {
  socket.join('lobby');

  socket.on('chat:message', (data) => {
    socket.to('lobby').emit('chat:message', data);
  });
});
```

> Warning
> Existing sockets keep the room manager they were constructed with. Replace `namespace.rooms` before accepting connections.

---

## **6. Recommended Shutdown Sequence**

The adapter’s `close()` method performs best-effort Redis cleanup only. It does not clear rooms, await Redis shutdown, or emit a close event.

```txt
1. Stop accepting new upgrades.
2. Let active sockets close or disconnect them through the application.
3. Ensure socket cleanup calls leaveAll().
4. Call rooms.close() for Redis client cleanup.
5. Let process-level Redis monitoring confirm shutdown if required.
```

### **Example**

```js
function shutdownNamespace(namespace) {
  namespace.rooms.close();
}

process.on('SIGTERM', () => {
  shutdownNamespace(chat);
});
```

### **Shutdown Facts**

| Behavior                    | Implemented |
| --------------------------- | ----------: |
| Calls publisher `quit?.()`  |         Yes |
| Calls subscriber `quit?.()` |         Yes |
| Awaits `quit()` results     |          No |
| Clears local room map       |          No |
| Emits adapter `close` event |          No |
| Sets `_ready = false`       |          No |
| Explicitly unsubscribes     |          No |

---

## **7. Production Health Snapshot**

Use this diagnostic shape for logs, debug endpoints, or startup validation.

```js
function redisAdapterHealth(name, rooms) {
  return {
    name,
    adapter: rooms.constructor?.name,
    prefix: rooms.prefix,
    channel: rooms.channel,
    namespace: rooms.namespace,
    ready: rooms._ready,
    localRoomCount: rooms.allRooms().length,
    hasDirectRouting: typeof rooms.direct === 'function'
  };
}
```

Expected for this module:

```js
{
  adapter: 'RedisClusterAdapter',
  channel: 'prod:ws:rooms',
  namespace: '/chat',
  ready: true,
  hasDirectRouting: false
}
```

> Note
> `_ready` is internal by convention, but it is useful for diagnostics because the adapter does not expose a formal readiness event.

---

## **8. Incident Response: Remote Broadcasts Missing**

### **Symptom**

Clients on the publishing node receive room messages, but clients on other nodes do not.

### **Immediate Checks**

| Check                                   | Expected                                          |
| --------------------------------------- | ------------------------------------------------- |
| `rooms._ready` on publisher             | `true`                                            |
| `rooms._ready` on receiver              | `true`                                            |
| `rooms.channel` across nodes            | identical                                         |
| `rooms.namespace` across nodes          | identical for same namespace                      |
| `typeof room`                           | `'string'`                                        |
| `typeof data`                           | `'string'`                                        |
| receiver `rooms.size(room)`             | greater than `0` if local recipients are expected |
| Redis subscriber supports `subscribe()` | yes                                               |

### **Diagnostic Snippet**

```js
console.log({
  ready: rooms._ready,
  channel: rooms.channel,
  namespace: rooms.namespace,
  localRooms: rooms.allRooms(),
  localLobbySize: rooms.size('lobby')
});
```

### **Likely Fixes**

| Cause                                  | Fix                                                  |
| -------------------------------------- | ---------------------------------------------------- |
| `_ready === false`                     | Fix Redis subscriber readiness.                      |
| Channel mismatch                       | Use same prefix.                                     |
| Namespace mismatch                     | Use same `meta.namespace`.                           |
| Non-string data                        | Serialize event packet before broadcast.             |
| No local remote members                | Ensure remote sockets joined the same room name.     |
| Redis client incompatible with Pub/Sub | Use a subscriber-capable Redis client configuration. |

---

## **9. Incident Response: Wrong Namespace Receives Messages**

### **Symptom**

A namespace receives a message that was expected to belong elsewhere.

### **Root Behavior**

Inbound namespace filtering is conditional:

```js
if (packet.nsp && packet.nsp !== this.namespace) return;
```

That means a missing or falsy `nsp` is not rejected by namespace filtering.

### **Immediate Checks**

| Check                   | What to Look For                                         |
| ----------------------- | -------------------------------------------------------- |
| Raw Redis payload       | Does it include `nsp`?                                   |
| `packet.nsp`            | Is it missing, empty, or `null`?                         |
| Local adapter namespace | Does it match expected namespace?                        |
| External publishers     | Are any non-RawNode producers publishing to the channel? |

### **Fix**

Ensure every publisher includes a truthy namespace value:

```js
{
  senderServer: 'node-a',
  nsp: '/chat',
  room: 'lobby',
  data: '["chat:message",{}]'
}
```

For strict namespace isolation, add validation outside this adapter or modify the adapter in a documented breaking change.

---

## **10. Incident Response: Duplicate Messages**

### **Symptom**

A client receives the same event twice.

### **What This Adapter Already Prevents**

The adapter ignores inbound packets whose `senderServer` equals its own `serverId`. It also avoids relay recursion by using parent local broadcast inside inbound handling.

### **Common Application-Level Causes**

| Cause                                   | How to Confirm             | Fix                               |
| --------------------------------------- | -------------------------- | --------------------------------- |
| Direct emit plus room broadcast         | Trace send path            | Use one delivery path             |
| Handler registered multiple times       | Count listeners            | Register once                     |
| Multiple namespace adapters             | Inspect namespace `.rooms` | Install one adapter per namespace |
| Multiple room broadcasts for same event | Add event-level logging    | Deduplicate application logic     |
| External Redis producer duplicates      | Inspect Pub/Sub traffic    | Fix producer                      |

### **Operator Note**

The Redis adapter does not deduplicate messages across application-level sends. It only prevents its own same-node Pub/Sub echo.

---

## **11. Incident Response: Presence Counts Look Wrong**

### **Symptom**

`rooms.size('lobby')` reports fewer members than expected.

### **Correct Interpretation**

`size(room)` is local-only.

```js
const localCount = rooms.size('lobby');
```

This does not include sockets connected to other server processes.

### **Do Not Use Local Presence For**

| Use Case                        | Reason          |
| ------------------------------- | --------------- |
| global room occupancy           | not distributed |
| billing counts                  | incomplete      |
| moderation totals               | incomplete      |
| WebRTC peer limits across nodes | incomplete      |
| cluster-wide emptiness checks   | incomplete      |
| user-online status              | incomplete      |

### **Safe Use**

```js
if (rooms.size('lobby') === 0) {
  console.log('No local members in lobby on this process.');
}
```

---

## **12. Incident Response: Redis Errors Are Invisible**

### **Symptom**

Relay stops working but application logs show no adapter error.

### **Root Behavior**

The adapter registers no-op Redis error listeners:

```js
this.pub.on('error', () => {});
this.sub.on('error', () => {});
```

It also catches synchronous publish errors and ignores malformed inbound payloads.

### **Operational Fix**

Monitor Redis outside the adapter.

Recommended external signals:

| Signal                   | Why                             |
| ------------------------ | ------------------------------- |
| Redis connection status  | Confirms client connectivity    |
| subscriber ready event   | Confirms subscription path      |
| publish attempts         | Confirms outbound relay path    |
| publish failures         | Adapter does not expose them    |
| message receive counts   | Confirms inbound relay path     |
| malformed payload counts | Adapter ignores malformed data  |
| socket disconnect codes  | Detects downstream backpressure |

---

## **13. Incident Response: Backpressure Disconnects**

### **Symptom**

Clients disconnect during heavy room broadcasts.

### **Adapter Boundary**

`RedisClusterAdapter` does not implement its own backpressure queue. It calls:

```js
socket.rawSend(message);
```

Backpressure is delegated to the socket or connection layer.

### **Likely Causes**

| Cause                            | Operational Fix                        |
| -------------------------------- | -------------------------------------- |
| room too large                   | split into topic-specific rooms        |
| event packet too large           | reduce payload size                    |
| broadcast frequency too high     | throttle or batch at application layer |
| slow clients                     | rely on socket backpressure cleanup    |
| global room used for all traffic | create targeted rooms                  |

### **Practical Mitigation**

```js
function emitRoomEvent(rooms, room, event, payload, senderSocket = null) {
  if (typeof room !== 'string') {
    throw new TypeError('room must be a string');
  }

  const data = JSON.stringify([event, payload]);
  rooms.broadcast(room, data, senderSocket);
}
```

This wrapper does not solve backpressure, but it keeps payload shape predictable while you tune fanout and packet size.

---

## **14. Production Logging Recommendations**

Because the adapter is silent by default, add logs around application-level broadcast points.

### **Log Before Broadcast**

```js
function logAndBroadcast(rooms, room, event, payload, senderSocket = null) {
  const data = JSON.stringify([event, payload]);

  console.log('[room:broadcast]', {
    channel: rooms.channel,
    namespace: rooms.namespace,
    ready: rooms._ready,
    room,
    event,
    localSize: rooms.size(room)
  });

  rooms.broadcast(room, data, senderSocket);
}
```

### **Avoid Logging**

| Avoid                                        | Reason                                           |
| -------------------------------------------- | ------------------------------------------------ |
| full payloads with secrets                   | messages may contain credentials or private data |
| every high-frequency broadcast in production | can create log pressure                          |
| raw Redis payloads from untrusted producers  | may contain unsafe content                       |
| complete socket objects                      | may expose internal state                        |

---

## **15. Safe Metrics to Track**

| Metric                           | Type    | Meaning                                |
| -------------------------------- | ------- | -------------------------------------- |
| adapter ready state              | gauge   | `1` when `_ready === true`             |
| local room count                 | gauge   | `rooms.allRooms().length`              |
| selected room local size         | gauge   | `rooms.size(room)`                     |
| application broadcast count      | counter | calls to `rooms.broadcast()`           |
| Redis publish attempt count      | counter | wrapper around `pub.publish()`         |
| Redis receive count              | counter | wrapper around subscriber message path |
| socket disconnect code count     | counter | downstream send health                 |
| malformed external payload count | counter | requires external validation wrapper   |

> Warning
> Adapter-level metrics are not built into this module. Track them through wrappers, Redis client instrumentation, or application code.

---

## **16. Safe Wrapper: Broadcast With Contract Enforcement**

Use this helper at application boundaries.

```js
export function broadcastEvent(rooms, room, event, payload, senderSocket = null) {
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

### **Why This Matches the Adapter**

| Adapter Requirement                     | Wrapper Behavior              |
| --------------------------------------- | ----------------------------- |
| remote `room` must be string            | validates `room`              |
| remote `data` must be string            | creates JSON string           |
| event packet should be consistent       | uses `[event, payload]`       |
| sender exclusion should remain optional | passes `senderSocket` through |

---

## **17. Safe Wrapper: Namespace Installation**

Use this helper when manually assigning a Redis adapter to a namespace.

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

export function installRedisClusterRooms(namespace, redisOptions, prefix = 'rawnode:') {
  const rooms = new RedisClusterAdapter(redisOptions, prefix, {
    namespace: namespace.name
  });

  namespace.rooms = rooms;

  return rooms;
}
```

### **Usage**

```js
const chat = io.of('/chat');

const rooms = installRedisClusterRooms(chat, redisOptions, 'prod:');

console.log({
  channel: rooms.channel,
  namespace: rooms.namespace
});
```

### **Rules**

| Rule                                    | Reason                                                |
| --------------------------------------- | ----------------------------------------------------- |
| Call before sockets connect             | New sockets receive `namespace.rooms` at construction |
| Use one adapter per namespace           | Adapter stores one namespace value                    |
| Keep prefixes consistent per deployment | Prefix determines channel                             |
| Do not expect global presence           | Inherited presence methods are local-only             |

---

## **18. Safe Wrapper: Readiness Assertion**

The adapter has no formal readiness API. A thin diagnostic helper can make checks consistent.

```js
export function assertRedisRoomsReady(rooms) {
  if (rooms._ready !== true) {
    throw new Error(`Redis rooms adapter is not ready for channel "${rooms.channel}".`);
  }
}
```

### **Usage**

```js
try {
  assertRedisRoomsReady(chat.rooms);
} catch (err) {
  console.warn(err.message);
}
```

> Warning
> This uses `_ready`, which is internal by convention. It is acceptable as an operational diagnostic, not as a guarantee that Redis delivery will succeed.

---

## **19. Deployment Patterns**

### **19.1 One Namespace, One Production Channel**

```js
const rooms = new RedisClusterAdapter(redisOptions, 'prod:', {
  namespace: '/chat'
});
```

Result:

```txt
channel: prod:ws:rooms
namespace: /chat
```

Best for a single production namespace with moderate traffic.

---

### **19.2 Multiple Namespaces, Shared Channel**

```js
const chatRooms = new RedisClusterAdapter(redisOptions, 'prod:', {
  namespace: '/chat'
});

const adminRooms = new RedisClusterAdapter(redisOptions, 'prod:', {
  namespace: '/admin'
});
```

Result:

```txt
both use channel: prod:ws:rooms
filter by nsp
```

Best when simplicity matters and traffic volume is modest.

---

### **19.3 Multiple Namespaces, Separate Channels**

```js
const chatRooms = new RedisClusterAdapter(redisOptions, 'prod:chat:', {
  namespace: '/chat'
});

const adminRooms = new RedisClusterAdapter(redisOptions, 'prod:admin:', {
  namespace: '/admin'
});
```

Result:

```txt
chat:  prod:chat:ws:rooms
admin: prod:admin:ws:rooms
```

Best when namespaces produce high unrelated traffic and you want Redis channel-level separation.

---

### **19.4 Tenant-Isolated Prefixes**

```js
const tenantARooms = new RedisClusterAdapter(redisOptions, 'prod:tenant-a:', {
  namespace: '/chat'
});

const tenantBRooms = new RedisClusterAdapter(redisOptions, 'prod:tenant-b:', {
  namespace: '/chat'
});
```

Best when deployments share Redis but must not exchange room broadcasts.

---

## **20. Operational Anti-Patterns**

| Anti-Pattern                                        | Why It Is Unsafe                           |
| --------------------------------------------------- | ------------------------------------------ |
| Using default `rawnode:` for every environment      | Can mix staging and production traffic     |
| Broadcasting object payloads directly               | Remote adapters reject non-string `data`   |
| Using numeric room names                            | Remote adapters reject non-string `room`   |
| Reading `size(room)` as global                      | It is local-only                           |
| Expecting `members(room)` to include remote sockets | It reads local `Map` only                  |
| Replacing namespace `.rooms` after clients connect  | Existing sockets keep old room manager     |
| Treating namespace as authorization                 | It is only a routing filter                |
| Exposing Redis Pub/Sub to untrusted producers       | Valid payloads can trigger room broadcasts |
| Relying on adapter error logs                       | Redis errors are swallowed                 |
| Expecting `close()` to await Redis shutdown         | It does not await                          |
| Expecting WebRTC direct relay                       | No `direct()` method exists                |

---

## **21. Security Operations Checklist**

| Control               | Required Action                                        |
| --------------------- | ------------------------------------------------------ |
| Redis trust           | Keep Redis accessible only to trusted server processes |
| Redis auth/TLS        | Configure at Redis/deployment layer if required        |
| Prefix isolation      | Use environment and tenant-specific prefixes           |
| Namespace consistency | Set `meta.namespace` explicitly                        |
| Room authorization    | Validate before `socket.join(room)`                    |
| Payload validation    | Serialize and validate before `broadcast()`            |
| Reserved events       | Enforce before raw room relay                          |
| Monitoring            | Add Redis client and application-level metrics         |
| Presence decisions    | Do not use local room APIs for global authorization    |
| Shutdown              | Call `close()` and rely on socket cleanup for rooms    |

---

## **22. Rollout Strategy**

Use a staged rollout when adding Redis relay to an existing local-only deployment.

### **Phase 1 — Prepare**

```txt
- Add Redis infrastructure.
- Verify subscriber-capable client configuration.
- Choose prefix strategy.
- Choose namespace strategy.
- Add logging around room broadcasts.
```

### **Phase 2 — Install Adapter Before Connections**

```txt
- Assign namespace.rooms = new RedisClusterAdapter(...).
- Start nodes with consistent prefix and namespace.
- Confirm rooms.constructor.name === "RedisClusterAdapter".
```

### **Phase 3 — Validate Local Behavior**

```txt
- Confirm join/leave still work.
- Confirm local room broadcasts still work.
- Confirm sender exclusion still behaves as expected.
```

### **Phase 4 — Validate Redis Relay**

```txt
- Confirm _ready === true.
- Confirm same channel on each node.
- Confirm same namespace on each node.
- Confirm remote node has local room members.
- Send a string event packet.
```

### **Phase 5 — Monitor**

```txt
- Watch Redis health.
- Watch socket disconnect codes.
- Watch room broadcast volume.
- Watch local room sizes.
```

---

## **23. Rollback Strategy**

If Redis relay causes issues, rollback should preserve local room behavior.

### **Rollback Options**

| Option                                                       | Effect                                                        |
| ------------------------------------------------------------ | ------------------------------------------------------------- |
| Replace namespace `.rooms` with `RoomManager` during restart | Restores local-only rooms                                     |
| Use isolated prefix with no other subscribers                | Keeps adapter installed but prevents cross-node relay         |
| Disable application room broadcast calls                     | Stops traffic source                                          |
| Stop Redis subscriber-capable configuration                  | Local broadcast continues, relay stops when `_ready` is false |

### **Important**

Changing `namespace.rooms` at runtime does not update existing sockets that already captured the previous room manager. Restarting or reconnecting sockets is the cleanest rollback path.

---

## **24. Production Readiness Scorecard**

| Category              | Ready                                  | Needs Work                        |
| --------------------- | -------------------------------------- | --------------------------------- |
| Prefix strategy       | Explicit environment/tenant prefix     | Default reused everywhere         |
| Namespace strategy    | Explicit `meta.namespace`              | Relies on default unintentionally |
| Payload shape         | String room and string data            | Objects or numeric rooms          |
| Redis readiness       | Verified after startup                 | Assumed                           |
| Redis monitoring      | External monitoring exists             | Adapter logs expected             |
| Room authorization    | Done before `join()`                   | Anyone can join arbitrary rooms   |
| Presence expectations | Local-only understood                  | Used for global decisions         |
| Shutdown              | `close()` called                       | Redis clients unmanaged           |
| WebRTC expectations   | No direct routing expected             | Assumes `direct()` exists         |
| Testing               | Local and cross-node smoke tests exist | Only local tests exist            |

---

## **25. Final Reference: What to Inspect First**

When debugging, inspect these fields first:

```js
{
  adapter: rooms.constructor?.name,
  prefix: rooms.prefix,
  channel: rooms.channel,
  namespace: rooms.namespace,
  ready: rooms._ready,
  localRooms: rooms.allRooms(),
  localLobbySize: rooms.size('lobby'),
  hasDirectRouting: typeof rooms.direct === 'function'
}
```

Expected values:

| Field              | Expected                                              |
| ------------------ | ----------------------------------------------------- |
| `adapter`          | `'RedisClusterAdapter'`                               |
| `channel`          | same across intended nodes                            |
| `namespace`        | same for same logical namespace                       |
| `ready`            | `true` before expecting relay                         |
| `localLobbySize`   | greater than `0` on nodes that should deliver locally |
| `hasDirectRouting` | `false`                                               |

---

## **26. Final Reference: Correct Broadcast Shape**

Use:

```js
const data = JSON.stringify(['chat:message', {
  text: 'hello'
}]);

rooms.broadcast('lobby', data, senderSocket);
```

Avoid:

```js
rooms.broadcast('lobby', {
  event: 'chat:message',
  data: {
    text: 'hello'
  }
});
```

Remote adapters require:

```txt
room: string
data: string
```

---

## **27. Final Reference: Correct Namespace Adapter Shape**

Use:

```js
const rooms = new RedisClusterAdapter(redisOptions, 'prod:', {
  namespace: '/chat'
});
```

This creates:

```txt
channel: prod:ws:rooms
namespace: /chat
```

Use the same `prefix` and `namespace` on nodes that should exchange broadcasts.

---

## **28. Final Reference: Known Non-Features**

| Feature                        |                          Status |
| ------------------------------ | ------------------------------: |
| Distributed room presence      |                 Not implemented |
| Global room size               |                 Not implemented |
| Global member list             |                 Not implemented |
| Direct socket routing          |                 Not implemented |
| WebRTC cross-node direct relay | Not implemented by this adapter |
| Ack relay over Redis           |                 Not implemented |
| Durable message queue          |                 Not implemented |
| Publish retry                  |                 Not implemented |
| Adapter-level metrics          |                 Not implemented |
| Adapter-level `ready` event    |                 Not implemented |
| Redis payload authentication   |                 Not implemented |
| Event-envelope validation      |                 Not implemented |
| Binary relay support           |                 Not implemented |

---

## **29. Chapter 13 Key Takeaways**

| Topic        | Operator Rule                                                                            |
| ------------ | ---------------------------------------------------------------------------------------- |
| deployment   | Install adapter before sockets connect                                                   |
| channel      | Same prefix means same Redis relay channel                                               |
| namespace    | Same namespace means packets are accepted when `nsp` matches                             |
| readiness    | Local broadcast works before Redis relay is ready                                        |
| payload      | Use string room and serialized string data                                               |
| presence     | Treat all inherited presence APIs as local-only                                          |
| security     | Keep Redis trusted and validate joins before room membership                             |
| monitoring   | Add Redis and application metrics outside the adapter                                    |
| errors       | Do not expect adapter error logs                                                         |
| shutdown     | `close()` is best-effort and synchronous                                                 |
| rollback     | Restart with local `RoomManager` or isolated prefix                                      |
| safest usage | One adapter per namespace, explicit prefix, explicit namespace, validated string packets |

---

Reply: “Begin Chapter 14” to continue.

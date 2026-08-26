# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 8 — Security and Safety Notes**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Summary**

`RedisClusterAdapter` is a broadcast relay, not an authorization layer. It trusts the local room manager, local socket objects, and the Redis Pub/Sub transport. The adapter performs only minimal inbound validation: JSON parsing, same-server loop filtering, conditional namespace filtering, and `string` type checks for `room` and `data`. It does not authenticate Redis producers, sign relay packets, validate event-envelope schemas, implement distributed presence, or provide direct cross-node socket routing. 

---

## **2. Security Boundary**

The adapter’s security boundary is intentionally narrow.

```txt
Application / RealtimeIO / EventSocket
          │
          │ calls rooms.broadcast(room, rawString, senderSocket)
          ▼
RedisClusterAdapter
          │
          ├─ local RoomManager broadcast
          │
          └─ Redis Pub/Sub relay when _ready === true
```

### **What This Module Protects Against**

| Risk                                            | Protection in This Module                            |
| ----------------------------------------------- | ---------------------------------------------------- |
| accidental same-node Redis echo                 | `senderServer === this.serverId` packets are ignored |
| cross-namespace delivery when `nsp` is present  | truthy mismatched `packet.nsp` is ignored            |
| malformed JSON relay payloads                   | caught and ignored                                   |
| non-string relay room values                    | ignored                                              |
| non-string relay data values                    | ignored                                              |
| Redis client `error` event crashing the process | no-op `error` listeners are registered               |

### **What This Module Does Not Protect Against**

| Risk                                   | Protection in This Module                  |
| -------------------------------------- | ------------------------------------------ |
| untrusted Redis publishers             | ❌ Not implemented                          |
| forged `senderServer` values           | ❌ Not implemented                          |
| forged `nsp` values                    | ❌ Not implemented                          |
| replayed Redis Pub/Sub messages        | ❌ Not implemented                          |
| oversized Pub/Sub payloads             | ❌ No adapter-level limit                   |
| malicious event names inside `data`    | ❌ Not parsed here                          |
| invalid event-envelope schema          | ❌ Not parsed here                          |
| cross-node direct socket impersonation | ❌ No `direct()` method                     |
| distributed presence spoofing          | ❌ No distributed presence layer            |
| Redis transport confidentiality        | ❌ External deployment concern              |
| Redis authentication/TLS               | ❌ External Redis client/deployment concern |

---

## **3. Redis Pub/Sub Trust Model**

The adapter assumes Redis Pub/Sub messages on `this.channel` are produced by trusted RawNode WebSocket server processes.

Inbound payload handling is:

```js
this.sub.on('message', (channel, payload) => {
  if (channel !== this.channel) return;
  this._handleClusterPayload(payload);
});
```

The only channel-level check is strict equality with:

```js
this.channel = `${this.prefix}ws:rooms`;
```

After that, the payload is parsed and minimally validated. 

> Warning
> Do not expose the Redis Pub/Sub channel to untrusted producers. A producer that can publish valid JSON to the adapter channel can cause local broadcasts to any room name it chooses, as long as `room` and `data` are strings and namespace filtering passes.

---

## **4. Inbound Relay Validation**

Inbound cluster payloads are handled by `_handleClusterPayload(payload)`.

### **Validation Steps**

```txt
payload
 ├─ JSON.parse(payload)
 ├─ reject if packet.senderServer === this.serverId
 ├─ reject if packet.nsp is truthy and packet.nsp !== this.namespace
 ├─ require typeof packet.room === "string"
 ├─ require typeof packet.data === "string"
 └─ super.broadcast(room, data, null)
```

### **Accepted Shape**

```json
{
  "senderServer": "remote-node-id",
  "nsp": "/chat",
  "room": "lobby",
  "data": "[\"chat:message\",{\"text\":\"hello\"}]"
}
```

### **Ignored Shapes**

| Payload                              | Reason           |
| ------------------------------------ | ---------------- |
| invalid JSON                         | parse failure    |
| same `senderServer` as local adapter | loop protection  |
| truthy mismatched `nsp`              | namespace filter |
| non-string `room`                    | type check       |
| non-string `data`                    | type check       |

> Note
> The adapter does not parse the event packet inside `data`. It only verifies that `data` is a string.

---

## **5. Namespace Scoping Is Not Authorization**

The namespace check is:

```js
if (packet.nsp && packet.nsp !== this.namespace) return;
```

This is a routing filter, not an access-control system. 

### **Security Implications**

| Case                                      | Result                              |
| ----------------------------------------- | ----------------------------------- |
| `packet.nsp === this.namespace`           | accepted if other validation passes |
| `packet.nsp` is a different truthy string | ignored                             |
| `packet.nsp` is missing                   | not rejected by namespace check     |
| `packet.nsp` is `''`                      | not rejected by namespace check     |
| `packet.nsp` is `null`                    | not rejected by namespace check     |

> Warning
> Missing or falsy `nsp` values can pass namespace filtering. If namespace isolation is security-sensitive, enforce it before publishing to Redis or wrap `_handleClusterPayload()` behavior with stricter validation.

---

## **6. Prefix Isolation Is Operational, Not Authentication**

The channel name is computed from `prefix`:

```js
this.channel = `${this.prefix}ws:rooms`;
```

Different prefixes isolate adapters at the Redis channel-name level.

| Prefix        | Channel             |
| ------------- | ------------------- |
| `'prod:'`     | `prod:ws:rooms`     |
| `'staging:'`  | `staging:ws:rooms`  |
| `'tenant:a:'` | `tenant:a:ws:rooms` |

This helps prevent accidental cross-environment or cross-tenant broadcasts when the same Redis server is shared.

> Warning
> Prefixes are not secrets. Treat them as routing labels, not authentication tokens.

---

## **7. Loop Protection Is Not Identity Verification**

Each adapter generates:

```js
this.serverId = Math.random().toString(36).substr(2, 9);
```

Outbound packets include:

```js
senderServer: this.serverId
```

Inbound packets with the same `senderServer` are ignored.

### **What Loop Protection Does**

✅ Prevents a node from processing its own Redis relay as a duplicate local broadcast.

### **What Loop Protection Does Not Do**

❌ It does not prove that a packet came from a trusted server.
❌ It does not prevent another publisher from forging `senderServer`.
❌ It does not provide cryptographic identity.
❌ It does not persist across process restarts.

> Warning
> `serverId` is a loop guard, not a security credential.

---

## **8. Local Broadcast Trust Boundary**

Local broadcast is delegated to `RoomManager.broadcast()`:

```js
for (const socket of set) {
  if (senderSocket && socket === senderSocket) continue;
  socket.rawSend(message);
}
```

Room members are expected to be socket-like objects with a `rawSend(message)` method. 

### **Security Implications**

| Concern                   | Behavior                                            |
| ------------------------- | --------------------------------------------------- |
| room member validation    | not performed by `RoomManager`                      |
| `rawSend()` trust         | caller must ensure joined objects are valid sockets |
| message schema validation | not performed by `RoomManager`                      |
| sender exclusion          | object identity only                                |
| thrown `rawSend()` error  | not caught by `RoomManager.broadcast()`             |

> Warning
> Only join trusted `EventSocket`-compatible objects into rooms. A custom object with an unsafe or throwing `rawSend()` can disrupt local broadcast behavior.

---

## **9. Event Packet Safety**

For RawNode event sockets, room messages are usually serialized JSON arrays:

```js
JSON.stringify([event, data])
```

The Redis adapter does not enforce that. It treats `data` as an opaque string.

```js
rooms.broadcast('lobby', data);
```

Remote adapters only check:

```js
typeof data === 'string'
```

### **Consequences**

| Payload Inside `data`                   | Adapter Behavior                                 |
| --------------------------------------- | ------------------------------------------------ |
| valid event packet string               | relayed                                          |
| invalid JSON string                     | relayed                                          |
| event name is reserved                  | relayed by this adapter                          |
| event payload contains unexpected shape | relayed                                          |
| binary data                             | rejected remotely unless represented as a string |

Reserved event enforcement belongs to `EventSocket.emit()` and `systemEmit()` paths, not to this adapter’s raw room relay. `EventSocket.emit()` throws for reserved outbound events unless reserved outbound is allowed, but room relay uses raw messages and does not inspect event names. 

> Warning
> Do not rely on `RedisClusterAdapter` to validate event names, reserved-event policy, or application payload schemas.

---

## **10. Redis Client Error Handling**

The adapter attaches no-op error listeners:

```js
this.pub.on('error', () => {});
this.sub.on('error', () => {});
```

This prevents adapter Redis client `error` events from crashing the process through unhandled EventEmitter errors. 

### **Safety Tradeoff**

| Benefit                                               | Cost                                               |
| ----------------------------------------------------- | -------------------------------------------------- |
| process does not crash on Redis client `error` events | application receives no adapter-level error signal |
| noisy Redis failures are suppressed                   | missing relay may be silent                        |
| simple operational behavior                           | requires external monitoring                       |

> Warning
> Production deployments should monitor Redis connectivity outside this adapter. The adapter intentionally swallows Redis client errors.

---

## **11. Publish Failure Handling**

Outbound relay publication is wrapped like this:

```js
try {
  this.pub.publish(this.channel, packet);
} catch {
  // ignore
}
```

### **Confirmed Behavior**

| Failure Type                          | Adapter Behavior  |
| ------------------------------------- | ----------------- |
| synchronous `pub.publish()` throw     | ignored           |
| publish result returned as Promise    | not awaited       |
| async publish rejection               | not handled here  |
| Redis not ready but `_ready === true` | publish attempted |
| `_ready === false`                    | publish skipped   |

> Warning
> Local broadcast can succeed even when Redis relay fails. The adapter does not provide delivery guarantees, retries, acknowledgements, or publish confirmation.

---

## **12. JSON Serialization Safety**

In `broadcast()`, the relay packet is created before the publish `try/catch`:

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

### **Implication**

`pub.publish()` errors are caught, but `JSON.stringify(...)` errors are not inside that `try/catch`.

For normal string `room` and string `data`, this is predictable. For unusual objects passed as `room` or `data`, serialization behavior belongs to `JSON.stringify()`.

> Tip
> Use string room names and already-serialized string packets for cluster broadcasts.

---

## **13. Payload Size and Resource Safety**

This module does not define a Redis relay payload-size limit.

| Layer                           | Limit in This Module? |
| ------------------------------- | --------------------: |
| outbound Redis packet size      |                    No |
| inbound Pub/Sub payload size    |                    No |
| event packet size inside `data` |                    No |
| room name length                |                    No |
| Redis channel length            |                    No |
| local room count                |                    No |
| local room member count         |                    No |

Other RawNode WebSocket layers have their own frame, queue, and backpressure limits. For example, `EventSocket` has a default outbound buffer cap of `2 * 1024 * 1024` bytes and disconnects with `1013` reason `'Backpressure overflow'` when exceeded.  Core `WebSocketConnection` also has a default outgoing queue cap of `4 * 1024 * 1024` bytes and can close with `1013` reason `'Backpressure: outgoing buffer overflow'`. 

> Warning
> The Redis adapter does not enforce those limits itself. It forwards messages to local sockets and relies on socket/connection layers for backpressure and close behavior.

---

## **14. Backpressure Safety**

`RedisClusterAdapter` does not implement its own send queue or Redis backpressure handling.

### **Outbound to WebSocket Clients**

Local room delivery calls:

```js
socket.rawSend(message);
```

When the socket is an `EventSocket`, `rawSend()` buffers if `conn.send(message)` returns false and can close with:

```txt
1013 Backpressure overflow
```

when its buffer cap is exceeded. 

### **Outbound to Redis**

The adapter calls:

```js
this.pub.publish(this.channel, packet);
```

and does not await or inspect the result.

| Path                | Backpressure Handling              |
| ------------------- | ---------------------------------- |
| local socket send   | delegated to socket implementation |
| Redis publish       | delegated to Redis client          |
| adapter-level queue | ❌ not implemented                  |
| adapter-level retry | ❌ not implemented                  |

---

## **15. Distributed Presence Safety**

The source comment states that this adapter is broadcast-only and does not implement distributed room presence. Executable code matches that: membership methods are inherited from `RoomManager`, whose `rooms` map is local memory only.  

### **Unsafe Assumption**

```js
if (rooms.size('lobby') === 0) {
  // Incorrect: do not assume lobby is empty cluster-wide.
}
```

### **Safe Interpretation**

```js
if (rooms.size('lobby') === 0) {
  // Correct: lobby has no local members on this adapter instance.
}
```

> Warning
> Do not use `size()`, `members()`, or `allRooms()` for authorization, billing, moderation, peer limits, or safety decisions that require cluster-wide accuracy.

---

## **16. Direct Socket Routing Safety**

`RedisClusterAdapter` does not implement:

```js
direct()
```

`WebRTCSignalingHub` only attempts cross-node direct delivery when an adapter exposes a `direct()` function. If no such method exists, cross-node direct WebRTC signaling can return `CROSS_NODE_UNAVAILABLE`. 

### **Implication**

| Capability                                             | Status            |
| ------------------------------------------------------ | ----------------- |
| room broadcast relay                                   | ✅ implemented     |
| distributed direct socket routing                      | ❌ not implemented |
| cluster-wide socket lookup                             | ❌ not implemented |
| WebRTC cross-node direct fallback through this adapter | ❌ not implemented |

> Warning
> Do not treat room names based on socket IDs as a secure direct-routing system. They are local room names plus optional broadcast relay, not authenticated socket routes.

---

## **17. Authentication Is External to This Module**

`RedisClusterAdapter` does not authenticate:

| Entity            | Authenticated Here? |
| ----------------- | ------------------: |
| WebSocket clients |                  No |
| rooms             |                  No |
| event names       |                  No |
| Redis publishers  |                  No |
| Redis subscribers |                  No |
| namespaces        |                  No |
| socket IDs        |                  No |

WebSocket origin checks and HTTP Upgrade validation are handled by the handshake layer, not this module. Middleware authorization is handled by router/realtime layers when configured, not by the Redis adapter.

> Note
> This module should be placed behind application-level authentication, namespace authorization, room-join authorization, and trusted Redis infrastructure.

---

## **18. Room Join Authorization Must Happen Before This Adapter**

The inherited `join(room, socket)` method adds the socket directly to the local room set:

```js
if (!this.rooms.has(room)) this.rooms.set(room, new Set());
this.rooms.get(room).add(socket);
```

There is no authorization hook in `RoomManager.join()` or `RedisClusterAdapter.join()`. 

### **Recommended Pattern**

Authorize before calling `join()`:

```js
chat.on('connection', (socket) => {
  socket.on('room:join', async (data, ack) => {
    const room = data?.room;

    if (typeof room !== 'string') {
      ack?.({ ok: false, code: 'BAD_ROOM' });
      return;
    }

    const allowed = await canJoinRoom(socket, room);
    if (!allowed) {
      ack?.({ ok: false, code: 'FORBIDDEN' });
      return;
    }

    socket.join(room);
    ack?.({ ok: true, room });
  });
});
```

> Warning
> Once a socket is joined to a room, this adapter will deliver local and relayed room broadcasts to it.

---

## **19. Safe Broadcast Wrapper**

Use a wrapper to enforce predictable room and payload types before hitting the adapter:

```js
function safeBroadcast(rooms, room, event, payload, senderSocket = null) {
  if (typeof room !== 'string') {
    throw new TypeError('safeBroadcast(): room must be a string');
  }

  if (typeof event !== 'string') {
    throw new TypeError('safeBroadcast(): event must be a string');
  }

  const message = JSON.stringify([event, payload]);
  rooms.broadcast(room, message, senderSocket);
}
```

### **Why This Helps**

| Risk                                             | Mitigation                              |
| ------------------------------------------------ | --------------------------------------- |
| non-string room works locally but fails remotely | wrapper rejects it                      |
| non-string data fails remote validation          | wrapper serializes event packet         |
| event name accidentally non-string               | wrapper rejects it                      |
| inconsistent packet format                       | wrapper standardizes `[event, payload]` |

---

## **20. Safe Redis Channel Isolation Pattern**

Use prefixes for environment and tenant separation:

```js
const rooms = new RedisClusterAdapter(
  redisOptions,
  'prod:tenant-a:',
  { namespace: '/chat' }
);
```

This computes:

```txt
prod:tenant-a:ws:rooms
```

### **Guidance**

| Need                                   | Suggested Control                                      |
| -------------------------------------- | ------------------------------------------------------ |
| separate staging and production        | different prefixes                                     |
| separate tenant groups                 | different prefixes                                     |
| separate namespaces on same deployment | `meta.namespace`                                       |
| high-volume namespace isolation        | separate prefixes per namespace                        |
| security-sensitive isolation           | Redis-level auth/network isolation plus app validation |

---

## **21. Cleanup and Shutdown Safety**

`close()` performs best-effort Redis client cleanup:

```js
close() {
  try { this.pub.quit?.(); } catch {}
  try { this.sub.quit?.(); } catch {}
}
```

It does not clear local rooms, remove event listeners explicitly, await `quit()` promises, or set `_ready = false`. 

### **Safe Shutdown Checklist**

| Step                                               | Reason                                               |
| -------------------------------------------------- | ---------------------------------------------------- |
| stop accepting new WebSocket upgrades              | prevent new room membership                          |
| disconnect sockets or let connection cleanup run   | `EventSocket` calls `leaveAll()` on connection close |
| call `rooms.close()`                               | best-effort Redis client shutdown                    |
| monitor Redis client shutdown externally if needed | adapter does not await `quit()`                      |
| do not rely on `close()` to clear room membership  | local `rooms` map remains                            |

---

## **22. Reserved Event Safety Boundary**

`EventSocket.emit()` prevents application code from directly emitting reserved outbound events unless `_allowReservedOutbound` is true:

```js
throw new Error(`Event "${event}" is reserved and cannot be emitted directly.`);
```

However, `RedisClusterAdapter` relays raw strings and does not inspect event names. 

### **Implication**

If a trusted server process calls:

```js
rooms.broadcast('room', JSON.stringify(['rtc:join', data]));
```

the Redis adapter will relay that raw message as a room broadcast. The adapter does not know whether the event is reserved.

> Warning
> Enforce reserved-event policy before constructing raw room broadcast packets.

---

## **23. Malformed Payload Handling Is Silent**

Malformed inbound Redis payloads are ignored:

```js
catch {
  // ignore malformed payload
}
```

No adapter-level event, metric, log, exception, or return value is produced. 

### **Operational Risk**

| Situation                 | Adapter Behavior   |
| ------------------------- | ------------------ |
| invalid JSON attack/noise | ignored silently   |
| wrong namespace           | ignored silently   |
| invalid room/data types   | ignored silently   |
| same-server loop packet   | ignored silently   |
| Redis client error        | swallowed silently |

> Tip
> For production security monitoring, instrument the Redis client layer or wrap the adapter with counters around publish/receive paths.

---

## **24. External Redis Dependency Safety**

The adapter imports `createClient` from `#redis` and calls it twice:

```js
this.pub = createClient(options);
this.sub = createClient(options);
```

Only `createClient` is used by executable code. The imported `RedisConnection` and `encodeCommand` symbols are unused in this module. 

The Redis dependency’s `createClient(options)` can return different client implementations depending on options. The Redis cluster adapter in the provided Redis source throws this exact error for `subscribe()`:

```txt
RedisClusterAdapter does not support SUBSCRIBE. Configure a standalone redis.subscriber connection.
```

That matters because the WebSocket Redis adapter calls `this.sub.subscribe(this.channel)` after subscriber readiness. 

> Warning
> Use a Redis client configuration whose subscriber supports `subscribe(channel)` and emits `message` events in the shape `(channel, payload)` expected by this adapter.

---

## **25. Security Hardening Checklist**

| Control                                                 | Why It Matters                              |
| ------------------------------------------------------- | ------------------------------------------- |
| keep Redis private to trusted server processes          | Pub/Sub packets can trigger room broadcasts |
| use Redis authentication/TLS if available in deployment | adapter does not provide transport security |
| use distinct prefixes for environments and tenants      | prevents accidental channel sharing         |
| use `meta.namespace` consistently                       | reduces cross-namespace delivery            |
| reject missing/falsy `nsp` in a wrapper if needed       | adapter accepts missing/falsy `nsp`         |
| validate room joins before calling `socket.join(room)`  | adapter does not authorize membership       |
| broadcast only serialized string packets                | remote handler requires string `data`       |
| validate event names before raw room relay              | adapter does not inspect event envelopes    |
| monitor Redis errors outside the adapter                | adapter swallows `error` events             |
| monitor publish/relay health externally                 | adapter does not expose metrics             |
| call `close()` on shutdown                              | releases Redis clients best-effort          |
| call `leaveAll()` for custom socket cleanup             | `close()` does not clear local rooms        |
| do not use local presence for global decisions          | distributed presence is not implemented     |
| do not rely on `serverId` for identity security         | it is only loop protection                  |

---

## **26. Security Matrix**

| Security Topic             | Implemented in This Module? | Confirmed Behavior                           | Recommended Control                             |
| -------------------------- | --------------------------: | -------------------------------------------- | ----------------------------------------------- |
| Redis Pub/Sub relay        |                       ✅ Yes | Publishes JSON packet to `${prefix}ws:rooms` | Keep Redis trusted/private                      |
| Loop protection            |                       ✅ Yes | Ignores same `senderServer`                  | Do not treat as authentication                  |
| Namespace filtering        |                   ✅ Partial | Rejects truthy mismatched `nsp`              | Use strict namespace validation externally      |
| Malformed JSON handling    |                       ✅ Yes | Caught and ignored                           | Add monitoring if needed                        |
| Room/data type checks      |                       ✅ Yes | Requires string `room` and `data` inbound    | Standardize broadcast wrapper                   |
| Distributed presence       |                        ❌ No | Local `RoomManager` only                     | Build separate presence layer if needed         |
| Direct socket routing      |                        ❌ No | No `direct()` method                         | Use another adapter for direct cluster delivery |
| Redis auth/TLS             |                        ❌ No | Not handled here                             | Configure Redis/deployment                      |
| WebSocket client auth      |                        ❌ No | Not handled here                             | Use middleware/handshake layers                 |
| Event schema validation    |                        ❌ No | `data` is opaque string                      | Validate before broadcast                       |
| Reserved event enforcement |                        ❌ No | Raw relay does not inspect event             | Enforce before raw packet creation              |
| Payload size cap           |                        ❌ No | No adapter-level max                         | Enforce at application/socket/Redis layer       |
| Retry/delivery guarantee   |                        ❌ No | Publish result not awaited                   | Use external reliability layer if required      |
| Error visibility           |                        ❌ No | Redis errors swallowed                       | Instrument outside adapter                      |

---

## **27. Chapter 8 Key Takeaways**

| Topic                     | Confirmed Security Behavior                                                            |
| ------------------------- | -------------------------------------------------------------------------------------- |
| trust model               | Redis Pub/Sub channel is trusted infrastructure                                        |
| inbound validation        | JSON parse, loop check, conditional namespace filter, string room/data checks          |
| namespace scoping         | routing filter only, not authentication                                                |
| loop protection           | prevents self-echo, not identity proof                                                 |
| local broadcast           | trusts room membership and `socket.rawSend()`                                          |
| event packet validation   | not implemented in adapter                                                             |
| reserved event validation | not implemented in adapter                                                             |
| distributed presence      | not implemented                                                                        |
| direct routing            | not implemented                                                                        |
| Redis errors              | swallowed by no-op listeners                                                           |
| publish failures          | synchronous publish throws are ignored                                                 |
| payload limits            | no adapter-level payload cap                                                           |
| shutdown                  | `close()` calls optional Redis `quit()` methods best-effort                            |
| safest usage              | trusted Redis, explicit prefixes, validated joins, string packets, external monitoring |

---

Reply: “Begin Chapter 9” to continue.

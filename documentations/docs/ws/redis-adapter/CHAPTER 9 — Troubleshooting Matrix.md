# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 9 — Troubleshooting Matrix**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Chapter Summary**

This chapter documents how to diagnose `RedisClusterAdapter` issues using only the behavior proven by `src/ws/skins/events/redis-adapter.js` and its immediate integration points. The adapter is intentionally quiet: Redis client `error` events are swallowed, malformed cluster payloads are ignored, publish errors are caught when synchronous, and no adapter-level diagnostics are emitted. Troubleshooting therefore relies on inspecting adapter state, validating Redis client behavior, confirming room membership locally, and verifying relay packet shape. 

---

## **2. Troubleshooting Scope**

This chapter focuses on:

| Area                               |                                Covered |
| ---------------------------------- | -------------------------------------: |
| Redis Pub/Sub relay readiness      |                                  ✅ Yes |
| local room membership              |                                  ✅ Yes |
| namespace filtering                |                                  ✅ Yes |
| loop protection                    |                                  ✅ Yes |
| malformed payload handling         |                                  ✅ Yes |
| sender exclusion behavior          |                                  ✅ Yes |
| local-only presence confusion      |                                  ✅ Yes |
| adapter shutdown behavior          |                                  ✅ Yes |
| RealtimeIO manual wiring issues    |                                  ✅ Yes |
| WebRTC direct-routing expectations |                                  ✅ Yes |
| Redis client driver compatibility  |                                  ✅ Yes |
| WebSocket handshake/frame errors   | Only when they affect adapter symptoms |

This chapter does **not** document unrelated Redis commands, general Redis server administration, or full WebSocket protocol debugging outside the adapter’s integration boundary.

---

## **3. Primary Troubleshooting Matrix**

| Symptom                                                                | Likely Cause                                                                               | How to Confirm                                                                                                                    | Fix                                                                                                          |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Local room broadcast works, but other nodes do not receive it          | Adapter `_ready` is still `false`                                                          | Inspect `rooms._ready`; it starts as `false` and becomes `true` only after `sub` emits `ready`                                    | Ensure the Redis subscriber client emits `ready` and supports `subscribe(this.channel)`                      |
| Broadcast reaches local sockets but is not published to Redis          | `_ready === false`                                                                         | `broadcast()` returns before publish when `_ready` is false                                                                       | Wait for subscriber readiness or instrument the Redis client layer                                           |
| Broadcast reaches local sockets but remote nodes ignore it             | Remote packet fails validation                                                             | Check that published `room` and `data` are strings                                                                                | Use string room names and serialized event packets such as `JSON.stringify([event, data])`                   |
| Broadcast reaches remote node but no client receives it                | Target room has no local members on that remote node                                       | On the remote adapter, check `rooms.size(room)`                                                                                   | Join sockets to the same room name on each node that should receive the relay                                |
| Remote node receives Redis message but ignores it                      | `packet.nsp` is truthy and differs from adapter namespace                                  | Compare `packet.nsp` with `rooms.namespace`                                                                                       | Construct adapters with matching `meta.namespace` values                                                     |
| Messages from another namespace are unexpectedly delivered             | Incoming `packet.nsp` is missing or falsy                                                  | Inspect raw Redis payload; namespace filter only rejects truthy mismatched `nsp`                                                  | Ensure all publishers include `nsp`, or wrap inbound handling with stricter validation                       |
| Node receives its own Redis packet but does not rebroadcast it         | Loop protection is working                                                                 | Compare `packet.senderServer` with `rooms.serverId`                                                                               | No fix needed; this prevents duplicate local delivery                                                        |
| Node receives its own message twice locally                            | Message was delivered through another path, not this adapter’s loop-protected inbound path | Check whether application also calls `socket.emit()` or direct `rawSend()` in addition to room broadcast                          | Use one broadcast path per event                                                                             |
| Sender does not receive `socket.to(room).emit(...)` locally            | Sender exclusion by object identity                                                        | `EventSocket.to(room).emit(...)` calls `rooms.broadcast(room, msg, this)`                                                         | Expected behavior; use direct `socket.emit()` if the sender should also receive it                           |
| Sender receives the message on another node/session                    | Sender exclusion is local only                                                             | Redis packet does not serialize sender socket identity                                                                            | Implement application-level user/session filtering if needed                                                 |
| `members(room)` or `size(room)` reports fewer users than expected      | Presence is local-only                                                                     | Compare results on each process                                                                                                   | Do not use this adapter for distributed presence                                                             |
| `allRooms()` does not show rooms from other servers                    | Inherited `RoomManager` reads local `Map` only                                             | Inspect `rooms.rooms` on each process                                                                                             | Build a separate presence layer if cluster-wide room listing is required                                     |
| Redis client errors are not logged                                     | Adapter registers no-op `error` handlers                                                   | Source has `this.pub.on('error', () => {})` and `this.sub.on('error', () => {})`                                                  | Instrument Redis clients outside this adapter                                                                |
| Malformed Redis payloads disappear silently                            | `_handleClusterPayload()` catches and ignores errors                                       | Send malformed JSON and observe no adapter event                                                                                  | Add external Redis payload monitoring if needed                                                              |
| `close()` does not appear to fully shut down Redis immediately         | `close()` does not await `quit()`                                                          | Check that `close()` simply calls `this.pub.quit?.()` and `this.sub.quit?.()`                                                     | Coordinate async Redis shutdown outside the adapter                                                          |
| Local rooms still contain sockets after `close()`                      | `close()` only handles Redis clients                                                       | Inspect `rooms.allRooms()` after `close()`                                                                                        | Use `leaveAll(socket)` for socket cleanup                                                                    |
| RealtimeIO namespace does not use Redis adapter                        | Namespace still has its original `RoomManager`                                             | Inspect `io.of('/name').rooms.constructor.name`                                                                                   | Replace `namespace.rooms` before sockets are created                                                         |
| Existing sockets do not use newly assigned Redis adapter               | Sockets keep the room manager passed during construction                                   | Existing `EventSocket` was created with old `nsp.rooms`                                                                           | Assign `nsp.rooms = new RedisClusterAdapter(...)` before accepting connections                               |
| WebRTC cross-node direct signaling fails with `CROSS_NODE_UNAVAILABLE` | `RedisClusterAdapter` has no `direct()` method                                             | Check `typeof rooms.direct`                                                                                                       | Use this adapter only for room broadcast relay; direct routing requires another adapter                      |
| Redis cluster driver fails subscription                                | The external Redis cluster adapter does not support `SUBSCRIBE`                            | The Redis dependency throws `RedisClusterAdapter does not support SUBSCRIBE. Configure a standalone redis.subscriber connection.` | Use a Redis client configuration whose subscriber supports `subscribe(channel)`                              |
| App expects acknowledgement callbacks over Redis room relay            | Adapter does not implement ack routing                                                     | No ack map, response channel, or correlation path exists in this module                                                           | Use normal `EventSocket.emit(..., callback)` only for connected socket paths; do not treat room relay as RPC |

---

## **4. Redis Readiness Issues**

### **Symptom**

Local broadcasts work, but no other server process receives room messages.

### **Confirmed Behavior**

The adapter initializes:

```js
this._ready = false;
```

It becomes ready only when the subscriber emits `ready`:

```js
this.sub.on('ready', () => {
  this._ready = true;
  this.sub.subscribe(this.channel);
});
```

`broadcast()` checks readiness after local broadcast:

```js
super.broadcast(room, data, senderSocket);

if (!this._ready) return;
```

So local delivery can work while Redis relay is completely inactive. 

### **How to Confirm**

```js
console.log({
  ready: rooms._ready,
  channel: rooms.channel,
  namespace: rooms.namespace
});
```

### **Fix**

Ensure the subscriber client returned by `createClient(options)` emits `ready` and supports:

```js
sub.subscribe(channel)
```

> Warning
> `_ready` is an internal implementation field by convention. It is useful for diagnosis, but the module does not expose a formal readiness API.

---

## **5. Redis Subscriber Compatibility Issues**

### **Symptom**

The adapter appears to construct, but Redis subscription does not work or fails after readiness.

### **Confirmed Behavior**

The WebSocket Redis adapter calls:

```js
this.sub.subscribe(this.channel);
```

inside the subscriber `ready` handler. 

The external Redis factory can return different client types. In the provided Redis source, the Redis cluster adapter’s `subscribe()` method throws this exact error:

```txt
RedisClusterAdapter does not support SUBSCRIBE. Configure a standalone redis.subscriber connection.
```

That behavior belongs to the external Redis dependency, but it matters because `src/ws/skins/events/redis-adapter.js` assumes the subscriber client supports `subscribe(channel)`. 

### **How to Confirm**

Check the Redis options passed to:

```js
new RedisClusterAdapter(options)
```

If `options.driver === 'cluster'`, the external Redis factory may return a client that does not support `SUBSCRIBE`.

### **Fix**

Use Redis options that return a standalone Pub/Sub-capable client for the adapter’s subscriber path.

```js
const rooms = new RedisClusterAdapter(
  {
    host: '127.0.0.1',
    port: 6379
    // avoid driver: 'cluster' for this adapter subscriber path
  },
  'rawnode:',
  { namespace: '/' }
);
```

> Warning
> This WebSocket adapter creates both publisher and subscriber through the same `createClient(options)` call. It does not accept separate publisher/subscriber options.

---

## **6. Local Broadcast Works, Remote Broadcast Missing**

### **Symptom**

Sockets connected to the current process receive messages, but sockets in the same room on other processes do not.

### **Likely Causes**

| Cause                                         | Confirm                                            |
| --------------------------------------------- | -------------------------------------------------- |
| `_ready === false`                            | Inspect `rooms._ready`                             |
| publisher failed silently                     | Instrument `rooms.pub.publish` or Redis externally |
| remote adapter not subscribed to same channel | Compare `rooms.channel` on each node               |
| remote namespace mismatch                     | Compare `rooms.namespace` and packet `nsp`         |
| remote room name mismatch                     | Compare exact room strings                         |
| remote room has no local members              | Check `remoteRooms.size(room)`                     |
| `room` or `data` is not a string              | Inspect published packet                           |

### **Diagnostic Wrapper**

```js
function debugBroadcast(rooms, room, data, senderSocket = null) {
  console.log('[rooms] broadcast request', {
    room,
    roomType: typeof room,
    dataType: typeof data,
    ready: rooms._ready,
    channel: rooms.channel,
    namespace: rooms.namespace,
    localSize: rooms.size(room)
  });

  rooms.broadcast(room, data, senderSocket);
}
```

### **Fix**

Use string rooms and serialized event packets:

```js
const msg = JSON.stringify(['chat:message', {
  text: 'hello'
}]);

rooms.broadcast('lobby', msg);
```

Remote `_handleClusterPayload()` requires both `room` and `data` to be strings before calling local broadcast. 

---

## **7. Remote Payload Is Ignored**

### **Symptom**

A Redis message appears on the Pub/Sub channel, but the adapter does not deliver it locally.

### **Confirmed Inbound Rules**

The inbound handler ignores payloads when:

| Condition                                                | Result  |
| -------------------------------------------------------- | ------- |
| payload is malformed JSON                                | ignored |
| `packet.senderServer === this.serverId`                  | ignored |
| `packet.nsp` is truthy and differs from `this.namespace` | ignored |
| `typeof packet.room !== 'string'`                        | ignored |
| `typeof packet.data !== 'string'`                        | ignored |

Valid packets call:

```js
super.broadcast(room, data, null);
```

Malformed or invalid payloads are silently ignored. 

### **Valid Test Payload**

```js
rooms._handleClusterPayload(JSON.stringify({
  senderServer: 'remote-node',
  nsp: rooms.namespace,
  room: 'lobby',
  data: JSON.stringify(['debug:event', { ok: true }])
}));
```

### **Invalid Payload Examples**

```js
// ignored: not JSON
rooms._handleClusterPayload('not-json');

// ignored: room is not string
rooms._handleClusterPayload(JSON.stringify({
  senderServer: 'remote-node',
  nsp: '/',
  room: 123,
  data: '["event",{}]'
}));

// ignored: data is not string
rooms._handleClusterPayload(JSON.stringify({
  senderServer: 'remote-node',
  nsp: '/',
  room: 'lobby',
  data: { event: 'debug' }
}));
```

> Warning
> `_handleClusterPayload()` is internal machinery. Use it for focused diagnostics and tests, not as the normal application API.

---

## **8. Namespace Mismatch**

### **Symptom**

A node publishes successfully, but another node ignores the packet.

### **Confirmed Behavior**

Each adapter stores:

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



### **How to Confirm**

Log the namespace on every server process:

```js
console.log({
  namespace: rooms.namespace,
  channel: rooms.channel
});
```

Then inspect or simulate the inbound packet:

```js
const packet = {
  senderServer: 'remote-node',
  nsp: '/chat',
  room: 'lobby',
  data: JSON.stringify(['debug', {}])
};
```

### **Fix**

Use the same namespace metadata for adapters that should receive the same broadcasts:

```js
const rooms = new RedisClusterAdapter(redisOptions, 'rawnode:', {
  namespace: '/chat'
});
```

### **Special Case: Missing `nsp`**

A packet without `nsp` can still pass namespace filtering:

```js
if (packet.nsp && packet.nsp !== this.namespace) return;
```

Because the check only rejects truthy mismatches, missing/falsy `nsp` values are not rejected by namespace logic.

> Warning
> Namespace scoping is a routing filter, not authorization.

---

## **9. Channel Prefix Mismatch**

### **Symptom**

Nodes never see each other’s broadcasts even though Redis is running and adapters are ready.

### **Confirmed Behavior**

The channel is computed as:

```js
this.channel = `${this.prefix}ws:rooms`;
```



### **How to Confirm**

```js
console.log(rooms.channel);
```

Expected examples:

| Prefix       | Channel            |
| ------------ | ------------------ |
| `'rawnode:'` | `rawnode:ws:rooms` |
| `'prod:'`    | `prod:ws:rooms`    |
| `'staging:'` | `staging:ws:rooms` |
| `''`         | `ws:rooms`         |

### **Fix**

Use the same prefix across nodes that should exchange broadcasts:

```js
const rooms = new RedisClusterAdapter(redisOptions, 'prod:', {
  namespace: '/'
});
```

Use different prefixes only when intentional environment or tenant isolation is desired.

---

## **10. Sender Does Not Receive Room Message**

### **Symptom**

The socket that sends a room message does not receive its own message.

### **Confirmed Behavior**

Inherited `RoomManager.broadcast()` skips the sender when `senderSocket` is supplied:

```js
if (senderSocket && socket === senderSocket) continue;
```

`EventSocket.to(room).emit(...)` calls:

```js
this.rooms.broadcast(room, msg, this);
```

So sender exclusion is expected for `socket.to(room).emit(...)`.  

### **How to Confirm**

Check whether the application used:

```js
socket.to('room').emit('event', data);
```

instead of:

```js
socket.emit('event', data);
```

### **Fix**

Use `socket.emit(...)` for sender delivery, or call `rooms.broadcast(room, msg, null)` if every local room member should receive it.

> Note
> Remote nodes rebroadcast with `senderSocket = null`, so sender exclusion does not apply across processes.

---

## **11. Duplicate Delivery Symptoms**

### **Symptom**

A socket receives the same event twice.

### **Likely Causes**

| Cause                                                  | Explanation                                                           |
| ------------------------------------------------------ | --------------------------------------------------------------------- |
| Application sent both direct and room messages         | Example: `socket.emit(...)` plus `socket.to(room).emit(...)`          |
| Socket is joined through multiple application paths    | Same socket may be in multiple rooms that receive separate broadcasts |
| Multiple adapters are wired to the same namespace path | Application-level wiring may duplicate broadcasts                     |
| Another producer publishes to the same Redis channel   | Adapter trusts valid Pub/Sub payloads                                 |
| Event handler registered multiple times                | EventSocket / application listener issue, not adapter relay issue     |

### **What the Adapter Itself Prevents**

The adapter avoids one common duplicate case by ignoring packets with the same `senderServer`:

```js
if (packet.senderServer === this.serverId) return;
```

It also avoids relay storms by using:

```js
super.broadcast(room, data, null);
```

in `_handleClusterPayload()` instead of `this.broadcast(...)`. 

### **Fix**

Trace the application send path and ensure the event is broadcast once.

---

## **12. Distributed Presence Missing**

### **Symptom**

`rooms.size('lobby')`, `rooms.members('lobby')`, or `rooms.allRooms()` does not reflect sockets on other processes.

### **Confirmed Behavior**

`RedisClusterAdapter` inherits membership methods from `RoomManager`, whose constructor stores:

```js
this.rooms = new Map(); // room -> Set<EventSocket>
```

The Redis adapter source comment explicitly states that distributed room presence is not implemented.  

### **How to Confirm**

On each node:

```js
console.log({
  localRooms: rooms.allRooms(),
  localLobbySize: rooms.size('lobby')
});
```

Each process reports only its own local room state.

### **Fix**

Do not use this adapter as a presence store.

Use these methods only for local diagnostics:

```js
rooms.size(room);    // local count only
rooms.members(room); // local socket objects only
rooms.allRooms();    // local room keys only
```

---

## **13. RealtimeIO Manual Wiring Problems**

### **Symptom**

Namespace broadcasts still behave as local-only even after creating a `RedisClusterAdapter`.

### **Likely Cause**

The adapter was created but not assigned to the namespace’s `rooms` property, or it was assigned after sockets were already created.

### **Confirmed Behavior**

`RealtimeIO` namespace objects initialize:

```js
this.rooms = new RoomManager();
this.sockets = new Map();
```

Socket creation passes `nsp.rooms` into `EventSocket`:

```js
const socket = new EventSocket(coreConn, nsp.rooms, { ... });
```

Namespace room broadcasts call:

```js
this.rooms.broadcast(room, msg, null);
```



### **How to Confirm**

```js
const chat = io.of('/chat');

console.log(chat.rooms.constructor.name);
```

Expected after manual replacement:

```txt
RedisClusterAdapter
```

### **Fix**

Assign the adapter before accepting sockets:

```js
const chat = io.of('/chat');

chat.rooms = new RedisClusterAdapter(redisOptions, 'rawnode:', {
  namespace: chat.name
});
```

> Warning
> Existing sockets keep the `rooms` object they were constructed with.

---

## **14. WebRTC Cross-Node Routing Confusion**

### **Symptom**

WebRTC signaling returns or emits `CROSS_NODE_UNAVAILABLE` even though `RedisClusterAdapter` is configured.

### **Confirmed Behavior**

`WebRTCSignalingHub` attempts cross-node direct delivery only when an adapter exposes:

```js
direct()
```

The condition is:

```js
if (adapter && typeof adapter.direct === 'function') {
  adapter.direct(...)
}
```

`RedisClusterAdapter` does not implement `direct()`.  

### **How to Confirm**

```js
console.log(typeof rooms.direct); // "undefined"
```

### **Fix**

Use `RedisClusterAdapter` only for room broadcast relay. Do not expect it to provide direct cross-node socket routing.

---

## **15. Ack Callback Does Not Fire for Room Broadcast**

### **Symptom**

Application expects an acknowledgement callback after broadcasting to a room.

### **Confirmed Behavior**

`RedisClusterAdapter.broadcast()` relays a raw string:

```js
{
  senderServer,
  nsp,
  room,
  data
}
```

It does not maintain ack callback maps, response channels, or correlation IDs. 

`EventSocket` has an ack system for `emit(event, data, callback)`, but room broadcast via `to(room).emit(...)` constructs `JSON.stringify([event, data])` and calls `rooms.broadcast(...)` without a callback path. 

### **Fix**

Use direct socket `emit()` with callback for acknowledgements:

```js
socket.emit('question', { value: 1 }, (reply) => {
  console.log(reply);
});
```

Do not treat Redis room broadcast as request/response.

---

## **16. Backpressure-Related Symptoms**

### **Symptom**

Sockets disconnect during high-volume room broadcasts.

### **Likely Cause**

The Redis adapter forwards messages to local sockets through `socket.rawSend(message)`. Backpressure handling is delegated to the socket layer.

### **Confirmed Adjacent Behavior**

When room members are `EventSocket` instances, `rawSend()` may enqueue messages and disconnect with:

```txt
1013 Backpressure overflow
```

if its buffer exceeds `_maxBufferBytes`. 

The core `WebSocketConnection` can also close with:

```txt
1013 Backpressure: outgoing buffer overflow
```

when its outgoing queue cap is exceeded. 

### **How to Confirm**

Listen for socket disconnect/close events and inspect close reason:

```js
socket.on('disconnect', (code, reason) => {
  console.log({ code, reason });
});
```

### **Fix**

Reduce fanout size, split rooms by topic, avoid oversized event packets, and tune socket/connection buffer options where the integration layer exposes them.

> Warning
> `RedisClusterAdapter` does not implement its own backpressure queue.

---

## **17. Publish Failure Is Silent**

### **Symptom**

Remote delivery randomly fails without logs.

### **Confirmed Behavior**

`broadcast()` wraps `pub.publish()` in a catch block:

```js
try {
  this.pub.publish(this.channel, packet);
} catch {
  // ignore
}
```

Redis client `error` events are also swallowed:

```js
this.pub.on('error', () => {});
this.sub.on('error', () => {});
```



### **How to Confirm**

Wrap or instrument the Redis client outside the adapter.

One test-only pattern is to wrap `publish` after construction:

```js
const originalPublish = rooms.pub.publish.bind(rooms.pub);

rooms.pub.publish = (channel, packet) => {
  console.log('[redis publish]', { channel, packet });
  return originalPublish(channel, packet);
};
```

### **Fix**

Add production monitoring at the Redis client/deployment layer. The adapter itself intentionally does not emit error events.

---

## **18. Serialization Error During Broadcast**

### **Symptom**

`broadcast()` throws before Redis publish.

### **Likely Cause**

The relay packet is serialized before the `try/catch` that wraps `pub.publish()`:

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

If `room` or `data` contains a value that `JSON.stringify()` cannot serialize safely, the publish catch does not handle it. 

### **How to Confirm**

Check whether `data` is a circular object or another unusual value.

### **Fix**

Pass string `data`:

```js
const data = JSON.stringify(['event', payload]);
rooms.broadcast('room', data);
```

And use string room names.

---

## **19. Malformed JSON Event Packets Still Reach Clients**

### **Symptom**

Clients receive a string that is not a valid event packet.

### **Explanation**

The Redis adapter validates only the outer cluster packet shape. It does not parse the `data` string as an events-skin packet.

Inbound remote validation requires:

```js
typeof room === 'string'
typeof data === 'string'
```

Then it calls:

```js
super.broadcast(room, data, null);
```



### **How to Confirm**

Inspect `packet.data` before it is published or in a test `_handleClusterPayload()` call.

### **Fix**

Validate the event envelope before broadcasting:

```js
function broadcastEvent(rooms, room, event, payload, senderSocket = null) {
  if (typeof room !== 'string') throw new TypeError('room must be a string');
  if (typeof event !== 'string') throw new TypeError('event must be a string');

  rooms.broadcast(room, JSON.stringify([event, payload]), senderSocket);
}
```

---

## **20. Reserved Event Policy Confusion**

### **Symptom**

A reserved event appears to be delivered through room broadcast even though direct `socket.emit()` would throw.

### **Confirmed Behavior**

`EventSocket.emit()` throws for reserved outbound events unless reserved outbound is allowed:

```txt
Event "<event>" is reserved and cannot be emitted directly.
```

But room broadcast through `RedisClusterAdapter` forwards raw strings and does not inspect event names.  

### **Fix**

Enforce reserved event rules before constructing raw room broadcast packets.

---

## **21. Close and Shutdown Issues**

### **Symptom**

Calling `rooms.close()` does not clear local room membership or produce a visible close event.

### **Confirmed Behavior**

`close()` only performs best-effort Redis client cleanup:

```js
close() {
  try { this.pub.quit?.(); } catch {}
  try { this.sub.quit?.(); } catch {}
}
```

It does not clear `this.rooms`, emit an event, await `quit()`, remove listeners, or set `_ready = false`. 

### **How to Confirm**

```js
rooms.close();

console.log({
  ready: rooms._ready,
  rooms: rooms.allRooms()
});
```

### **Fix**

Use `leaveAll(socket)` during socket cleanup and `close()` during process shutdown.

When using `EventSocket`, disconnect cleanup calls `leaveAll()` on the socket’s room manager. 

---

## **22. Diagnostic Commands and Snippets**

### **22.1 Print Adapter State**

```js
function printAdapterState(label, rooms) {
  console.log(`[${label}]`, {
    prefix: rooms.prefix,
    channel: rooms.channel,
    namespace: rooms.namespace,
    serverId: rooms.serverId,
    ready: rooms._ready,
    localRooms: rooms.allRooms()
  });
}
```

### **22.2 Validate a Broadcast Before Sending**

```js
function assertClusterSafeBroadcast(room, data) {
  if (typeof room !== 'string') {
    throw new TypeError('RedisClusterAdapter relay requires room to be a string');
  }

  if (typeof data !== 'string') {
    throw new TypeError('RedisClusterAdapter relay requires data to be a string');
  }
}
```

### **22.3 Test Local Room Delivery**

```js
const received = [];

const socket = {
  rawSend(message) {
    received.push(message);
  }
};

rooms.join('debug', socket);
rooms.broadcast('debug', JSON.stringify(['debug', { ok: true }]));

console.log(received);
```

### **22.4 Test Remote Relay Handling**

```js
rooms._handleClusterPayload(JSON.stringify({
  senderServer: 'remote-node',
  nsp: rooms.namespace,
  room: 'debug',
  data: JSON.stringify(['debug', { remote: true }])
}));
```

### **22.5 Check Local Presence Only**

```js
console.log({
  localSize: rooms.size('debug'),
  localMembers: rooms.members('debug').length,
  localRooms: rooms.allRooms()
});
```

---

## **23. Failure Mode Reference**

| Failure Mode                                | Silent? |                  Throws? | Emits Adapter Event? | Notes                                     |
| ------------------------------------------- | ------: | -----------------------: | -------------------: | ----------------------------------------- |
| `_ready === false`                          |     Yes |                       No |                   No | local delivery still happens              |
| malformed inbound JSON                      |     Yes |                       No |                   No | caught in `_handleClusterPayload()`       |
| inbound non-string `room`                   |     Yes |                       No |                   No | ignored                                   |
| inbound non-string `data`                   |     Yes |                       No |                   No | ignored                                   |
| inbound same `senderServer`                 |     Yes |                       No |                   No | loop protection                           |
| inbound mismatched truthy `nsp`             |     Yes |                       No |                   No | namespace filter                          |
| Redis client `error`                        |     Yes |                       No |                   No | no-op listener                            |
| synchronous `pub.publish()` error           |     Yes |                       No |                   No | caught in `broadcast()`                   |
| `JSON.stringify()` error before publish     |      No |                 Possible |                   No | serialization occurs before publish catch |
| `close()` Redis `quit()` sync error         |     Yes |                       No |                   No | caught                                    |
| unsupported Redis subscriber `.subscribe()` |      No | Possible from dependency |                   No | external Redis client behavior            |

---

## **24. What to Log in Production**

Because the adapter is quiet by design, production deployments should consider logging or monitoring these values outside the adapter:

| Signal                          | Why                                        |
| ------------------------------- | ------------------------------------------ |
| Redis subscriber ready state    | Confirms relay can publish                 |
| Redis publish success/failure   | Adapter does not surface publish errors    |
| Redis client connection errors  | Adapter no-op error handlers hide them     |
| adapter channel                 | Confirms prefix isolation                  |
| adapter namespace               | Confirms namespace routing                 |
| local room count                | Helps diagnose local fanout                |
| room broadcast volume           | Helps diagnose backpressure                |
| EventSocket disconnect codes    | Identifies `1013 Backpressure overflow`    |
| malformed Pub/Sub payload count | Adapter ignores malformed packets silently |

---

## **25. Troubleshooting Decision Tree**

```txt
Room broadcast missing remotely?
 ├─ Does local delivery work?
 │  ├─ No
 │  │  ├─ Is socket joined to the local room?
 │  │  ├─ Does socket expose rawSend(message)?
 │  │  └─ Is senderSocket excluding the only local member?
 │  │
 │  └─ Yes
 │     ├─ Is rooms._ready true?
 │     │  ├─ No → Redis subscriber readiness issue
 │     │  └─ Yes
 │     │
 │     ├─ Are all nodes using the same channel?
 │     │  ├─ No → prefix mismatch
 │     │  └─ Yes
 │     │
 │     ├─ Are all nodes using compatible namespace values?
 │     │  ├─ No → namespace mismatch
 │     │  └─ Yes
 │     │
 │     ├─ Are room and data strings?
 │     │  ├─ No → remote validation rejects packet
 │     │  └─ Yes
 │     │
 │     ├─ Does remote room have local members?
 │     │  ├─ No → no remote recipient
 │     │  └─ Yes
 │     │
 │     └─ Instrument Redis publish/subscription externally.
```

---

## **26. Module-Specific Troubleshooting Checklist**

| Check                                                   | Expected                                       |
| ------------------------------------------------------- | ---------------------------------------------- |
| `rooms instanceof RedisClusterAdapter`                  | `true`                                         |
| `rooms.channel`                                         | same across nodes that should communicate      |
| `rooms.namespace`                                       | same logical namespace across nodes            |
| `rooms._ready`                                          | `true` before expecting Redis relay            |
| `typeof room`                                           | `'string'`                                     |
| `typeof data`                                           | `'string'`                                     |
| `rooms.size(room)` on sender node                       | greater than `0` if local recipients expected  |
| `rooms.size(room)` on remote node                       | greater than `0` if remote recipients expected |
| `packet.senderServer !== remote.serverId`               | true for remote relay                          |
| `packet.nsp === remote.namespace` when `nsp` is present | true                                           |
| `typeof rooms.direct`                                   | `'undefined'`, expected for this adapter       |
| `close()` result                                        | returns `undefined`; does not await cleanup    |

---

## **27. Chapter 9 Key Takeaways**

| Topic                  | Troubleshooting Rule                                       |
| ---------------------- | ---------------------------------------------------------- |
| local delivery         | verify room membership and `rawSend()`                     |
| Redis relay            | verify `_ready === true`                                   |
| channel matching       | compare `prefix` and `channel` across nodes                |
| namespace matching     | compare `meta.namespace` and payload `nsp`                 |
| payload shape          | remote relay requires string `room` and string `data`      |
| malformed payloads     | ignored silently                                           |
| Redis errors           | swallowed by no-op handlers                                |
| publish failures       | synchronous errors are ignored                             |
| sender exclusion       | local only                                                 |
| presence               | local-only, not distributed                                |
| RealtimeIO integration | replace namespace `.rooms` before sockets are created      |
| WebRTC direct fallback | not supported by this adapter because no `direct()` exists |
| shutdown               | `close()` only calls optional Redis `quit()` methods       |
| production monitoring  | must be added outside this adapter                         |

---

Reply: “Begin Chapter 10” to continue.

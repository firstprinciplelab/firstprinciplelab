# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 1 — Overview, Scope, and Cluster Broadcast Mental Model**

## *(Production-Grade, Enterprise-Level Documentation)*

## **Table of Contents**

| Chapter | Title                                               | Coverage                                                                                                            |
| ------: | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
|       1 | Overview, Scope, and Cluster Broadcast Mental Model | Module purpose, source-of-truth boundaries, export surface, lifecycle, integration map                              |
|       2 | Installation, Construction, and Adapter Wiring      | How to instantiate `RedisClusterAdapter`, constructor parameters, namespace metadata, Redis dependency assumptions  |
|       3 | Public API Reference                                | `RedisClusterAdapter`, inherited `RoomManager` API, `broadcast()`, `close()`, public fields exposed by construction |
|       4 | Redis Pub/Sub Relay Behavior                        | Channel naming, local-first broadcast, readiness gate, publish payload shape, subscribe message handling            |
|       5 | Room Semantics and Local Presence                   | Inherited room map behavior, sender exclusion, local-only membership, distributed presence limits                   |
|       6 | Operational Recipes                                 | Cross-node room broadcast, namespace-scoped adapters, graceful shutdown, malformed relay handling, readiness checks |
|       7 | Performance and Backpressure Guidance               | Local delivery cost, Redis publish cost, serialization cost, room fanout, adapter limitations                       |
|       8 | Security and Safety Notes                           | Trusted Redis transport, payload validation limits, namespace scoping, loop protection, cleanup                     |
|       9 | Troubleshooting Matrix                              | Missing broadcasts, `_ready` false, namespace mismatch, malformed payloads, Redis client errors, presence confusion |
|      10 | Compatibility, FAQ, and Reference Appendix          | Runtime assumptions, external Redis bindings, non-stable internals, direct routing absence, FAQ                     |

---

## **1. Module Summary**

`src/ws/skins/events/redis-adapter.js` exports `RedisClusterAdapter`, a room adapter for RawNode WebSocket event sockets that extends the local `RoomManager` and adds **Redis Pub/Sub relay** for cross-node room broadcasts. Its behavior is deliberately narrow: it performs local room broadcast first, then publishes a JSON relay packet to one Redis channel when the subscriber client has emitted `ready`. Remote nodes receive that packet, apply loop protection and namespace filtering, then rebroadcast the raw string payload to their own local room members. The source comment explicitly states that this adapter is **broadcast-only** and does **not** implement distributed room presence. 

---

## **2. Source-of-Truth Boundary**

This chapter documents only:

```txt
src/ws/skins/events/redis-adapter.js
```

The module imports and depends on:

```js
import { RoomManager } from './room-manager.js';
import { createClient } from '#redis';
import { RedisConnection } from '#redis/core/connection.js';
import { encodeCommand } from '#redis/utils/encoders.js';
```

✅ Confirmed by source:

| Symbol            | Used by this module? | Role                                                         |
| ----------------- | -------------------: | ------------------------------------------------------------ |
| `RoomManager`     |                  Yes | Base class for local room membership and `super.broadcast()` |
| `createClient`    |                  Yes | Creates Redis publisher and subscriber clients               |
| `RedisConnection` |                   No | Imported but unused in this file                             |
| `encodeCommand`   |                   No | Imported but unused in this file                             |

> Warning
> `RedisConnection` and `encodeCommand` are imported but not used by executable code in this module. They should not be documented as part of the adapter’s public behavior.

The adapter inherits local room operations from `RoomManager`, whose `broadcast(room, message, senderSocket = null)` sends a raw message to each local room member by calling `socket.rawSend(message)`, skipping `senderSocket` when supplied. 

---

## **3. Public Export Surface**

| Export                | Type                        | Purpose                                                         | Stable?                   |
| --------------------- | --------------------------- | --------------------------------------------------------------- | ------------------------- |
| `RedisClusterAdapter` | `class extends RoomManager` | Local room manager plus Redis Pub/Sub relay for room broadcasts | ✅ Confirmed public export |

There are no additional named exports from this module.

---

## **4. Where This Module Fits in RawNode WebSocket**

`RedisClusterAdapter` belongs to the **events / rooms layer** of RawNode WebSocket.

It is not:

| Not This Module             | Why                                                                      |
| --------------------------- | ------------------------------------------------------------------------ |
| WebSocket handshake handler | It does not inspect HTTP upgrade headers                                 |
| Frame parser                | It does not parse WebSocket frames                                       |
| Core connection lifecycle   | It does not manage ping, pong, close frames, compression, or TCP sockets |
| Event packet encoder        | It forwards already-serialized room messages                             |
| WebRTC signaling router     | It does not route direct peer signaling                                  |
| Distributed presence store  | The code explicitly does not implement distributed room presence         |

It is:

| Role                 | Confirmed Behavior                                                                |
| -------------------- | --------------------------------------------------------------------------------- |
| Local room adapter   | Inherits local room membership from `RoomManager`                                 |
| Broadcast relay      | Publishes room messages to Redis after local delivery                             |
| Remote fanout bridge | Receives Redis messages and rebroadcasts them into local rooms                    |
| Namespace filter     | Ignores cluster payloads whose `nsp` does not match this adapter’s namespace      |
| Loop guard           | Ignores messages whose `senderServer` matches this adapter’s generated `serverId` |

---

## **5. Constructor at a Glance**

### **Signature**

```js
new RedisClusterAdapter(options = {}, prefix = 'rawnode:', meta = {})
```

### **Constructor Parameters**

| Parameter        | Type     |      Default | Meaning                                                | Notes                                |
| ---------------- | -------- | -----------: | ------------------------------------------------------ | ------------------------------------ |
| `options`        | `Object` |         `{}` | Redis client options passed to `createClient(options)` | Shape is external to this module     |
| `prefix`         | `string` | `'rawnode:'` | Prefix for the Redis Pub/Sub channel                   | Final channel is `${prefix}ws:rooms` |
| `meta`           | `Object` |         `{}` | Adapter metadata                                       | Only `meta.namespace` is read        |
| `meta.namespace` | `string` |        `'/'` | Namespace scope for relay filtering                    | Used as `this.namespace`             |

### **Constructed Public/Observable Fields**

| Field       | Value                                     | Purpose                                       |      |                 |
| ----------- | ----------------------------------------- | --------------------------------------------- | ---- | --------------- |
| `options`   | Constructor `options`                     | Stored Redis options                          |      |                 |
| `prefix`    | Constructor `prefix`                      | Channel prefix                                |      |                 |
| `namespace` | `meta.namespace                           |                                               | '/'` | Namespace scope |
| `serverId`  | `Math.random().toString(36).substr(2, 9)` | Local sender identity for loop protection     |      |                 |
| `channel`   | `` `${this.prefix}ws:rooms` ``            | Redis Pub/Sub channel                         |      |                 |
| `pub`       | `createClient(options)`                   | Publish client                                |      |                 |
| `sub`       | `createClient(options)`                   | Subscribe client                              |      |                 |
| `_ready`    | `false` initially                         | Becomes `true` after subscriber emits `ready` |      |                 |

> Note
> `_ready` is an internal readiness flag, but it materially affects public behavior: `broadcast()` will still deliver locally when `_ready === false`, but it will not publish to Redis.

---

## **6. Mental Model**

`RedisClusterAdapter` is a **local room manager with a one-channel Redis broadcast relay**.

The adapter does not move room membership into Redis. Instead, every server process keeps its own local room map. Redis is used only to carry broadcast packets between nodes.

```txt
┌──────────────────────────────┐
│ Node A                       │
│ RedisClusterAdapter          │
│ namespace "/"                │
└──────────────┬───────────────┘
               │
               │ socket.to("room").emit(...)
               │ or namespace room broadcast
               ▼
┌──────────────────────────────┐
│ 1. Local broadcast first     │
│ super.broadcast(room, data)  │
└──────────────┬───────────────┘
               │
               │ if _ready === true
               ▼
┌──────────────────────────────┐
│ 2. Publish JSON packet       │
│ channel: rawnode:ws:rooms    │
└──────────────┬───────────────┘
               │
               ▼
        Redis Pub/Sub
               │
     ┌─────────┴─────────┐
     ▼                   ▼
┌───────────────┐   ┌───────────────┐
│ Node B        │   │ Node C        │
│ same channel  │   │ same channel  │
└───────┬───────┘   └───────┬───────┘
        │                   │
        ▼                   ▼
┌───────────────────────────────────┐
│ Parse payload JSON                │
│ Ignore same senderServer          │
│ Ignore mismatched namespace       │
│ Require room:string, data:string  │
└──────────────────┬────────────────┘
                   ▼
┌───────────────────────────────────┐
│ Local rebroadcast only            │
│ super.broadcast(room, data, null) │
└───────────────────────────────────┘
```

---

## **7. Broadcast Lifecycle**

### **7.1 Local Broadcast Always Runs First**

The override begins by calling:

```js
super.broadcast(room, data, senderSocket);
```

That means local sockets in the room receive the message before any Redis publish attempt. If `senderSocket` is supplied, inherited `RoomManager.broadcast()` excludes it from the local fanout.  

### **7.2 Redis Relay Requires `_ready === true`**

After local broadcast, the adapter checks:

```js
if (!this._ready) return;
```

Until the subscriber client emits `ready`, cross-node relay is skipped. The code sets `_ready = true` inside the subscriber `ready` listener and then calls:

```js
this.sub.subscribe(this.channel);
```

### **7.3 Published Packet Shape**

When ready, `broadcast()` publishes this JSON object:

```js
{
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
}
```

The packet is serialized with `JSON.stringify(...)` and published to:

```js
this.channel
```

where:

```js
this.channel = `${this.prefix}ws:rooms`;
```

### **7.4 Remote Receive Path**

The subscriber listens for:

```js
this.sub.on('message', (channel, payload) => {
  if (channel !== this.channel) return;
  this._handleClusterPayload(payload);
});
```

Remote payload handling:

1. Parse JSON.
2. Ignore packet from the same `serverId`.
3. Ignore packet if `packet.nsp` exists and does not equal `this.namespace`.
4. Require `packet.room` to be a string.
5. Require `packet.data` to be a string.
6. Call `super.broadcast(room, data, null)`.

Malformed JSON and invalid packet shapes are ignored.

---

## **8. Redis Channel Naming**

The adapter uses exactly one channel per prefix:

```js
this.channel = `${this.prefix}ws:rooms`;
```

Examples:

| `prefix`      | Channel             |
| ------------- | ------------------- |
| omitted       | `rawnode:ws:rooms`  |
| `'prod:'`     | `prod:ws:rooms`     |
| `'tenant-a:'` | `tenant-a:ws:rooms` |
| `''`          | `ws:rooms`          |

> Tip
> Use different prefixes to isolate environments such as development, staging, production, or separate tenant groups.

---

## **9. Namespace Scoping**

The constructor sets:

```js
this.namespace = meta.namespace || '/';
```

Each published packet includes:

```js
nsp: this.namespace
```

Remote receivers apply this check:

```js
if (packet.nsp && packet.nsp !== this.namespace) return;
```

### **Important Consequence**

| Packet State                              | Receiver Behavior                      |
| ----------------------------------------- | -------------------------------------- |
| `packet.nsp` equals local namespace       | Accept                                 |
| `packet.nsp` differs from local namespace | Ignore                                 |
| `packet.nsp` missing/falsy                | Accept, if room/data are valid strings |

> Warning
> Because the code only filters when `packet.nsp` is truthy, external or legacy messages without `nsp` can pass namespace filtering if `room` and `data` are strings.

---

## **10. Loop Protection**

Each adapter instance generates:

```js
this.serverId = Math.random().toString(36).substr(2, 9);
```

Published payloads include that value as `senderServer`.

Remote handling ignores packets from itself:

```js
if (packet.senderServer === this.serverId) return;
```

This prevents a node from rebroadcasting its own Redis relay back into its local rooms after receiving its publish through the subscription channel.

> Note
> `serverId` is generated in memory. The module does not persist it across process restarts.

---

## **11. Relationship to `RoomManager`**

`RedisClusterAdapter` extends `RoomManager`, so local room operations come from the base class:

| Inherited Method                                | Behavior                                                         |
| ----------------------------------------------- | ---------------------------------------------------------------- |
| `join(room, socket)`                            | Adds socket to local room set                                    |
| `leave(room, socket)`                           | Removes socket from local room set and deletes empty room        |
| `leaveAll(socket)`                              | Removes socket from all local rooms                              |
| `has(room, socket)`                             | Checks local room membership                                     |
| `size(room)`                                    | Returns local room size                                          |
| `members(room)`                                 | Returns local room members as an array                           |
| `allRooms()`                                    | Returns local room names                                         |
| `broadcast(room, message, senderSocket = null)` | Sends raw message to local members via `socket.rawSend(message)` |

The Redis adapter overrides only:

```js
broadcast(room, data, senderSocket = null)
```

and adds:

```js
close()
```

It also adds the internal relay handler:

```js
_handleClusterPayload(payload)
```

---

## **12. What This Module Does Not Implement**

| Capability                                             | Status                           | Reason                                                                    |
| ------------------------------------------------------ | -------------------------------- | ------------------------------------------------------------------------- |
| Distributed room presence                              | ❌ Not implemented in this module | Source comment explicitly says broadcast-only and no distributed presence |
| Cross-node `members(room)`                             | ❌ Not implemented in this module | Inherited `members()` only reads local `this.rooms`                       |
| Cross-node `size(room)`                                | ❌ Not implemented in this module | Inherited `size()` only reads local room set                              |
| Direct socket routing                                  | ❌ Not implemented in this module | No `direct()` method exists                                               |
| Redis reconnection policy                              | ⚠️ External dependency           | Controlled by `createClient(options)` implementation, not this adapter    |
| Redis authentication                                   | ⚠️ External dependency           | Passed through `options`; not interpreted here                            |
| Message schema validation beyond `room`/`data` strings | ❌ Not implemented in this module | `_handleClusterPayload()` only validates two field types                  |
| Binary cluster payload relay                           | ❌ Not implemented in this module | Remote handler requires `typeof data === 'string'`                        |
| Acknowledgements over Redis relay                      | ❌ Not implemented in this module | Broadcast path sends raw room messages only                               |
| Cluster-wide WebRTC direct fallback                    | ❌ Not implemented in this module | No `direct()` method; WebRTC hub checks for adapter `direct()` separately |

---

## **13. Quick Start**

### **Scenario**

Use `RedisClusterAdapter` as a room adapter when multiple RawNode WebSocket server processes need to relay room broadcasts through Redis.

```js
import { RedisClusterAdapter } from './src/ws/skins/events/redis-adapter.js';

const adapter = new RedisClusterAdapter(
  {
    host: '127.0.0.1',
    port: 6379
  },
  'rawnode:',
  {
    namespace: '/'
  }
);

// Example EventSocket-like objects must expose rawSend(message)
const socketA = {
  rawSend(message) {
    console.log('socketA received:', message);
  }
};

const socketB = {
  rawSend(message) {
    console.log('socketB received:', message);
  }
};

adapter.join('lobby', socketA);
adapter.join('lobby', socketB);

// Local broadcast happens immediately.
// Redis relay happens only after adapter.sub emits "ready".
adapter.broadcast('lobby', JSON.stringify(['chat', { text: 'hello' }]));

// Later during shutdown:
adapter.close();
```

### **Gotchas**

| Gotcha                                           | Explanation                                                                                  |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `data` should be a string for cross-node relay   | Remote nodes ignore packets whose `data` is not a string                                     |
| local broadcast does not require Redis readiness | `super.broadcast()` runs before `_ready` is checked                                          |
| remote broadcast includes all local members      | Remote `_handleClusterPayload()` calls `super.broadcast(room, data, null)`                   |
| Redis errors are swallowed                       | `pub.on('error', () => {})` and `sub.on('error', () => {})` are intentionally no-op handlers |

---

## **14. Minimal Integration Example with Event Packets**

RawNode event sockets use JSON array packets such as:

```js
[event, data]
```

The Redis adapter does not create that event envelope itself. It expects the caller to pass the already-serialized message string into `broadcast()`.

```js
const msg = JSON.stringify(['chat:message', {
  user: 'alice',
  text: 'hello'
}]);

adapter.broadcast('room:123', msg);
```

Remote nodes receive the Redis relay and call:

```js
super.broadcast('room:123', msg, null);
```

Each local socket in that room receives the same raw string through its `rawSend(message)` method.

---

## **15. Resource Lifecycle**

### **Construction**

On construction, the adapter:

1. Initializes the inherited `RoomManager`.
2. Creates publisher and subscriber Redis clients.
3. Registers a subscriber `ready` listener.
4. Registers a subscriber `message` listener.
5. Registers no-op `error` listeners on both Redis clients.

```txt
constructor()
 ├─ super()
 ├─ createClient(options) -> pub
 ├─ createClient(options) -> sub
 ├─ sub.on("ready", ...)
 ├─ sub.on("message", ...)
 ├─ pub.on("error", noop)
 └─ sub.on("error", noop)
```

### **Ready State**

```js
this._ready = false;
```

Changes to `true` only when:

```js
this.sub.on('ready', () => {
  this._ready = true;
  this.sub.subscribe(this.channel);
});
```

### **Shutdown**

`close()` calls optional Redis client quit methods:

```js
try { this.pub.quit?.(); } catch {}
try { this.sub.quit?.(); } catch {}
```

It does not:

| Cleanup Action               | Implemented? |
| ---------------------------- | -----------: |
| Clear local rooms            |           No |
| Remove Redis event listeners |           No |
| Set `_ready = false`         |           No |
| Await `quit()` promises      |           No |
| Emit close event             |           No |

---

## **16. Code/Comment Mismatch and Unused Imports**

### **Unused Imports**

```js
import { RedisConnection } from '#redis/core/connection.js';
import { encodeCommand } from '#redis/utils/encoders.js';
```

These imports are not referenced anywhere in the module’s executable code.

### **Broadcast-Only Comment Matches Code**

The comment says the adapter is broadcast-only and does not implement distributed room presence. The executable code matches this: it only overrides `broadcast()`, handles Redis relay payloads, and inherits local-only membership methods from `RoomManager`.

---

## **17. Chapter 1 Key Takeaways**

| Topic                       | Confirmed Behavior                                     |
| --------------------------- | ------------------------------------------------------ |
| Main export                 | `RedisClusterAdapter`                                  |
| Base class                  | `RoomManager`                                          |
| Redis clients               | One publisher, one subscriber                          |
| Channel                     | `${prefix}ws:rooms`                                    |
| Default prefix              | `'rawnode:'`                                           |
| Default namespace           | `'/'`                                                  |
| Local broadcast             | Always first                                           |
| Redis relay                 | Only when `_ready === true`                            |
| Loop protection             | `senderServer === this.serverId` ignored               |
| Namespace scoping           | `packet.nsp` must match when present                   |
| Remote payload requirements | `room` and `data` must both be strings                 |
| Error handling              | Redis client errors and malformed payloads are ignored |
| Distributed presence        | Not implemented                                        |
| Direct socket routing       | Not implemented                                        |
| Shutdown                    | `pub.quit?.()` and `sub.quit?.()` best-effort calls    |

---

Reply: “Begin Chapter 2” to continue.

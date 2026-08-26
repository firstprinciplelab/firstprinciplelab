# **RawNode WebSocket — src/ws/skins/events/redis-adapter.js Documentation**

## **CHAPTER 14 — Annotated Source Walkthrough and Implementation Cross-Check**

## *(Production-Grade, Enterprise-Level Documentation)*

## **1. Source Availability Note**

Some earlier uploaded files have expired in the file-search layer. This chapter is still based on the available local workspace copy of:

```txt
/mnt/data/redis-adapter.js
```

Re-upload the source files if you want future chapters reloaded or re-verified through the file-search citation layer.

---

## **2. Chapter Summary**

This chapter walks through the executable structure of `redis-adapter.js` from top to bottom and cross-checks every important statement against the actual implementation. The goal is to give maintainers a compact source-level map of what the file does, what it imports, what it initializes, what it listens for, what it publishes, what it ignores, and what it deliberately does not implement.

---

## **3. File Identity**

```txt
src/ws/skins/events/redis-adapter.js
```

### **Layer**

| Attribute        | Value                                   |
| ---------------- | --------------------------------------- |
| RawNode layer    | Events skin / room adapter              |
| Runtime side     | Server-side                             |
| Primary role     | Redis Pub/Sub relay for room broadcasts |
| Base class       | `RoomManager`                           |
| Main export      | `RedisClusterAdapter`                   |
| Main non-feature | Distributed presence is not implemented |

---

## **4. Top-Level Mode Declaration**

The file begins with:

```js
'use strict';
```

### **Meaning**

The module is written as strict-mode JavaScript. Because the file also uses ESM `import` / `export`, strict semantics already apply in standard ESM execution, but the explicit directive remains harmless.

---

## **5. Imports**

The file imports four symbols:

```js
import { RoomManager } from './room-manager.js';
import { createClient } from '#redis';
import { RedisConnection } from '#redis/core/connection.js';
import { encodeCommand } from '#redis/utils/encoders.js';
```

### **Import Usage Table**

| Import            | Used by executable code? | Purpose in this file                           |
| ----------------- | -----------------------: | ---------------------------------------------- |
| `RoomManager`     |                      Yes | Base class for local rooms and local broadcast |
| `createClient`    |                      Yes | Creates Redis publisher and subscriber clients |
| `RedisConnection` |                       No | Imported but unused                            |
| `encodeCommand`   |                       No | Imported but unused                            |

> Warning
> `RedisConnection` and `encodeCommand` are not part of this adapter’s runtime behavior. Do not document them as active APIs for `redis-adapter.js`.

---

## **6. Source Comment Contract**

The file-level comment describes the adapter as:

```txt
Cluster-aware room adapter using Redis pub/sub.
```

It also states:

```txt
- Local broadcasts are immediate.
- Cross-node propagation happens via a single Redis channel.
- This adapter is "broadcast-only" and does NOT implement distributed room presence.
```

### **Executable Code Match**

| Comment Claim                                 | Verified by Code? | Why                                                                    |
| --------------------------------------------- | ----------------: | ---------------------------------------------------------------------- |
| Local broadcasts are immediate                |             ✅ Yes | `broadcast()` calls `super.broadcast(...)` first                       |
| Cross-node propagation uses one Redis channel |             ✅ Yes | `this.channel = `${this.prefix}ws:rooms``                              |
| Broadcast-only                                |             ✅ Yes | Only `broadcast()` is overridden for Redis relay                       |
| No distributed presence                       |             ✅ Yes | Membership APIs are inherited local `RoomManager` methods              |
| Redis Pub/Sub                                 |             ✅ Yes | Uses `sub.subscribe(...)`, `sub.on('message')`, and `pub.publish(...)` |

---

## **7. Class Declaration**

```js
export class RedisClusterAdapter extends RoomManager
```

### **Meaning**

`RedisClusterAdapter` is a named public export. It inherits the full local room API from `RoomManager` and overrides `broadcast()`.

### **Inherited Local API**

| Method                                                | Source        |
| ----------------------------------------------------- | ------------- |
| `join(room, socket)`                                  | `RoomManager` |
| `leave(room, socket)`                                 | `RoomManager` |
| `leaveAll(socket)`                                    | `RoomManager` |
| `has(room, socket)`                                   | `RoomManager` |
| `size(room)`                                          | `RoomManager` |
| `members(room)`                                       | `RoomManager` |
| `allRooms()`                                          | `RoomManager` |
| local parent `broadcast(room, message, senderSocket)` | `RoomManager` |

### **Defined in This Class**

| Method                                       | Purpose                                                                |
| -------------------------------------------- | ---------------------------------------------------------------------- |
| `constructor(options, prefix, meta)`         | Initializes Redis clients, channel, namespace, readiness, and handlers |
| `_handleClusterPayload(payload)`             | Internal inbound Redis relay handler                                   |
| `broadcast(room, data, senderSocket = null)` | Local-first broadcast plus Redis publish                               |
| `close()`                                    | Best-effort Redis client shutdown                                      |

---

## **8. Constructor Signature**

```js
constructor(options = {}, prefix = 'rawnode:', meta = {})
```

### **Defaults**

| Parameter | Default      |
| --------- | ------------ |
| `options` | `{}`         |
| `prefix`  | `'rawnode:'` |
| `meta`    | `{}`         |

### **Meaning**

The constructor accepts one Redis options object, one channel prefix, and one metadata object. Only `meta.namespace` is read from `meta`.

---

## **9. Constructor Step 1 — Initialize Base Room State**

```js
super();
```

### **Confirmed Behavior**

Calling `super()` initializes `RoomManager` state. The inherited room store is local process memory, not Redis.

```txt
this.rooms
```

is created by `RoomManager`, not by `RedisClusterAdapter`.

### **Operational Result**

| Result                                   | Meaning |
| ---------------------------------------- | ------- |
| local room membership exists immediately | yes     |
| Redis is required for local rooms        | no      |
| distributed room state is created        | no      |

---

## **10. Constructor Step 2 — Store Options and Routing Metadata**

```js
this.options = options;
this.prefix = prefix;
this.namespace = meta.namespace || '/';
```

### **Field Reference**

| Field       | Value                 | Role                          |      |                                    |
| ----------- | --------------------- | ----------------------------- | ---- | ---------------------------------- |
| `options`   | Constructor `options` | Passed to Redis clients       |      |                                    |
| `prefix`    | Constructor `prefix`  | Used to compute Redis channel |      |                                    |
| `namespace` | `meta.namespace       |                               | '/'` | Stored in outbound packet as `nsp` |

### **Important Namespace Rule**

Falsy namespace values become:

```txt
/
```

Examples:

| `meta.namespace` | Stored `this.namespace` |
| ---------------- | ----------------------- |
| `'/chat'`        | `'/chat'`               |
| `undefined`      | `'/'`                   |
| `''`             | `'/'`                   |
| `null`           | `'/'`                   |

---

## **11. Constructor Step 3 — Generate Server Identity**

```js
this.serverId = Math.random().toString(36).substr(2, 9);
```

### **Purpose**

`serverId` is used only for loop protection. Outbound packets include it as `senderServer`; inbound packets with the same value are ignored.

### **Properties**

| Property       | Behavior                           |
| -------------- | ---------------------------------- |
| generation     | random base-36 substring           |
| persistence    | not persisted                      |
| scope          | adapter instance                   |
| security value | not cryptographic                  |
| main use       | prevent local Redis echo duplicate |

> Warning
> `serverId` is not authentication. It is a loop guard.

---

## **12. Constructor Step 4 — Compute Redis Channel**

```js
this.channel = `${this.prefix}ws:rooms`;
```

### **Channel Examples**

| Prefix         | Channel              |
| -------------- | -------------------- |
| `'rawnode:'`   | `rawnode:ws:rooms`   |
| `'prod:'`      | `prod:ws:rooms`      |
| `'staging:'`   | `staging:ws:rooms`   |
| `'prod:chat:'` | `prod:chat:ws:rooms` |
| `''`           | `ws:rooms`           |

### **Operational Meaning**

Nodes must use the same computed `channel` to exchange room broadcasts.

---

## **13. Constructor Step 5 — Create Redis Clients**

```js
this.pub = createClient(options);
this.sub = createClient(options);
```

### **Confirmed Behavior**

The adapter creates two Redis clients with the same options object.

| Field | Role                                |
| ----- | ----------------------------------- |
| `pub` | Publishes outbound relay packets    |
| `sub` | Subscribes to inbound relay packets |

### **Not Supported by Constructor**

| Capability                        | Present? |
| --------------------------------- | -------: |
| separate publisher options        |       No |
| separate subscriber options       |       No |
| externally supplied Redis clients |       No |
| explicit `connect()` call         |       No |
| async constructor readiness       |       No |

---

## **14. Constructor Step 6 — Initialize Readiness**

```js
this._ready = false;
```

### **Meaning**

Redis relay is disabled until the subscriber emits `ready`.

### **Important**

Local room broadcasting does not depend on `_ready`.

| `_ready` | Local broadcast | Redis publish |
| -------: | --------------: | ------------: |
|  `false` |             Yes |            No |
|   `true` |             Yes |           Yes |

---

## **15. Constructor Step 7 — Subscriber Ready Handler**

```js
this.sub.on('ready', () => {
  this._ready = true;
  this.sub.subscribe(this.channel);
});
```

### **Effects**

When the subscriber emits `ready`:

1. `_ready` becomes `true`.
2. The subscriber subscribes to the computed Redis channel.

### **Required Redis Client Shape**

The subscriber must support:

```js
sub.on('ready', handler)
sub.subscribe(channel)
```

### **Operational Consequence**

If the subscriber never emits `ready`, the adapter remains local-only.

---

## **16. Constructor Step 8 — Subscriber Message Handler**

```js
this.sub.on('message', (channel, payload) => {
  if (channel !== this.channel) return;
  this._handleClusterPayload(payload);
});
```

### **Behavior**

| Incoming Channel            | Result          |
| --------------------------- | --------------- |
| equals `this.channel`       | process payload |
| differs from `this.channel` | ignore          |

### **Required Redis Client Shape**

The subscriber must emit message events as:

```js
(channel, payload)
```

The adapter does not support alternate Pub/Sub callback shapes unless the Redis client maps them to this event format.

---

## **17. Constructor Step 9 — Redis Error Handlers**

```js
this.pub.on('error', () => {});
this.sub.on('error', () => {});
```

### **Behavior**

Redis client `error` events are swallowed.

### **Why It Matters**

| Benefit                                       | Cost                                     |
| --------------------------------------------- | ---------------------------------------- |
| avoids unhandled EventEmitter `error` crashes | hides Redis errors from application code |
| simple adapter behavior                       | requires external monitoring             |
| no noisy logs                                 | relay failures can be silent             |

> Warning
> Do not expect this adapter to log Redis connection failures.

---

## **18. Internal Method: `_handleClusterPayload(payload)`**

### **Signature**

```js
_handleClusterPayload(payload)
```

### **Stability**

| Status                | Reason                                       |
| --------------------- | -------------------------------------------- |
| Internal              | Method name starts with `_`                  |
| Important             | It defines inbound Redis relay behavior      |
| Not formal public API | Application code should not normally call it |

---

## **19. `_handleClusterPayload()` Step 1 — Parse JSON**

```js
const packet = JSON.parse(payload);
```

### **Behavior**

The payload must be a JSON string.

Malformed JSON is caught by the method’s `try/catch` and ignored.

### **Ignored Example**

```txt
not-json
```

---

## **20. `_handleClusterPayload()` Step 2 — Loop Protection**

```js
if (packet.senderServer === this.serverId) return;
```

### **Behavior**

A node ignores a Redis packet that claims to have been sent by the same adapter instance.

### **Purpose**

Prevents this flow:

```txt
node publishes to Redis
Redis echoes packet back to subscriber
same node locally rebroadcasts duplicate
```

### **Not Security**

A publisher can forge `senderServer`. The adapter does not verify sender identity.

---

## **21. `_handleClusterPayload()` Step 3 — Namespace Filter**

```js
if (packet.nsp && packet.nsp !== this.namespace) return;
```

### **Behavior Table**

| `packet.nsp` | `this.namespace` | Result   |
| ------------ | ---------------- | -------- |
| `'/chat'`    | `'/chat'`        | continue |
| `'/admin'`   | `'/chat'`        | ignore   |
| missing      | `'/chat'`        | continue |
| `''`         | `'/chat'`        | continue |
| `null`       | `'/chat'`        | continue |

### **Important**

Namespace filtering rejects only **truthy mismatches**.

> Warning
> Missing or falsy `nsp` values are accepted if the rest of the packet is valid.

---

## **22. `_handleClusterPayload()` Step 4 — Extract Room and Data**

```js
const room = packet.room;
const data = packet.data;
```

### **Meaning**

The adapter reads two fields from the parsed packet.

| Field  | Required Type |
| ------ | ------------- |
| `room` | `string`      |
| `data` | `string`      |

---

## **23. `_handleClusterPayload()` Step 5 — Validate Types**

```js
if (typeof room !== 'string') return;
if (typeof data !== 'string') return;
```

### **Remote Relay Requirement**

Remote delivery happens only when both values are strings.

### **Ignored Packet Examples**

```js
{
  senderServer: 'node-a',
  nsp: '/chat',
  room: 123,
  data: '["event",{}]'
}
```

```js
{
  senderServer: 'node-a',
  nsp: '/chat',
  room: 'lobby',
  data: { event: 'chat' }
}
```

---

## **24. `_handleClusterPayload()` Step 6 — Local Broadcast Only**

```js
super.broadcast(room, data, null);
```

### **Behavior**

The inbound relay is delivered only to local room members.

### **Why `super.broadcast()` Matters**

The method does **not** call:

```js
this.broadcast(room, data, null);
```

### **Result**

| Consequence                                  | Confirmed |
| -------------------------------------------- | --------: |
| inbound Redis messages are not republished   |       Yes |
| relay storms are avoided                     |       Yes |
| remote sender exclusion is not applied       |       Yes |
| delivery uses local `RoomManager` membership |       Yes |

---

## **25. `_handleClusterPayload()` Error Handling**

```js
} catch {
  // ignore malformed payload
}
```

### **Behavior**

The adapter silently ignores parse errors and other synchronous errors inside the handler.

### **No Adapter Signal**

| Signal           | Emitted? |
| ---------------- | -------: |
| error event      |       No |
| warning log      |       No |
| return status    |       No |
| metric           |       No |
| close/disconnect |       No |

---

## **26. Public Override: `broadcast(room, data, senderSocket = null)`**

### **Signature**

```js
broadcast(room, data, senderSocket = null)
```

### **Purpose**

Perform local room broadcast first, then publish a relay packet to Redis if ready.

---

## **27. `broadcast()` Step 1 — Local First**

```js
super.broadcast(room, data, senderSocket);
```

### **Behavior**

Local delivery happens before any Redis readiness check.

### **Implications**

| Situation                |             Local Broadcast? |
| ------------------------ | ---------------------------: |
| Redis not ready          |                          Yes |
| Redis publish fails      | Yes, already attempted first |
| no local room exists     |              No actual sends |
| `senderSocket` supplied  |      sender excluded locally |
| remote nodes unavailable |   local delivery still works |

---

## **28. `broadcast()` Step 2 — Readiness Gate**

```js
if (!this._ready) return;
```

### **Behavior**

If `_ready` is false, the method stops after local delivery.

### **Meaning**

The adapter is a local room manager even before Redis is ready.

---

## **29. `broadcast()` Step 3 — Build Relay Packet**

```js
const packet = JSON.stringify({
  senderServer: this.serverId,
  nsp: this.namespace,
  room,
  data
});
```

### **Relay Packet Fields**

| Field          | Source                 |
| -------------- | ---------------------- |
| `senderServer` | `this.serverId`        |
| `nsp`          | `this.namespace`       |
| `room`         | `broadcast()` argument |
| `data`         | `broadcast()` argument |

### **Important Serialization Detail**

`JSON.stringify(...)` occurs before the `try/catch` around `pub.publish(...)`.

That means the publish catch does not cover serialization errors.

---

## **30. `broadcast()` Step 4 — Publish to Redis**

```js
try {
  this.pub.publish(this.channel, packet);
} catch {
  // ignore
}
```

### **Behavior**

The adapter attempts one Redis publish.

| Behavior                            | Confirmed |
| ----------------------------------- | --------: |
| publish channel is `this.channel`   |       Yes |
| publish packet is a JSON string     |       Yes |
| publish result is awaited           |        No |
| synchronous publish error is caught |       Yes |
| async rejection is handled          |        No |
| retry is attempted                  |        No |

---

## **31. Public Method: `close()`**

### **Signature**

```js
close()
```

### **Implementation**

```js
try { this.pub.quit?.(); } catch {}
try { this.sub.quit?.(); } catch {}
```

### **Behavior**

The adapter tries to call optional `quit()` methods on both Redis clients.

### **Non-Behavior**

`close()` does not:

| Action                            | Implemented? |
| --------------------------------- | -----------: |
| await Redis shutdown              |           No |
| clear local rooms                 |           No |
| remove event listeners            |           No |
| set `_ready = false`              |           No |
| unsubscribe explicitly            |           No |
| emit `close`                      |           No |
| throw synchronous `quit()` errors |           No |

---

## **32. End-to-End Source Flow**

```txt
constructor()
 ├─ initialize local RoomManager
 ├─ store options, prefix, namespace
 ├─ generate serverId
 ├─ compute channel
 ├─ create pub/sub Redis clients
 ├─ wait for sub "ready"
 │  └─ mark _ready true and subscribe
 ├─ wait for sub "message"
 │  └─ handle only matching channel
 └─ swallow Redis error events

broadcast(room, data, senderSocket)
 ├─ local RoomManager broadcast
 ├─ stop if not ready
 ├─ JSON.stringify relay packet
 └─ Redis publish

_handleClusterPayload(payload)
 ├─ parse JSON
 ├─ ignore same senderServer
 ├─ ignore truthy mismatched namespace
 ├─ require string room
 ├─ require string data
 └─ local RoomManager broadcast only

close()
 ├─ best-effort pub quit
 └─ best-effort sub quit
```

---

## **33. Implementation Cross-Check Table**

| Documentation Claim                     | Source-Level Confirmation              |   |      |
| --------------------------------------- | -------------------------------------- | - | ---- |
| Adapter is public                       | `export class RedisClusterAdapter`     |   |      |
| Adapter extends `RoomManager`           | `extends RoomManager`                  |   |      |
| Local room state is inherited           | constructor calls `super()`            |   |      |
| Redis clients are created internally    | `createClient(options)` called twice   |   |      |
| Same options object is used for pub/sub | both calls use `options`               |   |      |
| Default prefix is `rawnode:`            | constructor default                    |   |      |
| Default namespace is `/`                | `meta.namespace                        |   | '/'` |
| Channel uses prefix                     | `` `${this.prefix}ws:rooms` ``         |   |      |
| `_ready` starts false                   | `this._ready = false`                  |   |      |
| `_ready` changes on subscriber ready    | `sub.on('ready', ...)`                 |   |      |
| Subscriber subscribes on ready          | `sub.subscribe(this.channel)`          |   |      |
| Only matching channel is handled        | `if (channel !== this.channel) return` |   |      |
| Redis errors are swallowed              | no-op `error` handlers                 |   |      |
| Local broadcast is first                | first line of `broadcast()` body       |   |      |
| Publish requires `_ready`               | `if (!this._ready) return`             |   |      |
| Relay packet includes `senderServer`    | packet object field                    |   |      |
| Relay packet includes `nsp`             | packet object field                    |   |      |
| Relay packet includes `room` and `data` | packet object fields                   |   |      |
| Inbound loop protection exists          | same `senderServer` return             |   |      |
| Inbound namespace filter is conditional | `packet.nsp && ...`                    |   |      |
| Inbound room/data must be strings       | two `typeof` checks                    |   |      |
| Inbound relay does not recurse          | calls `super.broadcast()`              |   |      |
| Malformed payloads are ignored          | empty `catch`                          |   |      |
| Shutdown is best-effort                 | optional `quit?.()` in `try/catch`     |   |      |

---

## **34. Source-Level Non-Feature Cross-Check**

| Non-Feature                | Source Evidence                                  |
| -------------------------- | ------------------------------------------------ |
| Distributed presence       | no Redis membership keys, no remote member query |
| Global `size()`            | no override of inherited `size()`                |
| Global `members()`         | no override of inherited `members()`             |
| Direct routing             | no `direct()` method                             |
| Ack relay                  | no ack ID map or response channel                |
| Durable queue              | no persistence or retry buffer                   |
| Publish confirmation       | `pub.publish()` result ignored                   |
| Adapter metrics            | no counters or hooks                             |
| Adapter events             | class does not emit events                       |
| External Redis clients     | constructor does not accept `pub`/`sub`          |
| Binary relay               | remote handler requires string `data`            |
| Event schema validation    | `data` is not parsed                             |
| Reserved event enforcement | event name is not inspected                      |
| Redis auth/TLS handling    | options are passed through only                  |

---

## **35. Annotated Minimal Reimplementation**

This pseudocode preserves the module’s actual behavior without duplicating the full source.

```js
class RedisClusterAdapter extends RoomManager {
  constructor(options = {}, prefix = 'rawnode:', meta = {}) {
    super();

    this.options = options;
    this.prefix = prefix;
    this.namespace = meta.namespace || '/';
    this.serverId = randomServerId();
    this.channel = `${prefix}ws:rooms`;

    this.pub = createClient(options);
    this.sub = createClient(options);
    this._ready = false;

    this.sub.on('ready', () => {
      this._ready = true;
      this.sub.subscribe(this.channel);
    });

    this.sub.on('message', (channel, payload) => {
      if (channel === this.channel) {
        this._handleClusterPayload(payload);
      }
    });

    this.pub.on('error', noop);
    this.sub.on('error', noop);
  }

  broadcast(room, data, senderSocket = null) {
    super.broadcast(room, data, senderSocket);

    if (!this._ready) return;

    const packet = JSON.stringify({
      senderServer: this.serverId,
      nsp: this.namespace,
      room,
      data
    });

    tryPublish(this.pub, this.channel, packet);
  }
}
```

### **What This Pseudocode Preserves**

| Behavior                      | Preserved |
| ----------------------------- | --------: |
| constructor defaults          |       Yes |
| local-first broadcast         |       Yes |
| readiness-gated Redis publish |       Yes |
| single channel                |       Yes |
| packet fields                 |       Yes |
| no distributed presence       |       Yes |
| no direct routing             |       Yes |

---

## **36. Edge Cases Proven by Source**

### **36.1 Local Broadcast With Non-String Room**

Local `RoomManager` behavior may still work if the same non-string key was used for `join()`, because local rooms are `Map` keys.

Remote relay will reject the same packet because inbound `room` must be a string.

### **36.2 Local Broadcast With Non-String Data**

Local delivery can pass non-string `data` to `socket.rawSend(data)`.

Remote relay rejects non-string `data`.

### **36.3 Missing `nsp` Inbound Packet**

Accepted if:

| Rule                   |                       Passes? |
| ---------------------- | ----------------------------: |
| JSON parses            |                           Yes |
| `senderServer` differs |                           Yes |
| namespace check        | skipped because missing/falsy |
| `room` is string       |                           Yes |
| `data` is string       |                           Yes |

### **36.4 Same-Server Inbound Packet**

Always ignored before room/data validation.

### **36.5 Publish Before Ready**

Never happens from `broadcast()` because of:

```js
if (!this._ready) return;
```

### **36.6 Inbound Relay Publish Loop**

Does not happen because inbound handler uses:

```js
super.broadcast(...)
```

not:

```js
this.broadcast(...)
```

---

## **37. Exact Behavioral Invariants**

These invariants should remain true unless a future version intentionally changes the contract.

| Invariant                  | Current Value                        |
| -------------------------- | ------------------------------------ |
| constructor argument count | three logical arguments              |
| default prefix             | `'rawnode:'`                         |
| default namespace          | `'/'`                                |
| channel formula            | `${prefix}ws:rooms`                  |
| Redis clients created      | two                                  |
| Redis options object       | same object for both clients         |
| `_ready` initial value     | `false`                              |
| subscription timing        | after `sub` emits `ready`            |
| local broadcast ordering   | before Redis publish                 |
| Redis publish condition    | `_ready === true`                    |
| outbound packet type       | JSON string                          |
| inbound payload type       | JSON string                          |
| inbound local delivery     | `super.broadcast(room, data, null)`  |
| remote sender exclusion    | none                                 |
| malformed inbound behavior | silent ignore                        |
| Redis error event behavior | silent ignore                        |
| close behavior             | optional `quit()` calls, not awaited |

---

## **38. Maintainer Reading Checklist**

When reading or reviewing this file, verify these lines of behavior in order:

| Step | Check                                                             |   |       |
| ---: | ----------------------------------------------------------------- | - | ----- |
|    1 | Does the class still extend `RoomManager`?                        |   |       |
|    2 | Are constructor defaults unchanged?                               |   |       |
|    3 | Is `namespace` still computed from `meta.namespace                |   | '/'`? |
|    4 | Is `channel` still `${prefix}ws:rooms`?                           |   |       |
|    5 | Are both Redis clients still created with the same `options`?     |   |       |
|    6 | Does `_ready` still start as `false`?                             |   |       |
|    7 | Does subscriber `ready` still subscribe to `this.channel`?        |   |       |
|    8 | Does subscriber `message` still filter by exact channel?          |   |       |
|    9 | Are Redis `error` handlers still no-op?                           |   |       |
|   10 | Does inbound handling still reject same `serverId`?               |   |       |
|   11 | Does namespace filtering still reject only truthy mismatches?     |   |       |
|   12 | Does inbound handling still require string `room` and `data`?     |   |       |
|   13 | Does inbound handling still call `super.broadcast()`?             |   |       |
|   14 | Does outbound `broadcast()` still call `super.broadcast()` first? |   |       |
|   15 | Does outbound publish still require `_ready`?                     |   |       |
|   16 | Does `close()` remain best-effort and synchronous?                |   |       |

---

## **39. Common Misreadings of the Source**

| Misreading                                         | Correction                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------- |
| “The adapter connects to Redis explicitly.”        | It only calls `createClient(options)` and registers handlers.       |
| “The adapter subscribes immediately.”              | It subscribes after the subscriber emits `ready`.                   |
| “Redis readiness is required for local rooms.”     | Local rooms work before Redis readiness.                            |
| “Namespace is required on inbound packets.”        | Missing/falsy `nsp` is accepted.                                    |
| “Sender exclusion works across the cluster.”       | Sender exclusion is local object identity only.                     |
| “Inbound Redis messages are rebroadcast to Redis.” | Inbound handling calls `super.broadcast()`, not `this.broadcast()`. |
| “Errors are surfaced to app code.”                 | Redis errors and malformed payloads are swallowed.                  |
| “`close()` cleans up rooms.”                       | `close()` only calls Redis client `quit?.()` methods.               |
| “`members()` is cluster-wide.”                     | It is inherited local state only.                                   |
| “The unused Redis imports affect behavior.”        | They are imported but unused.                                       |

---

## **40. Chapter 14 Key Takeaways**

| Topic                | Source-Level Truth                                              |   |      |
| -------------------- | --------------------------------------------------------------- | - | ---- |
| module purpose       | local room manager plus Redis Pub/Sub broadcast relay           |   |      |
| class export         | `RedisClusterAdapter`                                           |   |      |
| base class           | `RoomManager`                                                   |   |      |
| Redis clients        | `pub` and `sub`, both from `createClient(options)`              |   |      |
| channel              | `${prefix}ws:rooms`                                             |   |      |
| default channel      | `rawnode:ws:rooms`                                              |   |      |
| namespace            | `meta.namespace                                                 |   | '/'` |
| readiness            | `_ready` set by subscriber `ready` event                        |   |      |
| subscription         | `sub.subscribe(this.channel)` after ready                       |   |      |
| local broadcast      | always first                                                    |   |      |
| Redis publish        | only after `_ready === true`                                    |   |      |
| inbound relay        | parse, loop-check, namespace-check, type-check, local broadcast |   |      |
| loop protection      | same `senderServer` ignored                                     |   |      |
| namespace filter     | truthy mismatch ignored; missing/falsy accepted                 |   |      |
| remote payload types | string `room`, string `data`                                    |   |      |
| relay recursion      | prevented by `super.broadcast()`                                |   |      |
| distributed presence | not implemented                                                 |   |      |
| direct routing       | not implemented                                                 |   |      |
| ack relay            | not implemented                                                 |   |      |
| error behavior       | silent for Redis errors and malformed payloads                  |   |      |
| shutdown             | best-effort optional `quit()` calls                             |   |      |
| unused imports       | `RedisConnection`, `encodeCommand`                              |   |      |

---

Reply: “Begin Chapter 15” to continue.
